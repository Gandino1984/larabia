// back-end/controllers/magazine_project/magazine_project_controller.js
import magazine_project_model from "../../models/magazine_project_model.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import article_block_model from "../../models/article_block_model.js";
import user_model from "../../models/user_model.js";
import project_author_model from "../../models/project_author_model.js";
import { Op } from "sequelize";
import mysql from 'mysql2/promise';
import { normalizeSections, sectionsUpdate, sectionsOnApproval } from '../../utils/sections.js';
import * as review from '../../utils/review.js';
import { parsePodcast } from '../podcast/podcast_store.js';
import { canReadArticle } from '../magazine_article/magazine_article_controller.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Create a mysql2 connection pool
// Note: charset is set per-connection via SET NAMES to ensure UTF-8
const pool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: parseInt(process.env.MYSQL_PORT || '3306', 10), // same as config/sequelize.js
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    connectionLimit: 10,
    waitForConnections: true,
    queueLimit: 0
});

// Helper function to escape and quote SQL values
function escapeSQLValue(value) {
    if (value === null || value === undefined) {
        return 'NULL';
    }
    if (typeof value === 'boolean') {
        return value ? 'true' : 'false';
    }
    if (typeof value === 'number') {
        return value.toString();
    }
    if (value instanceof Date) {
        return `'${value.toISOString().slice(0, 19).replace('T', ' ')}'`;
    }
    // For strings, escape single quotes and wrap in quotes
    const escaped = String(value).replace(/'/g, "''");
    return `'${escaped}'`;
}

function validateProjectData(projectData) {
    const errors = [];

    if (!projectData.title_project) {
        errors.push("El título es obligatorio");
    } else if (projectData.title_project.length > 255) {
        errors.push("El título no puede exceder 255 caracteres");
    }

    return {
        isValid: errors.length === 0,
        errors
    };
}

async function loadProjectAuthors(projectId) {
    const rows = await project_author_model.findAll({
        where: { project_id: projectId },
        include: [{
            model: user_model,
            as: 'user',
            attributes: ['id_user', 'name_user', 'image_user']
        }],
        order: [['author_order', 'ASC']]
    });
    return rows.map(pa => ({
        id_user: pa.user.id_user,
        name_user: pa.user.name_user,
        image_user: pa.user.image_user,
        author_order: pa.author_order
    }));
}

const EMPTY_ROLE_CTX = Object.freeze({
    userId: null,
    isEditor: false,
    isAdmin: false,
    isSuperAdmin: false,
    isPremiumReader: false,
    canPublishDirectly: false
});

// Collect the ids of projects the given user authors (junction table + legacy author_id).
async function loadOwnProjectIds(userId) {
    if (!userId) return [];
    const [junction, legacy] = await Promise.all([
        project_author_model.findAll({ where: { user_id: userId }, attributes: ['project_id'] }),
        magazine_project_model.findAll({ where: { author_id: userId }, attributes: ['id_project'] })
    ]);
    const ids = new Set(junction.map((r) => r.project_id));
    for (const p of legacy) ids.add(p.id_project);
    return [...ids];
}

/**
 * WHERE clause for project-list queries, mirroring the article rules:
 *   - super_admin: every active project (optional ?status= filter honored).
 *   - admin / editor: published projects + their own drafts/pending.
 *   - everyone else: only published.
 */
async function buildProjectVisibilityWhere(roleCtx, requestedStatus) {
    const ctx = roleCtx || EMPTY_ROLE_CTX;
    const where = { active_project: true };

    if (ctx.isSuperAdmin) {
        if (requestedStatus && requestedStatus !== 'all') {
            where.status_project = requestedStatus;
        }
        return where;
    }

    if ((ctx.isAdmin || ctx.isEditor) && ctx.userId) {
        const myProjectIds = await loadOwnProjectIds(ctx.userId);
        where[Op.or] = [
            { status_project: 'published' },
            ...(myProjectIds.length > 0
                ? [{ id_project: myProjectIds, status_project: ['draft', 'pending_approval'] }]
                : [])
        ];
        return where;
    }

    where.status_project = 'published';
    return where;
}

// Whether the given user authors this project (junction table or legacy author_id).
async function isProjectAuthor(id_project, userId) {
    if (!userId) return false;
    const project = await magazine_project_model.findByPk(id_project, { attributes: ['id_project', 'author_id'] });
    if (!project) return false;
    if (project.author_id && project.author_id === userId) return true;
    const row = await project_author_model.findOne({ where: { project_id: id_project, user_id: userId } });
    return !!row;
}

// Whether the caller may see a single project (used by getById).
async function canReadProject(project, roleCtx) {
    const ctx = roleCtx || EMPTY_ROLE_CTX;
    if (!project || !project.active_project) return false;
    if (ctx.isSuperAdmin) return true;
    if (project.status_project === 'published') return true;

    // Unpublished: only a listed author (or legacy author) may preview it.
    if (!ctx.userId) return false;
    if (project.author_id && project.author_id === ctx.userId) return true;
    const isAuthor = !!(await project_author_model.findOne({
        where: { project_id: project.id_project, user_id: ctx.userId }
    }));
    return isAuthor;
}

async function getAll(filters = {}, roleCtx = EMPTY_ROLE_CTX) {
    try {
        // Role-aware visibility: super admins (optionally filtered by ?status=),
        // authors see their own drafts/pending, everyone else only published.
        const whereClause = await buildProjectVisibilityWhere(roleCtx, filters.status);

        // Apply type filter
        if (filters.type) {
            whereClause.type_project = filters.type;
        }

        // Apply format filter
        if (filters.format) {
            whereClause.format_project = filters.format;
        }

        // Apply featured filter
        if (filters.featured !== undefined) {
            whereClause.featured_project = filters.featured;
        }

        const projects = await magazine_project_model.findAll({
            where: whereClause,
            order: [['date_published', 'DESC']]
        });

        if (!projects || projects.length === 0) {
            return { error: "No hay proyectos disponibles", data: [] };
        }

        // Add author details and article count
        const projectsWithDetails = [];
        for (const project of projects) {
            const authors = await loadProjectAuthors(project.id_project);

            // Count articles in this project
            const articleCount = await magazine_article_model.count({
                where: {
                    project_id: project.id_project,
                    status_article: 'published',
                    active_article: true
                }
            });

            projectsWithDetails.push({
                ...project.toJSON(),
                authors,
                article_count: articleCount
            });
        }

        console.log("-> magazine_project_controller.js - getAll() - Proyectos encontrados =", projectsWithDetails.length);

        return { data: projectsWithDetails };
    } catch (err) {
        console.error("-> magazine_project_controller.js - getAll() - Error =", err);
        return { error: "Error al obtener proyectos" };
    }
}

async function getById(id_project, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        if (!(await canReadProject(project, roleCtx))) {
            // Opaque message: don't reveal whether it's unpublished or nonexistent.
            return { error: "Proyecto no disponible" };
        }

        // Only count public views — not an author previewing their own draft.
        if (project.status_project === 'published') {
            await project.update({
                view_count_project: project.view_count_project + 1
            });
        }

        // Get authors
        const authors = await loadProjectAuthors(id_project);

        // Get articles in this project
        const articles = await magazine_article_model.findAll({
            where: {
                project_id: id_project,
                status_article: 'published',
                active_article: true
            },
            order: [['date_published', 'DESC']]
        });

        const projectWithDetails = {
            ...project.toJSON(),
            authors,
            articles: articles.map(article => ({
                id_article: article.id_article,
                title_article: article.title_article,
                excerpt_article: article.excerpt_article,
                cover_image_article: article.cover_image_article,
                date_published: article.date_published
            })),
            article_count: articles.length
        };

        return { data: projectWithDetails };
    } catch (err) {
        console.error("-> magazine_project_controller.js - getById() - Error =", err);
        return { error: "Error al obtener el proyecto" };
    }
}

