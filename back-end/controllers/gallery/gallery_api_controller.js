// back-end/controllers/gallery/gallery_api_controller.js
//
// The Galería (models/gallery_models.js, migrations 027, 028, 030).
// - Anyone sees the exhibitions approved by EVERY super admin — the whole
//   exhibition at once (the association's decision, 2026-12-25;
//   utils/review.js, kind 'exhibition'): an artist's title, short text and
//   their obras with their illustrations. In the code an illustration is a
//   "work"; approving the exhibition approves its works. The artist (or a
//   super admin on their behalf) sends it to review; any change to an
//   approved or pending exhibition sends it back to review — not the
//   president's (who publishes at once).
// - Visual artists (user.is_artist) manage their own exhibition: its text,
//   up to PIECES_MAX obras (a title — none: «Sin título») and up to
//   PIECE_WORKS_MAX illustrations in each (an image, a title, a description
//   and its size in pixels, read from the file). Super admins have no limits.
// - Talking to an artist is the magazine's chat (controllers/chat/): socios/as
//   ask, the artist accepts. The bell feed here tells artists about their
//   reviews, and super admins how many works wait.
// - Super admins review the works and invite artists (like authors: an
//   account for that email, accepted or declined when they first sign in).
//   They can also prepare the WHOLE gallery of an artist or someone invited,
//   on their behalf (/gallery/for/:userId): the artist isn't asked until it's
//   ready («Enviar la invitación»: offered_at), then accepts it and takes it
//   over; declining deletes it. Until then the artist can't change it. And
//   they edit any artist's gallery through the same routes (2026-12-25),
//   like articles and projects — it goes through the review too.
// - Super admins decide whether an exhibition is visible to everyone
//   (published_exhibition): a prepared one starts hidden and can be
//   published before its artist accepts (user, 2026-12-17). They can also
//   preview a hidden one.
// Refusals are 403 with a `code` (never 401, which logs the reader out).
import multer from "multer";
import { normalizeTranslations } from "../../utils/translations.js";
import { Op } from "sequelize";
import user_model from "../../models/user_model.js";
import {
    gallery_exhibition_model, gallery_piece_model, gallery_work_model,
    PIECES_MAX, PIECE_WORKS_MAX, WORK_DESCRIPTION_MAX, isPublicExhibition, stampPublished
} from "../../models/gallery_models.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin } from "../../utils/authHelper.js";
import { sanitizeUserData } from "../user/google_oauth_controller.js";
import { sendArtistInvitationEmail } from "../../services/emailService.js";
import { IMAGE_TYPES, IMAGE_MAX_MB, ensureDir, saveWorkImage, removeWorkImage, workImagePath } from "./gallery_store.js";
import { withEngagement, artistActivity } from "./gallery_engagement_controller.js";
import * as contentReview from "../../utils/review.js";

ensureDir();

// The review of the whole exhibition (utils/review.js): publishing it
// approves its illustrations and stamps its publication date; its artist
// hears of the decision in the bell (review_seen_exhibition).
contentReview.registerKind('exhibition', {
    model: gallery_exhibition_model, id: 'id_exhibition', active: null,
    status: 'review_status_exhibition', PENDING: 'pending', PUBLISHED: 'approved', RETURNED: 'rejected',
    reason: 'rejection_reason_exhibition',
    onPublish: () => ({ review_seen_exhibition: false }),
    onReturn: () => ({ review_seen_exhibition: false }),
    // The bell's notices: its title, or its artist's name; they open Admin › Galería.
    titleOf: async (ex) => ex.title || (await user_model.findByPk(ex.user_id, { attributes: ['name_user'] }))?.name_user,
    labelOf: () => 'exhibition',
    adminTab: 'gallery',
    afterPublish: async (ex) => {
        await gallery_work_model.update(
            { status_work: 'approved', rejection_reason: null, reviewed_at: new Date(), review_seen: true },
            { where: { exhibition_id: ex.id_exhibition } }
        );
        await stampPublished(ex.id_exhibition);
    }
});

const TITLE_MAX = 120;
const STATEMENT_MAX = 1000;
const WORK_TITLE_MAX = 150;
const REASON_MAX = 500;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
const cleanEmail = (value) => String(value ?? '').trim().toLowerCase();
const cleanText = (value) => String(value ?? '').replace(/\r\n/g, '\n').trim();
const PERSON = ['id_user', 'name_user', 'image_user'];

// ---------- uploads ----------

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: IMAGE_MAX_MB * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
        const err = new Error('bad type');
        err.code = 'BAD_TYPE';
        cb(err);
    }
}).single('image');

/** multer's errors (size, type…) as JSON. */
function upload(req, res, next) {
    imageUpload(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ error: `La imagen es demasiado grande (máximo ${IMAGE_MAX_MB} MB)` });
        }
        if (err.code === 'BAD_TYPE') {
            return res.status(400).json({ error: 'Formato de imagen no admitido: usa JPG, PNG, WebP, AVIF, GIF o TIFF' });
        }
        res.status(400).json({ error: 'Error al recibir la imagen' });
    });
}

// Runs BEFORE multer: no image is received from someone who isn't an artist.
async function artistOnly(req, res, next) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
        if (!roleSnapshot(user).isArtist) {
            return res.status(403).json({ error: 'Solo las y los artistas de la galería pueden hacer esto', code: 'artist_required' });
        }
        req.galleryUser = user;
        next();
    } catch (err) {
        console.error('gallery - artistOnly:', err);
        res.status(500).json({ error: 'Error al comprobar tu cuenta' });
    }
}

// «Mi galería» says with each change the state it was showing (?seen=draft…).
// Refused when the exhibition has moved on meanwhile — sent or published from
// another tab, or approved by the last super admin: the change would take it
// down, or cost its approvals, without anyone having been asked. Not for the
// president, whose changes don't.
const STAGE = { draft: 0, rejected: 0, pending: 1, approved: 2 };
function movedOn(req, res, ex) {
    const seen = STAGE[req.query.seen];
    if (seen === undefined || !ex || STAGE[ex.review_status_exhibition] <= seen) return false;
    if (roleSnapshot(actorOf(req)).isPresident) return false;
    res.status(409).json({ error: 'Mientras tanto, la exposición se ha enviado a revisión o publicado (quizá desde otra pestaña): este cambio no se ha guardado', code: 'moved_on' });
    return true;
}

// The artist's own exhibition (/gallery/mine…): not while the magazine
// prepares it for them — it's theirs once they accept it.
async function ownGallery(req, res, next) {
    try {
        const ex = await exhibitionOfArtist(req.galleryUser.id_user);
        if (ex?.prepared_by) {
            return res.status(409).json(ex.offered_at
                ? { error: 'Te han preparado una galería: acéptala para gestionarla', code: 'gallery_offered' }
                : { error: 'La revista está preparando tu galería: te avisaremos cuando esté lista', code: 'gallery_preparing' });
        }
        if (movedOn(req, res, ex)) return;
        next();
    } catch (err) {
        console.error('gallery - ownGallery:', err);
        res.status(500).json({ error: 'Error al cargar tu exposición' });
    }
}

