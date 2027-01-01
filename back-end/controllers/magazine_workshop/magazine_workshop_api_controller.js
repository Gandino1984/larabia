// back-end/controllers/magazine_workshop/magazine_workshop_api_controller.js
import magazineWorkshopController, { isContest, awardsWithoutWinners } from "./magazine_workshop_controller.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin, positiveId } from "../../utils/authHelper.js";
import reader_subscription_model, { isLiveSubscription } from "../../models/reader_subscription_model.js";
import magazine_workshop_model from "../../models/magazine_workshop_model.js";
import workshop_author_model from "../../models/workshop_author_model.js";
import workshop_invitation_model from "../../models/workshop_invitation_model.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import user_model from "../../models/user_model.js";
import { Op } from "sequelize";
import { stripe, paymentsPublic } from "../../utils/stripeClient.js";
import { priceOf } from "./magazine_workshop_controller.js";
import { allowanceOf, standingOn } from "./workshop_allowance.js";
import * as review from "../../utils/review.js";
import { sendWorkshopInvitationEmail } from "../../services/emailService.js";
import { hasStarted, sameStart, paidPlaceOf, refundPayment, refundPlaceOf, refundWorkshop, offerRefunds, tellPlace, unpaidBookers, tellBookers, later, REFUND_FAILED } from "./workshop_refunds.js";

/**
 * Creating workshops: admins and super admins only. Returns the user, or
 * sends a 403.
 */
async function requireWorkshopCreator(req, res) {
    const user = await getRequestUser(req);
    const role = roleSnapshot(user);
    if (!user || !(role.isAdmin || role.isSuperAdmin)) {
        res.status(403).json({ error: 'Solo admins y super-admins pueden crear talleres y convocatorias' });
        return null;
    }
    return user;
}

/**
 * Does this user manage the workshop? Like an article and its authors: super
 * admins (any workshop), and the team (editors, admins) on the workshops they
 * created or teach — its talleristas. `workshop` is a model instance or the
 * plain object getById returns (its `authors` list saves a query).
 */
export async function isWorkshopManager(user, workshop) {
    if (!user || !workshop) return false;
    const role = roleSnapshot(user);
    if (role.isSuperAdmin) return true;
    if (!role.canCreateContent) return false;
    if (workshop.author_id === user.id_user) return true;
    if (Array.isArray(workshop.authors)) return workshop.authors.some((a) => a.id_user === user.id_user);
    const teaches = await workshop_author_model.findOne({ where: { workshop_id: workshop.id_workshop, user_id: user.id_user } });
    return !!teaches;
}

/**
 * Requests for an extra place: seen (how many and who) and answered by the
 * super admins only — they decide whether to add places or open another
 * workshop (user, 2026-12-19). On the card, the workshop page and the bell.
 */
function answersSpotRequests(user) {
    return !!user && roleSnapshot(user).isSuperAdmin;
}

/** Online payments (Stripe) for this person: on, and open to everyone — or,
 *  until then, to admins and super admins (to test them). */
function paymentsOpenFor(user) {
    if (!stripe || !user) return false;
    const role = roleSnapshot(user);
    return paymentsPublic() || role.isAdmin || role.isSuperAdmin;
}

/**
 * Editing / deleting a workshop (and its cover) and managing its
 * participants: its managers (see isWorkshopManager). Returns the user, or
 * sends a 403 / 404.
 */
async function requireWorkshopManager(req, res, workshopId) {
    const user = await getRequestUser(req);
    const workshop = await magazine_workshop_model.findByPk(workshopId);
    if (!workshop) {
        res.status(404).json({ error: 'Taller no encontrado' });
        return null;
    }
    if (await isWorkshopManager(user, workshop)) return user;
    res.status(403).json({ error: 'Solo quien creó o imparte el taller (o el super-administrador) puede gestionarlo' });
    return null;
}

/**
 * Who sees what:
 *   - anyone: the workshop LIST (cards);
 *   - signed-in readers: the workshop page;
 *   - booking a place: anyone signed in if the workshop is free
 *     (`free_workshop`); otherwise socios/as (paying or complimentary) and
 *     super admins only (user, 2026-12-11) — not editors or admins;
 *   - the workshop's managers: its participants and invitations (and
 *     managing them: invite, remove, block).
 * Booking standing: { user, code } where code is null (can book),
 * 'login_required' or 'subscription_required'.
 */
async function hasActiveSubscription(userId) {
    const sub = await reader_subscription_model.findOne({ where: { user_id: userId } });
    return isLiveSubscription(sub);
}

// Who can take part in a workshop for socios/as: socios/as (paying or
// complimentary) and super admins.
async function canJoinPaidWorkshops(user) {
    if (!user) return false;
    return roleSnapshot(user).isSuperAdmin || await hasActiveSubscription(user.id_user);
}

// checkLimit: booking a place yourself — a socio/a's monthly workshops
// (workshop_allowance.js). An invitation accepted isn't limited (the
// organisers chose them), though it counts.
async function workshopAccess(req, workshop, { checkLimit = false } = {}) {
    const user = await getRequestUser(req);
    if (!user) return { user: null, code: 'login_required' };
    if (workshop?.free_workshop) return { user, code: null };
    if (!checkLimit) return (await canJoinPaidWorkshops(user)) ? { user, code: null } : { user, code: 'subscription_required' };
    const standing = standingOn(await allowanceOf(user), workshop);
    if (standing.free) return { user, code: null };
    return { user, code: standing.member ? 'limit_reached' : 'subscription_required' };
}

/**
 * Booking gate. Sends a 403 with the `code` the front-end uses — never a 401,
 * which logs the reader out. Returns the user when they're allowed.
 */
