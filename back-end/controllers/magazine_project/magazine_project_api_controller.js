// back-end/controllers/magazine_project/magazine_project_api_controller.js
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import magazineProjectController from "./magazine_project_controller.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin, requireOwnerOrSuperAdmin, requireCreator, positiveId } from "../../utils/authHelper.js";
import { reopenAfterEdit } from "../../utils/review.js";
import { isPrivateUploadPath } from "../open_space/proposal_store.js";
import { isProjectAuthor, signsIt } from "../../utils/ownership.js";
import { cleanSubtitle } from "../../utils/subtitle.js";

// Only a super admin or one of its authors changes a project (sends the 403).
const ownProjectOnly = (req, res, projectId) =>
    requireOwnerOrSuperAdmin(req, res, (user) => isProjectAuthor(projectId, user.id_user));
import { normalizeTranslations, cleanLang } from "../../utils/translations.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// uploads dir lives at back-end/uploads (this file is back-end/controllers/magazine_project/*)
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads");

async function getAll(req, res) {
    try {
        const { status, type, format, featured } = req.query;

        const filters = {};
        if (status) filters.status = status;
        if (type) filters.type = type;
        if (format) filters.format = format;
        if (featured !== undefined) filters.featured = featured === 'true';

        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineProjectController.getAll(filters, roleSnapshot(callerUser));
        res.json({ error, data });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - getAll() - Error =", err);
        res.status(500).json({
            error: "Error al obtener los proyectos",
            details: err.message
        });
    }
}

async function getById(req, res) {
    try {
        const { id_project } = req.params;

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }

        const callerUser = await getRequestUser(req);
        const { error, data } = await magazineProjectController.getById(id_project, roleSnapshot(callerUser));

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - getById() - Error =", err);
        res.status(500).json({
            error: "Error al obtener el proyecto",
            details: err.message
        });
    }
}

async function getByType(req, res) {
    try {
        const { type } = req.params;

        if (!type) {
            return res.status(400).json({
                error: 'El tipo es obligatorio'
            });
        }

        const { error, data, message } = await magazineProjectController.getByType(type);
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - getByType() - Error =", err);
        res.status(500).json({
            error: "Error al obtener proyectos por tipo",
            details: err.message
        });
    }
}

async function getByFormat(req, res) {
    try {
        const { format } = req.params;

        if (!format) {
            return res.status(400).json({
                error: 'El formato es obligatorio'
            });
        }

        const { error, data, message } = await magazineProjectController.getByFormat(format);
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - getByFormat() - Error =", err);
        res.status(500).json({
            error: "Error al obtener proyectos por formato",
            details: err.message
        });
    }
}

async function getFeatured(req, res) {
    try {
        const { error, data, message } = await magazineProjectController.getFeatured();
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - getFeatured() - Error =", err);
        res.status(500).json({
            error: "Error al obtener proyectos destacados",
            details: err.message
        });
    }
}

