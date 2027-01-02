import crypto from 'node:crypto';
import { db } from '../db/client.js';
import { config } from '../config.js';
import { getPublicBaseUrl, normalizePhone, sendWhatsAppMessage, type WhatsAppMessageRow } from './whatsapp.js';

interface SchoolSettings {
  school_id: number;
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
  upi_id: string | null;
  gemini_api_key: string | null;
}

interface SessionState {
  school_id: number;
  phone: string;
  step: string;
  draft_json: Record<string, any>;
  last_inquiry_id: number | null;
  bot_paused: boolean;
}

async function getSchoolSettings(schoolId: number): Promise<SchoolSettings> {
  const row = await db.queryOne<SchoolSettings>('SELECT * FROM school_settings WHERE school_id = $1', [schoolId]);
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

async function formatClassesReply(schoolId: number, settings: SchoolSettings): Promise<string> {
  const clsRows = await db.query<{ name: string }>(
    'SELECT DISTINCT name FROM classes WHERE school_id = $1 ORDER BY name ASC',
    [schoolId]
  );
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

type SmartIntent =
  | 'LEAVE_REQUEST'
  | 'ATTENDANCE_DISPUTE'
  | 'FEE_QUERY'
  | 'TEACHER_NOTE'
  | 'SCHOOL_INFO'
  | 'ADMISSION_INQUIRY'
  | 'CASUAL_CONVO'
  | 'CLARIFY';

interface SmartAssistantResult {
  intent: SmartIntent;
  reply: string;
  leaveReason?: string;
  daysOffset?: number;
  durationDays?: number;
}

interface ParentChatContext {
  latestOutbound: { category: string; body: string; student_id: number | null; created_at: string } | null;
  isLatestContextAttendance: boolean;
  recentTurns: Array<{ direction: 'inbound' | 'outbound'; category: string; body: string; created_at: string }>;
  pendingInvoices: Array<{
    invoice_no: string;
    fee_title: string;
    amount_due: number;
    amount_paid: number;
    due_date: string;
    status: string;
  }>;
  recentHomework: Array<{ subject: string; title: string; due_date: string }>;
  upcomingExams: Array<{ subject: string; exam_name: string; exam_date: string }>;
}

const VALID_SMART_INTENTS = new Set<SmartIntent>([
  'LEAVE_REQUEST',
  'ATTENDANCE_DISPUTE',
  'FEE_QUERY',
  'TEACHER_NOTE',
  'SCHOOL_INFO',
  'ADMISSION_INQUIRY',
  'CASUAL_CONVO',
  'CLARIFY',
]);

async function loadParentChatContext(
  schoolId: number,
  phone: string,
  excludeMessageId: number,
  knownStudentIds: number[],
  knownClassIds: number[]
): Promise<ParentChatContext> {
  const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const [historyRes, invoicesRes, hwRes, examsRes] = await Promise.all([
    db.query<{
      id: number;
      direction: 'inbound' | 'outbound';
      category: string;
      body: string;
      student_id: number | null;
      created_at: string;
    }>(
      `SELECT id, direction, category, body, student_id, created_at
       FROM whatsapp_messages
       WHERE school_id = $1 AND phone = $2 AND id <> $3
       ORDER BY created_at DESC, id DESC
       LIMIT 6`,
      [schoolId, phone, excludeMessageId]
    ),
    knownStudentIds.length > 0
      ? db.query<{
          invoice_no: string;
          fee_title: string;
          amount_due: number;
          amount_paid: number;
          due_date: string;
          status: string;
        }>(
          `SELECT invoice_no, fee_title, amount_due, amount_paid, due_date, status
           FROM fee_invoices
           WHERE school_id = $1 AND student_id = ANY($2::int[]) AND status IN ('pending', 'partial', 'overdue')
           ORDER BY due_date ASC
           LIMIT 3`,
          [schoolId, knownStudentIds]
        )
      : Promise.resolve({ rows: [] }),
    knownClassIds.length > 0
      ? db.query<{ subject: string; title: string; due_date: string }>(
          `SELECT subject, title, due_date
           FROM homework
           WHERE school_id = $1 AND class_id = ANY($2::int[])
           ORDER BY created_at DESC
           LIMIT 2`,
          [schoolId, knownClassIds]
        )
      : Promise.resolve({ rows: [] }),
    knownClassIds.length > 0
      ? db.query<{ subject: string; exam_name: string; exam_date: string }>(
          `SELECT subject, exam_name, exam_date
           FROM exams
           WHERE school_id = $1 AND class_id = ANY($2::int[]) AND exam_date >= $3
           ORDER BY exam_date ASC
           LIMIT 2`,
          [schoolId, knownClassIds, todayIST]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const rows = historyRes.rows;
  const latestOutbound = rows.find((m) => m.direction === 'outbound') || null;
  const isLatestContextAttendance =
    Boolean(latestOutbound) &&
    latestOutbound!.category === 'attendance' &&
    Date.now() - new Date(latestOutbound!.created_at).getTime() <= 24 * 60 * 60 * 1000;

  return {
    latestOutbound: latestOutbound
      ? {
          category: latestOutbound.category,
          body: latestOutbound.body,
          student_id: latestOutbound.student_id,
          created_at: latestOutbound.created_at,
        }
      : null,
    isLatestContextAttendance,
    recentTurns: rows
      .slice(0, 5)
      .reverse()
      .map((r) => ({
        direction: r.direction,
        category: r.category,
        body: r.body.slice(0, 220),
        created_at: r.created_at,
      })),
    pendingInvoices: invoicesRes.rows,
    recentHomework: hwRes.rows,
    upcomingExams: examsRes.rows,
  };
}

async function classifyAndReplyWithGemini(opts: {
  question: string;
  settings: SchoolSettings;
  isRegisteredParent: boolean;
  matchedStudent?: { full_name: string; parent_name: string; class_name: string; class_section: string } | null;
  context: ParentChatContext;
}): Promise<SmartAssistantResult | null> {
  const apiKey = opts.settings.gemini_api_key || config.geminiApiKey || '';
  if (!apiKey) return null;

  try {
    const contextPayload = {
      schoolName: opts.settings.school_name,
      session: opts.settings.academic_session,
      timings: opts.settings.school_timings,
      address: opts.settings.address,
      phone: opts.settings.phone,
      upiId: opts.settings.upi_id,
      fees: opts.settings.fee_structure_json,
      transport: opts.settings.transport_routes_json,
      facilities: opts.settings.facilities_json,
      admissionProcess: opts.settings.admission_process_json,
      isRegisteredParent: opts.isRegisteredParent,
      student: opts.matchedStudent
        ? {
            name: opts.matchedStudent.full_name,
            parentName: opts.matchedStudent.parent_name,
            class: `${opts.matchedStudent.class_name} ${opts.matchedStudent.class_section}`,
          }
        : null,
      latestOutboundNotification: opts.context.latestOutbound
        ? {
            category: opts.context.latestOutbound.category,
            snippet: opts.context.latestOutbound.body.slice(0, 240),
          }
        : null,
      pendingInvoices: opts.context.pendingInvoices.map((i) => ({
        invoiceNo: i.invoice_no,
        feeHead: i.fee_title,
        balanceDue: i.amount_due - i.amount_paid,
        dueDate: i.due_date,
        status: i.status,
      })),
      recentHomework: opts.context.recentHomework,
      upcomingExams: opts.context.upcomingExams,
      recentConversation: opts.context.recentTurns.map((t) => `${t.direction} (${t.category}): ${t.body}`),
    };

    const prompt = [
      `You are the smart, friendly WhatsApp School Desk Assistant for ${opts.settings.school_name}.`,
      `Analyze the parent's latest message using the conversation context and school facts below, classify its true intent, and write a natural WhatsApp reply.`,
      ``,
      `Respond ONLY with valid JSON matching this schema:`,
      `{"intent":"LEAVE_REQUEST|ATTENDANCE_DISPUTE|FEE_QUERY|TEACHER_NOTE|SCHOOL_INFO|ADMISSION_INQUIRY|CASUAL_CONVO|CLARIFY","reply":"string","leaveReason":"string","daysOffset":0,"durationDays":1}`,
      ``,
      `CRITICAL CLASSIFICATION RULES:`,
      `1. Check latestOutboundNotification.category and recentConversation FIRST!`,
      `2. If latestOutboundNotification is "fee_reminder" and the parent replies with fee banter or payment phrases like "bhardo", "kal dunga", "paid", "how to pay", classify as FEE_QUERY or CASUAL_CONVO — NEVER classify as LEAVE_REQUEST!`,
      `3. Only choose LEAVE_REQUEST when the parent genuinely indicates the student is absent, unwell, on leave, traveling, or unable to attend school.`,
      `4. Choose ATTENDANCE_DISPUTE only if they say the student actually came to school / was marked absent by mistake.`,
      `5. Choose TEACHER_NOTE when an enrolled parent wants to convey an academic note, homework question, or message to the Class Teacher (without asking for leave).`,
      `6. Choose CASUAL_CONVO for greetings, jokes, normal small talk, or acknowledgements; keep reply warm, human, and concise (under 110 words) in the same language (English or Hinglish) using WhatsApp *bold*.`,
      `7. If isRegisteredParent is true, DO NOT pitch admission forms ("APPLY") unless they explicitly ask about a new child's admission. Do not invent facts or fees not in Context.`,
      ``,
      `Context JSON:\n${JSON.stringify(contextPayload)}`,
      ``,
      `Parent's Latest Message: ${opts.question}`,
    ].join('\n');

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        }),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as any;
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string' || !rawText.trim()) return null;

    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as any;
    const intent =
      typeof parsed?.intent === 'string' && VALID_SMART_INTENTS.has(parsed.intent as SmartIntent)
        ? (parsed.intent as SmartIntent)
        : 'CASUAL_CONVO';
    const reply = typeof parsed?.reply === 'string' ? parsed.reply.trim() : '';
    if (!reply) return null;

    return {
      intent,
      reply: reply.slice(0, 1200),
      leaveReason: typeof parsed?.leaveReason === 'string' ? parsed.leaveReason.trim() : '',
      daysOffset: Number.isInteger(parsed?.daysOffset) ? Math.max(0, Math.min(7, parsed.daysOffset)) : 0,
      durationDays: Number.isInteger(parsed?.durationDays) ? Math.max(1, Math.min(7, parsed.durationDays)) : 1,
    };
  } catch {
    return null;
  }
}

async function upsertInquiryFromBot(params: {
  schoolId: number;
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
       WHERE id = $9 AND school_id = $10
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
        params.schoolId,
      ]
    );
    if (updated) return updated;
  }

  const token = `adm_${crypto.randomBytes(5).toString('hex')}`;
  const created = await db.queryOne<{ id: number; inquiry_token: string }>(
    `INSERT INTO admission_inquiries (
      school_id, inquiry_token, parent_name, parent_whatsapp, student_name, applying_class,
      transport_needed, locality, source, inquiry_topic, status, preferred_visit_date
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'whatsapp', $9, $10, $11)
    RETURNING id, inquiry_token`,
    [
      params.schoolId,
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

const FEE_REPLY_PATTERN =
  /\b(bhardo|bhar\s*do|bhar\s*de|bhar\s*dunga|bhar\s*dungi|pay|paid|payment|upi|qr|receipt|dues|overdue|invoice|challan|transaction|utr|screenshot)\b/i;

const TEACHER_NOTE_PATTERN =
  /\b(teacher|class\s*teacher|mam|ma'am|madam|sir|homework|copy|notebook|exam|marks|result|ptm|complaint|baat\s*kar|call\s*kar|inform|message\s*de|bata\s*de)\b/i;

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
  schoolId: number;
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
  const settings = await getSchoolSettings(opts.schoolId);

  const phoneDigits = phone.replace(/\D/g, '');
  const last10Digits = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

  const knownStudentsRes = await db.query<{
    id: number;
    full_name: string;
    class_id: number;
    parent_name: string;
    class_name: string;
    class_section: string;
  }>(
    `SELECT s.id, s.full_name, s.class_id, s.parent_name, c.name AS class_name, c.section AS class_section
     FROM students s
     JOIN classes c ON c.id = s.class_id
     WHERE s.school_id = $1 AND s.status = 'active'
       AND (
         s.parent_whatsapp = $2
         OR s.secondary_phone = $2
         OR (
           $3 <> '' AND (
             RIGHT(REGEXP_REPLACE(COALESCE(s.parent_whatsapp, ''), '[^0-9]', '', 'g'), 10) = $3
             OR RIGHT(REGEXP_REPLACE(COALESCE(s.secondary_phone, ''), '[^0-9]', '', 'g'), 10) = $3
           )
         )
       )
     ORDER BY s.id ASC`,
    [opts.schoolId, phone, last10Digits]
  );
  const knownStudents = knownStudentsRes.rows;
  const knownStudent = knownStudents[0] || null;

  const inboundMessage = (await db.queryOne<WhatsAppMessageRow>(
    `INSERT INTO whatsapp_messages (
      school_id, phone, contact_name, direction, category, body, provider, provider_message_id, delivery_status, student_id
    ) VALUES ($1, $2, $3, 'inbound', 'admission_bot', $4, $5, $6, 'delivered', $7)
    RETURNING *`,
    [
      opts.schoolId,
      phone,
      opts.contactName || knownStudent?.parent_name || null,
      body,
      opts.provider,
      opts.providerMessageId || `in_${Date.now()}`,
      knownStudent?.id ?? null,
    ]
  ))!;

  let session = await db.queryOne<SessionState>(
    'SELECT * FROM whatsapp_sessions WHERE school_id = $1 AND phone = $2',
    [opts.schoolId, phone]
  );
  if (!session) {
    session = (await db.queryOne<SessionState>(
      `INSERT INTO whatsapp_sessions (school_id, phone, step, draft_json) VALUES ($1, $2, 'idle', '{}'::jsonb) RETURNING *`,
      [opts.schoolId, phone]
    ))!;
  }

  const chatContext = await loadParentChatContext(
    opts.schoolId,
    phone,
    inboundMessage.id,
    knownStudents.map((s) => s.id),
    [...new Set(knownStudents.map((s) => s.class_id))]
  );

  const outboundReplies: WhatsAppMessageRow[] = [];
  const forceSim = opts.provider === 'simulator';
  const baseUrl = getPublicBaseUrl();

  const markInboundCategory = async (category: string, studentId?: number | null) => {
    const resolvedStudentId = studentId ?? inboundMessage.student_id ?? null;
    await db.query(`UPDATE whatsapp_messages SET category = $1, student_id = $2 WHERE id = $3 AND school_id = $4`, [
      category,
      resolvedStudentId,
      inboundMessage.id,
      opts.schoolId,
    ]);
    inboundMessage.category = category;
    inboundMessage.student_id = resolvedStudentId;
  };

  const sendReply = async (replyText: string, category = 'admission_bot') => {
    const msg = await sendWhatsAppMessage({
      schoolId: opts.schoolId,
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

  const logStudentLeaveRequest = async (
    targetStudent: typeof knownStudents[number],
    reasonText: string,
    dateRange: { fromDate: string; toDate: string }
  ) => {
    if (session!.bot_paused || session!.step !== 'idle') {
      await db.query(
        `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE school_id = $1 AND phone = $2`,
        [opts.schoolId, phone]
      );
    }
    const dateLabel = dateRange.fromDate === dateRange.toDate ? dateRange.fromDate : `${dateRange.fromDate} to ${dateRange.toDate}`;

    const leaveRow = await db.queryOne<{ id: number }>(
      `INSERT INTO leave_requests (
        school_id, student_id, class_id, parent_phone, parent_name, from_date, to_date, reason, status, source
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 'whatsapp')
      RETURNING id`,
      [
        opts.schoolId,
        targetStudent.id,
        targetStudent.class_id,
        phone,
        opts.contactName || targetStudent.parent_name,
        dateRange.fromDate,
        dateRange.toDate,
        reasonText.slice(0, 240),
      ]
    );

    await markInboundCategory('leave_request', targetStudent.id);

    await sendReply(
      [
        `📝 *Leave Request Logged (#LV-${leaveRow?.id || ''})*`,
        '',
        `Dear *${targetStudent.parent_name}*,`,
        `We have forwarded your leave / absence note for *${targetStudent.full_name}* (*${targetStudent.class_name} ${targetStudent.class_section}*) for *${dateLabel}* to their *Class Teacher* for approval.`,
        `📌 *Note*: "${reasonText.slice(0, 160)}"`,
        '',
        `You will receive an automatic WhatsApp confirmation once reviewed.`,
      ].join('\n'),
      'leave_request'
    );
  };

  const flagAttendanceVerification = async (targetStudent: typeof knownStudents[number]) => {
    if (session!.bot_paused || session!.step !== 'idle') {
      await db.query(
        `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE school_id = $1 AND phone = $2`,
        [opts.schoolId, phone]
      );
    }
    const todayDate = getIndiaIsoDay(0);
    await markInboundCategory('attendance', targetStudent.id);
    await db.query(
      `UPDATE attendance_records
       SET remarks = $1, updated_at = NOW()
       WHERE school_id = $2 AND student_id = $3 AND attendance_date = $4`,
      [`⚠️ Parent verification note: ${body.slice(0, 180)}`, opts.schoolId, targetStudent.id, todayDate]
    );
    await sendReply(
      [
        `⚠️ *Attendance Verification Alert — ${settings.school_name}*`,
        '',
        `Thank you, *${targetStudent.parent_name}*! We have flagged your message for *${targetStudent.full_name}* (*${targetStudent.class_name} ${targetStudent.class_section}*) so the *Class Teacher* can verify today's roll call immediately.`,
        '',
        `📝 Note logged: _${body}_`,
      ].join('\n'),
      'attendance'
    );
  };

  const pickTargetStudent = () =>
    knownStudents.find((s) => lower.includes(s.full_name.split(' ')[0].toLowerCase())) ||
    knownStudents.find((s) => chatContext.latestOutbound?.student_id && s.id === chatContext.latestOutbound.student_id) ||
    knownStudents[0];

  if (knownStudents.length > 0 && !intent.isExplicitSchoolQuery && intent.hasLeaveOrDispute) {
    const targetStudent = pickTargetStudent();
    if (ATTENDANCE_DISPUTE_PATTERN.test(lower)) {
      await flagAttendanceVerification(targetStudent);
      return { inboundMessage, outboundReplies };
    }
    if (LEAVE_REASON_PATTERN.test(lower)) {
      await logStudentLeaveRequest(targetStudent, body, extractLeaveDateRange(lower));
      return { inboundMessage, outboundReplies };
    }
  }

  if (session.bot_paused && !/^(menu|hi|hello|reset|start)$/i.test(lower)) {
    return { inboundMessage, outboundReplies: [] };
  }

  if (/^(menu|cancel|stop|restart|reset|0)$/i.test(lower)) {
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'idle', bot_paused = FALSE, updated_at = NOW() WHERE school_id = $1 AND phone = $2`,
      [opts.schoolId, phone]
    );
    await sendReply(buildMainMenu(settings));
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_parent_name') {
    const draft = { ...(session.draft_json || {}), parentName: body };
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_student_name', draft_json = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`,
      [JSON.stringify(draft), opts.schoolId, phone]
    );
    await sendReply(`Thank you, *${body}*! 😊\n\nWhat is the *Student's Full Name*?`);
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_student_name') {
    const draft = { ...(session.draft_json || {}), studentName: body };
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_class', draft_json = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`,
      [JSON.stringify(draft), opts.schoolId, phone]
    );
    await sendReply(`Great! Which *Class* are you seeking admission for *${body}*? (e.g., Nursery, KG, Class 1, Class 5, Class 9)`);
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_class') {
    const draft = { ...(session.draft_json || {}), applyingClass: body };
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_transport', draft_json = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`,
      [JSON.stringify(draft), opts.schoolId, phone]
    );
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
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_visit_date', draft_json = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`,
      [JSON.stringify(draft), opts.schoolId, phone]
    );
    await sendReply(
      `Almost done! When would you prefer a *Counselor Callback or Campus Visit*? (e.g., Tomorrow 11 AM, This Saturday, or type *Call ASAP*)`
    );
    return { inboundMessage, outboundReplies };
  }

  if (session.step === 'collect_visit_date') {
    const draft: Record<string, any> = { ...(session.draft_json || {}), visitDate: body };
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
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

    await db.query(`UPDATE admission_inquiries SET dept_notified = TRUE, updated_at = NOW() WHERE id = $1`, [
      inquiry.id,
    ]);
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'idle', draft_json = $1, last_inquiry_id = $2, updated_at = NOW() WHERE school_id = $3 AND phone = $4`,
      [JSON.stringify(draft), inquiry.id, opts.schoolId, phone]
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
        schoolId: opts.schoolId,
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

  if (knownStudents.length > 0 && session.step === 'idle' && !intent.isExplicitSchoolQuery) {
    const targetStudent = pickTargetStudent();

    if (CASUAL_ACK_PATTERN.test(lower)) {
      const cat =
        chatContext.latestOutbound?.category === 'fee_reminder'
          ? 'fee_query'
          : chatContext.isLatestContextAttendance
            ? 'attendance'
            : 'chat';
      await markInboundCategory(cat, targetStudent.id);
      const replyText =
        cat === 'fee_query'
          ? `🙏 Thank you, *${targetStudent.parent_name}*! Whenever you complete the fee payment for *${targetStudent.full_name}*, your digital receipt will arrive automatically here.`
          : `🙏 Thank you for confirming, *${targetStudent.parent_name}*! You can reply anytime to share a leave note, check pending fees, or message *${targetStudent.full_name}*'s Class Teacher.`;
      await sendReply(replyText, cat);
      return { inboundMessage, outboundReplies };
    }

    const aiResult = await classifyAndReplyWithGemini({
      question: body,
      settings,
      isRegisteredParent: true,
      matchedStudent: targetStudent,
      context: chatContext,
    });

    if (aiResult) {
      const looksLikeFeeBanter =
        chatContext.latestOutbound?.category === 'fee_reminder' &&
        FEE_REPLY_PATTERN.test(lower) &&
        !LEAVE_REASON_PATTERN.test(lower);

      const resolvedIntent: SmartIntent =
        aiResult.intent === 'LEAVE_REQUEST' && looksLikeFeeBanter ? 'FEE_QUERY' : aiResult.intent;

      if (resolvedIntent === 'LEAVE_REQUEST') {
        const offset = aiResult.daysOffset ?? 0;
        const dur = aiResult.durationDays ?? 1;
        await logStudentLeaveRequest(targetStudent, aiResult.leaveReason || body, {
          fromDate: getIndiaIsoDay(offset),
          toDate: getIndiaIsoDay(offset + dur - 1),
        });
        return { inboundMessage, outboundReplies };
      }

      if (resolvedIntent === 'ATTENDANCE_DISPUTE') {
        await flagAttendanceVerification(targetStudent);
        return { inboundMessage, outboundReplies };
      }

      const categoryMap: Record<SmartIntent, string> = {
        LEAVE_REQUEST: 'leave_request',
        ATTENDANCE_DISPUTE: 'attendance',
        FEE_QUERY: 'fee_query',
        TEACHER_NOTE: 'teacher_note',
        SCHOOL_INFO: 'chat',
        ADMISSION_INQUIRY: 'admission_bot',
        CASUAL_CONVO: 'chat',
        CLARIFY: 'chat',
      };
      const dbCategory = categoryMap[resolvedIntent] || 'chat';
      await markInboundCategory(dbCategory, targetStudent.id);
      await sendReply(aiResult.reply, dbCategory);
      return { inboundMessage, outboundReplies };
    }

    if (FEE_REPLY_PATTERN.test(lower) || chatContext.latestOutbound?.category === 'fee_reminder') {
      await markInboundCategory('fee_query', targetStudent.id);
      const inv = chatContext.pendingInvoices[0];
      const feeMsg = inv
        ? [
            `💳 *Fee Desk — ${settings.school_name}*`,
            '',
            `Hi *${targetStudent.parent_name}*, *${targetStudent.full_name}* (*${targetStudent.class_name} ${targetStudent.class_section}*) currently has *₹${(inv.amount_due - inv.amount_paid).toLocaleString('en-IN')}* due for *${inv.fee_title}* (Invoice ${inv.invoice_no}, Due: ${inv.due_date}).`,
            settings.upi_id
              ? `📲 You can pay via UPI at \`${settings.upi_id}\` and Accounts will send your receipt once updated.`
              : `Please contact the Accounts Desk (*${settings.phone}*) for payment help.`,
          ].join('\n')
        : `🙏 Thanks for checking in, *${targetStudent.parent_name}*! Currently there is no overdue fee alert flagged for *${targetStudent.full_name}*. Contact our Accounts Desk at *${settings.phone}* for receipts or details.`;
      await sendReply(feeMsg, 'fee_query');
      return { inboundMessage, outboundReplies };
    }

    if (TEACHER_NOTE_PATTERN.test(lower)) {
      await markInboundCategory('teacher_note', targetStudent.id);
      await sendReply(
        `👩‍🏫 Thank you, *${targetStudent.parent_name}*! I have shared your note for *${targetStudent.full_name}* (*${targetStudent.class_name} ${targetStudent.class_section}*) with the *Class Teacher*.`,
        'teacher_note'
      );
      return { inboundMessage, outboundReplies };
    }

    if (chatContext.isLatestContextAttendance) {
      await markInboundCategory('attendance', targetStudent.id);
      await sendReply(
        `Hi *${targetStudent.parent_name}*, please confirm: would you like to log a *Leave Request* for *${targetStudent.full_name}* (reply with the reason, e.g. _"Unplanned leave"_ or _"Fever"_) or ask the teacher to verify attendance (reply _"Already in school"_)?`,
        'attendance'
      );
      return { inboundMessage, outboundReplies };
    }
  }

  if (knownStudents.length === 0 && session.step === 'idle' && !intent.isExplicitSchoolQuery && intent.hasLeaveOrDispute) {
    await markInboundCategory('leave_request');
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
      schoolId: opts.schoolId,
      phone,
      topic: 'Started Admission Application',
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(
      `UPDATE whatsapp_sessions SET step = 'collect_parent_name', draft_json = '{}'::jsonb, last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`,
      [inquiry.id, opts.schoolId, phone]
    );
    await sendReply(
      `Wonderful! Let's complete your quick admission inquiry in 30 seconds so I can send your personalized *Admission Form*.\n\n1/5 — What is the *Parent / Guardian's Full Name*?`
    );
    return { inboundMessage, outboundReplies };
  }

  if (wantsCounselor) {
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
      phone,
      topic: 'Requested Counselor Callback',
      parentName: opts.contactName || knownStudent?.parent_name,
      status: 'follow_up',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE admission_inquiries SET dept_notified = TRUE, updated_at = NOW() WHERE id = $1`, [inquiry.id]);
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);

    await sendReply(
      `📞 I have alerted our Admissions Counselor (*${settings.admission_officer_name || 'Admissions Desk'}*) with your number (${phone}).\n\nYou can also call our helpline at *${settings.phone}* between ${settings.school_timings}.\n\nOr reply *APPLY* to get the instant online admission form!`
    );

    if (settings.admission_officer_phone) {
      const alertMsg = await sendWhatsAppMessage({
        schoolId: opts.schoolId,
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
      schoolId: opts.schoolId,
      phone,
      topic: 'Fee Structure Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);
    await sendReply(formatFeesReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsTransport) {
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
      phone,
      topic: 'Transport & Bus Routes Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);
    await sendReply(formatTransportReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsFacilities) {
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
      phone,
      topic: 'Campus & Facilities Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);
    await sendReply(formatFacilitiesReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsClasses) {
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
      phone,
      topic: 'Classes & Curriculum Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);
    await sendReply(await formatClassesReply(opts.schoolId, settings));
    return { inboundMessage, outboundReplies };
  }

  if (wantsProcess) {
    const inquiry = await upsertInquiryFromBot({
      schoolId: opts.schoolId,
      phone,
      topic: 'Admission Process Inquiry',
      parentName: opts.contactName,
      status: 'new',
      existingInquiryId: session.last_inquiry_id,
    });
    await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
      inquiry.id,
      opts.schoolId,
      phone,
    ]);
    await sendReply(formatAdmissionProcessReply(settings));
    return { inboundMessage, outboundReplies };
  }

  if (isGreeting) {
    if (knownStudents.length > 0) {
      await markInboundCategory('chat', knownStudent!.id);
      await sendReply(
        [
          `Namaste *${knownStudent!.parent_name}*! 👋 Welcome to *${settings.school_name}*.`,
          '',
          `How can I help with *${knownStudent!.full_name}* (*${knownStudent!.class_name} ${knownStudent!.class_section}*) today? You can:`,
          `• Reply with a leave reason (e.g. _"Aaj chutti par hai"_)`,
          `• Ask about pending fees, homework, or upcoming exams`,
          `• Send a note for the *Class Teacher*`,
          `• Type *MENU* for admissions/transport/facilities`,
        ].join('\n'),
        'chat'
      );
      return { inboundMessage, outboundReplies };
    }
    await sendReply(buildMainMenu(settings));
    return { inboundMessage, outboundReplies };
  }

  const aiGeneral = await classifyAndReplyWithGemini({
    question: body,
    settings,
    isRegisteredParent: knownStudents.length > 0,
    matchedStudent: knownStudent,
    context: chatContext,
  });
  if (aiGeneral) {
    if (knownStudents.length === 0) {
      if (aiGeneral.intent === 'LEAVE_REQUEST') {
        await markInboundCategory('leave_request');
        await sendReply(
          [
            `⚠️ *Leave Note Could Not Be Linked — ${settings.school_name}*`,
            '',
            `Your WhatsApp number (*${phone}*) is not registered against an active student record yet, so I couldn't forward this leave to a Class Teacher.`,
            `Please ask your School Admin to add *${phone}* under *Students & Parents*, or reply *MENU* for admissions.`,
          ].join('\n'),
          'leave_request'
        );
        return { inboundMessage, outboundReplies };
      }
      if (aiGeneral.intent === 'ADMISSION_INQUIRY' || aiGeneral.intent === 'SCHOOL_INFO') {
        const inquiry = await upsertInquiryFromBot({
          schoolId: opts.schoolId,
          phone,
          topic: `Custom Inquiry: ${body.slice(0, 60)}`,
          parentName: opts.contactName,
          status: 'new',
          existingInquiryId: session.last_inquiry_id,
        });
        await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
          inquiry.id,
          opts.schoolId,
          phone,
        ]);
      }
      await sendReply(aiGeneral.reply, aiGeneral.intent === 'CASUAL_CONVO' ? 'chat' : 'admission_bot');
      return { inboundMessage, outboundReplies };
    }

    await markInboundCategory('chat', knownStudent!.id);
    await sendReply(aiGeneral.reply, 'chat');
    return { inboundMessage, outboundReplies };
  }

  if (knownStudents.length > 0) {
    await markInboundCategory('teacher_note', knownStudent!.id);
    await sendReply(
      [
        `Thank you for messaging *${settings.school_name}*, *${knownStudent!.parent_name}*! We have saved your note for *${knownStudent!.full_name}* (*${knownStudent!.class_name} ${knownStudent!.class_section}*).`,
        '',
        `💡 _For leave approval, include a leave reason (e.g. "Unplanned leave" or "Fever"). Reply *MENU* anytime for fees or transport info._`,
      ].join('\n'),
      'teacher_note'
    );
    return { inboundMessage, outboundReplies };
  }

  const inquiry = await upsertInquiryFromBot({
    schoolId: opts.schoolId,
    phone,
    topic: `General Inquiry: ${body.slice(0, 60)}`,
    parentName: opts.contactName,
    status: 'new',
    existingInquiryId: session.last_inquiry_id,
  });
  await db.query(`UPDATE whatsapp_sessions SET last_inquiry_id = $1, updated_at = NOW() WHERE school_id = $2 AND phone = $3`, [
    inquiry.id,
    opts.schoolId,
    phone,
  ]);
  await sendReply(
    `Thank you for messaging *${settings.school_name}*! I've logged your query for our Admissions team.\n\nMeanwhile, choose an option below:\n\n${buildMainMenu(settings)}`
  );
  return { inboundMessage, outboundReplies };
}
