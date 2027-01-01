# Migrations

**English** · [Español](README.es.md)

`001_init_schema.sql` creates the entire larabia-magazine schema in a single pass against an empty database. It is the consolidation of uribarri.online's magazine migrations 027–049.

Later numbered files (`002_…`, `003_…`, `004_…`) are **incremental** changes layered on top of `001`.

## Applying

**Docker, fresh database only:** files in `db/scripts/` are run automatically by the MySQL container via `docker-entrypoint-initdb.d` — but **only on first boot, when the data volume is empty**. Once the volume exists, MySQL never re-runs the init scripts, so adding a new `00x_*.sql` file does **not** apply it to a running/existing database. New migrations on an existing DB must be applied by hand (see below).

**Manual / local (fresh DB):**
```bash
mysql -u root -p larabia_db < back-end/migrations/001_init_schema.sql
```

### Applying an incremental migration to an existing database

Run each new migration **exactly once**, in order. They are **not idempotent** — an `ALTER TABLE … ADD COLUMN/INDEX` errors with "Duplicate column/key" if run twice, so check first.

Against a running Docker stack (the `.sql` file may not even be present on the deploy host — you can pipe it in, or paste the statements inline):

```bash
# from a checkout that has the file:
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" larabia_db \
  < back-end/migrations/004_add_is_admin_role.sql

# or inline, if the file isn't on this host:
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" larabia_db <<'SQL'
ALTER TABLE user ADD COLUMN is_admin TINYINT(1) NOT NULL DEFAULT 0 AFTER is_editor;
ALTER TABLE user ADD INDEX idx_is_admin (is_admin);
SQL
```

Check whether a migration is already applied before running it, e.g.:
```bash
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" \
  -e "SHOW COLUMNS FROM user LIKE 'is_admin';" larabia_db
```
A row means it's already applied — do **not** re-run.

## Boot-time columns

Since `012`, the back-end checks at boot (`back-end/index.js`) for the columns its newer migrations add and creates any that are missing, so a deploy no longer depends on applying them by hand:

