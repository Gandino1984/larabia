// back-end/controllers/magazine_article/magazine_article_controller.js
import magazine_article_model from "../../models/magazine_article_model.js";
import article_block_model from "../../models/article_block_model.js";
import article_author_model from "../../models/article_author_model.js";
import user_model from "../../models/user_model.js";
import magazine_project_model from "../../models/magazine_project_model.js";
import sequelize from "../../config/sequelize.js";
import { Op } from "sequelize";
import engagementController from "../engagement/engagement_controller.js";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { deleteFile, cleanupArticleImages, cleanupBlockImages } from '../../utils/file_cleanup.js';
import { normalizeSections, sectionsUpdate, sectionsOnApproval } from '../../utils/sections.js';
import { gallery_exhibition_model } from '../../models/gallery_models.js';
import { exhibitionCards } from '../gallery/gallery_api_controller.js';
import { isEditorial, isAnyEditorial, EDITORIAL, OPEN_EDITORIAL, notEditorial } from '../../utils/editorialReview.js';
import { setJoint, jointsOf, forgetEmptyJoint } from '../../utils/jointEditorials.js';
import { roleSnapshot } from '../../utils/authHelper.js';
import * as review from '../../utils/review.js';
import { findRelated } from '../../utils/relatedArticles.js';
import { isArticleAuthor, articleAuthorIds } from '../../utils/ownership.js';
import { setArticleAuthors, tellNewAuthors, forgetAuthorNotices, inviteToSign, invitedSigners, isInvitedToSign } from '../../utils/articleAuthors.js';
import { withPanelSizes } from '../../utils/imageSize.js';
import { podcastsOf, transcriptOf, parsePodcast, isTranscriptPublished, withPodcasts } from '../podcast/podcast_store.js';
import podcast_audio_model from '../../models/podcast_audio_model.js';

const EMPTY_ROLE_CTX = Object.freeze({
    userId: null,
    isEditor: false,
    isAdmin: false,
    isSuperAdmin: false,
    isPremiumReader: false,
    canPublishDirectly: false
});

/**
 * Build the WHERE clause for article-list queries based on the caller's role.
 *
 * Rules (per design — see Permissions C):
 *   - super_admin: sees every active article regardless of status / premium.
 *   - editor: sees all published articles + their own drafts/pending.
 *   - premium_reader: sees only published articles, including premium ones.
 *   - visitor / authenticated regular user: sees only published, non-premium.
 *
 * `requestedStatus` corresponds to the optional ?status= query string. Only
 * super admins can use it to surface non-published articles.
 */
async function buildVisibilityWhere(roleCtx, requestedStatus) {
    const ctx = roleCtx || EMPTY_ROLE_CTX;
    const where = { active_article: true };

    if (ctx.isSuperAdmin) {
        // Super admin sees everything; if they asked for a specific status filter, honor it.
        if (requestedStatus && requestedStatus !== 'all') {
            where.status_article = requestedStatus;
        }
        return where;
    }

    if ((ctx.isAdmin || ctx.isEditor) && ctx.userId) {
        // Admin / editor: published articles + their own drafts/pending.
        const myArticles = await article_author_model.findAll({
            where: { user_id: ctx.userId },
            attributes: ['article_id']
        });
        const myArticleIds = myArticles.map((r) => r.article_id);
        where[Op.or] = [
            { status_article: 'published' },
            ...(myArticleIds.length > 0
                ? [{ id_article: myArticleIds, status_article: ['draft', 'pending_approval'] }]
                : [])
        ];
        return where;
    }

    // Premium reader and visitor: only published. Premium readers see premium.
    where.status_article = 'published';
    if (!ctx.isPremiumReader) {
        where.is_premium = false;
    }
    return where;
}

/**
 * Whether `roleCtx` can see this specific article. Used by getById / single-record
 * endpoints where we fetch first and gate after (the blocks' too:
 * article_blocks_api_controller.js). Mirrors buildVisibilityWhere's rules.
 */
