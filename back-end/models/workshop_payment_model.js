// back-end/models/workshop_payment_model.js
//
// A place in a workshop for socios/as paid by someone who isn't one: the
// workshop's price for non-members (`price_workshop`), paid on Stripe's
// Checkout page. One row per Checkout session:
//   pending  — the session is open: the place is held for them until
//              `expires_at` (30 minutes, Stripe's minimum), so it can't be
//              taken while they pay;
//   paid     — Stripe confirmed it: they have their booking;
//   expired  — they didn't pay in time (the place went back);
//   refunded — La Rabia cancelled the place (the workshop deleted before it
//              started, the person removed or blocked by its managers, a
//              date change they didn't want, a payment for a workshop that
//              was gone): Stripe gave the money back (workshop_refunds.js);
//   released — they freed their place themselves: no refund (conditions of
//              the workshops, ?legal=talleres).
// refund_offer_at: the date changed after they paid — until it starts they
// can cancel with a refund. lang_payment: their language, for the e-mails.
// No foreign keys on purpose: the record of a payment stays even if the
// workshop or the account is deleted (`workshop_title` keeps what was paid for).
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";

export const PAYMENT_STATUSES = ['pending', 'paid', 'expired'];

const workshop_payment_model = sequelize.define(
    "workshop_payment",
    {
        id_payment: {
            type: DataTypes.INTEGER.UNSIGNED,
            primaryKey: true,
            autoIncrement: true
        },
        workshop_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        },
        user_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        },
        workshop_title: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        amount_cents: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        },
        currency: {
            type: DataTypes.STRING(3),
            allowNull: false,
            defaultValue: 'eur'
        },
        status: {
            type: DataTypes.STRING(20),
            allowNull: false,
            defaultValue: 'pending'
        },
        stripe_session_id: {
            type: DataTypes.STRING(255),
            allowNull: false,
            unique: 'unique_workshop_payment_session'
        },
        stripe_payment_intent: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        expires_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        paid_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        lang_payment: {
            type: DataTypes.STRING(2),
            allowNull: true
        },
        refund_offer_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        refunded_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        released_at: {
            type: DataTypes.DATE,
            allowNull: true
        },
        stripe_refund_id: {
            type: DataTypes.STRING(255),
            allowNull: true
        }
    },
    {
        tableName: "workshop_payments",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            { fields: ['workshop_id', 'user_id'], name: 'idx_workshop_payment_user' }
        ]
    }
);

export default workshop_payment_model;
