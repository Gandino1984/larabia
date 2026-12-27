// back-end/controllers/translate/translate_api_controller.js
//
// POST /translate { source, target, segments: ["a paragraph", …] } — the
// magazine team (editors and up) and the Galería's artists (they write their
// exhibition and can teach workshops — 2026-12-28): La Rabia's own translator, a service on our
// own server (translator/ — Opus-MT and HiTZ models), no outside company.
// The creator sends the paragraphs of a publication a few at a time (each
// request stays well under the proxy's 60 s) and the editor reviews the
// result before publishing. Nothing is stored here, and no text is logged.
import { getRequestUser, roleSnapshot } from '../../utils/authHelper.js';

const TRANSLATOR_URL = (process.env.TRANSLATOR_URL || 'http://larabia_translator:8000').replace(/\/$/, '');
const LANGS = ['es', 'en', 'eu'];
const MAX_SEGMENTS = 40;
const MAX_CHARS = 3000;        // per request: ~15 s on 2 cores, far from the proxy's 60 s
const MAX_SEGMENT_CHARS = 5000;
const TIMEOUT_MS = 55_000;

async function translate(req, res) {
    try {
        const user = await getRequestUser(req);
        const roles = roleSnapshot(user);
        if (!user || !(roles.canCreateContent || roles.isArtist)) {
            return res.status(403).json({ error: 'Solo el equipo de la revista puede hacer esto', code: 'creator_required' });
        }
        const { source, target } = req.body || {};
        const segments = req.body?.segments;
        if (!LANGS.includes(source) || !LANGS.includes(target) || source === target) {
            return res.status(400).json({ error: 'Idiomas no válidos', code: 'bad_language' });
        }
        if (!Array.isArray(segments) || segments.length === 0 || segments.length > MAX_SEGMENTS
            || !segments.every((s) => typeof s === 'string' && s.length <= MAX_SEGMENT_CHARS)
            || segments.reduce((n, s) => n + s.length, 0) > MAX_CHARS) {
            return res.status(400).json({ error: 'Demasiado texto de una vez', code: 'bad_segments' });
        }
        let answer;
        try {
            const r = await fetch(`${TRANSLATOR_URL}/translate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ source, target, segments }),
                signal: AbortSignal.timeout(TIMEOUT_MS)
            });
            answer = await r.json().catch(() => null);
            if (!r.ok || !Array.isArray(answer?.translations) || answer.translations.length !== segments.length) {
                console.error(`[translate] the translator answered ${r.status} ${answer?.error || ''}`);
                return res.status(502).json({ error: 'El traductor no ha podido traducir este texto', code: 'translate_failed' });
            }
        } catch (err) {
            console.error(`[translate] the translator can't be reached: ${err.name}`);
            return res.status(503).json({ error: 'El traductor no está disponible ahora mismo', code: 'translator_down' });
        }
        res.json({ error: null, data: { translations: answer.translations, ms: answer.ms } });
    } catch (err) {
        console.error('-> translate API - Error =', err);
        res.status(500).json({ error: 'Error al traducir' });
    }
}

export default { translate };