async function requireWorkshopAccess(req, res, workshop, options) {
    const { user, code } = await workshopAccess(req, workshop, options);
    if (!code) return user;
    res.status(403).json({
        error: code === 'login_required'
            ? 'Inicia sesión para reservar plaza'
            : code === 'limit_reached'
                ? 'Ya has reservado los talleres de tu cuota para ese mes: puedes pagar esta plaza o subir de cuota'
                : 'Las reservas de los talleres son exclusivas para socios/as de la revista',
        code
    });
    return null;
}

// A contest as this viewer sees it: its managers (super admins included) see
// everything; anyone else, the winners only from the jury's day on, and never
// the review's reason.
function contestForViewer(w, manages) {
    if (!isContest(w) || manages) return w;
    const { rejection_reason_workshop, ...rest } = w;
    return w.contest_phase === 'resolved' ? rest : { ...rest, awards_workshop: awardsWithoutWinners(w.awards_workshop) };
}

// Workshops and contests waiting for review (or sent back) are seen only by
// their managers and the super admins — and, if one was published and went
// back to review, by whoever already has a place in it (utils/review.js).
async function shapeForViewer(list, user) {
    const out = [];
    for (const w of list) {
        const manages = user ? await isWorkshopManager(user, w) : false;
        if (w.review_status_workshop !== 'approved' && !manages && !w.reserved_by_me) continue;
        out.push(contestForViewer(w, manages));
    }
    return out;
}

// Public: anyone can see the workshops and contests.
// Signed in, each card also says what this reader can do (personalize).
async function getAll(req, res) {
    try {
        const { error, data } = await magazineWorkshopController.getAll();
        if (error) return res.json({ error, data });
        const user = await getRequestUser(req);
        let list = user
            ? await magazineWorkshopController.personalize(data, user.id_user, await allowanceOf(user), { paymentsOpen: paymentsOpenFor(user) })
            : data;
        if (user) {
            // Whoever runs a workshop doesn't ask for a place in it: they open
            // one by editing its capacity.
            for (const w of list) {
                if (w.can_request_spot && await isWorkshopManager(user, w)) w.can_request_spot = false;
            }
        }
        // How many asked for an extra place: the super admins' only.
        if (!answersSpotRequests(user)) list = list.map(({ spot_request_count, ...w }) => w);
        res.json({ error: null, data: await shapeForViewer(list, user) });
    } catch (err) {
        console.error("-> workshop api getAll() - Error =", err);
        res.status(500).json({ error: "Error al obtener los talleres", details: err.message });
    }
}

// Workshop page: signed-in readers (the list is public). Adds
// `reserved_by_me`, `booking_code` (null = can book, 'subscription_required'
// or 'blocked'), `my_invitation` (a pending invitation for the reader) and
// `can_manage`. The participants, invitations and blocked users are only
// sent to the workshop's managers.
async function getById(req, res) {
    try {
        const { id_workshop } = req.params;
        if (!id_workshop) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        const user = await getRequestUser(req);
        if (!user) {
            const kind = await magazine_workshop_model.findByPk(id_workshop, { attributes: ['kind_workshop'] });
            return res.status(403).json({
                error: isContest(kind) ? 'Inicia sesión para ver la convocatoria' : 'Inicia sesión para ver el taller',
                code: 'login_required'
            });
        }
        const { error, data } = await magazineWorkshopController.getById(id_workshop);
        if (error) return res.status(404).json({ error });

        const canManage = await isWorkshopManager(user, data);
        const participants = data.participants || [];
        // Not published (in review, or sent back): its managers only — and
        // whoever already has a place in it.
        if (data.review_status_workshop !== 'approved' && !canManage && !participants.some((p) => p.id_user === user.id_user)) {
            return res.status(404).json({ error: isContest(data) ? 'Convocatoria no encontrada' : 'Taller no encontrado' });
        }
        // Their standing: a socio/a's workshops of that month (workshop_allowance.js).
        const allowance = await allowanceOf(user);
        const standing = standingOn(allowance, data);
        let bookingCode = null;
        if (await magazineWorkshopController.isBlocked(id_workshop, user.id_user)) bookingCode = 'blocked';
        else if (!standing.free) bookingCode = standing.member ? 'limit_reached' : 'subscription_required';

        const isMember = allowance.member;
        // Not booking it for free (not a socio/a, or past their workshops of
        // that month), a workshop for socios/as with a price, payments open
        // to them: they can pay for a place (or ask for an extra one, paying).
        const canPay = !standing.free && paymentsOpenFor(user) && priceOf(data) > 0;
        const paid = await workshop_payment_model.findOne({
            where: { workshop_id: id_workshop, user_id: user.id_user, status: 'paid' },
            attributes: ['amount_cents', 'paid_at', 'refund_offer_at'],
            order: [['paid_at', 'DESC']]
        });
        const out = {
            ...data,
            reserved_by_me: participants.some((p) => p.id_user === user.id_user),
            booking_code: bookingCode,
            my_invitation: await magazineWorkshopController.myPendingInvitation(id_workshop, user.id_user),
            my_spot_request: await magazineWorkshopController.mySpotRequest(id_workshop, user.id_user),
            // Socios/as — or anyone signed in, if it's free — can ask for an
            // extra place when it's full.
            is_member: await hasActiveSubscription(user.id_user),
            can_manage: canManage
        };
        out.can_request_spot = !canManage && magazineWorkshopController.canRequestSpot(out, {
            reserved: out.reserved_by_me,
            blocked: bookingCode === 'blocked',
            request: out.my_spot_request?.status || null,
            isMember,
            canPay
        });
        out.can_pay = canPay && !out.reserved_by_me && bookingCode !== 'blocked';
        // A socio/a with a monthly limit: how many workshops of that month
        // they've booked and how many are left (not for open calls).
        out.allowance = !isContest(data) && standing.member && standing.limit !== null && standing.month
            ? { limit: standing.limit, used: standing.used, left: standing.left, month: standing.month }
            : null;
        // Their booking was paid (not a socio/a): what, and when.
        // refund_offer: the date changed after they paid — cancelling gives
        // the money back until it starts (conditions of the workshops).
        out.paid_by_me = paid && out.reserved_by_me
            ? { amount_cents: paid.amount_cents, paid_at: paid.paid_at, refund_offer: !!paid.refund_offer_at && !hasStarted(data) }
            : null;
        if (!answersSpotRequests(user)) delete out.spot_request_count;
        // A contest: the reader's own work, and how many works came in (managers).
        if (isContest(data)) {
            out.my_entry = await magazineWorkshopController.myEntry(id_workshop, user.id_user);
            if (canManage) out.entry_count = await magazineWorkshopController.countEntries(id_workshop);
        }
        if (canManage) {
            if (answersSpotRequests(user)) out.spot_requests = await magazineWorkshopController.loadWorkshopSpotRequests(id_workshop);
            out.invitations = await magazineWorkshopController.loadWorkshopInvitations(id_workshop);
            out.blocked_users = await magazineWorkshopController.loadWorkshopBlocked(id_workshop);
        } else {
            delete out.participants;
        }
        res.json({ error, data: contestForViewer(out, canManage) });
    } catch (err) {
        console.error("-> workshop api getById() - Error =", err);
        res.status(500).json({ error: "Error al obtener el taller", details: err.message });
    }
}

