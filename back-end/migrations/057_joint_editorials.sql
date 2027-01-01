-- 057: joint editorials (2027-01-01): one editorial made of several texts, one
-- per super admin, like a series. Each text is an editorial of its own (an
-- article with category 'editorial'); what they share — its title — is here
-- (utils/jointEditorials.js). The back-end also does this at boot (index.js).
CREATE TABLE IF NOT EXISTS joint_editorials (
  id_joint INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title_joint VARCHAR(150) NOT NULL,
  lang_joint VARCHAR(2) NOT NULL DEFAULT 'es',
  translations_joint JSON NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id_joint)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE magazine_articles ADD COLUMN joint_editorial_id INT UNSIGNED NULL;
