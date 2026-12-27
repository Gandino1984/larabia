// back-end/routers/translate_api_router.js — La Rabia's own translator
// (controllers/translate/translate_api_controller.js).
import express from "express";
import translateApiController from "../controllers/translate/translate_api_controller.js";

const router = express.Router();

router.post("/", translateApiController.translate); // the magazine team

export default router;
