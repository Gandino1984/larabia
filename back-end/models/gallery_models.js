// back-end/models/gallery_models.js
//
// The Galería (migrations 027, 028, 030): one exhibition per visual artist
// (user.is_artist), organised in obras — `gallery_pieces`, up to PIECES_MAX —
// each with up to PIECE_WORKS_MAX illustrations. An illustration is a row of
// `gallery_works` (a "work" in the code and the API: one image, its title and
// description), reviewed by a super admin before it's shown. Super admins
// have no limits. Synced at boot in this order (each references the one before).
// Readers (migration 032) like illustrations and obras and comment on
// illustrations — gone with them (ON DELETE CASCADE); the artist hears of it
// in their bell (033: artist_seen).
// Talking to an artist is the magazine's chat now (models/chat_models.js); the
// old gallery_conversations / gallery_messages tables are no longer used.
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";
import user_model from "./user_model.js";

// Obras per exhibition, and illustrations per obra (super admins: no limit).
export const PIECES_MAX = 5;
export const PIECE_WORKS_MAX = 10;
export const WORK_DESCRIPTION_MAX = 300;
export const WORK_STATUSES = ['pending', 'approved', 'rejected'];
// A comment on an illustration (like an article's).
export const COMMENT_MAX = 2000;
// Readers' comments and likes the artist hasn't seen in their bell yet
// (migration 033). A factory: Sequelize changes the definitions it's given.
const artistSeen = () => ({ type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });

const timestamps = { timestamps: true, createdAt: 'created_at', updatedAt: 'updated_at' };

export const gallery_exhibition_model = sequelize.define("gallery_exhibition", {
    id_exhibition: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, unique: 'uq_exhibition_user' },
    // NULL: the artist's name.
    title: { type: DataTypes.STRING(120), allowNull: true },
    statement: { type: DataTypes.TEXT, allowNull: true },
    // Title / statement in other languages (utils/translations.js, migration 052).
    translations_exhibition: { type: DataTypes.JSON, allowNull: true },
    // The super admin who prepared it on the artist's behalf, until they
    // accept it (then NULL: it's theirs). Declining deletes a prepared one.
    prepared_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    // Visible to everyone (migration 042). Super admins decide: a prepared
    // gallery starts hidden and can be published before the artist accepts.
    // An artist's own gallery is published.
    published_exhibition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    // When a prepared gallery was sent to the artist to accept (042). NULL:
    // still being prepared — the artist isn't asked yet.
    offered_at: { type: DataTypes.DATE, allowNull: true },
    // In the home hero, among the featured stories (043; Admin › Portada).
    // featured_order shares its numbering with magazine_articles.featured_order:
    // one list, stories and exhibitions mixed. Shown only while it's public.
    featured_exhibition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    featured_order: { type: DataTypes.INTEGER, allowNull: true },
    // 045: when it first became public (published, and at least one
    // illustration approved) — its «publication date», shown in the home
    // hero like a story's. Set once; hiding it and showing it again keeps it.
    published_at_exhibition: { type: DataTypes.DATE, allowNull: true },
    // The magazine's review (migration 051, utils/review.js): the WHOLE
    // exhibition is approved by every super admin (or published by the
    // president) — 'draft' (not sent yet) | 'pending' | 'approved' |
    // 'rejected' (sent back, with its reason). Any change to an approved or
    // pending one sends it back to review. Those from before were approved.
    review_status_exhibition: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'approved' },
    rejection_reason_exhibition: { type: DataTypes.TEXT, allowNull: true },
    // false: its artist hasn't seen the last decision yet (the bell).
    review_seen_exhibition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: "gallery_exhibitions", ...timestamps });

const truthy = (v) => v === true || v === 1;
/**
 * Whether everyone sees an exhibition (with at least one approved
 * illustration): approved by every super admin (its review), published, and
 * either its artist's (a visual artist) or one the magazine prepares for
 * someone (prepared_by). `ex.artist` must be loaded (is_artist).
 */
export const isPublicExhibition = (ex) => !!ex
    && (ex.review_status_exhibition ?? 'approved') === 'approved'
    && truthy(ex.published_exhibition)
    && (truthy(ex.artist?.is_artist) || !!ex.prepared_by);

