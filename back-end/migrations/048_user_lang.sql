-- 048_user_lang.sql
-- The language of a person's interface (es | en | eu), remembered at sign-in
-- and at each session refresh (utils/userLang.js), so e-mails they didn't
-- just ask for — a workshop cancelled, its date changed — go out in it
-- (2026-12-20). The back-end also adds it at boot if it's missing.
ALTER TABLE user ADD COLUMN lang_user VARCHAR(2) NULL;
