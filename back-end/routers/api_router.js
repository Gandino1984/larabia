import { Router } from "express";

import userApiRouter from "./user_api_router.js";
import contactApiRouter from "./contact_api_router.js";
import magazineArticleApiRouter from "./magazine_article_api_router.js";
import articleBlocksApiRouter from "./article_blocks_api_router.js";
import magazineProjectApiRouter from "./magazine_project_api_router.js";
import authorProfileApiRouter from "./author_profile_api_router.js";
import magazineMetadataApiRouter from "./magazine_metadata_api_router.js";
import magazineThemeApiRouter from "./magazine_theme_api_router.js";
import magazineNavApiRouter from "./magazine_nav_api_router.js";
import magazineWorkshopApiRouter from "./magazine_workshop_api_router.js";
import engagementApiRouter from "./engagement_api_router.js";
import subscriptionApiRouter from "./subscription_api_router.js";
import paisajeApiRouter from "./paisaje_api_router.js";
import openSpaceApiRouter from "./open_space_api_router.js";
import bugReportApiRouter from "./bug_report_api_router.js";
import galleryApiRouter from "./gallery_api_router.js";
import chatApiRouter from "./chat_api_router.js";
import notificationApiRouter from "./notification_api_router.js";
import activityProposalApiRouter from "./activity_proposal_api_router.js";
import translateApiRouter from "./translate_api_router.js";
import podcastApiRouter from "./podcast_api_router.js";

const router = Router();

router.use("/user", userApiRouter);
router.use("/contact", contactApiRouter);
router.use("/magazine-article", magazineArticleApiRouter);
router.use("/article-blocks", articleBlocksApiRouter);
router.use("/magazine-project", magazineProjectApiRouter);
router.use("/magazine-metadata", magazineMetadataApiRouter);
router.use("/magazine-theme", magazineThemeApiRouter);
router.use("/magazine-nav", magazineNavApiRouter);
router.use("/magazine-workshop", magazineWorkshopApiRouter);
router.use("/engagement", engagementApiRouter);
router.use("/subscription", subscriptionApiRouter);
router.use("/paisaje", paisajeApiRouter);
router.use("/open-space", openSpaceApiRouter);
router.use("/bug-reports", bugReportApiRouter);
router.use("/gallery", galleryApiRouter);
router.use("/chat", chatApiRouter);
router.use("/notifications", notificationApiRouter);
router.use("/activity-proposals", activityProposalApiRouter);
router.use("/translate", translateApiRouter);
router.use("/podcast", podcastApiRouter);

// Author profile routes are defined with their full prefix (/author-profile/*) inside the router
router.use("/", authorProfileApiRouter);

export default router;
