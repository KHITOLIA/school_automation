import crypto from 'node:crypto';
import { db } from '../db/client.js';
import { config } from '../config.js';
import { getPublicBaseUrl, normalizePhone, sendWhatsAppMessage, type WhatsAppMessageRow } from './whatsapp.js';

interface SchoolSettings {
  school_name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string | null;
  academic_session: string;
  principal_name: string;
  admission_officer_name: string | null;
  admission_officer_phone: string | null;
  school_timings: string;
  fee_structure_json: Array<{
    classGroup: string;
    admissionFee: number;
    tuitionQuarterly: number;
    transportMonthly: number;
    annualCharges: number;
    notes?: string;
  }>;
  transport_routes_json: Array<{
    routeName: string;
    stops: string;
    monthlyFee: number;
    busFeatures: string;
  }>;
  facilities_json: Array<{
    title: string;
    description: string;
  }>;
  admission_process_json: {
    steps: string[];
    documents: string[];
    ageCriteria: string;
    scholarshipInfo: string;
  };
  gemini_api_key: string | null;
}

interface SessionState {
  phone: string;
  step: string;
  draft_json: Record<string, any>;
  last_inquiry_id: number | null;
  bot_paused: boolean;
}

async function getSchoolSettings(): Promise<SchoolSettings> {
  const row = await db.queryOne<SchoolSettings>('SELECT * FROM school_settings WHERE id = 1');
  if (!row) throw new Error('School settings not initialized');
  return row;
}

function buildMainMenu(settings: SchoolSettings): string {
  return [
    `Namaste! Welcome to *${settings.school_name}* (${settings.academic_session} Admissions Open)`,
    `${settings.tagline}`,
    '',
    `How can I help you today? Reply with a number or ask any question:`,
    `1️⃣ *Fee Structure & Scholarships*`,
    `2️⃣ *Classes, Timings & Curriculum*`,
    `3️⃣ *School Bus & Transport Routes*`,
    `4️⃣ *Campus Facilities & Labs*`,
    `5️⃣ *Admission Process & Apply Now*`,
    `6️⃣ *Speak to Admission Counselor*`,
    '',
    `💡 _Tip: You can type directly like "fees", "bus route", or "I want admission"!_`,
  ].join('\n');
}