// Someone a super admin can prepare a gallery for: a visual artist, or
// someone invited to be one.
async function galleryPerson(id, res) {
    const user = await user_model.findByPk(id);
    if (!user) {
        res.status(404).json({ error: 'Esta persona no existe' });
        return null;
    }
    if (!roleSnapshot(user).isArtist && user.artist_invite_status !== 'pending') {
        res.status(409).json({ error: 'Invita antes a esta persona como artista', code: 'not_invited' });
        return null;
    }
    return user;
}

// Super admins working on someone's gallery (/gallery/for/:userId): one the
// magazine prepares, or any artist's (they edit it like an article — it goes
// through the review). The artist's own handlers then run for that person.
// Before multer, too.
async function onBehalf(req, res, next) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const user = await galleryPerson(req.params.userId, res);
        if (!user) return;
        const ex = await exhibitionOfArtist(user.id_user);
        if (!ex) {
            return res.status(404).json({ error: 'Esta persona no tiene una galería', code: 'no_gallery' });
        }
        req.galleryUser = user;
        req.galleryAdmin = admin;
        req.galleryExhibition = ex;
        if (movedOn(req, res, ex)) return;
        next();
    } catch (err) {
        console.error('gallery - onBehalf:', err);
        res.status(500).json({ error: 'Error al comprobar tu cuenta' });
    }
}

// Who is changing the exhibition: the super admin on someone's behalf, or the artist.
const actorOf = (req) => req.galleryAdmin || req.galleryUser;
// An illustration hung or changed: approved with its exhibition (its review)
// — at once only when the president does it.
const reviewOnSave = (req) => (roleSnapshot(actorOf(req)).isPresident
    ? { status_work: 'approved', rejection_reason: null, reviewed_by: actorOf(req).id_user, reviewed_at: new Date(), review_seen: true }
    : { status_work: 'pending', rejection_reason: null, reviewed_by: null, reviewed_at: null, review_seen: true });
// Something of the exhibition changed: approved or in review → back to
// review (every super admin approves the new version) — not the president's
// changes. A draft or one sent back stays so until it's sent (submit).
async function changed(req, exhibitionId) {
    await contentReview.reopenAfterEdit('exhibition', exhibitionId, actorOf(req));
}

// ---------- shapes ----------

const personOf = (u) => (u ? { id_user: u.id_user, name_user: u.name_user, image_user: u.image_user || null } : null);

// An illustration (a "work": one image of an obra).
const workOf = (w, { withReview = false } = {}) => ({
    id_work: w.id_work,
    piece_id: w.piece_id,
    image: workImagePath(w.image_work),
    title_work: w.title_work || null,
    description_work: w.description_work || null,
    // Title / description in English and Basque (utils/translations.js).
    translations_work: w.translations_work || null,
    width_px: w.width_px,
    height_px: w.height_px,
    position_work: w.position_work,
    ...(withReview ? {
        status_work: w.status_work,
        rejection_reason: w.rejection_reason || null,
        reviewed_at: w.reviewed_at || null
    } : {})
});

const byPosition = (a, b) => (a.position_work - b.position_work) || (a.id_work - b.id_work);
const byPiecePosition = (a, b) => (a.position_piece - b.position_piece) || (a.id_piece - b.id_piece);

// An obra and its illustrations (those given), in order.
const pieceOf = (p, works, opts) => ({
    id_piece: p.id_piece,
    title_piece: p.title_piece || null,
    translations_piece: p.translations_piece || null,
    position_piece: p.position_piece,
    works: [...works].sort(byPosition).map((w) => workOf(w, opts))
});

async function exhibitionOfArtist(userId, { create = false, preparedBy = null } = {}) {
    let ex = await gallery_exhibition_model.findOne({ where: { user_id: userId } });
    if (!ex && create) {
        try {
            // One the magazine prepares starts hidden: super admins publish it.
            ex = await gallery_exhibition_model.create({
                user_id: userId, prepared_by: preparedBy, published_exhibition: !preparedBy,
                // Every super admin approves it before it's seen (submit).
                review_status_exhibition: 'draft'
            });
        } catch (err) {
            // Two requests at once (a page loading twice): the other one made it.
            if (err.name !== 'SequelizeUniqueConstraintError') throw err;
            ex = await gallery_exhibition_model.findOne({ where: { user_id: userId } });
        }
    }
    return ex;
}

// The obras of an exhibition with their illustrations (all, or the approved ones).
async function piecesOf(exhibitionId, { approvedOnly = false, withReview = false } = {}) {
    const [pieces, works] = await Promise.all([
        gallery_piece_model.findAll({ where: { exhibition_id: exhibitionId } }),
        gallery_work_model.findAll({ where: { exhibition_id: exhibitionId, ...(approvedOnly ? { status_work: 'approved' } : {}) } })
    ]);
    return pieces.sort(byPiecePosition)
        .map((p) => pieceOf(p, works.filter((w) => w.piece_id === p.id_piece), { withReview }))
        .filter((p) => !approvedOnly || p.works.length > 0);
}

// ---------- public ----------

/**
 * Exhibitions as cards (the Galería's list, the home hero, Admin › Portada),
 * newest first: title, statement, artist, cover — the first approved
 * illustration of the first obra that has one — and counts. `publicOnly`:
 * only those everyone sees (with an approved illustration); otherwise also
 * hidden ones, flagged `public: false` (Admin › Portada lists a featured
 * exhibition that was hidden since). `where`: on gallery_exhibitions.
 */
export async function exhibitionCards({ where = {}, publicOnly = true } = {}) {
    const exhibitions = await gallery_exhibition_model.findAll({
        where: publicOnly ? { ...where, published_exhibition: true } : where,
        include: [
            { model: user_model, as: 'artist', attributes: [...PERSON, 'is_artist'], required: true },
            { model: gallery_work_model, as: 'works', where: { status_work: 'approved' }, required: publicOnly },
            { model: gallery_piece_model, as: 'pieces', attributes: ['id_piece', 'position_piece'] }
        ],
        order: [['updated_at', 'DESC']]
    });
    return exhibitions
        .map((ex) => ({ ex, isPublic: isPublicExhibition(ex) && ex.works.length > 0 }))
        .filter(({ isPublic }) => isPublic || !publicOnly)
        .map(({ ex, isPublic }) => {
            const pieces = [...ex.pieces].sort(byPiecePosition);
            const shown = pieces.filter((p) => ex.works.some((w) => w.piece_id === p.id_piece));
            const first = shown[0];
            const cover = [...ex.works].filter((w) => !first || w.piece_id === first.id_piece).sort(byPosition)[0];
            return {
                id_exhibition: ex.id_exhibition,
                title: ex.title || null,
                statement: ex.statement || null,
                translations_exhibition: ex.translations_exhibition || null,
                artist: personOf(ex.artist),
                cover: cover ? workOf(cover) : null,
                pieces_count: shown.length,
                works_count: ex.works.length,
                public: isPublic,
                featured: !!ex.featured_exhibition,
                featured_order: ex.featured_order ?? null,
                // When it became public (the hero shows it, like a story's date).
                published_at: ex.published_at_exhibition || null,
                updated_at: ex.updated_at
            };
        });
}

