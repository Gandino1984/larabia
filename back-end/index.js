import { LIMITS } from './middleware/rateLimit.js';
import { hideErrorDetails, errorHandler } from './middleware/safeErrors.js';
import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import { translateResponses } from './i18n/translateResponses.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { DataTypes } from 'sequelize';
import sequelize from './config/sequelize.js';
import config, { logEnvironmentInfo } from './config/environment.js';
import router from './routers/main_router.js';

// Magazine models — imported here so association side-effects register
// before any controller queries via `include`.
import './models/user_model.js';
import './models/magazine_article_model.js';
import './models/magazine_project_model.js';
import './models/article_block_model.js';
import './models/article_author_model.js';
import './models/article_author_invitation_model.js';
import './models/author_profile_model.js';
import './models/project_author_model.js';
import './models/magazine_metadata_model.js';
import './models/magazine_theme_model.js';
import './models/magazine_nav_model.js';
import './models/magazine_workshop_model.js';
import './models/workshop_author_model.js';
import './models/workshop_reservation_model.js';
import articleLikeModel from './models/article_like_model.js';
import articleFavoriteModel from './models/article_favorite_model.js';
import articleCommentModel from './models/article_comment_model.js';
import projectSubscriptionModel from './models/project_subscription_model.js';
import readerSubscriptionModel from './models/reader_subscription_model.js';
import workshopBlockModel from './models/workshop_block_model.js';
import workshopInvitationModel from './models/workshop_invitation_model.js';
import openSpaceProposalModel from './models/open_space_proposal_model.js';
import bugReportModel from './models/bug_report_model.js';
import contestEntryModel from './models/contest_entry_model.js';
import callVoteModel from './models/call_vote_model.js';
import contentApprovalModel from './models/content_approval_model.js';
import userDeletionRequestModel from './models/user_deletion_request_model.js';
import jointEditorialModel from './models/joint_editorial_model.js';
import podcastAudioModel from './models/podcast_audio_model.js';
import { forgetGoneAudios } from './controllers/podcast/podcast_store.js';
import { resumeTranscripts } from './controllers/podcast/podcast_transcriber.js';
import userModelForPhotos from './models/user_model.js';
import { syncUserPhoto } from './utils/userPhoto.js';
import userNotificationModel from './models/user_notification_model.js';
import activityProposalModel from './models/activity_proposal_model.js';
import { forgetOldDismissed } from './controllers/notification/notification_api_controller.js';
import workshopSpotRequestModel from './models/workshop_spot_request_model.js';
import workshopPaymentModel from './models/workshop_payment_model.js';
import { syncGalleryTables } from './models/gallery_models.js';
import { syncChatTables } from './models/chat_models.js';
import subscriptionApiController from './controllers/subscription/subscription_api_controller.js';
import { PAISAJE_DIR, ensureDirs as ensurePaisajeDirs, cleanupOrphans as cleanupPaisajeOrphans } from './controllers/paisaje/paisaje_store.js';
import { isPrivateUploadPath } from './controllers/open_space/proposal_store.js';
import { sessionAuth } from './middleware/sessionAuth.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// Don't announce the framework in every answer.
app.disable('x-powered-by');
// Behind nginx-proxy (a private Docker network): req.ip is the visitor's
// address from X-Forwarded-For, not the proxy's (the rate limits use it).
app.set('trust proxy', 'loopback, uniquelocal');
// Security headers on every answer of the API (security review, 2026-12-19):
// files are taken for what their type says (no sniffing an image into a
// page), not framed by other sites, and no full URLs leak to other sites.
app.use((req, res, next) => {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    next();
});
// 3000 in the container; BACKEND_LISTEN_PORT only for running it locally
// next to other services.
const INTERNAL_PORT = Number(process.env.BACKEND_LISTEN_PORT) || 3000;
const EXTERNAL_PORT = config.app.port;

