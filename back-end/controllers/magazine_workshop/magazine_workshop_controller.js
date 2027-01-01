// back-end/controllers/magazine_workshop/magazine_workshop_controller.js
import magazine_workshop_model from "../../models/magazine_workshop_model.js";
import workshop_author_model from "../../models/workshop_author_model.js";
import workshop_reservation_model from "../../models/workshop_reservation_model.js";
import workshop_block_model from "../../models/workshop_block_model.js";
import workshop_invitation_model from "../../models/workshop_invitation_model.js";
import workshop_spot_request_model from "../../models/workshop_spot_request_model.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import sequelize from "../../config/sequelize.js";
import reader_subscription_model, { liveSubscriptionWhere } from "../../models/reader_subscription_model.js";
import user_model from "../../models/user_model.js";
import { Op } from "sequelize";

import { deleteFile } from "../../utils/file_cleanup.js";
import contest_entry_model from "../../models/contest_entry_model.js";
import { removeEntries } from "./contest_entry_store.js";
import { entryArticles } from "./call_works.js";
import { standingOn } from "./workshop_allowance.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import * as review from "../../utils/review.js";
import { normalizeTranslations } from "../../utils/translations.js";

// The API's dates are UTC strings without a zone («2026-11-20 17:00:00»).
const utcDate = (v) => (v instanceof Date ? v : v ? new Date(String(v).replace(' ', 'T') + 'Z') : null);

