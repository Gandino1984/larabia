// back-end/controllers/magazine_article/magazine_article_api_controller.js
import magazineArticleController from "./magazine_article_controller.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import article_author_invitation_model from "../../models/article_author_invitation_model.js";
import user_model from "../../models/user_model.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin, requireOwnerOrSuperAdmin, requireCreator, positiveId } from "../../utils/authHelper.js";
import { articleAuthorIds, isArticleAuthor, signsArticleFirst, signsIt } from "../../utils/ownership.js";
import { setArticleAuthors, forgetAuthorNotices, inviteToSign, isInvitedToSign, cancelInvitation, answerInvitation } from "../../utils/articleAuthors.js";
import { cleanSubtitle } from "../../utils/subtitle.js";
import { normalizeTranslations, cleanLang } from "../../utils/translations.js";
import { cleanTags } from '../../utils/tags.js';
import { cleanRelated } from '../../utils/relatedArticles.js';
import { isAnyEditorial } from "../../utils/editorialReview.js";
import { cleanJoint, jointRefusal } from "../../utils/jointEditorials.js";
import { reopenAfterEdit } from "../../utils/review.js";
import { stillDraft } from "../../utils/onlyDraft.js";

// An editorial is in no project and in no section of its choice, and only
// super admins put it in the hero, from Admin › Portada (where it goes, by who
// writes it: utils/editorialReview.js): the fields that would do otherwise,
// out. (Who publishes it: utils/review.js.)
function editorialFields(data, { creating = false } = {}) {
    if (creating) data.featured_article = false;
    else delete data.featured_article;
    data.project_id = null;
    data.is_premium = false;
    delete data.sections;
    return data;
}

// Only a super admin or one of its authors changes an article (sends the 403).
const ownArticleOnly = (req, res, articleId) =>
    requireOwnerOrSuperAdmin(req, res, (user) => isArticleAuthor(articleId, user.id_user));

// Signed by several: deleting it, or taking others' names off, is for whoever
// signs it first and the super admins (utils/ownership.js).
const NOT_FIRST = 'Solo quien firma en primer lugar o un super admin puede eliminar esta publicación';

// Returns true if userId is a magazine super-admin (can edit/delete any article)
async function isUserSuperAdmin(userId) {
    if (!userId) return false;
    const user = await user_model.findByPk(userId, { attributes: ['is_super_admin'] });
    return user && (user.is_super_admin === true || user.is_super_admin === 1);
}

