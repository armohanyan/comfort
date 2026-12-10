import multer from 'multer';
import path from 'path';
import { generateId } from '../../shared/utils/uuid';
import { UPLOADS_DIR } from '../../shared/utils/uploadsPath';

const storage = multer.diskStorage({
  destination: UPLOADS_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${generateId()}${ext}`);
  },
});

export const upload = multer({
  storage,
  // Catalog PDFs can exceed 25MB (e.g. French 2026 ~26MB).
  limits: { fileSize: 40 * 1024 * 1024 },
});
