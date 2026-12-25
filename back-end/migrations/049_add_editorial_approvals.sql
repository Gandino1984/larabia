-- 049: «Editorial» (2026-12-25). An editorial is an article with category
-- 'editorial', written in the publication creator (text, image and multimedia
-- blocks only). It's published only when EVERY super admin approves it: one
-- row here per super admin who has (utils/editorialReview.js). A super admin
-- who sends it to review approves it by doing so. The rows are cleared when
-- it's sent to review again, edited (a published one goes back to review),
-- returned to its authors or taken back to draft.
-- The back-end also creates the table at boot (index.js).

CREATE TABLE IF NOT EXISTS editorial_approvals (
  id_approval INT UNSIGNED NOT NULL AUTO_INCREMENT,
  article_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id_approval),
  UNIQUE KEY unique_editorial_approval (article_id, user_id),
  KEY idx_editorial_approval_user (user_id),
  CONSTRAINT fk_editorial_approval_article FOREIGN KEY (article_id) REFERENCES magazine_articles (id_article) ON DELETE CASCADE,
  CONSTRAINT fk_editorial_approval_user FOREIGN KEY (user_id) REFERENCES user (id_user) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