// The list on a card: who has a place and who has asked for an extra one
// (super admins only, user 2027-01-01). Asked for as it's unfolded.
async function people(req, res) {
    try {
        if (!await requireSuperAdmin(req, res)) return; // 403 already sent
        const id = positiveId(req.params.id_workshop);
        const workshop = id && await magazine_workshop_model.findByPk(id, { attributes: ['id_workshop', 'active_workshop'] });
        if (!workshop?.active_workshop) return res.status(404).json({ error: 'Taller no encontrado' });
        res.json({ error: null, data: await magazineWorkshopController.loadWorkshopPeople(id) });
    } catch (err) {
        console.error("-> workshop api people() - Error =", err);
        res.status(500).json({ error: "No se pudo cargar la lista de personas" });
    }
}

async function create(req, res) {
    try {
        const admin = await requireWorkshopCreator(req, res);
        if (!admin) return; // 403 already sent

        const { title_workshop, description_workshop, location_workshop, date_workshop,
            cover_image_workshop, capacity_workshop, audience_workshop, free_workshop, price_workshop, lat_workshop, lng_workshop, authors, author_name,
            kind_workshop, registration_start_workshop, registration_end_workshop, resolution_date_workshop, awards_workshop,
            with_prizes_workshop, section_workshop, translations_workshop } = req.body;

        // Every super admin approves it before it's published — the
        // president's is published at once, unless they ask for the others'
        // review (send_to_review) (utils/review.js).
        const contest = kind_workshop === 'contest';
        const wantsReview = req.body?.send_to_review === true;
        const president = roleSnapshot(admin).isPresident && !wantsReview;
        const data = {
            kind_workshop: contest ? 'contest' : 'workshop',
            registration_start_workshop,
            registration_end_workshop,
            resolution_date_workshop,
            awards_workshop,
            with_prizes_workshop,
            section_workshop,
            review_status_workshop: president ? 'approved' : 'pending',
            title_workshop,
            description_workshop,
            location_workshop,
            date_workshop: date_workshop || null,
            cover_image_workshop: cover_image_workshop || null,
            capacity_workshop,
            audience_workshop,
            free_workshop: free_workshop === true,
            price_workshop,
            lat_workshop,
            lng_workshop,
            author_id: admin.id_user,
            author_name: author_name || admin.name_user,
            authors: Array.isArray(authors) ? authors : undefined,
            // Title / description in English and Basque (utils/translations.js).
            translations_workshop
        };

        const { error, data: result, success, details } = await magazineWorkshopController.create(data);
        if (error) return res.status(400).json({ error, details });
        // Sent to review: a super admin creating it approves it (alone, it's
        // published).
        if (!president && result?.id_workshop) {
            const created = await magazine_workshop_model.findByPk(result.id_workshop);
            const { published } = await review.submit('workshop', created, admin, null, { review: wantsReview });
            if (published) {
                result.review_status_workshop = 'approved';
                return res.json({ error: null, data: result, success: contest ? "Convocatoria creada" : "Taller creado" });
            }
        }
        res.json({ error: null, data: result, success });
    } catch (err) {
        console.error("-> workshop api create() - Error =", err);
        res.status(500).json({ error: "Error al crear el taller", details: err.message });
    }
}