export async function canReadArticle(article, roleCtx) {
    const ctx = roleCtx || EMPTY_ROLE_CTX;
    if (!article || !article.active_article) return false;
    if (ctx.isSuperAdmin) return true;

    // One of its authors: the same rule as for changing it.
    if (await isArticleAuthor(article.id_article, ctx.userId)) return true;

    // Published: a free article, anyone; a premium one, premium_reader /
    // editor / admin.
    if (article.status_article === 'published'
        && (!article.is_premium || ctx.isPremiumReader || ctx.isEditor || ctx.isAdmin)) return true;

    // Asked to sign it: they read it first (utils/articleAuthors.js).
    return isInvitedToSign(article.id_article, ctx.userId);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function validateArticleData(articleData) {
    const errors = [];

    if (!articleData.title_article) {
        errors.push("El título es obligatorio");
    } else if (articleData.title_article.length > 255) {
        errors.push("El título no puede exceder 255 caracteres");
    }

    if (!articleData.content_article) {
        errors.push("El contenido es obligatorio");
    }

    return {
        isValid: errors.length === 0,
        errors
    };
}

async function loadArticleAuthors(article) {
    try {
        const articleAuthors = await article_author_model.findAll({
            where: { article_id: article.id_article },
            include: [{
                model: user_model,
                as: 'user',
                attributes: ['id_user', 'name_user', 'image_user']
            }],
            order: [['author_order', 'ASC']]
        });

        return articleAuthors.map(aa => ({
            id_user: aa.user.id_user,
            name_user: aa.user.name_user,
            image_user: aa.user.image_user,
            author_order: aa.author_order
        }));
    } catch (err) {
        console.error("-> loadArticleAuthors() - Error =", err);
        return [];
    }
}

// Batch load authors for multiple articles in a single query (avoids N+1 pattern)
async function loadBatchArticleAuthors(articleIds) {
    if (!articleIds || articleIds.length === 0) return new Map();
    try {
        const articleAuthors = await article_author_model.findAll({
            where: { article_id: articleIds },
            include: [{
                model: user_model,
                as: 'user',
                attributes: ['id_user', 'name_user', 'image_user']
            }],
            order: [['article_id', 'ASC'], ['author_order', 'ASC']]
        });

        const authorsMap = new Map();
        for (const aa of articleAuthors) {
            if (!aa.user) continue;
            const list = authorsMap.get(aa.article_id) || [];
            list.push({
                id_user: aa.user.id_user,
                name_user: aa.user.name_user,
                image_user: aa.user.image_user,
                author_order: aa.author_order
            });
            authorsMap.set(aa.article_id, list);
        }
        return authorsMap;
    } catch (err) {
        console.error("-> loadBatchArticleAuthors() - Error =", err);
        return new Map();
    }
}

// Batch fetch legacy author users (single query instead of per-article fallback)
async function loadBatchLegacyAuthors(articles, authorsMap) {
    const legacyUserIds = [...new Set(
        articles
            .filter(a => !authorsMap.has(a.id_article) && a.author_id)
            .map(a => a.author_id)
    )];
    if (legacyUserIds.length === 0) return {};
    try {
        const users = await user_model.findAll({
            where: { id_user: legacyUserIds },
            attributes: ['id_user', 'name_user', 'image_user']
        });
        const map = {};
        for (const u of users) map[u.id_user] = u;
        return map;
    } catch (err) {
        console.error("-> loadBatchLegacyAuthors() - Error =", err);
        return {};
    }
}

// What the lists' articles carry besides their own fields: project and authors.
async function withDetails(articles) {
    const articleIds = articles.map(a => a.id_article);

    // Batch fetch: projects, authors, and legacy authors — 3 queries total regardless of article count
    const projectIds = [...new Set(articles.map(a => a.project_id).filter(Boolean))];
    const projectMap = {};
    if (projectIds.length > 0) {
        const projects = await magazine_project_model.findAll({
            where: { id_project: projectIds },
            attributes: ['id_project', 'title_project', 'translations_project']
        });
        for (const p of projects) {
            projectMap[p.id_project] = p;
        }
    }

    const authorsMap = await loadBatchArticleAuthors(articleIds);
    const legacyUsersMap = await loadBatchLegacyAuthors(articles, authorsMap);
    // The ones that are a podcast: their number in the series and length.
    const podcasts = await podcastsOf(articleIds);
    // The ones that are a text of a joint editorial: its title.
    const joints = await jointsOf(articles);

    return articles.map(article => {
        const authors = authorsMap.get(article.id_article) || [];
        const legacyUser = authors.length === 0 && article.author_id
            ? (legacyUsersMap[article.author_id] || null)
            : null;
        return {
            ...article.toJSON(),
            project_title: projectMap[article.project_id]?.title_project || null,
            project_translations: projectMap[article.project_id]?.translations_project || null,
            podcast: podcasts.get(article.id_article) || null,
            joint_editorial: joints.get(article.joint_editorial_id) || null,
            authors,
            author: authors.length > 0 ? authors[0] : (legacyUser ? {
                id_user: legacyUser.id_user,
                name_user: legacyUser.name_user,
                image_user: legacyUser.image_user
            } : null),
            author_name: authors.length > 0 ? authors[0].name_user : article.author_name
        };
    });
}

const jointOf = async (article) => (await jointsOf([article])).get(article.joint_editorial_id) || null;

/**
 * Where an editorial goes, decided while it's a draft (utils/editorialReview.js):
 * the Editorial section if a super admin signs it first, Espacio abierto if not.
 */
async function placeEditorial(article) {
    if (!isAnyEditorial(article)) return;
    const [first] = await articleAuthorIds(article.id_article);
    const { isSuperAdmin } = roleSnapshot(first ? await user_model.findByPk(first) : null);
    const category_article = isSuperAdmin ? EDITORIAL : OPEN_EDITORIAL;
    if (article.category_article !== category_article) await article.update({ category_article });
}

// A super admin who isn't the president asks to publish an editorial: written
// as it was, and published at the end, once it's known whether it's theirs
// (utils/review.js).
const asksToPublishEditorial = (articleData, category, roleCtx) =>
    articleData.status_article === 'published' && !roleCtx.canPublishDirectly && roleCtx.isSuperAdmin && isAnyEditorial(category);
async function publishOwnEditorial(article, roleCtx) {
    if (article.status_article !== 'published' && await review.publishesAlone('article', article, roleCtx)) {
        await review.publish('article', article);
    }
}

async function getAll(filters = {}, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const whereClause = await buildVisibilityWhere(roleCtx, filters.status);

        // Apply category filter. Editorials (utils/editorialReview.js) aren't
        // articles of the lists: only asked by their category (the Editorial
        // section) or by the creator's «Mis publicaciones» (includeEditorials).
        if (filters.category) {
            whereClause.category_article = filters.category;
        } else if (!filters.includeEditorials) {
            whereClause[Op.and] = [...(whereClause[Op.and] || []), notEditorial];
        }

        // Apply project filter
        if (filters.project_id) {
            whereClause.project_id = filters.project_id;
        }

        // Apply featured filter
        if (filters.featured !== undefined) {
            whereClause.featured_article = filters.featured;
        }

        // Fetch articles without blocks — blocks are large and only needed in detail view (getById)
        const articles = await magazine_article_model.findAll({
            where: whereClause,
            order: [['date_published', 'DESC']]
        });

        // None is an empty list, not an error (the reader would get an error
        // toast — in its own language, so the front can't tell it apart).
        if (!articles || articles.length === 0) {
            return { error: null, data: [] };
        }

        const articlesWithDetails = await withDetails(articles);

        console.log("-> magazine_article_controller.js - getAll() - Artículos encontrados =", articlesWithDetails.length);

        // In review: which super admins have approved them (utils/review.js).
        return { data: await review.withReviewStates('article', articlesWithDetails, roleCtx.userId) };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getAll() - Error =", err);
        return { error: "Error al obtener artículos" };
    }
}