// An obra: a title and its illustrations, in order.
export const gallery_piece_model = sequelize.define("gallery_piece", {
    id_piece: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    exhibition_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    // NULL: «Sin título».
    title_piece: { type: DataTypes.STRING(150), allowNull: true },
    translations_piece: { type: DataTypes.JSON, allowNull: true },
    position_piece: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 }
}, {
    tableName: "gallery_pieces", ...timestamps,
    indexes: [{ fields: ['exhibition_id'], name: 'idx_piece_exhibition' }]
});

// An illustration (one image) of an obra.
export const gallery_work_model = sequelize.define("gallery_work", {
    id_work: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    exhibition_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    // Its obra (NULL only before the boot step that groups older ones).
    piece_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    // The file in uploads/gallery.
    image_work: { type: DataTypes.STRING(255), allowNull: false },
    // NULL: «Sin título».
    title_work: { type: DataTypes.STRING(150), allowNull: true },
    description_work: { type: DataTypes.STRING(WORK_DESCRIPTION_MAX), allowNull: true },
    translations_work: { type: DataTypes.JSON, allowNull: true },
    // The image's size in pixels, read from the uploaded file.
    width_px: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    height_px: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    position_work: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    status_work: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
    rejection_reason: { type: DataTypes.STRING(500), allowNull: true },
    reviewed_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
    // false: the artist hasn't seen the review yet (their bell).
    review_seen: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, {
    tableName: "gallery_works", ...timestamps,
    indexes: [
        { fields: ['exhibition_id'], name: 'idx_work_exhibition' },
        { fields: ['piece_id'], name: 'idx_work_piece' },
        { fields: ['status_work'], name: 'idx_work_status' }
    ]
});

// A reader's comment on an illustration. The exhibition's artist and super
// admins can delete it.
export const gallery_work_comment_model = sequelize.define("gallery_work_comment", {
    id_comment: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    work_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    content_comment: { type: DataTypes.TEXT, allowNull: false },
    artist_seen: artistSeen()
}, {
    tableName: "gallery_work_comments", ...timestamps,
    indexes: [{ fields: ['work_id'], name: 'idx_work_comment_work' }]
});

// Likes: one per person and illustration, and per person and obra.
export const gallery_work_like_model = sequelize.define("gallery_work_like", {
    id_like: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    work_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    artist_seen: artistSeen()
}, {
    tableName: "gallery_work_likes", ...timestamps,
    indexes: [{ unique: true, fields: ['work_id', 'user_id'], name: 'uq_work_like' }]
});

export const gallery_piece_like_model = sequelize.define("gallery_piece_like", {
    id_like: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    piece_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    artist_seen: artistSeen()
}, {
    tableName: "gallery_piece_likes", ...timestamps,
    indexes: [{ unique: true, fields: ['piece_id', 'user_id'], name: 'uq_piece_like' }]
});

user_model.hasOne(gallery_exhibition_model, { foreignKey: 'user_id', as: 'exhibition', onDelete: 'CASCADE' });
gallery_exhibition_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'artist', onDelete: 'CASCADE' });
gallery_exhibition_model.hasMany(gallery_piece_model, { foreignKey: 'exhibition_id', as: 'pieces', onDelete: 'CASCADE' });
gallery_piece_model.belongsTo(gallery_exhibition_model, { foreignKey: 'exhibition_id', as: 'exhibition', onDelete: 'CASCADE' });
gallery_exhibition_model.hasMany(gallery_work_model, { foreignKey: 'exhibition_id', as: 'works', onDelete: 'CASCADE' });
gallery_work_model.belongsTo(gallery_exhibition_model, { foreignKey: 'exhibition_id', as: 'exhibition', onDelete: 'CASCADE' });
gallery_piece_model.hasMany(gallery_work_model, { foreignKey: 'piece_id', as: 'works', onDelete: 'CASCADE' });
gallery_work_model.belongsTo(gallery_piece_model, { foreignKey: 'piece_id', as: 'piece', onDelete: 'CASCADE' });
gallery_work_model.hasMany(gallery_work_comment_model, { foreignKey: 'work_id', as: 'comments', onDelete: 'CASCADE' });
gallery_work_comment_model.belongsTo(gallery_work_model, { foreignKey: 'work_id', as: 'work', onDelete: 'CASCADE' });
gallery_work_comment_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });
gallery_work_model.hasMany(gallery_work_like_model, { foreignKey: 'work_id', as: 'likes', onDelete: 'CASCADE' });
gallery_work_like_model.belongsTo(gallery_work_model, { foreignKey: 'work_id', as: 'work', onDelete: 'CASCADE' });
gallery_work_like_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });
gallery_piece_model.hasMany(gallery_piece_like_model, { foreignKey: 'piece_id', as: 'likes', onDelete: 'CASCADE' });
gallery_piece_like_model.belongsTo(gallery_piece_model, { foreignKey: 'piece_id', as: 'piece', onDelete: 'CASCADE' });
gallery_piece_like_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