async function update(req, res) {
    try {
        const { id_workshop } = req.params;
        if (!id_workshop) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        const admin = await requireWorkshopManager(req, res, id_workshop);
        if (!admin) return;

        const { title_workshop, description_workshop, location_workshop, date_workshop,
            cover_image_workshop, capacity_workshop, audience_workshop, free_workshop, price_workshop, lat_workshop, lng_workshop, authors, author_name,
            registration_start_workshop, registration_end_workshop, resolution_date_workshop, awards_workshop,
            with_prizes_workshop, section_workshop, translations_workshop } = req.body;

        const data = {};
        if (registration_start_workshop !== undefined) data.registration_start_workshop = registration_start_workshop;
        if (registration_end_workshop !== undefined) data.registration_end_workshop = registration_end_workshop;
        if (resolution_date_workshop !== undefined) data.resolution_date_workshop = resolution_date_workshop;
        if (awards_workshop !== undefined) data.awards_workshop = awards_workshop;
        if (with_prizes_workshop !== undefined) data.with_prizes_workshop = with_prizes_workshop;
        if (section_workshop !== undefined) data.section_workshop = section_workshop;
        if (title_workshop !== undefined) data.title_workshop = title_workshop;
        if (description_workshop !== undefined) data.description_workshop = description_workshop;
        if (location_workshop !== undefined) data.location_workshop = location_workshop;
        if (date_workshop !== undefined) data.date_workshop = date_workshop || null;
        if (cover_image_workshop !== undefined) data.cover_image_workshop = cover_image_workshop;
        if (capacity_workshop !== undefined) data.capacity_workshop = capacity_workshop;
        if (audience_workshop !== undefined) data.audience_workshop = audience_workshop;
        if (free_workshop !== undefined) data.free_workshop = free_workshop === true;
        if (price_workshop !== undefined) data.price_workshop = price_workshop;
        if (lat_workshop !== undefined) data.lat_workshop = lat_workshop;
        if (lng_workshop !== undefined) data.lng_workshop = lng_workshop;
        if (author_name !== undefined) data.author_name = author_name;
        if (authors !== undefined) data.authors = authors;
        if (translations_workshop !== undefined) data.translations_workshop = translations_workshop;

        const before = await magazine_workshop_model.findByPk(id_workshop, { attributes: ['date_workshop', 'review_status_workshop', 'kind_workshop'] });
        const { error, data: result, success: updated } = await magazineWorkshopController.update(id_workshop, data);
        if (error) return res.status(400).json({ error });
        // Its review (utils/review.js): sent back → to the review again;
        // published or in review → back to review (hidden until every super
        // admin approves it again) — except the president's changes to a
        // published one.
        let success = updated;
        const contest = isContest(before);
        // send_to_review: the president asks for the others' review.
        const wantsReview = req.body?.send_to_review === true;
        if (before?.review_status_workshop === 'rejected') {
            const { published } = await review.submit('workshop', await magazine_workshop_model.findByPk(id_workshop), admin, null, { review: wantsReview });
            if (!published) success = contest ? "Convocatoria enviada de nuevo a revisión" : "Taller enviado de nuevo a revisión";
        } else {
            const reviewed = await review.reopenAfterEdit('workshop', id_workshop, admin, { review: wantsReview });
            if (reviewed?.reopened && !reviewed.published) {
                success = contest
                    ? "Guardada. La convocatoria vuelve a revisión: se publicará cuando la aprueben todos los super admins"
                    : "Guardado. El taller vuelve a revisión: se publicará cuando lo aprueben todos los super admins";
            }
        }
        if (result) result.review_status_workshop = (await magazine_workshop_model.findByPk(id_workshop, { attributes: ['review_status_workshop'] }))?.review_status_workshop;
        // A new date: everyone booked is told by e-mail; those who paid may
        // now cancel with a refund until it starts.
        let refundOffers = 0;
        let dateNotices = 0;
        if (date_workshop !== undefined && before?.date_workshop) {
            // Both as stored (the form's format doesn't matter).
            const after = await magazine_workshop_model.findByPk(id_workshop);
            if (after && !isContest(after) && after.date_workshop && !sameStart(before.date_workshop, after.date_workshop) && !hasStarted(after)) {
                refundOffers = await offerRefunds(after, before.date_workshop);
                const bookers = await unpaidBookers(after.id_workshop);
                if (bookers.length) later(() => tellBookers(bookers, 'date_booking', after, { oldDate: before.date_workshop, newDate: after.date_workshop }));
                dateNotices = refundOffers + bookers.length;
            }
        }
        res.json({ error: null, data: result, success, refund_offers: refundOffers, date_notices: dateNotices });
    } catch (err) {
        console.error("-> workshop api update() - Error =", err);
        res.status(500).json({ error: "Error al actualizar el taller", details: err.message });
    }
}

async function remove(req, res) {
    try {
        const { id_workshop } = req.params;
        if (!id_workshop) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        const admin = await requireWorkshopManager(req, res, id_workshop);
        if (!admin) return;
        // La Rabia cancels it: the paid places go back first (if it hasn't
        // started). If Stripe can't give back any of them, it stays.
        const workshop = await magazine_workshop_model.findByPk(id_workshop);
        let refunded = [];
        // Those booked without paying are told too (read before anything goes).
        const bookers = workshop && !isContest(workshop) && !hasStarted(workshop) ? await unpaidBookers(workshop.id_workshop) : [];
        if (workshop && !isContest(workshop)) {
            const result = await refundWorkshop(workshop);
            if (result.failed.length) {
                return res.status(502).json({ error: 'No se pudo devolver el dinero de alguna plaza pagada en Stripe: el taller no se ha borrado. Inténtalo de nuevo', code: 'refund_failed' });
            }
            refunded = result.refunded;
        }
        const { error, data, message } = await magazineWorkshopController.removeById(id_workshop);
        if (error) return res.status(404).json({ error });
        const date = workshop?.date_workshop || null;
        later(async () => {
            for (const payment of refunded) await tellPlace(payment, 'cancelled', workshop, { date });
            if (bookers.length) await tellBookers(bookers, 'cancelled_booking', workshop, { date });
        });
        res.json({ error: null, data, message, refunded: refunded.length, told: refunded.length + bookers.length });
    } catch (err) {
        console.error("-> workshop api remove() - Error =", err);
        res.status(500).json({ error: "Error al eliminar el taller", details: err.message });
    }
}

