-- 053: the language of the original (2026-12-28): the author chooses it on the
-- creator's first step — 'es' | 'en' | 'eu'. The usual columns hold the text
-- in that language, and translations_* the versions in the others (so 'es' can
-- be one too). Everything from before is Spanish. An article's blocks follow
-- its language. The back-end also adds these at boot (index.js).
ALTER TABLE magazine_articles ADD COLUMN lang_article VARCHAR(2) NOT NULL DEFAULT 'es';
ALTER TABLE magazine_projects ADD COLUMN lang_project VARCHAR(2) NOT NULL DEFAULT 'es';