async function getAll(req, res) {
    try {
        const { status, category, featured, project_id, include_editorials } = req.query;

        const filters = {};
        // The creator's «Mis publicaciones»: the editorials too.
        if (include_editorials === '1' || include_editorials === 'true') filters.includeEditorials = true;
        if (status) filters.status = status;
        if (category) filters.category = category;
        if (featured !== undefined) filters.featured = featured === 'true';
        if (project_id) filters.project_id = parseInt(project_id);

        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineArticleController.getAll(filters, roleSnapshot(callerUser));
        res.json({ error, data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getAll() - Error =", err);
        res.status(500).json({
            error: "Error al obtener los artículos",
            details: err.message
        });
    }
}

async function getById(req, res) {
    try {
        const { id_article } = req.params;

        if (!id_article) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineArticleController.getById(id_article, roleSnapshot(callerUser));

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getById() - Error =", err);
        res.status(500).json({
            error: "Error al obtener el artículo",
            details: err.message
        });
    }
}

// GET /related/:id_article — the published articles related to it, both ways.
async function getRelated(req, res) {
    try {
        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineArticleController.getRelated(positiveId(req.params.id_article), roleSnapshot(callerUser));
        if (error) return res.status(404).json({ error });
        res.json({ error: null, data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getRelated() - Error =", err);
        res.status(500).json({ error: "Error al obtener los artículos" });
    }
}

// GET /joint/:id_article — the published texts of its joint editorial.
async function getJointTexts(req, res) {
    try {
        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineArticleController.getJointTexts(positiveId(req.params.id_article), roleSnapshot(callerUser));
        if (error) return res.status(404).json({ error });
        res.json({ error: null, data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getJointTexts() - Error =", err);
        res.status(500).json({ error: "Error al obtener los artículos" });
    }
}

async function getByCategory(req, res) {
    try {
        const { category } = req.params;

        if (!category) {
            return res.status(400).json({
                error: 'La categoría es obligatoria'
            });
        }

        const callerUser = await getRequestUser(req);
        const { error, data, message } = await magazineArticleController.getByCategory(category, roleSnapshot(callerUser));
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getByCategory() - Error =", err);
        res.status(500).json({
            error: "Error al obtener artículos por categoría",
            details: err.message
        });
    }
}

async function getFeatured(req, res) {
    try {
        const callerUser = await getRequestUser(req);
        // ?gallery=1: featured Galería exhibitions mixed in (the hero).
        const { error, data, message } = await magazineArticleController.getFeatured(roleSnapshot(callerUser), { withGallery: req.query.gallery === '1' });
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getFeatured() - Error =", err);
        res.status(500).json({
            error: "Error al obtener artículos destacados",
            details: err.message
        });
    }
}

// ── Admin › Portada (super admins): order the hero's featured stories ──

// GET /hero — the featured stories in order + the most liked ones added after.
async function getHero(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const result = await magazineArticleController.getHeroManage();
        if (result.error) return res.status(500).json(result);
        res.json({ error: null, data: result.data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getHero() - Error =", err);
        res.status(500).json({ error: "Error al cargar la portada" });
    }
}

// PATCH /hero/order { items: [{ kind, id }] } — first to last (older tabs: { ids }).
async function setHeroOrder(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const result = await magazineArticleController.setFeaturedOrder(req.body?.items ?? req.body?.ids);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - setHeroOrder() - Error =", err);
        res.status(500).json({ error: "Error al guardar el orden" });
    }
}

// PATCH /hero/:id_article { featured } — in the hero (at the end) or out.
async function setHeroFeatured(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const result = await magazineArticleController.setFeatured(req.params.id_article, req.body?.featured === true);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - setHeroFeatured() - Error =", err);
        res.status(500).json({ error: "Error al cambiar la portada" });
    }
}

// PATCH /hero/exhibition/:id { featured } — a Galería exhibition in the hero (at the end) or out.
async function setHeroExhibition(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const result = await magazineArticleController.setExhibitionFeatured(req.params.id, req.body?.featured === true);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - setHeroExhibition() - Error =", err);
        res.status(500).json({ error: "Error al cambiar la portada" });
    }
}

async function create(req, res) {
    try {
        const {
            title_article,
            subtitle_article,
            content_article,
            excerpt_article,
            author_id,
            author_name,
            authors,
            project_id,
            cover_image_article,
            category_article,
            tags_article,
            related_article,
            joint_editorial,
            date_published,
            status_article,
            featured_article,
            is_premium,
            sections,
            translations_article,
            lang_article
        } = req.body;
        const subtitle = cleanSubtitle(subtitle_article);
        if (subtitle.error) return res.status(400).json({ error: subtitle.error, code: 'subtitle_too_long' });
        const tags = cleanTags(tags_article);
        if (tags.error) return res.status(400).json({ error: tags.error, code: 'bad_tags' });
        const related = await cleanRelated(related_article);
        if (related.error) return res.status(400).json({ error: related.error, code: 'bad_related' });
        const joint = cleanJoint(joint_editorial);
        if (joint.error) return res.status(400).json(joint);

        if (!title_article || !content_article) {
            return res.status(400).json({
                error: 'El título y el contenido son obligatorios',
                missingFields: {
                    title_article: !title_article,
                    content_article: !content_article
                }
            });
        }

        const articleData = {
            title_article,
            subtitle_article: subtitle.value ?? null,
            content_article,
            excerpt_article: excerpt_article || null,
            author_id: author_id || null,
            author_name: author_name || null,
            authors: authors || null,
            project_id: project_id || null,
            cover_image_article: cover_image_article || null,
            category_article: category_article || 'general',
            tags_article: tags.value?.length ? tags.value : null,
            related_article: related.value ?? null,
            date_published: date_published || null,
            status_article: status_article || 'draft',
            featured_article: featured_article || false,
            is_premium: is_premium || false,
            // Magazine sections (the controller decides approved vs requested).
            sections,
            // Title / excerpt in other languages (utils/translations.js).
            translations_article: normalizeTranslations('article', translations_article, cleanLang(lang_article)) ?? null,
            // The language its author writes it in (the creator's step 1).
            lang_article: cleanLang(lang_article),
            // One of the texts of a joint editorial (utils/jointEditorials.js).
            joint_editorial: isAnyEditorial(category_article) ? joint.value : null
        };

        // An editorial: no project, no sections.
        if (isAnyEditorial(articleData.category_article)) editorialFields(articleData, { creating: true });

        // The magazine team creates; outside super admins (who publish on
        // others' behalf), only publications they sign themselves.
        const callerUser = await requireCreator(req, res);
        if (!callerUser) return;
        if (!roleSnapshot(callerUser).isSuperAdmin && !signsIt(articleData, callerUser.id_user)) {
            return res.status(403).json({ error: 'Solo puedes crear publicaciones que firmes tú', code: 'not_owner' });
        }
        // Always by the list (utils/articleAuthors.js): the rest are asked.
        if (!Array.isArray(articleData.authors) || !articleData.authors.length) {
            articleData.authors = [articleData.author_id || callerUser.id_user];
        }
        if (articleData.joint_editorial?.id) {
            const refused = await jointRefusal(articleData.joint_editorial, callerUser.id_user);
            if (refused) return res.status(400).json(refused);
        }
        const { error, code, data, success } = await magazineArticleController.create(articleData, roleSnapshot(callerUser));

        if (error) {
            return res.status(400).json({ error, code, details: data });
        }

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - create() - Error =", err);
        res.status(500).json({
            error: "Error al crear el artículo",
            details: err.message
        });
    }
}

async function update(req, res) {
    try {
        const { id_article } = req.params;

        if (!id_article) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        const requestorUserId = req.headers['x-user-id'];
        const superAdmin = await isUserSuperAdmin(requestorUserId);
        if (!superAdmin && !await isArticleAuthor(id_article, requestorUserId)) {
            return res.status(403).json({ error: 'No tienes permiso para editar este artículo' });
        }
        const manages = !!superAdmin || await signsArticleFirst(id_article, requestorUserId);
        // The creator saving a draft by itself (utils/onlyDraft.js).
        if (!(await stillDraft(req, res, id_article))) return;

        const {
            title_article,
            subtitle_article,
            content_article,
            excerpt_article,
            author_id,
            author_name,
            authors,
            authors_were,
            project_id,
            cover_image_article,
            category_article,
            tags_article,
            related_article,
            joint_editorial,
            date_published,
            status_article,
            featured_article,
            active_article,
            is_premium,
            sections,
            translations_article,
            lang_article
        } = req.body;
        const subtitle = cleanSubtitle(subtitle_article);
        if (subtitle.error) return res.status(400).json({ error: subtitle.error, code: 'subtitle_too_long' });
        const tags = cleanTags(tags_article);
        if (tags.error) return res.status(400).json({ error: tags.error, code: 'bad_tags' });
        const related = await cleanRelated(related_article, id_article);
        if (related.error) return res.status(400).json({ error: related.error, code: 'bad_related' });
        const joint = cleanJoint(joint_editorial);
        if (joint.error) return res.status(400).json(joint);

        const updateData = {};
        if (joint.value !== undefined) updateData.joint_editorial = joint.value;
        if (title_article !== undefined) updateData.title_article = title_article;
        if (subtitle.value !== undefined) updateData.subtitle_article = subtitle.value;
        if (content_article !== undefined) updateData.content_article = content_article;
        if (excerpt_article !== undefined) updateData.excerpt_article = excerpt_article;
        if (author_id !== undefined) updateData.author_id = author_id;
        if (author_name !== undefined) updateData.author_name = author_name;
        if (authors !== undefined) updateData.authors = authors;
        if (project_id !== undefined) updateData.project_id = project_id || null;
        if (cover_image_article !== undefined) updateData.cover_image_article = cover_image_article;
        if (category_article !== undefined) updateData.category_article = category_article;
        if (tags.value !== undefined) updateData.tags_article = tags.value.length ? tags.value : null;
        if (related.value !== undefined) updateData.related_article = related.value;
        if (date_published !== undefined) updateData.date_published = date_published;
        if (status_article !== undefined) updateData.status_article = status_article;
        if (featured_article !== undefined) updateData.featured_article = featured_article;
        if (active_article !== undefined) updateData.active_article = active_article;
        if (is_premium !== undefined) updateData.is_premium = is_premium;
        if (sections !== undefined) updateData.sections = sections;
        if (lang_article !== undefined) updateData.lang_article = cleanLang(lang_article);
        if (translations_article !== undefined) updateData.translations_article = normalizeTranslations('article', translations_article, updateData.lang_article ?? null);

        // The older author_id / author_name only follow the list of authors
        // (utils/articleAuthors.js): nobody is credited without being asked.
        // A co-author doesn't take the article out of the magazine.
        delete updateData.author_id;
        delete updateData.author_name;
        if (!manages) delete updateData.active_article;

        // Editorials (utils/editorialReview.js): once in review or published,
        // an article doesn't become one, nor stops being one. Editing ANY
        // article in review or published sends it (back) to review — except
        // the president's changes to a published one, and a super admin's to
        // their own editorial (utils/review.js).
        const current = await magazine_article_model.findByPk(id_article, { attributes: ['id_article', 'category_article', 'status_article', 'author_id', 'joint_editorial_id'] });
        if (!current) return res.status(404).json({ error: 'Artículo no encontrado' });
        const wasEditorial = isAnyEditorial(current);
        const willBeEditorial = category_article !== undefined ? isAnyEditorial(category_article) : wasEditorial;
        if (wasEditorial !== willBeEditorial && current.status_article !== 'draft') {
            return res.status(400).json({ error: 'Una editorial en revisión o publicada no puede cambiar de tipo', code: 'editorial_locked' });
        }
        if (willBeEditorial) {
            editorialFields(updateData);
            // A joint one: one text per person, and only a draft moves.
            const signer = manages && Array.isArray(authors) && authors.length ? Number(authors[0]?.user_id ?? authors[0]) : current.author_id;
            if (joint.value !== undefined || signer !== current.author_id) {
                const refused = await jointRefusal(joint.value, signer, current);
                if (refused) return res.status(400).json(refused);
            }
        }

        const callerUser = await getRequestUser(req);
        const { error, code, data, success } = await magazineArticleController.update(id_article, updateData, roleSnapshot(callerUser), { manages, were: Array.isArray(authors_were) ? authors_were : null });

        if (error) {
            return res.status(400).json({ error, code });
        }

        // send_to_review: the president asks for the review of their change.
        const reviewed = await reopenAfterEdit('article', id_article, callerUser, { review: req.body?.send_to_review === true });
        if (reviewed?.reopened) {
            const fresh = await magazine_article_model.findByPk(id_article, { attributes: ['status_article', 'date_published'] });
            Object.assign(data, { status_article: fresh.status_article, date_published: fresh.date_published });
            return res.json({ error, data, success, review: reviewed });
        }

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - update() - Error =", err);
        res.status(500).json({
            error: "Error al actualizar el artículo",
            details: err.message
        });
    }
}

async function removeById(req, res) {
    try {
        const { id_article } = req.params;

        if (!id_article) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        const requestorUserId = req.headers['x-user-id'];
        const superAdmin = await isUserSuperAdmin(requestorUserId);
        if (!superAdmin && !await isArticleAuthor(id_article, requestorUserId)) {
            return res.status(403).json({ error: 'No tienes permiso para eliminar este artículo' });
        }
        if (!superAdmin && !await signsArticleFirst(id_article, requestorUserId)) {
            return res.status(403).json({ error: NOT_FIRST, code: 'not_first_author' });
        }

        const { error, data, message } = await magazineArticleController.removeById(id_article);

        if (error) {
            return res.status(400).json({ error });
        }

        res.json({ data, message, error });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - removeById() - Error =", err);
        res.status(500).json({
            error: "Error al eliminar el artículo",
            details: err.message
        });
    }
}

// Someone who signs it with others takes their own name off: they don't see it
// any more unless it's published (a super admin still does). If they signed it
// first, the next one does now. What was in review or published goes (back) to
// review, as with any other change (utils/review.js).
async function stopSigning(req, res) {
    try {
        const id_article = positiveId(req.params.id_article);
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
        const article = id_article && await magazine_article_model.findByPk(id_article, { attributes: ['id_article', 'active_article'] });
        if (!article || !article.active_article) return res.status(404).json({ error: 'Artículo no encontrado' });
        if (!(await articleAuthorIds(id_article)).includes(user.id_user)) {
            return res.status(403).json({ error: 'No firmas esta publicación', code: 'not_owner' });
        }
        const { removed } = await setArticleAuthors(id_article, (signing) => signing.filter((id) => id !== user.id_user));
        if (!removed.includes(user.id_user)) {
            return res.status(400).json({ error: 'Nadie más firma esta publicación: si no la quieres, elimínala', code: 'only_author' });
        }
        await forgetAuthorNotices(id_article, [user.id_user]);
        const review = await reopenAfterEdit('article', id_article, user);
        const fresh = await magazine_article_model.findByPk(id_article, { attributes: ['id_article', 'status_article'] });
        res.json({ error: null, success: 'Ya no firmas esta publicación', data: fresh, review });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - stopSigning() - Error =", err);
        res.status(500).json({ error: "Error al actualizar el artículo" });
    }
}

// Before the cover is received (the upload names and replaces files on
// disk): a real article id and someone who may change that article.
async function mayUploadCover(req, res) {
    const id = positiveId(req.headers['x-article-id']);
    if (!id) {
        res.status(400).json({ error: 'El ID del artículo es obligatorio' });
        return null;
    }
    const user = await ownArticleOnly(req, res, id);
    if (!user || !(await stillDraft(req, res, id))) return null;
    return user;
}

async function uploadCoverImage(req, res) {
    try {
        const articleId = req.headers['x-article-id'];

        if (!articleId) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }
        if (!(await ownArticleOnly(req, res, articleId))) return;

        if (!req.file) {
            return res.status(400).json({
                error: 'No se ha subido ningún archivo'
            });
        }

        // Extract relative path from the full file path
        const filePath = req.file.path;
        const backendIndex = filePath.indexOf('back-end');

        if (backendIndex === -1) {
            console.error('No se encontró back-end en la ruta:', filePath);
            return res.status(500).json({
                error: 'Estructura de ruta de archivo inválida'
            });
        }

        // Get path starting from 'uploads' (served by express.static)
        const uploadsIndex = filePath.indexOf('uploads', backendIndex);
        if (uploadsIndex === -1) {
            console.error('No se encontró uploads en la ruta:', filePath);
            return res.status(500).json({
                error: 'Estructura de ruta de archivo inválida'
            });
        }

        const relativePath = filePath.substring(uploadsIndex).replace(/\\/g, '/');

        console.log('Subiendo imagen de portada - Construcción de ruta:', {
            fullPath: filePath,
            relativePath: relativePath,
            filename: req.file.filename
        });

        const { error, data, message } = await magazineArticleController.uploadCoverImage(articleId, relativePath);

        if (error) {
            return res.status(500).json({ error });
        }
        // A new cover of an article in review or published: back to review.
        await reopenAfterEdit('article', articleId, await getRequestUser(req));

        res.json({ error: null, data, message });
    } catch (err) {
        console.error('Error al subir imagen de portada:', err);
        res.status(500).json({
            error: 'Error al subir la imagen de portada',
            details: err.message
        });
    }
}

async function removeCoverImage(req, res) {
    try {
        const { id_article } = req.params;
        if (id_article && !(await ownArticleOnly(req, res, id_article))) return;

        if (!id_article) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        const { error, data, message } = await magazineArticleController.removeCoverImage(id_article);

        if (error) {
            return res.status(400).json({ error });
        }
        await reopenAfterEdit('article', id_article, await getRequestUser(req));

        res.json({ error: null, data, message });
    } catch (err) {
        console.error('Error al eliminar imagen de portada:', err);
        res.status(500).json({
            error: 'Error al eliminar la imagen de portada',
            details: err.message
        });
    }
}

async function deactivate(req, res) {
    try {
        const { id_article } = req.params;
        if (id_article && !(await requireOwnerOrSuperAdmin(req, res, (user) => signsArticleFirst(id_article, user.id_user), NOT_FIRST))) return;

        if (!id_article) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        const { error, data, message } = await magazineArticleController.deactivate(id_article);

        if (error) {
            return res.status(400).json({ error });
        }

        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - deactivate() - Error =", err);
        res.status(500).json({
            error: "Error al desactivar el artículo",
            details: err.message
        });
    }
}

async function trackView(req, res) {
    try {
        const { id_article } = req.params;

        if (!id_article) {
            return res.status(400).json({ error: 'El ID del artículo es obligatorio' });
        }

        const { error, success, view_count_article } = await magazineArticleController.trackView(id_article);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error: null, success, view_count_article });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - trackView() - Error =", err);
        res.status(500).json({ error: "Error al registrar visita", details: err.message });
    }
}

async function getEditors(req, res) {
    try {
        const caller = roleSnapshot(await getRequestUser(req));
        const { error, data } = await magazineArticleController.getEditors({ withInvited: caller.isSuperAdmin });

        if (error) {
            return res.status(500).json({ error });
        }

        res.json({ error: null, data });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getEditors() - Error =", err);
        res.status(500).json({
            error: "Error al obtener editores",
            details: err.message
        });
    }
}

// ─── Invitations to sign an article (utils/articleAuthors.js) ───
// Adding someone in the creator (`authors`, on create / update) already sends
// them one; this asks a single person, and is an edit like that one.
async function inviteCoAuthor(req, res) {
    try {
        const article_id = positiveId(req.body?.article_id);
        const invitee_user_id = positiveId(req.body?.invitee_user_id);
        if (!article_id || !invitee_user_id) return res.status(400).json({ error: 'Se requieren article_id e invitee_user_id' });
        const user = await ownArticleOnly(req, res, article_id);
        if (!user) return;
        if (invitee_user_id === user.id_user) return res.status(400).json({ error: 'No puedes invitarte a ti mismo' });
        const invitee = await user_model.findByPk(invitee_user_id);
        if (!roleSnapshot(invitee).canCreateContent) {
            return res.status(400).json({ error: 'Solo se puede invitar a usuarios con rol de editor o admin' });
        }
        if (await isArticleAuthor(article_id, invitee_user_id)) return res.status(400).json({ error: 'Este editor ya es autor del artículo' });
        if (await isInvitedToSign(article_id, invitee_user_id)) return res.status(400).json({ error: 'Ya existe una invitación pendiente para este editor' });
        await inviteToSign(article_id, [invitee_user_id], user.id_user);
        await reopenAfterEdit('article', article_id, user);
        res.json({ error: null, success: `Invitación enviada a ${invitee.name_user}` });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - inviteCoAuthor() - Error =", err);
        res.status(500).json({ error: "Error al enviar la invitación" });
    }
}

// Taken back before it's answered: by whoever sent it, whoever signs the
// article first or a super admin.
async function cancelCoAuthorInvitation(req, res) {
    try {
        const article_id = positiveId(req.body?.article_id);
        const invitee_user_id = positiveId(req.body?.invitee_user_id);
        if (!article_id || !invitee_user_id) return res.status(400).json({ error: 'Se requieren article_id e invitee_user_id' });
        const invitation = await article_author_invitation_model.findOne({ where: { article_id, invitee_user_id, status: 'pending' } });
        const user = await requireOwnerOrSuperAdmin(req, res, async (u) => (
            await signsArticleFirst(article_id, u.id_user)
            || (invitation?.inviter_user_id === u.id_user && await isArticleAuthor(article_id, u.id_user))
        ), 'Solo quien la envió, quien firma en primer lugar o un super admin puede retirar esta invitación');
        if (!user) return;
        if (!invitation || !await cancelInvitation(article_id, invitee_user_id)) {
            return res.status(404).json({ error: 'Esta persona no tiene ninguna invitación pendiente', code: 'not_pending' });
        }
        res.json({ error: null, success: 'Invitación retirada' });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - cancelCoAuthorInvitation() - Error =", err);
        res.status(500).json({ error: "Error al retirar la invitación" });
    }
}

// The bell's: what they've been asked to sign and haven't answered.
async function getPendingInvitations(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(401).json({ error: 'Autenticación requerida' });
        res.set('Cache-Control', 'no-store');
        const invitations = await article_author_invitation_model.findAll({
            where: { invitee_user_id: user.id_user, status: 'pending' },
            attributes: ['id', 'article_id', 'updated_at'],
            include: [
                {
                    model: magazine_article_model, as: 'article', required: true,
                    where: { active_article: true }, attributes: ['id_article', 'title_article', 'status_article']
                },
                { model: user_model, as: 'inviter', attributes: ['id_user', 'name_user'] }
            ],
            order: [['updated_at', 'DESC']]
        });
        res.json({ error: null, data: invitations });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - getPendingInvitations() - Error =", err);
        res.status(500).json({ error: "Error al obtener invitaciones" });
    }
}

