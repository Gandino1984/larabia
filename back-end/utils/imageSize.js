// back-end/utils/imageSize.js
//
// The size of the comic panels' images, sent with the blocks: the comic
// viewer keeps each panel's place before its image arrives, so it can load
// them as they're read (front-end components/magazine/HScrollViewer.jsx).
// Read from the files' headers — nothing stored in the database — and
// remembered while the file doesn't change.
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const UPLOADS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');
const MAX_KNOWN = 5000;
const known = new Map(); // file → { stamp, size }

/** { width, height } as the browser shows it, or null (not ours, unreadable). */
export async function imageSizeOf(url) {
    if (typeof url !== 'string' || !/^\/?uploads\//.test(url)) return null;
    try {
        const file = path.join(UPLOADS, decodeURIComponent(url.replace(/^\/?uploads\//, '').split(/[?#]/)[0]));
        if (!file.startsWith(UPLOADS + path.sep)) return null;
        const stat = await fs.stat(file);
        const stamp = `${stat.mtimeMs}-${stat.size}`;
        const seen = known.get(file);
        if (seen?.stamp === stamp) return seen.size;
        const { width, height, orientation } = await sharp(file).metadata();
        // A photo turned by its EXIF: the browser turns it too.
        const size = !width || !height ? null : orientation >= 5 ? { width: height, height: width } : { width, height };
        if (known.size >= MAX_KNOWN) known.clear();
        known.set(file, { stamp, size });
        return size;
    } catch {
        return null; // the viewer waits for that image, as it would without this
    }
}

/** The blocks (plain objects), each comic panel with its `image_size`. */
export function withPanelSizes(blocks) {
    return Promise.all(blocks.map(async (b) => (
        b.block_type === 'comic_panel' && b.image_url ? { ...b, image_size: await imageSizeOf(b.image_url) } : b
    )));
}
