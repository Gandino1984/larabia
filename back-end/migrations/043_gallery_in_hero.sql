-- 043: Galería exhibitions in the home hero, next to the featured stories.
-- Super admins feature them in Admin › Portada; featured_order shares its
-- numbering with magazine_articles.featured_order, so stories and exhibitions
-- make one ordered list. Only a public exhibition is shown.
-- The back-end also adds both columns at boot (models/gallery_models.js).

ALTER TABLE gallery_exhibitions
  ADD COLUMN featured_exhibition TINYINT(1) NOT NULL DEFAULT 0 AFTER offered_at,
  ADD COLUMN featured_order INT NULL AFTER featured_exhibition;