// Before the cover is received (the upload names and replaces files on
// disk): a real workshop id and one of its managers.
async function mayUploadCover(req, res) {
    const id = positiveId(req.headers['x-workshop-id']);
    if (!id) {
        res.status(400).json({ error: 'El ID del taller es obligatorio' });
        return null;
    }
    return requireWorkshopManager(req, res, id);
}

async function uploadCoverImage(req, res) {
    try {
        const workshopId = req.headers['x-workshop-id'];
        if (!workshopId) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        const admin = await requireWorkshopManager(req, res, workshopId);
        if (!admin) return;
        if (!req.file) return res.status(400).json({ error: 'No se ha subido ningún archivo' });

        const filePath = req.file.path;
        const assetsIndex = filePath.indexOf('assets');
        if (assetsIndex === -1) return res.status(500).json({ error: 'Estructura de ruta inválida' });
        const relativePath = filePath.substring(assetsIndex).replace(/\\/g, '/');

        const { error, data, message } = await magazineWorkshopController.uploadCoverImage(workshopId, relativePath);
        if (error) return res.status(400).json({ error });
        // A new cover of something published or in review: back to review.
        await review.reopenAfterEdit('workshop', workshopId, admin);
        res.json({ error: null, data, message });
    } catch (err) {
        console.error("-> workshop api uploadCoverImage() - Error =", err);
        res.status(500).json({ error: "Error al subir la imagen", details: err.message });
    }
}

async function reserve(req, res) {
    try {
        const { id_workshop } = req.params;
        if (!id_workshop) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        const workshop = await magazine_workshop_model.findByPk(id_workshop, { attributes: ['id_workshop', 'free_workshop', 'kind_workshop', 'date_workshop'] });
        // A contest: anyone signed in signs up. A workshop: within the
        // socio/a's workshops of that month (workshop_allowance.js).
        const user = isContest(workshop)
            ? await getRequestUser(req)
            : await requireWorkshopAccess(req, res, workshop, { checkLimit: true });
        if (!user) {
            if (!res.headersSent) res.status(403).json({ error: 'Inicia sesión para inscribirte', code: 'login_required' });
            return;
        }
        const result = await magazineWorkshopController.reserve(id_workshop, user.id_user);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api reserve() - Error =", err);
        res.status(500).json({ error: "Error al reservar", details: err.message });
    }
}

async function cancelReservation(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(401).json({ error: 'Autenticación requerida' });
        const { id_workshop } = req.params;
        if (!id_workshop) return res.status(400).json({ error: 'El ID del taller es obligatorio' });
        // A paid place (conditions of the workshops, ?legal=talleres).
        const paid = await paidPlaceOf(id_workshop, user.id_user);
        if (paid) {
            const workshop = await magazine_workshop_model.findByPk(id_workshop);
            // The date changed after they paid: cancelling gives it back.
            if (workshop && paid.refund_offer_at && !hasStarted(workshop)) {
                try {
                    await refundPayment(paid, 'date');
                } catch (err) {
                    console.error(`-> workshop api cancelReservation() - refund of payment ${paid.id_payment} failed:`, err.message);
                    return res.status(502).json({ error: REFUND_FAILED, code: 'refund_failed' });
                }
                const result = await magazineWorkshopController.cancelReservation(id_workshop, user.id_user);
                later(() => tellPlace(paid, 'refunded', workshop));
                return res.json({ ...result, error: null, success: 'Plaza cancelada: te devolvemos lo que pagaste. Llegará a tu tarjeta en 5–10 días', refunded: true });
            }
            // Otherwise it isn't refunded: they can free it for someone else,
            // once they've said so (?release=1).
            if (String(req.query.release) !== '1') {
                return res.status(409).json({ error: 'Has pagado esta plaza: si no puedes venir, el importe no se devuelve. Confirma si quieres liberarla para otra persona', code: 'paid_no_refund' });
            }
            const result = await magazineWorkshopController.cancelReservation(id_workshop, user.id_user);
            if (result.error) return res.status(400).json(result);
            await paid.update({ status: 'released', released_at: new Date() });
            console.log(`[workshop-payment] released payment ${paid.id_payment} workshop ${id_workshop} user ${user.id_user} (no refund)`);
            // A written record: what they freed, and that it isn't refunded.
            later(() => tellPlace(paid, 'released', workshop, { date: workshop?.date_workshop || null }));
            return res.json({ ...result, success: 'Has liberado tu plaza. El importe no se devuelve' });
        }
        const result = await magazineWorkshopController.cancelReservation(id_workshop, user.id_user);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api cancelReservation() - Error =", err);
        res.status(500).json({ error: "Error al cancelar la reserva", details: err.message });
    }
}

// ── Participant management: the workshop's managers ──

// The target user id, from the URL or the body.
const targetUserId = (req) => {
    const n = Number(req.params.id_user ?? req.body?.user_id);
    return Number.isInteger(n) && n > 0 ? n : null;
};

// Run a management operation and answer with the updated lists.
async function manage(req, res, run) {
    try {
        const { id_workshop } = req.params;
        const manager = await requireWorkshopManager(req, res, id_workshop);
        if (!manager) return;
        const userId = targetUserId(req);
        if (!userId) return res.status(400).json({ error: 'Falta el usuario' });
        const result = await run(id_workshop, userId, manager);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api manage() - Error =", err);
        res.status(500).json({ error: "Error al gestionar participantes", details: err.message });
    }
}