| Migration | Adds |
|---|---|
| `012` | `magazine_workshops.audience_workshop` |
| `013` | `magazine_workshops.lat_workshop`, `lng_workshop` |
| `016` | `article_blocks.block_type` gains `'paisaje'`; `article_blocks.soundscape_data` |
| `017` | `sections_article` / `sections_requested_article`, `sections_project` / `sections_requested_project` |
| `018` | `user.author_invite_status`, `author_invited_by`, `author_invited_at` |
| `019` | `translations_article`, `translations_block`, `translations_project` |
| `021` | `reader_subscriptions.complimentary`, `complimentary_at` |
| `022` | `magazine_workshops.free_workshop` |
| `024` | `magazine_articles.featured_order` |
| `025` | `user.newsletter_token` (unique) |
| `026` | `user.author_invite_email_sent_at` |
| `027` | `user.is_artist`, `artist_invite_status`, `artist_invited_by`, `artist_invited_at`, `artist_invite_email_sent_at` |
| `028` | `gallery_exhibitions.prepared_by` (added in `syncGalleryTables`, `models/gallery_models.js`, right after that table exists) |
| `029` | The chat's tables, created at boot (`syncChatTables`, `models/chat_models.js`), which copies the Galería's conversations in the first time |
| `030` | `gallery_pieces` (obras) and `gallery_works.piece_id`, `description_work` — in `syncGalleryTables`, which also turns each older illustration into an obra of its own |
| `031` | `magazine_articles.subtitle_article`, `magazine_projects.subtitle_project` (up to 100 characters) |
| `032` | `gallery_work_comments`, `gallery_work_likes`, `gallery_piece_likes` — readers' comments on illustrations and likes on illustrations and obras (in `syncGalleryTables`) |
| `033` | `artist_seen` on `gallery_work_comments`, `gallery_work_likes`, `gallery_piece_likes` — the artist's bell (in `syncGalleryTables`) |
| `034` | Contests on `magazine_workshops`: `kind_workshop`, `registration_start_workshop`, `registration_end_workshop`, `resolution_date_workshop`, `awards_workshop` (JSON), `review_status_workshop`, `rejection_reason_workshop`, `review_seen_workshop` (also added at boot); `user.receives_newsletter` defaults to 1 |
| `035` | `bug_reports` — «Reportar un error»: what happened, where (address, view, what was open), device, status new / seen / fixed (also created at boot) |
| `036` | `contest_entries` — contestants' works (title, note, text, private file in uploads/contest-entries), one per person and contest (also created at boot) |
| `037` | `article_blocks.profile_website`, `profile_instagram`, `audio_caption` — micro-perfiles: the person's web and Instagram, the audio's caption (also added at boot) |
| `038` | Convocatorias (the contests, renamed): `magazine_workshops.with_prizes_workshop` (it's also a contest; the existing ones are) and `section_workshop` (where its works are published); `contest_entries.status_entry`, `decline_reason_entry`, `article_id_entry` (a super admin's review: the draft article made from the work); `magazine_articles.call_id_article`; table `call_votes` (the public vote, one per account and call, and the super admins', three each, apart) — also at boot |
| `039` | `user.google_picture_user` (the Google picture, kept apart and refreshed at each Google sign-in) and `photo_choice_user` ('google' \| 'magazine' \| 'own'): one photo per person, the same everywhere — `image_user` keeps the chosen one (`utils/userPhoto.js`; at boot, everyone's is lined up once) |
| `040` | Table `user_notifications`: the bell's informational notifications kept until their person deletes them (`notif_key`, payload with title / message as translation keys and what it opens, `read_at`, `dismissed_at` — forgotten 120 days after) — also at boot |
| `041` | Table `activity_proposals` («Propón una actividad»): proposals of workshops and open calls — kind, title, description, details, the proposer's language (for the email), `status_proposal` new / considering / declined, who decided and when the email went out — also at boot |
| `042` | `gallery_exhibitions.published_exhibition` (super admins decide whether an exhibition is visible; existing ones stay published, a prepared one starts hidden) and `offered_at` (when a prepared gallery was sent to its artist to accept) — also at boot |
| `043` | `gallery_exhibitions.featured_exhibition` + `featured_order`: exhibitions in the home hero, ordered together with the featured stories (one numbering shared with `magazine_articles.featured_order`; Admin › Portada) — also at boot |
| `044` | Workshops for socios/as: `magazine_workshops.price_workshop` (what a non-member pays, set when the workshop is created), `workshop_spot_requests.awaiting_payment` (an extra place held until it's paid) and the `workshop_payments` table (one row per Stripe Checkout session: pending / paid / expired; no foreign keys, so the record stays) — also at boot |
| `045` | `gallery_exhibitions.published_at_exhibition`: when an exhibition first became public — shown in the home hero like a story's date; set once by the back-end (an illustration approved, the gallery published, its artist accepting it), and filled for the ones already public with their first approval (or creation) day — also at boot |
| `046` | `user.session_version_user`: ending a person's sessions — every session token carries it, and raising it («Sign out on your other devices» in the profile, or a super admin in Admin › Users) ends every session handed out before; older tokens count as 0 — also at boot |
| `047` | `workshop_payments`: refunds of paid workshop places — `lang_payment` (their language, for the e-mails), `refund_offer_at` (the date changed after they paid: until it starts they can cancel with a refund), `refunded_at`, `released_at`, `stripe_refund_id`; status gains `refunded` and `released` — also at boot |
| `048` | `user.lang_user`: the language of their interface (es / en / eu), remembered at sign-in and at each session refresh, for the e-mails they didn't just ask for (a workshop cancelled, its date changed) — also at boot |
| `049` | `editorial_approvals`: who approved each editorial (an article with category `editorial`) while it waits for review — one row per super admin; it's published once every super admin has one (`utils/editorialReview.js`). Cleared when it's sent to review again, edited, returned or taken back to draft. The back-end also creates it at boot. |
| `050` | The magazine's review (2026-12-25): `user.is_president` (the association's presidency — the only one who publishes without every super admin's approval; set the first one by hand) and `content_approvals` (kind, item_id, user_id: who has approved each thing waiting for review — articles, projects, workshops, exhibitions). It replaces `editorial_approvals` (049): its rows move over and the table is dropped. The back-end also does it at boot. |
| `051` | The Galería's review (2026-12-25): `gallery_exhibitions.review_status_exhibition` (draft / pending / approved / rejected — those from before: approved), `rejection_reason_exhibition`, `review_seen_exhibition`: the WHOLE exhibition is approved by every super admin (or the presidency) — `content_approvals` kind `exhibition`; any change to an approved or pending one sends it back to review. The back-end also adds them at boot. |
| `052` | Workshops and the Galería in other languages (2026-12-28): JSON `translations_workshop` (title, description), `translations_exhibition` (title, statement), `translations_piece` (title), `translations_work` (title, description) — like articles (019), cleaned by `utils/translations.js`; filled by hand or with the translator. The back-end also adds them at boot. |
| `053` | The language of the original (2026-12-28): `magazine_articles.lang_article`, `magazine_projects.lang_project` (`es` / `en` / `eu`, Spanish by default), chosen on the creator's first step; `translations_*` hold the versions in the others. The back-end also adds them at boot. |
| `054` | Related articles (2026-12-28): `magazine_articles.related_article`, a JSON array with the ids of up to 3 articles its author relates it to on the creator's last step (`utils/relatedArticles.js`); it's read both ways, each of them shows this one too. The back-end also adds it at boot. |
| `055` | Podcasts (2026-12-29): `article_blocks.block_type` admits `podcast`, with `podcast_data` (which audio, its number in the series, whether the transcript has been reviewed and whether it is published) and `podcast_transcript` (the corrected transcript; empty, the automatic one); and `podcast_audios`, one row per audio: length, wave, and the automatic transcript with its place in the queue. The back-end also adds them at boot. |
| `056` | Deleting users (2026-12-29): `user_deletion_requests`, the requests to delete a paying member's account, waiting for every super admin's approval (who has given it, in `content_approvals`, `kind = 'user'`); they go with the account. The back-end also creates it at boot. |
| `057` | Joint editorials (2027-01-01): `joint_editorials`, one row per editorial made of several texts (its title, in the language it was written in and its translations, and who started it), and `magazine_articles.joint_editorial_id`, the one a text belongs to — one text per super admin (`utils/jointEditorials.js`). It's deleted with its last text. The back-end also adds them at boot. |

The tables of `009`, `010`, `011`, `014`, `015`, `020`, `023` and `027` are created at boot with Sequelize `sync()` when missing (the gallery's in order, as they reference each other). The SQL files stay the reference for a fresh database.

## Tables

| Table | Purpose |
|---|---|
| `user` | Accounts: roles (`is_editor`, `is_admin`, `is_super_admin`, `is_premium_reader`), Google link, author invitation status, newsletter (`receives_newsletter`, `newsletter_token`) |
| `magazine_projects` | Projects that group publications (type, format, sections, translations) |
| `magazine_articles` | Publications: cover and metadata; the content lives in `article_blocks` |
| `article_blocks` | Ordered content blocks: `text` / `image` / `iframe` / `comic_panel` / `paisaje` (+ translations) |
| `article_authors` | M:N — the authors of an article |
| `article_author_invitations` | Co-author invitations (pending / accepted / rejected) |
| `joint_editorials` | Joint editorials: the title their texts share (one text per super admin, `magazine_articles.joint_editorial_id`) |
| `project_authors` | M:N — the authors of a project |
| `author_profiles` | The public author profile of a user (bio, links, draft / published) |
| `magazine_metadata` | Singleton: name, slogan, description, logos |
| `magazine_theme` | Singleton: theme preset, colours, front page background, animations |
| `magazine_nav` | Singleton: the top-bar menu (`nav_config` JSON; NULL = default) |
| `magazine_workshops` | Workshops (date, place, map location, capacity, audience) and contests (`kind_workshop = 'contest'`: sign-up and jury days, awards, super-admin review) |
| `workshop_authors` | M:N — who leads a workshop |
| `workshop_reservations` | Bookings |
| `workshop_blocks` | People blocked from a workshop |
| `workshop_invitations` | Workshop invitations (they hold a place while pending) |
| `workshop_spot_requests` | Requests for an extra place in a full workshop (socios/as; accepting opens one more) |
| `article_likes`, `article_favorites`, `article_comments` | Readers' engagement |
| `project_subscriptions` | Readers following a project |
| `reader_subscriptions` | Paid subscriptions (Stripe customer and subscription) |
| `open_space_proposals` | Literary proposals sent from Espacio abierto (text or a private file in `uploads/proposals/`, status) |
| `gallery_exhibitions` | The Galería: one exhibition per visual artist (title, short text; `prepared_by`: the super admin preparing it on their behalf, until they accept — `028`) |
| `gallery_pieces` | Its obras (≤ 5, `PIECES_MAX`; super admins: no limit): title, order |
| `gallery_works` | The illustrations of each obra (≤ 10, `PIECE_WORKS_MAX`): WebP image in `uploads/gallery/`, title, description (≤ 300), size in pixels, order, review status |
| `gallery_conversations` | (No longer used: copied into `chat_conversations`, `029`) |
| `gallery_messages` | (No longer used: copied into `chat_messages`, `029`) |
| `chat_conversations` | The chat: one per member ↔ author / artist pair, its status (requested, active, declined, ended), origin, what each side has read and seen |
| `chat_messages` | Its messages |
| `contest_entries` | A contest's works: one per contestant, with their title, note, text and private file |
| `bug_reports` | «Reportar un error»: what someone reported, where they were and their device; new / seen / fixed |

## Differences from uribarri.online

- `user` table drops: `type_user`, `phone_user`, `contributor_user`, `calification_user`, `is_manager`, all `telegram_*` columns.
- The unique key on `(email_user, type_user)` is replaced with a unique key on `email_user` alone (one account per email — magazine doesn't have user types).
- No seed data — the magazine starts empty per the split-out plan.
