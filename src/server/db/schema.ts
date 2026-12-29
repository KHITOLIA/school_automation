import { db } from './client.js';

export async function runMigrations(): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS system_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS schools (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      setup_token TEXT UNIQUE NOT NULL,
      setup_completed BOOLEAN NOT NULL DEFAULT FALSE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      plan TEXT NOT NULL DEFAULT 'standard',
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'teacher',
      phone TEXT,
      subjects TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_super_admin_email ON users (LOWER(email)) WHERE school_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_school_user_email ON users (school_id, LOWER(email)) WHERE school_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS school_settings (
      school_id INTEGER PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      school_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      website TEXT,
      academic_session TEXT NOT NULL,
      principal_name TEXT NOT NULL,
      admission_officer_name TEXT,
      admission_officer_phone TEXT,
      school_timings TEXT NOT NULL,
      fee_structure_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      transport_routes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      facilities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      admission_process_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      upi_id TEXT,
      whatsapp_provider TEXT NOT NULL DEFAULT 'simulator',
      whatsapp_verify_token TEXT NOT NULL DEFAULT 'edupulse-verify-2026',
      whatsapp_phone_number_id TEXT,
      whatsapp_business_account_id TEXT,
      whatsapp_access_token TEXT,
      whatsapp_template_name TEXT,
      whatsapp_template_lang TEXT NOT NULL DEFAULT 'en',
      twilio_account_sid TEXT,
      twilio_auth_token TEXT,
      twilio_whatsapp_number TEXT,
      gemini_api_key TEXT,
      auto_exam_reminder_days JSONB NOT NULL DEFAULT '[7, 2, 0]'::jsonb,
      auto_fee_reminder_days_before INTEGER NOT NULL DEFAULT 3,
      auto_fee_overdue_interval_days INTEGER NOT NULL DEFAULT 5,
      scheduler_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS classes (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'A',
      class_teacher_name TEXT,
      academic_year TEXT NOT NULL DEFAULT '2026-27',
      display_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE (school_id, name, section)
    );

    CREATE TABLE IF NOT EXISTS teacher_classes (
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (teacher_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      admission_no TEXT NOT NULL,
      roll_no TEXT,
      full_name TEXT NOT NULL,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      parent_name TEXT NOT NULL,
      parent_whatsapp TEXT NOT NULL,
      secondary_phone TEXT,
      parent_email TEXT,
      transport_opted BOOLEAN NOT NULL DEFAULT FALSE,
      transport_route TEXT,
      monthly_fee_amount INTEGER NOT NULL DEFAULT 4500,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, admission_no)
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      content BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admission_inquiries (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      inquiry_token TEXT UNIQUE NOT NULL,
      parent_name TEXT,
      parent_whatsapp TEXT NOT NULL,
      parent_email TEXT,
      student_name TEXT,
      applying_class TEXT,
      transport_needed BOOLEAN NOT NULL DEFAULT FALSE,
      locality TEXT,
      source TEXT NOT NULL DEFAULT 'whatsapp',
      inquiry_topic TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      preferred_visit_date TEXT,
      form_data_json JSONB,
      notes TEXT,
      dept_notified BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS whatsapp_sessions (
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      step TEXT NOT NULL DEFAULT 'idle',
      draft_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      last_inquiry_id INTEGER REFERENCES admission_inquiries(id) ON DELETE SET NULL,
      bot_paused BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (school_id, phone)
    );

    CREATE TABLE IF NOT EXISTS homework (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      due_date TEXT NOT NULL,
      attachment_file_id TEXT REFERENCES uploaded_files(id) ON DELETE SET NULL,
      attachment_name TEXT,
      teacher_name TEXT NOT NULL,
      auto_sent BOOLEAN NOT NULL DEFAULT TRUE,
      sent_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS exams (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      exam_name TEXT NOT NULL,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      room TEXT,
      max_marks INTEGER NOT NULL DEFAULT 100,
      passing_marks INTEGER NOT NULL DEFAULT 33,
      syllabus TEXT NOT NULL,
      last_reminder_days_sent JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS study_materials (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      material_type TEXT NOT NULL DEFAULT 'worksheet',
      title TEXT NOT NULL,
      description TEXT,
      file_id TEXT REFERENCES uploaded_files(id) ON DELETE SET NULL,
      file_name TEXT,
      teacher_name TEXT NOT NULL,
      shared_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notices_diary (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'all',
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      event_date TEXT,
      attachment_file_id TEXT REFERENCES uploaded_files(id) ON DELETE SET NULL,
      attachment_name TEXT,
      scheduled_for TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'sent',
      sent_at TIMESTAMPTZ,
      sent_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS exam_results (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      result_token TEXT UNIQUE NOT NULL,
      exam_cycle TEXT NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subjects_json JSONB NOT NULL,
      total_obtained NUMERIC NOT NULL,
      total_max NUMERIC NOT NULL,
      percentage NUMERIC NOT NULL,
      overall_grade TEXT NOT NULL,
      rank_in_class INTEGER,
      attendance_pct NUMERIC,
      teacher_remarks TEXT,
      published BOOLEAN NOT NULL DEFAULT FALSE,
      whatsapp_sent BOOLEAN NOT NULL DEFAULT FALSE,
      sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, exam_cycle, student_id)
    );

    CREATE TABLE IF NOT EXISTS fee_invoices (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      invoice_no TEXT NOT NULL,
      receipt_token TEXT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_title TEXT NOT NULL,
      amount_due INTEGER NOT NULL,
      amount_paid INTEGER NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT,
      payment_ref TEXT,
      paid_at TIMESTAMPTZ,
      last_reminded_at TIMESTAMPTZ,
      reminder_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (school_id, invoice_no)
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'present',
      remarks TEXT,
      marked_by TEXT NOT NULL,
      parent_notified BOOLEAN NOT NULL DEFAULT FALSE,
      locked_leave BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      parent_phone TEXT NOT NULL,
      parent_name TEXT,
      from_date TEXT NOT NULL,
      to_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      review_note TEXT,
      source TEXT NOT NULL DEFAULT 'whatsapp',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS gate_passes (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      pass_code TEXT NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      pickup_by_name TEXT NOT NULL,
      relation TEXT NOT NULL,
      pickup_phone TEXT,
      reason TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      verified_by TEXT NOT NULL,
      parent_notified BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      contact_name TEXT,
      direction TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'chat',
      body TEXT NOT NULL,
      media_url TEXT,
      media_name TEXT,
      provider TEXT NOT NULL DEFAULT 'simulator',
      provider_message_id TEXT,
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      error_message TEXT,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS automation_runs (
      id SERIAL PRIMARY KEY,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      job_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      messages_dispatched INTEGER NOT NULL DEFAULT 0,
      triggered_by TEXT NOT NULL DEFAULT 'scheduler',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_students_school_class ON students(school_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_teacher_classes_school ON teacher_classes(school_id, teacher_id);
    CREATE INDEX IF NOT EXISTS idx_students_school_wa ON students(school_id, parent_whatsapp);
    CREATE INDEX IF NOT EXISTS idx_messages_school_phone ON whatsapp_messages(school_id, phone);
    CREATE INDEX IF NOT EXISTS idx_messages_school_created ON whatsapp_messages(school_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_invoices_school_status ON fee_invoices(school_id, status, due_date);
    ALTER TABLE fee_invoices ADD COLUMN IF NOT EXISTS receipt_token TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_fee_invoices_receipt_token ON fee_invoices(receipt_token) WHERE receipt_token IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance_records(school_id, class_id, attendance_date);
    CREATE INDEX IF NOT EXISTS idx_leaves_school_status ON leave_requests(school_id, status, class_id);
    CREATE INDEX IF NOT EXISTS idx_gate_passes_school_created ON gate_passes(school_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_exams_school_date ON exams(school_id, exam_date);
    ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS locked_leave BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE attendance_records
    SET locked_leave = TRUE
    WHERE locked_leave = FALSE
      AND status = 'leave'
      AND EXISTS (
        SELECT 1 FROM leave_requests lr
        WHERE lr.school_id = attendance_records.school_id
          AND lr.student_id = attendance_records.student_id
          AND lr.status = 'approved'
          AND lr.source = 'whatsapp'
          AND attendance_records.attendance_date >= lr.from_date
          AND attendance_records.attendance_date <= lr.to_date
      );
  `);
}
