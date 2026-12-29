import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { db } from '../db/client.js';
import { requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';

const router = Router();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx']);
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(mime)) {
      cb(new Error('Unsupported file type. Only PDF, PNG, JPG, WEBP, DOC, and DOCX are allowed.'));
      return;
    }
    cb(null, true);
  },
});

router.post(
  '/upload',
  requireAuth,
  requireRole('teacher', 'admission', 'accounts'),
  requireSchoolContext,
  (req, res) => {
    upload.single('file')(req, res, async (uploadErr: any) => {
      try {
        if (uploadErr) {
          res.status(400).json({ error: uploadErr.message || 'Invalid file upload' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'No file uploaded' });
          return;
        }

        const id = `file_${crypto.randomBytes(10).toString('hex')}`;
        const category =
          String(req.body.category || 'general')
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 40) || 'general';
        const safeOriginalName = path.basename(req.file.originalname || 'attachment').replace(/[\r\n"\\]/g, '_');

        await db.query(
          `INSERT INTO uploaded_files (id, school_id, original_name, mime_type, size_bytes, category, content)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, req.schoolId!, safeOriginalName, req.file.mimetype, req.file.size, category, req.file.buffer]
        );

        const safeName = encodeURIComponent(safeOriginalName);
        res.status(201).json({
          id,
          name: safeOriginalName,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          url: `/api/files/${id}/${safeName}`,
        });
      } catch {
        res.status(500).json({ error: 'File upload failed' });
      }
    });
  }
);

router.get('/:id/:filename?', async (req, res) => {
  try {
    const file = await db.queryOne<{
      id: string;
      original_name: string;
      mime_type: string;
      content: Buffer | Uint8Array;
    }>('SELECT id, original_name, mime_type, content FROM uploaded_files WHERE id = $1', [req.params.id]);

    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const mime = (file.mime_type || 'application/octet-stream').toLowerCase();
    const isSafeInline =
      mime === 'application/pdf' ||
      mime.startsWith('image/png') ||
      mime.startsWith('image/jpeg') ||
      mime === 'image/webp';
    const disposition = isSafeInline ? 'inline' : 'attachment';
    const safeName = file.original_name.replace(/[\r\n"\\]/g, '');

    const buf = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content);
    res.setHeader('Content-Type', isSafeInline ? mime : 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(500).json({ error: 'Failed to read file' });
  }
});

export default router;
