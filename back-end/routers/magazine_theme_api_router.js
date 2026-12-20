import { Router } from 'express';
import magazineThemeApiController from '../controllers/magazine_theme/magazine_theme_api_controller.js';
import { handleBackgroundUpload } from '../middleware/ThemeUploadMiddleware.js';
import { before, requireSuperAdmin } from '../utils/authHelper.js';

const router = Router();

// Public — every page load fetches this so visitors see the configured theme.
router.get('/', magazineThemeApiController.getTheme);

// Super-admin only — preset / color tokens / landing bg / animation settings.
router.patch('/', magazineThemeApiController.updateTheme);

// Super-admin only — POST a multipart image to use as the landing background.
// The check runs before the upload: the background file is replaced on disk.
router.post('/upload-background', before(requireSuperAdmin), handleBackgroundUpload, magazineThemeApiController.uploadBackground);

export default router;
