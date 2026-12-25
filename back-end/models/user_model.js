import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";

const user_model = sequelize.define("user", {
    id_user: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        primaryKey: true,
        autoIncrement: true
    },
    name_user: {
        type: DataTypes.STRING(100),
        allowNull: false
    },
    email_user: {
        type: DataTypes.STRING(255),
        allowNull: false
    },
    pass_user: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    google_id: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    auth_provider: {
        type: DataTypes.ENUM('local', 'google'),
        allowNull: false,
        defaultValue: 'local'
    },
    image_user: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    // The photo used everywhere is image_user (utils/userPhoto.js): their
    // Google picture, their author profile's photo or one they uploaded —
    // their choice (photo_choice_user: 'google' | 'magazine' | 'own'; null =
    // magazine, own, google, the first there is). Migration 039.
    google_picture_user: {
        type: DataTypes.STRING(1000),
        allowNull: true
    },
    photo_choice_user: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    location_user: {
        type: DataTypes.STRING(100),
        allowNull: false,
        defaultValue: ''
    },
    age_user: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 18
    },
    email_verified: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    verification_token: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    verification_token_expires: {
        type: DataTypes.DATE,
        allowNull: true
    },
    password_reset_token: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    password_reset_token_expires: {
        type: DataTypes.DATE,
        allowNull: true
    },
    is_editor: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Editor: create articles, must submit for approval'
    },
    is_admin: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Admin: create and publish articles directly (no approval needed)'
    },
    is_super_admin: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Magazine super-admin: can edit/delete any article'
    },
    is_premium_reader: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Subscriber-tier reader: can access articles with is_premium=1'
    },
    // The association's presidency (2026-12-25, migration 050): the only one
    // who publishes without the approval of every super admin — their own
    // and other people's (utils/review.js). Counts only with is_super_admin.
    // One person; passed on by whoever holds it (/user/grant-role).
    is_president: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    // The newsletter («Recomendaciones»): everyone who makes an account gets
    // it (opt-out: «Darme de baja» in every e-mail). Accounts a super admin
    // prepares for an invited author or artist start without it and get it
    // on their first sign-in (google_oauth_controller.js).
    receives_newsletter: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    },
    // The newsletter's one-click «Darme de baja» link (no sign-in needed);
    // made when the first newsletter is sent. Never sent to the front-end.
    newsletter_token: {
        type: DataTypes.CHAR(32),
        allowNull: true,
        unique: true
    },
    // Which of the person's sessions are still good (utils/sessionVersion.js):
    // every session token carries the number it was given with; raising it
    // («Cerrar sesión en los demás dispositivos», or a super admin in
    // Admin › Usuarios) ends every session handed out before. Migration 046.
    session_version_user: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0
    },
    // The language of their interface (es | en | eu), remembered at sign-in
    // and at each session refresh (utils/userLang.js): the e-mails that
    // aren't an answer to something they just did go out in it (migration 048).
    lang_user: {
        type: DataTypes.STRING(2),
        allowNull: true
    },
    // Authors a super admin signed up before they had an account
    // (controllers/user/author_invitation_controller.js).
    author_invite_status: {
        type: DataTypes.STRING(20),
        allowNull: true,
        comment: 'pending | accepted | declined — null: never invited'
    },
    author_invited_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true
    },
    author_invited_at: {
        type: DataTypes.DATE,
        allowNull: true
    },
    // When the invitation email was last sent successfully (NULL: not sent,
    // or sent before this was recorded) — author_invitation_controller.
    author_invite_email_sent_at: {
        type: DataTypes.DATE,
        allowNull: true
    },
    // Visual artist (the Galería, migration 027): hangs an exhibition. Granted
    // by a super admin's invitation (gallery_api_controller), like authors.
    is_artist: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    artist_invite_status: {
        type: DataTypes.STRING(20),
        allowNull: true,
        comment: 'pending | accepted | declined — null: never invited'
    },
    artist_invited_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true
    },
    artist_invited_at: {
        type: DataTypes.DATE,
        allowNull: true
    },
    artist_invite_email_sent_at: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    timestamps: false,
    freezeTableName: true,
    indexes: [
        { unique: true, fields: ['email_user'], name: 'unique_email_user' },
        { fields: ['is_editor'], name: 'idx_is_editor' },
        { fields: ['is_admin'], name: 'idx_is_admin' },
        { fields: ['is_super_admin'], name: 'idx_is_super_admin' },
        { fields: ['is_premium_reader'], name: 'idx_is_premium_reader' },
        { fields: ['password_reset_token'], name: 'idx_password_reset_token' }
    ]
});

export default user_model;
