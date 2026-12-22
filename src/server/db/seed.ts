import bcrypt from 'bcryptjs';
import { db } from './client.js';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

export async function seedIfEmpty(): Promise<void> {
  const existingUsers = await db.queryOne<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (existingUsers && Number(existingUsers.count) > 0) {
    return;
  }

  console.log('[Seed] Populating initial white-label school data...');

  // 1. Seed Staff Users
  const adminHash = await bcrypt.hash('admin123', 10);
  const teacherHash = await bcrypt.hash('teacher123', 10);
  const admissionHash = await bcrypt.hash('admission123', 10);

  await db.query(
    `INSERT INTO users (name, email, password_hash, role, phone, subjects) VALUES
      ('Dr. Meera Deshmukh', 'admin@schoolpulse.in', $1, 'admin', '+919810000001', 'Administration'),
      ('Prof. Rajesh Sharma', 'teacher@schoolpulse.in', $2, 'teacher', '+919810000002', 'Mathematics, Physics'),
      ('Ananya Verma', 'admissions@schoolpulse.in', $3, 'admission', '+919810000003', 'Admissions & Parent Desk')`,
    [adminHash, teacherHash, admissionHash]
  );

  // 2. Seed School Knowledge Base & Automation Settings
  await db.query(
    `INSERT INTO school_settings (
      id, school_name, tagline, address, phone, email, website, academic_session,
      principal_name, admission_officer_name, admission_officer_phone, school_timings,
      fee_structure_json, transport_routes_json, facilities_json, admission_process_json,
      upi_id, whatsapp_provider, whatsapp_verify_token
    ) VALUES (
      1,
      'Delhi Heritage Public School',
      'CBSE Affiliated (K-12) • Excellence in Academics, Robotics & Holistic Growth',
      'Plot 14, Knowledge Park III, Sector 62, Noida - 201309',
      '+91 98100 12345',
      'admissions@delhiheritage.edu.in',
      'https://delhiheritage.edu.in',
      '2026-27',
      'Dr. Meera Deshmukh',
      'Ananya Verma (Admissions Head)',
      '+919810000003',
      '8:00 AM – 2:15 PM (Mon–Sat; 2nd Saturday Off)',
      $1::jsonb,
      $2::jsonb,
      $3::jsonb,
      $4::jsonb,
      'dhps.fees@icici',
      'simulator',
      'edupulse-verify-2026'
    )`,
    [
      JSON.stringify([
        { classGroup: 'Nursery – UKG', admissionFee: 15000, tuitionQuarterly: 11500, transportMonthly: 1500, annualCharges: 6000 },
        { classGroup: 'Class 1 – Class 5', admissionFee: 18000, tuitionQuarterly: 13500, transportMonthly: 1800, annualCharges: 7500 },
        { classGroup: 'Class 6 – Class 8', admissionFee: 20000, tuitionQuarterly: 15500, transportMonthly: 2000, annualCharges: 8500 },
        { classGroup: 'Class 9 – Class 10', admissionFee: 22000, tuitionQuarterly: 17500, transportMonthly: 2200, annualCharges: 9500 },
        { classGroup: 'Class 11 – Class 12', admissionFee: 25000, tuitionQuarterly: 19500, transportMonthly: 2200, annualCharges: 11000 },
      ]),
      JSON.stringify([
        { routeName: 'Route R1 — Indirapuram & Vaishali', stops: 'Vaishali Metro → Shipra Mall → Abhay Khand → School', monthlyFee: 1800, busFeatures: 'AC, Live GPS, CCTV, Female Attendant' },
        { routeName: 'Route R2 — Noida Sector 18 to 62', stops: 'Sec 18 → Sec 37 → Sec 50 → Sec 62 → School', monthlyFee: 1500, busFeatures: 'AC, Live GPS, CCTV, Female Attendant' },
        { routeName: 'Route R3 — Greater Noida West', stops: 'Gaur City 1 → Ek Murti → Bisrakh → School', monthlyFee: 2200, busFeatures: 'AC, Live GPS, CCTV, Female Attendant' },
      ]),
      JSON.stringify([
        { title: 'AI & Robotics Tinkering Lab', description: 'Hands-on coding, 3D printing, and STEM projects from Class 3 onwards.' },
        { title: 'Smart AC Classrooms & CCTV Campus', description: 'Interactive digital boards with 24x7 campus security and biometric gate alerts.' },
        { title: 'Multi-Sport Complex & Swimming', description: 'Cricket turf, basketball court, badminton arena, and coached athletics.' },
        { title: '100% WhatsApp Parent Connect', description: 'Instant daily homework, exam sheets, marks cards, and fee receipts on WhatsApp.' },
      ]),
      JSON.stringify({
        steps: [
          'Fill the online Admission Inquiry / Application form sent on WhatsApp.',
          'Schedule an informal campus tour & student interaction session.',
          'Submit verification documents and confirm seat via fee deposit.',
        ],
        documents: [
          'Birth Certificate (copy)',
          '2 Passport-size photographs of student & parents',
          'Previous year Report Card & Transfer Certificate (Class 2+)',
          'Aadhaar Card copy of student & parents',
        ],
        ageCriteria: 'Nursery: 3+ years as of 31st March 2026; Class 1: 6+ years.',
        scholarshipInfo: 'Up to 50% Merit Scholarship for 90%+ scorers & sibling fee concession (15% off tuition).',
      }),
    ]
  );

  // 3. Seed Classes
  const classData = [
    ['Nursery', 'A', 'Ms. Kavita Rao', 1],
    ['Class 5', 'A', 'Mr. Amit Kulkarni', 5],
    ['Class 8', 'A', 'Mrs. Priya Nair', 8],
    ['Class 10', 'A', 'Prof. Rajesh Sharma', 10],
    ['Class 12', 'Science', 'Dr. Sanjay Gupta', 12],
  ];

  const classMap = new Map<string, number>();
  for (const [name, section, teacher, order] of classData) {
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO classes (name, section, class_teacher_name, display_order)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, section, teacher, order]
    );
    classMap.set(`${name}-${section}`, row!.id);
  }

  const c5 = classMap.get('Class 5-A')!;
  const c8 = classMap.get('Class 8-A')!;
  const c10 = classMap.get('Class 10-A')!;
  const cNur = classMap.get('Nursery-A')!;

  // 4. Seed Students
  const studentsSeed = [
    ['DHPS-2601', '01', 'Aarav Patel', c10, 'Ramesh Patel', '+919876543210', 'ramesh.patel@gmail.com', true, 'Route R1 — Indirapuram & Vaishali', 5833],
    ['DHPS-2602', '02', 'Diya Sharma', c10, 'Sunita Sharma', '+919876543211', 'sunita.sharma@gmail.com', true, 'Route R2 — Noida Sector 18 to 62', 5833],
    ['DHPS-2603', '03', 'Vivaan Verma', c10, 'Manoj Verma', '+919876543212', 'manoj.verma@gmail.com', false, null, 5833],
    ['DHPS-2604', '01', 'Ananya Singh', c8, 'Vikram Singh', '+919876543213', 'vikram.singh@gmail.com', true, 'Route R3 — Greater Noida West', 5166],
    ['DHPS-2605', '02', 'Kabir Mehta', c8, 'Neha Mehta', '+919876543214', 'neha.mehta@gmail.com', false, null, 5166],
    ['DHPS-2606', '01', 'Myra Joshi', c5, 'Deepak Joshi', '+919876543215', 'deepak.joshi@gmail.com', true, 'Route R2 — Noida Sector 18 to 62', 4500],
    ['DHPS-2607', '02', 'Reyansh Gupta', c5, 'Pooja Gupta', '+919876543216', 'pooja.gupta@gmail.com', true, 'Route R1 — Indirapuram & Vaishali', 4500],
    ['DHPS-2608', '01', 'Kiara Nair', cNur, 'Arjun Nair', '+919876543217', 'arjun.nair@gmail.com', true, 'Route R2 — Noida Sector 18 to 62', 3833],
  ];

  const studentIds: number[] = [];
  for (const s of studentsSeed) {
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO students (
        admission_no, roll_no, full_name, class_id, parent_name, parent_whatsapp,
        parent_email, transport_opted, transport_route, monthly_fee_amount
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      s
    );
    studentIds.push(row!.id);
  }

  // 5. Seed Admission Inquiries
  await db.query(
    `INSERT INTO admission_inquiries (
      inquiry_token, parent_name, parent_whatsapp, student_name, applying_class,
      transport_needed, locality, source, inquiry_topic, status, preferred_visit_date, dept_notified
    ) VALUES
      ('adm_demo_101', 'Suresh Kapoor', '+919811223344', 'Ishaan Kapoor', 'Class 6', TRUE, 'Indirapuram', 'whatsapp', 'Fees & Transport', 'form_sent', 'Saturday 10:30 AM', TRUE),
      ('adm_demo_102', 'Ritika Malhotra', '+919811223355', 'Zoya Malhotra', 'Nursery', TRUE, 'Sector 50 Noida', 'whatsapp', 'Admission Form', 'follow_up', 'Tomorrow 11:00 AM', TRUE),
      ('adm_demo_103', 'Harshvardhan Rao', '+919811223366', 'Advait Rao', 'Class 9', FALSE, 'Self Drop', 'web_form', 'Scholarship & Facilities', 'admitted', 'Completed', TRUE)`
  );

  // 6. Seed Sample Homework
  await db.query(
    `INSERT INTO homework (class_id, subject, title, description, due_date, teacher_name, auto_sent, sent_count) VALUES
      ($1, 'Mathematics', 'Quadratic Equations — Exercise 4.3', 'Solve questions 1 to 8 in Maths notebook. Show step-by-step discriminant calculations.', $3, 'Prof. Rajesh Sharma', TRUE, 3),
      ($2, 'Science', 'Cell Structure & Microorganisms', 'Draw and label plant vs animal cell diagram on A4 sheet and prepare 5 quiz questions.', $4, 'Mrs. Priya Nair', TRUE, 2)`,
    [c10, c8, addDaysIso(2), addDaysIso(1)]
  );

  // 7. Seed Upcoming Exams (triggers automated reminders!)
  await db.query(
    `INSERT INTO exams (exam_name, class_id, subject, exam_date, start_time, room, max_marks, passing_marks, syllabus) VALUES
      ('Half-Yearly Examination', $1, 'Mathematics', $3, '09:00 AM - 12:00 PM', 'Hall A-102', 80, 27, 'Ch 1 Real Numbers, Ch 2 Polynomials, Ch 3 Linear Equations, Ch 4 Quadratic Equations'),
      ('Half-Yearly Examination', $1, 'Science', $4, '09:00 AM - 12:00 PM', 'Hall A-102', 80, 27, 'Ch 1 Chemical Reactions, Ch 5 Life Processes, Ch 9 Light Reflection & Refraction'),
      ('Unit Test 2', $2, 'English', $5, '09:30 AM - 11:00 AM', 'Room 204', 40, 14, 'Comprehension, Formal Letter Writing, Active-Passive Voice, Chapters 3 & 4')`,
    [c10, c8, addDaysIso(2), addDaysIso(4), addDaysIso(7)]
  );

  // 8. Seed Sample Exam Sheet / Worksheet PDF in uploaded_files + study_materials
  const sampleWorksheetContent = Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length 120 >> stream\nBT /F1 18 Tf 50 720 Td (Delhi Heritage Public School - Practice Worksheet) Tj 0 -30 Td /F1 12 Tf (Class 10 Mathematics: Quadratic Equations Sample Questions) Tj ET\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000412 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n480\n%%EOF`
  );
  await db.query(
    `INSERT INTO uploaded_files (id, original_name, mime_type, size_bytes, category, content)
     VALUES ('ws_sample_math10', 'Class10_Quadratic_Worksheet.pdf', 'application/pdf', $1, 'worksheet', $2)`,
    [sampleWorksheetContent.length, sampleWorksheetContent]
  );
  await db.query(
    `INSERT INTO study_materials (class_id, subject, material_type, title, description, file_id, file_name, teacher_name, shared_count)
     VALUES ($1, 'Mathematics', 'worksheet', 'Quadratic Equations Revision Worksheet', '20 practice board-pattern questions with marking scheme.', 'ws_sample_math10', 'Class10_Quadratic_Worksheet.pdf', 'Prof. Rajesh Sharma', 3)`,
    [c10]
  );

  // 9. Seed Notices, Daily Diary, PTM & Holiday
  await db.query(
    `INSERT INTO notices_diary (category, title, content, target_type, class_id, event_date, status, sent_at, sent_count, created_by) VALUES
      ('ptm', 'Parent-Teacher Meeting (PTM) — Term 1', 'Parents are invited to meet subject teachers between 9:30 AM and 1:00 PM to review Unit Test progress and attendance.', 'all', NULL, $1, 'sent', NOW(), 8, 'Dr. Meera Deshmukh'),
      ('holiday', 'Winter Cultural Break Announcement', 'School will remain closed on Friday for Regional Cultural Festival. Regular classes resume Monday.', 'all', NULL, $2, 'sent', NOW(), 8, 'Dr. Meera Deshmukh'),
      ('daily_diary', 'Class 10 Daily Diary — Lab Practical Reminder', 'Please ensure students bring covered Physics Lab manuals and Geometry boxes tomorrow for practical assessment.', 'class', $3, NULL, 'sent', NOW(), 3, 'Prof. Rajesh Sharma')`,
    [addDaysIso(5), addDaysIso(9), c10]
  );

  // 10. Seed Exam Results (Published + Digital Report Card Token)
  await db.query(
    `INSERT INTO exam_results (
      result_token, exam_cycle, student_id, class_id, subjects_json,
      total_obtained, total_max, percentage, overall_grade, rank_in_class, attendance_pct,
      teacher_remarks, published, whatsapp_sent, sent_at
    ) VALUES
      (
        'rc_aarav_ut1', 'Unit Test 1 - 2026', $1, $4,
        $5::jsonb, 274, 300, 91.3, 'A+', 1, 96,
        'Outstanding analytical consistency in Mathematics and Science.', TRUE, TRUE, NOW()
      ),
      (
        'rc_diya_ut1', 'Unit Test 1 - 2026', $2, $4,
        $6::jsonb, 255, 300, 85.0, 'A', 2, 94,
        'Very good performance; focus on numerical speed in Physics.', TRUE, TRUE, NOW()
      ),
      (
        'rc_vivaan_ut1', 'Unit Test 1 - 2026', $3, $4,
        $7::jsonb, 219, 300, 73.0, 'B+', 3, 89,
        'Steady progress! Regular worksheet practice recommended.', FALSE, FALSE, NULL
      )`,
    [
      studentIds[0],
      studentIds[1],
      studentIds[2],
      c10,
      JSON.stringify([
        { subject: 'Mathematics', marksObtained: 95, maxMarks: 100, grade: 'A+' },
        { subject: 'Science', marksObtained: 91, maxMarks: 100, grade: 'A+' },
        { subject: 'English', marksObtained: 88, maxMarks: 100, grade: 'A' },
      ]),
      JSON.stringify([
        { subject: 'Mathematics', marksObtained: 84, maxMarks: 100, grade: 'A' },
        { subject: 'Science', marksObtained: 82, maxMarks: 100, grade: 'A' },
        { subject: 'English', marksObtained: 89, maxMarks: 100, grade: 'A' },
      ]),
      JSON.stringify([
        { subject: 'Mathematics', marksObtained: 71, maxMarks: 100, grade: 'B+' },
        { subject: 'Science', marksObtained: 69, maxMarks: 100, grade: 'B' },
        { subject: 'English', marksObtained: 79, maxMarks: 100, grade: 'B+' },
      ]),
    ]
  );

  // 11. Seed Fee Invoices (mix of Paid, Pending due in 2 days, Overdue)
  await db.query(
    `INSERT INTO fee_invoices (invoice_no, student_id, fee_title, amount_due, amount_paid, due_date, status, payment_method, payment_ref, paid_at) VALUES
      ('INV-2601', $1, 'Q3 Tuition & Transport Fee', 19700, 19700, $5, 'paid', 'UPI', 'UPI/449281722', NOW()),
      ('INV-2602', $2, 'Q3 Tuition & Transport Fee', 19000, 0, $6, 'pending', NULL, NULL, NULL),
      ('INV-2603', $3, 'Q3 Tuition Fee', 17500, 0, $7, 'overdue', NULL, NULL, NULL),
      ('INV-2604', $4, 'Q3 Tuition & Transport Fee', 17700, 5000, $7, 'partial', 'UPI', 'UPI/449200112', NOW())`,
    [studentIds[0], studentIds[1], studentIds[2], studentIds[3], addDaysIso(-10), addDaysIso(2), addDaysIso(-4)]
  );

  // 12. Seed Realistic WhatsApp Message History
  await db.query(
    `INSERT INTO whatsapp_messages (phone, contact_name, direction, category, body, provider, delivery_status, student_id) VALUES
      ('+919811223344', 'Suresh Kapoor', 'inbound', 'admission_bot', 'Hi, I want to know Class 6 fees and bus route for Indirapuram.', 'simulator', 'delivered', NULL),
      ('+919811223344', 'Suresh Kapoor', 'outbound', 'admission_bot', '💰 *Delhi Heritage Public School — Fee Structure (2026-27)*\n• Class 6–8 Tuition: ₹15,500/quarter | Admission: ₹20,000\n🚌 Route R1 covers Indirapuram & Vaishali (₹1,800/mo).\nReply APPLY to get the admission form!', 'simulator', 'read', NULL),
      ('+919876543210', 'Ramesh Patel', 'outbound', 'homework', '📚 *Daily Homework — Class 10 A*\nSubject: Mathematics\nTitle: Quadratic Equations — Exercise 4.3\nSolve questions 1 to 8 in Maths notebook.', 'simulator', 'read', $1),
      ('+919876543210', 'Ramesh Patel', 'outbound', 'marks', '🏆 *Exam Result Published — Aarav Patel*\nUnit Test 1 - 2026: 274/300 (91.3% | Grade A+ | Rank #1)', 'simulator', 'delivered', $1),
      ('+919876543212', 'Manoj Verma', 'outbound', 'fee_reminder', '💳 *Fee Reminder — Vivaan Verma*\nInvoice INV-2603 (₹17,500) is overdue. Pay via UPI: dhps.fees@icici', 'simulator', 'delivered', $2)`,
    [studentIds[0], studentIds[2]]
  );

  console.log('[Seed] Initial school data ready.');
}