async function create(req, res) {
    try {
        const {
            title_project,
            subtitle_project,
            description_project,
            author_id,
            author_name,
            cover_image_project,
            type_project,
            format_project,
            date_published,
            status_project,
            featured_project,
            authors,
            sections,
            translations_project,
            lang_project
        } = req.body;

        const subtitle = cleanSubtitle(subtitle_project);
        if (subtitle.error) return res.status(400).json({ error: subtitle.error, code: 'subtitle_too_long' });

        if (!title_project) {
            return res.status(400).json({
                error: 'El título es obligatorio',
                missingFields: {
                    title_project: !title_project
                }
            });
        }

        // Convert empty strings to null for ENUM fields
        const normalizeString = (str) => {
            if (!str || typeof str !== 'string' || str.trim() === '') return null;
            return str;
        };

        const projectData = {
            title_project,
            subtitle_project: subtitle.value ?? null,
            description_project: description_project || null,
            author_id: author_id || null,
            author_name: author_name || null,
            cover_image_project: cover_image_project || null,
            type_project: normalizeString(type_project),
            format_project: normalizeString(format_project),
            date_published: date_published || null,
            status_project: status_project || 'draft',
            featured_project: featured_project || false,
            // Multi-author support: forward the collaborators array so co-authors
            // are persisted in project_authors (not just the primary author_id).
            authors: Array.isArray(authors) ? authors : undefined,
            // Magazine sections (the controller decides approved vs requested).
            sections,
            // Title / description in other languages (utils/translations.js).
            translations_project: normalizeTranslations('project', translations_project, cleanLang(lang_project)) ?? null,
            lang_project: cleanLang(lang_project)
        };

        // The magazine team creates; outside super admins (who publish on
        // others' behalf), only projects they sign themselves.
        const callerUser = await requireCreator(req, res);
        if (!callerUser) return;
        if (!roleSnapshot(callerUser).isSuperAdmin && !signsIt(projectData, callerUser.id_user)) {
            return res.status(403).json({ error: 'Solo puedes crear publicaciones que firmes tú', code: 'not_owner' });
        }
        const { error, data, success } = await magazineProjectController.create(projectData, roleSnapshot(callerUser));

        if (error) {
            return res.status(400).json({ error, details: data });
        }

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - create() - Error =", err);
        res.status(500).json({
            error: "Error al crear el proyecto",
            details: err.message
        });
    }
}

async function update(req, res) {
    try {
        const { id_project } = req.params;

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }
        if (!(await ownProjectOnly(req, res, id_project))) return;

        const {
            title_project,
            subtitle_project,
            description_project,
            author_id,
            author_name,
            cover_image_project,
            type_project,
            format_project,
            date_published,
            status_project,
            featured_project,
            authors,
            sections,
            translations_project,
            lang_project
        } = req.body;

        // Convert empty strings to null for ENUM fields
        const normalizeString = (str) => {
            if (!str || typeof str !== 'string' || str.trim() === '') return null;
            return str;
        };

        const subtitle = cleanSubtitle(subtitle_project);
        if (subtitle.error) return res.status(400).json({ error: subtitle.error, code: 'subtitle_too_long' });

        const projectData = {};
        if (title_project !== undefined) projectData.title_project = title_project;
        if (subtitle.value !== undefined) projectData.subtitle_project = subtitle.value;
        if (description_project !== undefined) projectData.description_project = description_project;
        if (author_id !== undefined) projectData.author_id = author_id;
        if (author_name !== undefined) projectData.author_name = author_name;
        if (cover_image_project !== undefined) projectData.cover_image_project = cover_image_project;
        if (type_project !== undefined) projectData.type_project = normalizeString(type_project);
        if (format_project !== undefined) projectData.format_project = normalizeString(format_project);
        if (date_published !== undefined) projectData.date_published = date_published;
        if (status_project !== undefined) projectData.status_project = status_project;
        if (featured_project !== undefined) projectData.featured_project = featured_project;
        // Sync collaborators when provided (controller replaces project_authors).
        if (authors !== undefined) projectData.authors = authors;
        if (sections !== undefined) projectData.sections = sections;
        if (lang_project !== undefined) projectData.lang_project = cleanLang(lang_project);
        if (translations_project !== undefined) projectData.translations_project = normalizeTranslations('project', translations_project, projectData.lang_project ?? null);

        const callerUser = await getRequestUser(req);
        const { error, data, success } = await magazineProjectController.update(id_project, projectData, roleSnapshot(callerUser));

        if (error) {
            return res.status(400).json({ error });
        }

        // In review or published: back to review — except the president's
        // changes to a published one (utils/review.js).
        const reviewed = await reopenAfterEdit('project', id_project, callerUser, { review: req.body?.send_to_review === true });
        if (reviewed?.reopened && data) data.status_project = 'pending_approval';

        res.json({ error, data, success, ...(reviewed?.reopened ? { review: reviewed } : {}) });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - update() - Error =", err);
        res.status(500).json({
            error: "Error al actualizar el proyecto",
            details: err.message
        });
    }
}