async function getByType(type) {
    try {
        if (!type) {
            return { error: "El tipo es obligatorio" };
        }

        const projects = await magazine_project_model.findAll({
            where: {
                type_project: type,
                status_project: 'published',
                active_project: true
            },
            order: [['date_published', 'DESC']]
        });

        if (!projects || projects.length === 0) {
            return { data: [], message: "No hay proyectos de este tipo" };
        }

        const projectsWithDetails = [];
        for (const project of projects) {
            const authors = await loadProjectAuthors(project.id_project);

            const articleCount = await magazine_article_model.count({
                where: {
                    project_id: project.id_project,
                    status_article: 'published',
                    active_article: true
                }
            });

            projectsWithDetails.push({
                ...project.toJSON(),
                authors,
                article_count: articleCount
            });
        }

        return { data: projectsWithDetails };
    } catch (err) {
        console.error("-> magazine_project_controller.js - getByType() - Error =", err);
        return { error: "Error al obtener proyectos por tipo" };
    }
}

async function getByFormat(format) {
    try {
        if (!format) {
            return { error: "El formato es obligatorio" };
        }

        const projects = await magazine_project_model.findAll({
            where: {
                format_project: format,
                status_project: 'published',
                active_project: true
            },
            order: [['date_published', 'DESC']]
        });

        if (!projects || projects.length === 0) {
            return { data: [], message: "No hay proyectos con este formato" };
        }

        const projectsWithDetails = [];
        for (const project of projects) {
            const authors = await loadProjectAuthors(project.id_project);

            const articleCount = await magazine_article_model.count({
                where: {
                    project_id: project.id_project,
                    status_article: 'published',
                    active_article: true
                }
            });

            projectsWithDetails.push({
                ...project.toJSON(),
                authors,
                article_count: articleCount
            });
        }

        return { data: projectsWithDetails };
    } catch (err) {
        console.error("-> magazine_project_controller.js - getByFormat() - Error =", err);
        return { error: "Error al obtener proyectos por formato" };
    }
}

