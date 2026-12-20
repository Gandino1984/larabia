// back-end/utils/userPhotoFiles.js
//
// The files of the photos people upload on their profile card (the «own»
// photo of utils/userPhoto.js). Only fs and sharp here (no models), so
// scripts/migrate-user-photos.js can use it too.
//
// Each account has a folder named after its id:
//   uploads/user-photos/<id>/profile-<time>.webp
// and its image_user is that path. What's stored is always a WebP made here
// by sharp from the decoded picture — never the file that came in, its name
// or its extension — so an upload can't be anything but an image.
//
// Before 2026-12 the folder was named after the person
// (uploads/user-profiles/<name>/profile.<ext>, image_user = the name, served
// by /user/image/<name>): a renamed account lost its photo and whoever took
// the name next got it. scripts/migrate-user-photos.js moves those folders;
// ownPhotoValue() still reads one left behind.
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, "../uploads");
export const USER_PHOTOS_DIR = path.join(UPLOADS_DIR, "user-photos");
export const LEGACY_PROFILES_DIR = path.join(UPLOADS_DIR, "user-profiles");

// Same pixel limit as the other conversions (utils/imageConversionUtils.js).
const SHARP_INPUT_LIMIT = 80_000_000;
// What an uploaded photo may be (read from its contents; HEIF only as AVIF).
const PHOTO_FORMATS = ["jpeg", "png", "webp", "heif"];
// Plenty for a face shown at 200 px at most.
const PHOTO_MAX_PX = 1200;
const PHOTO_FILE = /^profile-(\d+)\.webp$/;

export const BAD_PHOTO = "El archivo no es una imagen JPG, PNG, WebP o AVIF";

function idDir(userId) {
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Invalid user id: ${userId}`);
    return { id, dir: path.join(USER_PHOTOS_DIR, String(id)) };
}

/** The pre-2026-12 folder of a name — null unless the name is one plain folder name. */
export function legacyPhotoDir(name) {
    if (!name) return null;
    const dir = path.resolve(LEGACY_PROFILES_DIR, String(name));
    return path.dirname(dir) === LEGACY_PROFILES_DIR ? dir : null;
}

/**
 * Decodes an uploaded picture and makes the WebP that is stored. Throws an
 * error with `badPhoto` set when it isn't a JPG, PNG, WebP or AVIF image.
 */
export async function photoToWebp(input) {
    try {
        const meta = await sharp(input, { limitInputPixels: SHARP_INPUT_LIMIT }).metadata();
        const ok = PHOTO_FORMATS.includes(meta.format) && (meta.format !== "heif" || meta.compression === "av1");
        if (!ok) throw new Error(`not a photo: ${meta.format}`);
        return await sharp(input, { limitInputPixels: SHARP_INPUT_LIMIT })
            .rotate() // phone photos: their EXIF orientation (the WebP has none)
            .resize({ width: PHOTO_MAX_PX, height: PHOTO_MAX_PX, fit: "inside", withoutEnlargement: true })
            .webp({ quality: 85 })
            .toBuffer();
    } catch (err) {
        const bad = new Error(BAD_PHOTO);
        bad.badPhoto = true;
        bad.cause = err;
        throw bad;
    }
}

/**
 * Stores a new photo for the account → its image_user value. The previous
 * one goes (and the pre-2026-12 folder of `legacyName`, if any). `stamp`:
 * the time in the file name (the migration keeps the old file's).
 */
export async function saveOwnPhoto(userId, input, { legacyName = null, stamp = Date.now() } = {}) {
    const { id, dir } = idDir(userId);
    const webp = await photoToWebp(input);
    await fs.mkdir(dir, { recursive: true, mode: 0o755 });
    const file = `profile-${Math.round(stamp)}.webp`;
    await fs.writeFile(path.join(dir, file), webp);
    for (const other of await fs.readdir(dir)) {
        if (other !== file) await fs.rm(path.join(dir, other), { recursive: true, force: true });
    }
    const legacy = legacyPhotoDir(legacyName);
    if (legacy) await fs.rm(legacy, { recursive: true, force: true });
    return `/uploads/user-photos/${id}/${file}`;
}

/** The image_user value of the photo they uploaded, or null if there's none. */
export async function ownPhotoValue(user) {
    if (!user) return null;
    try {
        const { id, dir } = idDir(user.id_user);
        const newest = (await fs.readdir(dir))
            .map((f) => f.match(PHOTO_FILE))
            .filter(Boolean)
            .sort((a, b) => Number(a[1]) - Number(b[1]))
            .at(-1);
        if (newest) return `/uploads/user-photos/${id}/${newest[0]}`;
    } catch {
        // no folder yet
    }
    // One not moved yet by scripts/migrate-user-photos.js.
    const legacy = legacyPhotoDir(user.name_user);
    if (!legacy) return null;
    try {
        return (await fs.readdir(legacy)).some((f) => f.startsWith("profile.")) ? user.name_user : null;
    } catch {
        return null;
    }
}

/** Removes every photo the account uploaded (when it's deleted). */
export async function removeOwnPhotos(user) {
    if (!user) return;
    try {
        await fs.rm(idDir(user.id_user).dir, { recursive: true, force: true });
    } catch (err) {
        console.error("[userPhotoFiles] removing the photo folder:", err.message);
    }
    const legacy = legacyPhotoDir(user.name_user);
    if (legacy) await fs.rm(legacy, { recursive: true, force: true }).catch(() => {});
}
