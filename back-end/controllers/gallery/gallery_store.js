// back-end/controllers/gallery/gallery_store.js
//
// Where the Galería's works live: uploads/gallery (public, like the other
// uploads — the API only lists approved works, but the files of pending ones
// aren't secret). Each upload is turned into an optimised WebP (the pixel
// size the gallery shows is the original's, read after applying the photo's
// rotation).
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { optimizeImage } from "../../utils/imageOptimize.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const GALLERY_DIR = path.join(__dirname, '..', '..', 'uploads', 'gallery');
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/tiff'];
export const IMAGE_MAX_MB = 20;

export function ensureDir() {
    fs.mkdirSync(GALLERY_DIR, { recursive: true });
}

/**
 * Saves an uploaded image; returns { file, width, height } (the original's
 * size, after its rotation — what the gallery says). The stored WebP is the
 * `gallery` profile of utils/imageOptimize.js: up to 4096 px a side, quality
 * 88 — sharp on a full-screen viewer at less than half the weight (it was
 * kept at its own size, quality 90: 2–3.4 MB a work).
 */
export async function saveWorkImage(buffer) {
    const out = await optimizeImage(buffer, 'gallery', { keep: ['webp'] });
    const file = `${crypto.randomUUID()}.webp`;
    ensureDir();
    fs.writeFileSync(path.join(GALLERY_DIR, file), out.data);
    return { file, width: out.originalWidth, height: out.originalHeight };
}

export function removeWorkImage(file) {
    if (!file || file.includes('/') || file.includes('..')) return;
    fs.promises.unlink(path.join(GALLERY_DIR, file)).catch(() => {});
}

/** The URL path the front-end shows it from. */
export const workImagePath = (file) => (file ? `/uploads/gallery/${file}` : null);
