import React, { useEffect, useState } from 'react';
import { BellRing, CalendarClock, FileSpreadsheet, FileText, Send, Share2, Trash2 } from 'lucide-react';
import { api, formatDateTime, getStoredUser } from '../lib/api';
import { FileUploadField } from '../components/FileUploadField';

export const ExamsPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const [tab, setTab] = useState<'schedule' | 'sheets'>('schedule');
  const [classes, setClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const [examForm, setExamForm] = useState({
    examName: 'Half-Yearly Examination',
    classId: '',
    subject: 'Science',
    examDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    startTime: '09:00 AM - 12:00 PM',
    room: 'Hall A-101',
    maxMarks: 100,
    passingMarks: 33,
    syllabus: '',
    sendNow: true,
  });

  const [sheetForm, setSheetForm] = useState({
    classId: '',
    subject: 'Mathematics',
    materialType: 'worksheet',
    title: '',
    description: '',
    autoShare: true,
  });
  const [sheetFile, setSheetFile] = useState<{ id: string; name: string } | null>(null);

  const load = async () => {
    const [cRes, eRes, mRes] = await Promise.all([
      api.get('/api/classes'),
      api.get('/api/exams'),
      api.get('/api/materials'),
    ]);
    setClasses(cRes.classes || []);
    setExams(eRes.exams || []);
    setMaterials(mRes.materials || []);
    if (!examForm.classId && cRes.classes?.length) {
      const firstId = String(cRes.classes[0].id);
      setExamForm((p) => ({ ...p, classId: firstId }));
      setSheetForm((p) => ({ ...p, classId: firstId }));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleAddExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/api/exams', {
      ...examForm,
      classId: Number(examForm.classId),
      maxMarks: Number(examForm.maxMarks),
      passingMarks: Number(examForm.passingMarks),
    });
    setExamForm((p) => ({ ...p, syllabus: '' }));
    notify(
      examForm.sendNow
        ? `Exam scheduled & syllabus alert sent to ${res.sentCount} parents on WhatsApp!`
        : 'Exam scheduled for automatic reminders.'
    );
    load();
  };

  const handleRemindExam = async (id: number) => {
    const res = await api.post(`/api/exams/${id}/remind`);
    notify(`Exam date & syllabus reminder sent to ${res.sentCount} parents on WhatsApp!`);
    load();
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/api/materials', {
      ...sheetForm,
      classId: Number(sheetForm.classId),
      fileId: sheetFile?.id || null,
      fileName: sheetFile?.name || null,
    });
    setSheetForm((p) => ({ ...p, title: '', description: '' }));
    setSheetFile(null);
    notify(
      sheetForm.autoShare
        ? `Sheet uploaded & shared on WhatsApp with ${res.sentCount} parents!`
        : 'Sheet saved.'
    );
    load();
  };

  const handleShareMaterial = async (id: number) => {
    const res = await api.post(`/api/materials/${id}/share`);
    notify(`Shared worksheet/exam sheet to ${res.sentCount} parents on WhatsApp!`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Exams, Auto-Reminders & Worksheets</h1>
          <p className="text-xs text-slate-500">
            Schedule exams for automatic date + syllabus reminders, and share exam sheets or practice worksheets on WhatsApp.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            onClick={() => setTab('schedule')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'schedule' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Exam Dates & Reminders
          </button>
          <button
            onClick={() => setTab('sheets')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'sheets' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Exam Sheets & Worksheets
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {classes.length === 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          {isTeacher
            ? 'No classes assigned to you yet. Ask your School Admin to assign your classes under School & API Setup → Staff Accounts.'
            : 'No classes found yet. Go to Students & Parents to create a class and add students first.'}
        </div>
      )}

      {tab === 'schedule' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddExam} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarClock className="w-4 h-4 text-emerald-700" />
              Schedule Exam & Syllabus
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Exam Name / Term *</label>
              <input
                required
                placeholder="e.g. Half-Yearly Examination"
                value={examForm.examName}
                onChange={(e) => setExamForm({ ...examForm, examName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class &amp; Section *</label>
                <select
                  value={examForm.classId}
                  onChange={(e) => setExamForm({ ...examForm, classId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">{classes.length === 0 ? 'Create a class first' : 'Select Class'}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subject Name *</label>
                <input
                  required
                  placeholder="e.g. Science"
                  value={examForm.subject}
                  onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Exam Date *</label>
                <input
                  type="date"
                  required
                  value={examForm.examDate}
                  onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Exam Timing *</label>
                <input
                  required
                  placeholder="e.g. 09:00 AM - 12:00 PM"
                  value={examForm.startTime}
                  onChange={(e) => setExamForm({ ...examForm, startTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Room / Hall</label>
                <input
                  placeholder="e.g. Hall A-101"
                  value={examForm.room}
                  onChange={(e) => setExamForm({ ...examForm, room: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Max Marks *</label>
                <input
                  type="number"
                  placeholder="e.g. 100"
                  value={examForm.maxMarks}
                  onChange={(e) => setExamForm({ ...examForm, maxMarks: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Passing Marks *</label>
                <input
                  type="number"
                  placeholder="e.g. 33"
                  value={examForm.passingMarks}
                  onChange={(e) => setExamForm({ ...examForm, passingMarks: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Syllabus Chapters &amp; Topics *</label>
              <textarea
                required
                rows={3}
                placeholder="e.g. Chapters 1 to 5 (Photosynthesis, Force, Motion)..."
                value={examForm.syllabus}
                onChange={(e) => setExamForm({ ...examForm, syllabus: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2.5">
              <input
                type="checkbox"
                checked={examForm.sendNow}
                onChange={(e) => setExamForm({ ...examForm, sendNow: e.target.checked })}
              />
              Send initial exam schedule & syllabus on WhatsApp now (auto-reminders still run 7d, 2d & morning-of)
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              Save Exam Schedule
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {exams.map((ex) => (
              <div key={ex.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                        {ex.class_name} {ex.class_section}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                        {ex.exam_date} · {ex.start_time}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">
                      {ex.subject} — {ex.exam_name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleRemindExam(ex.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5" /> Remind Now
                    </button>
                    <button
                      onClick={async () => {
                        await api.delete(`/api/exams/${ex.id}`);
                        load();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  <strong>Syllabus:</strong> {ex.syllabus}
                </p>
                <div className="text-[11px] text-slate-400">
                  Max Marks: {ex.max_marks} · Room: {ex.room || 'TBD'} · Auto-tiers sent:{' '}
                  {Array.isArray(ex.last_reminder_days_sent) && ex.last_reminder_days_sent.length > 0
                    ? ex.last_reminder_days_sent.map((d: number) => `${d}d`).join(', ')
                    : 'Scheduled'}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddMaterial} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Upload Exam Sheet / Practice Worksheet
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class &amp; Section *</label>
                <select
                  value={sheetForm.classId}
                  onChange={(e) => setSheetForm({ ...sheetForm, classId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">{classes.length === 0 ? 'Create a class first' : 'Select Class'}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Material Type *</label>
                <select
                  value={sheetForm.materialType}
                  onChange={(e) => setSheetForm({ ...sheetForm, materialType: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="worksheet">Practice Worksheet</option>
                  <option value="exam_sheet">Exam Sheet / Question Paper</option>
                  <option value="answer_key">Answer Key</option>
                  <option value="syllabus_pdf">Syllabus PDF</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subject Name *</label>
              <input
                required
                placeholder="e.g. Science / Mathematics"
                value={sheetForm.subject}
                onChange={(e) => setSheetForm({ ...sheetForm, subject: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sheet / Worksheet Title *</label>
              <input
                required
                placeholder="e.g. Half-Yearly Sample Paper Set A"
                value={sheetForm.title}
                onChange={(e) => setSheetForm({ ...sheetForm, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Instructions for Students (Optional)</label>
              <textarea
                rows={2}
                placeholder="e.g. Solve Section A & B in practice notebook before Monday."
                value={sheetForm.description}
                onChange={(e) => setSheetForm({ ...sheetForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <FileUploadField category="worksheet" label="Upload PDF / Exam Sheet Image" value={sheetFile} onChange={setSheetFile} />
            <label className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2.5">
              <input
                type="checkbox"
                checked={sheetForm.autoShare}
                onChange={(e) => setSheetForm({ ...sheetForm, autoShare: e.target.checked })}
              />
              Automatically share with all parents & students on WhatsApp
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> Upload & Share on WhatsApp
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {materials.map((m) => (
              <div key={m.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                        {m.class_name} {m.class_section}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold uppercase">
                        {m.material_type.replace('_', ' ')}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700">{m.subject}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">{m.title}</h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleShareMaterial(m.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" /> Share
                    </button>
                    <button
                      onClick={async () => {
                        await api.delete(`/api/materials/${m.id}`);
                        load();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {m.description && <p className="text-xs text-slate-600">{m.description}</p>}
                {m.file_id && (
                  <a
                    href={`/api/files/${m.file_id}/${encodeURIComponent(m.file_name || 'sheet.pdf')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1"
                  >
                    <FileText className="w-3.5 h-3.5" /> {m.file_name}
                  </a>
                )}
                <div className="text-[11px] text-slate-400 pt-1">
                  Shared with {m.shared_count} parents · {formatDateTime(m.created_at)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