async function getFeatured() {
    try {
        const projects = await magazine_project_model.findAll({
            where: {
                featured_project: true,
                status_project: 'published',
                active_project: true
            },
            order: [['date_published', 'DESC']],
            limit: 5
        });

        if (!projects || projects.length === 0) {
            return { data: [], message: "No hay proyectos destacados" };
        }

        const projectsWithDetails = [];
        for (const project of projects) {
            const authors = await loadProjectAuthors(project.id_project);

            const articleCount = await magazine_article_model.count({
                where: {
                    project_id: project.id_project,
                    status_article: 'published',
                    active_article: true
                }
            });

            projectsWithDetails.push({
                ...project.toJSON(),
                authors,
                article_count: articleCount
            });
        }

        return { data: projectsWithDetails };
    } catch (err) {
        console.error("-> magazine_project_controller.js - getFeatured() - Error =", err);
        return { error: "Error al obtener proyectos destacados" };
    }
}

async function create(projectData, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const validation = validateProjectData(projectData);
        if (!validation.isValid) {
            return {
                error: "Validación fallida",
                details: validation.errors
            };
        }

        // Validate author if provided
        if (projectData.author_id) {
            const author = await user_model.findByPk(projectData.author_id);
            if (!author) {
                return { error: "El autor especificado no existe" };
            }
        }

        // Only super admins publish directly; everyone else creates a draft
        // and must go through /submit-for-approval.
        if (!roleCtx.canPublishDirectly && projectData.status_project === 'published') {
            projectData.status_project = 'draft';
        }

        // If status is 'published', set publish date
        if (projectData.status_project === 'published' && !projectData.date_published) {
            projectData.date_published = new Date();
        }

        // Use mysql2 directly with proper UTF-8 charset to bypass encoding issues
        const now = new Date();

        console.log("📝 Creating project with values:", {
            title: projectData.title_project,
            type: projectData.type_project,
            format: projectData.format_project
        });

        // Check Unicode normalization and byte representation
        if (projectData.type_project) {
            console.log("🔍 type_project analysis:");
            console.log("  - String:", projectData.type_project);
            console.log("  - Length:", projectData.type_project.length);
            console.log("  - Bytes (hex):", Buffer.from(projectData.type_project, 'utf8').toString('hex'));
            console.log("  - NFC form:", projectData.type_project.normalize('NFC'));
            console.log("  - NFD form:", projectData.type_project.normalize('NFD'));
        }
        if (projectData.format_project) {
            console.log("🔍 format_project analysis:");
            console.log("  - String:", projectData.format_project);
            console.log("  - Length:", projectData.format_project.length);
            console.log("  - Bytes (hex):", Buffer.from(projectData.format_project, 'utf8').toString('hex'));
            console.log("  - NFC form:", projectData.format_project.normalize('NFC'));
            console.log("  - NFD form:", projectData.format_project.normalize('NFD'));
        }

        // Get a connection and set charset explicitly to match table collation
        const connection = await pool.getConnection();
        let result;
        try {
            // Set charset and collation to match the table (utf8mb4_unicode_ci)
            await connection.query("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");

            // Build query with direct value interpolation to avoid prepared statement encoding issues
            const queryWithValues = `
                INSERT INTO magazine_projects (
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
                    view_count_project,
                    active_project,
                    created_at,
                    updated_at
                ) VALUES (
                    ${escapeSQLValue(projectData.title_project)},
                    ${escapeSQLValue(projectData.subtitle_project || null)},
                    ${escapeSQLValue(projectData.description_project || null)},
                    ${escapeSQLValue(projectData.author_id || null)},
                    ${escapeSQLValue(projectData.author_name || null)},
                    ${escapeSQLValue(projectData.cover_image_project || null)},
                    ${escapeSQLValue(projectData.type_project || null)},
                    ${escapeSQLValue(projectData.format_project || null)},
                    ${escapeSQLValue(projectData.date_published || null)},
                    ${escapeSQLValue(projectData.status_project || 'draft')},
                    ${escapeSQLValue(projectData.featured_project || false)},
                    ${escapeSQLValue(0)},
                    ${escapeSQLValue(true)},
                    ${escapeSQLValue(now)},
                    ${escapeSQLValue(now)}
                )
            `;

            console.log("🔤 Executing query:", queryWithValues);

            // Use query() instead of execute() to avoid prepared statement encoding issues
            [result] = await connection.query(queryWithValues);
        } finally {
            connection.release();
        }

        // Fetch the created project
        const project = await magazine_project_model.findByPk(result.insertId);

        // Insert authors into junction table
        const authorsToInsert = projectData.authors && projectData.authors.length > 0
            ? projectData.authors
            : (projectData.author_id ? [{ user_id: projectData.author_id }] : []);

        if (authorsToInsert.length > 0) {
            const now2 = new Date();
            const authorRecords = authorsToInsert.map((a, index) => ({
                project_id: project.id_project,
                user_id: a.user_id || a.id_user,
                author_order: a.author_order !== undefined ? a.author_order : index,
                created_at: now2,
                updated_at: now2
            }));
            await project_author_model.bulkCreate(authorRecords, { ignoreDuplicates: true });
        }

        // Magazine sections: approved at once for super admins, a request
        // for everyone else (utils/sections.js).
        const sectionFields = sectionsUpdate('project', projectData.sections, null, roleCtx);
        // Title / description in other languages (utils/translations.js).
        if (projectData.translations_project !== undefined) sectionFields.translations_project = projectData.translations_project;
        if (projectData.lang_project !== undefined) sectionFields.lang_project = projectData.lang_project;
        if (Object.keys(sectionFields).length) await project.update(sectionFields);

        console.log("✅ Proyecto creado:", {
            id_project: project.id_project,
            title: project.title_project,
            status: project.status_project
        });

        return {
            success: project.status_project === 'published'
                ? "Proyecto creado y publicado exitosamente"
                : "Proyecto guardado como borrador",
            data: project
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - create() - Error =", err);
        return { error: "Error al crear el proyecto" };
    }
}