// ── Contests (kind_workshop 'contest') ──
// Their days are plain days (no time): sign-ups open on the first, close
// after the second, and the jury announces the winners on the third. Days
// are compared as 'YYYY-MM-DD' against today in the magazine's time zone.
export const KINDS = ['workshop', 'contest'];
export const isContest = (w) => w?.kind_workshop === 'contest';
const todayDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const dayOf = (v) => {
    if (!v) return null;
    const s = v instanceof Date ? v.toISOString() : String(v);
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

// Where a contest stands: 'soon' (sign-ups not open yet), 'open', 'closed'
// (waiting for the jury) or 'resolved' (from the jury's day on).
export function contestPhase(w, today = todayDay()) {
    const start = dayOf(w?.registration_start_workshop);
    const end = dayOf(w?.registration_end_workshop);
    const jury = dayOf(w?.resolution_date_workshop);
    if (jury && today >= jury) return 'resolved';
    if (start && today < start) return 'soon';
    if (end && today > end) return 'closed';
    return 'open';
}

// What a contest awards: 1st, 2nd, 3rd place and an honorable mention, each
// with the prize (shown from the start) and who won it (from the jury's day).
export const AWARD_PLACES = ['first', 'second', 'third', 'mention'];
const AWARD_TEXT_MAX = 255;
const MENTION_WINNER_MAX = 1000;

export function parseAwards(raw) {
    let a = raw;
    if (typeof a === 'string') {
        try { a = JSON.parse(a); } catch { a = null; }
    }
    return a && typeof a === 'object' && !Array.isArray(a) ? a : null;
}

// Only the places with something in them; null when there's none.
function cleanAwards(raw) {
    const a = parseAwards(raw);
    if (!a) return null;
    const out = {};
    for (const place of AWARD_PLACES) {
        const prize = String(a[place]?.prize ?? '').trim().slice(0, AWARD_TEXT_MAX);
        const winner = String(a[place]?.winner ?? '').trim().slice(0, place === 'mention' ? MENTION_WINNER_MAX : AWARD_TEXT_MAX);
        if (prize || winner) out[place] = { prize: prize || null, winner: winner || null };
    }
    return Object.keys(out).length ? out : null;
}

// The awards without the winners (before the jury's day, for everyone but
// the contest's managers).
export function awardsWithoutWinners(raw) {
    const a = parseAwards(raw);
    if (!a) return null;
    const out = {};
    for (const place of AWARD_PLACES) if (a[place]?.prize) out[place] = { prize: a[place].prize, winner: null };
    return Object.keys(out).length ? out : null;
}

// Finished: its day is over (as on the cards: a workshop is "upcoming" all
// of its day); a contest, once the jury's day is over. Undated ones aren't
// finished. No booking, no extra places.
function isPastWorkshop(w) {
    if (isContest(w)) {
        const last = dayOf(w.resolution_date_workshop) || dayOf(w.registration_end_workshop);
        return !!last && todayDay() > last;
    }
    const d = utcDate(w?.date_workshop);
    if (!d || Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return d < new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// Who a workshop is for.
export const AUDIENCES = ['general', 'infantil'];

// A coordinate within range, or null (empty / invalid clears it).
const coord = (value, max) => {
    if (value === '' || value === null || value === undefined) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= max ? Number(n.toFixed(6)) : null;
};

async function loadWorkshopAuthors(workshopId) {
    const rows = await workshop_author_model.findAll({
        where: { workshop_id: workshopId },
        include: [{ model: user_model, as: 'user', attributes: ['id_user', 'name_user', 'image_user'] }],
        order: [['author_order', 'ASC']]
    });
    return rows.filter(r => r.user).map(r => ({
        id_user: r.user.id_user,
        name_user: r.user.name_user,
        image_user: r.user.image_user,
        author_order: r.author_order
    }));
}

async function loadWorkshopParticipants(workshopId) {
    const rows = await workshop_reservation_model.findAll({
        where: { workshop_id: workshopId },
        include: [{ model: user_model, as: 'user', attributes: ['id_user', 'name_user', 'image_user'] }],
        order: [['created_at', 'ASC'], ['id_reservation', 'ASC']]
    });
    return rows.filter(r => r.user).map(r => ({
        id_user: r.user.id_user,
        name_user: r.user.name_user,
        image_user: r.user.image_user
    }));
}

// Users blocked from the workshop (they can't book it). Managers only.
async function loadWorkshopBlocked(workshopId) {
    const rows = await workshop_block_model.findAll({
        where: { workshop_id: workshopId },
        include: [{ model: user_model, as: 'user', attributes: ['id_user', 'name_user', 'image_user'] }],
        order: [['created_at', 'ASC'], ['id_block', 'ASC']]
    });
    return rows.filter(r => r.user).map(r => ({
        id_user: r.user.id_user,
        name_user: r.user.name_user,
        image_user: r.user.image_user
    }));
}

async function isBlocked(workshopId, userId) {
    if (!userId) return false;
    return !!(await workshop_block_model.findOne({ where: { workshop_id: workshopId, user_id: userId } }));
}

// The people a place is held for while they pay it (not socios/as, in a
// workshop for socios/as): an open Stripe Checkout (until it expires), or an
// extra place opened for them and not paid yet. Ids.
async function payingHolders(workshopId) {
    const [payments, opened] = await Promise.all([
        workshop_payment_model.findAll({
            where: { workshop_id: workshopId, status: 'pending', expires_at: { [Op.gt]: new Date() } },
            attributes: ['user_id']
        }),
        workshop_spot_request_model.findAll({
            where: { workshop_id: workshopId, status: 'accepted', awaiting_payment: true },
            attributes: ['user_id']
        })
    ]);
    return new Set([...payments, ...opened].map((r) => Number(r.user_id)));
}

// Places held for someone (not booked yet): pending invitations + places
// being paid. `exceptUserId`: not theirs (their own hold is their place).
async function countHeldPlaces(workshopId, exceptUserId = null) {
    // Pending invitations hold a place until the invited reader answers.
    // One place per person: an invited person paying their place (a workshop
    // for socios/as, 2026-12-25) holds it once, not twice.
    const [invited, paying] = await Promise.all([
        workshop_invitation_model.findAll({ where: { workshop_id: workshopId, status: 'pending' }, attributes: ['invitee_user_id'] }),
        payingHolders(workshopId)
    ]);
    const held = new Set([...paying, ...invited.map((r) => Number(r.invitee_user_id))]);
    if (exceptUserId) held.delete(Number(exceptUserId));
    return held.size;
}

// A place is held for this person while they pay it.
async function holdsPayingPlace(workshopId, userId) {
    return (await payingHolders(workshopId)).has(Number(userId));
}

// Places taken (bookings + places held: pending invitations, places being
// paid) / left, as the workshop page shows them.
function spotsSummary(workshop, count, pending = 0) {
    const capacity = workshop?.capacity_workshop;
    const taken = count + pending;
    return {
        id_workshop: Number(workshop.id_workshop),
        reservation_count: count,
        pending_invitations: pending,
        spots_left: capacity != null ? Math.max(0, capacity - taken) : null,
        is_full: capacity != null ? taken >= capacity : false
    };
}

// Who of these users can book this workshop: anyone if it's free; otherwise
// super admins and socios/as (paying or complimentary) — not editors or
// admins (user, 2026-12-11). `users` carry id_user and the role flags.
async function bookableUserIds(users, { free = false } = {}) {
    if (free) return new Set(users.map(u => u.id_user));
    const truthy = (v) => v === true || v === 1;
    const ids = new Set(users
        .filter(u => truthy(u.is_super_admin))
        .map(u => u.id_user));
    const rest = users.map(u => u.id_user).filter(id => !ids.has(id));
    if (rest.length > 0) {
        const subs = await reader_subscription_model.findAll({
            where: { user_id: rest, ...liveSubscriptionWhere() },
            attributes: ['user_id']
        });
        subs.forEach(sub => ids.add(sub.user_id));
    }
    return ids;
}

// Invitations a workshop's managers see: pending and declined (accepted ones
// are among the participants).
async function loadWorkshopInvitations(workshopId) {
    const rows = await workshop_invitation_model.findAll({
        where: { workshop_id: workshopId, status: ['pending', 'declined'] },
        include: [
            { model: user_model, as: 'invitee', attributes: ['id_user', 'name_user', 'image_user'] },
            { model: user_model, as: 'inviter', attributes: ['id_user', 'name_user'] }
        ],
        order: [['updated_at', 'ASC'], ['id_invitation', 'ASC']]
    });
    return rows.filter(r => r.invitee).map(r => ({
        id_invitation: r.id_invitation,
        status: r.status,
        responded_at: r.responded_at,
        id_user: r.invitee.id_user,
        name_user: r.invitee.name_user,
        image_user: r.invitee.image_user,
        inviter_name: r.inviter?.name_user || null
    }));
}

// The reader's own pending invitation to this workshop, or null.
async function myPendingInvitation(workshopId, userId) {
    if (!userId) return null;
    const inv = await workshop_invitation_model.findOne({
        where: { workshop_id: workshopId, invitee_user_id: userId, status: 'pending' },
        include: [{ model: user_model, as: 'inviter', attributes: ['id_user', 'name_user'] }]
    });
    return inv ? {
        id_invitation: inv.id_invitation,
        inviter: inv.inviter ? { id_user: inv.inviter.id_user, name_user: inv.inviter.name_user } : null
    } : null;
}

async function syncAuthors(workshopId, authors) {
    // authors: array of numeric user ids, or objects with user_id/id_user.
    await workshop_author_model.destroy({ where: { workshop_id: workshopId } });
    const ids = (authors || [])
        .map((a, i) => ({ user_id: typeof a === 'object' ? (a.user_id ?? a.id_user) : a, author_order: i }))
        .filter(a => a.user_id);
    if (ids.length > 0) {
        await workshop_author_model.bulkCreate(
            ids.map(a => ({ workshop_id: workshopId, user_id: a.user_id, author_order: a.author_order })),
            { ignoreDuplicates: true }
        );
    }
}

function validate(data) {
    const errors = [];
    if (!data.title_workshop || !data.title_workshop.trim()) errors.push("El título es obligatorio");
    if (data.title_workshop && data.title_workshop.length > 255) errors.push("El título no puede exceder 255 caracteres");
    return { isValid: errors.length === 0, errors };
}

// A workshop for socios/as: its price for someone who isn't one, in euros
// (set when it's created — user, 2026-12-19). Stripe's minimum in euros is
// 0,50. Returns { value } (null when empty) or { error }.
const PRICE_MIN = 0.5;
const PRICE_MAX = 999;
const NO_PRICE = "Pon el precio para quien no es socio/a";
function cleanPrice(raw) {
    if (raw === undefined || raw === null || String(raw).trim() === '') return { value: null };
    const n = Number(String(raw).trim().replace(',', '.'));
    if (!Number.isFinite(n) || n < PRICE_MIN || n > PRICE_MAX) {
        return { error: "El precio para quien no es socio/a no es válido: entre 0,50 € y 999 €" };
    }
    return { value: Math.round(n * 100) / 100 };
}

// A convocatoria's section: where the works it accepts are published (a
// nav section key, as in sections_article). Required.
const SECTION_MAX = 100;
const cleanSection = (v) => String(v ?? '').trim().slice(0, SECTION_MAX) || null;
const NO_SECTION = "Elige la sección de la revista donde se publicarán los trabajos";

// A contest's three days: all of them, in order (sign-ups open ≤ close ≤
// the jury's day). Returns the first problem, or null.
function contestDaysProblem(start, end, jury) {
    if (!start || !end || !jury) return "Pon los días de inscripción (apertura y cierre) y el del fallo del jurado";
    if (end < start) return "El cierre de inscripciones no puede ser antes de su apertura";
    if (jury < end) return "El fallo del jurado no puede ser antes del cierre de inscripciones";
    return null;
}

// A contest has no date, place, capacity or children's tab, and anyone
// signed in signs up: those fields are fixed.
const CONTEST_FIXED = {
    date_workshop: null, location_workshop: null, lat_workshop: null, lng_workshop: null,
    capacity_workshop: null, audience_workshop: 'general', free_workshop: true, price_workshop: null
};

async function decorate(workshop) {
    const authors = await loadWorkshopAuthors(workshop.id_workshop);
    const reservation_count = await workshop_reservation_model.count({ where: { workshop_id: workshop.id_workshop } });
    const pending = await countHeldPlaces(workshop.id_workshop);
    // Requests for an extra place waiting for an answer (shown on the card).
    const spot_request_count = await workshop_spot_request_model.count({ where: { workshop_id: workshop.id_workshop, status: 'pending' } });
    const json = workshop.toJSON();
    return {
        ...json,
        ...(isContest(json) ? { awards_workshop: parseAwards(json.awards_workshop), contest_phase: contestPhase(json) } : {}),
        authors,
        spot_request_count,
        ...spotsSummary(workshop, reservation_count, pending)
    };
}

// A workshop for socios/as that someone who isn't one can pay (in euros), or 0.
export const priceOf = (w) => (w && !w.free_workshop && !isContest(w) ? Number(w.price_workshop) || 0 : 0);

// Who can ask for an extra place: the workshop is full (with a capacity)
// and not finished, they aren't in it or blocked, and they've never asked
// in it (once per person, user 2026-12-19) — and they're a socio/a, or the
// workshop is free (then anyone signed in), or it has a price and they can
// pay it (`canPay`: payments are open to them).
function canRequestSpot(w, { reserved, blocked, request, isMember, canPay = false }) {
    return w.capacity_workshop != null && !!w.is_full && !isPastWorkshop(w) && !reserved && !blocked && !request
        && (isMember || !!w.free_workshop || (canPay && priceOf(w) > 0));
}

// The signed-in reader's standing on each workshop of a list (cards):
// reserved_by_me, my_spot_request ({ status }, as on the workshop page) and
// can_request_spot.
// allowance: the reader's workshops of each month (workshop_allowance.js).
async function personalize(list, userId, allowance, { paymentsOpen = false } = {}) {
    const isMember = !!allowance?.member;
    if (!userId || list.length === 0) return list;
    const ids = list.map((w) => w.id_workshop);
    const [reservations, blocks, requests] = await Promise.all([
        workshop_reservation_model.findAll({ where: { user_id: userId, workshop_id: ids }, attributes: ['workshop_id'] }),
        workshop_block_model.findAll({ where: { user_id: userId, workshop_id: ids }, attributes: ['workshop_id'] }),
        workshop_spot_request_model.findAll({ where: { user_id: userId, workshop_id: ids }, attributes: ['workshop_id', 'status', 'awaiting_payment'] })
    ]);
    const reserved = new Set(reservations.map((r) => r.workshop_id));
    const blocked = new Set(blocks.map((b) => b.workshop_id));
    const requestOf = new Map(requests.map((r) => [r.workshop_id, r]));
    return list.map((w) => {
        const request = requestOf.get(w.id_workshop) || null;
        // Not booking it for free (not a socio/a, or past their workshops of
        // that month), a workshop for socios/as with a price, payments open:
        // they can pay for a place.
        const canPay = !standingOn(allowance, w).free && paymentsOpen && priceOf(w) > 0;
        const mine = {
            reserved: reserved.has(w.id_workshop),
            blocked: blocked.has(w.id_workshop),
            request: request?.status || null,
            isMember,
            canPay
        };
        return {
            ...w,
            reserved_by_me: mine.reserved,
            my_spot_request: request ? { status: request.status, awaiting_payment: !!request.awaiting_payment } : null,
            can_request_spot: canRequestSpot(w, mine),
            can_pay: canPay && !mine.reserved && !mine.blocked && !isPastWorkshop(w)
        };
    });
}

async function getAll() {
    try {
        const workshops = await magazine_workshop_model.findAll({
            where: { active_workshop: true },
            order: [['date_workshop', 'ASC']]
        });
        const data = [];
        for (const w of workshops) data.push(await decorate(w));
        return { data };
    } catch (err) {
        console.error("-> workshop getAll() - Error =", err);
        return { error: "Error al obtener los talleres" };
    }
}

async function getById(id_workshop) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        const decorated = await decorate(workshop);
        decorated.participants = await loadWorkshopParticipants(id_workshop);
        return { data: decorated };
    } catch (err) {
        console.error("-> workshop getById() - Error =", err);
        return { error: "Error al obtener el taller" };
    }
}

async function create(data) {
    try {
        const v = validate(data);
        if (!v.isValid) return { error: v.errors[0], details: v.errors.join(', ') };
        const contest = data.kind_workshop === 'contest';
        if (contest) {
            const problem = contestDaysProblem(dayOf(data.registration_start_workshop), dayOf(data.registration_end_workshop), dayOf(data.resolution_date_workshop));
            if (problem) return { error: problem };
            if (!cleanSection(data.section_workshop)) return { error: NO_SECTION };
        }
        // A workshop for socios/as has a price for anyone else, from the start.
        let price = null;
        if (!contest && data.free_workshop !== true) {
            const cleaned = cleanPrice(data.price_workshop);
            if (cleaned.error) return { error: cleaned.error };
            if (cleaned.value == null) return { error: NO_PRICE };
            price = cleaned.value;
        }

        const workshop = await magazine_workshop_model.create({
            title_workshop: data.title_workshop,
            description_workshop: data.description_workshop || null,
            location_workshop: data.location_workshop || null,
            date_workshop: data.date_workshop || null,
            cover_image_workshop: data.cover_image_workshop || null,
            capacity_workshop: (data.capacity_workshop === '' || data.capacity_workshop === undefined) ? null : data.capacity_workshop,
            author_id: data.author_id || null,
            author_name: data.author_name || null,
            audience_workshop: AUDIENCES.includes(data.audience_workshop) ? data.audience_workshop : 'general',
            free_workshop: data.free_workshop === true,
            price_workshop: price,
            lat_workshop: coord(data.lat_workshop, 90),
            lng_workshop: coord(data.lng_workshop, 180),
            translations_workshop: normalizeTranslations('workshop', data.translations_workshop) ?? null,
            active_workshop: true,
            ...(contest ? {
                ...CONTEST_FIXED,
                kind_workshop: 'contest',
                registration_start_workshop: dayOf(data.registration_start_workshop),
                registration_end_workshop: dayOf(data.registration_end_workshop),
                resolution_date_workshop: dayOf(data.resolution_date_workshop),
                // A contest (prizes and a jury) or just a call: no prizes then.
                with_prizes_workshop: data.with_prizes_workshop === true,
                awards_workshop: data.with_prizes_workshop === true ? cleanAwards(data.awards_workshop) : null,
                section_workshop: cleanSection(data.section_workshop)
            } : { kind_workshop: 'workshop' }),
            // Every super admin approves it before it's published — only the
            // president's is published at once (utils/review.js).
            review_status_workshop: data.review_status_workshop === 'approved' ? 'approved' : 'pending',
            review_seen_workshop: true
        });

        if (Array.isArray(data.authors)) await syncAuthors(workshop.id_workshop, data.authors);

        const pending = workshop.review_status_workshop === 'pending';
        const success = !contest
            ? (pending ? "Taller enviado a revisión: se publicará cuando lo aprueben todos los super admins" : "Taller creado")
            : (pending ? "Convocatoria enviada a revisión: se publicará cuando la aprueben todos los super admins" : "Convocatoria creada");
        return { success, data: await decorate(workshop) };
    } catch (err) {
        console.error("-> workshop create() - Error =", err);
        return { error: "Error al crear el taller" };
    }
}

async function update(id_workshop, data) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop) return { error: "Taller no encontrado" };
        if (data.title_workshop && data.title_workshop.length > 255) return { error: "El título no puede exceder 255 caracteres" };
        // The kind is the one it was created with (a contest can't become a
        // workshop: that would skip its review).
        const contest = isContest(workshop);

        const fields = {};
        for (const f of ['title_workshop', 'description_workshop', 'location_workshop', 'date_workshop', 'cover_image_workshop', 'author_id', 'author_name']) {
            if (data[f] !== undefined) fields[f] = data[f];
        }
        if (data.lat_workshop !== undefined) fields.lat_workshop = coord(data.lat_workshop, 90);
        if (data.lng_workshop !== undefined) fields.lng_workshop = coord(data.lng_workshop, 180);
        if (data.translations_workshop !== undefined) fields.translations_workshop = normalizeTranslations('workshop', data.translations_workshop);
        if (data.audience_workshop !== undefined) {
            fields.audience_workshop = AUDIENCES.includes(data.audience_workshop) ? data.audience_workshop : 'general';
        }
        if (data.free_workshop !== undefined) fields.free_workshop = data.free_workshop === true;
        // The price: none on a free workshop; one on a workshop for socios/as
        // (required when the editor sends it, or when it stops being free).
        if (!contest) {
            const free = 'free_workshop' in fields ? fields.free_workshop : !!workshop.free_workshop;
            if (free) {
                fields.price_workshop = null;
            } else if (data.price_workshop !== undefined || workshop.free_workshop) {
                const cleaned = cleanPrice(data.price_workshop);
                if (cleaned.error) return { error: cleaned.error };
                if (cleaned.value == null) return { error: NO_PRICE };
                fields.price_workshop = cleaned.value;
            }
        }
        if (data.capacity_workshop !== undefined) {
            fields.capacity_workshop = (data.capacity_workshop === '' || data.capacity_workshop === null) ? null : data.capacity_workshop;
        }
        if (contest) {
            Object.assign(fields, CONTEST_FIXED);
            for (const f of ['registration_start_workshop', 'registration_end_workshop', 'resolution_date_workshop']) {
                if (data[f] !== undefined) fields[f] = dayOf(data[f]);
            }
            const days = ['registration_start_workshop', 'registration_end_workshop', 'resolution_date_workshop']
                .map((f) => (f in fields ? fields[f] : dayOf(workshop[f])));
            const problem = contestDaysProblem(...days);
            if (problem) return { error: problem };
            if (data.awards_workshop !== undefined) fields.awards_workshop = cleanAwards(data.awards_workshop);
            if (data.with_prizes_workshop !== undefined) fields.with_prizes_workshop = data.with_prizes_workshop === true;
            const withPrizes = 'with_prizes_workshop' in fields ? fields.with_prizes_workshop : !!workshop.with_prizes_workshop;
            if (!withPrizes) fields.awards_workshop = null;
            if (data.section_workshop !== undefined) fields.section_workshop = cleanSection(data.section_workshop);
            if (!('section_workshop' in fields ? fields.section_workshop : workshop.section_workshop)) return { error: NO_SECTION };
        }
        // (Its review — back to review once edited — is utils/review.js, in
        // the API's update.)
        await workshop.update(fields);

        if (Array.isArray(data.authors)) await syncAuthors(id_workshop, data.authors);

        const success = !contest ? "Taller actualizado" : "Convocatoria actualizada";
        return { success, data: await decorate(workshop) };
    } catch (err) {
        console.error("-> workshop update() - Error =", err);
        return { error: "Error al actualizar el taller" };
    }
}