async function getById(id_article, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const article = await magazine_article_model.findByPk(id_article, {
            include: [{
                model: article_block_model,
                as: 'blocks',
                required: false
            }],
            order: [
                [{ model: article_block_model, as: 'blocks' }, 'block_order', 'ASC']
            ]
        });

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        if (!(await canReadArticle(article, roleCtx))) {
            // Return same opaque message whether the article is unpublished, premium-gated,
            // or genuinely doesn't exist — don't leak metadata about its existence.
            return { error: "Artículo no disponible" };
        }

        // Get author details using multi-author system
        const authors = await loadArticleAuthors(article);

        // Legacy fallback: if no authors in junction table, use author_id
        let author = null;
        if (authors.length === 0 && article.author_id) {
            author = await user_model.findByPk(article.author_id);
        }

        let projectTitle = null;
        let projectTranslations = null;
        if (article.project_id) {
            const project = await magazine_project_model.findByPk(article.project_id, {
                attributes: ['id_project', 'title_project', 'translations_project']
            });
            projectTitle = project ? project.title_project : null;
            projectTranslations = project ? project.translations_project : null;
        }

        const articleWithDetails = {
            ...article.toJSON(),
            blocks: await withPanelSizes(await withPodcasts(article.blocks || [])),
            podcast: (await podcastsOf([article.id_article])).get(article.id_article) || null,
            joint_editorial: await jointOf(article),
            project_title: projectTitle,
            project_translations: projectTranslations,
            authors: authors.length > 0 ? authors : [],
            // Asked to sign it, no answer yet: for whoever can change it.
            ...((roleCtx?.isSuperAdmin || await isArticleAuthor(article.id_article, roleCtx?.userId)) && {
                invited_authors: (await invitedSigners([article.id_article])).get(article.id_article) || []
            }),
            author: authors.length > 0 ? authors[0] : (author ? {
                id_user: author.id_user,
                name_user: author.name_user,
                image_user: author.image_user
            } : null),
            author_name: authors.length > 0 ? authors[0].name_user : article.author_name
        };

        return { data: articleWithDetails };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getById() - Error =", err);
        return { error: "Error al obtener el artículo" };
    }
}

/** A podcast's transcript, for whoever may read its article; one that isn't
 *  published, only for its authors and super admins (the creator). */
async function getTranscript(id_block, roleCtx = EMPTY_ROLE_CTX) {
    const block = id_block && await article_block_model.findOne({ where: { id_block, block_type: 'podcast' } });
    const article = block && await magazine_article_model.findByPk(block.article_id);
    if (!article || !(await canReadArticle(article, roleCtx))) return { error: "Artículo no disponible" };
    const podcast = parsePodcast(block.podcast_data);
    if (!isTranscriptPublished(podcast) && !roleCtx.isSuperAdmin && !(await isArticleAuthor(article.id_article, roleCtx.userId))) {
        return { error: "Artículo no disponible" };
    }
    const audio = podcast?.audioId && await podcast_audio_model.findByPk(podcast.audioId, { attributes: { exclude: ['peaks'] } });
    const { segments, edited } = transcriptOf(block, audio);
    return {
        data: {
            status: edited ? 'ready' : audio?.transcript_status || 'error',
            lang: audio?.transcript_lang || 'es',
            edited,
            reviewed: podcast?.reviewed === true,
            segments
        }
    };
}

// The published articles related to one, both ways (utils/relatedArticles.js),
// for whoever may read it: at its foot.
async function getRelated(id_article, roleCtx = EMPTY_ROLE_CTX) {
    const article = id_article && await magazine_article_model.findByPk(id_article);
    if (!article || !(await canReadArticle(article, roleCtx))) return { error: "Artículo no disponible" };
    const where = { [Op.and]: [await buildVisibilityWhere(roleCtx), { status_article: 'published' }] };
    return { data: await withDetails(await findRelated(article, where)) };
}

// The published texts of the joint editorial an article belongs to, itself
// included, in the order they came out — for whoever may read it: at its foot.
async function getJointTexts(id_article, roleCtx = EMPTY_ROLE_CTX) {
    const article = id_article && await magazine_article_model.findByPk(id_article);
    if (!article || !(await canReadArticle(article, roleCtx))) return { error: "Artículo no disponible" };
    if (!article.joint_editorial_id) return { data: [] };
    const where = { [Op.and]: [await buildVisibilityWhere(roleCtx), { status_article: 'published', joint_editorial_id: article.joint_editorial_id }] };
    return { data: await withDetails(await magazine_article_model.findAll({ where, order: [['date_published', 'ASC'], ['id_article', 'ASC']] })) };
}

async function getByCategory(category, roleCtx = EMPTY_ROLE_CTX) {
    try {
        if (!category) {
            return { error: "La categoría es obligatoria" };
        }

        const whereClause = await buildVisibilityWhere(roleCtx);
        whereClause.category_article = category;
        // Editorials: their own section (getAll with category 'editorial').
        if (isEditorial(category)) return { data: [] };

        const articles = await magazine_article_model.findAll({
            where: whereClause,
            order: [['date_published', 'DESC']]
        });

        if (!articles || articles.length === 0) {
            return { data: [], message: "No hay artículos en esta categoría" };
        }

        return { data: await withDetails(articles) };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getByCategory() - Error =", err);
        return { error: "Error al obtener artículos por categoría" };
    }
}

// The hero's featured stories: by position (NULL last), then newest first.
const HERO_ORDER = [
    [sequelize.literal('featured_order IS NULL'), 'ASC'],
    ['featured_order', 'ASC'],
    ['date_published', 'DESC']
];
const HERO_FEATURED_MAX = 10;

// The hero mixes stories and Galería exhibitions (kind 'exhibition'), in one
// order: featured_order (shared numbering), NULL last, then newest first.
const heroRank = (item) => [
    item.featured_order == null ? 1 : 0,
    item.featured_order ?? 0,
    -new Date(item.kind === 'exhibition' ? item.updated_at : item.date_published || 0).getTime()
];
const byHeroOrder = (a, b) => {
    const ra = heroRank(a);
    const rb = heroRank(b);
    for (let i = 0; i < ra.length; i += 1) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
};
const exhibitionSlide = (card) => ({ kind: 'exhibition', ...card });

// The next position at the end of the hero (stories and exhibitions).
async function nextHeroOrder() {
    const [lastArticle, lastExhibition] = await Promise.all([
        magazine_article_model.max('featured_order', { where: { featured_article: true } }),
        gallery_exhibition_model.max('featured_order', { where: { featured_exhibition: true } })
    ]);
    return Math.max(Number(lastArticle) || 0, Number(lastExhibition) || 0) + 1;
}

