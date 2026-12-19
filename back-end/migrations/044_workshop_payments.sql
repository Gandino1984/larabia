-- 044_workshop_payments.sql
-- Workshops for socios/as get a price for people who aren't socios/as, paid
-- online with Stripe (2026-12-19). The back-end also does all of this at
-- boot if it's missing (index.js), so running this file is optional.

-- What someone who isn't a socio/a pays for a place (euros). NULL: only
-- socios/as can book (free workshops never have one).
ALTER TABLE magazine_workshops
  ADD COLUMN price_workshop DECIMAL(8,2) NULL AFTER free_workshop;

-- An extra place opened for someone who has to pay it: held until they do.
-- (Requests withdrawn by their author now stay, status 'withdrawn': one
-- request per person and workshop, ever.)
ALTER TABLE workshop_spot_requests
  ADD COLUMN awaiting_payment TINYINT(1) NOT NULL DEFAULT 0 AFTER status;

-- One row per Stripe Checkout session. pending (the place is held until
-- expires_at) → paid (booked) | expired. No foreign keys: the record of a
-- payment stays even if the workshop or the account is deleted.
CREATE TABLE IF NOT EXISTS workshop_payments (
  id_payment INT UNSIGNED NOT NULL AUTO_INCREMENT,
  workshop_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  workshop_title VARCHAR(255) NULL,
  amount_cents INT UNSIGNED NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'eur',
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  stripe_session_id VARCHAR(255) NOT NULL,
  stripe_payment_intent VARCHAR(255) NULL,
  expires_at DATETIME NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id_payment),
  UNIQUE KEY unique_workshop_payment_session (stripe_session_id),
  KEY idx_workshop_payment_user (workshop_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
