-- 046_session_version.sql
-- Ending a person's sessions (security review, 2026-12-19). Every session
-- token carries the number it was given with; raising it ends every session
-- handed out before, on every device: «Cerrar sesión en los demás
-- dispositivos» in one's profile, or a super admin in Admin › Usuarios
-- (back-end utils/sessionVersion.js). Tokens from before this column count as
-- 0, so nobody is signed out by it. The back-end also adds the column at boot,
-- so running this file is optional.

ALTER TABLE user
  ADD COLUMN session_version_user INT UNSIGNED NOT NULL DEFAULT 0;
