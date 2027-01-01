// back-end/routers/magazine_article_api_router.js
import { Router } from "express";
import magazineArticleApiController from "../controllers/magazine_article/magazine_article_api_controller.js";
import { handleMagazineImageUpload } from "../middleware/MagazineUploadMiddleware.js";
import { before } from "../utils/authHelper.js";

const router = Router();

// GET routes
router.get("/", magazineArticleApiController.getAll);
router.get("/featured", magazineArticleApiController.getFeatured);
router.get("/hero", magazineArticleApiController.getHero);                  // super-admin: the hero's stories (Admin › Portada)
router.get("/pending", magazineArticleApiController.getPending);            // super-admin: approval queue
router.get("/by-category/:category", magazineArticleApiController.getByCategory);
router.get("/by-id/:id_article", magazineArticleApiController.getById);
router.get("/related/:id_article", magazineArticleApiController.getRelated);
router.get("/joint/:id_article", magazineArticleApiController.getJointTexts);
router.get("/editors", magazineArticleApiController.getEditors);
router.get("/pending-invitations", magazineArticleApiController.getPendingInvitations);

// POST routes
router.post("/track-view/:id_article", magazineArticleApiController.trackView);
router.post("/create", magazineArticleApiController.create);
router.post("/stop-signing/:id_article", magazineArticleApiController.stopSigning);  // one of several authors: their own name off
router.post("/invite-coauthor", magazineArticleApiController.inviteCoAuthor);
router.post("/cancel-invitation", magazineArticleApiController.cancelCoAuthorInvitation);  // to sign it, before it's answered
router.post("/submit-for-approval/:id_article", magazineArticleApiController.submitForApproval);  // author/editor flow
router.post(
    "/upload-cover-image",
    before(magazineArticleApiController.mayUploadCover), // who, before the file is received
    handleMagazineImageUpload,
    magazineArticleApiController.uploadCoverImage
);

// PATCH routes
router.patch("/hero/order", magazineArticleApiController.setHeroOrder);      // super-admin: order of the featured stories
router.patch("/hero/exhibition/:id", magazineArticleApiController.setHeroExhibition); // super-admin: a Galería exhibition in / out of the hero
router.patch("/hero/:id_article", magazineArticleApiController.setHeroFeatured); // super-admin: in / out of the hero
router.patch("/update/:id_article", magazineArticleApiController.update);
router.patch("/revert-to-draft/:id_article", magazineArticleApiController.revertToDraft);  // author / super-admin
router.patch("/approve/:id_article", magazineArticleApiController.approveArticle);   // super-admin
router.patch("/reject/:id_article", magazineArticleApiController.rejectArticle);     // super-admin
router.patch("/sections/:id_article", magazineArticleApiController.setSections);     // super-admin: approved sections
router.patch("/deactivate/:id_article", magazineArticleApiController.deactivate);
router.patch("/invitation/:id/respond", magazineArticleApiController.respondToInvitation);

// DELETE routes
router.delete("/remove-by-id/:id_article", magazineArticleApiController.removeById);
router.delete("/remove-cover-image/:id_article", magazineArticleApiController.removeCoverImage);

export default router;
