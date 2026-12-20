// back-end/scripts/migrate-user-photos.js
//
// Moves the photos people uploaded on their profile card before 2026-12 —
// uploads/user-profiles/<name>/profile.<ext>, image_user = <name> — to the
// folders named after the account id that every new upload uses:
// uploads/user-photos/<id>/profile-<time>.webp (utils/userPhotoFiles.js).
// Each photo is decoded and re-encoded as WebP on the way, like a new upload.
//
//   docker exec -w /app larabia_back-end node back-end/scripts/migrate-user-photos.js           (what it would do)
//   docker exec -w /app larabia_back-end node back-end/scripts/migrate-user-photos.js --apply   (do it)
//
// Whose folder it is: the account with that name, else one whose image_user
// still points at it (renamed). A folder of nobody is removed (else whoever
// took that name next would get its photo). Run it once; running it again
// finds nothing to do. Back up the database and uploads/user-profiles first.
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import mysql from 'mysql2/promise';
import { LEGACY_PROFILES_DIR, USER_PHOTOS_DIR, legacyPhotoDir, saveOwnPhoto } from '../utils/userPhotoFiles.js';

const apply = process.argv.includes('--apply');
const say = (...parts) => console.log(...(apply ? [] : ['[dry run]']), ...parts);

let entries = [];
try {
    entries = await fs.readdir(LEGACY_PROFILES_DIR, { withFileTypes: true });
} catch {
    console.log(`No ${LEGACY_PROFILES_DIR}: nothing to move.`);
    process.exit(0);
}
const folders = entries.filter((e) => e.isDirectory()).map((e) => e.name);
if (!folders.length) {
    console.log('No photo folders named after people: nothing to move.');
    process.exit(0);
}

const db = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true // as in config/sequelize.js
});

const counts = { moved: 0, orphan: 0, skipped: 0, failed: 0 };
try {
    for (const name of folders) {
        const dir = legacyPhotoDir(name);
        if (!dir) {
            say(`skip «${name}»: not a plain folder name`);
            counts.skipped++;
            continue;
        }
        // Exact match (the column's collation ignores case and accents).
        const [byName] = await db.execute('SELECT id_user, name_user, image_user FROM user WHERE name_user = ?', [name]);
        let owner = byName.find((u) => u.name_user === name);
        if (!owner) {
            const [byImage] = await db.execute('SELECT id_user, name_user, image_user FROM user WHERE image_user = ?', [name]);
            owner = byImage.find((u) => u.image_user === name);
        }
        if (!owner) {
            say(`«${name}»: no account has it → remove the folder`);
            if (apply) await fs.rm(dir, { recursive: true, force: true });
            counts.orphan++;
            continue;
        }

        // Already has a photo in their id folder (uploaded after the change): keep that one.
        const idDir = path.join(USER_PHOTOS_DIR, String(owner.id_user));
        const already = await fs.readdir(idDir).then((f) => f.some((n) => n.startsWith('profile-'))).catch(() => false);
        const files = (await fs.readdir(dir)).filter((f) => f.startsWith('profile.'));
        if (already || !files.length) {
            say(`«${name}» (id ${owner.id_user}): ${already ? 'already has a newer photo' : 'no photo inside'} → remove the folder`);
            if (apply) await fs.rm(dir, { recursive: true, force: true });
            if (apply && owner.image_user === name) {
                // Their image_user pointed at the old folder: let the app pick again at their next sign-in.
                await db.execute('UPDATE user SET image_user = NULL WHERE id_user = ?', [owner.id_user]);
            }
            counts.skipped++;
            continue;
        }

        // The newest file if there are several.
        const stats = await Promise.all(files.map(async (f) => ({ f, st: await fs.stat(path.join(dir, f)) })));
        stats.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
        const { f, st } = stats[0];
        if (!apply) {
            say(`«${name}» (id ${owner.id_user}): ${f} → uploads/user-photos/${owner.id_user}/profile-${Math.round(st.mtimeMs)}.webp${owner.image_user === name ? ' (and image_user)' : ''}`);
            counts.moved++;
            continue;
        }
        try {
            const value = await saveOwnPhoto(owner.id_user, await fs.readFile(path.join(dir, f)), { legacyName: name, stamp: st.mtimeMs });
            if (owner.image_user === name) {
                await db.execute('UPDATE user SET image_user = ? WHERE id_user = ?', [value, owner.id_user]);
            }
            console.log(`«${name}» (id ${owner.id_user}): moved → ${value}${owner.image_user === name ? ' (image_user updated)' : ''}`);
            counts.moved++;
        } catch (err) {
            console.error(`«${name}» (id ${owner.id_user}): NOT moved — ${err.message}${err.cause ? ` (${err.cause.message})` : ''}`);
            counts.failed++;
        }
    }
} finally {
    await db.end();
}
console.log(`${apply ? 'Done' : 'Dry run'}: ${counts.moved} moved, ${counts.orphan} of nobody, ${counts.skipped} skipped, ${counts.failed} failed.`);
if (counts.failed) process.exitCode = 1;