// Invite someone (subscribers and the magazine team). Managers book their
// own place with "Reservar plaza".
const inviteParticipant = (req, res) => manage(req, res, async (id, userId, manager) => {
    if (userId === manager.id_user) return { error: 'Para apuntarte tú, usa «Reservar plaza»' };
    // Super admins invite anyone with an account, socio/a or not, even to a
    // workshop for socios/as: for someone who isn't one, the invitation is
    // the way in — to accept it they pay their place or become a socio/a
    // (2026-12-25); they get an e-mail too.
    const superAdmin = roleSnapshot(manager).isSuperAdmin;
    const result = await magazineWorkshopController.inviteUser(id, userId, manager.id_user, { anyone: superAdmin });
    if (!result.error && superAdmin) await emailInvitee(id, userId);
    return result;
});

// The invitation e-mail: how to get in. Invited from the search, only someone
// who isn't a socio/a in a workshop for socios/as gets it (the others have the
// bell); invited by e-mail (`always`), everyone. What it says depends on the
// workshop and on them: free → sign in and accept; a socio/a → accept; not
// one → pay the place or become a socio/a (2026-12-25). After the answer.
async function emailInvitee(workshopId, userId, { always = false } = {}) {
    const [workshop, invitee] = await Promise.all([
        magazine_workshop_model.findByPk(workshopId),
        user_model.findByPk(userId)
    ]);
    if (!workshop || !invitee?.email_user) return false;
    const member = !workshop.free_workshop && await canJoinPaidWorkshops(invitee);
    if (!always && (workshop.free_workshop || member)) return false;
    const price = priceOf(workshop);
    const mode = workshop.free_workshop ? 'free'
        : member ? 'member'
            : price > 0 && paymentsOpenFor(invitee) ? 'pay' : 'join';
    later(() => sendWorkshopInvitationEmail({
        userEmail: invitee.email_user,
        userName: invitee.name_user,
        title: workshop.title_workshop,
        date: workshop.date_workshop,
        place: workshop.location_workshop,
        workshopId: workshop.id_workshop,
        hasAccount: !!(invitee.google_id || invitee.pass_user),
        mode,
        price
    }));
    return true;
}

/**
 * POST /manage/:id_workshop/invitations/email { email, name } — super admins:
 * invite someone by their e-mail, with an account or not yet (then one is
 * made for that e-mail, theirs on their first Google sign-in, like an invited
 * author). They get the e-mail: a free workshop, they sign in and accept;
 * one for socios/as, they pay their place or become a socio/a (a socio/a
 * accepts it as it is).
 */
async function inviteByEmail(req, res) {
    try {
        const { id_workshop } = req.params;
        const manager = await requireWorkshopManager(req, res, id_workshop);
        if (!manager) return;
        if (!roleSnapshot(manager).isSuperAdmin) {
            return res.status(403).json({ error: 'Solo los super admins invitan por email', code: 'super_admin_required' });
        }
        const email = String(req.body?.email || '').trim().toLowerCase();
        const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
            return res.status(400).json({ error: 'El email no es válido', code: 'invalid_email' });
        }
        let user = await user_model.findOne({ where: { email_user: email } });
        if (!user) {
            if (!name || name.length > 100) return res.status(400).json({ error: 'Escribe su nombre', code: 'name_required' });
            if (await user_model.findOne({ where: { name_user: name } })) {
                return res.status(409).json({ error: `Ya hay una cuenta llamada «${name}». Usa un nombre que la distinga.`, code: 'name_taken' });
            }
            // A Google account without a password: the first Google sign-in
            // with this email makes it theirs (google_oauth_controller.js).
            user = await user_model.create({
                name_user: name, email_user: email, pass_user: null, google_id: null,
                auth_provider: 'google', email_verified: false, location_user: '', age_user: 18,
                // Not theirs yet: the newsletter starts on their first sign-in.
                receives_newsletter: false
            });
        }
        if (user.id_user === manager.id_user) return res.status(400).json({ error: 'Para apuntarte tú, usa «Reservar plaza»' });
        const result = await magazineWorkshopController.inviteUser(id_workshop, user.id_user, manager.id_user, { anyone: true });
        if (result.error) return res.status(400).json(result);
        // The e-mail, always: that's how they learn of it.
        const emailed = await emailInvitee(id_workshop, user.id_user, { always: true });
        res.json({ ...result, emailed, success: emailed ? `Invitación enviada a ${email}` : result.success });
    } catch (err) {
        console.error("-> workshop api inviteByEmail() - Error =", err);
        res.status(500).json({ error: "Error al enviar la invitación", details: err.message });
    }
}

const withdrawInvitation = (req, res) => manage(req, res,
    (id, userId) => magazineWorkshopController.withdrawInvitation(id, userId));

// The organisers cancel someone's place (remove or block them): if they
// paid it, it's refunded first — and if Stripe can't, nothing changes.
async function cancellingTheirPlace(id, userId, run) {
    const workshop = await magazine_workshop_model.findByPk(id);
    const refund = workshop && !isContest(workshop) ? await refundPlaceOf(workshop, userId, 'removed') : { payment: null };
    if (refund.error) return { error: refund.error, code: refund.code };
    const result = await run();
    if (refund.payment) {
        later(() => tellPlace(refund.payment, 'removed', workshop));
        if (!result.error) result.refunded = true;
    }
    return result;
}

const removeParticipant = (req, res) => manage(req, res,
    (id, userId) => cancellingTheirPlace(id, userId, () => magazineWorkshopController.removeParticipant(id, userId)));

const blockUser = (req, res) => manage(req, res, async (id, userId, manager) => {
    if (userId === manager.id_user) return { error: 'No puedes bloquearte a ti mismo/a' };
    return cancellingTheirPlace(id, userId, () => magazineWorkshopController.blockUser(id, userId, manager.id_user));
});

