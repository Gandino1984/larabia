// back-end/controllers/podcast/podcast_transcriber.js
//
// The queue of transcripts: one audio at a time, by La Rabia's own service
// (transcriber/ — Whisper models on our server, no outside company). The
// queue lives in podcast_audios, so a restart loses nothing: what was being
// transcribed is queued again. It reads the file itself (the audios' folder,
// read-only); here it's only told which one, and asked how it goes.
//
// An automatic transcript arriving isn't an edit: it never sends anything
// back to review (utils/review.js).
import podcast_audio_model from "../../models/podcast_audio_model.js";

const TRANSCRIBER_URL = (process.env.TRANSCRIBER_URL || "http://larabia_transcriber:8000").replace(/\/$/, "");
const POLL_MS = 3000;
const AGAIN_MS = 60 * 1000; // the service isn't there: later
const MAX_ATTEMPTS = 3;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(method, route, body) {
    const r = await fetch(`${TRANSCRIBER_URL}${route}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20 * 1000)
    });
    return { status: r.status, data: await r.json().catch(() => null) };
}

/**
 * The service gives short phrases; readers get paragraphs: a new one after
 * a silence, or once there's enough of it and a sentence ends.
 * [{ start, end, text }] → [{ s, e, t }]
 */
export function toParagraphs(phrases) {
    const out = [];
    let now = null;
    const ends = (text) => /[.!?…]["»”’)]?$/.test(text);
    for (const { start, end, text } of phrases) {
        const t = String(text || "").replace(/\s+/g, " ").trim();
        if (!t) continue;
        const pause = now ? start - now.e : 0;
        if (now && ((pause > 2 && ends(now.t)) || (now.t.length >= 160 && ends(now.t)) || now.t.length >= 480)) {
            out.push(now);
            now = null;
        }
        if (now) {
            now.t += ` ${t}`;
            now.e = end;
        } else now = { s: start, e: end, t };
    }
    if (now) out.push(now);
    return out.map(({ s, e, t }) => ({ s: Math.round(s * 10) / 10, e: Math.round(e * 10) / 10, t }));
}

const nextInQueue = () => podcast_audio_model.findOne({
    where: { transcript_status: "queued" },
    order: [["queued_at", "ASC"]],
    attributes: { exclude: ["peaks", "transcript"] }
});

/** One audio, from start to end. False: the service can't be reached. */
async function transcribe(row) {
    const id = row.audio_id;
    const lang = row.transcript_lang;
    // Only while it's still this same job (someone may have asked for another
    // language meanwhile, or the audio may be gone).
    const mine = { audio_id: id, transcript_lang: lang, transcript_status: "running" };
    const settle = (values) => podcast_audio_model.update(values, { where: mine });

    try {
        const { status } = await ask("POST", "/jobs", { id, lang });
        if (status === 404) { // no such file
            await podcast_audio_model.update({ transcript_status: "error" }, { where: { audio_id: id } });
            return true;
        }
        if (status !== 202) return false;
    } catch {
        return false;
    }
    await podcast_audio_model.update(
        { transcript_status: "running", transcript_progress: 0, transcript_attempts: row.transcript_attempts + 1 },
        { where: { audio_id: id, transcript_lang: lang, transcript_status: "queued" } }
    );
    const failed = () => settle(row.transcript_attempts + 1 >= MAX_ATTEMPTS
        ? { transcript_status: "error" }
        : { transcript_status: "queued", queued_at: new Date() });

    let silent = 0;
    for (;;) {
        await wait(POLL_MS);
        if (!(await podcast_audio_model.count({ where: mine }))) {
            await ask("DELETE", `/jobs/${id}`).catch(() => null);
            return true;
        }
        let answer;
        try {
            answer = await ask("GET", `/jobs/${id}`);
            silent = 0;
        } catch {
            silent += 1;
            if (silent < 20) continue; // a minute without a word
            await failed();
            return false;
        }
        const job = answer.data;
        if (answer.status === 404 || job?.state === "error") {
            // It was restarted, or it couldn't.
            console.error(`[podcast] transcript of ${id}: ${job?.error || "the job is gone"}`);
            await failed();
            return true;
        }
        if (job?.state === "done") {
            const paragraphs = toParagraphs(job.segments || []);
            await settle({ transcript_status: "ready", transcript_progress: 100, transcript: JSON.stringify(paragraphs) });
            console.log(`[podcast] transcript of ${id} (${lang}): ${paragraphs.length} paragraphs in ${job.seconds} s`);
            return true;
        }
        if (Number.isFinite(job?.progress)) await settle({ transcript_progress: Math.min(99, Math.round(job.progress)) });
    }
}

let working = false;
let asked = false; // …while it was working
let later = null;

/** There may be something to transcribe (call it whenever). */
export async function wakeTranscriber() {
    asked = true;
    if (working) return;
    working = true;
    clearTimeout(later);
    const tryLater = () => {
        later = setTimeout(wakeTranscriber, AGAIN_MS);
        later.unref();
    };
    try {
        while (asked) {
            asked = false;
            const row = await nextInQueue();
            if (!row) continue;
            if (!(await transcribe(row))) {
                tryLater();
                break;
            }
            asked = true; // the next one
        }
    } catch (err) {
        console.error("[podcast] transcripts:", err.message);
        tryLater();
    }
    working = false;
}

/** At boot: what was being transcribed starts again. */
export async function resumeTranscripts() {
    await podcast_audio_model.update({ transcript_status: "queued" }, { where: { transcript_status: "running" } });
    wakeTranscriber();
}
