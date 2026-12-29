// back-end/routers/podcast_api_router.js — podcasts
// (controllers/podcast/; the audio is uploaded through /paisaje/audio?for=podcast).
import { Router } from "express";
import podcastApiController from "../controllers/podcast/podcast_api_controller.js";

const router = Router();

router.get("/next-episode", podcastApiController.nextEpisode);              // the magazine team
router.get("/audio/:id", podcastApiController.getAudio);                    // the magazine team
router.post("/audio/:id/transcribe", podcastApiController.transcribeAgain); // its uploader / authors, super admins
router.get("/transcript/:id_block", podcastApiController.getTranscript);    // whoever may read the article

export default router;