async function remove(req, res) {
    try {
        const { id_project } = req.params;

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }

        // Only a super admin or one of the project's authors may delete it.
        const callerUser = await getRequestUser(req);
        const ctx = roleSnapshot(callerUser);
        if (!ctx.isAuthenticated) {
            return res.status(401).json({ error: 'Autenticación requerida' });
        }
        if (!ctx.isSuperAdmin && !(await magazineProjectController.isProjectAuthor(id_project, ctx.userId))) {
            return res.status(403).json({ error: 'No tienes permiso para eliminar este proyecto' });
        }

        const { error, data, message } = await magazineProjectController.removeById(id_project);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - remove() - Error =", err);
        res.status(500).json({
            error: "Error al eliminar el proyecto",
            details: err.message
        });
    }
}

// Before the cover is received (the upload names and replaces files on
// disk): a real project id and someone who may change that project.
async function mayUploadCover(req, res) {
    const id = positiveId(req.headers['x-project-id']);
    if (!id) {
        res.status(400).json({ error: 'El ID del proyecto es obligatorio' });
        return null;
    }
    return ownProjectOnly(req, res, id);
}

async function uploadCoverImage(req, res) {
    try {
        // The id arrives via the x-project-id header (same as the upload
        // middleware reads); keep req.params as a fallback for any callers that
        // pass it in the path.
        const id_project = req.params.id_project || req.headers['x-project-id'];

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }
        if (!(await ownProjectOnly(req, res, id_project))) return;

        if (!req.file) {
            return res.status(400).json({
                error: 'No se proporcionó ninguna imagen'
            });
        }

        const imagePath = `assets/images/magazine/projects/${req.file.filename}`;

        const { error, data, message } = await magazineProjectController.uploadCoverImage(id_project, imagePath);

        if (error) {
            return res.status(400).json({ error });
        }
        await reopenAfterEdit('project', id_project, await getRequestUser(req));

        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - uploadCoverImage() - Error =", err);
        res.status(500).json({
            error: "Error al subir la imagen",
            details: err.message
        });
    }
}

async function removeCoverImage(req, res) {
    try {
        const { id_project } = req.params;
        if (id_project && !(await ownProjectOnly(req, res, id_project))) return;

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }

        const { error, data, message } = await magazineProjectController.removeCoverImage(id_project);

        if (error) {
            return res.status(400).json({ error });
        }
        await reopenAfterEdit('project', id_project, await getRequestUser(req));

        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - removeCoverImage() - Error =", err);
        res.status(500).json({
            error: "Error al eliminar la imagen",
            details: err.message
        });
    }
}

async function deactivate(req, res) {
    try {
        const { id_project } = req.params;
        if (id_project && !(await ownProjectOnly(req, res, id_project))) return;

        if (!id_project) {
            return res.status(400).json({
                error: 'El ID del proyecto es obligatorio'
            });
        }

        const { error, data, message } = await magazineProjectController.deactivate(id_project);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data, message });
    } catch (err) {
        console.error("-> magazine_project_api_controller.js - deactivate() - Error =", err);
        res.status(500).json({
            error: "Error al desactivar el proyecto",
            details: err.message
        });
    }
}

// ============================================================
// Editorial approval workflow
// ============================================================

async function submitForApproval(req, res) {
    try {
        const { id_project } = req.params;
        if (!id_project) return res.status(400).json({ error: 'El ID del proyecto es obligatorio' });

        const callerUser = await getRequestUser(req);
        if (!callerUser) return res.status(401).json({ error: 'Autenticación requerida' });

        // { review: true }: the president asks for the others' review.
        const result = await magazineProjectController.submitForApproval(id_project, roleSnapshot(callerUser), callerUser, { review: req.body?.review === true });
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> submitForApproval API - Error =', err);
        res.status(500).json({ error: 'Error al enviar el proyecto para aprobación', details: err.message });
    }
}

async function approveProject(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return; // requireSuperAdmin already wrote 403
        const { id_project } = req.params;
        if (!id_project) return res.status(400).json({ error: 'El ID del proyecto es obligatorio' });
        // Optional: the sections the approver settled on (else the requested ones).
        // This super admin's approval (utils/review.js); { now: true }: the
        // president publishes it without waiting for the rest.
        const result = await magazineProjectController.approveProject(id_project, req.body?.sections, admin, { now: req.body?.now === true });
        if (result.code === 'president_only') return res.status(403).json(result);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> approveProject API - Error =', err);
        res.status(500).json({ error: 'Error al aprobar el proyecto', details: err.message });
    }
}

