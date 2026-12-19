import sharp from 'sharp';
import fs from 'fs/promises';

// What the file really is, read from its contents by sharp (libvips) — the
// name and the type the browser sent don't count. Replaced the
// validate-image-type package (security review, 2026-12-19: its file-type and
// SVG parsers had open denial-of-service flaws). Same pixel limit as the
// conversion (utils/imageConversionUtils.js).
const SHARP_INPUT_LIMIT = 80_000_000;
const MIME_OF = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
async function imageMimeType(filePath) {
    const meta = await sharp(filePath, { limitInputPixels: SHARP_INPUT_LIMIT }).metadata();
    // AVIF is read as HEIF with AV1 compression.
    if (meta.format === 'heif') return meta.compression === 'av1' ? 'image/avif' : null;
    return MIME_OF[meta.format] || null;
}

export const SUPPORTED_IMAGE_TYPES = {
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/png': ['.png'],
    'image/webp': ['.webp'],
    'image/avif': ['.avif']
};

export const IMAGE_VALIDATION_CONFIG = {
    allowMimeTypes: Object.keys(SUPPORTED_IMAGE_TYPES),
    maxSize: 1 * 1024 * 1024 // 1MB
};

export const validateImage = async (filePath) => {
    try {
        let mimeType = null;
        try {
            mimeType = await imageMimeType(filePath);
        } catch {
            mimeType = null;
        }
        if (!mimeType || !IMAGE_VALIDATION_CONFIG.allowMimeTypes.includes(mimeType)) {
            throw new Error('El archivo no es una imagen JPG, PNG, WebP o AVIF');
        }

        const stats = await fs.stat(filePath);

        if (stats.size > IMAGE_VALIDATION_CONFIG.maxSize) {
            console.log(`Image size is ${Math.round(stats.size / (1024 * 1024))}MB, will be compressed to 1MB`);
        }

        return {
            valid: true,
            mimeType,
            size: stats.size,
            needsCompression: stats.size > IMAGE_VALIDATION_CONFIG.maxSize
        };
    } catch (error) {
        return { valid: false, error: error.message };
    }
};

export const validateImageMiddleware = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No se ha proporcionado ningún archivo' });
        }

        const validationResult = await validateImage(req.file.path);

        if (!validationResult.valid) {
            await fs.unlink(req.file.path);
            return res.status(400).json({
                error: 'Archivo de imagen inválido',
                details: validationResult.error
            });
        }

        if (validationResult.needsCompression) {
            console.log('Image needs compression, will be processed');
        }

        req.imageValidation = validationResult;
        next();
    } catch (error) {
        console.error('-> imageValidationUtilities.js - validateImageMiddleware() - Error =', error);
        if (req.file) {
            try { await fs.unlink(req.file.path); } catch {}
        }
        return res.status(500).json({ error: 'Error al validar la imagen' });
    }
};