// `withGallery`: the featured Galería exhibitions too, mixed in (the web asks
// for them with ?gallery=1; older open tabs get only stories).
async function getFeatured(roleCtx = EMPTY_ROLE_CTX, { withGallery = false } = {}) {
    try {
        const exhibitions = withGallery
            ? (await exhibitionCards({ where: { featured_exhibition: true } })).map(exhibitionSlide)
            : [];

        // 1) Featured articles, in the order a super admin set (Admin ›
        //    Portada); those without a position after them, newest first.
        const featuredWhere = await buildVisibilityWhere(roleCtx);
        featuredWhere.featured_article = true;
        const featuredArticles = await magazine_article_model.findAll({
            where: featuredWhere,
            order: HERO_ORDER,
            limit: HERO_FEATURED_MAX
        });

        // Only those: the hero used to add the 10 most-liked articles after
        // them, so any story with a single like showed up there without being
        // featured. The most liked are now only suggestions in Admin ›
        // Portada (getHeroManage), to feature with one click.
        const articles = featuredArticles;

        if ((!articles || articles.length === 0) && exhibitions.length === 0) {
            return { data: [], message: "No hay artículos destacados" };
        }

        const featuredArticleIds = articles.map(a => a.id_article);

        const featuredProjectIds = [...new Set(articles.map(a => a.project_id).filter(Boolean))];
        const featuredProjectMap = {};
        const featuredProjectFormatMap = {};
        if (featuredProjectIds.length > 0) {
            const projects = await magazine_project_model.findAll({
                where: { id_project: featuredProjectIds },
                attributes: ['id_project', 'title_project', 'format_project', 'translations_project']
            });
            for (const p of projects) {
                featuredProjectMap[p.id_project] = p;
                featuredProjectFormatMap[p.id_project] = p.format_project || null;
            }
        }

        // Media present in each article's blocks — drives the hero's format icons
        // (e.g. a comic with audio panels or embedded video shows those icons).
        const mediaFlags = new Map();
        const blocks = await article_block_model.findAll({
            where: { article_id: { [Op.in]: featuredArticleIds } },
            attributes: ['article_id', 'block_type', 'content', 'image_url', 'iframe_url', 'interaction_type', 'interaction_data']
        });
        for (const b of blocks) {
            const f = mediaFlags.get(b.article_id) || { has_text: false, has_images: false, has_audio: false, has_video: false };
            if (b.block_type === 'text' && b.content && b.content.trim()) f.has_text = true;
            if ((b.block_type === 'image' || b.block_type === 'comic_panel') && b.image_url) f.has_images = true;
            if ((b.interaction_type === 'audio' && b.interaction_data) || b.block_type === 'podcast') f.has_audio = true;
            if ((b.block_type === 'iframe' && b.iframe_url) || (b.interaction_type === 'iframe' && b.interaction_data)) f.has_video = true;
            mediaFlags.set(b.article_id, f);
        }

        const featuredAuthorsMap = await loadBatchArticleAuthors(featuredArticleIds);
        const featuredLegacyUsersMap = await loadBatchLegacyAuthors(articles, featuredAuthorsMap);

        const articlesWithDetails = articles.map(article => {
            const authors = featuredAuthorsMap.get(article.id_article) || [];
            const legacyUser = authors.length === 0 && article.author_id
                ? (featuredLegacyUsersMap[article.author_id] || null)
                : null;
            return {
                kind: 'article',
                ...article.toJSON(),
                project_title: featuredProjectMap[article.project_id]?.title_project || null,
                project_translations: featuredProjectMap[article.project_id]?.translations_project || null,
                project_format: article.project_id ? (featuredProjectFormatMap[article.project_id] || null) : null,
                media: mediaFlags.get(article.id_article) || { has_text: false, has_images: false, has_audio: false, has_video: false },
                authors,
                author: authors.length > 0 ? authors[0] : (legacyUser ? {
                    id_user: legacyUser.id_user,
                    name_user: legacyUser.name_user,
                    image_user: legacyUser.image_user
                } : null),
                author_name: authors.length > 0 ? authors[0].name_user : article.author_name
            };
        });

        const slides = withGallery
            ? [...articlesWithDetails, ...exhibitions].sort(byHeroOrder).slice(0, HERO_FEATURED_MAX)
            : articlesWithDetails;
        return { data: slides };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getFeatured() - Error =", err);
        return { error: "Error al obtener artículos destacados" };
    }
}

// ── Admin › Portada (super admins): the hero's featured stories ──

const heroItem = (a, authorsMap, extra = {}) => ({
    kind: 'article',
    id_article: a.id_article,
    title_article: a.title_article,
    cover_image_article: a.cover_image_article,
    category_article: a.category_article,
    tags_article: a.tags_article,
    date_published: a.date_published,
    featured_order: a.featured_order,
    authors: (authorsMap.get(a.id_article) || []).map((u) => u.name_user),
    author_name: a.author_name,
    ...extra
});