async function respondToInvitation(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(401).json({ error: 'Autenticación requerida' });
        const { response } = req.body || {};
        if (!['accepted', 'rejected'].includes(response)) {
            return res.status(400).json({ error: 'La respuesta debe ser "accepted" o "rejected"' });
        }
        const id = positiveId(req.params.id);
        const invitation = id && await article_author_invitation_model.findByPk(id);
        const article = invitation && await magazine_article_model.findByPk(invitation.article_id, { attributes: ['id_article', 'active_article'] });
        if (!article?.active_article) return res.status(404).json({ error: 'Invitación no encontrada', code: 'gone' });
        if (invitation.invitee_user_id !== user.id_user) return res.status(403).json({ error: 'No tienes permiso para responder esta invitación' });
        const accept = response === 'accepted';
        if (invitation.status !== 'pending' || !await answerInvitation(invitation, accept)) {
            return res.status(400).json({ error: 'Esta invitación ya fue respondida', code: 'gone' });
        }
        res.json({
            error: null,
            success: accept ? 'Ya firmas esta publicación: puedes editarla' : 'No firmarás esta publicación',
            data: { id_article: article.id_article }
        });
    } catch (err) {
        console.error("-> magazine_article_api_controller.js - respondToInvitation() - Error =", err);
        res.status(500).json({ error: "Error al responder la invitación" });
    }
}