/** GET /gallery — the exhibitions with at least one approved illustration, newest first. */
async function list(req, res) {
    try {
        const cards = await exhibitionCards();
        res.json({
            error: null,
            data: cards.map(({ public: _public, featured, featured_order, updated_at, ...card }) => card)
        });
    } catch (err) {
        console.error('gallery - list:', err);
        res.status(500).json({ error: 'Error al cargar la galería' });
    }
}

/** GET /gallery/exhibition/:id — one exhibition: its obras with their approved
 *  illustrations, their likes (and the caller's) and comment counts. A hidden
 *  one only for super admins (a preview: published false). */
async function exhibition(req, res) {
    try {
        const ex = await gallery_exhibition_model.findByPk(req.params.id, {
            include: [{ model: user_model, as: 'artist', attributes: [...PERSON, 'is_artist'] }]
        });
        if (!ex) return res.status(404).json({ error: 'Esta exposición no existe' });
        const caller = await getRequestUser(req);
        const published = isPublicExhibition(ex);
        if (!published && !roleSnapshot(caller).isSuperAdmin) {
            return res.status(404).json({ error: 'Esta exposición no existe' });
        }
        // Public: its approved illustrations; a super admin's preview of one
        // not published (in review…): all of them.
        const shown = await piecesOf(ex.id_exhibition, { approvedOnly: published });
        if (shown.length === 0) return res.status(404).json({ error: 'Esta exposición no existe' });
        const pieces = await withEngagement(shown, caller?.id_user);
        res.json({
            error: null,
            data: {
                id_exhibition: ex.id_exhibition,
                title: ex.title || null,
                statement: ex.statement || null,
                translations_exhibition: ex.translations_exhibition || null,
                artist: personOf(ex.artist),
                published,
                pieces
            }
        });
    } catch (err) {
        console.error('gallery - exhibition:', err);
        res.status(500).json({ error: 'Error al cargar la exposición' });
    }
}

// ---------- the artist's own exhibition ----------

// Super admins have no limits: their own gallery, or one they prepare.
const unlimited = (req) => !!req.galleryAdmin || roleSnapshot(req.galleryUser).isSuperAdmin;

async function mineData(req) {
    const ex = await exhibitionOfArtist(req.galleryUser.id_user, { create: true });
    const free = unlimited(req);
    const person = req.galleryUser;
    return {
        id_exhibition: ex.id_exhibition,
        title: ex.title || null,
        statement: ex.statement || null,
        translations_exhibition: ex.translations_exhibition || null,
        artist: personOf(person),
        pieces: await piecesOf(ex.id_exhibition, { withReview: true }),
        // null: no limit (super admins).
        pieces_max: free ? null : PIECES_MAX,
        piece_works_max: free ? null : PIECE_WORKS_MAX,
        // Visible to everyone (super admins decide).
        published: ex.published_exhibition === true || ex.published_exhibition === 1,
        // One the magazine prepares on their behalf (not accepted yet).
        prepared: !!ex.prepared_by,
        // Its review (utils/review.js): 'draft' | 'pending' | 'approved' |
        // 'rejected', the reason it was sent back, who has approved it.
        review_status: ex.review_status_exhibition || 'approved',
        rejection_reason: ex.rejection_reason_exhibition || null,
        review_state: ex.review_status_exhibition === 'pending'
            ? (await contentReview.reviewStates('exhibition', [ex.id_exhibition], actorOf(req).id_user)).get(ex.id_exhibition) || null
            : null,
        // Prepared on their behalf: where the invitation stands.
        ...(req.galleryAdmin ? {
            offered_at: ex.offered_at || null,
            invitation: {
                email_user: person.email_user,
                is_artist: roleSnapshot(person).isArtist,
                has_signed_in: hasSignedIn(person),
                artist_invite_status: person.artist_invite_status || null,
                email_sent_at: person.artist_invite_email_sent_at || null
            }
        } : {})
    };
}

const reply = async (req, res, success) => res.json({ error: null, data: await mineData(req), ...(success ? { success } : {}) });

/** GET /gallery/mine — artists: their exhibition, its obras and every illustration with its review. */
async function mine(req, res) {
    try {
        await reply(req, res);
    } catch (err) {
        console.error('gallery - mine:', err);
        res.status(500).json({ error: 'Error al cargar tu exposición' });
    }
}

/** PATCH /gallery/mine { title, statement, translations } — artists: the exhibition's text. */
async function updateMine(req, res) {
    try {
        const title = req.body?.title !== undefined ? cleanName(req.body.title) : undefined;
        const statement = req.body?.statement !== undefined ? cleanText(req.body.statement) : undefined;
        if (title !== undefined && title.length > TITLE_MAX) {
            return res.status(400).json({ error: `El título es demasiado largo (máximo ${TITLE_MAX} caracteres)`, code: 'title_too_long' });
        }
        if (statement !== undefined && statement.length > STATEMENT_MAX) {
            return res.status(400).json({ error: `El texto es demasiado largo (máximo ${STATEMENT_MAX} caracteres)`, code: 'statement_too_long' });
        }
        const translations = normalizeTranslations('exhibition', req.body?.translations);
        const ex = await exhibitionOfArtist(req.galleryUser.id_user, { create: true });
        await ex.update({
            ...(title !== undefined ? { title: title || null } : {}),
            ...(statement !== undefined ? { statement: statement || null } : {}),
            ...(translations !== undefined ? { translations_exhibition: translations } : {})
        });
        await changed(req, ex.id_exhibition);
        await reply(req, res, 'Exposición guardada');
    } catch (err) {
        console.error('gallery - updateMine:', err);
        res.status(500).json({ error: 'Error al guardar la exposición' });
    }
}

// --- obras ---

// The obra :id of the artist's exhibition (404 otherwise).
async function ownPiece(req, res, id = req.params.id) {
    const ex = await exhibitionOfArtist(req.galleryUser.id_user);
    const piece = ex && id && await gallery_piece_model.findOne({ where: { id_piece: id, exhibition_id: ex.id_exhibition } });
    if (!piece) {
        res.status(404).json({ error: 'Esta obra no existe' });
        return null;
    }
    return piece;
}

function checkPieceTitle(value, res) {
    const title = cleanName(value);
    if (title.length > WORK_TITLE_MAX) {
        res.status(400).json({ error: `El título es demasiado largo (máximo ${WORK_TITLE_MAX} caracteres)`, code: 'title_too_long' });
        return undefined;
    }
    return title;
}