// Admin › Portada: what readers see in the hero — the featured stories in
// order (the first HERO_FEATURED_MAX are shown) — and the most liked ones
// that aren't featured, as suggestions (they're not in the hero).
async function getHeroManage() {
    try {
        const publicWhere = { active_article: true, status_article: 'published', is_premium: false };
        const featured = await magazine_article_model.findAll({
            where: { ...publicWhere, featured_article: true },
            order: HERO_ORDER
        });
        const topLiked = await engagementController.getTopLikedArticleIds(HERO_FEATURED_MAX);
        const featuredIds = new Set(featured.map((a) => a.id_article));
        const likedIds = topLiked.map((t) => t.article_id).filter((id) => !featuredIds.has(id));
        const likedRows = likedIds.length
            ? await magazine_article_model.findAll({ where: { ...publicWhere, id_article: likedIds } })
            : [];
        const likesOf = new Map(topLiked.map((t) => [t.article_id, t.likes]));
        const likedById = new Map(likedRows.map((a) => [a.id_article, a]));
        const liked = likedIds.map((id) => likedById.get(id)).filter(Boolean);
        // Editorials published and not in the hero: super admins can put them
        // there (they aren't among the articles of the search).
        const editorials = await magazine_article_model.findAll({
            where: { ...publicWhere, category_article: EDITORIAL, featured_article: false },
            order: [['date_published', 'DESC']],
            limit: 20
        });
        const authorsMap = await loadBatchArticleAuthors([...featured, ...liked, ...editorials].map((a) => a.id_article));
        // Galería exhibitions: the featured ones (also hidden since — flagged
        // public: false, they don't show), and the public ones to add.
        const [featuredExhibitions, publicExhibitions] = await Promise.all([
            exhibitionCards({ where: { featured_exhibition: true }, publicOnly: false }),
            exhibitionCards()
        ]);
        return {
            data: {
                max: HERO_FEATURED_MAX,
                featured: [
                    ...featured.map((a) => heroItem(a, authorsMap)),
                    ...featuredExhibitions.map(exhibitionSlide)
                ].sort(byHeroOrder),
                liked: liked.map((a) => heroItem(a, authorsMap, { likes: likesOf.get(a.id_article) || 0 })),
                editorials: editorials.map((a) => heroItem(a, authorsMap)),
                exhibitions: publicExhibitions.filter((e) => !e.featured).map(exhibitionSlide)
            }
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getHeroManage() - Error =", err);
        return { error: "Error al cargar la portada" };
    }
}

// The new order of the hero, first to last: items [{ kind: 'article' |
// 'exhibition', id }] (a plain id is a story — older open tabs send ids).
async function setFeaturedOrder(items) {
    const list = (Array.isArray(items) ? items : [])
        .map((it) => (typeof it === 'object' && it !== null
            ? { kind: it.kind === 'exhibition' ? 'exhibition' : 'article', id: Number(it.id) }
            : { kind: 'article', id: Number(it) }))
        .filter((it) => Number.isInteger(it.id) && it.id > 0);
    if (list.length === 0) return { error: "Falta el orden de las historias" };
    try {
        await sequelize.transaction(async (transaction) => {
            for (const [i, { kind, id }] of list.entries()) {
                if (kind === 'exhibition') {
                    await gallery_exhibition_model.update(
                        { featured_order: i + 1 },
                        { where: { id_exhibition: id, featured_exhibition: true }, transaction, silent: true }
                    );
                } else {
                    await magazine_article_model.update(
                        { featured_order: i + 1 },
                        { where: { id_article: id, featured_article: true }, transaction }
                    );
                }
            }
        });
        return { success: "Orden de la portada guardado", data: { items: list } };
    } catch (err) {
        console.error("-> magazine_article_controller.js - setFeaturedOrder() - Error =", err);
        return { error: "Error al guardar el orden" };
    }
}

// Put a published story in the hero (at the end) or take it out.
async function setFeatured(id_article, featured) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article || !article.active_article) return { error: "Artículo no encontrado" };
        if (featured) {
            if (article.status_article !== 'published') return { error: "Solo se pueden destacar historias publicadas" };
            await article.update({ featured_article: true, featured_order: await nextHeroOrder() });
            return { success: "Historia añadida a la portada", data: { id_article: article.id_article, featured: true } };
        }
        await article.update({ featured_article: false, featured_order: null });
        return { success: "Historia quitada de la portada", data: { id_article: article.id_article, featured: false } };
    } catch (err) {
        console.error("-> magazine_article_controller.js - setFeatured() - Error =", err);
        return { error: "Error al cambiar la portada" };
    }
}

// Put a public Galería exhibition in the hero (at the end) or take it out.
// `silent`: the exhibition's updated_at (the Galería's newest-first order)
// isn't touched.
async function setExhibitionFeatured(id_exhibition, featured) {
    try {
        const exhibition = await gallery_exhibition_model.findByPk(id_exhibition);
        if (!exhibition) return { error: "Esta exposición no existe" };
        if (featured) {
            const [card] = await exhibitionCards({ where: { id_exhibition: exhibition.id_exhibition } });
            if (!card) return { error: "Solo se pueden destacar exposiciones publicadas" };
            // Already in the hero: it keeps its place.
            if (!exhibition.featured_exhibition || exhibition.featured_order == null) {
                await exhibition.update({ featured_exhibition: true, featured_order: await nextHeroOrder() }, { silent: true });
            }
            return { success: "Exposición añadida a la portada", data: { id_exhibition: exhibition.id_exhibition, featured: true } };
        }
        await exhibition.update({ featured_exhibition: false, featured_order: null }, { silent: true });
        return { success: "Exposición quitada de la portada", data: { id_exhibition: exhibition.id_exhibition, featured: false } };
    } catch (err) {
        console.error("-> magazine_article_controller.js - setExhibitionFeatured() - Error =", err);
        return { error: "Error al cambiar la portada" };
    }
}

async function create(articleData, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const validation = validateArticleData(articleData);
        if (!validation.isValid) {
            return {
                error: "Validación fallida",
                details: validation.errors
            };
        }

        // Validate author if provided
        if (articleData.author_id) {
            const author = await user_model.findByPk(articleData.author_id);
            if (!author) {
                return { error: "El autor especificado no existe" };
            }
        }

        // Enforce role-based restrictions on initial creation:
        //   - admins + super-admins can publish directly (status='published' allowed)
        //   - editors can only create as draft, then use /submit-for-approval
        //   - is_premium remains super-admin-only (admins create articles but can't gate them)
        const publishEditorial = asksToPublishEditorial(articleData, articleData.category_article, roleCtx);
        if (!roleCtx.canPublishDirectly) {
            if (articleData.status_article === 'published') {
                articleData.status_article = 'draft';
            }
        }
        if (!roleCtx.isSuperAdmin) {
            articleData.is_premium = false;
        }

        // If status is 'published', set publish date
        if (articleData.status_article === 'published' && !articleData.date_published) {
            articleData.date_published = new Date();
        }

        // Magazine sections: approved at once for super admins, a request
        // for everyone else (utils/sections.js).
        const { sections, joint_editorial, ...fields } = articleData;
        Object.assign(fields, sectionsUpdate('article', sections, null, roleCtx));

        const article = await magazine_article_model.create(fields);

        // Who signs it, and who's asked to (utils/articleAuthors.js).
        if (Array.isArray(articleData.authors) && articleData.authors.length > 0) {
            const { after, invite } = await setArticleAuthors(article.id_article, articleData.authors, { actor: roleCtx, fresh: true });
            await article.reload();
            await tellNewAuthors(article.id_article, after, roleCtx.userId);
            await inviteToSign(article.id_article, invite, roleCtx.userId);
        }
        // An editorial: where it goes, by who signs it, and its joint one.
        await placeEditorial(article);
        if (joint_editorial) {
            const refused = await setJoint(article, joint_editorial, roleCtx.userId);
            if (refused.error) {
                await article.destroy();
                return refused;
            }
        }
        if (publishEditorial) await publishOwnEditorial(article, roleCtx);

        console.log("✅ Artículo creado:", {
            id_article: article.id_article,
            title: article.title_article,
            status: article.status_article
        });

        // Reload article with authors to return complete data
        const authors = await loadArticleAuthors(article);
        const articleWithAuthors = {
            ...article.toJSON(),
            authors: authors.length > 0 ? authors : [],
            invited_authors: (await invitedSigners([article.id_article])).get(article.id_article) || [],
            joint_editorial: await jointOf(article),
            author: authors.length > 0 ? authors[0] : null,
            author_name: authors.length > 0 ? authors[0].name_user : articleData.author_name
        };

        return {
            success: article.status_article === 'published'
                ? "Artículo creado y publicado exitosamente"
                : "Artículo guardado como borrador",
            data: articleWithAuthors
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - create() - Error =", err);
        return { error: "Error al crear el artículo" };
    }
}