/** Creates the tables that don't exist yet, in dependency order. */
export async function syncGalleryTables() {
    await gallery_exhibition_model.sync();
    // Added after the table existed in production (migration 028).
    const qi = sequelize.getQueryInterface();
    const exhibitionCols = await qi.describeTable('gallery_exhibitions');
    if (!exhibitionCols.prepared_by) {
        await qi.addColumn('gallery_exhibitions', 'prepared_by', { type: DataTypes.INTEGER.UNSIGNED, allowNull: true });
        console.log('>>> Added gallery_exhibitions.prepared_by');
    }
    // 042: who decides visibility (existing galleries stay published) and when
    // a prepared one was sent to its artist.
    if (!exhibitionCols.published_exhibition) {
        await qi.addColumn('gallery_exhibitions', 'published_exhibition', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true });
        console.log('>>> Added gallery_exhibitions.published_exhibition');
    }
    if (!exhibitionCols.offered_at) {
        await qi.addColumn('gallery_exhibitions', 'offered_at', { type: DataTypes.DATE, allowNull: true });
        console.log('>>> Added gallery_exhibitions.offered_at');
    }
    // 045: its publication date (below: filled for the public ones without it).
    if (!exhibitionCols.published_at_exhibition) {
        await qi.addColumn('gallery_exhibitions', 'published_at_exhibition', { type: DataTypes.DATE, allowNull: true });
        console.log('>>> Added gallery_exhibitions.published_at_exhibition');
    }
    // 043: exhibitions in the home hero, ordered with the featured stories.
    if (!exhibitionCols.featured_exhibition) {
        await qi.addColumn('gallery_exhibitions', 'featured_exhibition', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
        console.log('>>> Added gallery_exhibitions.featured_exhibition');
    }
    if (!exhibitionCols.featured_order) {
        await qi.addColumn('gallery_exhibitions', 'featured_order', { type: DataTypes.INTEGER, allowNull: true });
        console.log('>>> Added gallery_exhibitions.featured_order');
    }
    // 051: the review of the whole exhibition (those from before: approved).
    for (const [col, spec] of Object.entries({
        review_status_exhibition: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'approved' },
        rejection_reason_exhibition: { type: DataTypes.TEXT, allowNull: true },
        review_seen_exhibition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
    })) {
        if (!exhibitionCols[col]) {
            await qi.addColumn('gallery_exhibitions', col, spec);
            console.log(`>>> Added gallery_exhibitions.${col}`);
        }
    }
    // 052: texts in other languages (exhibitions here; obras and illustrations
    // below, once their tables exist).
    if (!exhibitionCols.translations_exhibition) {
        await qi.addColumn('gallery_exhibitions', 'translations_exhibition', { type: DataTypes.JSON, allowNull: true });
        console.log('>>> Added gallery_exhibitions.translations_exhibition');
    }
    await gallery_piece_model.sync();
    const pieceCols = await qi.describeTable('gallery_pieces');
    if (!pieceCols.translations_piece) {
        await qi.addColumn('gallery_pieces', 'translations_piece', { type: DataTypes.JSON, allowNull: true });
        console.log('>>> Added gallery_pieces.translations_piece');
    }
    // Obras (migration 030): on a table from before, the illustration's obra
    // and description — added before syncing it (its indexes need them).
    const tables = (await qi.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName));
    if (tables.includes('gallery_works')) {
        const works = await qi.describeTable('gallery_works');
        if (!works.piece_id) {
            await qi.addColumn('gallery_works', 'piece_id', {
                type: DataTypes.INTEGER.UNSIGNED, allowNull: true,
                references: { model: 'gallery_pieces', key: 'id_piece' }, onDelete: 'CASCADE'
            });
            console.log('>>> Added gallery_works.piece_id');
        }
        if (!works.description_work) {
            await qi.addColumn('gallery_works', 'description_work', { type: DataTypes.STRING(WORK_DESCRIPTION_MAX), allowNull: true });
            console.log('>>> Added gallery_works.description_work');
        }
        if (!works.translations_work) {
            await qi.addColumn('gallery_works', 'translations_work', { type: DataTypes.JSON, allowNull: true });
            console.log('>>> Added gallery_works.translations_work');
        }
    }
    await gallery_work_model.sync();
    // Works from before the obras: each becomes an obra of its own (with its
    // title and place), so nothing is merged; artists can regroup them.
    const loose = await gallery_work_model.findAll({ where: { piece_id: null }, order: [['exhibition_id', 'ASC'], ['position_work', 'ASC'], ['id_work', 'ASC']] });
    for (const w of loose) {
        const piece = await gallery_piece_model.create({ exhibition_id: w.exhibition_id, title_piece: w.title_work, position_piece: w.position_work });
        await w.update({ piece_id: piece.id_piece, position_work: 0 }, { silent: true });
    }
    if (loose.length) console.log(`>>> Gallery: ${loose.length} work(s) became obras`);
    // Readers' comments and likes (migration 032), and whether the artist
    // has seen them (033, added to the tables 032 made).
    for (const model of [gallery_work_comment_model, gallery_work_like_model, gallery_piece_like_model]) {
        await model.sync();
        const table = model.getTableName();
        if (!(await qi.describeTable(table)).artist_seen) {
            await qi.addColumn(table, 'artist_seen', artistSeen());
            console.log(`>>> Added ${table}.artist_seen`);
        }
    }
    // 045: the public exhibitions that have no publication date yet (all of
    // them, the first time) get one: no day was saved, so the day their first
    // illustration was approved — or, without it, the day it was created.
    const [result, meta] = await sequelize.query(PUBLISHED_BACKFILL);
    const count = result?.affectedRows ?? meta?.affectedRows ?? 0;
    if (count) console.log(`>>> Gallery: publication date set on ${count} exhibition(s)`);
}