async function removeById(id_workshop) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop) return { error: "Taller no encontrado" };
        if (workshop.cover_image_workshop) deleteFile(workshop.cover_image_workshop);
        // A contest's entries: their files (the rows go with the cascade too).
        if (isContest(workshop)) {
            await removeEntries({ workshop_id: workshop.id_workshop });
            // Its published works stay in the magazine, no longer in a call
            // (their votes go with the cascade).
            await magazine_article_model.update({ call_id_article: null }, { where: { call_id_article: workshop.id_workshop } });
        }
        await workshop.destroy(); // cascade removes authors + reservations + votes
        return { data: id_workshop, message: isContest(workshop) ? "Convocatoria eliminada" : "Taller eliminado" };
    } catch (err) {
        console.error("-> workshop removeById() - Error =", err);
        return { error: "Error al eliminar el taller" };
    }
}

async function uploadCoverImage(id_workshop, imagePath) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop) return { error: "Taller no encontrado" };
        if (workshop.cover_image_workshop && workshop.cover_image_workshop !== imagePath) deleteFile(workshop.cover_image_workshop);
        await workshop.update({ cover_image_workshop: imagePath });
        return { data: { id_workshop, cover_image_workshop: imagePath }, message: "Imagen actualizada" };
    } catch (err) {
        console.error("-> workshop uploadCoverImage() - Error =", err);
        return { error: "Error al actualizar la imagen" };
    }
}