/** POST /gallery/mine/pieces { title } — artists: a new obra (up to PIECES_MAX). */
async function addPiece(req, res) {
    try {
        const title = checkPieceTitle(req.body?.title, res);
        if (title === undefined) return;
        const ex = await exhibitionOfArtist(req.galleryUser.id_user, { create: true });
        const count = await gallery_piece_model.count({ where: { exhibition_id: ex.id_exhibition } });
        if (!unlimited(req) && count >= PIECES_MAX) {
            return res.status(409).json({ error: `Una exposición tiene como mucho ${PIECES_MAX} obras`, code: 'pieces_full' });
        }
        const last = await gallery_piece_model.max('position_piece', { where: { exhibition_id: ex.id_exhibition } });
        await gallery_piece_model.create({
            exhibition_id: ex.id_exhibition,
            title_piece: title || null,
            translations_piece: normalizeTranslations('piece', req.body?.translations) ?? null,
            position_piece: Number.isFinite(last) ? last + 1 : 0
        });
        await changed(req, ex.id_exhibition);
        await reply(req, res, 'Obra creada: añádele sus ilustraciones');
    } catch (err) {
        console.error('gallery - addPiece:', err);
        res.status(500).json({ error: 'Error al crear la obra' });
    }
}

/** PATCH /gallery/mine/pieces/:id { title?, translations? } — artists: the obra's title (no review). */
async function updatePiece(req, res) {
    try {
        const piece = await ownPiece(req, res);
        if (!piece) return;
        const changes = {};
        if (req.body?.title !== undefined) {
            const title = checkPieceTitle(req.body.title, res);
            if (title === undefined) return;
            changes.title_piece = title || null;
        }
        const translations = normalizeTranslations('piece', req.body?.translations);
        if (translations !== undefined) changes.translations_piece = translations;
        await piece.update(changes);
        await changed(req, piece.exhibition_id);
        await reply(req, res, 'Obra guardada');
    } catch (err) {
        console.error('gallery - updatePiece:', err);
        res.status(500).json({ error: 'Error al guardar la obra' });
    }
}

/** DELETE /gallery/mine/pieces/:id — artists: an obra and its illustrations. */
async function removePiece(req, res) {
    try {
        const piece = await ownPiece(req, res);
        if (!piece) return;
        const works = await gallery_work_model.findAll({ where: { piece_id: piece.id_piece }, attributes: ['image_work'] });
        await gallery_work_model.destroy({ where: { piece_id: piece.id_piece } });
        await piece.destroy();
        works.forEach((w) => removeWorkImage(w.image_work));
        await changed(req, piece.exhibition_id);
        await reply(req, res, 'Obra eliminada');
    } catch (err) {
        console.error('gallery - removePiece:', err);
        res.status(500).json({ error: 'Error al eliminar la obra' });
    }
}

// Saves an order: `ids` must be exactly those rows.
async function saveOrder(rows, idOf, ids, update) {
    const own = new Set(rows.map(idOf));
    if (!ids || ids.length !== own.size || !ids.every((id) => own.has(id))) return false;
    await Promise.all(ids.map((id, i) => update(id, i)));
    return true;
}

/** PATCH /gallery/mine/pieces/order { ids } — artists: the order of their obras. */
async function reorderPieces(req, res) {
    try {
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : null;
        const ex = await exhibitionOfArtist(req.galleryUser.id_user);
        const pieces = ex ? await gallery_piece_model.findAll({ where: { exhibition_id: ex.id_exhibition } }) : [];
        const ok = await saveOrder(pieces, (p) => p.id_piece, ids,
            (id, i) => gallery_piece_model.update({ position_piece: i }, { where: { id_piece: id } }));
        if (!ok) return res.status(400).json({ error: 'El orden no coincide con tus obras' });
        await changed(req, ex.id_exhibition);
        await reply(req, res, 'Orden guardado');
    } catch (err) {
        console.error('gallery - reorderPieces:', err);
        res.status(500).json({ error: 'Error al guardar el orden' });
    }
}

/** PATCH /gallery/mine/pieces/:id/order { ids } — artists: the order of an obra's illustrations. */
async function reorderWorks(req, res) {
    try {
        const piece = await ownPiece(req, res);
        if (!piece) return;
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : null;
        const works = await gallery_work_model.findAll({ where: { piece_id: piece.id_piece } });
        const ok = await saveOrder(works, (w) => w.id_work, ids,
            (id, i) => gallery_work_model.update({ position_work: i }, { where: { id_work: id }, silent: true }));
        if (!ok) return res.status(400).json({ error: 'El orden no coincide con las ilustraciones de la obra' });
        await changed(req, piece.exhibition_id);
        await reply(req, res, 'Orden guardado');
    } catch (err) {
        console.error('gallery - reorderWorks:', err);
        res.status(500).json({ error: 'Error al guardar el orden' });
    }
}

// --- illustrations ---

// Title and description from the body (only those sent); undefined after a 400.
function textsOf(body, res) {
    const out = {};
    if (body?.title !== undefined) {
        const title = cleanName(body.title);
        if (title.length > WORK_TITLE_MAX) {
            res.status(400).json({ error: `El título es demasiado largo (máximo ${WORK_TITLE_MAX} caracteres)`, code: 'title_too_long' });
            return undefined;
        }
        out.title_work = title || null;
    }
    if (body?.description !== undefined) {
        const description = cleanText(body.description);
        if (description.length > WORK_DESCRIPTION_MAX) {
            res.status(400).json({ error: `La descripción es demasiado larga (máximo ${WORK_DESCRIPTION_MAX} caracteres)`, code: 'description_too_long' });
            return undefined;
        }
        out.description_work = description || null;
    }
    // In English and Basque (a JSON string in the multipart form).
    const translations = normalizeTranslations('work', body?.translations);
    if (translations !== undefined) out.translations_work = translations;
    return out;
}

// Room for one more illustration in the obra (super admins: always).
async function pieceHasRoom(req, res, piece) {
    if (unlimited(req)) return true;
    const count = await gallery_work_model.count({ where: { piece_id: piece.id_piece } });
    if (count < PIECE_WORKS_MAX) return true;
    res.status(409).json({ error: `Una obra tiene como mucho ${PIECE_WORKS_MAX} ilustraciones`, code: 'piece_full' });
    return false;
}

/**
 * POST /gallery/mine/works (multipart: image, piece_id, title?, description?)
 * — artists: a new illustration in one of their obras, to review.
 */
async function addWork(req, res) {
    try {
        if (!req.file) return res.status(400).json({ error: 'Falta la imagen de la ilustración', code: 'image_required' });
        const piece = await ownPiece(req, res, req.body?.piece_id);
        if (!piece) return;
        const texts = textsOf(req.body, res);
        if (!texts) return;
        if (!(await pieceHasRoom(req, res, piece))) return;
        let saved;
        try {
            saved = await saveWorkImage(req.file.buffer);
        } catch (err) {
            console.error('gallery - addWork image:', err.message);
            return res.status(400).json({ error: 'No se pudo leer la imagen', code: 'bad_image' });
        }
        const last = await gallery_work_model.max('position_work', { where: { piece_id: piece.id_piece } });
        await gallery_work_model.create({
            exhibition_id: piece.exhibition_id,
            piece_id: piece.id_piece,
            image_work: saved.file,
            title_work: texts.title_work ?? null,
            description_work: texts.description_work ?? null,
            translations_work: texts.translations_work ?? null,
            width_px: saved.width,
            height_px: saved.height,
            position_work: Number.isFinite(last) ? last + 1 : 0,
            ...reviewOnSave(req)
        });
        await changed(req, piece.exhibition_id);
        await reply(req, res, 'Ilustración subida');
    } catch (err) {
        console.error('gallery - addWork:', err);
        res.status(500).json({ error: 'Error al subir la ilustración' });
    }
}