// ============================================================
// Editorial approval workflow (Permissions C)
// ============================================================

async function submitForApproval(req, res) {
    try {
        const { id_article } = req.params;
        if (!id_article) return res.status(400).json({ error: 'El ID del artículo es obligatorio' });

        const callerUser = await getRequestUser(req);
        if (!callerUser) return res.status(401).json({ error: 'Autenticación requerida' });

        // { review: true }: the president asks for the others' review.
        const result = await magazineArticleController.submitForApproval(id_article, roleSnapshot(callerUser), callerUser, { review: req.body?.review === true });
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> submitForApproval API - Error =', err);
        res.status(500).json({ error: 'Error al enviar el artículo para aprobación', details: err.message });
    }
}

async function revertToDraft(req, res) {
    try {
        const { id_article } = req.params;
        if (!id_article) return res.status(400).json({ error: 'El ID del artículo es obligatorio' });

        const callerUser = await getRequestUser(req);
        if (!callerUser) return res.status(401).json({ error: 'Autenticación requerida' });

        const result = await magazineArticleController.revertToDraft(id_article, roleSnapshot(callerUser));
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> revertToDraft API - Error =', err);
        res.status(500).json({ error: 'Error al pasar el artículo a borrador', details: err.message });
    }
}

async function approveArticle(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return; // requireSuperAdmin already wrote 403
        const { id_article } = req.params;
        if (!id_article) return res.status(400).json({ error: 'El ID del artículo es obligatorio' });
        // Optional: the sections the approver settled on (else the requested ones).
        // This super admin's approval (utils/review.js); { now: true }: the
        // president publishes it without waiting for the rest.
        const result = await magazineArticleController.approveArticle(id_article, req.body?.sections, admin, { now: req.body?.now === true });
        if (result.code === 'president_only') return res.status(403).json(result);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> approveArticle API - Error =', err);
        res.status(500).json({ error: 'Error al aprobar el artículo', details: err.message });
    }
}

