-- 054: related articles (2026-12-28): the ones its author chooses on the
-- creator's last step, up to 3 — a JSON array of id_article, in order
-- (utils/relatedArticles.js). It's read both ways: each of them shows this one
-- too. The back-end also adds it at boot (index.js).
ALTER TABLE magazine_articles ADD COLUMN related_article JSON NULL;
