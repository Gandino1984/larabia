// back-end/controllers/article_blocks/article_blocks_api_controller.js
import articleBlocksController from "./article_blocks_controller.js";
import article_block_model from "../../models/article_block_model.js";
import multer from 'multer';
import { requireOwnerOrSuperAdmin, requireCreator, roleSnapshot, positiveId } from "../../utils/authHelper.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import user_model from "../../models/user_model.js";
import { canReadArticle } from "../magazine_article/magazine_article_controller.js";
import { isAnyEditorial, EDITORIAL_BLOCKS } from "../../utils/editorialReview.js";
import { reopenAfterEdit } from "../../utils/review.js";
import { stillDraft } from "../../utils/onlyDraft.js";

// An editorial has text, image and multimedia blocks only
// (utils/editorialReview.js): true when this block type can't go in it.
async function notForEditorial(articleId, blockType) {
    if (blockType === undefined || EDITORIAL_BLOCKS.includes(blockType)) return false;
    const article = await magazine_article_model.findByPk(articleId, { attributes: ['category_article'] });
    return isAnyEditorial(article);
}
const EDITORIAL_BLOCK_ERROR = { error: 'Una editorial solo puede tener bloques de texto, imagen o multimedia', code: 'editorial_block' };
import { isArticleAuthor } from "../../utils/ownership.js";

// A block is changed only by a super admin or an author of its article (sends the 403).
const ownArticleOnly = (req, res, articleId) =>
    requireOwnerOrSuperAdmin(req, res, (user) => isArticleAuthor(articleId, user.id_user));
const articleOfBlock = async (id_block) => (await article_block_model.findByPk(id_block, { attributes: ['article_id'] }))?.article_id;

// The blocks ARE the article: only whoever may open it reads them (a draft or
// one in review: its authors and super admins). The front-end sends no
// `x-user-id` on these reads, so who it is comes from the signed session
// (middleware/sessionAuth.js).
async function mayReadArticle(req, articleId) {
    const id = positiveId(articleId);
    const article = id && await magazine_article_model.findByPk(id);
    if (!article) return false;
    const user = req.sessionUserId ? await user_model.findByPk(req.sessionUserId) : null;
    return canReadArticle(article, roleSnapshot(user));
}

// Configure multer for memory storage with 50MB limit for large comic panels
const storage = multer.memoryStorage();
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit for large horizontal images
    }
});

async function getBlocksByArticleId(req, res) {
    try {
        const { article_id } = req.params;

        if (!article_id) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        // The same answer whether it's a draft or it doesn't exist.
        if (!(await mayReadArticle(req, article_id))) {
            return res.status(404).json({ error: 'Artículo no disponible' });
        }

        const { error, data } = await articleBlocksController.getBlocksByArticleId(article_id);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - getBlocksByArticleId() - Error =", err);
        res.status(500).json({
            error: "Error al obtener bloques del artículo",
            details: err.message
        });
    }
}

async function getById(req, res) {
    try {
        const { id_block } = req.params;

        if (!id_block) {
            return res.status(400).json({
                error: 'El ID del bloque es obligatorio'
            });
        }

        if (!(await mayReadArticle(req, await articleOfBlock(id_block)))) {
            return res.status(404).json({ error: 'Bloque no encontrado' });
        }

        const { error, data } = await articleBlocksController.getById(id_block);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - getById() - Error =", err);
        res.status(500).json({
            error: "Error al obtener bloque",
            details: err.message
        });
    }
}

async function create(req, res) {
    try {
        const blockData = req.body;
        const user = await ownArticleOnly(req, res, blockData?.article_id);
        if (!user) return;
        if (!(await stillDraft(req, res, blockData.article_id))) return;
        if (await notForEditorial(blockData.article_id, blockData.block_type ?? 'text')) return res.status(400).json(EDITORIAL_BLOCK_ERROR);

        const { error, data } = await articleBlocksController.create(blockData);

        if (error) {
            return res.status(400).json({ error });
        }
        // An article in review or published: back to review (utils/review.js).
        await reopenAfterEdit('article', blockData.article_id, user);

        res.status(201).json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - create() - Error =", err);
        res.status(500).json({
            error: "Error al crear bloque",
            details: err.message
        });
    }
}