async function update(id_project, projectData, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        // Validate title length if provided
        if (projectData.title_project && projectData.title_project.length > 255) {
            return { error: "El título no puede exceder 255 caracteres" };
        }

        // Status transitions are super-admin-only through the direct update path;
        // authors/admins move status via /submit-for-approval and the approve/reject
        // endpoints. Drop any status they try to set here.
        if (!roleCtx.canPublishDirectly && projectData.status_project !== undefined) {
            delete projectData.status_project;
        }

        // If changing status to published, set publish date
        if (projectData.status_project === 'published' && project.status_project === 'draft' && !projectData.date_published) {
            projectData.date_published = new Date();
        }

        // Build dynamic UPDATE query using mysql2 directly
        const updateFields = [];
        const values = [];

        if (projectData.title_project !== undefined) {
            updateFields.push('title_project = ?');
            values.push(projectData.title_project);
        }
        if (projectData.subtitle_project !== undefined) {
            updateFields.push('subtitle_project = ?');
            values.push(projectData.subtitle_project);
        }
        if (projectData.description_project !== undefined) {
            updateFields.push('description_project = ?');
            values.push(projectData.description_project);
        }
        if (projectData.author_id !== undefined) {
            updateFields.push('author_id = ?');
            values.push(projectData.author_id);
        }
        if (projectData.author_name !== undefined) {
            updateFields.push('author_name = ?');
            values.push(projectData.author_name);
        }
        if (projectData.cover_image_project !== undefined) {
            updateFields.push('cover_image_project = ?');
            values.push(projectData.cover_image_project);
        }
        if (projectData.type_project !== undefined) {
            updateFields.push('type_project = ?');
            values.push(projectData.type_project);
        }
        if (projectData.format_project !== undefined) {
            updateFields.push('format_project = ?');
            values.push(projectData.format_project);
        }
        if (projectData.date_published !== undefined) {
            updateFields.push('date_published = ?');
            values.push(projectData.date_published);
        }
        if (projectData.status_project !== undefined) {
            updateFields.push('status_project = ?');
            values.push(projectData.status_project);
        }
        if (projectData.featured_project !== undefined) {
            updateFields.push('featured_project = ?');
            values.push(projectData.featured_project);
        }

        // Always update updated_at
        updateFields.push('updated_at = ?');
        values.push(new Date());

        // Add id_project for WHERE clause
        values.push(id_project);

        const query = `
            UPDATE magazine_projects
            SET ${updateFields.join(', ')}
            WHERE id_project = ?
        `;

        // Get a connection and set charset explicitly to match table collation
        const connection = await pool.getConnection();
        try {
            // Set charset and collation to match the table (utf8mb4_unicode_ci)
            await connection.query("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");

            // Execute the UPDATE
            await connection.execute(query, values);
        } finally {
            connection.release();
        }

        // Magazine sections: approved at once for super admins, a request
        // (the approved ones stay) for everyone else.
        const sectionFields = sectionsUpdate('project', projectData.sections, project.sections_project, roleCtx);
        if (projectData.translations_project !== undefined) sectionFields.translations_project = projectData.translations_project;
        if (projectData.lang_project !== undefined) sectionFields.lang_project = projectData.lang_project;
        if (Object.keys(sectionFields).length) {
            await magazine_project_model.update(sectionFields, { where: { id_project } });
        }

        const updatedProject = await magazine_project_model.findByPk(id_project);

        // Sync authors in junction table if provided
        if (projectData.authors !== undefined) {
            await project_author_model.destroy({ where: { project_id: id_project } });
            if (projectData.authors.length > 0) {
                const now2 = new Date();
                const authorRecords = projectData.authors.map((a, index) => ({
                    project_id: id_project,
                    user_id: a.user_id || a.id_user,
                    author_order: a.author_order !== undefined ? a.author_order : index,
                    created_at: now2,
                    updated_at: now2
                }));
                await project_author_model.bulkCreate(authorRecords, { ignoreDuplicates: true });
            }
        }

        return {
            data: updatedProject,
            success: "Proyecto actualizado exitosamente"
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - update() - Error =", err);
        return { error: "Error al actualizar el proyecto" };
    }
}