async function ownWork(req, res) {
    const ex = await exhibitionOfArtist(req.galleryUser.id_user);
    const work = ex && await gallery_work_model.findOne({ where: { id_work: req.params.id, exhibition_id: ex.id_exhibition } });
    if (!work) {
        res.status(404).json({ error: 'Esta ilustración no existe' });
        return null;
    }
    return work;
}

/**
 * PATCH /gallery/mine/works/:id (multipart: image?, title?, description?,
 * piece_id?) — artists: change an illustration (back to review), or move it
 * to another of their obras (the image doesn't change: no review).
 */
async function updateWork(req, res) {
    try {
        const work = await ownWork(req, res);
        if (!work) return;
        const texts = textsOf(req.body, res);
        if (!texts) return;
        const changes = {};
        for (const [key, value] of Object.entries(texts)) {
            const same = key === 'translations_work'
                ? JSON.stringify(value || null) === JSON.stringify(work[key] || null)
                : (value || null) === (work[key] || null);
            if (!same) changes[key] = value;
        }
        let move = null;
        if (req.body?.piece_id !== undefined && Number(req.body.piece_id) !== work.piece_id) {
            const target = await ownPiece(req, res, req.body.piece_id);
            if (!target) return;
            if (!(await pieceHasRoom(req, res, target))) return;
            const last = await gallery_work_model.max('position_work', { where: { piece_id: target.id_piece } });
            move = { piece_id: target.id_piece, position_work: Number.isFinite(last) ? last + 1 : 0 };
        }
        let oldFile = null;
        if (req.file) {
            let saved;
            try {
                saved = await saveWorkImage(req.file.buffer);
            } catch (err) {
                console.error('gallery - updateWork image:', err.message);
                return res.status(400).json({ error: 'No se pudo leer la imagen', code: 'bad_image' });
            }
            oldFile = work.image_work;
            Object.assign(changes, { image_work: saved.file, width_px: saved.width, height_px: saved.height });
        }
        const reviewed = Object.keys(changes).length > 0;
        if (reviewed || move) {
            await work.update({ ...changes, ...(move || {}), ...(reviewed ? reviewOnSave(req) : {}) });
            if (oldFile) removeWorkImage(oldFile);
            await changed(req, work.exhibition_id);
        }
        await reply(req, res, move && !reviewed ? 'Ilustración movida' : 'Ilustración guardada');
    } catch (err) {
        console.error('gallery - updateWork:', err);
        res.status(500).json({ error: 'Error al guardar la ilustración' });
    }
}

/** DELETE /gallery/mine/works/:id — artists: take an illustration down. */
async function removeWork(req, res) {
    try {
        const work = await ownWork(req, res);
        if (!work) return;
        const file = work.image_work;
        await work.destroy();
        removeWorkImage(file);
        await changed(req, work.exhibition_id);
        await reply(req, res, 'Ilustración eliminada');
    } catch (err) {
        console.error('gallery - removeWork:', err);
        res.status(500).json({ error: 'Error al eliminar la ilustración' });
    }
}

// ---------- review (super admins) ----------
// The whole exhibition is approved by EVERY super admin (utils/review.js):
// each one approves it; it's published once they all have — or at once by
// the president («Publicar ya»); any of them can send it back with a reason.

const pendingExhibitions = () => gallery_exhibition_model.findAll({
    where: { review_status_exhibition: 'pending' },
    include: [{ model: user_model, as: 'artist', attributes: [...PERSON, 'is_artist'] }],
    order: [['updated_at', 'ASC']]
});

/** GET /gallery/review — super admins: the exhibitions waiting for review,
 *  each with all its obras and illustrations and who has approved it. */
async function reviewList(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const rows = await pendingExhibitions();
        const states = await contentReview.reviewStates('exhibition', rows.map((ex) => ex.id_exhibition), admin.id_user);
        const data = [];
        for (const ex of rows) {
            data.push({
                id_exhibition: ex.id_exhibition,
                title: ex.title || null,
                statement: ex.statement || null,
                artist: personOf(ex.artist),
                // A gallery the magazine prepares on their behalf (not accepted yet).
                prepared: !!ex.prepared_by,
                published: ex.published_exhibition === true || ex.published_exhibition === 1,
                pieces: await piecesOf(ex.id_exhibition),
                review_state: states.get(ex.id_exhibition) || null,
                updated_at: ex.updated_at
            });
        }
        res.json({ error: null, data });
    } catch (err) {
        console.error('gallery - reviewList:', err);
        res.status(500).json({ error: 'Error al cargar las exposiciones' });
    }
}

// How many exhibitions wait for this super admin's approval.
async function pendingFor(adminId) {
    const rows = await pendingExhibitions();
    if (!rows.length) return 0;
    const states = await contentReview.reviewStates('exhibition', rows.map((ex) => ex.id_exhibition), adminId);
    return rows.filter((ex) => !states.get(ex.id_exhibition)?.approved_by_me).length;
}

/** GET /gallery/review/count — super admins: exhibitions waiting for them. */
async function reviewCount(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        res.json({ error: null, data: { pending: await pendingFor(admin.id_user) } });
    } catch (err) {
        console.error('gallery - reviewCount:', err);
        res.status(500).json({ error: 'Error al contar las exposiciones' });
    }
}

/** POST /gallery/review/exhibitions/:id { decision: approve|reject, reason?,
 *  now? } — super admins (now: the president, «Publicar ya»). */
async function review(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const decision = req.body?.decision;
        if (decision !== 'approve' && decision !== 'reject') {
            return res.status(400).json({ error: "La decisión debe ser 'approve' o 'reject'" });
        }
        const ex = await gallery_exhibition_model.findByPk(req.params.id);
        if (!ex) return res.status(404).json({ error: 'Esta exposición no existe' });
        if (ex.review_status_exhibition !== 'pending') {
            return res.status(409).json({ error: 'Esta exposición no está esperando revisión', code: 'not_pending' });
        }
        if (decision === 'reject') {
            await contentReview.returnItem('exhibition', ex, cleanText(req.body?.reason).slice(0, REASON_MAX) || null);
            return res.json({ error: null, success: 'Exposición devuelta a su artista' });
        }
        const result = await contentReview.approve('exhibition', ex, admin, { now: req.body?.now === true });
        if (result.error) return res.status(403).json({ error: 'Solo la presidencia puede publicar sin esperar a los demás super admins', code: result.error });
        res.json({
            error: null,
            success: result.published ? 'Exposición aprobada y publicada' : 'Exposición aprobada: falta que la aprueben los demás super admins'
        });
    } catch (err) {
        console.error('gallery - review:', err);
        res.status(500).json({ error: 'Error al revisar la exposición' });
    }
}

/**
 * POST /gallery/mine/submit, /gallery/for/:userId/submit { review? } — the
 * exhibition to review (a draft, or one sent back): every super admin
 * approves it — a super admin sending it approves it; the president publishes
 * it, unless they ask for the others' review (`review: true` — then even a
 * published one goes back to review, to have its changes checked).
 */