/**
 * Any registered user reserves a spot. Fails if full or already reserved.
 */
async function reserve(id_workshop, userId) {
    try {
        if (!userId) return { error: "Autenticación requerida" };
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        const contest = isContest(workshop);
        if (contest) {
            if (workshop.review_status_workshop !== 'approved') return { error: "Convocatoria no encontrada" };
            const phase = contestPhase(workshop);
            if (phase === 'soon') return { error: "Las inscripciones de esta convocatoria todavía no están abiertas", code: 'not_open' };
            if (phase !== 'open') return { error: "Las inscripciones de esta convocatoria están cerradas", code: 'closed' };
            // Taking part = sending the work (contest_entry_api_controller.js).
            return { error: "Para participar en la convocatoria, envía tu obra", code: 'entry_required' };
        } else if (isPastWorkshop(workshop)) return { error: "Este taller ya ha terminado", code: 'finished' };
        // Not published (in review, or sent back): no new places.
        if (workshop.review_status_workshop !== 'approved') return { error: "Este taller está en revisión: todavía no se puede reservar", code: 'in_review' };

        if (await isBlocked(id_workshop, userId)) {
            return contest
                ? { error: "No puedes inscribirte en esta convocatoria", code: 'blocked' }
                : { error: "No puedes reservar plaza en este taller", code: 'blocked' };
        }

        const existing = await workshop_reservation_model.findOne({ where: { workshop_id: id_workshop, user_id: userId } });
        if (existing) return { error: contest ? "Ya estás inscrito/a en esta convocatoria" : "Ya tienes una reserva en este taller" };

        // Places held for other people's invitations count as taken; the
        // reader's own invitation (if any) holds this place for them.
        const count = await workshop_reservation_model.count({ where: { workshop_id: id_workshop } });
        const pendingOthers = await countHeldPlaces(id_workshop, userId);
        if (workshop.capacity_workshop != null && count + pendingOthers >= workshop.capacity_workshop) {
            return { error: "El taller está completo" };
        }

        await workshop_reservation_model.create({ workshop_id: id_workshop, user_id: userId });
        // A place freed up: their pending request for an extra one is moot
        // (it stays as used: one request per person).
        await workshop_spot_request_model.update({ status: 'withdrawn' }, { where: { workshop_id: id_workshop, user_id: userId, status: 'pending' } });
        // An extra place opened for them to pay: booked now (they became a socio/a).
        await workshop_spot_request_model.update({ awaiting_payment: false }, { where: { workshop_id: id_workshop, user_id: userId, status: 'accepted' } });
        // Booking with a pending invitation answers it (the inviter is told).
        await workshop_invitation_model.update(
            { status: 'accepted', responded_at: new Date(), inviter_seen: false },
            { where: { workshop_id: id_workshop, invitee_user_id: userId, status: 'pending' } }
        );
        return {
            success: contest ? "Inscripción confirmada" : "Reserva confirmada",
            data: spotsSummary(workshop, count + 1, pendingOthers)
        };
    } catch (err) {
        console.error("-> workshop reserve() - Error =", err);
        return { error: "Error al reservar" };
    }
}

