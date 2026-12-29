// back-end/controllers/podcast/podcast_store.js
//
// Podcasts (2026-12-29): a publication whose blocks start with a 'podcast'
// one — its audio, its number in the series and its transcript — followed by
// the text that goes with it. A series is a project: each episode is one of
// its publications.
//
// The audio comes in by the same door as the magazine's other audios
// (POST /paisaje/audio, with ?for=podcast): normalised to −16 LUFS, here at a
// voice's bitrate. Then this file works out its length and the shape of its
// wave — the player draws it (and jumps to any point) without downloading the
// audio — and queues its transcript (podcast_transcriber.js).
//
// article_blocks.podcast_data:       { v, audioId, episode, reviewed, transcript }
//                                    (transcript false: it isn't published —
//                                    readers get nothing of it)
// article_blocks.podcast_transcript: the transcript as the editor left it
//                                    (null: the automatic one is shown)
// podcast_audios:                    what's worked out of the audio
import fs from "fs";
import path from "path";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import article_block_model from "../../models/article_block_model.js";
import podcast_audio_model from "../../models/podcast_audio_model.js";
import { AUDIO_DIR, audioStatus, audioUrl, isId } from "../paisaje/paisaje_store.js";
import { wakeTranscriber } from "./podcast_transcriber.js";

const execFileAsync = promisify(execFile);

export const TRANSCRIPT_LANGS = ["es", "en", "eu"];
export const cleanTranscriptLang = (v) => (TRANSCRIPT_LANGS.includes(v) ? v : "es");
const EPISODE_MAX = 9999;

export const parseJson = (raw) => {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch { return null; }
};
export const parsePodcast = (raw) => parseJson(raw);
/** Publishing the transcript is its author's choice: yes, unless they say no. */
export const isTranscriptPublished = (podcast) => podcast?.transcript !== false;

// ─── What's worked out of an audio ──────────────────────────────────────

/** How long, and in how many channels. */
export async function probeAudio(file) {
    const { stdout } = await execFileAsync("ffprobe", [
        "-v", "error", "-select_streams", "a:0",
        "-show_entries", "format=duration:stream=channels", "-of", "json", file
    ], { timeout: 60 * 1000 });
    const j = JSON.parse(stdout);
    return { duration: Number(j.format?.duration) || 0, channels: Number(j.streams?.[0]?.channels) || 2 };
}

/** A voice in mono needs less than one in stereo, with music. */
export const podcastBitrate = (channels) => (channels === 1 ? "96k" : "128k");

const PEAKS = 800;
const RATE = 8000;

/**
 * The shape of the wave: how loud each of its 800 slices is, 0–1. Loudness
 * (RMS), not peaks: in a slice of several seconds there's always some loud
 * sample, and the wave of an hour would be a solid bar. Read as it's decoded:
 * the audio is never whole in memory.
 */
export function measureWave(file, duration) {
    return new Promise((resolve, reject) => {
        const perSlice = Math.max(1, Math.ceil((duration * RATE) / PEAKS));
        const sums = new Float64Array(PEAKS);
        const counts = new Uint32Array(PEAKS);
        let n = 0;
        let odd = null; // half a sample at the end of a chunk
        const ff = spawn("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"],
            { stdio: ["ignore", "pipe", "ignore"] });
        ff.stdout.on("data", (chunk) => {
            const data = odd ? Buffer.concat([odd, chunk]) : chunk;
            const whole = data.length - (data.length % 2);
            odd = whole < data.length ? data.subarray(whole) : null;
            for (let i = 0; i < whole; i += 2) {
                const slice = Math.min(PEAKS - 1, Math.floor(n / perSlice));
                const v = data.readInt16LE(i) / 32768;
                sums[slice] += v * v;
                counts[slice] += 1;
                n += 1;
            }
        });
        ff.on("error", reject);
        ff.on("close", (code) => {
            if (code !== 0 || !n) return reject(new Error(`ffmpeg (wave) exited with ${code}`));
            const last = Math.min(PEAKS, Math.ceil(n / perSlice));
            const levels = Array.from({ length: last }, (_, i) => Math.sqrt(sums[i] / Math.max(1, counts[i])));
            const top = Math.max(...levels) || 1;
            resolve(levels.map((v) => Math.round((v / top) * 1000) / 1000));
        });
    });
}

/** The audio is ready (paisaje_store's queue calls it): its row, and its
 *  transcript queued. */
export async function registerPodcastAudio(id, file, { userId, lang }) {
    const { duration } = await probeAudio(file);
    const peaks = await measureWave(file, duration);
    await podcast_audio_model.upsert({
        audio_id: id,
        user_id: userId ?? null,
        duration,
        peaks,
        transcript_status: "queued",
        transcript_lang: cleanTranscriptLang(lang),
        transcript_progress: 0,
        transcript_attempts: 0,
        transcript: null,
        queued_at: new Date()
    });
    wakeTranscriber();
}

// ─── On a block ─────────────────────────────────────────────────────────

/**
 * Check and normalise what the creator sends (`podcast_data`): the audio must
 * be a podcast's and be ready. Returns { value (JSON string) } or { error }.
 */
