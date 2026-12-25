-- 050: the magazine's review (the association's decision, 2026-12-25).
-- EVERYTHING published — articles of every type (editorials included),
-- projects, workshops and open calls, Galería exhibitions — needs the
-- approval of EVERY super admin that exists; only the president skips it
-- (their own and other people's: «Publicar ya») — utils/review.js.
-- The back-end also does all this at boot (index.js).

-- The association's presidency: one person, a super admin, passed on by
-- whoever holds it (/user/grant-role). The first one is set by hand:
--   UPDATE user SET is_president = 1 WHERE id_user = <id>;
ALTER TABLE user ADD COLUMN is_president TINYINT(1) NOT NULL DEFAULT 0;

-- Who has approved each thing waiting for review: one row per super admin.
CREATE TABLE IF NOT EXISTS content_approvals (
  id_approval INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind VARCHAR(20) NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id_approval),
  UNIQUE KEY unique_content_approval (kind, item_id, user_id),
  KEY idx_content_approval_user (user_id),
  CONSTRAINT fk_content_approval_user FOREIGN KEY (user_id) REFERENCES user (id_user) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- editorial_approvals (049) is replaced: its rows move here.
INSERT IGNORE INTO content_approvals (kind, item_id, user_id, created_at)
  SELECT 'article', article_id, user_id, created_at FROM editorial_approvals;
DROP TABLE editorial_approvals;