function formatFeesReply(settings: SchoolSettings): string {
  const slabs = Array.isArray(settings.fee_structure_json) ? settings.fee_structure_json : [];
  if (slabs.length === 0) {
    return [
      `💰 *${settings.school_name} — Fee Details (${settings.academic_session})*`,
      '',
      `Fee slabs are customized per class. Please reply *APPLY* or *6* so our Admissions Counselor can share the exact fee sheet for your child's class!`,
    ].join('\n');
  }
  const lines = slabs.map(
    (f) =>
      `• *${f.classGroup}*: Tuition ₹${Number(f.tuitionQuarterly || 0).toLocaleString('en-IN')}/quarter | Admission ₹${Number(f.admissionFee || 0).toLocaleString('en-IN')} | Annual ₹${Number(f.annualCharges || 0).toLocaleString('en-IN')}`
  );
  return [
    `💰 *${settings.school_name} — Fee Structure (${settings.academic_session})*`,
    '',
    ...lines,
    '',
    settings.admission_process_json?.scholarshipInfo ? `🎓 *Scholarships*: ${settings.admission_process_json.scholarshipInfo}` : '',
    '',
    `Would you like to apply or get the Admission Form on WhatsApp? Reply *APPLY* or *5*.`,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatTransportReply(settings: SchoolSettings): string {
  const list = Array.isArray(settings.transport_routes_json) ? settings.transport_routes_json : [];
  if (list.length === 0) {
    return [
      `🚌 *School Bus & Transport — ${settings.school_name}*`,
      '',
      `Please reply *APPLY* or share your area/locality so our transport desk can confirm bus pickup availability!`,
    ].join('\n');
  }
  const routes = list.map(
    (r) => `🚌 *${r.routeName}*\n   Stops: ${r.stops}\n   Fee: ₹${Number(r.monthlyFee || 0).toLocaleString('en-IN')}/month${r.busFeatures ? ` (${r.busFeatures})` : ''}`
  );
  return [
    `🚌 *School Transport Routes*`,
    '',
    ...routes,
    '',
    `Reply *APPLY* or *5* to register your child & reserve a bus seat!`,
  ].join('\n');
}

function formatFacilitiesReply(settings: SchoolSettings): string {
  const list = Array.isArray(settings.facilities_json) ? settings.facilities_json : [];
  const items = list.map((f) => `✅ *${f.title}*: ${f.description}`);
  return [
    `🏫 *Campus & Facilities at ${settings.school_name}*`,
    '',
    ...(items.length ? items : [`• Modern Classrooms, Safety & Parent WhatsApp Connect`]),
    '',
    `⏰ *School Timings*: ${settings.school_timings}`,
    `📍 *Address*: ${settings.address}`,
    '',
    `Want to book a campus tour & get the admission form? Reply *APPLY*!`,
  ].join('\n');
}

async function formatClassesReply(settings: SchoolSettings): Promise<string> {
  const clsRows = await db.query<{ name: string }>('SELECT DISTINCT name FROM classes ORDER BY name ASC');
  const classLine =
    clsRows.rows.length > 0
      ? `• *Available Classes*: ${clsRows.rows.map((c) => c.name).join(', ')}`
      : `• *Classes*: Contact our Admissions Desk for available grades & sections.`;

  return [
    `📚 *Classes & Timings — ${settings.school_name} (${settings.academic_session})*`,
    '',
    classLine,
    `⏰ *School Timings*: ${settings.school_timings}`,
    `📲 *Parent Updates*: Daily homework, exam reminders, marks cards & notices on WhatsApp.`,
    '',
    `Reply *1* for Fees or *APPLY* to receive the Admission Form!`,
  ].join('\n');
}

function formatAdmissionProcessReply(settings: SchoolSettings): string {
  const proc = settings.admission_process_json || { steps: [], documents: [], ageCriteria: '', scholarshipInfo: '' };
  const steps = (proc.steps || []).map((s, idx) => `${idx + 1}. ${s}`);
  const docs = (proc.documents || []).map((d) => `• ${d}`);
  return [
    `📝 *Admission Process (${settings.academic_session})*`,
    '',
    ...(steps.length ? steps : ['1. Submit your inquiry & online Admission Form on WhatsApp.']),
    '',
    ...(docs.length ? [`*Documents Required:*`, ...docs, ''] : []),
    proc.ageCriteria ? `*Age Criteria:* ${proc.ageCriteria}` : '',
    '',
    `✨ *Ready to apply?* Just reply *APPLY* and I will collect your quick details and send your instant Admission Form link!`,
  ]
    .filter((x) => x !== undefined)
    .join('\n');
}

async function tryGeminiAnswer(question: string, settings: SchoolSettings): Promise<string | null> {
  const apiKey = config.geminiApiKey || settings.gemini_api_key || '';
  if (!apiKey) return null;

  try {
    const context = JSON.stringify({
      schoolName: settings.school_name,
      session: settings.academic_session,
      timings: settings.school_timings,
      address: settings.address,
      phone: settings.phone,
      fees: settings.fee_structure_json,
      transport: settings.transport_routes_json,
      facilities: settings.facilities_json,
      admissionProcess: settings.admission_process_json,
    });

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are the polite WhatsApp Admissions Assistant for ${settings.school_name}. Answer the parent's query concisely (under 150 words) using ONLY the verified school facts below. Use WhatsApp formatting (*bold*). End by inviting them to reply APPLY if they want the admission form.\n\nSchool Data:\n${context}\n\nParent Query: ${question}`,
                },
              ],
            },
          ],
        }),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

