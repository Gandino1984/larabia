// back-end/routers/magazine_project_api_router.js
import { Router } from "express";
import magazineProjectApiController from "../controllers/magazine_project/magazine_project_api_controller.js";
import { handleMagazineProjectImageUpload } from "../middleware/MagazineUploadMiddleware.js";
import { before } from "../utils/authHelper.js";

const router = Router();

// GET routes
router.get("/", magazineProjectApiController.getAll);
router.get("/featured", magazineProjectApiController.getFeatured);
router.get("/pending", magazineProjectApiController.getPending);              // super-admin: approval queue
router.get("/download", magazineProjectApiController.downloadFile);           // editors+: stream a file as attachment
router.get("/files/:id_project", magazineProjectApiController.getProjectFiles); // editors+: list downloadable files
router.get("/by-type/:type", magazineProjectApiController.getByType);
router.get("/by-format/:format", magazineProjectApiController.getByFormat);
router.get("/by-id/:id_project", magazineProjectApiController.getById);

// POST routes
router.post("/create", magazineProjectApiController.create);
router.post("/submit-for-approval/:id_project", magazineProjectApiController.submitForApproval);  // author/admin flow
router.post(
    "/upload-cover-image",
    before(magazineProjectApiController.mayUploadCover), // who, before the file is received
    handleMagazineProjectImageUpload,
    magazineProjectApiController.uploadCoverImage
);

// PATCH routes
router.patch("/update/:id_project", magazineProjectApiController.update);
router.patch("/approve/:id_project", magazineProjectApiController.approveProject);   // super-admin
router.patch("/reject/:id_project", magazineProjectApiController.rejectProject);     // super-admin
router.patch("/sections/:id_project", magazineProjectApiController.setSections);     // super-admin: approved sections
router.patch("/deactivate/:id_project", magazineProjectApiController.deactivate);

// DELETE routes
router.delete("/remove-by-id/:id_project", magazineProjectApiController.remove);
router.delete("/remove-cover-image/:id_project", magazineProjectApiController.removeCoverImage);

export default router;
