-- 055: podcasts (2026-12-29), a type of publication of the creator. The
-- episode is a block ('podcast') with its audio, its number in the series and
-- whether its transcript has been read by someone (podcast_data, JSON), and
-- the transcript as the editor corrected it, if they did (podcast_transcript,
-- JSON: [{ s, e, t }] — seconds and text). A series is a project.
-- podcast_audios: what the server works out of each audio — its length, the
-- shape of its wave and the automatic transcript (transcriber/).
-- The back-end also does all this at boot (index.js).
ALTER TABLE article_blocks MODIFY COLUMN block_type
  ENUM('text', 'image', 'iframe', 'comic_panel', 'paisaje', 'podcast') NOT NULL;
ALTER TABLE article_blocks ADD COLUMN podcast_data TEXT NULL;
ALTER TABLE article_blocks ADD COLUMN podcast_transcript MEDIUMTEXT NULL;

CREATE TABLE IF NOT EXISTS podcast_audios (
  audio_id VARCHAR(32) NOT NULL,
  user_id INT UNSIGNED NULL,
  duration FLOAT NOT NULL DEFAULT 0,
  peaks JSON NULL,
  transcript_status VARCHAR(12) NOT NULL DEFAULT 'queued',
  transcript_lang VARCHAR(2) NOT NULL DEFAULT 'es',
  transcript_progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
  transcript_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  transcript MEDIUMTEXT NULL,
  queued_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (audio_id),
  KEY idx_podcast_audios_queue (transcript_status, queued_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