async function cancelReservation(id_workshop, userId) {
    try {
        if (!userId) return { error: "Autenticación requerida" };
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        const contest = isContest(workshop);
        const deleted = await workshop_reservation_model.destroy({ where: { workshop_id: id_workshop, user_id: userId } });
        if (!deleted) return { error: contest ? "No estabas inscrito/a en esta convocatoria" : "No tenías una reserva en este taller" };
        if (contest) await removeEntries({ workshop_id: id_workshop, user_id: userId });
        const count = await workshop_reservation_model.count({ where: { workshop_id: id_workshop } });
        const pending = await countHeldPlaces(id_workshop);
        return {
            success: contest ? "Inscripción cancelada" : "Reserva cancelada",
            data: spotsSummary(workshop, count, pending)
        };
    } catch (err) {
        console.error("-> workshop cancelReservation() - Error =", err);
        return { error: "Error al cancelar la reserva" };
    }
}

// ── Participant management (workshop managers; the API checks who) ──

// Participants, invitations, blocked users and places, after each change.
async function managementState(id_workshop) {
    const workshop = await magazine_workshop_model.findByPk(id_workshop);
    const count = await workshop_reservation_model.count({ where: { workshop_id: id_workshop } });
    const pending = await countHeldPlaces(id_workshop);
    return {
        ...spotsSummary(workshop, count, pending),
        participants: await loadWorkshopParticipants(id_workshop),
        invitations: await loadWorkshopInvitations(id_workshop),
        blocked_users: await loadWorkshopBlocked(id_workshop)
    };
}

// Invite someone (in a free workshop anyone; otherwise socios/as and super
// admins — and anyone with an account when a super admin invites, 2026-12-25:
// the place is given, not paid). The invitation holds a place until they
// accept (→ booking) or decline. Inviting again after a "no" sends a new
// invitation.
async function inviteUser(id_workshop, inviteeId, inviterId, { anyone = false } = {}) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        if (isContest(workshop)) return { error: "En las convocatorias no hay invitaciones: cada persona se inscribe" };
        const user = await user_model.findByPk(inviteeId, { attributes: ['id_user', 'is_editor', 'is_admin', 'is_super_admin'] });
        if (!user) return { error: "Usuario no encontrado" };
        if (await isBlocked(id_workshop, inviteeId)) {
            return { error: "Esta persona está bloqueada en este taller. Desbloquéala antes de invitarla" };
        }
        const participant = await workshop_reservation_model.findOne({ where: { workshop_id: id_workshop, user_id: inviteeId } });
        if (participant) return { error: "Esta persona ya participa en el taller" };
        const existing = await workshop_invitation_model.findOne({ where: { workshop_id: id_workshop, invitee_user_id: inviteeId } });
        if (existing?.status === 'pending') return { error: "Esta persona ya tiene una invitación pendiente" };
        if (!anyone && !(await bookableUserIds([user], { free: !!workshop.free_workshop })).has(user.id_user)) {
            return { error: "Solo se puede invitar a socios/as de la revista", code: 'not_subscriber' };
        }
        const count = await workshop_reservation_model.count({ where: { workshop_id: id_workshop } });
        const pending = await countHeldPlaces(id_workshop);
        if (workshop.capacity_workshop != null && count + pending >= workshop.capacity_workshop) {
            return { error: "El taller está completo. Amplía el aforo para invitar a más personas" };
        }
        const values = { inviter_user_id: inviterId, status: 'pending', responded_at: null, inviter_seen: false };
        if (existing) await existing.update(values);
        else await workshop_invitation_model.create({ workshop_id: id_workshop, invitee_user_id: inviteeId, ...values });
        return { success: "Invitación enviada", data: await managementState(id_workshop) };
    } catch (err) {
        console.error("-> workshop inviteUser() - Error =", err);
        return { error: "Error al enviar la invitación" };
    }
}

// Withdraw a pending invitation: its place is free again.
async function withdrawInvitation(id_workshop, inviteeId) {
    try {
        const deleted = await workshop_invitation_model.destroy({
            where: { workshop_id: id_workshop, invitee_user_id: inviteeId, status: 'pending' }
        });
        if (!deleted) return { error: "Esta persona no tiene ninguna invitación pendiente" };
        return { success: "Invitación retirada", data: await managementState(id_workshop) };
    } catch (err) {
        console.error("-> workshop withdrawInvitation() - Error =", err);
        return { error: "Error al retirar la invitación" };
    }
}

// The invited reader answers: 'accept' books the held place, 'decline'
// frees it. Either way the inviter gets notified.
async function respondInvitation(id_invitation, userId, response) {
    try {
        const inv = await workshop_invitation_model.findByPk(id_invitation);
        if (!inv || inv.invitee_user_id !== userId) return { error: "Invitación no encontrada" };
        if (inv.status !== 'pending') return { error: "Ya respondiste a esta invitación" };
        const workshop = await magazine_workshop_model.findByPk(inv.workshop_id);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        const accept = response === 'accept';
        if (accept) {
            if (await isBlocked(inv.workshop_id, userId)) return { error: "No puedes reservar plaza en este taller", code: 'blocked' };
            await workshop_reservation_model.findOrCreate({
                where: { workshop_id: inv.workshop_id, user_id: userId },
                defaults: { workshop_id: inv.workshop_id, user_id: userId }
            });
        }
        await inv.update({ status: accept ? 'accepted' : 'declined', responded_at: new Date(), inviter_seen: false });
        return {
            success: accept ? "Invitación aceptada: tienes plaza en el taller" : "Invitación rechazada. La plaza queda libre",
            data: { id_invitation: inv.id_invitation, id_workshop: inv.workshop_id, status: inv.status }
        };
    } catch (err) {
        console.error("-> workshop respondInvitation() - Error =", err);
        return { error: "Error al responder a la invitación" };
    }
}

