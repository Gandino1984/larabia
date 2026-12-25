// back-end/utils/imageOptimize.js
//
// One way to store every uploaded image (2026-12-26): the best quality for
// the smallest file. Each kind of image has a profile — how big it can be
// (by what the site shows) and its WebP quality:
//
//   cover       article / project / workshop covers: the hero spans the
//               screen → 2048 px on the long side, quality 82
//   block       images in articles, comic panels, micro-perfiles → 2560 px on
//               the SHORT side (a comic strip keeps its length; an A4 page
//               at 300 ppi, 2480 px, stays as it is), quality 88 — drawings
//               and lettering need it
//   gallery     the Galería's works, seen full screen → 4096 px, quality 88
//   portrait    author / profile photos, shown small → 800 px, quality 84
//   logo        the magazine's logo → 1024 px, quality 90, sharp transparency
//   background  the landing's background, full screen → 2560 px, quality 80
//
// Always: the phone's EXIF rotation applied (the stored file has none),
// metadata dropped (no GPS or camera data on the server), smart chroma
// subsampling (crisp red and blue edges), effort 4 (as small as the slowest
// setting in a fraction of the time on the server). A PNG (a drawing, a logo)
// is also tried as lossless WebP — kept when smaller, pixel-perfect.
//
// WebP can't go beyond 16383 px a side: a longer image (a comic strip of
// 20000+ px) is stored as an optimised JPEG (mozjpeg, quality 85) at its full
// size instead of being shrunk — 8 MB → 2.4 MB on the strips already uploaded.
//
// A WebP, AVIF or PNG that already needs no resizing, carries no metadata
// and would only grow by re-encoding is kept as it came (no second loss).
import fs from 'fs';
import sharp from 'sharp';

// Small server: one image at a time, no decoded pixels kept in memory.
sharp.cache(false);
sharp.concurrency(1);

// 80 megapixels ≈ 9000×9000 — covers a long comic strip without unbounded memory.
export const SHARP_INPUT_LIMIT = 80_000_000;
// WebP's largest side.
export const WEBP_MAX = 16383;

export const IMAGE_PROFILES = {
    cover: { max: 2048, quality: 82 },
    block: { maxShort: 2560, quality: 88 },
    gallery: { max: 4096, quality: 88 },
    portrait: { max: 800, quality: 84 },
    logo: { max: 1024, quality: 90, alphaQuality: 100 },
    background: { max: 2560, quality: 80 }
};

const JPEG_QUALITY = 85;
const LOSSLESS_TRY_PIXELS = 12_000_000;

/**
 * The stored version of an uploaded image (a path or a Buffer).
 * → { data, format: 'webp' | 'jpeg' | 'avif' (kept), ext, width, height,
 *     originalWidth, originalHeight, kept }
 * width/height: the stored file's; original*: the picture's as uploaded
 * (after its rotation). `keep`: which light files may be kept as they came
 * ([] = always re-encode). Throws if it can't be read.
 */
export async function optimizeImage(input, profileName = 'cover', { keep = ['webp', 'avif', 'png'] } = {}) {
    const profile = IMAGE_PROFILES[profileName];
    if (!profile) throw new Error(`Unknown image profile: ${profileName}`);
    const meta = await sharp(input, { limitInputPixels: SHARP_INPUT_LIMIT }).metadata();
    // Orientations 5–8 turn the picture a quarter: width and height swap.
    const turned = (meta.orientation || 1) >= 5;
    const w = turned ? meta.height : meta.width;
    const h = turned ? meta.width : meta.height;
    if (!w || !h) throw new Error('The image has no size');

    let scale = 1;
    if (profile.max) scale = Math.min(scale, profile.max / Math.max(w, h));
    if (profile.maxShort) scale = Math.min(scale, profile.maxShort / Math.min(w, h));
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));
    const resized = scale < 1;

    let pipeline = sharp(input, { limitInputPixels: SHARP_INPUT_LIMIT, animated: false }).rotate();
    if (resized) pipeline = pipeline.resize(width, height, { fit: 'inside', withoutEnlargement: true });

    const base = { width, height, originalWidth: w, originalHeight: h, kept: false };
    if (Math.max(width, height) > WEBP_MAX) {
        // Too long for WebP: a JPEG at full size (transparency over white).
        const data = await pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();
        return { ...base, data, format: 'jpeg', ext: 'jpg' };
    }
    let data = await pipeline.clone().webp({
        quality: profile.quality,
        alphaQuality: profile.alphaQuality ?? 90,
        smartSubsample: true,
        effort: 4
    }).toBuffer();
    // A PNG is usually a drawing, a logo or a screenshot: flat colours that
    // lossless WebP often stores smaller than lossy — and pixel-perfect. Tried
    // up to 12 megapixels (time), the smaller one wins.
    if (meta.format === 'png' && width * height <= LOSSLESS_TRY_PIXELS) {
        const lossless = await pipeline.clone().webp({ lossless: true, effort: 4 }).toBuffer();
        if (lossless.length < data.length) data = lossless;
    }

    // Already a light modern file at the right size: keep it as it is.
    const inputSize = Buffer.isBuffer(input) ? input.length : fs.statSync(input).size;
    const kind = meta.format === 'heif' ? (meta.compression === 'av1' ? 'avif' : null) : meta.format;
    const modern = kind && keep.includes(kind);
    if (modern && !resized && !turned && !meta.exif && !meta.xmp && inputSize <= data.length) {
        const original = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
        return { ...base, data: original, format: kind, ext: kind, kept: true };
    }
    return { ...base, data, format: 'webp', ext: 'webp' };
}

export default { optimizeImage, IMAGE_PROFILES, SHARP_INPUT_LIMIT, WEBP_MAX };