const unblockUser = (req, res) => manage(req, res,
    (id, userId) => magazineWorkshopController.unblockUser(id, userId));

// ── Extra places in a full workshop ──

// POST /spot-requests/:id_workshop { message } — a socio/a asks for one.
async function requestSpot(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para pedir una plaza', code: 'login_required' });
        // A free workshop: anyone signed in. Otherwise socios/as — or someone
        // who isn't one, if it has a price they can pay.
        const workshop = await magazine_workshop_model.findByPk(req.params.id_workshop, { attributes: ['id_workshop', 'free_workshop', 'price_workshop', 'kind_workshop'] });
        if (!workshop?.free_workshop && !(await canJoinPaidWorkshops(user)) && !(paymentsOpenFor(user) && priceOf(workshop) > 0)) {
            return res.status(403).json({ error: 'Solo los socios/as de la revista pueden pedir una plaza extra', code: 'membership_required' });
        }
        const result = await magazineWorkshopController.requestSpot(req.params.id_workshop, user.id_user, req.body?.message);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api requestSpot() - Error =", err);
        res.status(500).json({ error: "Error al enviar la solicitud", details: err.message });
    }
}

// DELETE /spot-requests/:id_workshop — they withdraw it while it's pending.
async function withdrawSpotRequest(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión', code: 'login_required' });
        const result = await magazineWorkshopController.withdrawSpotRequest(req.params.id_workshop, user.id_user);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api withdrawSpotRequest() - Error =", err);
        res.status(500).json({ error: "Error al retirar la solicitud", details: err.message });
    }
}

// POST /manage/:id_workshop/spot-requests/:id_user { response: 'accept' | 'decline' }
// The super admins (answersSpotRequests).
async function respondSpotRequest(req, res) {
    try {
        const { id_workshop } = req.params;
        const user = await getRequestUser(req);
        const workshop = await magazine_workshop_model.findByPk(id_workshop, { attributes: ['id_workshop', 'author_id', 'free_workshop', 'date_workshop'] });
        if (!workshop) return res.status(404).json({ error: 'Taller no encontrado' });
        if (!answersSpotRequests(user)) {
            return res.status(403).json({ error: 'Solo el super-administrador puede responder a las solicitudes de plaza' });
        }
        const userId = targetUserId(req);
        if (!userId) return res.status(400).json({ error: 'Falta el usuario' });
        // Not booking it for free (not a socio/a, or past their workshops of
        // that month) in a workshop for socios/as: the place is theirs once paid.
        const requester = await user_model.findByPk(userId);
        const requesterPays = !workshop.free_workshop && !standingOn(await allowanceOf(requester), workshop).free;
        const result = await magazineWorkshopController.respondSpotRequest(id_workshop, userId, user.id_user, req.body?.response, { requesterPays });
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api respondSpotRequest() - Error =", err);
        res.status(500).json({ error: "Error al gestionar participantes", details: err.message });
    }
}

// POST /spot-requests/answers/seen { ids } — the requester has seen the answers.
async function markSpotAnswersSeen(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión', code: 'login_required' });
        const result = await magazineWorkshopController.markSpotAnswersSeen(user.id_user, req.body?.ids);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> workshop api markSpotAnswersSeen() - Error =", err);
        res.status(500).json({ error: "Error al actualizar las notificaciones", details: err.message });
    }
}

// People to invite / block, by name (?q=, 2+ characters).
async function searchUsers(req, res) {
    try {
        const { id_workshop } = req.params;
        const manager = await requireWorkshopManager(req, res, id_workshop);
        if (!manager) return;
        // A super admin invites anyone with an account (inviteParticipant).
        const result = await magazineWorkshopController.searchUsers(id_workshop, req.query.q, { anyone: roleSnapshot(manager).isSuperAdmin });
        if (result.error) return res.status(400).json(result);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> workshop api searchUsers() - Error =", err);
        res.status(500).json({ error: "Error al buscar usuarios", details: err.message });
    }
}

// ── Invitations: the invited reader and the inviter ──

// The signed-in reader's workshop notifications (invitations to answer and
// answers to the invitations they sent). Signed out: empty (never a 401,
// which logs the reader out).
async function invitationFeed(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.json({ error: null, data: { invitations: [], responses: [], spot_requests: [], spot_answers: [], contest_reviews: [] } });
        const result = await magazineWorkshopController.invitationFeed(user.id_user);
        if (result.error) return res.status(500).json(result);
        // Extra-place requests: the pending ones for the super admins (all of
        // them — answersSpotRequests), and to everyone the answers to their own.
        const role = roleSnapshot(user);
        const managed = answersSpotRequests(user) ? 'all' : [];
        const spots = await magazineWorkshopController.spotFeed(user.id_user, managed);
        // The super admins' decisions on the contests they created.
        const contest_reviews = role.canCreateContent ? await magazineWorkshopController.reviewFeed(user.id_user) : [];
        res.json({ error: null, data: { ...result.data, ...spots, contest_reviews } });
    } catch (err) {
        console.error("-> workshop api invitationFeed() - Error =", err);
        res.status(500).json({ error: "Error al cargar las invitaciones", details: err.message });
    }
}

