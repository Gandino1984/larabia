// back-end/controllers/podcast/podcast_api_controller.js
//
// What the creator and the reader ask about podcasts (podcast_store.js). The
// audio itself is uploaded through /paisaje/audio?for=podcast, the door
// without a size limit.
import { Op } from "sequelize";
import article_block_model from "../../models/article_block_model.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import podcast_audio_model from "../../models/podcast_audio_model.js";
import magazineArticleController from "../magazine_article/magazine_article_controller.js";
import { getRequestUser, positiveId, requireCreator, requireOwnerOrSuperAdmin, roleSnapshot } from "../../utils/authHelper.js";
import { isArticleAuthor } from "../../utils/ownership.js";
import { audioUrl, isId } from "../paisaje/paisaje_store.js";
import { TRANSCRIPT_LANGS, parseJson, podcastsOf } from "./podcast_store.js";
import { wakeTranscriber } from "./podcast_transcriber.js";

/** Where an audio's transcript is: how many go before it, how far it is. */
async function describe(audio, { withText = false } = {}) {
    const waiting = audio.transcript_status === "queued"
        ? await podcast_audio_model.count({
            where: {
                [Op.or]: [
                    { transcript_status: "running" },
                    { transcript_status: "queued", queued_at: { [Op.lt]: audio.queued_at } }
                ]
            }
        }) : 0;
    return {
        audioId: audio.audio_id,
        audioUrl: audioUrl(audio.audio_id),
        duration: audio.duration,
        transcript: {
            status: audio.transcript_status,
            lang: audio.transcript_lang,
            progress: audio.transcript_progress,
            waiting,
            ...(withText && audio.transcript_status === "ready" ? { segments: parseJson(audio.transcript) || [] } : {})
        }
    };
}

// GET /podcast/audio/:id — for the creator: its length, wave and transcript.
// ?brief=1: only how the transcript goes (asked every few seconds).
async function getAudio(req, res) {
    try {
        if (!(await requireCreator(req, res))) return;
        res.set("Cache-Control", "no-store");
        const brief = req.query.brief === "1";
        const audio = isId(req.params.id) && await podcast_audio_model.findByPk(req.params.id,
            brief ? { attributes: { exclude: ["peaks", "transcript"] } } : {});
        if (!audio) return res.status(404).json({ error: "Audio no encontrado" });
        const data = await describe(audio, { withText: !brief });
        if (!brief) data.peaks = parseJson(audio.peaks) || [];
        res.json({ error: null, data });
    } catch (err) {
        console.error("-> podcast getAudio() - Error =", err);
        res.status(500).json({ error: "Error al consultar el audio" });
    }
}

// POST /podcast/audio/:id/transcribe { lang } — again, or in the language
// that is really spoken in it. Whoever uploaded it, or signs its article.
async function transcribeAgain(req, res) {
    try {
        const audio = isId(req.params.id) && await podcast_audio_model.findByPk(req.params.id);
        if (!audio) return res.status(404).json({ error: "Audio no encontrado" });
        const mine = async (user) => {
            if (!roleSnapshot(user).canCreateContent) return false;
            if (audio.user_id === user.id_user) return true;
            const blocks = await article_block_model.findAll({
                where: { block_type: "podcast", podcast_data: { [Op.like]: `%"${audio.audio_id}"%` } },
                attributes: ["article_id"]
            });
            for (const b of blocks) if (await isArticleAuthor(b.article_id, user.id_user)) return true;
            return false;
        };
        if (!(await requireOwnerOrSuperAdmin(req, res, mine))) return;
        const { lang } = req.body || {};
        if (!TRANSCRIPT_LANGS.includes(lang)) return res.status(400).json({ error: "Idiomas no válidos", code: "bad_language" });
        const busy = ["queued", "running"].includes(audio.transcript_status);
        if (!(busy && audio.transcript_lang === lang)) {
            await audio.update({
                transcript_status: "queued", transcript_lang: lang, transcript_progress: 0,
                transcript_attempts: 0, transcript: null, queued_at: new Date()
            });
            wakeTranscriber();
        }
        res.status(202).json({ error: null, data: await describe(audio) });
    } catch (err) {
        console.error("-> podcast transcribeAgain() - Error =", err);
        res.status(500).json({ error: "No se pudo pedir la transcripción" });
    }
}

// GET /podcast/transcript/:id_block — the readers' (whoever may read the article, if it's published).
async function getTranscript(req, res) {
    try {
        const user = await getRequestUser(req);
        const { error, data } = await magazineArticleController.getTranscript(positiveId(req.params.id_block), roleSnapshot(user));
        if (error) return res.status(404).json({ error });
        res.json({ error: null, data });
    } catch (err) {
        console.error("-> podcast getTranscript() - Error =", err);
        res.status(500).json({ error: "Error al obtener la transcripción" });
    }
}

// GET /podcast/next-episode?project=ID — the number the creator suggests for
// a new episode of that series (drafts count too), and the ones it has.
async function nextEpisode(req, res) {
    try {
        if (!(await requireCreator(req, res))) return;
        const project = positiveId(req.query.project);
        if (!project) return res.status(400).json({ error: "Proyecto no encontrado" });
        const articles = await magazine_article_model.findAll({
            where: { project_id: project, active_article: true },
            attributes: ["id_article"]
        });
        const podcasts = await podcastsOf(articles.map((a) => a.id_article));
        const taken = [...podcasts].filter(([, p]) => p.episode !== null).map(([id, p]) => ({ id_article: id, episode: p.episode }));
        const last = Math.max(0, ...taken.map((p) => p.episode), podcasts.size && !taken.length ? podcasts.size : 0);
        res.json({ error: null, data: { next: last + 1, taken } });
    } catch (err) {
        console.error("-> podcast nextEpisode() - Error =", err);
        res.status(500).json({ error: "Error al consultar los episodios" });
    }
}

export default { getAudio, transcribeAgain, getTranscript, nextEpisode };