// Super-admin: set an article's approved sections (approve, change or reject
// what its author requested).
async function setSections(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const { id_article } = req.params;
        if (!id_article) return res.status(400).json({ error: 'El ID del artículo es obligatorio' });
        const result = await magazineArticleController.setSections(id_article, req.body?.sections);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> setSections API - Error =', err);
        res.status(500).json({ error: 'Error al actualizar las secciones', details: err.message });
    }
}

async function rejectArticle(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const { id_article } = req.params;
        if (!id_article) return res.status(400).json({ error: 'El ID del artículo es obligatorio' });
        const result = await magazineArticleController.rejectArticle(id_article, req.body?.reason);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> rejectArticle API - Error =', err);
        res.status(500).json({ error: 'Error al rechazar el artículo', details: err.message });
    }
}

async function getPending(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const result = await magazineArticleController.getPending(admin.id_user);
        res.json({ error: null, ...result });
    } catch (err) {
        console.error('-> getPending API - Error =', err);
        res.status(500).json({ error: 'Error al obtener artículos pendientes', details: err.message });
    }
}

export default {
    getAll,
    getById,
    getByCategory,
    getRelated,
    getJointTexts,
    getFeatured,
    create,
    update,
    removeById,
    stopSigning,
    mayUploadCover,
    uploadCoverImage,
    removeCoverImage,
    deactivate,
    getEditors,
    trackView,
    inviteCoAuthor,
    cancelCoAuthorInvitation,
    getPendingInvitations,
    respondToInvitation,
    submitForApproval,
    revertToDraft,
    approveArticle,
    rejectArticle,
    getPending,
    setSections,
    getHero,
    setHeroOrder,
    setHeroFeatured,
    setHeroExhibition
};