async function submit(req, res) {
    try {
        const ex = await exhibitionOfArtist(req.galleryUser.id_user);
        if (!ex) return res.status(404).json({ error: 'Esta persona no tiene una galería', code: 'no_gallery' });
        if (!(await gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition } }))) {
            return res.status(409).json({ error: 'Sube al menos una ilustración antes de enviarla', code: 'empty_gallery' });
        }
        const wantsReview = req.body?.review === true && roleSnapshot(actorOf(req)).isPresident;
        const allowed = ['draft', 'rejected', ...(wantsReview ? ['approved'] : [])];
        if (!allowed.includes(ex.review_status_exhibition)) {
            return res.status(409).json({ error: ex.review_status_exhibition === 'pending' ? 'Ya está en revisión' : 'Ya está publicada', code: 'not_draft' });
        }
        const { published } = await contentReview.submit('exhibition', ex, actorOf(req), null, { review: wantsReview });
        await reply(req, res, published ? 'Exposición publicada' : 'Exposición enviada a revisión: se publicará cuando la aprueben todos los super admins');
    } catch (err) {
        console.error('gallery - submit:', err);
        res.status(500).json({ error: 'Error al enviar la exposición a revisión' });
    }
}

// ---------- the bell ----------

/**
 * GET /gallery/feed — for the bell: the artist's works reviewed since they
 * last looked and readers' new comments and likes on their exhibition
 * (artistActivity), and (super admins) how many works wait for review.
 * Never 401: signed out, all empty.
 */
async function feed(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.json({ error: null, data: { reviews: [], pending_review: 0, activity: null } });
        const role = roleSnapshot(user);
        let reviews = [];
        let activity = null;
        const ex = role.isArtist ? await exhibitionOfArtist(user.id_user) : null;
        // Not theirs yet while the magazine prepares it. Their exhibition was
        // published or sent back (every super admin's review).
        if (ex && !ex.prepared_by) {
            if (!ex.review_seen_exhibition && ['approved', 'rejected'].includes(ex.review_status_exhibition)) {
                reviews = [{
                    id_exhibition: ex.id_exhibition,
                    status: ex.review_status_exhibition,
                    rejection_reason: ex.rejection_reason_exhibition || null,
                    updated_at: ex.updated_at
                }];
            }
            activity = await artistActivity(ex);
        }
        // Super admins: the exhibitions waiting for their approval.
        const pending_review = role.isSuperAdmin ? await pendingFor(user.id_user) : 0;
        res.json({ error: null, data: { reviews, pending_review, activity } });
    } catch (err) {
        console.error('gallery - feed:', err);
        res.status(500).json({ error: 'Error al cargar los avisos de la galería' });
    }
}

/** POST /gallery/feed/reviews-seen — artists: they've seen their reviews. */
async function reviewsSeen(req, res) {
    try {
        const ex = await exhibitionOfArtist(req.galleryUser.id_user);
        if (ex && !ex.review_seen_exhibition) await ex.update({ review_seen_exhibition: true }, { silent: true });
        res.json({ error: null, data: { ok: true } });
    } catch (err) {
        console.error('gallery - reviewsSeen:', err);
        res.status(500).json({ error: 'Error al guardar' });
    }
}

// ---------- invitations ----------

const hasSignedIn = (u) => !!(u.google_id || u.pass_user);

// The gallery of someone not (yet) an artist: { id_exhibition, title,
// pieces_count (obras), works_count (illustrations), prepared } or null.
const galleryShape = (ex, piecesCount, worksCount) => (ex
    ? {
        id_exhibition: ex.id_exhibition, title: ex.title || null, pieces_count: piecesCount, works_count: worksCount,
        prepared: !!ex.prepared_by,
        published: ex.published_exhibition === true || ex.published_exhibition === 1,
        review_status: ex.review_status_exhibition || 'approved',
        offered_at: ex.offered_at || null
    }
    : null);
async function galleryOf(userId) {
    const ex = await exhibitionOfArtist(userId);
    if (!ex) return null;
    const [pieces, works] = await Promise.all([
        gallery_piece_model.count({ where: { exhibition_id: ex.id_exhibition } }),
        gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition } })
    ]);
    return galleryShape(ex, pieces, works);
}

/** Deletes an exhibition, its works and their images. */
export async function removeExhibition(ex) {
    const works = await gallery_work_model.findAll({ where: { exhibition_id: ex.id_exhibition }, attributes: ['image_work'] });
    await gallery_work_model.destroy({ where: { exhibition_id: ex.id_exhibition } });
    await ex.destroy();
    works.forEach((w) => removeWorkImage(w.image_work));
}

const invitationOf = (u, gallery = null) => ({
    id_user: u.id_user,
    name_user: u.name_user,
    email_user: u.email_user,
    image_user: u.image_user || null,
    is_artist: roleSnapshot(u).isArtist,
    artist_invite_status: u.artist_invite_status || null,
    artist_invited_at: u.artist_invited_at || null,
    artist_invite_email_sent_at: u.artist_invite_email_sent_at || null,
    has_signed_in: hasSignedIn(u),
    gallery
});

// Sends the email (telling them about the gallery prepared for them, if there
// is one) and records when it went out (only if it did).
async function sendInvitation(user, inviter) {
    const ex = await exhibitionOfArtist(user.id_user);
    const prepared = !!(ex?.prepared_by && ex.offered_at);
    const sent = await sendArtistInvitationEmail(user.email_user, user.name_user, inviter?.name_user, { gallery: prepared });
    if (sent) await user.update({ artist_invite_email_sent_at: new Date() });
    return sent;
}

/**
 * POST /gallery/invite { name, email, gallery? } — super admins: invite a
 * visual artist (an email goes out). With gallery: true, create instead the
 * gallery they'll prepare on the artist's behalf — for someone new, someone
 * invited or an artist without a gallery of their own — and send nothing:
 * the invitation goes when it's ready (POST /gallery/for/:userId/offer).
 */