// Accept ({ response: 'accept' } — books the held place; needs the right to
// book) or decline ({ response: 'decline' }).
async function respondInvitation(req, res) {
    try {
        const response = req.body?.response;
        if (!['accept', 'decline'].includes(response)) return res.status(400).json({ error: 'Respuesta no válida' });
        let workshop = null;
        // Accepting a place in a workshop for socios/as needs being one —
        // also when a super admin invited someone who isn't: the invitation is
        // the way in, not a free place — they pay their place (paying accepts
        // it: finalizeWorkshopPayment) or become a socio/a and accept (the
        // association, 2026-12-25). 403 subscription_required otherwise.
        if (response === 'accept') {
            const invitation = await workshop_invitation_model.findByPk(Number(req.params.id_invitation) || 0, { attributes: ['workshop_id'] });
            if (invitation) workshop = await magazine_workshop_model.findByPk(invitation.workshop_id, { attributes: ['id_workshop', 'free_workshop'] });
        }
        const user = response === 'accept'
            ? await requireWorkshopAccess(req, res, workshop)
            : await getRequestUser(req);
        if (!user) {
            if (!res.headersSent) res.status(403).json({ error: 'Inicia sesión para responder', code: 'login_required' });
            return;
        }
        const id = Number(req.params.id_invitation);
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invitación no válida' });
        const result = await magazineWorkshopController.respondInvitation(id, user.id_user, response);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> workshop api respondInvitation() - Error =", err);
        res.status(500).json({ error: "Error al responder a la invitación", details: err.message });
    }
}

// The inviter has seen these answers ({ ids: [...] }).
async function markResponsesSeen(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión', code: 'login_required' });
        const result = await magazineWorkshopController.markResponsesSeen(user.id_user, req.body?.ids);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> workshop api markResponsesSeen() - Error =", err);
        res.status(500).json({ error: "Error al actualizar las notificaciones", details: err.message });
    }
}

// ── Who can teach a workshop ──

/**
 * GET /hosts — the team (editors, admins, super admins) and the visual
 * artists: who can be a workshop's tallerista (or a contest's organiser) —
 * the workshop editor's list. Super admins also get the authors and artists
 * they invited who haven't answered yet (`invited`), to credit them from the
 * start. The team only (canCreateContent).
 */
async function hosts(req, res) {
    try {
        const user = await getRequestUser(req);
        const role = roleSnapshot(user);
        if (!user || !role.canCreateContent) {
            return res.status(403).json({ error: 'Solo el equipo de la revista puede hacer esto', code: 'creator_required' });
        }
        const rows = await user_model.findAll({
            where: {
                [Op.or]: [
                    { is_editor: true }, { is_admin: true }, { is_super_admin: true }, { is_artist: true },
                    ...(role.isSuperAdmin ? [{ author_invite_status: 'pending' }, { artist_invite_status: 'pending' }] : [])
                ]
            },
            attributes: ['id_user', 'name_user', 'image_user', 'is_editor', 'is_admin', 'is_super_admin', 'is_artist', 'author_invite_status', 'artist_invite_status'],
            order: [['name_user', 'ASC']]
        });
        const flag = (v) => v === true || v === 1;
        res.json({
            error: null,
            data: rows.map((u) => {
                const team = flag(u.is_editor) || flag(u.is_admin) || flag(u.is_super_admin);
                return {
                    id_user: u.id_user,
                    name_user: u.name_user,
                    image_user: u.image_user,
                    // 'team' | 'artist' | 'invited' (hasn't answered an invitation yet)
                    kind: team ? 'team' : flag(u.is_artist) ? 'artist' : 'invited'
                };
            })
        });
    } catch (err) {
        console.error("-> workshop api hosts() - Error =", err);
        res.status(500).json({ error: "Error al cargar las personas", details: err.message });
    }
}

// ── Contests' review: super admins ──

// GET /review/pending — workshops and contests waiting for approval, each
// with who has approved it.
async function pendingContests(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const result = await magazineWorkshopController.pendingContests(admin.id_user);
        if (result.error) return res.status(500).json(result);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> workshop api pendingContests() - Error =", err);
        res.status(500).json({ error: "Error al obtener las convocatorias pendientes", details: err.message });
    }
}

// PATCH /review/:id_workshop/approve { now } | /reject { reason }
const reviewContest = (decision) => async (req, res) => {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const result = await magazineWorkshopController.reviewContest(req.params.id_workshop, decision, req.body?.reason, admin, { now: req.body?.now === true });
        if (result.code === 'president_only') return res.status(403).json(result);
        if (result.error) return res.status(400).json(result);
        res.json({ error: null, ...result });
    } catch (err) {
        console.error("-> workshop api reviewContest() - Error =", err);
        res.status(500).json({ error: "Error al revisar la convocatoria", details: err.message });
    }
};

// POST /review/seen { ids } — the creator has seen these decisions.
async function markReviewsSeen(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión', code: 'login_required' });
        const result = await magazineWorkshopController.markReviewsSeen(user.id_user, req.body?.ids);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> workshop api markReviewsSeen() - Error =", err);
        res.status(500).json({ error: "Error al actualizar las notificaciones", details: err.message });
    }
}

export default {
    pendingContests,
    hosts,
    approveContest: reviewContest('approve'),
    rejectContest: reviewContest('reject'),
    markReviewsSeen,
    getAll,
    getById,
    people,
    create,
    update,
    remove,
    mayUploadCover,
    uploadCoverImage,
    reserve,
    cancelReservation,
    inviteParticipant,
    inviteByEmail,
    withdrawInvitation,
    invitationFeed,
    respondInvitation,
    markResponsesSeen,
    removeParticipant,
    blockUser,
    unblockUser,
    searchUsers,
    requestSpot,
    withdrawSpotRequest,
    respondSpotRequest,
    markSpotAnswersSeen
};

// For the workshop payments (workshop_payment_api_controller.js).
export { canJoinPaidWorkshops, paymentsOpenFor };