// Files attached to «Espacio abierto» proposals are private (the team and the
// sender download them through /open-space): never served from here.
app.use('/uploads', (req, res, next) => (isPrivateUploadPath(req.path) ? res.status(404).end() : next()));
// Uploaded files are never pages (security review, 2026-12-20). Pictures,
// sounds, videos and JSON are served as what they are — types a browser never
// runs, and nosniff (above) stops it guessing otherwise. Anything else is
// downloaded, not opened, and can't run scripts on this origin even if it
// were (a sandbox CSP; not on media: Chrome then blocks an audio opened in
// its own tab).
const INLINE_FILE = /\.(webp|jpe?g|jfif|png|gif|avif|m4a|aac|mp3|mp4|ogg|oga|opus|webm|json)$/i;
const uploadedFileHeaders = (res, filePath) => {
    if (INLINE_FILE.test(filePath)) return;
    res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
};
// Serve uploaded magazine assets (article covers, block images, author profile pics, user photos, project covers)
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { setHeaders: uploadedFileHeaders }));
app.use('/assets/images', express.static(path.join(__dirname, 'assets', 'images'), { setHeaders: uploadedFileHeaders }));

// Stripe webhook: needs the raw body (signature check), so it is registered
// before express.json(). Server-to-server — no CORS involved.
app.post('/subscription/webhook', express.raw({ type: 'application/json' }), subscriptionApiController.handleWebhook);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use(cors(config.cors));
app.options('*', cors(config.cors));

// Paisajes sonoros: drawings + normalised audio, WITH CORS (the player
// analyses the audio with Web Audio, which needs CORS across origins —
// /uploads above is served before cors). Range requests work (seek).
// Only the public files: drawings, reference images and audio (not the
// internal .meta/.status bookkeeping nor the multer tmp dir).
const PAISAJE_PUBLIC = /^\/(images\/[A-Za-z0-9_-]+\.(json|webp|jpg|jpeg)|audio\/[A-Za-z0-9_-]+\.m4a)$/;
app.use('/paisaje-files', cors(config.cors), (req, res, next) =>
    PAISAJE_PUBLIC.test(req.path) ? next() : res.status(404).json({ error: 'Not found' }),
    express.static(PAISAJE_DIR, { fallthrough: false, maxAge: '7d', index: false, setHeaders: uploadedFileHeaders }));

// Messages of the JSON answers in the reader's language (i18n/messages.js).
app.use(translateResponses);
// Production: no internal error details in the answers (middleware/safeErrors.js).
app.use(hideErrorDetails);


// Who is calling: x-user-id only counts with a valid signed session of that
// same person (middleware/sessionAuth.js, utils/session.js).
app.use(sessionAuth);
// How often one account / IP can sign in, pay, send forms, comment.
for (const [route, limiter] of LIMITS) app.use(route, limiter);

app.use("/", router);
// An exception nobody caught: a short JSON answer, no stack.
app.use(errorHandler);

// Create the engagement tables (likes/favorites/comments) if they don't exist
// yet. Existing tables are managed by the SQL migrations; sync() here only issues
// CREATE TABLE IF NOT EXISTS for these new tables and never alters others.
Promise.all([
    articleLikeModel.sync(),
    articleFavoriteModel.sync(),
    articleCommentModel.sync(),
    projectSubscriptionModel.sync(),
    readerSubscriptionModel.sync(),
    workshopBlockModel.sync(),
    workshopInvitationModel.sync(),
    openSpaceProposalModel.sync(),
    workshopSpotRequestModel.sync(),
    workshopPaymentModel.sync(),
    bugReportModel.sync(),
    contestEntryModel.sync()
])
    // The Galería's tables reference each other: created one after another.
    .then(() => syncGalleryTables())
    // The chat (after the Galería's tables: its first sync copies their conversations).
    .then(() => syncChatTables())
    .then(() => console.log('>>> Engagement tables ready (likes/favorites/comments/subscriptions/workshop blocks + invitations + spot requests/open space proposals/bug reports/gallery/chat)'))
    .catch((err) => console.error('Error syncing engagement tables:', err.message));

