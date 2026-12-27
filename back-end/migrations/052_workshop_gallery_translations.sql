-- 052: texts in other languages for workshops / calls and the Galería
-- (2026-12-28), like articles and projects (019): JSON { en: {…}, eu: {…} }
-- cleaned by back-end utils/translations.js. The editors fill them by hand or
-- with La Rabia's own translator (translator/). NULL = only the original.
-- The back-end also adds these at boot (index.js, models/gallery_models.js).
ALTER TABLE magazine_workshops ADD COLUMN translations_workshop JSON NULL;      -- { title, description }
ALTER TABLE gallery_exhibitions ADD COLUMN translations_exhibition JSON NULL;   -- { title, statement }
ALTER TABLE gallery_pieces ADD COLUMN translations_piece JSON NULL;             -- { title }
ALTER TABLE gallery_works ADD COLUMN translations_work JSON NULL;               -- { title, description }