async function removeById(id_project) {
    try {
        if (!id_project) {
            return { error: "ID del proyecto no proporcionado" };
        }

        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        console.log("🗑️ Eliminando proyecto:", {
            id: project.id_project,
            title: project.title_project,
            hasImage: !!project.cover_image_project
        });

        const backendDir = path.resolve(__dirname, '..', '..');

        // Import article_block_model dynamically to avoid circular dependency
        const { default: article_block_model } = await import("../../models/article_block_model.js");

        // Fetch all articles and their blocks before cascade deletion
        const articles = await magazine_article_model.findAll({
            where: { project_id: id_project },
            include: [{
                model: article_block_model,
                as: 'blocks',
                required: false
            }]
        });

        console.log(`📄 Encontrados ${articles.length} artículos en el proyecto`);

        // Clean up all article cover images and block images
        let totalImagesDeleted = 0;
        for (const article of articles) {
            // Delete article cover image
            if (article.cover_image_article) {
                const imagePath = path.join(backendDir, article.cover_image_article);
                if (fs.existsSync(imagePath)) {
                    try {
                        fs.unlinkSync(imagePath);
                        totalImagesDeleted++;
                        console.log(`✅ Imagen de artículo eliminada: ${article.cover_image_article}`);
                    } catch (err) {
                        console.error(`❌ Error al eliminar imagen de artículo:`, err);
                    }
                }
            }

            // Delete block images
            if (article.blocks && article.blocks.length > 0) {
                for (const block of article.blocks) {
                    if (block.image_url) {
                        // Handle both relative paths and full URLs
                        let relativePath = block.image_url;
                        if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
                            try {
                                const url = new URL(relativePath);
                                relativePath = url.pathname.substring(1); // Remove leading /
                            } catch (e) {
                                console.error("Error parsing URL:", e);
                            }
                        }

                        const imagePath = path.join(backendDir, relativePath);
                        if (fs.existsSync(imagePath)) {
                            try {
                                fs.unlinkSync(imagePath);
                                totalImagesDeleted++;
                                console.log(`✅ Imagen de bloque eliminada: ${relativePath}`);
                            } catch (err) {
                                console.error(`❌ Error al eliminar imagen de bloque:`, err);
                            }
                        }
                    }
                }
            }
        }

        console.log(`🖼️ Total de imágenes de artículos/bloques eliminadas: ${totalImagesDeleted}`);

        // Delete project cover image
        if (project.cover_image_project) {
            const imagePath = path.join(backendDir, project.cover_image_project);

            if (fs.existsSync(imagePath)) {
                try {
                    fs.unlinkSync(imagePath);
                    console.log("✅ Imagen de portada del proyecto eliminada");
                } catch (err) {
                    console.error("❌ Error al eliminar imagen de portada:", err);
                }
            }
        }

        // Delete project (cascade will delete articles and blocks automatically)
        await project.destroy();
        console.log("✅ Proyecto eliminado de la base de datos (CASCADE: artículos y bloques también eliminados)");

        return {
            data: id_project,
            message: `Proyecto eliminado exitosamente (${articles.length} artículos y ${totalImagesDeleted} imágenes eliminadas)`
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - removeById() - Error =", err);
        return { error: "Error al eliminar el proyecto" };
    }
}