// The reader's workshop notifications: invitations waiting for an answer
// (upcoming workshops) and answers to the invitations they sent, until seen.
async function invitationFeed(userId) {
    try {
        const workshopAttrs = ['id_workshop', 'title_workshop', 'date_workshop', 'audience_workshop', 'cover_image_workshop'];
        const pending = await workshop_invitation_model.findAll({
            where: { invitee_user_id: userId, status: 'pending' },
            include: [
                {
                    model: magazine_workshop_model, as: 'workshop', attributes: workshopAttrs,
                    where: { active_workshop: true, [Op.or]: [{ date_workshop: null }, { date_workshop: { [Op.gte]: new Date() } }] }
                },
                { model: user_model, as: 'inviter', attributes: ['id_user', 'name_user'] }
            ],
            order: [['updated_at', 'DESC']]
        });
        const answers = await workshop_invitation_model.findAll({
            where: { inviter_user_id: userId, status: ['accepted', 'declined'], inviter_seen: false },
            include: [
                { model: magazine_workshop_model, as: 'workshop', attributes: workshopAttrs },
                { model: user_model, as: 'invitee', attributes: ['id_user', 'name_user'] }
            ],
            order: [['responded_at', 'DESC']],
            limit: 30
        });
        return {
            data: {
                invitations: pending.map(i => ({
                    id_invitation: i.id_invitation,
                    created_at: i.updated_at,
                    workshop: i.workshop.toJSON(),
                    inviter: i.inviter ? { id_user: i.inviter.id_user, name_user: i.inviter.name_user } : null
                })),
                responses: answers.filter(a => a.workshop && a.invitee).map(a => ({
                    id_invitation: a.id_invitation,
                    status: a.status,
                    responded_at: a.responded_at,
                    workshop: a.workshop.toJSON(),
                    invitee: { id_user: a.invitee.id_user, name_user: a.invitee.name_user }
                }))
            }
        };
    } catch (err) {
        console.error("-> workshop invitationFeed() - Error =", err);
        return { error: "Error al cargar las invitaciones" };
    }
}

// The inviter has seen these answers (they leave the notifications).
async function markResponsesSeen(userId, ids) {
    const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (list.length === 0) return { data: { updated: 0 } };
    const [updated] = await workshop_invitation_model.update(
        { inviter_seen: true },
        { where: { inviter_user_id: userId, id_invitation: list } }
    );
    return { data: { updated } };
}

async function removeParticipant(id_workshop, userId) {
    try {
        const deleted = await workshop_reservation_model.destroy({ where: { workshop_id: id_workshop, user_id: userId } });
        // A contest: their work goes too.
        const entries = await removeEntries({ workshop_id: id_workshop, user_id: userId });
        if (!deleted && !entries) return { error: "Esta persona no participa en el taller" };
        return { success: "Participante eliminado", data: await managementState(id_workshop) };
    } catch (err) {
        console.error("-> workshop removeParticipant() - Error =", err);
        return { error: "Error al eliminar participante" };
    }
}

// Block someone from the workshop: they lose their place (if they had one)
// and can't book it again.
async function blockUser(id_workshop, userId, blockedBy) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop) return { error: "Taller no encontrado" };
        const user = await user_model.findByPk(userId, { attributes: ['id_user'] });
        if (!user) return { error: "Usuario no encontrado" };
        await workshop_block_model.findOrCreate({
            where: { workshop_id: id_workshop, user_id: userId },
            defaults: { workshop_id: id_workshop, user_id: userId, blocked_by: blockedBy || null }
        });
        await workshop_reservation_model.destroy({ where: { workshop_id: id_workshop, user_id: userId } });
        await workshop_invitation_model.destroy({ where: { workshop_id: id_workshop, invitee_user_id: userId } });
        await removeEntries({ workshop_id: id_workshop, user_id: userId });
        return { success: "Usuario bloqueado en este taller", data: await managementState(id_workshop) };
    } catch (err) {
        console.error("-> workshop blockUser() - Error =", err);
        return { error: "Error al bloquear al usuario" };
    }
}

async function unblockUser(id_workshop, userId) {
    try {
        const deleted = await workshop_block_model.destroy({ where: { workshop_id: id_workshop, user_id: userId } });
        if (!deleted) return { error: "Esta persona no estaba bloqueada" };
        return { success: "Usuario desbloqueado", data: await managementState(id_workshop) };
    } catch (err) {
        console.error("-> workshop unblockUser() - Error =", err);
        return { error: "Error al desbloquear al usuario" };
    }
}

// People to invite / block, by name (id, name and photo only), marked
// when they already take part or are blocked.
// `anyone`: a super admin searches — they invite anyone with an account
// (can_book for all; is_member still says who's a socio/a).
async function searchUsers(id_workshop, query, { anyone = false } = {}) {
    try {
        const q = String(query || '').trim();
        if (q.length < 2) return { data: [] };
        const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
        const users = await user_model.findAll({
            where: { name_user: { [Op.like]: `%${escaped}%` } },
            attributes: ['id_user', 'name_user', 'image_user', 'is_editor', 'is_admin', 'is_super_admin'],
            order: [['name_user', 'ASC']],
            limit: 10
        });
        const ids = users.map(u => u.id_user);
        const workshop = await magazine_workshop_model.findByPk(id_workshop, { attributes: ['free_workshop'] });
        const [reserved, blocked, invitations, bookable] = await Promise.all([
            workshop_reservation_model.findAll({ where: { workshop_id: id_workshop, user_id: ids }, attributes: ['user_id'] }),
            workshop_block_model.findAll({ where: { workshop_id: id_workshop, user_id: ids }, attributes: ['user_id'] }),
            workshop_invitation_model.findAll({ where: { workshop_id: id_workshop, invitee_user_id: ids }, attributes: ['invitee_user_id', 'status'] }),
            bookableUserIds(users, { free: !!workshop?.free_workshop })
        ]);
        const reservedSet = new Set(reserved.map(r => r.user_id));
        const blockedSet = new Set(blocked.map(b => b.user_id));
        const invitationStatus = new Map(invitations.map(i => [i.invitee_user_id, i.status]));
        return {
            data: users.map(u => ({
                id_user: u.id_user,
                name_user: u.name_user,
                image_user: u.image_user,
                is_participant: reservedSet.has(u.id_user),
                is_blocked: blockedSet.has(u.id_user),
                can_book: anyone || bookable.has(u.id_user),
                is_member: bookable.has(u.id_user),
                invitation_status: invitationStatus.get(u.id_user) || null
            }))
        };
    } catch (err) {
        console.error("-> workshop searchUsers() - Error =", err);
        return { error: "Error al buscar usuarios" };
    }
}

// ── Extra places (socios/as ask for one in a full workshop) ──

const SPOT_MESSAGE_MAX = 300;

// Is it full? Bookings + places held by pending invitations vs capacity.
async function workshopIsFull(workshop) {
    if (workshop.capacity_workshop == null) return false;
    const count = await workshop_reservation_model.count({ where: { workshop_id: workshop.id_workshop } });
    const pending = await countHeldPlaces(workshop.id_workshop);
    return count + pending >= workshop.capacity_workshop;
}

// The reader's own request on this workshop (status), or null.
async function mySpotRequest(workshopId, userId) {
    if (!userId) return null;
    const r = await workshop_spot_request_model.findOne({ where: { workshop_id: workshopId, user_id: userId } });
    return r ? { status: r.status, awaiting_payment: !!r.awaiting_payment, message: r.message, created_at: r.created_at, responded_at: r.responded_at } : null;
}

