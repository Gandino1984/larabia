-- 051: the review of the Galería (the association's decision, 2026-12-25):
-- the WHOLE exhibition is approved by every super admin — or published by
-- the president — instead of each illustration by one (utils/review.js,
-- content_approvals kind 'exhibition'). Any change to an approved or pending
-- exhibition (an illustration, a title, the order) sends it back to review.
-- Exhibitions from before were all approved; new ones start as 'draft'.
-- The back-end also adds these at boot (models/gallery_models.js).
ALTER TABLE gallery_exhibitions
  ADD COLUMN review_status_exhibition VARCHAR(20) NOT NULL DEFAULT 'approved',
  ADD COLUMN rejection_reason_exhibition TEXT NULL,
  ADD COLUMN review_seen_exhibition TINYINT(1) NOT NULL DEFAULT 1;
