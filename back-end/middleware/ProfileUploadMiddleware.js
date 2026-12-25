// back-end/middleware/ProfileUploadMiddleware.js
//
// Receives the photo people upload on their profile card. It's kept in
// memory (10 MB at most — what the profile card allows: a phone's photo; it
// was 3 MB, so a 5 MB photo passed the card and failed here): nothing reaches the disk until utils/userPhotoFiles.js
// has decoded it and made the WebP that is stored, in the account's id
// folder (the route checks who it belongs to before this runs).
import multer from 'multer';

const fileFilter = (req, file, cb) => {
  // A first, friendly check of what the browser says it is; the real one is
  // sharp reading the contents (utils/userPhotoFiles.js).
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp', 'image/avif'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('El archivo no es una imagen JPG, PNG, WebP o AVIF'), false);
  }
};

const uploadProfileImage = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
}).single('profileImage');

const handleProfileImageUpload = (req, res, next) => {
  uploadProfileImage(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
        error: err.code === 'LIMIT_FILE_SIZE' ? 'El archivo es demasiado grande' : 'Error al subir el archivo',
        code: err.code
      });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
};

export { handleProfileImageUpload };
