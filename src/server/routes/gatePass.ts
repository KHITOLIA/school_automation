import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { canAccessClass, isTeacherScoped, requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { getWhatsAppConfig, sendWhatsAppMessage, summarizeDispatches } from '../services/whatsapp.js';

const router = Router();

router.get('/gate-passes', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  const schoolId = req.schoolId!;
  const params: unknown[] = [schoolId];
  const teacherFilter = isTeacherScoped(req)
    ? (params.push(req.user!.id),
      'AND EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.school_id = $1 AND tc.class_id = gp.class_id AND tc.teacher_id = $2)')
    : '';

  const rows = await db.query(
    `SELECT gp.*, s.full_name AS student_name, s.admission_no, s.parent_name, s.parent_whatsapp,
            c.name AS class_name, c.section AS class_section
     FROM gate_passes gp
     JOIN students s ON s.id = gp.student_id
     JOIN classes c ON c.id = gp.class_id
     WHERE gp.school_id = $1 ${teacherFilter}
     ORDER BY gp.created_at DESC, gp.id DESC
     LIMIT 100`,
    params
  );
  res.json({ gatePasses: rows.rows });
});

router.post('/gate-passes', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  try {
    const schema = z.object({
      studentId: z.coerce.number().int().positive(),
      pickupByName: z.string().trim().min(2, 'Authorized pickup person name is required'),
      relation: z.string().trim().min(2, 'Relation is required'),
      pickupPhone: z.string().trim().optional(),
      reason: z.string().trim().min(2, 'Reason for early pickup is required'),
      notifyParent: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid gate pass details' });
      return;
    }

    const schoolId = req.schoolId!;
    const d = parsed.data;
    const student = await db.queryOne<{
      id: number;
      full_name: string;
      class_id: number;
      parent_name: string;
      parent_whatsapp: string;
      class_name: string;
      class_section: string;
    }>(
      `SELECT s.id, s.full_name, s.class_id, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section AS class_section
       FROM students s JOIN classes c ON c.id = s.class_id
       WHERE s.id = $1 AND s.school_id = $2`,
      [d.studentId, schoolId]
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    if (!(await canAccessClass(req, student.class_id))) {
      res.status(403).json({ error: 'You can only issue gate passes for your assigned classes.' });
      return;
    }

    const passCode = `GP-${crypto.randomBytes(2).toString('hex').toUpperCase()}${String(Math.floor(10 + Math.random() * 89))}`;
    const pickupTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const created = await db.queryOne<any>(
      `INSERT INTO gate_passes (
        school_id, pass_code, student_id, class_id, pickup_by_name, relation, pickup_phone, reason, pickup_time, verified_by, parent_notified
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, FALSE)
      RETURNING *`,
      [
        schoolId,
        passCode,
        student.id,
        student.class_id,
        d.pickupByName,
        d.relation,
        d.pickupPhone || null,
        d.reason,
        pickupTime,
        req.user!.name,
      ]
    );

    const waConfig = await getWhatsAppConfig(schoolId);
    if (d.notifyParent !== false) {
      const settings = await db.queryOne<{ school_name: string; phone: string }>(
        'SELECT school_name, phone FROM school_settings WHERE school_id = $1',
        [schoolId]
      );
      const body = [
        `🚪 *Early Pickup / Gate Pass Alert — ${settings?.school_name || 'School'}*`,
        '',
        `Dear *${student.parent_name}*,`,
        `Your child *${student.full_name}* (*${student.class_name} ${student.class_section}*) has been cleared for early campus exit:`,
        `🎫 *Gate Pass*: ${passCode}`,
        `👤 *Picked Up By*: ${d.pickupByName} (${d.relation})${d.pickupPhone ? ` · ${d.pickupPhone}` : ''}`,
        `⏰ *Time*: ${pickupTime}`,
        `📋 *Reason*: ${d.reason}`,
        `✅ *Verified By*: ${req.user!.name}`,
        '',
        `⚠️ If you did NOT authorize this pickup, please contact the school office immediately at *${settings?.phone || 'school helpline'}*.`,
      ].join('\n');

      const msg = await sendWhatsAppMessage({
        schoolId,
        phone: student.parent_whatsapp,
        contactName: student.parent_name,
        category: 'gate_pass',
        body,
        studentId: student.id,
      });

      if (msg.delivery_status !== 'failed') {
        await db.query('UPDATE gate_passes SET parent_notified = TRUE WHERE id = $1 AND school_id = $2', [
          created.id,
          schoolId,
        ]);
        created.parent_notified = true;
      }

      const summary = summarizeDispatches([msg], waConfig.provider);
      res.status(201).json({ gatePass: created, ...summary });
      return;
    }

    res.status(201).json({
      gatePass: created,
      attempted: 0,
      sentCount: 0,
      simulatorCount: 0,
      failedCount: 0,
      provider: waConfig.provider,
      errors: [],
      warning: null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to issue gate pass' });
  }
});

export default router;