// Pending requests on a workshop, for its managers.
async function loadWorkshopSpotRequests(workshopId) {
    const rows = await workshop_spot_request_model.findAll({
        where: { workshop_id: workshopId, status: 'pending' },
        include: [{ model: user_model, as: 'requester', attributes: ['id_user', 'name_user', 'image_user'] }],
        order: [['created_at', 'ASC']]
    });
    return rows.filter(r => r.requester).map(r => ({
        id_spot_request: r.id_spot_request,
        id_user: r.requester.id_user,
        name_user: r.requester.name_user,
        image_user: r.requester.image_user,
        message: r.message,
        created_at: r.created_at
    }));
}

// Someone asks for an extra place (who may is checked by the caller). Once
// per person and workshop.
async function requestSpot(id_workshop, userId, rawMessage) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        if (isPastWorkshop(workshop)) return { error: "Este taller ya ha terminado", code: 'finished' };
        if (workshop.review_status_workshop !== 'approved') return { error: "Este taller está en revisión: todavía no se puede reservar", code: 'in_review' };
        const message = String(rawMessage || '').trim();
        if (message.length > SPOT_MESSAGE_MAX) return { error: `El mensaje es demasiado largo (máximo ${SPOT_MESSAGE_MAX} caracteres)` };
        if (await isBlocked(id_workshop, userId)) return { error: "No puedes pedir plaza en este taller", code: 'blocked' };
        if (await workshop_reservation_model.findOne({ where: { workshop_id: id_workshop, user_id: userId } })) {
            return { error: "Ya participas en este taller" };
        }
        if (workshop.capacity_workshop == null) return { error: "Este taller no tiene un aforo limitado" };
        if (!(await workshopIsFull(workshop))) return { error: "El taller todavía tiene plazas libres: reserva la tuya", code: 'not_full' };
        const existing = await workshop_spot_request_model.findOne({ where: { workshop_id: id_workshop, user_id: userId } });
        if (existing?.status === 'pending') return { error: "Ya has pedido una plaza extra en este taller" };
        if (existing?.status === 'declined') return { error: "Ya pediste una plaza extra en este taller y no se pudo abrir", code: 'declined' };
        if (existing) return { error: "Solo se puede pedir una plaza extra una vez por taller", code: 'already_asked' };
        await workshop_spot_request_model.create({ workshop_id: id_workshop, user_id: userId, message: message || null, status: 'pending' });
        return { success: "Solicitud enviada: el equipo de La Rabia decidirá si abre una plaza más", data: { status: 'pending' } };
    } catch (err) {
        console.error("-> workshop requestSpot() - Error =", err);
        return { error: "Error al enviar la solicitud" };
    }
}

async function withdrawSpotRequest(id_workshop, userId) {
    try {
        // It stays, withdrawn: it can't be asked again (once per person).
        const [changed] = await workshop_spot_request_model.update(
            { status: 'withdrawn' },
            { where: { workshop_id: id_workshop, user_id: userId, status: 'pending' } }
        );
        if (!changed) return { error: "No tienes ninguna solicitud pendiente en este taller" };
        return { success: "Solicitud retirada", data: { status: 'withdrawn' } };
    } catch (err) {
        console.error("-> workshop withdrawSpotRequest() - Error =", err);
        return { error: "Error al retirar la solicitud" };
    }
}

// A super admin answers. Accepting opens one more place and books it for
// them — or, when they have to pay it (`requesterPays`: not a socio/a, a
// workshop for socios/as with a price), holds it until they do.
async function respondSpotRequest(id_workshop, requesterId, managerId, response, { requesterPays = false } = {}) {
    if (!['accept', 'decline'].includes(response)) return { error: "Respuesta no válida" };
    try {
        return await sequelize.transaction(async (transaction) => {
            const request = await workshop_spot_request_model.findOne({
                where: { workshop_id: id_workshop, user_id: requesterId, status: 'pending' },
                transaction, lock: transaction.LOCK.UPDATE
            });
            if (!request) return { error: "Solicitud no encontrada" };
            const answered = { responded_by: managerId, responded_at: new Date(), requester_seen: false };
            if (response === 'decline') {
                await request.update({ status: 'declined', ...answered }, { transaction });
                return { success: "Solicitud rechazada", data: { status: 'declined' } };
            }
            const workshop = await magazine_workshop_model.findByPk(id_workshop, { transaction, lock: transaction.LOCK.UPDATE });
            if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
            const already = await workshop_reservation_model.findOne({ where: { workshop_id: id_workshop, user_id: requesterId }, transaction });
            const pays = !already && requesterPays && priceOf(workshop) > 0;
            if (!already) {
                if (workshop.capacity_workshop != null) await workshop.update({ capacity_workshop: workshop.capacity_workshop + 1 }, { transaction });
                if (!pays) await workshop_reservation_model.create({ workshop_id: id_workshop, user_id: requesterId }, { transaction });
            }
            await request.update({ status: 'accepted', awaiting_payment: pays, ...answered }, { transaction });
            return {
                success: pays
                    ? "Plaza abierta: queda guardada hasta que la pague"
                    : "Plaza abierta: ya tiene sitio en el taller",
                data: { status: 'accepted', awaiting_payment: pays, capacity_workshop: workshop.capacity_workshop }
            };
        });
    } catch (err) {
        console.error("-> workshop respondSpotRequest() - Error =", err);
        return { error: "Error al responder a la solicitud" };
    }
}

// For the bell: pending requests on the workshops this user manages, and the
// answers to their own requests they haven't seen.
async function spotFeed(userId, managedIds) {
    const workshopAttrs = ['id_workshop', 'title_workshop', 'date_workshop', 'audience_workshop', 'cover_image_workshop'];
    const pending = managedIds === 'all' || (Array.isArray(managedIds) && managedIds.length > 0)
        ? await workshop_spot_request_model.findAll({
            where: { status: 'pending', ...(managedIds === 'all' ? {} : { workshop_id: managedIds }) },
            include: [
                { model: magazine_workshop_model, as: 'workshop', attributes: workshopAttrs, where: { active_workshop: true } },
                { model: user_model, as: 'requester', attributes: ['id_user', 'name_user'] }
            ],
            order: [['created_at', 'DESC']],
            limit: 30
        })
        : [];
    const answers = await workshop_spot_request_model.findAll({
        where: { user_id: userId, status: ['accepted', 'declined'], requester_seen: false },
        include: [{ model: magazine_workshop_model, as: 'workshop', attributes: workshopAttrs }],
        order: [['responded_at', 'DESC']],
        limit: 30
    });
    return {
        // Not on finished workshops: nothing left to answer there.
        spot_requests: pending.filter(r => r.workshop && r.requester && r.user_id !== userId && !isPastWorkshop(r.workshop)).map(r => ({
            id_spot_request: r.id_spot_request,
            created_at: r.created_at,
            message: r.message,
            workshop: r.workshop.toJSON(),
            requester: { id_user: r.requester.id_user, name_user: r.requester.name_user }
        })),
        spot_answers: answers.filter(a => a.workshop).map(a => ({
            id_spot_request: a.id_spot_request,
            status: a.status,
            awaiting_payment: !!a.awaiting_payment,
            responded_at: a.responded_at,
            workshop: a.workshop.toJSON()
        }))
    };
}

