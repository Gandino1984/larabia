-- 042: galleries prepared by the magazine. Super admins decide whether an
-- exhibition is visible to everyone (published_exhibition; galleries that
-- existed stay published) — a prepared one starts hidden and can be published
-- before its artist accepts it. offered_at: when a prepared gallery was sent
-- to its artist to accept (NULL: still being prepared, nobody asked yet).
-- The back-end also adds both columns at boot (models/gallery_models.js).

ALTER TABLE gallery_exhibitions
  ADD COLUMN published_exhibition TINYINT(1) NOT NULL DEFAULT 1 AFTER prepared_by,
  ADD COLUMN offered_at DATETIME NULL AFTER published_exhibition;
