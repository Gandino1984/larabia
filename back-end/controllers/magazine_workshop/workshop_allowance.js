// back-end/controllers/magazine_workshop/workshop_allowance.js
//
// How many workshops each person books without paying, by month — the
// membership levels (utils/membershipTiers.js; the association's decisions,
// 2026-12-22):
//   - a socio/a's level sets it: 2 (3 €), 5 (5 €) or every workshop (10 €);
//     complimentary socios/as and super admins: every workshop;
//   - counted by the MONTH THE WORKSHOP TAKES PLACE (Europe/Madrid), not when
//     it's booked: with 3 € you can go to 2 in January and 2 in February;
//   - every booking counts, free workshops too — but a free workshop is never
//     refused (anyone with an account books those, member or not);
//   - places paid for (workshop_payments 'paid') don't count, and a cancelled
//     booking frees its slot;
//   - past the limit, a workshop for socios/as can still be paid, like
//     anyone else does — or the socio/a moves up a level.
// Open calls (contests) are not workshops: they never count.
import { roleSnapshot } from "../../utils/authHelper.js";
import { workshopLimitOfRow } from "../../utils/membershipTiers.js";
import reader_subscription_model, { isLiveSubscription } from "../../models/reader_subscription_model.js";
import workshop_reservation_model from "../../models/workshop_reservation_model.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import magazine_workshop_model from "../../models/magazine_workshop_model.js";

// Dates from the database are UTC (as in magazine_workshop_controller.js).
const utcDate = (v) => (v instanceof Date ? v : v ? new Date(String(v).replace(' ', 'T') + 'Z') : null);
const MONTH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' });

/** 'YYYY-MM' of a workshop's date in Madrid, or null when it has none. */
export function monthOf(date) {
    const d = utcDate(date);
    return d && !Number.isNaN(d.getTime()) ? MONTH.format(d) : null;
}

/**
 * Everything needed to decide a person's workshops at once (a list of cards,
 * a workshop page): { member, limit (number | null = no limit), used: Map
 * 'YYYY-MM' → bookings that count, reserved: Set of workshop ids }.
 */
export async function allowanceOf(user) {
    const none = { member: false, limit: 0, used: new Map(), reserved: new Set() };
    if (!user) return none;
    let member = false;
    let limit = 0;
    if (roleSnapshot(user).isSuperAdmin) {
        member = true;
        limit = null;
    } else {
        const row = await reader_subscription_model.findOne({ where: { user_id: user.id_user } });
        if (isLiveSubscription(row)) {
            member = true;
            limit = workshopLimitOfRow(row);
        }
    }
    const reservations = await workshop_reservation_model.findAll({ where: { user_id: user.id_user }, attributes: ['workshop_id'] });
    const reserved = new Set(reservations.map((r) => r.workshop_id));
    const used = new Map();
    if (reserved.size && limit !== null) {
        const paid = new Set((await workshop_payment_model.findAll({
            where: { user_id: user.id_user, status: 'paid' }, attributes: ['workshop_id']
        })).map((p) => p.workshop_id));
        const workshops = await magazine_workshop_model.findAll({
            where: { id_workshop: [...reserved] },
            attributes: ['id_workshop', 'date_workshop', 'kind_workshop', 'active_workshop']
        });
        for (const w of workshops) {
            if (w.kind_workshop === 'contest' || !w.active_workshop || paid.has(w.id_workshop)) continue;
            const month = monthOf(w.date_workshop);
            if (month) used.set(month, (used.get(month) || 0) + 1);
        }
    }
    return { member, limit, used, reserved };
}

/**
 * Where this person stands on one workshop: { free (books without paying),
 * member, limit, used (that month, this one not counted), month, left }.
 * A free workshop is always free; one for socios/as is free for a socio/a
 * with slots left that month (or no limit, or an undated workshop).
 */
export function standingOn(allowance, workshop) {
    const month = monthOf(workshop?.date_workshop);
    // Already booked: it's theirs (and it's in `used`).
    const mine = allowance.reserved.has(workshop?.id_workshop);
    const used = allowance.used.get(month) || 0;
    const limited = allowance.member && allowance.limit !== null && !!month;
    const left = limited ? Math.max(0, allowance.limit - used) : null;
    let free;
    if (workshop?.free_workshop) free = true;
    else if (!allowance.member) free = false;
    else free = !limited || mine || left > 0;
    return { free, member: allowance.member, limit: allowance.limit, used, month, left };
}