/** `manages`: they sign it first or are a super admin; a co-author's `authors`
 *  only adds people. `were`: the list they had in front (utils/articleAuthors.js). */
async function update(id_article, articleData, roleCtx = EMPTY_ROLE_CTX, { manages = true, were = null } = {}) {
    try {
        const article = await magazine_article_model.findByPk(id_article);

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        // Validate title length if provided
        if (articleData.title_article && articleData.title_article.length > 255) {
            return { error: "El título no puede exceder 255 caracteres" };
        }

        // Status transitions:
        //   - admins + super-admins can transition to any status (incl. 'published')
        //   - editors must use the dedicated /submit-for-approval endpoint
        //     (status_article is dropped from their direct updates)
        //   - a super admin publishes the editorials they sign
        const wasDraft = article.status_article === 'draft';
        const publishEditorial = asksToPublishEditorial(articleData, articleData.category_article ?? article.category_article, roleCtx);
        if (!roleCtx.canPublishDirectly && articleData.status_article !== undefined) {
            delete articleData.status_article;
        }
        // is_premium remains super-admin-only.
        if (!roleCtx.isSuperAdmin && articleData.is_premium !== undefined) {
            delete articleData.is_premium;
        }

        // If changing status to published, set publish date
        if (articleData.status_article === 'published' && article.status_article !== 'published' && !articleData.date_published) {
            articleData.date_published = new Date();
        }

        // Magazine sections: approved at once for super admins, a request
        // (the approved ones stay) for everyone else.
        const { sections, joint_editorial } = articleData;
        delete articleData.sections;
        delete articleData.joint_editorial;
        // An editorial that's no longer a draft stays where it was decided.
        if (!wasDraft && isAnyEditorial(article)) delete articleData.category_article;
        Object.assign(articleData, sectionsUpdate('article', sections, article.sections_article, roleCtx));

        await article.update(articleData);

        // Who signs it: the new ones are asked, and the notice of those who
        // don't any more goes.
        if (Array.isArray(articleData.authors)) {
            const { added, removed, invite } = await setArticleAuthors(id_article, articleData.authors, { actor: roleCtx, manages, were });
            await forgetAuthorNotices(id_article, removed);
            await tellNewAuthors(id_article, added, roleCtx.userId);
            await inviteToSign(id_article, invite, roleCtx.userId);
        }

        // Reload article with authors and project title to return complete data
        const updatedArticle = await magazine_article_model.findByPk(id_article);
        // An editorial: where it goes (a draft's), by who signs it, and its
        // joint one — none any more if it isn't an editorial of the section.
        if (wasDraft) await placeEditorial(updatedArticle);
        const joint = await setJoint(updatedArticle, joint_editorial, roleCtx.userId, { movable: wasDraft });
        if (joint.error) return joint;
        if (publishEditorial) await publishOwnEditorial(updatedArticle, roleCtx);
        const authors = await loadArticleAuthors(updatedArticle);

        let updatedProjectTitle = null;
        let updatedProjectTranslations = null;
        if (updatedArticle.project_id) {
            const project = await magazine_project_model.findByPk(updatedArticle.project_id, {
                attributes: ['id_project', 'title_project', 'translations_project']
            });
            updatedProjectTitle = project ? project.title_project : null;
            updatedProjectTranslations = project ? project.translations_project : null;
        }

        const articleWithAuthors = {
            ...updatedArticle.toJSON(),
            project_title: updatedProjectTitle,
            project_translations: updatedProjectTranslations,
            joint_editorial: await jointOf(updatedArticle),
            authors: authors.length > 0 ? authors : [],
            invited_authors: (await invitedSigners([updatedArticle.id_article])).get(updatedArticle.id_article) || [],
            author: authors.length > 0 ? authors[0] : null,
            author_name: authors.length > 0 ? authors[0].name_user : updatedArticle.author_name
        };

        return {
            data: articleWithAuthors,
            success: "Artículo actualizado exitosamente"
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - update() - Error =", err);
        return { error: "Error al actualizar el artículo" };
    }
}

async function removeById(id_article) {
    try {
        if (!id_article) {
            return { error: "ID del artículo no proporcionado" };
        }

        const article = await magazine_article_model.findByPk(id_article);

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        console.log("🗑️ Eliminando artículo:", {
            id: article.id_article,
            title: article.title_article,
            hasImage: !!article.cover_image_article
        });

        // Import article_block_model dynamically to avoid circular dependency
        const { default: article_block_model } = await import("../../models/article_block_model.js");

        // Fetch all blocks for this article before cascade deletion
        const blocks = await article_block_model.findAll({
            where: { article_id: id_article }
        });

        console.log(`📦 Encontrados ${blocks.length} bloques en el artículo`);

        // Delete all block images using utility
        let blockImagesDeleted = 0;
        let blockAudioDeleted = 0;

        for (const block of blocks) {
            // Delete block image
            if (block.image_url) {
                if (deleteFile(block.image_url)) {
                    blockImagesDeleted++;
                }
            }

            // Delete audio file for interactive audio panels
            if (block.is_interactive && block.interaction_type === 'audio' && block.interaction_data) {
                if (deleteFile(block.interaction_data)) {
                    blockAudioDeleted++;
                }
            }
        }

        // Delete article cover image using utility
        if (article.cover_image_article) {
            deleteFile(article.cover_image_article);
        }

        // Delete article (cascade will delete blocks automatically)
        await article.destroy();
        await forgetAuthorNotices(id_article);
        await forgetEmptyJoint(article.joint_editorial_id);
        console.log("✅ Artículo eliminado de la base de datos (CASCADE: bloques también eliminados)");

        const deletionSummary = [
            `${blocks.length} bloques`,
            blockImagesDeleted > 0 ? `${blockImagesDeleted} imágenes` : null,
            blockAudioDeleted > 0 ? `${blockAudioDeleted} archivos de audio` : null,
            article.cover_image_article ? '1 imagen de portada' : null
        ].filter(Boolean).join(', ');

        return {
            data: id_article,
            message: "Artículo eliminado exitosamente",
            // What went with it (the logs; the reader gets the message in their language).
            deleted: deletionSummary
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - removeById() - Error =", err);
        return { error: "Error al eliminar el artículo" };
    }
}

async function uploadCoverImage(id_article, imagePath) {
    try {
        const article = await magazine_article_model.findByPk(id_article);

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        // Delete old cover image only if it's a DIFFERENT file from the new one.
        // The upload middleware already replaces same-named files during rename,
        // so deleting here when paths match would destroy the newly uploaded file.
        if (article.cover_image_article && article.cover_image_article !== imagePath) {
            const backendDir = path.resolve(__dirname, '..', '..');
            const oldImagePath = path.join(backendDir, article.cover_image_article);

            try {
                if (fs.existsSync(oldImagePath)) {
                    fs.unlinkSync(oldImagePath);
                    console.log("✅ Imagen anterior eliminada:", oldImagePath);
                }
            } catch (deleteErr) {
                console.error("Error al eliminar imagen anterior:", deleteErr);
            }
        }

        console.log("Actualizando imagen de portada:", {
            id_article,
            imagePath
        });

        await article.update({ cover_image_article: imagePath });

        return {
            data: {
                id_article: id_article,
                cover_image_article: imagePath
            },
            message: "Imagen de portada actualizada correctamente"
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - uploadCoverImage() - Error =", err);
        return { error: "Error al actualizar la imagen de portada" };
    }
}

async function removeCoverImage(id_article) {
    try {
        const article = await magazine_article_model.findByPk(id_article);

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        if (article.cover_image_article) {
            const backendDir = path.resolve(__dirname, '..', '..');
            const imagePath = path.join(backendDir, article.cover_image_article);

            console.log("🖼️ Eliminando imagen de portada:", imagePath);

            try {
                if (fs.existsSync(imagePath)) {
                    fs.unlinkSync(imagePath);
                    console.log("✅ Imagen eliminada exitosamente");
                } else {
                    console.warn("⚠️ Imagen no encontrada:", imagePath);
                }
            } catch (deleteErr) {
                console.error("❌ Error al eliminar imagen:", deleteErr);
                return { error: "Error al eliminar el archivo de imagen" };
            }
        }

        await article.update({ cover_image_article: null });

        return {
            data: {
                id_article: id_article,
                cover_image_article: null
            },
            message: "Imagen de portada eliminada correctamente"
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - removeCoverImage() - Error =", err);
        return { error: "Error al eliminar la imagen de portada" };
    }
}

// Soft delete - set active_article to false
async function deactivate(id_article) {
    try {
        const article = await magazine_article_model.findByPk(id_article);

        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        await article.update({ active_article: false });

        return {
            data: article,
            message: "Artículo desactivado exitosamente"
        };
    } catch (err) {
        console.error("-> magazine_article_controller.js - deactivate() - Error =", err);
        return { error: "Error al desactivar el artículo" };
    }
}

async function getEditors({ withInvited = false } = {}) {
    // Returns the list of users that can be selected as co-authors of an article —
    // anyone with admin, editor, or super_admin role. (The endpoint is still called
    // "getEditors" for back-compat with magazine-front; the result set is broader.)
    // withInvited (super admins): also the authors they invited who haven't
    // answered yet, so they can credit them from the start.
    try {
        const editors = await user_model.findAll({
            where: {
                [Op.or]: [
                    { is_editor: true },
                    { is_admin: true },
                    { is_super_admin: true },
                    ...(withInvited ? [{ author_invite_status: 'pending' }] : [])
                ]
            },
            attributes: ['id_user', 'name_user', 'image_user', ...(withInvited ? ['author_invite_status'] : [])],
            order: [['name_user', 'ASC']]
        });

        return { data: editors };
    } catch (err) {
        console.error("-> magazine_article_controller.js - getEditors() - Error =", err);
        return { error: "Error al obtener editores" };
    }
}

async function trackView(id_article) {
    try {
        const article = await magazine_article_model.findByPk(id_article, {
            attributes: ['id_article', 'view_count_article', 'active_article']
        });

        if (!article || !article.active_article) {
            return { error: "Artículo no encontrado" };
        }

        await article.update({
            view_count_article: article.view_count_article + 1
        });

        return { success: true, view_count_article: article.view_count_article + 1 };
    } catch (err) {
        console.error("-> magazine_article_controller.js - trackView() - Error =", err);
        return { error: "Error al registrar visita" };
    }
}

/**
 * Author flow: take a published (or in-review) article back to draft, e.g. to
 * rework it or withdraw it from the review queue. Allowed for the article's
 * authors and super admins. Publishing again goes through the usual flow.
 */
async function revertToDraft(id_article, roleCtx) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article) return { error: 'Artículo no encontrado' };

        const isAuthor = roleCtx?.userId
            ? !!(await article_author_model.findOne({
                where: { article_id: article.id_article, user_id: roleCtx.userId }
            }))
            : false;

        if (!isAuthor && !roleCtx?.isSuperAdmin) {
            return { error: 'Solo el autor del artículo o el super-administrador pueden pasarlo a borrador' };
        }

        if (!['published', 'pending_approval'].includes(article.status_article)) {
            return { error: `El artículo ya está en estado '${article.status_article}'` };
        }

        await article.update({ status_article: 'draft' });
        await review.forgetApprovals('article', article.id_article);
        return {
            success: 'Artículo devuelto a borrador',
            data: { id_article: article.id_article, status_article: 'draft' }
        };
    } catch (err) {
        console.error('-> revertToDraft() - Error =', err);
        return { error: 'Error al pasar el artículo a borrador' };
    }
}

/**
 * Author/editor flow: move a draft into the super-admin review queue.
 */
async function submitForApproval(id_article, roleCtx, user = null, { review: wantsReview = false } = {}) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article) return { error: 'Artículo no encontrado' };

        const isAuthor = roleCtx?.userId
            ? !!(await article_author_model.findOne({
                where: { article_id: article.id_article, user_id: roleCtx.userId }
            }))
            : false;

        if (!isAuthor && !roleCtx?.isSuperAdmin) {
            return { error: 'Solo el autor del artículo o el super-administrador pueden enviarlo para aprobación' };
        }

        if (article.status_article !== 'draft') {
            return { error: `No se puede enviar para aprobación un artículo en estado '${article.status_article}'` };
        }

        await placeEditorial(article);
        // Every super admin approves it (utils/review.js): a super admin
        // sending it approves it; the president — and a super admin, their
        // own editorial — publishes it at once, unless they ask for the
        // others' review (wantsReview).
        const { published } = await review.submit('article', article, user, null, { review: wantsReview });
        const editorial = isAnyEditorial(article);
        return {
            success: published
                ? (editorial ? 'Editorial publicada' : 'Artículo publicado')
                : (editorial ? 'Editorial enviada a revisión: se publicará cuando la aprueben todos los super admins' : 'Artículo enviado a revisión: se publicará cuando lo aprueben todos los super admins'),
            data: { id_article: article.id_article, status_article: article.status_article }
        };
    } catch (err) {
        console.error('-> submitForApproval() - Error =', err);
        return { error: 'Error al enviar el artículo para aprobación' };
    }
}