// Public (published, its artist's or prepared by the magazine, at least one
// approved illustration) and still without a publication date.
const PUBLISHED_BACKFILL = `
    UPDATE gallery_exhibitions e
    JOIN user u ON u.id_user = e.user_id
    SET e.published_at_exhibition = COALESCE(
        (SELECT MIN(w.reviewed_at) FROM gallery_works w WHERE w.exhibition_id = e.id_exhibition AND w.status_work = 'approved'),
        e.created_at)
    WHERE e.published_at_exhibition IS NULL
      AND e.published_exhibition = 1
      AND (u.is_artist = 1 OR e.prepared_by IS NOT NULL)
      AND EXISTS (SELECT 1 FROM gallery_works w2 WHERE w2.exhibition_id = e.id_exhibition AND w2.status_work = 'approved')`;

/**
 * An exhibition that may just have become public (an illustration approved,
 * the gallery published, its artist accepting it): today is its publication
 * date — if it is public now and has none yet. Never fails the request.
 */
export async function stampPublished(exhibitionId) {
    try {
        if (!exhibitionId) return;
        const ex = await gallery_exhibition_model.findByPk(exhibitionId, {
            include: [{ model: user_model, as: 'artist', attributes: ['id_user', 'is_artist'] }]
        });
        if (!ex || ex.published_at_exhibition || !isPublicExhibition(ex)) return;
        const approved = await gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition, status_work: 'approved' } });
        if (!approved) return;
        // silent: its updated_at (the hero's order among equals) stays.
        await ex.update({ published_at_exhibition: new Date() }, { silent: true });
    } catch (err) {
        console.warn('[gallery] publication date:', err.message);
    }
}