// Columns added to tables that already exist in production (idempotent: each
// is added only if missing). See migrations 012 (audience) and 013 (map location).
(async () => {
    try {
        const qi = sequelize.getQueryInterface();
        const workshops = await qi.describeTable('magazine_workshops');
        if (!workshops.audience_workshop) {
            await qi.addColumn('magazine_workshops', 'audience_workshop', {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: 'general'
            });
            console.log('>>> Added magazine_workshops.audience_workshop');
        }
        for (const col of ['lat_workshop', 'lng_workshop']) {
            if (!workshops[col]) {
                await qi.addColumn('magazine_workshops', col, { type: DataTypes.DECIMAL(9, 6), allowNull: true });
                console.log(`>>> Added magazine_workshops.${col}`);
            }
        }
        // Free workshops: no membership needed to book (migration 022).
        if (!workshops.free_workshop) {
            await qi.addColumn('magazine_workshops', 'free_workshop', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            console.log('>>> Added magazine_workshops.free_workshop');
        }
        // A workshop for socios/as: its price for someone who isn't one, and
        // an extra place held until it's paid (migration 044).
        if (!workshops.price_workshop) {
            await qi.addColumn('magazine_workshops', 'price_workshop', { type: DataTypes.DECIMAL(8, 2), allowNull: true });
            console.log('>>> Added magazine_workshops.price_workshop');
        }
        await workshopSpotRequestModel.sync();
        const spotRequests = await qi.describeTable('workshop_spot_requests');
        if (!spotRequests.awaiting_payment) {
            await qi.addColumn('workshop_spot_requests', 'awaiting_payment', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            console.log('>>> Added workshop_spot_requests.awaiting_payment');
        }
        // Refunds of paid places (migration 047, workshop_refunds.js). The table
        // is created whole by its model when it's missing.
        try {
            const payments = await qi.describeTable('workshop_payments');
            const refundColumns = {
                lang_payment: { type: DataTypes.STRING(2), allowNull: true },
                refund_offer_at: { type: DataTypes.DATE, allowNull: true },
                refunded_at: { type: DataTypes.DATE, allowNull: true },
                released_at: { type: DataTypes.DATE, allowNull: true },
                stripe_refund_id: { type: DataTypes.STRING(255), allowNull: true }
            };
            for (const [col, def] of Object.entries(refundColumns)) {
                if (!payments[col]) {
                    await qi.addColumn('workshop_payments', col, def);
                    console.log(`>>> Added workshop_payments.${col}`);
                }
            }
        } catch {
            // Not there yet: workshopPaymentModel.sync() creates it with them.
        }
        // Contests (migration 034): kind, sign-up and jury days, awards, review.
        const contestColumns = {
            kind_workshop: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'workshop' },
            registration_start_workshop: { type: DataTypes.DATEONLY, allowNull: true },
            registration_end_workshop: { type: DataTypes.DATEONLY, allowNull: true },
            resolution_date_workshop: { type: DataTypes.DATEONLY, allowNull: true },
            awards_workshop: { type: DataTypes.JSON, allowNull: true },
            review_status_workshop: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'approved' },
            rejection_reason_workshop: { type: DataTypes.TEXT, allowNull: true },
            review_seen_workshop: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
        };
        for (const [col, spec] of Object.entries(contestColumns)) {
            if (!workshops[col]) {
                await qi.addColumn('magazine_workshops', col, spec);
                console.log(`>>> Added magazine_workshops.${col}`);
            }
        }
        // Paisajes sonoros (migration 016): block type 'paisaje' + the piece JSON.
        const blocks = await qi.describeTable('article_blocks');
        // Podcasts (migration 055): block type 'podcast', its data and its
        // corrected transcript; what's worked out of each audio, in its table.
        if (!String(blocks.block_type?.type || '').includes("'podcast'")) {
            await qi.changeColumn('article_blocks', 'block_type', {
                type: DataTypes.ENUM('text', 'image', 'iframe', 'comic_panel', 'paisaje', 'podcast'),
                allowNull: false
            });
            console.log(">>> Added 'podcast' to article_blocks.block_type");
        }
        for (const [col, type] of [['podcast_data', DataTypes.TEXT], ['podcast_transcript', DataTypes.TEXT('medium')]]) {
            if (!blocks[col]) {
                await qi.addColumn('article_blocks', col, { type, allowNull: true });
                console.log(`>>> Added article_blocks.${col}`);
            }
        }
        await podcastAudioModel.sync();
        // The transcripts that were on their way when it stopped.
        resumeTranscripts().catch((err) => console.error('[podcast] transcripts:', err.message));
        if (!blocks.soundscape_data) {
            await qi.addColumn('article_blocks', 'soundscape_data', { type: DataTypes.TEXT, allowNull: true });
            console.log('>>> Added article_blocks.soundscape_data');
        }
        // Micro-perfiles (migration 037): web, Instagram, the audio's caption.
        for (const [col, spec] of Object.entries({
            profile_website: { type: DataTypes.STRING(500), allowNull: true },
            profile_instagram: { type: DataTypes.STRING(100), allowNull: true },
            audio_caption: { type: DataTypes.TEXT, allowNull: true }
        })) {
            if (!blocks[col]) {
                await qi.addColumn('article_blocks', col, spec);
                console.log(`>>> Added article_blocks.${col}`);
            }
        }
        // Authors signed up by a super admin, waiting to accept (migration 018).
        const users = await qi.describeTable('user');
        for (const [col, type] of [
            ['author_invite_status', DataTypes.STRING(20)],
            ['author_invited_by', DataTypes.INTEGER.UNSIGNED],
            ['author_invited_at', DataTypes.DATE],
            // When the invitation email last went out (migration 026).
            ['author_invite_email_sent_at', DataTypes.DATE]
        ]) {
            if (!users[col]) {
                await qi.addColumn('user', col, { type, allowNull: true });
                console.log(`>>> Added user.${col}`);
            }
        }
        // The newsletter's one-click unsubscribe token (migration 025).
        if (!users.newsletter_token) {
            await qi.addColumn('user', 'newsletter_token', { type: DataTypes.CHAR(32), allowNull: true });
            await qi.addIndex('user', ['newsletter_token'], { unique: true, name: 'uq_user_newsletter_token' });
            console.log('>>> Added user.newsletter_token');
        }
        // Their interface's language, for e-mails (migration 048, utils/userLang.js).
        if (!users.lang_user) {
            await qi.addColumn('user', 'lang_user', { type: DataTypes.STRING(2), allowNull: true });
            console.log('>>> Added user.lang_user');
        }
        // Ending a person's sessions (migration 046, utils/sessionVersion.js).
        if (!users.session_version_user) {
            await qi.addColumn('user', 'session_version_user', { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 });
            console.log('>>> Added user.session_version_user');
        }
        // The association's presidency (migration 050, utils/review.js).
        if (!users.is_president) {
            await qi.addColumn('user', 'is_president', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            console.log('>>> Added user.is_president');
        }
        // Visual artists for the Galería, and their invitation (migration 027).
        if (!users.is_artist) {
            await qi.addColumn('user', 'is_artist', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            console.log('>>> Added user.is_artist');
        }
        for (const [col, type] of [
            ['artist_invite_status', DataTypes.STRING(20)],
            ['artist_invited_by', DataTypes.INTEGER.UNSIGNED],
            ['artist_invited_at', DataTypes.DATE],
            ['artist_invite_email_sent_at', DataTypes.DATE]
        ]) {
            if (!users[col]) {
                await qi.addColumn('user', col, { type, allowNull: true });
                console.log(`>>> Added user.${col}`);
            }
        }
        // Complimentary subscriptions given by a super admin (migration 021).
        const subs = await qi.describeTable('reader_subscriptions');
        if (!subs.complimentary) {
            await qi.addColumn('reader_subscriptions', 'complimentary', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            console.log('>>> Added reader_subscriptions.complimentary');
        }
        if (!subs.complimentary_at) {
            await qi.addColumn('reader_subscriptions', 'complimentary_at', { type: DataTypes.DATE, allowNull: true });
            console.log('>>> Added reader_subscriptions.complimentary_at');
        }
        // The hero's order of the featured stories (migration 024).
        const articles = await qi.describeTable('magazine_articles');
        if (!articles.featured_order) {
            await qi.addColumn('magazine_articles', 'featured_order', { type: DataTypes.INTEGER, allowNull: true });
            console.log('>>> Added magazine_articles.featured_order');
        }
        // Subtitles of articles and projects (migration 031).
        if (!articles.subtitle_article) {
            await qi.addColumn('magazine_articles', 'subtitle_article', { type: DataTypes.STRING(100), allowNull: true });
            console.log('>>> Added magazine_articles.subtitle_article');
        }
        if (!(await qi.describeTable('magazine_projects')).subtitle_project) {
            await qi.addColumn('magazine_projects', 'subtitle_project', { type: DataTypes.STRING(100), allowNull: true });
            console.log('>>> Added magazine_projects.subtitle_project');
        }
        // Joint editorials (migration 057).
        await jointEditorialModel.sync();
        if (!articles.joint_editorial_id) {
            await qi.addColumn('magazine_articles', 'joint_editorial_id', { type: DataTypes.INTEGER.UNSIGNED, allowNull: true });
            console.log('>>> Added magazine_articles.joint_editorial_id');
        }
        // Magazine sections of articles and projects (migration 017) and
        // content in other languages (migration 019).
        for (const [table, cols] of [
            ['magazine_articles', ['sections_article', 'sections_requested_article', 'translations_article',
                'related_article']], // …and related articles (migration 054)
            ['magazine_projects', ['sections_project', 'sections_requested_project', 'translations_project']],
            ['article_blocks', ['translations_block']],
            // Workshops and calls in other languages (migration 052).
            ['magazine_workshops', ['translations_workshop']]
        ]) {
            const desc = await qi.describeTable(table);
            for (const col of cols) {
                if (!desc[col]) {
                    await qi.addColumn(table, col, { type: DataTypes.JSON, allowNull: true });
                    console.log(`>>> Added ${table}.${col}`);
                }
            }
        }
        // The language of the original of articles and projects (migration 053).
        for (const [table, col] of [['magazine_articles', 'lang_article'], ['magazine_projects', 'lang_project']]) {
            if (!(await qi.describeTable(table))[col]) {
                await qi.addColumn(table, col, { type: DataTypes.STRING(2), allowNull: false, defaultValue: 'es' });
                console.log(`>>> Added ${table}.${col}`);
            }
        }
        // Convocatorias (migration 038): a call's prizes flag and section,
        // the works' review and the call a published work belongs to.
        const calls = await qi.describeTable('magazine_workshops');
        if (!calls.with_prizes_workshop) {
            await qi.addColumn('magazine_workshops', 'with_prizes_workshop', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
            // The contests made so far were contests.
            await sequelize.query("UPDATE magazine_workshops SET with_prizes_workshop = 1 WHERE kind_workshop = 'contest'");
            console.log('>>> Added magazine_workshops.with_prizes_workshop');
        }
        if (!calls.section_workshop) {
            await qi.addColumn('magazine_workshops', 'section_workshop', { type: DataTypes.STRING(100), allowNull: true });
            console.log('>>> Added magazine_workshops.section_workshop');
        }
        if (!(await qi.describeTable('magazine_articles')).call_id_article) {
            await qi.addColumn('magazine_articles', 'call_id_article', { type: DataTypes.INTEGER.UNSIGNED, allowNull: true });
            await qi.addIndex('magazine_articles', ['call_id_article'], { name: 'idx_article_call' });
            console.log('>>> Added magazine_articles.call_id_article');
        }
        // contest_entries may still be being created by its sync (a new
        // database gets the columns from the model).
        const entries = await qi.describeTable('contest_entries').catch(() => null);
        if (entries) {
            for (const [col, spec] of Object.entries({
                status_entry: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'sent' },
                decline_reason_entry: { type: DataTypes.TEXT, allowNull: true },
                article_id_entry: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true }
            })) {
                if (!entries[col]) {
                    await qi.addColumn('contest_entries', col, spec);
                    console.log(`>>> Added contest_entries.${col}`);
                }
            }
        }
        // Their votes: created here, after the columns above — creating its
        // foreign keys while those tables were being altered deadlocked.
        await callVoteModel.sync();
        // One photo per person (migration 039, utils/userPhoto.js): their
        // Google picture kept apart, and their choice.
        const userCols = await qi.describeTable('user');
        if (!userCols.google_picture_user) {
            await qi.addColumn('user', 'google_picture_user', { type: DataTypes.STRING(1000), allowNull: true });
            await sequelize.query("UPDATE user SET google_picture_user = image_user WHERE image_user LIKE 'http%'");
            console.log('>>> Added user.google_picture_user');
        }
        if (!userCols.photo_choice_user) {
            await qi.addColumn('user', 'photo_choice_user', { type: DataTypes.STRING(10), allowNull: true });
            // The first time: everyone's photo lined up with what they have
            // (an author's profile photo first — what readers already saw).
            let changed = 0;
            for (const u of await userModelForPhotos.findAll()) {
                const before = u.image_user;
                await syncUserPhoto(u);
                if ((u.image_user || null) !== (before || null)) changed += 1;
            }
            console.log(`>>> Added user.photo_choice_user (${changed} photos lined up)`);
        }
        // The bell's kept notifications (migration 040): after the user
        // table's changes (its foreign key).
        await userNotificationModel.sync();
        // «Propón una actividad» (migration 041).
        await activityProposalModel.sync();
        // The review: who approved each thing waiting for it (migration 050,
        // utils/review.js). It replaces editorial_approvals (049): its rows
        // move here and the table goes.
        await contentApprovalModel.sync();
        // Paying members' accounts waiting to be deleted (migration 056).
        await userDeletionRequestModel.sync();
        const [oldApprovals] = await sequelize.query("SHOW TABLES LIKE 'editorial_approvals'");
        if (oldApprovals.length) {
            await sequelize.query(`INSERT IGNORE INTO content_approvals (kind, item_id, user_id, created_at)
                SELECT 'article', article_id, user_id, created_at FROM editorial_approvals`);
            await sequelize.query('DROP TABLE editorial_approvals');
            console.log('>>> Moved editorial_approvals into content_approvals');
        }
    } catch (err) {
        console.error('Error ensuring added columns:', err.message);
    }
})();

// Paisajes sonoros: working dirs + daily clean-up of abandoned uploads
// (first run a minute after boot, once the columns above exist).
ensurePaisajeDirs();
const runPaisajeCleanup = () =>
    cleanupPaisajeOrphans().then(forgetGoneAudios).catch((err) => console.error('[paisaje] cleanup failed:', err.message));
setTimeout(runPaisajeCleanup, 60 * 1000).unref();
setInterval(runPaisajeCleanup, 24 * 60 * 60 * 1000).unref();
// Notifications deleted long ago are forgotten (daily).
setInterval(() => forgetOldDismissed().catch((err) => console.error('[notifications] cleanup failed:', err.message)), 24 * 60 * 60 * 1000).unref();

const server = app.listen(INTERNAL_PORT, '0.0.0.0', () => {
    console.log('');
    logEnvironmentInfo();
    console.log('');
    console.log(`>>> Internal Port:  ${INTERNAL_PORT}`);
    console.log(`>>> External Port:  ${EXTERNAL_PORT}`);
    console.log(`>>> Uploads:        ${path.join(__dirname, 'uploads')}`);
    console.log('');
});
// The audio of a paisaje sonoro has no size limit: nginx passes that upload
// straight through as it arrives (proxy_request_buffering off for
// /paisaje/, see README › Upload sizes), so a long one on a slow connection
// takes as long as it takes — Node's default of 5 minutes per request would
// cut it. 4 hours, like the editor's wait (front-end utils/audioUpload.js).
// Every other request comes from nginx already whole, in moments.
server.requestTimeout = 4 * 60 * 60 * 1000;
