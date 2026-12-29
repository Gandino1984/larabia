-- 056: deleting accounts from Admin › Usuarios (2026-12-29). An account that
-- pays no fee is deleted at once; a paying member's needs every super admin's
-- approval, because it ends their fee in Stripe: the request waits here.
-- Who has approved it: content_approvals, kind 'user', item_id = user_id.
-- The back-end also creates it at boot (index.js).
CREATE TABLE IF NOT EXISTS user_deletion_requests (
  id_request INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  requested_by INT UNSIGNED NOT NULL,
  reason_request VARCHAR(500) NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id_request),
  UNIQUE KEY uq_user_deletion_request (user_id),
  CONSTRAINT fk_user_deletion_user FOREIGN KEY (user_id) REFERENCES user (id_user) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