async function invite(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const withGallery = req.body?.gallery === true;
        const name = cleanName(req.body?.name);
        const email = cleanEmail(req.body?.email);
        if (name.length < 2 || name.length > 100) {
            return res.status(400).json({ error: 'El nombre debe tener entre 2 y 100 caracteres', code: 'invalid_name' });
        }
        if (!emailRegex.test(email) || email.length > 255) {
            return res.status(400).json({ error: 'El email no es válido', code: 'invalid_email' });
        }
        let user = await user_model.findOne({ where: { email_user: email } });
        if (user && withGallery) {
            const own = await exhibitionOfArtist(user.id_user);
            if (own && !own.prepared_by) {
                return res.status(409).json({ error: `${user.name_user} ya gestiona su galería`, code: 'artist_manages', data: invitationOf(user) });
            }
        }
        if (user) {
            if (roleSnapshot(user).isArtist && !withGallery) {
                return res.status(409).json({ error: `${user.name_user} ya es artista de la galería`, code: 'already_artist', data: invitationOf(user) });
            }
            if (user.artist_invite_status === 'pending' && !withGallery) {
                return res.status(409).json({ error: `${user.name_user} ya tiene una invitación pendiente`, code: 'already_invited', data: invitationOf(user) });
            }
            // A reader, an author… or someone who declined before: invite their
            // account (an artist already is one: nothing to change).
            if (!roleSnapshot(user).isArtist && user.artist_invite_status !== 'pending') await user.update({
                artist_invite_status: 'pending',
                artist_invited_by: admin.id_user,
                artist_invited_at: new Date(),
                artist_invite_email_sent_at: null
            });
        } else {
            const sameName = await user_model.findOne({ where: { name_user: name } });
            if (sameName) {
                return res.status(409).json({ error: `Ya hay una cuenta llamada «${name}». Usa un nombre que la distinga.`, code: 'name_taken' });
            }
            // A Google account without a password: the first Google sign-in with
            // this email links to it (google_oauth_controller.js).
            user = await user_model.create({
                name_user: name,
                email_user: email,
                pass_user: null,
                google_id: null,
                auth_provider: 'google',
                email_verified: false,
                location_user: '',
                age_user: 18,
                artist_invite_status: 'pending',
                artist_invited_by: admin.id_user,
                artist_invited_at: new Date(),
                // Not theirs yet: the newsletter starts on their first sign-in.
                receives_newsletter: false
            });
        }
        if (withGallery) {
            await exhibitionOfArtist(user.id_user, { create: true, preparedBy: admin.id_user });
            return res.json({
                error: null,
                data: invitationOf(user, await galleryOf(user.id_user)),
                emailSent: null,
                success: 'Galería creada: prepárala y envíale la invitación cuando esté lista'
            });
        }
        const emailSent = await sendInvitation(user, admin);
        res.json({
            error: null,
            data: invitationOf(user, await galleryOf(user.id_user)),
            emailSent,
            success: emailSent
                ? `Invitación enviada a ${user.email_user}`
                : `Invitación guardada, pero el email no se pudo enviar a ${user.email_user}`
        });
    } catch (err) {
        console.error('gallery - invite:', err);
        res.status(500).json({ error: 'Error al invitar a la o el artista', details: err.message });
    }
}

/** GET /gallery/invitations — super admins: the artists and their invitations. */
async function invitations(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const users = await user_model.findAll({
            where: { [Op.or]: [{ is_artist: true }, { artist_invite_status: { [Op.ne]: null } }] },
            order: [['name_user', 'ASC']]
        });
        // Their galleries: their own, or prepared on their behalf.
        const ids = users.map((u) => u.id_user);
        const exhibitions = ids.length ? await gallery_exhibition_model.findAll({
            where: { user_id: ids },
            include: [
                { model: gallery_piece_model, as: 'pieces', attributes: ['id_piece'] },
                { model: gallery_work_model, as: 'works', attributes: ['id_work'] }
            ]
        }) : [];
        const galleries = new Map(exhibitions.map((ex) => [ex.user_id, galleryShape(ex, ex.pieces.length, ex.works.length)]));
        res.json({ error: null, data: users.map((u) => invitationOf(u, galleries.get(u.id_user) || null)) });
    } catch (err) {
        console.error('gallery - invitations:', err);
        res.status(500).json({ error: 'Error al cargar las invitaciones' });
    }
}

/** POST /gallery/invitations/:id/resend { email? } — super admins. */
async function resend(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const user = await user_model.findByPk(req.params.id);
        if (!user || user.artist_invite_status !== 'pending') {
            return res.status(404).json({ error: 'Esta persona no tiene una invitación pendiente' });
        }
        const email = req.body?.email !== undefined ? cleanEmail(req.body.email) : null;
        if (email && email !== cleanEmail(user.email_user)) {
            if (!emailRegex.test(email)) return res.status(400).json({ error: 'El email no es válido', code: 'invalid_email' });
            if (hasSignedIn(user)) {
                return res.status(409).json({ error: 'Esta persona ya ha iniciado sesión: su email no se puede cambiar', code: 'signed_in' });
            }
            if (await user_model.findOne({ where: { email_user: email } })) {
                return res.status(409).json({ error: `Ya hay una cuenta con el email ${email}`, code: 'email_taken' });
            }
            await user.update({ email_user: email });
        }
        await user.update({ artist_invited_at: new Date() });
        const inviter = user.artist_invited_by ? await user_model.findByPk(user.artist_invited_by) : admin;
        if (!(await sendInvitation(user, inviter || admin))) {
            return res.status(502).json({ error: 'El email de invitación no se pudo enviar', data: invitationOf(user, await galleryOf(user.id_user)) });
        }
        res.json({ error: null, data: invitationOf(user, await galleryOf(user.id_user)), success: `Invitación enviada a ${user.email_user}` });
    } catch (err) {
        console.error('gallery - resend:', err);
        res.status(500).json({ error: 'Error al reenviar la invitación' });
    }
}

/** POST /gallery/invitations/send-unsent — super admins: pending ones whose email isn't recorded as sent. */
async function sendUnsent(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const users = (await user_model.findAll({
            where: { artist_invite_status: 'pending', artist_invite_email_sent_at: null }
        })).filter((u) => !hasSignedIn(u));
        const sent = [];
        const failed = [];
        for (const user of users) {
            const inviter = user.artist_invited_by ? await user_model.findByPk(user.artist_invited_by) : admin;
            (await sendInvitation(user, inviter || admin) ? sent : failed).push(invitationOf(user));
        }
        res.json({
            error: null,
            data: { sent, failed },
            success: failed.length
                ? `Enviadas: ${sent.length}. No se pudieron enviar: ${failed.length}`
                : `Invitaciones enviadas: ${sent.length}`
        });
    } catch (err) {
        console.error('gallery - sendUnsent:', err);
        res.status(500).json({ error: 'Error al enviar las invitaciones' });
    }
}

/**
 * POST /gallery/for/:userId — super admins: create the gallery of an artist
 * (or someone invited) to prepare it on their behalf. Hidden, and nobody is
 * told until it's sent (…/offer). Already prepared: nothing new.
 */
async function prepareFor(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const user = await galleryPerson(req.params.userId, res);
        if (!user) return;
        const existing = await exhibitionOfArtist(user.id_user);
        if (existing && !existing.prepared_by) {
            return res.status(409).json({ error: `${user.name_user} ya gestiona su galería`, code: 'artist_manages' });
        }
        if (!existing) await exhibitionOfArtist(user.id_user, { create: true, preparedBy: admin.id_user });
        res.json({
            error: null,
            data: invitationOf(user, await galleryOf(user.id_user)),
            emailSent: null,
            success: existing ? null : 'Galería creada: prepárala y envíale la invitación cuando esté lista'
        });
    } catch (err) {
        console.error('gallery - prepareFor:', err);
        res.status(500).json({ error: 'Error al crear la galería' });
    }
}