async function update(req, res) {
    try {
        const { id_block } = req.params;
        // A block stays in its article (moving it would write into someone else's).
        const { article_id: _ignored, id_block: _id, ...blockData } = req.body || {};

        if (!id_block) {
            return res.status(400).json({
                error: 'El ID del bloque es obligatorio'
            });
        }
        const articleId = await articleOfBlock(id_block);
        if (!articleId) return res.status(404).json({ error: 'Bloque no encontrado' });
        const user = await ownArticleOnly(req, res, articleId);
        if (!user) return;
        if (!(await stillDraft(req, res, articleId))) return;
        if (await notForEditorial(articleId, blockData.block_type)) return res.status(400).json(EDITORIAL_BLOCK_ERROR);

        const { error, data } = await articleBlocksController.update(id_block, blockData);

        if (error) {
            return res.status(400).json({ error });
        }
        await reopenAfterEdit('article', articleId, user);

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - update() - Error =", err);
        res.status(500).json({
            error: "Error al actualizar bloque",
            details: err.message
        });
    }
}

async function deleteBlock(req, res) {
    try {
        const { id_block } = req.params;

        if (!id_block) {
            return res.status(400).json({
                error: 'El ID del bloque es obligatorio'
            });
        }
        const articleId = await articleOfBlock(id_block);
        if (!articleId) return res.status(404).json({ error: 'Bloque no encontrado' });
        const user = await ownArticleOnly(req, res, articleId);
        if (!user) return;
        if (!(await stillDraft(req, res, articleId))) return;

        const { error, data } = await articleBlocksController.deleteBlock(id_block);

        if (error) {
            return res.status(404).json({ error });
        }
        await reopenAfterEdit('article', articleId, user);

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - deleteBlock() - Error =", err);
        res.status(500).json({
            error: "Error al eliminar bloque",
            details: err.message
        });
    }
}

async function reorderBlocks(req, res) {
    try {
        const { article_id } = req.params;
        const { blocks } = req.body; // Array of { id_block, block_order }

        if (!article_id) {
            return res.status(400).json({
                error: 'El ID del artículo es obligatorio'
            });
        }

        if (!Array.isArray(blocks)) {
            return res.status(400).json({
                error: 'Se requiere un array de bloques con sus nuevos órdenes'
            });
        }
        const user = await ownArticleOnly(req, res, article_id);
        if (!user) return;
        if (!(await stillDraft(req, res, article_id))) return;

        const { error, data } = await articleBlocksController.reorderBlocks(article_id, blocks);

        if (error) {
            return res.status(400).json({ error });
        }
        await reopenAfterEdit('article', article_id, user);

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - reorderBlocks() - Error =", err);
        res.status(500).json({
            error: "Error al reordenar bloques",
            details: err.message
        });
    }
}

async function uploadImage(req, res) {
    try {
        if (!(await requireCreator(req, res))) return;
        if (!req.file) {
            return res.status(400).json({
                error: 'No se proporcionó ningún archivo'
            });
        }

        const { error, data } = await articleBlocksController.uploadBlockImage(req.file);

        if (error) {
            return res.status(400).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - uploadImage() - Error =", err);
        res.status(500).json({
            error: "Error al subir imagen",
            details: err.message
        });
    }
}

async function uploadAudio(req, res) {
    try {
        if (!(await requireCreator(req, res))) return;
        if (!req.file) {
            return res.status(400).json({
                error: 'No se proporcionó ningún archivo de audio'
            });
        }

        const { error, data } = await articleBlocksController.uploadPanelAudio(req.file);

        if (error) {
            return res.status(400).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> article_blocks_api_controller.js - uploadAudio() - Error =", err);
        res.status(500).json({
            error: "Error al subir audio",
            details: err.message
        });
    }
}

export default {
    getBlocksByArticleId,
    getById,
    create,
    update,
    deleteBlock,
    reorderBlocks,
    uploadImage,
    uploadAudio,
    uploadMiddleware: upload.single('image'),
    audioUploadMiddleware: upload.single('audio')
};