async function upsertInquiryFromBot(params: {
  phone: string;
  topic: string;
  parentName?: string;
  studentName?: string;
  applyingClass?: string;
  transportNeeded?: boolean;
  locality?: string;
  visitDate?: string;
  status?: string;
  existingInquiryId?: number | null;
}) {
  if (params.existingInquiryId) {
    const updated = await db.queryOne<{ id: number; inquiry_token: string }>(
      `UPDATE admission_inquiries
       SET parent_name = COALESCE($1, parent_name),
           student_name = COALESCE($2, student_name),
           applying_class = COALESCE($3, applying_class),
           transport_needed = COALESCE($4, transport_needed),
           locality = COALESCE($5, locality),
           preferred_visit_date = COALESCE($6, preferred_visit_date),
           status = COALESCE($7, status),
           inquiry_topic = COALESCE($8, inquiry_topic),
           updated_at = NOW()
       WHERE id = $9
       RETURNING id, inquiry_token`,
      [
        params.parentName ?? null,
        params.studentName ?? null,
        params.applyingClass ?? null,
        params.transportNeeded ?? null,
        params.locality ?? null,
        params.visitDate ?? null,
        params.status ?? null,
        params.topic,
        params.existingInquiryId,
      ]
    );
    if (updated) return updated;
  }

  const token = `adm_${crypto.randomBytes(5).toString('hex')}`;
  const created = await db.queryOne<{ id: number; inquiry_token: string }>(
    `INSERT INTO admission_inquiries (
      inquiry_token, parent_name, parent_whatsapp, student_name, applying_class,
      transport_needed, locality, source, inquiry_topic, status, preferred_visit_date
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'whatsapp', $8, $9, $10)
    RETURNING id, inquiry_token`,
    [
      token,
      params.parentName || null,
      params.phone,
      params.studentName || null,
      params.applyingClass || null,
      params.transportNeeded ?? false,
      params.locality || null,
      params.topic,
      params.status || 'new',
      params.visitDate || null,
    ]
  );
  return created!;
}

function getIndiaIsoDay(offsetDays = 0): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offsetDays * 86400000));
}

function extractLeaveDateRange(lower: string): { fromDate: string; toDate: string } {
  if (/\b(aaj\s*(aur|and|&|or|,)\s*kal|today\s*(and|&)\s*tomorrow)\b/i.test(lower)) {
    return { fromDate: getIndiaIsoDay(0), toDate: getIndiaIsoDay(1) };
  }

  const returningTomorrow = /\b(kal|tomorrow)\s+(se\s+)?(aayeg|aa\s*jayeg|will\s+come|join|back)\b/i.test(lower);
  const startsTomorrow = /\b(tomorrow|kal)\b/i.test(lower) && !returningTomorrow;
  const startOffset = startsTomorrow ? 1 : 0;

  const daysMatch = lower.match(/\b([1-7])\s*(days?|din)\b/i);
  const totalDays = daysMatch ? Math.max(1, Math.min(7, Number(daysMatch[1]))) : 1;

  return {
    fromDate: getIndiaIsoDay(startOffset),
    toDate: getIndiaIsoDay(startOffset + totalDays - 1),
  };
}