/** POST /gallery/for/:userId/publish { published } — super admins (on behalf): show or hide it. */
async function publishPrepared(req, res) {
    try {
        const published = req.body?.published === true;
        const ex = req.galleryExhibition;
        await ex.update({ published_exhibition: published });
        // Not approved yet: publishing it is sending it to every super
        // admin's review (the president publishes it at once).
        let inReview = false;
        if (published && ['draft', 'rejected'].includes(ex.review_status_exhibition)
            && await gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition } })) {
            inReview = !(await contentReview.submit('exhibition', ex, req.galleryAdmin)).published;
        } else if (published && ex.review_status_exhibition === 'pending') inReview = true;
        if (published) await stampPublished(ex.id_exhibition);
        await reply(req, res, !published ? 'Galería oculta: solo la veis las super admins'
            : inReview ? 'Galería enviada a revisión: se publicará cuando la aprueben todos los super admins'
            : 'Galería publicada: la ve todo el mundo');
    } catch (err) {
        console.error('gallery - publishPrepared:', err);
        res.status(500).json({ error: 'Error al guardar la exposición' });
    }
}

/** POST /gallery/exhibitions/:id/publish { published } — super admins: show or hide any exhibition. */
async function publish(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const ex = await gallery_exhibition_model.findByPk(req.params.id);
        if (!ex) return res.status(404).json({ error: 'Esta exposición no existe' });
        const published = req.body?.published === true;
        await ex.update({ published_exhibition: published });
        // Not approved yet: showing it is sending it to the review.
        let inReview = false;
        if (published && ['draft', 'rejected'].includes(ex.review_status_exhibition)
            && await gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition } })) {
            inReview = !(await contentReview.submit('exhibition', ex, admin)).published;
        } else if (published && ex.review_status_exhibition === 'pending') inReview = true;
        if (published) await stampPublished(ex.id_exhibition);
        const user = await user_model.findByPk(ex.user_id);
        res.json({
            error: null,
            data: user ? invitationOf(user, await galleryOf(user.id_user)) : null,
            success: !published ? 'Galería oculta: solo la veis las super admins'
                : inReview ? 'Galería enviada a revisión: se publicará cuando la aprueben todos los super admins'
                : 'Galería publicada: la ve todo el mundo'
        });
    } catch (err) {
        console.error('gallery - publish:', err);
        res.status(500).json({ error: 'Error al guardar la exposición' });
    }
}

/**
 * POST /gallery/for/:userId/offer — super admins (on behalf): the gallery is
 * ready — ask its artist to accept it (email + the invitation they see when
 * signing in). Again: sends it again.
 */
async function offer(req, res) {
    try {
        const user = req.galleryUser;
        const admin = req.galleryAdmin;
        const ex = req.galleryExhibition;
        // Only one the magazine prepares is offered (an artist's own is theirs).
        if (!ex.prepared_by) return res.status(409).json({ error: `${user.name_user} ya gestiona su galería`, code: 'artist_manages' });
        if (!(await gallery_work_model.count({ where: { exhibition_id: ex.id_exhibition } }))) {
            return res.status(409).json({ error: 'Sube al menos una ilustración antes de enviarla', code: 'empty_gallery' });
        }
        if (user.artist_invite_status !== 'pending') {
            await user.update({
                artist_invite_status: 'pending',
                artist_invited_by: admin.id_user,
                artist_invited_at: new Date(),
                artist_invite_email_sent_at: null
            });
        }
        await ex.update({ offered_at: new Date() });
        const emailSent = await sendInvitation(user, admin);
        await reply(req, res, emailSent
            ? `Invitación enviada a ${user.email_user}`
            : `Invitación guardada, pero el email no se pudo enviar a ${user.email_user}`);
    } catch (err) {
        console.error('gallery - offer:', err);
        res.status(500).json({ error: 'Error al enviar la invitación' });
    }
}

/**
 * GET /gallery/invitation — the signed-in user's pending artist invitation, or
 * data: null (also signed out: never a 401).
 */
async function myInvitation(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.json({ error: null, data: null });
        // A gallery the magazine prepared and sent them: theirs to accept,
        // artist or not.
        const ex = await exhibitionOfArtist(user.id_user);
        const offered = !!(ex?.prepared_by && ex.offered_at);
        if (user.artist_invite_status !== 'pending' && !offered) return res.json({ error: null, data: null });
        // Made artist by a super admin before answering: the invitation is done.
        if (roleSnapshot(user).isArtist && !offered) {
            await user.update({ artist_invite_status: 'accepted', email_verified: true });
            return res.json({ error: null, data: null });
        }
        const inviter = user.artist_invited_by
            ? await user_model.findByPk(user.artist_invited_by, { attributes: ['id_user', 'name_user'] })
            : null;
        const gallery = await galleryOf(user.id_user);
        res.json({
            error: null,
            data: {
                status: 'pending', invited_at: user.artist_invited_at, inviter,
                // A gallery prepared and sent to them: { title, pieces_count, works_count, published }.
                gallery: offered ? { title: gallery.title, pieces_count: gallery.pieces_count, works_count: gallery.works_count, published: gallery.published } : null
            }
        });
    } catch (err) {
        console.error('gallery - myInvitation:', err);
        res.status(500).json({ error: 'Error al obtener la invitación' });
    }
}

/** POST /gallery/invitation/respond { response: accept|decline } — returns the session user. */
async function respond(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para responder', code: 'login_required' });
        const response = req.body?.response;
        if (response !== 'accept' && response !== 'decline') {
            return res.status(400).json({ error: "La respuesta debe ser 'accept' o 'decline'" });
        }
        const ex = await exhibitionOfArtist(user.id_user);
        const prepared = !!ex?.prepared_by;
        const offered = prepared && !!ex.offered_at;
        if (user.artist_invite_status !== 'pending' && !offered) {
            return res.status(409).json({ error: 'No tienes ninguna invitación pendiente', code: 'no_invitation' });
        }
        if (response === 'accept') {
            await user.update({ is_artist: true, email_verified: true, artist_invite_status: 'accepted' });
            // A gallery sent to them is theirs now — published or hidden, as
            // the super admins left it. One still being prepared stays the
            // magazine's until it's sent.
            if (offered) await ex.update({ prepared_by: null });
            else if (!ex) await exhibitionOfArtist(user.id_user, { create: true });
            if (ex) await stampPublished(ex.id_exhibition);
            return res.json({
                error: null,
                data: sanitizeUserData(user),
                success: offered ? 'Galería aceptada: ahora la gestionas tú' : 'Invitación aceptada: ya puedes montar tu exposición en la galería'
            });
        }
        await user.update({ artist_invite_status: 'declined' });
        if (prepared) await removeExhibition(ex);
        res.json({ error: null, data: sanitizeUserData(user), success: 'Has rechazado la invitación' });
    } catch (err) {
        console.error('gallery - respond:', err);
        res.status(500).json({ error: 'Error al responder la invitación' });
    }
}

export default {
    submit,
    upload, artistOnly, ownGallery, onBehalf, publishPrepared, publish, offer,
    list, exhibition,
    mine, updateMine, addPiece, updatePiece, removePiece, reorderPieces,
    addWork, updateWork, removeWork, reorderWorks,
    reviewList, reviewCount, review,
    feed, reviewsSeen,
    invite, invitations, resend, sendUnsent, prepareFor, myInvitation, respond
};
