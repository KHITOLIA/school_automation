import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { db } from '../db/client.js';
import { requireAuth, requireSchoolContext } from '../middleware/auth.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.post('/upload', requireAuth, requireSchoolContext, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    const id = `file_${crypto.randomBytes(8).toString('hex')}`;
    const category = String(req.body.category || 'general');
    await db.query(
      `INSERT INTO uploaded_files (id, school_id, original_name, mime_type, size_bytes, category, content)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, req.schoolId!, req.file.originalname, req.file.mimetype, req.file.size, category, req.file.buffer]
    );

    const safeName = encodeURIComponent(req.file.originalname);
    res.status(201).json({
      id,
      name: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      url: `/api/files/${id}/${safeName}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'File upload failed' });
  }
});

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

    const buf = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content);
    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${file.original_name.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to read file' });
  }
});

export default router;