const LEAVE_REASON_PATTERN =
  /\b(leave|chutti|chhutti|chuti|chhuti|holiday|absent|sick|fever|bukhar|bukhaar|tabiyat|tabeeyat|tabiyet|unwell|not\s+well|ill|health|doctor|dr\.?|clinic|hospital|hospitali[sz]ed|admitted|dawai|dava|medicine|medical|headache|stomach|cold|cough|injury|appointment|emergency|urgent\s+work|zaroori\s+kaam|jaruri\s+kaam|function|shaadi|shadi|wedding|marriage|puja|pooja|ceremony|relative|family|out\s+of\s+station|out\s+of\s+town|gaon|village|native|travel|travelling|barish|baarish|rain|rainy|not\s+coming|won'?t\s+(?:be\s+able\s+to\s+)?(?:come|attend)|can'?t\s+(?:come|attend)|cannot\s+(?:come|attend)|unable\s+to\s+(?:attend|come)|couldn'?t\s+come|could\s+not\s+come|didn'?t\s+come|did\s+not\s+come|didn'?t\s+go|did\s+not\s+go|not\s+going|nhi\s+aay|nahi\s+aay|nhi\s+jay|nahi\s+jay|nhi\s+jaay|nahi\s+jaay|nhi\s+bhej|nahi\s+bhej|nhi\s+ja\s+s|nahi\s+ja\s+s|nhi\s+aa\s+s|nahi\s+aa\s+s|nahi\s+aa\s+pay)\b/i;

const ATTENDANCE_DISPUTE_PATTERN =
  /\b(wrong(ly)?|mistake|galat|galti|already\s+in\s+school|went\s+to\s+school|came\s+to\s+school|is\s+in\s+school|in\s+class|reached\s+school|school\s+gaya|school\s+gayi|school\s+aaya|school\s+aayi|school\s+bheja|school\s+bheji|class\s+mein\s+hai|aaj\s+aaya\s+hai|aaj\s+gaya\s+hai|present\s+today|not\s+absent|is\s+present|mark\s+present)\b/i;

const CASUAL_ACK_PATTERN =
  /^(?:(?:ok+|okay+|kk+|thk|theek\s+hai|thik\s+hai|thanks?|thank\s+you|thx|tnx|noted|received|got\s+it|sorry|ji|haan?|hanji|yes|achh?a|fine|alright|🙏|👍)[.!,\s]*)+$/i;

function classifyMenuIntent(lower: string) {
  const wantsApply =
    lower === '5' ||
    /\b(apply|admission form|interested|enroll|enrol|register|admission chahiye|form bhejo|form send|admit|join)\b/i.test(lower);
  const wantsCounselor =
    lower === '6' || /\b(human|counselor|counsellor|call me|talk to staff|agent|representative|baat karna|phone)\b/i.test(lower);
  const wantsFees =
    lower === '1' || /\b(fee|fees|charges|tuition|cost|kitni|paisa|kharcha|installment|quarterly|scholarship)\b/i.test(lower);
  const wantsClasses =
    lower === '2' || /\b(class|classes|nursery|kg|cbse|board|syllabus|timing|timings|hours|stream|curriculum)\b/i.test(lower);
  const wantsTransport =
    lower === '3' || /\b(bus|transport|van|route|pickup|drop|cab|gaadi|area|sector)\b/i.test(lower);
  const wantsFacilities =
    lower === '4' || /\b(facility|facilities|lab|labs|sports|library|cctv|ac|smart class|campus|hostel|playground)\b/i.test(lower);
  const wantsProcess = /\b(process|document|documents|age|criteria|kaise|procedure|admission)\b/i.test(lower);
  const isGreeting = /^(hi|hello|hey|namaste|good morning|good afternoon|good evening|hii|helo|start)$/i.test(lower);
  const isStrictMenuQuery = wantsApply || wantsCounselor || wantsFees || isGreeting;
  const hasLeaveOrDispute = LEAVE_REASON_PATTERN.test(lower) || ATTENDANCE_DISPUTE_PATTERN.test(lower);
  const isExplicitSchoolQuery =
    isStrictMenuQuery || (!hasLeaveOrDispute && (wantsClasses || wantsTransport || wantsFacilities || wantsProcess));

  return {
    wantsApply,
    wantsCounselor,
    wantsFees,
    wantsClasses,
    wantsTransport,
    wantsFacilities,
    wantsProcess,
    isGreeting,
    isStrictMenuQuery,
    hasLeaveOrDispute,
    isExplicitSchoolQuery,
  };
}

export async function handleIncomingWhatsAppMessage(opts: {
  rawPhone: string;
  contactName?: string;
  text: string;
  provider: 'simulator' | 'meta' | 'twilio';
  providerMessageId?: string;
}): Promise<{
  inboundMessage: WhatsAppMessageRow;
  outboundReplies: WhatsAppMessageRow[];
}> {
  const phone = normalizePhone(opts.rawPhone);
  const body = opts.text.trim();
  const lower = body.toLowerCase();
  const settings = await getSchoolSettings();

  const phoneDigits = phone.replace(/\D/g, '');
  const last10Digits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

  // Check if known parent in student directory (matches primary parent_whatsapp, secondary_phone, or 10-digit suffix)
  const knownStudentsRes = await db.query<{
    id: number;
    full_name: string;
    parent_name: string;
    class_id: number;
    class_name: string;
    class_section: string;
  }>(
    `SELECT s.id, s.full_name, s.parent_name, s.class_id, c.name AS class_name, c.section AS class_section
     FROM students s
     JOIN classes c ON c.id = s.class_id
     WHERE s.status = 'active'
       AND (
         s.parent_whatsapp = $1
         OR s.secondary_phone = $1
         OR (
           $2 <> '' AND (
             RIGHT(REGEXP_REPLACE(COALESCE(s.parent_whatsapp, ''), '[^0-9]', '', 'g'), 10) = $2
             OR RIGHT(REGEXP_REPLACE(COALESCE(s.secondary_phone, ''), '[^0-9]', '', 'g'), 10) = $2
           )
         )
       )
     ORDER BY s.id ASC`,
    [phone, last10Digits]
  );
  const knownStudents = knownStudentsRes.rows;
  const knownStudent = knownStudents[0] || null;

  // Record inbound message
  const inboundMessage = (await db.queryOne<WhatsAppMessageRow>(
    `INSERT INTO whatsapp_messages (
      phone, contact_name, direction, category, body, provider, provider_message_id, delivery_status, student_id
    ) VALUES ($1, $2, 'inbound', 'admission_bot', $3, $4, $5, 'delivered', $6)
    RETURNING *`,
    [
      phone,
      opts.contactName || knownStudent?.parent_name || null,
      body,
      opts.provider,
      opts.providerMessageId || `in_${Date.now()}`,
      knownStudent?.id ?? null,
    ]
  ))!;

  // Load or initialize session
  let session = await db.queryOne<SessionState>('SELECT * FROM whatsapp_sessions WHERE phone = $1', [phone]);
  if (!session) {
    session = (await db.queryOne<SessionState>(
      `INSERT INTO whatsapp_sessions (phone, step, draft_json) VALUES ($1, 'idle', '{}'::jsonb) RETURNING *`,
      [phone]
    ))!;
  }

  const outboundReplies: WhatsAppMessageRow[] = [];
  const forceSim = opts.provider === 'simulator';
  const baseUrl = getPublicBaseUrl();

  const sendReply = async (replyText: string, category = 'admission_bot') => {
    const msg = await sendWhatsAppMessage({
      phone,
      contactName: opts.contactName || session?.draft_json?.parentName || knownStudent?.parent_name || null,
      category,
      body: replyText,
      studentId: knownStudent?.id ?? null,
      forceSimulator: forceSim,
      isInSessionReply: true,
    });
    outboundReplies.push(msg);
  };

  const intent = classifyMenuIntent(lower);
  const { wantsApply, wantsCounselor, wantsFees, wantsClasses, wantsTransport, wantsFacilities, wantsProcess, isGreeting } = intent;

  const tryHandleRegisteredParentReply = async (allowContextualWithoutKeyword: boolean): Promise<boolean> => {
    if (knownStudents.length === 0) return false;
    if (intent.isExplicitSchoolQuery) return false;
    if (!allowContextualWithoutKeyword && !intent.hasLeaveOrDispute) return false;

    const recentAttendanceAlert = await db.queryOne<{ student_id: number | null; created_at: string }>(
      `SELECT student_id, created_at FROM whatsapp_messages
       WHERE phone = $1 AND direction = 'outbound' AND category = 'attendance'
         AND created_at >= NOW() - INTERVAL '24 hours'
       ORDER BY created_at DESC LIMIT 1`,
      [phone]
    );

    const matchedStudent =
      knownStudents.find((st) => lower.includes(st.full_name.toLowerCase().split(' ')[0])) ||
      knownStudents.find((st) => recentAttendanceAlert?.student_id && st.id === recentAttendanceAlert.student_id) ||
      knownStudent!;

    if (ATTENDANCE_DISPUTE_PATTERN.test(lower)) {
      if (session!.bot_paused || session!.step !== 'idle') {
        await db.query(
          `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE phone = $1`,
          [phone]
        );
      }
      const todayDate = getIndiaIsoDay(0);
      await db.query(`UPDATE whatsapp_messages SET category = 'attendance', student_id = $1 WHERE id = $2`, [
        matchedStudent.id,
        inboundMessage.id,
      ]);
      await db.query(
        `UPDATE attendance_records
         SET remarks = $1, updated_at = NOW()
         WHERE student_id = $2 AND attendance_date = $3`,
        [`⚠️ Parent verification note: ${body.slice(0, 180)}`, matchedStudent.id, todayDate]
      );
      await sendReply(
        [
          `⚠️ *Attendance Verification Alert — ${settings.school_name}*`,
          '',
          `Thank you, *${matchedStudent.parent_name}*! We have flagged your message for *${matchedStudent.full_name}* (*${matchedStudent.class_name} ${matchedStudent.class_section}*) so the *Class Teacher* can verify today's roll call immediately.`,
          '',
          `📝 Note logged: _${body}_`,
        ].join('\n'),
        'attendance'
      );
      return true;
    }

    if (allowContextualWithoutKeyword && CASUAL_ACK_PATTERN.test(lower)) {
      await db.query(
        `UPDATE whatsapp_messages SET category = $1, student_id = $2 WHERE id = $3`,
        [recentAttendanceAlert ? 'attendance' : 'chat', matchedStudent.id, inboundMessage.id]
      );
      await sendReply(
        `🙏 Thank you for confirming, *${matchedStudent.parent_name}*! If you need to submit a leave reason or contact *${matchedStudent.full_name}*'s teacher, just reply with the details anytime.`,
        recentAttendanceAlert ? 'attendance' : 'chat'
      );
      return true;
    }

    if (LEAVE_REASON_PATTERN.test(lower) || (allowContextualWithoutKeyword && Boolean(recentAttendanceAlert))) {
      if (session!.bot_paused || session!.step !== 'idle') {
        await db.query(
          `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE phone = $1`,
          [phone]
        );
      }
      const { fromDate, toDate } = extractLeaveDateRange(lower);
      const dateLabel = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;

      await db.query(
        `INSERT INTO leave_requests (student_id, class_id, parent_phone, parent_name, from_date, to_date, reason, status, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', 'whatsapp')`,
        [
          matchedStudent.id,
          matchedStudent.class_id,
          phone,
          opts.contactName || matchedStudent.parent_name,
          fromDate,
          toDate,
          body,
        ]
      );

      await db.query(`UPDATE whatsapp_messages SET category = 'leave_request', student_id = $1 WHERE id = $2`, [
        matchedStudent.id,
        inboundMessage.id,
      ]);

      await sendReply(
        [
          `📝 *Leave Request Logged — ${settings.school_name}*`,
          '',
          `Dear *${matchedStudent.parent_name}*,`,
          `Your leave / absence note for *${matchedStudent.full_name}* (*${matchedStudent.class_name} ${matchedStudent.class_section}*) for *${dateLabel}* has been sent to the *Class Teacher* for approval.`,
          '',
          `📋 Note: _${body}_`,
          `You will receive a confirmation message here once reviewed.`,
        ].join('\n'),
        'leave_request'
      );
      return true;
    }

    return false;
  };

  // Registered parents reporting an urgent leave/attendance dispute should never be blocked by a paused admission bot or stale step
  if (await tryHandleRegisteredParentReply(false)) {
    return { inboundMessage, outboundReplies };
  }

  // If staff manually paused bot for live human chat, don't auto-reply unless user types MENU or RESET
  if (session.bot_paused && !/^(menu|hi|hello|reset|start)$/i.test(lower)) {
    return { inboundMessage, outboundReplies: [] };
  }

  // Global reset/cancel commands
  if (/^(menu|cancel|stop|restart|reset|0)$/i.test(lower)) {
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE phone = $1`,
      [phone]
    );
    await sendReply(buildMainMenu(settings));
    return { inboundMessage, outboundReplies };
  }

  // Handle active multi-step Admission Lead Capture flow
  if (session.step === 'collect_parent_name') {
    const draft = { ...(session.draft_json || {}), parentName: body };
    await db.query(`UPDATE whatsapp_sessions SET step = 'collect_student_name', draft_json = $1, updated_at = NOW() WHERE phone = $2`, [
      JSON.stringify(draft),
      phone,
    ]);
    await sendReply(`Thank you, *${body}*! 😊\n\nWhat is the *Student's Full Name*?`);
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_student_name') {
    const draft = { ...(session.draft_json || {}), studentName: body };
    await db.query(`UPDATE whatsapp_sessions SET step = 'collect_class', draft_json = $1, updated_at = NOW() WHERE phone = $2`, [
      JSON.stringify(draft),
      phone,
    ]);
    await sendReply(`Great! Which *Class* are you seeking admission for *${body}*? (e.g., Nursery, KG, Class 1, Class 5, Class 9, Class 11 Science)`);
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_class') {
    const draft = { ...(session.draft_json || {}), applyingClass: body };
    await db.query(`UPDATE whatsapp_sessions SET step = 'collect_transport', draft_json = $1, updated_at = NOW() WHERE phone = $2`, [
      JSON.stringify(draft),
      phone,
    ]);
    await sendReply(
      `Noted (*${body}*). Will you require *School Bus Transport*? If yes, please share your *Area / Locality* (or reply *No* if self-drop).`
    );
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_transport') {
    const noTransport = /^(no|nope|nah|self|own|not needed)$/i.test(lower);
    const draft = {
      ...(session.draft_json || {}),
      transportNeeded: !noTransport,
      locality: noTransport ? 'Self Drop' : body,
    };
    await db.query(`UPDATE whatsapp_sessions SET step = 'collect_visit_date', draft_json = $1, updated_at = NOW() WHERE phone = $2`, [
      JSON.stringify(draft),
      phone,
    ]);
    await sendReply(
      `Almost done! When would you prefer a *Counselor Callback or Campus Visit*? (e.g., Tomorrow 11 AM, This Saturday, or type *Call ASAP*)`
    );
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_visit_date') {
    const draft: Record<string, any> = { ...(session.draft_json || {}), visitDate: body };
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Admission Application via WhatsApp',
      parentName: draft.parentName,
      studentName: draft.studentName,
      applyingClass: draft.applyingClass,
      transportNeeded: Boolean(draft.transportNeeded),
      locality: draft.locality,
      visitDate: body,
      status: 'form_sent',
      existingInquiryId: session.last_inquiry_id,
    });

    await db.query(
      `UPDATE admission_inquiries SET dept_notified = TRUE, updated_at = NOW() WHERE id = $1`,
      [inquiry.id]
    );
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'idle', draft_json = $1, last_inquiry_id = $2, updated_at = NOW() WHERE phone = $3`,
      [JSON.stringify(draft), inquiry.id, phone]
    );

    const formUrl = `${baseUrl}/apply/${inquiry.inquiry_token}`;
    await sendReply(
      [
        `🎉 *Admission Inquiry Registered!* (Ref: #ADM-${inquiry.id})`,
        '',
        `👤 *Parent*: ${draft.parentName}`,
        `🎒 *Student*: ${draft.studentName} (*${draft.applyingClass}*)`,
        `🚌 *Transport*: ${draft.transportNeeded ? `Yes (${draft.locality})` : 'No'}`,
        `📅 *Preferred Slot*: ${body}`,
        '',
        `📝 *Your Online Admission Form Link:*`,
        `${formUrl}`,
        '',
        `Our Admissions Department has been notified and will reach out shortly. Reply *MENU* anytime for more details!`,
      ].join('\n')
    );

    // Automatically notify School Admissions Department on WhatsApp!
    if (settings.admission_officer_phone) {
      const deptAlert = [
        `🔔 *NEW ADMISSION LEAD (#ADM-${inquiry.id})*`,
        `Parent: ${draft.parentName} (${phone})`,
        `Student: ${draft.studentName} — ${draft.applyingClass}`,
        `Transport: ${draft.transportNeeded ? `Yes (${draft.locality})` : 'No'}`,
        `Preferred Callback/Visit: ${body}`,
        `Status: Online Form Sent automatically`,
      ].join('\n');

      const alertMsg = await sendWhatsAppMessage({
        phone: settings.admission_officer_phone,
        contactName: settings.admission_officer_name || 'Admissions Desk',
        category: 'admission_alert',
        body: deptAlert,
        forceSimulator: forceSim,
      });
      outboundReplies.push(alertMsg);
    }

    return { inboundMessage, outboundReplies };
  }

  // Registered parent contextual replies (Casual Acks & follow-up replies to recent absentee alerts)
  if (session.step === 'idle' && (await tryHandleRegisteredParentReply(true))) {
    return { inboundMessage, outboundReplies };
  }

  // If an unrecognized number explicitly sends a leave note, warn clearly instead of opening an admission inquiry
  if (knownStudents.length === 0 && session.step === 'idle' && !intent.isExplicitSchoolQuery && intent.hasLeaveOrDispute) {
    await db.query(`UPDATE whatsapp_messages SET category = 'leave_request' WHERE id = $1`, [inboundMessage.id]);
    await sendReply(
      [
        `⚠️ *Leave Note Could Not Be Linked — ${settings.school_name}*`,
        '',
        `Your WhatsApp number (*${phone}*) is not registered against any active student record yet, so this note could not be routed to a Class Teacher's Leave Requests tab.`,
        '',
        `Please ask the School Admin or Class Teacher to add *${phone}* under *Students & Parents*, then resend your leave message. Reply *MENU* anytime for admission inquiries.`,
      ].join('\n'),
      'leave_request'
    );
    return { inboundMessage, outboundReplies };
  }

  if (wantsApply) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Started Admission Application',
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_parent_name', draft_json = '{}'::jsonb, last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`,
      [inquiry.id, phone]
    );
    await sendReply(
      `Wonderful! Let's complete your quick admission inquiry in 30 seconds so I can send your personalized *Admission Form*.\n\n1/5 — What is the *Parent / Guardian's Full Name*?`
    );
    return { inboundMessage, outboundReplies };
  }

  if (wantsCounselor) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Requested Counselor Callback',
      parentName: opts.contactName || knownStudent?.parent_name,
      status: 'follow_up',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE admission_inquiries SET dept_notified = TRUE, updated_at = NOW() WHERE id = $1`, [inquiry.id]);
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);

    await sendReply(
      `📞 I have alerted our Admissions Counselor (*${settings.admission_officer_name || 'Admissions Desk'}*) with your number (${phone}).\n\nYou can also call our helpline at *${settings.phone}* between ${settings.school_timings}.\n\nOr reply *APPLY* to get the instant online admission form!`
    );

    if (settings.admission_officer_phone) {
      const alertMsg = await sendWhatsAppMessage({
        phone: settings.admission_officer_phone,
        contactName: settings.admission_officer_name || 'Admissions Desk',
        category: 'admission_alert',
        body: `📞 *CALLBACK REQUEST (#ADM-${inquiry.id})*\nPhone: ${phone}\nMessage: "${body}"`,
        forceSimulator: forceSim,
      });
      outboundReplies.push(alertMsg);
    }
    return { inboundMessage, outboundReplies };
  }

  if (wantsFees) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Fee Structure Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    await sendReply(formatFeesReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsTransport) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Transport & Bus Routes Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    await sendReply(formatTransportReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsFacilities) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Campus & Facilities Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    await sendReply(formatFacilitiesReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsClasses) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Classes & Curriculum Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    await sendReply(await formatClassesReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsProcess) {
    const inquiry = await upsertInquiryFromBot({
      phone,
      topic: 'Admission Process Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    await sendReply(formatAdmissionProcessReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (isGreeting) {
    await sendReply(buildMainMenu(settings));
    return { inboundMessage, outboundReplies };
  }

  // Try optional Gemini AI smart reply for custom freeform parent queries
  const aiAnswer = await tryGeminiAnswer(body, settings);
  if (aiAnswer) {
    if (knownStudents.length === 0) {
      const inquiry = await upsertInquiryFromBot({
        phone,
        topic: `Custom Inquiry: ${body.slice(0, 60)}`,
        parentName: opts.contactName,
        status: 'new',
        existingInquiryId: session.last_inquiry_id,
      });
      await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
    } else {
      await db.query(`UPDATE whatsapp_messages SET category = 'chat' WHERE id = $1`, [inboundMessage.id]);
    }
    await sendReply(aiAnswer, knownStudents.length > 0 ? 'chat' : 'admission_bot');
    return { inboundMessage, outboundReplies };
  }

  // Fallback helpful response (avoid creating bogus admission leads for existing enrolled parents!)
  if (knownStudents.length > 0) {
    await db.query(`UPDATE whatsapp_messages SET category = 'chat' WHERE id = $1`, [inboundMessage.id]);
    await sendReply(
      [
        `Thank you for messaging *${settings.school_name}*, *${knownStudent!.parent_name}*! We have shared your note with the school desk.`,
        '',
        `💡 _To send a leave note directly to *${knownStudent!.full_name}*'s Class Teacher, reply with your reason (e.g. "Aaj chutti par hai" or "Bukhar hai kal tak"). Reply *MENU* anytime for fee or transport info._`,
      ].join('\n'),
      'chat'
    );
    return { inboundMessage, outboundReplies };
  }

  const inquiry = await upsertInquiryFromBot({
    phone,
    topic: `General Inquiry: ${body.slice(0, 60)}`,
    parentName: opts.contactName,
    status: 'new',
    existingInquiryId: session.last_inquiry_id,
  });
  await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE phone = $2`, [inquiry.id, phone]);
  await sendReply(
    `Thank you for messaging *${settings.school_name}*! I've logged your query for our Admissions team.\n\nMeanwhile, choose an option below:\n\n${buildMainMenu(settings)}`
  );
  return { inboundMessage, outboundReplies };
}
