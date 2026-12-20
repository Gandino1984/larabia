-- 047_workshop_refunds.sql
-- Conditions of the paid workshop places (2026-12-20, ?legal=talleres): no
-- refund when the person can't come; a refund when La Rabia cancels — the
-- workshop deleted before it starts, the person removed or blocked by its
-- managers, a date change they don't want. The back-end also does this at
-- boot if it's missing (index.js), so running this file is optional.
--
-- workshop_payments.status gains 'refunded' (Stripe gave the money back) and
-- 'released' (they freed their place themselves, no refund).
ALTER TABLE workshop_payments
  ADD COLUMN lang_payment VARCHAR(2) NULL AFTER paid_at,          -- es | en | eu: their e-mails
  ADD COLUMN refund_offer_at DATETIME NULL AFTER lang_payment,    -- the date changed after they paid
  ADD COLUMN refunded_at DATETIME NULL AFTER refund_offer_at,
  ADD COLUMN released_at DATETIME NULL AFTER refunded_at,
  ADD COLUMN stripe_refund_id VARCHAR(255) NULL AFTER released_at;