export async function sanitizePodcast(raw) {
    const p = parsePodcast(raw);
    if (!p || typeof p !== "object" || !isId(p.audioId)) return { error: "Datos del podcast inválidos" };
    const known = audioStatus(p.audioId)?.status === "ready"
        && await podcast_audio_model.findByPk(p.audioId, { attributes: ["audio_id"] });
    if (!known) return { error: "El audio del podcast no está listo" };
    const episode = Number(p.episode);
    if (p.episode !== null && p.episode !== undefined && p.episode !== ""
        && !(Number.isInteger(episode) && episode >= 0 && episode <= EPISODE_MAX)) {
        return { error: "El número de episodio no es válido" };
    }
    return {
        value: JSON.stringify({
            v: 1,
            audioId: p.audioId,
            episode: p.episode === null || p.episode === undefined || p.episode === "" ? null : episode,
            reviewed: p.reviewed === true,
            transcript: isTranscriptPublished(p)
        })
    };
}

const TRANSCRIPT_MAX_ITEMS = 20000;
const TRANSCRIPT_MAX_CHARS = 3_000_000;
const seconds = (v) => Math.round(Math.max(0, Number(v) || 0) * 10) / 10;

/** The corrected transcript (plain text): { value (JSON string or null) } or { error }. */
export function sanitizeTranscript(raw) {
    if (raw === null || raw === "") return { value: null };
    const list = parseJson(raw);
    if (!Array.isArray(list) || list.length > TRANSCRIPT_MAX_ITEMS) return { error: "La transcripción no es válida" };
    let chars = 0;
    const items = [];
    for (const item of list) {
        if (!item || typeof item.t !== "string") return { error: "La transcripción no es válida" };
        const t = item.t.replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").trim();
        if (!t) continue;
        chars += t.length;
        items.push({ s: seconds(item.s), e: seconds(item.e), t });
    }
    if (chars > TRANSCRIPT_MAX_CHARS) return { error: "La transcripción es demasiado larga" };
    return { value: JSON.stringify(items) };
}

/** The transcript the readers get, and where it comes from. */
export function transcriptOf(block, audio) {
    const edited = parseJson(block?.podcast_transcript);
    if (edited) return { segments: edited, edited: true };
    return { segments: (audio?.transcript_status === "ready" && parseJson(audio.transcript)) || [], edited: false };
}

/**
 * The blocks as they're sent (JSON), each podcast with what its player needs.
 * The transcript itself isn't in: an hour of it is long, and it's only asked
 * for when someone opens it (GET /podcast/transcript/:id_block).
 */
export async function withPodcasts(blocks) {
    const list = blocks.map((b) => (typeof b.toJSON === "function" ? b.toJSON() : { ...b }));
    const podcasts = list.filter((b) => b.block_type === "podcast");
    const audios = await audiosOf(podcasts.map((b) => parsePodcast(b.podcast_data)?.audioId));
    for (const b of podcasts) {
        const p = parsePodcast(b.podcast_data);
        const audio = audios.get(p?.audioId);
        const { segments, edited } = transcriptOf(b, audio);
        const published = isTranscriptPublished(p);
        b.podcast = !audio ? null : {
            audioUrl: audioUrl(p.audioId),
            duration: audio.duration,
            peaks: parseJson(audio.peaks) || [],
            transcript: {
                // Not published: not there, nor «on its way».
                status: !published ? "hidden" : edited ? "ready" : audio.transcript_status,
                lang: audio.transcript_lang,
                edited,
                reviewed: p.reviewed === true,
                available: published && segments.length > 0
            }
        };
    }
    for (const b of list) {
        delete b.podcast_transcript;
        if (b.block_type !== "podcast") delete b.podcast_data;
    }
    return list;
}

const audiosOf = async (ids, attributes) => {
    const wanted = [...new Set(ids.filter(isId))];
    if (!wanted.length) return new Map();
    const rows = await podcast_audio_model.findAll({ where: { audio_id: wanted }, ...(attributes ? { attributes } : {}) });
    return new Map(rows.map((r) => [r.audio_id, r]));
};

/** Of these articles, the ones that are a podcast: id_article →
 *  { episode, duration, audioId, audio } (their cards; the lists of episodes,
 *  where they can be listened to without opening them). */
export async function podcastsOf(articleIds) {
    if (!articleIds.length) return new Map();
    const blocks = await article_block_model.findAll({
        where: { article_id: articleIds, block_type: "podcast" },
        attributes: ["article_id", "podcast_data"]
    });
    const data = new Map(blocks.map((b) => [b.article_id, parsePodcast(b.podcast_data)]));
    const audios = await audiosOf([...data.values()].map((p) => p?.audioId), ["audio_id", "duration"]);
    return new Map([...data].map(([id, p]) => {
        const audio = audios.get(p?.audioId);
        return [id, {
            episode: p?.episode ?? null,
            duration: audio?.duration || 0,
            ...(audio && { audioId: p.audioId, audio: audioUrl(p.audioId) })
        }];
    }));
}

/** After the daily clean-up of audios nobody uses: their rows go too. */
export async function forgetGoneAudios() {
    const rows = await podcast_audio_model.findAll({ attributes: ["audio_id"] });
    const gone = rows.map((r) => r.audio_id).filter((id) => !fs.existsSync(path.join(AUDIO_DIR, `${id}.m4a`)));
    if (gone.length) await podcast_audio_model.destroy({ where: { audio_id: gone } });
    return gone.length;
}