async function uploadCoverImage(id_project, imagePath) {
    try {
        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        // Delete old cover image if exists — but NOT when the new path is the
        // same as the old one. Covers use a deterministic name (project_N.webp),
        // so old === new on every replacement; deleting it here would remove the
        // file we just uploaded and leave a dangling DB path (404).
        if (project.cover_image_project && project.cover_image_project !== imagePath) {
            const backendDir = path.resolve(__dirname, '..', '..');
            const oldImagePath = path.join(backendDir, project.cover_image_project);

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
            id_project,
            imagePath
        });

        await project.update({ cover_image_project: imagePath });

        return {
            data: {
                id_project: id_project,
                cover_image_project: imagePath
            },
            message: "Imagen de portada actualizada correctamente"
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - uploadCoverImage() - Error =", err);
        return { error: "Error al actualizar la imagen de portada" };
    }
}

async function removeCoverImage(id_project) {
    try {
        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        if (project.cover_image_project) {
            const backendDir = path.resolve(__dirname, '..', '..');
            const imagePath = path.join(backendDir, project.cover_image_project);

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

        await project.update({ cover_image_project: null });

        return {
            data: {
                id_project: id_project,
                cover_image_project: null
            },
            message: "Imagen de portada eliminada correctamente"
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - removeCoverImage() - Error =", err);
        return { error: "Error al eliminar la imagen de portada" };
    }
}

// Soft delete - set active_project to false
async function deactivate(id_project) {
    try {
        const project = await magazine_project_model.findByPk(id_project);

        if (!project) {
            return { error: "Proyecto no encontrado" };
        }

        await project.update({ active_project: false });

        return {
            data: project,
            message: "Proyecto desactivado exitosamente"
        };
    } catch (err) {
        console.error("-> magazine_project_controller.js - deactivate() - Error =", err);
        return { error: "Error al desactivar el proyecto" };
    }
}

// ============================================================
// Editorial approval workflow (mirrors magazine_article_controller)
// ============================================================

/**
 * Author/admin flow: move a draft project into the super-admin review queue.
 */
async function submitForApproval(id_project, roleCtx, user = null, { review: wantsReview = false } = {}) {
    try {
        const project = await magazine_project_model.findByPk(id_project);
        if (!project) return { error: 'Proyecto no encontrado' };

        const ctx = roleCtx || EMPTY_ROLE_CTX;
        const isAuthor = ctx.userId
            ? ((project.author_id && project.author_id === ctx.userId)
                || !!(await project_author_model.findOne({
                    where: { project_id: project.id_project, user_id: ctx.userId }
                })))
            : false;

        if (!isAuthor && !ctx.isSuperAdmin) {
            return { error: 'Solo el autor del proyecto o el super-administrador pueden enviarlo para aprobación' };
        }

        if (project.status_project !== 'draft') {
            return { error: `No se puede enviar para aprobación un proyecto en estado '${project.status_project}'` };
        }

        // Every super admin approves it (utils/review.js): a super admin
        // sending it approves it; the president publishes it at once.
        const { published } = await review.submit('project', project, user, null, { review: wantsReview });
        return {
            success: published ? 'Proyecto publicado' : 'Proyecto enviado a revisión: se publicará cuando lo aprueben todos los super admins',
            data: { id_project: project.id_project, status_project: project.status_project }
        };
    } catch (err) {
        console.error('-> submitForApproval() - Error =', err);
        return { error: 'Error al enviar el proyecto para aprobación' };
    }
}

/**
 * Super-admin flow: approve a pending project → published.
 */
async function approveProject(id_project, chosenSections, user = null, { now = false } = {}) {
    try {
        const project = await magazine_project_model.findByPk(id_project);
        if (!project) return { error: 'Proyecto no encontrado' };

        if (project.status_project !== 'pending_approval') {
            return { error: `Solo se pueden aprobar proyectos en estado 'pending_approval' (estado actual: ${project.status_project})` };
        }

        // This super admin's approval: published once they all have approved
        // it — or now, by the president («Publicar ya»). The sections: the
        // approver's choice, if they made one, else what was asked for.
        const extra = chosenSections !== undefined ? (item) => sectionsOnApproval('project', item, chosenSections) : null;
        const result = await review.approve('project', project, user, { now, extra });
        if (result.error) return { error: 'Solo la presidencia puede publicar sin esperar a los demás super admins', code: result.error };
        return {
            success: result.published ? 'Proyecto aprobado y publicado' : 'Proyecto aprobado: falta que lo aprueben los demás super admins',
            data: { id_project: project.id_project, status_project: project.status_project, published: result.published }
        };
    } catch (err) {
        console.error('-> approveProject() - Error =', err);
        return { error: 'Error al aprobar el proyecto' };
    }
}

/**
 * Super-admin flow: reject a pending project → draft, optionally with a reason.
 */
async function rejectProject(id_project, reason = null) {
    try {
        const project = await magazine_project_model.findByPk(id_project);
        if (!project) return { error: 'Proyecto no encontrado' };

        if (project.status_project !== 'pending_approval') {
            return { error: `Solo se pueden rechazar proyectos en estado 'pending_approval' (estado actual: ${project.status_project})` };
        }

        const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
        await review.returnItem('project', project, cleanReason);
        return {
            success: 'Proyecto devuelto al autor',
            data: { id_project: project.id_project, status_project: 'draft', rejection_reason: cleanReason }
        };
    } catch (err) {
        console.error('-> rejectProject() - Error =', err);
        return { error: 'Error al rechazar el proyecto' };
    }
}

/**
 * Super-admin flow: list every project currently awaiting approval.
 */
async function getPending(viewerId = null) {
    try {
        const projects = await magazine_project_model.findAll({
            where: { status_project: 'pending_approval', active_project: true },
            order: [['updated_at', 'DESC']]
        });
        // Published projects whose author asked to change their sections.
        const requests = await magazine_project_model.findAll({
            where: { status_project: 'published', active_project: true, sections_requested_project: { [Op.ne]: null } },
            order: [['updated_at', 'DESC']]
        });
        const withAuthors = async (list) => {
            const out = [];
            for (const project of list) {
                const authors = await loadProjectAuthors(project.id_project);
                out.push({ ...project.toJSON(), authors });
            }
            return out;
        };
        const sectionRequests = await withAuthors(requests);
        if (!projects || projects.length === 0) {
            return { data: [], sectionRequests, message: 'No hay proyectos pendientes' };
        }
        // Each with who has approved it (utils/review.js).
        return { data: await review.withReviewStates('project', await withAuthors(projects), viewerId), sectionRequests };
    } catch (err) {
        console.error('-> getPending() - Error =', err);
        return { error: 'Error al obtener proyectos pendientes' };
    }
}

/**
 * Super-admin flow: set the approved sections of a project (approve, change
 * or reject what its author requested). Settles any pending request.
 */
async function setSections(id_project, sections) {
    try {
        const project = await magazine_project_model.findByPk(id_project);
        if (!project) return { error: 'Proyecto no encontrado' };
        const value = normalizeSections(sections);
        await project.update({ sections_project: value.length ? value : null, sections_requested_project: null });
        return {
            success: 'Secciones actualizadas',
            data: { id_project: project.id_project, sections_project: project.sections_project }
        };
    } catch (err) {
        console.error('-> setSections() - Error =', err);
        return { error: 'Error al actualizar las secciones' };
    }
}

// Build the downloadable-files manifest for a project: its cover plus every
// article's cover, text and media blocks (images, audio, video embeds) — of
// the articles whoever asks can read: what's published and what they sign;
// everything, a super admin. Other people's drafts aren't there.
function slugify(s) {
    return (s || 'archivo')
        .toString()
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 60) || 'archivo';
}

async function buildFilesManifest(id_project, roleCtx = EMPTY_ROLE_CTX) {
    try {
        const project = await magazine_project_model.findByPk(id_project, {
            attributes: ['id_project', 'title_project', 'cover_image_project', 'status_project', 'active_project', 'author_id']
        });
        if (!(await canReadProject(project, roleCtx))) return { error: 'Proyecto no encontrado' };

        const inProject = await magazine_article_model.findAll({
            where: { project_id: id_project, active_article: true },
            attributes: ['id_article', 'status_article', 'active_article', 'is_premium']
        });
        const readable = [];
        for (const a of inProject) if (await canReadArticle(a, roleCtx)) readable.push(a.id_article);

        const articles = await magazine_article_model.findAll({
            where: { id_article: readable },
            attributes: ['id_article', 'title_article', 'cover_image_article', 'content_article'],
            include: [{ model: article_block_model, as: 'blocks' }],
            order: [
                ['id_article', 'ASC'],
                [{ model: article_block_model, as: 'blocks' }, 'block_order', 'ASC']
            ]
        });

        const files = [];
        const seen = new Set();
        // label: in Spanish (older fronts); `named` — label_key, title,
        // article_id: the front says it in the reader's language
        // (ProjectFilesPanel, project.files.item.<label_key>).
        const addFile = (type, label, rawPath, named = {}) => {
            if (!rawPath || typeof rawPath !== 'string') return;
            const value = rawPath.trim();
            if (!value) return;
            const external = /^https?:\/\//i.test(value);
            const norm = external ? value : value.replace(/^\/+/, '');
            const key = `${type}|${norm}`;
            if (seen.has(key)) return;
            seen.add(key);
            const filename = external ? value : decodeURIComponent(norm.split('/').pop() || 'archivo');
            files.push({ type, label, ...named, path: norm, filename, external });
        };

        if (project.cover_image_project) {
            addFile('image', 'Portada del proyecto', project.cover_image_project, { label_key: 'projectCover' });
        }

        for (const a of articles) {
            const atitle = a.title_article || `Artículo ${a.id_article}`;
            const named = (kind) => ({ label_key: kind, title: a.title_article || null, article_id: a.id_article });
            if (a.cover_image_article) addFile('image', `Portada · ${atitle}`, a.cover_image_article, named('cover'));
            if (a.content_article && a.content_article.trim()) {
                files.push({
                    type: 'text',
                    label: `Texto · ${atitle}`,
                    ...named('text'),
                    filename: `${slugify(atitle)}.txt`,
                    text: a.content_article
                });
            }
            for (const b of (a.blocks || [])) {
                if (b.image_url) addFile('image', `Imagen · ${atitle}`, b.image_url, named('image'));
                if (b.interaction_type === 'audio' && typeof b.interaction_data === 'string' && /\/?uploads\//i.test(b.interaction_data)) {
                    addFile('audio', `Audio · ${atitle}`, b.interaction_data, named('audio'));
                }
                const podcast = b.block_type === 'podcast' && parsePodcast(b.podcast_data);
                if (podcast?.audioId) addFile('audio', `Audio · ${atitle}`, `uploads/paisaje/audio/${podcast.audioId}.m4a`, named('audio'));
                if (b.iframe_url) addFile('video', `Vídeo · ${atitle}`, b.iframe_url, named('video'));
                if (b.block_type === 'text' && b.content && b.content.trim()) {
                    files.push({
                        type: 'text',
                        label: `Texto · ${atitle}`,
                        ...named('text'),
                        filename: `${slugify(atitle)}-bloque-${b.block_order ?? ''}.txt`,
                        text: b.content
                    });
                }
            }
        }

        return { data: { project: { id: project.id_project, title: project.title_project }, files } };
    } catch (err) {
        console.error('-> buildFilesManifest() - Error =', err);
        return { error: 'Error al obtener los archivos del proyecto' };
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
    removeById,
    uploadCoverImage,
    removeCoverImage,
    deactivate,
    submitForApproval,
    approveProject,
    rejectProject,
    getPending,
    setSections,
    isProjectAuthor,
    buildFilesManifest
};