// Super-admin: set a project's approved sections (approve, change or reject
// what its author requested).
async function setSections(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const { id_project } = req.params;
        if (!id_project) return res.status(400).json({ error: 'El ID del proyecto es obligatorio' });
        const result = await magazineProjectController.setSections(id_project, req.body?.sections);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> setSections API - Error =', err);
        res.status(500).json({ error: 'Error al actualizar las secciones', details: err.message });
    }
}

async function rejectProject(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const { id_project } = req.params;
        if (!id_project) return res.status(400).json({ error: 'El ID del proyecto es obligatorio' });
        const result = await magazineProjectController.rejectProject(id_project, req.body?.reason);
        if (result.error) return res.status(400).json(result);
        res.json(result);
    } catch (err) {
        console.error('-> rejectProject API - Error =', err);
        res.status(500).json({ error: 'Error al rechazar el proyecto', details: err.message });
    }
}

async function getPending(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const result = await magazineProjectController.getPending(admin.id_user);
        res.json({ error: null, ...result });
    } catch (err) {
        console.error('-> getPending API - Error =', err);
        res.status(500).json({ error: 'Error al obtener proyectos pendientes', details: err.message });
    }
}

// Editors / admins / super admins: list a project's downloadable files (of what
// they can read: other people's drafts, only super admins).
async function getProjectFiles(req, res) {
    try {
        const { id_project } = req.params;
        if (!id_project) {
            return res.status(400).json({ error: 'El ID del proyecto es obligatorio' });
        }
        const callerUser = await getRequestUser(req);
        const ctx = roleSnapshot(callerUser);
        if (!ctx.isAuthenticated) {
            return res.status(401).json({ error: 'Autenticación requerida' });
        }
        if (!ctx.canCreateContent) {
            return res.status(403).json({ error: 'No tienes permiso para descargar los archivos del proyecto' });
        }
        const { error, data } = await magazineProjectController.buildFilesManifest(id_project, ctx);
        if (error) return res.status(404).json({ error });
        res.json({ error: null, data });
    } catch (err) {
        console.error('-> getProjectFiles API - Error =', err);
        res.status(500).json({ error: 'Error al obtener los archivos del proyecto', details: err.message });
    }
}

// Stream an uploaded project file as an attachment (forces a download even
// cross-origin). Only what's already public via /uploads: never the private
// files (Espacio abierto proposals, works sent to open calls), and never
// outside the uploads folder.
async function downloadFile(req, res) {
    try {
        const rel = String(req.query.path || '');
        const name = String(req.query.name || 'archivo').replace(/[^\w.\-]+/g, '_') || 'archivo';
        let sub = rel.replace(/^\/+/, '');
        if (sub.toLowerCase().startsWith('uploads/')) sub = sub.slice('uploads/'.length);
        const resolved = path.resolve(UPLOADS_DIR, sub);
        if (resolved !== UPLOADS_DIR && !resolved.startsWith(UPLOADS_DIR + path.sep)) {
            return res.status(400).json({ error: 'Ruta no válida' });
        }
        const inside = path.relative(UPLOADS_DIR, resolved).split(path.sep).join('/');
        if (isPrivateUploadPath('/' + inside)) return res.status(404).json({ error: 'Archivo no encontrado' });
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
            return res.status(404).json({ error: 'Archivo no encontrado' });
        }
        return res.download(resolved, name);
    } catch (err) {
        console.error('-> downloadFile API - Error =', err);
        res.status(500).json({ error: 'Error al descargar el archivo', details: err.message });
    }
}

export default {
    getAll,
    getById,
    getByType,
    getByFormat,
    getFeatured,
    create,
    update,
    remove,
    mayUploadCover,
    uploadCoverImage,
    removeCoverImage,
    deactivate,
    submitForApproval,
    approveProject,
    rejectProject,
    getPending,
    setSections,
    getProjectFiles,
    downloadFile
};
