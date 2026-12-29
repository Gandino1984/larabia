// back-end/controllers/article_blocks/article_blocks_controller.js
import article_block_model from "../../models/article_block_model.js";
import magazine_article_model from "../../models/magazine_article_model.js";
import { Op } from "sequelize";
import { sanitizeSoundscape } from "../paisaje/paisaje_store.js";
import { parsePodcast, sanitizePodcast, sanitizeTranscript, withPodcasts } from "../podcast/podcast_store.js";
import { withPanelSizes } from "../../utils/imageSize.js";
import { normalizeTranslations } from "../../utils/translations.js";
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { optimizeImage } from '../../utils/imageOptimize.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

// Image blocks and comic panels: what sharp reads in them (AVIF is HEIF
// with AV1) → the stored extension. Anything else is refused.
const BLOCK_IMAGE_TYPES = { jpeg: 'jpeg', png: 'png', gif: 'gif', webp: 'webp' };
async function imageTypeOf(buffer) {
    try {
        const meta = await sharp(buffer, { limitInputPixels: false }).metadata();
        if (meta.format === 'heif') return meta.compression === 'av1' ? 'avif' : null;
        return BLOCK_IMAGE_TYPES[meta.format] || null;
    } catch {
        return null;
    }
}

// Audio of interactive panels: the extensions it may be stored with, and the
// one of each accepted type.
const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.webm', '.mp4'];
const AUDIO_EXT_OF = {
    'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/ogg': '.ogg', 'audio/webm': '.webm',
    'audio/aac': '.aac', 'audio/x-aac': '.aac', 'audio/aacp': '.aac', 'audio/vnd.dlna.adts': '.aac',
    'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'video/mp4': '.mp4'
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Callers send back the first error only: one message translates (i18n/messages.js).
// An http(s) address (anything else — javascript:, data:… — isn't).
function isWebUrl(value) {
    try {
        const url = new URL(String(value).trim());
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
}

function validateBlockData(blockData) {
    const errors = [];

    if (!blockData.article_id) {
        errors.push("El ID del artículo es obligatorio");
    }

    if (!blockData.block_type) {
        errors.push("El tipo de bloque es obligatorio");
    } else if (!['text', 'image', 'iframe', 'comic_panel', 'paisaje', 'podcast'].includes(blockData.block_type)) {
        errors.push("Tipo de bloque inválido. Debe ser 'text', 'image', 'iframe', 'comic_panel', 'paisaje' o 'podcast'");
    }

    if (blockData.block_type === 'podcast' && !blockData.podcast_data) {
        errors.push("Falta el audio del podcast");
    }

    if (blockData.block_type === 'paisaje' && !blockData.soundscape_data) {
        errors.push("El paisaje sonoro está incompleto");
    }

    // Validate based on block type
    if (blockData.block_type === 'text' && !blockData.content) {
        errors.push("El contenido de texto es obligatorio para bloques de texto");
    }

    if (blockData.block_type === 'image' && !blockData.image_url) {
        errors.push("La URL de la imagen es obligatoria para bloques de imagen");
    }

    if (blockData.block_type === 'comic_panel' && blockData.interaction_type !== 'iframe' && !blockData.image_url) {
        errors.push("La URL de la imagen es obligatoria para paneles de cómic");
    }
    if (blockData.block_type === 'comic_panel' && blockData.interaction_type === 'iframe' && !blockData.interaction_data) {
        errors.push("La URL del iframe es obligatoria para paneles de cómic de tipo iframe");
    }

    if (blockData.block_type === 'iframe' && !blockData.iframe_url) {
        errors.push("La URL del iframe es obligatoria para bloques de iframe");
    }

    // Embedded content and comic-panel links: only web addresses — a
    // «javascript:» one would run inside the reader's page (security review,
    // 2026-12-19; the front-end checks again when showing them).
    if (blockData.block_type === 'iframe' && blockData.iframe_url && !isWebUrl(blockData.iframe_url)) {
        errors.push("La dirección del contenido incrustado tiene que empezar por https://");
    }
    if (blockData.block_type === 'comic_panel' && ['iframe', 'link'].includes(blockData.interaction_type)
        && blockData.interaction_data && !isWebUrl(blockData.interaction_data)) {
        errors.push("La dirección del panel tiene que empezar por https://");
    }

    return {
        isValid: errors.length === 0,
        errors
    };
}

/**
 * Paisaje sonoro on a block (article format or comic panel): check the piece
 * and store its normalised JSON; the block's image_url becomes the piece's
 * reference image (previews, comic preload, cover fallback). Mutates
 * blockData; returns an error message or null.
 */
// ── Micro-perfiles: the person's web and Instagram, the audio's caption ──
const AUDIO_CAPTION_MAX = 300;

/**
 * Normalise them in place (only those present): the web gets https:// if it
 * has no scheme and must be an http(s) address; Instagram is kept as the user
 * name, whether written «@user», «user» or as a link to the profile; empty
 * ones are cleared. Returns the first problem, or null.
 */
function applyProfileFields(blockData) {
    if (blockData.profile_website !== undefined) {
        let web = String(blockData.profile_website || '').trim();
        if (web) {
            if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(web)) web = `https://${web}`;
            let url;
            try { url = new URL(web); } catch { url = null; }
            if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || web.length > 500) {
                return "La web no es una dirección válida";
            }
            web = url.href;
        }
        blockData.profile_website = web || null;
    }
    if (blockData.profile_instagram !== undefined) {
        let ig = String(blockData.profile_instagram || '').trim();
        if (ig) {
            const fromUrl = ig.match(/instagram\.com\/([^/?#]+)/i);
            ig = (fromUrl ? fromUrl[1] : ig).replace(/^@/, '');
            if (!/^[A-Za-z0-9._]{1,30}$/.test(ig)) return "El usuario de Instagram no es válido";
        }
        blockData.profile_instagram = ig || null;
    }
    if (blockData.audio_caption !== undefined) {
        const caption = String(blockData.audio_caption || '').trim();
        if (caption.length > AUDIO_CAPTION_MAX) return `El pie del audio es demasiado largo (máximo ${AUDIO_CAPTION_MAX} caracteres)`;
        blockData.audio_caption = caption || null;
    }
    return null;
}

function applySoundscape(blockData) {
    if (blockData.soundscape_data === undefined) return null;
    if (blockData.soundscape_data === null || blockData.soundscape_data === '') {
        blockData.soundscape_data = null;
        return null;
    }
    const { value, imageUrl, error } = sanitizeSoundscape(blockData.soundscape_data);
    if (error) return error;
    blockData.soundscape_data = value;
    blockData.image_url = imageUrl;
    return null;
}

/**
 * A podcast's block: its audio, number and transcript (podcast_store.js).
 * Another audio leaves the corrected transcript of the one before behind.
 * Mutates blockData; returns an error message or null.
 */
async function applyPodcast(blockData, before = null) {
    if ((blockData.block_type ?? before?.block_type) !== 'podcast') {
        delete blockData.podcast_data;
        delete blockData.podcast_transcript;
        return null;
    }
    if (blockData.podcast_data) {
        const { value, error } = await sanitizePodcast(blockData.podcast_data);
        if (error) return error;
        blockData.podcast_data = value;
        const audioBefore = parsePodcast(before?.podcast_data)?.audioId;
        if (audioBefore && audioBefore !== parsePodcast(value).audioId && blockData.podcast_transcript === undefined) {
            blockData.podcast_transcript = null;
        }
    }
    if (blockData.podcast_transcript !== undefined) {
        const { value, error } = sanitizeTranscript(blockData.podcast_transcript);
        if (error) return error;
        blockData.podcast_transcript = value;
    }
    return null;
}

// Get all blocks for a specific article, ordered by block_order
async function getBlocksByArticleId(article_id) {
    try {
        const blocks = await article_block_model.findAll({
            where: { article_id },
            order: [['block_order', 'ASC']]
        });

        console.log(`-> article_blocks_controller.js - getBlocksByArticleId() - Blocks found for article ${article_id}:`, blocks.length);

        return { data: await withPanelSizes(await withPodcasts(blocks)) };
    } catch (err) {
        console.error("-> article_blocks_controller.js - getBlocksByArticleId() - Error =", err);
        return { error: "Error al obtener bloques del artículo" };
    }
}

// Get a single block by ID
async function getById(id_block) {
    try {
        const block = await article_block_model.findByPk(id_block);

        if (!block) {
            return { error: "Bloque no encontrado" };
        }

        console.log("-> article_blocks_controller.js - getById() - Block found:", id_block);

        return { data: (await withPodcasts([block]))[0] };
    } catch (err) {
        console.error("-> article_blocks_controller.js - getById() - Error =", err);
        return { error: "Error al obtener bloque" };
    }
}

// Create a new block
async function create(blockData) {
    try {
        // Validate article exists
        const article = await magazine_article_model.findByPk(blockData.article_id);
        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        const soundscapeError = applySoundscape(blockData);
        if (soundscapeError) return { error: soundscapeError };
        const profileError = applyProfileFields(blockData);
        if (profileError) return { error: profileError };
        const podcastError = await applyPodcast(blockData);
        if (podcastError) return { error: podcastError };
        // Text / caption / alt in other languages.
        if (blockData.translations_block !== undefined) {
            blockData.translations_block = normalizeTranslations('block', blockData.translations_block, null);
        }

        // Validate block data
        const validation = validateBlockData(blockData);
        if (!validation.isValid) {
            return { error: validation.errors[0] };
        }

        // If no block_order specified, add to end
        if (blockData.block_order === undefined || blockData.block_order === null) {
            const maxOrder = await article_block_model.max('block_order', {
                where: { article_id: blockData.article_id }
            });
            blockData.block_order = (maxOrder || -1) + 1;
        }

        const newBlock = await article_block_model.create(blockData);

        console.log("-> article_blocks_controller.js - create() - Block created:", newBlock.id_block);

        return { data: (await withPodcasts([newBlock]))[0] };
    } catch (err) {
        console.error("-> article_blocks_controller.js - create() - Error =", err);
        return { error: "Error al crear bloque" };
    }
}

// Update an existing block
async function update(id_block, blockData) {
    try {
        const block = await article_block_model.findByPk(id_block);

        if (!block) {
            return { error: "Bloque no encontrado" };
        }

        const soundscapeError = applySoundscape(blockData);
        if (soundscapeError) return { error: soundscapeError };
        const profileError = applyProfileFields(blockData);
        if (profileError) return { error: profileError };
        const podcastError = await applyPodcast(blockData, block);
        if (podcastError) return { error: podcastError };
        if (blockData.translations_block !== undefined) {
            blockData.translations_block = normalizeTranslations('block', blockData.translations_block, null);
        }

        // Validate if provided
        if (blockData.block_type || blockData.content || blockData.image_url || blockData.iframe_url || blockData.soundscape_data
            || blockData.podcast_data !== undefined
            || blockData.interaction_data !== undefined || blockData.interaction_type !== undefined) {
            const dataToValidate = { ...block.toJSON(), ...blockData };
            const validation = validateBlockData(dataToValidate);
            if (!validation.isValid) {
                return { error: validation.errors[0] };
            }
        }

        await block.update(blockData);

        console.log("-> article_blocks_controller.js - update() - Block updated:", id_block);

        return { data: (await withPodcasts([block]))[0] };
    } catch (err) {
        console.error("-> article_blocks_controller.js - update() - Error =", err);
        return { error: "Error al actualizar bloque" };
    }
}

// Delete a block
async function deleteBlock(id_block) {
    try {
        const block = await article_block_model.findByPk(id_block);

        if (!block) {
            return { error: "Bloque no encontrado" };
        }

        const article_id = block.article_id;
        const deletedOrder = block.block_order;

        await block.destroy();

        // Reorder remaining blocks
        await article_block_model.decrement(
            'block_order',
            {
                by: 1,
                where: {
                    article_id: article_id,
                    block_order: { [Op.gt]: deletedOrder }
                }
            }
        );

        console.log("-> article_blocks_controller.js - deleteBlock() - Block deleted:", id_block);

        return { data: { message: "Bloque eliminado exitosamente" } };
    } catch (err) {
        console.error("-> article_blocks_controller.js - deleteBlock() - Error =", err);
        return { error: "Error al eliminar bloque" };
    }
}

// Reorder blocks - update multiple blocks' order at once
async function reorderBlocks(article_id, blockOrders) {
    try {
        // blockOrders should be an array of { id_block, block_order }
        const article = await magazine_article_model.findByPk(article_id);
        if (!article) {
            return { error: "Artículo no encontrado" };
        }

        for (const { id_block, block_order } of blockOrders) {
            await article_block_model.update(
                { block_order },
                { where: { id_block, article_id } }
            );
        }

        console.log("-> article_blocks_controller.js - reorderBlocks() - Blocks reordered for article:", article_id);

        return { data: { message: "Bloques reordenados exitosamente" } };
    } catch (err) {
        console.error("-> article_blocks_controller.js - reorderBlocks() - Error =", err);
        return { error: "Error al reordenar bloques" };
    }
}

// Upload image for image block
async function uploadBlockImage(file) {
    try {
        if (!file) {
            return { error: "No se proporcionó ningún archivo" };
        }

        // What it really is, read from its contents (not the name nor the
        // type the browser sent): the stored file's extension comes from
        // here, so it can never be a page or a script.
        const realType = await imageTypeOf(file.buffer);
        if (!realType) {
            return { error: "Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, GIF, WEBP, AVIF)" };
        }

        const uploadDir = path.join(__dirname, '../../uploads/article_blocks');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        // Every still image (JPEG, PNG, WebP, AVIF — comic panels and image
        // blocks, up to 20 MB) is stored optimised: the `block` profile of
        // utils/imageOptimize.js (2560 px on the short side, WebP quality 88;
        // a strip longer than WebP allows → a mozjpeg JPEG at full size; a
        // light WebP / AVIF already the right size is kept). A GIF is kept as
        // it comes (it may move).
        const originalFormat = realType.toUpperCase();
        const originalSize = file.buffer.length;
        let finalFileName;
        let wasConverted = false;
        let finalSize = originalSize;

        if (realType !== 'gif') {
            let out;
            try {
                out = await optimizeImage(file.buffer, 'block');
            } catch (err) {
                console.error('-> Image optimisation failed:', err.message);
                return { error: /pixel limit/i.test(err.message)
                    ? 'La imagen tiene demasiados píxeles para convertirla a WebP: redúcela un poco'
                    : 'No se pudo convertir la imagen a WebP' };
            }
            finalFileName = `block_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${out.ext}`;
            fs.writeFileSync(path.join(uploadDir, finalFileName), out.data);
            wasConverted = !out.kept;
            finalSize = out.data.length;
            console.log(`-> block image: ${originalFormat} ${out.originalWidth}x${out.originalHeight} ${Math.round(originalSize / 1024)}KB → ${out.format} ${out.width}x${out.height} ${Math.round(finalSize / 1024)}KB${out.kept ? ' (kept)' : ''}`);
        } else {
            finalFileName = `block_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.gif`;
            fs.writeFileSync(path.join(uploadDir, finalFileName), file.buffer);
        }

        // Return relative URL - frontend will construct full URL using VITE_API_URL
        const imageUrl = `/uploads/article_blocks/${finalFileName}`;

        console.log("-> article_blocks_controller.js - uploadBlockImage() - Image uploaded:", imageUrl);

        return {
            data: {
                image_url: imageUrl,
                converted: wasConverted,
                originalFormat: wasConverted ? originalFormat : null,
                finalFormat: wasConverted ? (finalFileName.endsWith('.jpg') ? 'JPEG' : 'WebP') : null,
                originalSize: Math.round(originalSize / 1024), // KB
                finalSize: Math.round(finalSize / 1024), // KB
                savedSpace: wasConverted ? Math.max(0, Math.round((originalSize - finalSize) / 1024)) : 0 // KB
            }
        };
    } catch (err) {
        console.error("-> article_blocks_controller.js - uploadBlockImage() - Error =", err);
        console.error("-> Error details:", {
            message: err.message,
            stack: err.stack,
            filename: file?.originalname,
            filesize: file?.size,
            mimetype: file?.mimetype
        });
        return { error: "Error al subir imagen: " + err.message };
    }
}

// Upload audio for interactive panel
async function uploadPanelAudio(file) {
    try {
        if (!file) {
            return { error: "No se proporcionó ningún archivo de audio" };
        }

        // Accepted: MP3, AAC (incl. .aac ADTS and .m4a container), OGG, WEBM, MP4. WAV removed.
        const allowedTypes = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/webm', 'audio/aac', 'audio/x-aac', 'audio/aacp', 'audio/vnd.dlna.adts', 'audio/mp4', 'audio/x-m4a', 'video/mp4'];
        if (!allowedTypes.includes(file.mimetype)) {
            console.log('Rejected file mimetype:', file.mimetype);
            return { error: "Tipo de archivo no permitido. Solo se aceptan archivos de audio (MP3, AAC, OGG, MP4)" };
        }

        const uploadDir = path.join(__dirname, '../../uploads/article_blocks/audio');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        // A name made here; the extension is one of the audio ones (theirs if
        // it is one, else the one of the type), never what the name says.
        const ownExt = path.extname(file.originalname || '').toLowerCase();
        const ext = AUDIO_EXTENSIONS.includes(ownExt) ? ownExt : AUDIO_EXT_OF[file.mimetype];
        const fileName = `audio_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(uploadDir, fileName);

        fs.writeFileSync(filePath, file.buffer);

        // Return relative URL - frontend will construct full URL using VITE_API_URL
        const audioUrl = `/uploads/article_blocks/audio/${fileName}`;

        console.log("-> article_blocks_controller.js - uploadPanelAudio() - Audio uploaded:", audioUrl);

        return { data: { audio_url: audioUrl } };
    } catch (err) {
        console.error("-> article_blocks_controller.js - uploadPanelAudio() - Error =", err);
        return { error: "Error al subir audio" };
    }
}

export default {
    getBlocksByArticleId,
    getById,
    create,
    update,
    deleteBlock,
    reorderBlocks,
    uploadBlockImage,
    uploadPanelAudio
};
