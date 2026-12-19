-- 045_gallery_published_at.sql
-- An exhibition's publication date: when it first became public (published,
-- its artist's or prepared by the magazine, and at least one illustration
-- approved). The home hero shows it like a story's date (2026-12-19). The
-- back-end also adds the column at boot and fills it (models/gallery_models.js),
-- so running this file is optional.

ALTER TABLE gallery_exhibitions
  ADD COLUMN published_at_exhibition DATETIME NULL AFTER featured_order;

-- The ones already public: no day was saved, so the day their first
-- illustration was approved — or, without it, the day they were created.
UPDATE gallery_exhibitions e
JOIN user u ON u.id_user = e.user_id
SET e.published_at_exhibition = COALESCE(
    (SELECT MIN(w.reviewed_at) FROM gallery_works w WHERE w.exhibition_id = e.id_exhibition AND w.status_work = 'approved'),
    e.created_at)
WHERE e.published_at_exhibition IS NULL
  AND e.published_exhibition = 1
  AND (u.is_artist = 1 OR e.prepared_by IS NOT NULL)
  AND EXISTS (SELECT 1 FROM gallery_works w2 WHERE w2.exhibition_id = e.id_exhibition AND w2.status_work = 'approved');