// Workshops this team member manages (created or teaches): ids.
// The workshops this person created: their extra-place requests are theirs
// to answer (with the super admins').
async function createdWorkshopIds(userId) {
    const rows = await magazine_workshop_model.findAll({ where: { author_id: userId }, attributes: ['id_workshop'] });
    return rows.map(w => w.id_workshop);
}

// Who has a place and who has asked for an extra one, for the list on a card
// (super admins): the bookings in order — `extra_place`: opened for them —
// and the requests that didn't end in a booking: waiting for an answer, place
// opened and not paid yet, declined. A withdrawn one isn't said.
async function loadWorkshopPeople(workshopId) {
    const [participants, requests] = await Promise.all([
        loadWorkshopParticipants(workshopId),
        workshop_spot_request_model.findAll({
            where: { workshop_id: workshopId, status: ['pending', 'accepted', 'declined'] },
            include: [{ model: user_model, as: 'requester', attributes: ['id_user', 'name_user', 'image_user'] }],
            order: [['created_at', 'ASC']]
        })
    ]);
    const opened = new Set(requests.filter((r) => r.status === 'accepted').map((r) => r.user_id));
    const booked = new Set(participants.map((p) => p.id_user));
    const standing = (r) => (r.status === 'accepted' ? 'awaiting_payment' : r.status);
    const order = ['pending', 'awaiting_payment', 'declined'];
    return {
        participants: participants.map((p) => ({ ...p, extra_place: opened.has(p.id_user) })),
        spot_requests: requests
            .filter((r) => r.requester && !booked.has(r.user_id) && (r.status !== 'accepted' || r.awaiting_payment))
            .map((r) => ({
                id_spot_request: r.id_spot_request,
                id_user: r.requester.id_user,
                name_user: r.requester.name_user,
                image_user: r.requester.image_user,
                message: r.message,
                status: standing(r)
            }))
            .sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status))
    };
}

// The contestant's own entry on a contest (title, file name, dates), or null.
async function myEntry(workshopId, userId) {
    if (!userId) return null;
    const e = await contest_entry_model.findOne({ where: { workshop_id: workshopId, user_id: userId } });
    if (!e) return null;
    const article = e.article_id_entry ? (await entryArticles([e])).get(e.article_id_entry) || null : null;
    return {
        id_entry: e.id_entry, title_entry: e.title_entry, note_entry: e.note_entry, text_entry: e.text_entry,
        file_name_entry: e.file_name_entry, has_file: !!e.file_entry, created_at: e.created_at, updated_at: e.updated_at,
        // Its review: 'sent' | 'accepted' (article: the draft or the published work) | 'declined'.
        status_entry: e.status_entry || 'sent',
        decline_reason_entry: e.status_entry === 'declined' ? e.decline_reason_entry : null,
        article
    };
}

const countEntries = (workshopId) => contest_entry_model.count({ where: { workshop_id: workshopId } });

// ── The review of workshops and open calls (every super admin —
//    utils/review.js) ──

async function pendingContests(viewerId = null) {
    try {
        const rows = await magazine_workshop_model.findAll({
            where: { active_workshop: true, review_status_workshop: 'pending' },
            order: [['updated_at', 'ASC']]
        });
        const data = [];
        for (const w of rows) data.push(await decorate(w));
        // Who has approved each one.
        return { data: await review.withReviewStates('workshop', data, viewerId) };
    } catch (err) {
        console.error("-> workshop pendingContests() - Error =", err);
        return { error: "Error al obtener las convocatorias pendientes" };
    }
}

// A super admin's approval (published once they all have — or at once by the
// president: `now`), or sent back with a reason. Its creator hears of the
// decision in the bell (reviewFeed).
async function reviewContest(id_workshop, decision, reason, user = null, { now = false } = {}) {
    try {
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        if (!workshop || !workshop.active_workshop) return { error: "Taller no encontrado" };
        const contest = isContest(workshop);
        if (workshop.review_status_workshop !== 'pending') {
            return { error: contest ? "Esta convocatoria no está esperando revisión" : "Este taller no está esperando revisión" };
        }
        if (decision !== 'approve') {
            await review.returnItem('workshop', workshop, String(reason || '').trim().slice(0, 2000) || null);
            return {
                success: contest ? "Convocatoria devuelta a quien la creó" : "Taller devuelto a quien lo creó",
                data: await decorate(workshop)
            };
        }
        const result = await review.approve('workshop', workshop, user, { now });
        if (result.error) return { error: 'Solo la presidencia puede publicar sin esperar a los demás super admins', code: result.error };
        return {
            success: result.published
                ? (contest ? "Convocatoria aprobada y publicada" : "Taller aprobado y publicado")
                : (contest ? "Convocatoria aprobada: falta que la aprueben los demás super admins" : "Taller aprobado: falta que lo aprueben los demás super admins"),
            data: await decorate(workshop)
        };
    } catch (err) {
        console.error("-> workshop reviewContest() - Error =", err);
        return { error: "Error al revisar la convocatoria" };
    }
}

// For the bell: the decisions on the contests this person created that they
// haven't seen.
async function reviewFeed(userId) {
    const rows = await magazine_workshop_model.findAll({
        where: {
            author_id: userId, active_workshop: true,
            review_status_workshop: ['approved', 'rejected'], review_seen_workshop: false
        },
        attributes: ['id_workshop', 'title_workshop', 'kind_workshop', 'cover_image_workshop', 'review_status_workshop', 'rejection_reason_workshop', 'updated_at'],
        order: [['updated_at', 'DESC']],
        limit: 30
    });
    return rows.map((w) => w.toJSON());
}

async function markReviewsSeen(userId, ids) {
    const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (list.length === 0) return { data: { updated: 0 } };
    const [updated] = await magazine_workshop_model.update(
        { review_seen_workshop: true },
        { where: { id_workshop: list, author_id: userId }, silent: true }
    );
    return { data: { updated } };
}

async function markSpotAnswersSeen(userId, ids) {
    const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (list.length === 0) return { data: { updated: 0 } };
    const [updated] = await workshop_spot_request_model.update(
        { requester_seen: true },
        { where: { id_spot_request: list, user_id: userId } }
    );
    return { data: { updated } };
}

export default {
    getAll,
    getById,
    create,
    update,
    removeById,
    uploadCoverImage,
    reserve,
    cancelReservation,
    isBlocked,
    loadWorkshopBlocked,
    loadWorkshopInvitations,
    myPendingInvitation,
    inviteUser,
    withdrawInvitation,
    respondInvitation,
    invitationFeed,
    markResponsesSeen,
    removeParticipant,
    blockUser,
    unblockUser,
    searchUsers,
    mySpotRequest,
    loadWorkshopSpotRequests,
    canRequestSpot,
    personalize,
    requestSpot,
    withdrawSpotRequest,
    respondSpotRequest,
    spotFeed,
    createdWorkshopIds,
    loadWorkshopPeople,
    isPastWorkshop,
    countHeldPlaces,
    holdsPayingPlace,
    markSpotAnswersSeen,
    myEntry,
    countEntries,
    pendingContests,
    reviewContest,
    reviewFeed,
    markReviewsSeen
};