/**
 * Super-admin flow: approve a pending article → published.
 */
async function approveArticle(id_article, chosenSections, user = null, { now = false } = {}) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article) return { error: 'Artículo no encontrado' };

        if (article.status_article !== 'pending_approval') {
            return { error: `Solo se pueden aprobar artículos en estado 'pending_approval' (estado actual: ${article.status_article})` };
        }

        // This super admin's approval: published once they all have approved
        // it — or now, by the president («Publicar ya»). The sections: the
        // approver's choice, if they made one, else what was asked for.
        const extra = chosenSections !== undefined ? (item) => sectionsOnApproval('article', item, chosenSections) : null;
        const result = await review.approve('article', article, user, { now, extra });
        if (result.error) return { error: 'Solo la presidencia puede publicar sin esperar a los demás super admins', code: result.error };
        const editorial = isAnyEditorial(article);
        return {
            success: result.published
                ? (editorial ? 'Editorial aprobada y publicada' : 'Artículo aprobado y publicado')
                : (editorial ? 'Editorial aprobada: falta que la aprueben los demás super admins' : 'Artículo aprobado: falta que lo aprueben los demás super admins'),
            data: { id_article: article.id_article, status_article: article.status_article, published: result.published }
        };
    } catch (err) {
        console.error('-> approveArticle() - Error =', err);
        return { error: 'Error al aprobar el artículo' };
    }
}

