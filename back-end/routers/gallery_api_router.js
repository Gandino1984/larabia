// back-end/routers/gallery_api_router.js — the Galería (gallery_api_controller.js).
import { Router } from "express";
import gallery from "../controllers/gallery/gallery_api_controller.js";
import engagement from "../controllers/gallery/gallery_engagement_controller.js";

const router = Router();

// Anyone: the exhibitions and their approved works.
router.get("/", gallery.list);
router.get("/exhibition/:id", gallery.exhibition);

// Readers: likes on illustrations and obras (with an account); an
// illustration's comments — everyone reads, accounts write, the artist and
// super admins delete (gallery_engagement_controller.js).
router.post("/works/:id/like", engagement.likeWork);
router.post("/pieces/:id/like", engagement.likePiece);
router.get("/works/:id/comments", engagement.listComments);
router.post("/works/:id/comments", engagement.createComment);
router.delete("/comments/:id", engagement.deleteComment);

// Artists: their own exhibition (artistOnly runs before any image is received).
router.get("/mine", gallery.artistOnly, gallery.ownGallery, gallery.mine);
router.patch("/mine", gallery.artistOnly, gallery.ownGallery, gallery.updateMine);
router.post("/mine/submit", gallery.artistOnly, gallery.ownGallery, gallery.submit);   // the whole exhibition to review (utils/review.js)
// Its obras (pieces) — "order" before ":id" — and their illustrations (works).
router.post("/mine/pieces", gallery.artistOnly, gallery.ownGallery, gallery.addPiece);
router.patch("/mine/pieces/order", gallery.artistOnly, gallery.ownGallery, gallery.reorderPieces);
router.patch("/mine/pieces/:id", gallery.artistOnly, gallery.ownGallery, gallery.updatePiece);
router.delete("/mine/pieces/:id", gallery.artistOnly, gallery.ownGallery, gallery.removePiece);
router.patch("/mine/pieces/:id/order", gallery.artistOnly, gallery.ownGallery, gallery.reorderWorks);
router.post("/mine/works", gallery.artistOnly, gallery.ownGallery, gallery.upload, gallery.addWork);
router.patch("/mine/works/:id", gallery.artistOnly, gallery.ownGallery, gallery.upload, gallery.updateWork);
router.delete("/mine/works/:id", gallery.artistOnly, gallery.ownGallery, gallery.removeWork);

// Super admins: someone's gallery — one prepared on an artist's behalf (or
// someone invited), until they accept it, or any artist's (onBehalf, then
// the artist's own handlers for that person). «publish»: visible to everyone
// or not (not approved yet: to the review); «offer»: ready — ask them;
// «submit»: to the review (utils/review.js).
router.post("/for/:userId", gallery.prepareFor);
router.post("/for/:userId/publish", gallery.onBehalf, gallery.publishPrepared);
router.post("/for/:userId/offer", gallery.onBehalf, gallery.offer);
router.post("/for/:userId/submit", gallery.onBehalf, gallery.submit);
// Super admins: show or hide any exhibition.
router.post("/exhibitions/:id/publish", gallery.publish);
router.get("/for/:userId", gallery.onBehalf, gallery.mine);
router.patch("/for/:userId", gallery.onBehalf, gallery.updateMine);
router.post("/for/:userId/pieces", gallery.onBehalf, gallery.addPiece);
router.patch("/for/:userId/pieces/order", gallery.onBehalf, gallery.reorderPieces);
router.patch("/for/:userId/pieces/:id", gallery.onBehalf, gallery.updatePiece);
router.delete("/for/:userId/pieces/:id", gallery.onBehalf, gallery.removePiece);
router.patch("/for/:userId/pieces/:id/order", gallery.onBehalf, gallery.reorderWorks);
router.post("/for/:userId/works", gallery.onBehalf, gallery.upload, gallery.addWork);
router.patch("/for/:userId/works/:id", gallery.onBehalf, gallery.upload, gallery.updateWork);
router.delete("/for/:userId/works/:id", gallery.onBehalf, gallery.removeWork);

// Super admins: review the WHOLE exhibitions (every super admin approves each one).
router.get("/review", gallery.reviewList);
router.get("/review/count", gallery.reviewCount);
router.post("/review/exhibitions/:id", gallery.review);   // super admins: approve (each one) / return the WHOLE exhibition

// (Talking to an artist: the magazine's chat, /chat.)

// The bell.
router.get("/feed", gallery.feed);
router.post("/feed/reviews-seen", gallery.artistOnly, gallery.reviewsSeen);
router.post("/feed/activity-seen", gallery.artistOnly, engagement.activitySeen);

// Invitations: super admins invite; the invited person answers.
router.post("/invite", gallery.invite);
router.get("/invitations", gallery.invitations);
router.post("/invitations/send-unsent", gallery.sendUnsent);
router.post("/invitations/:id/resend", gallery.resend);
router.get("/invitation", gallery.myInvitation);
router.post("/invitation/respond", gallery.respond);

export default router;
