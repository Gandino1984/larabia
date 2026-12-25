import fs from 'fs/promises';
import path from 'path';
import { optimizeImage } from './imageOptimize.js';

/**
 * An uploaded image (multer's file on disk) → its optimised WebP next to it
 * (utils/imageOptimize.js; `profile`: cover, portrait, logo, background…).
 * The uploaded file is deleted. Returns the file with its new path and name.
 */
export async function processUploadedImage(file, profile = 'cover') {
  if (!file || !file.path) {
    throw new Error('No file provided for processing');
  }
  try {
    await fs.access(file.path);
    const originalPath = file.path;
    const baseName = path.basename(file.filename, path.extname(file.filename));
    // Always a WebP here (the callers name it .webp): covers, photos, logos
    // and backgrounds are never longer than WebP allows; an AVIF is converted.
    const out = await optimizeImage(originalPath, profile, { keep: ['webp'] });
    const newFilename = `${baseName}.webp`;
    const newPath = path.join(path.dirname(originalPath), newFilename);
    await fs.writeFile(newPath, out.data);
    console.log(`-> image (${profile}): ${out.originalWidth}x${out.originalHeight} ${Math.round(file.size / 1024)}KB → ${out.width}x${out.height} ${Math.round(out.data.length / 1024)}KB ${out.format}`);
    if (originalPath !== newPath) {
      try { await fs.unlink(originalPath); } catch (err) { console.error('Error deleting original:', err); }
    }
    return {
      ...file,
      filename: newFilename,
      path: newPath,
      size: out.data.length,
      mimetype: 'image/webp'
    };
  } catch (error) {
    console.error('Error processing image:', error);
    throw new Error(`Failed to process image: ${error.message}`);
  }
}

export async function deleteImageFile(imagePath, deleteEmptyDir = false) {
  try {
    await fs.access(imagePath);
    await fs.unlink(imagePath);

    if (deleteEmptyDir) {
      const directory = path.dirname(imagePath);
      const files = await fs.readdir(directory);
      if (files.length === 0) {
        await fs.rmdir(directory);
      }
    }
    return true;
  } catch (error) {
    console.error('Error deleting image file:', error);
    return false;
  }
}

export default { processUploadedImage, deleteImageFile };