/**
 * Super-admin flow: reject a pending article → draft (returned to author),
 * optionally with a reason the author will see.
 */
async function rejectArticle(id_article, reason = null) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article) return { error: 'Artículo no encontrado' };

        if (article.status_article !== 'pending_approval') {
            return { error: `Solo se pueden rechazar artículos en estado 'pending_approval' (estado actual: ${article.status_article})` };
        }

        const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
        await review.returnItem('article', article, cleanReason);
        return {
            success: 'Artículo devuelto al autor',
            data: { id_article: article.id_article, status_article: 'draft', rejection_reason: cleanReason }
        };
    } catch (err) {
        console.error('-> rejectArticle() - Error =', err);
        return { error: 'Error al rechazar el artículo' };
    }
}

/**
 * Super-admin flow: list every article currently awaiting approval.
 */
async function getPending(viewerId = null) {
    try {
        const pendingAll = await magazine_article_model.findAll({
            where: { status_article: 'pending_approval', active_article: true },
            order: [['updated_at', 'DESC']]
        });
        // Each with who has approved it (utils/review.js); editorials apart.
        const states = await review.reviewStates('article', pendingAll.map((a) => a.id_article), viewerId);
        // And who has been asked to sign it: their name goes on it without
        // another review (utils/articleAuthors.js).
        const invited = await invitedSigners(pendingAll.map((a) => a.id_article));
        const withState = (list) => list.map((a) => ({ ...a, review_state: states.get(a.id_article), invited_authors: invited.get(a.id_article) || [] }));
        const articles = withState(await withAuthors(pendingAll.filter((a) => !isAnyEditorial(a))));
        const editorials = withState(await withAuthors(pendingAll.filter((a) => isAnyEditorial(a))));
        // Published articles whose author asked to change their sections.
        const requests = await magazine_article_model.findAll({
            where: { status_article: 'published', active_article: true, sections_requested_article: { [Op.ne]: null } },
            order: [['updated_at', 'DESC']]
        });
        const sectionRequests = await withAuthors(requests);
        if (!articles || articles.length === 0) {
            return { data: [], sectionRequests, editorials, message: 'No hay artículos pendientes' };
        }
        return { data: articles, sectionRequests, editorials };
    } catch (err) {
        console.error('-> getPending() - Error =', err);
        return { error: 'Error al obtener artículos pendientes' };
    }
}

/**
 * Super-admin flow: set the approved sections of an article (approve, change
 * or reject what its author requested). Settles any pending request.
 */
async function setSections(id_article, sections) {
    try {
        const article = await magazine_article_model.findByPk(id_article);
        if (!article) return { error: 'Artículo no encontrado' };
        const value = normalizeSections(sections);
        await article.update({ sections_article: value.length ? value : null, sections_requested_article: null });
        return {
            success: 'Secciones actualizadas',
            data: { id_article: article.id_article, sections_article: article.sections_article }
        };
    } catch (err) {
        console.error('-> setSections() - Error =', err);
        return { error: 'Error al actualizar las secciones' };
    }
}

/** Articles (instances) → JSON with their authors, for the review lists. */
async function withAuthors(articles) {
    if (!articles || articles.length === 0) return [];
    try {
        const articleIds = articles.map((a) => a.id_article);
        const authorsMap = await loadBatchArticleAuthors(articleIds);
        const legacyMap = await loadBatchLegacyAuthors(articles, authorsMap);
        return articles.map((article) => {
            const authors = authorsMap.get(article.id_article) || [];
            const legacy = authors.length === 0 && article.author_id ? legacyMap[article.author_id] : null;
            return {
                ...article.toJSON(),
                authors,
                author: authors.length > 0
                    ? authors[0]
                    : (legacy ? { id_user: legacy.id_user, name_user: legacy.name_user, image_user: legacy.image_user } : null),
                author_name: authors.length > 0 ? authors[0].name_user : article.author_name
            };
        });
    } catch (err) {
        console.error('-> withAuthors() - Error =', err);
        return articles.map((article) => article.toJSON());
    }
}

export default {
    getAll,
    getById,
    getByCategory,
    getRelated,
    getJointTexts,
    getTranscript,
    getFeatured,
    create,
    update,
    removeById,
    uploadCoverImage,
    removeCoverImage,
    deactivate,
    getEditors,
    trackView,
    submitForApproval,
    revertToDraft,
    approveArticle,
    rejectArticle,
    getPending,
    setSections,
    getHeroManage,
    setFeaturedOrder,
    setFeatured,
    setExhibitionFeatured
};
