import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, ExternalLink, Plus, Send, Trash2 } from 'lucide-react';
import { api, apiUrl, formatDispatchResult, getStoredUser, isNativeApp } from '../lib/api';

export const ResultsPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const [results, setResults] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [examCycle, setExamCycle] = useState('Unit Test 1 - 2026');
  const [studentId, setStudentId] = useState('');
  const [subjects, setSubjects] = useState([
    { subject: 'Mathematics', marksObtained: 88, maxMarks: 100 },
    { subject: 'Science', marksObtained: 85, maxMarks: 100 },
    { subject: 'English', marksObtained: 90, maxMarks: 100 },
  ]);
  const [rankInClass, setRankInClass] = useState('');
  const [attendancePct, setAttendancePct] = useState('94');
  const [attendanceSyncNote, setAttendanceSyncNote] = useState<string | null>(null);
  const [teacherRemarks, setTeacherRemarks] = useState('');
  const [publishAndSend, setPublishAndSend] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const [rRes, sRes] = await Promise.all([api.get('/api/results'), api.get('/api/students')]);
      setResults(rRes.results || []);
      setStudents(sRes.students || []);
      if (sRes.students?.length) {
        setStudentId((prev) => prev || String(sRes.students[0].id));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load results');
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!studentId) {
      setAttendanceSyncNote(null);
      return;
    }
    let cancelled = false;
    api
      .get(`/api/attendance/summary?studentId=${studentId}`)
      .then((res) => {
        if (cancelled) return;
        if (res && Number(res.totalDays) > 0 && res.attendancePct !== null && res.attendancePct !== undefined) {
          setAttendancePct(String(res.attendancePct));
          setAttendanceSyncNote(`Auto-synced from ${res.attendedDays}/${res.totalDays} attendance days (${res.attendancePct}%)`);
        } else {
          setAttendanceSyncNote(null);
        }
      })
      .catch(() => {
        if (!cancelled) setAttendanceSyncNote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!studentId) {
      setError('Please add and select a student first before entering marks.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/results', {
        examCycle,
        studentId: Number(studentId),
        subjects: subjects.map((s) => ({
          subject: s.subject,
          marksObtained: Number(s.marksObtained),
          maxMarks: Number(s.maxMarks),
        })),
        rankInClass: rankInClass ? Number(rankInClass) : null,
        attendancePct: attendancePct ? Number(attendancePct) : null,
        teacherRemarks,
        publishAndSend,
      });
      setTeacherRemarks('');
      if (publishAndSend) {
        const outcome = formatDispatchResult(res, 'Marks saved & personalized subject-wise report card sent to parent on WhatsApp!');
        if (outcome.ok) notify(outcome.message);
        else setError(outcome.message);
      } else {
        notify('Marks saved as draft.');
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkPublish = async () => {
    setError(null);
    try {
      const res = await api.post('/api/results/bulk-publish', {});
      const outcome = formatDispatchResult(res, `Published & sent ${res.sentCount} pending marks card(s) on WhatsApp!`);
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to bulk publish marks.');
    }
  };

  const totalObt = subjects.reduce((a, b) => a + Number(b.marksObtained || 0), 0);
  const totalMax = subjects.reduce((a, b) => a + Number(b.maxMarks || 0), 0);
  const livePct = totalMax > 0 ? ((totalObt / totalMax) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Exam Results & Personalized WhatsApp Marks Cards</h1>
          <p className="text-xs text-slate-500">
            Every parent receives their child's exact subject-wise marks, grade, remarks, and printable report card link.
          </p>
        </div>
        <button
          onClick={handleBulkPublish}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Publish & Send All Pending
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          ⚠️ {error}
        </div>
      )}

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {students.length === 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          {isTeacher
            ? 'No students in your assigned classes yet. Ask Admin to assign your classes or add students first.'
            : 'No students enrolled yet. Go to Students & Parents to add students before entering marks.'}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSaveMarks} className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Award className="w-4 h-4 text-emerald-700" />
              Enter Student Marks
            </div>
            <span className="text-xs font-bold text-[#72182E] bg-[#72182E]/10 border border-[#72182E]/25 px-2.5 py-1 rounded-full">
              {totalObt}/{totalMax} ({livePct}%)
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Exam Cycle / Term Name *</label>
            <input
              required
              placeholder="e.g. Unit Test 1 - 2026"
              value={examCycle}
              onChange={(e) => setExamCycle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Select Student *</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">{students.length === 0 ? 'Add students first' : 'Choose a student'}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} — {s.class_name} {s.class_section} ({s.parent_name})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Subject-Wise Marks</span>
              <button
                type="button"
                onClick={() => setSubjects([...subjects, { subject: 'Social Studies', marksObtained: 80, maxMarks: 100 }])}
                className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Subject
              </button>
            </div>
            <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold text-slate-500 px-0.5">
              <span className="col-span-6">Subject Name *</span>
              <span className="col-span-2 text-center">Scored *</span>
              <span className="col-span-3 text-center">Max Marks *</span>
              <span className="col-span-1" />
            </div>
            {subjects.map((sub, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  required
                  placeholder="e.g. Mathematics"
                  value={sub.subject}
                  onChange={(e) => {
                    const next = [...subjects];
                    next[idx].subject = e.target.value;
                    setSubjects(next);
                  }}
                  className="col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  required
                  placeholder="e.g. 88"
                  value={sub.marksObtained}
                  onChange={(e) => {
                    const next = [...subjects];
                    next[idx].marksObtained = Number(e.target.value);
                    setSubjects(next);
                  }}
                  className="col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-center"
                />
                <input
                  type="number"
                  required
                  placeholder="e.g. 100"
                  value={sub.maxMarks}
                  onChange={(e) => {
                    const next = [...subjects];
                    next[idx].maxMarks = Number(e.target.value);
                    setSubjects(next);
                  }}
                  className="col-span-3 rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-center"
                />
                <button
                  type="button"
                  onClick={() => setSubjects(subjects.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Rank (Optional)</label>
              <input
                type="number"
                placeholder="e.g. 3"
                value={rankInClass}
                onChange={(e) => setRankInClass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Attendance % (Optional)</label>
              <input
                type="number"
                placeholder="e.g. 94"
                value={attendancePct}
                onChange={(e) => setAttendancePct(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              {attendanceSyncNote && (
                <p className="text-[10px] text-emerald-700 font-semibold mt-1">{attendanceSyncNote}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Teacher Remarks / Feedback (Optional)</label>
            <textarea
              rows={2}
              placeholder="e.g. Very good progress in Mathematics, keep practicing Science diagrams."
              value={teacherRemarks}
              onChange={(e) => setTeacherRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2.5">
            <input
              type="checkbox"
              checked={publishAndSend}
              onChange={(e) => setPublishAndSend(e.target.checked)}
            />
            Publish & immediately send subject-wise marks on WhatsApp
          </label>

          <button
            type="submit"
            disabled={saving || !studentId}
            className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Marks & Report Card'}
          </button>
        </form>

        {/* Results Ledger */}
        <div className="lg:col-span-7 space-y-3">
          {results.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900">{r.student_name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      {r.class_name} {r.class_section}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {Number(r.percentage).toFixed(1)}% · Grade {r.overall_grade}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {r.exam_cycle} · Parent: {r.parent_name} ({r.parent_whatsapp})
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={isNativeApp() ? apiUrl(`/report-card/${r.result_token}`) : `/report-card/${r.result_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3 h-3" /> Report Card
                  </a>
                  <button
                    onClick={async () => {
                      setError(null);
                      try {
                        const res = await api.post(`/api/results/${r.id}/send`);
                        const outcome = formatDispatchResult(
                          res,
                          `Sent ${r.student_name}'s marks card to ${r.parent_name} on WhatsApp!`
                        );
                        if (outcome.ok) notify(outcome.message);
                        else setError(outcome.message);
                        await load();
                      } catch (err: any) {
                        setError(err?.message || 'Failed to send report card.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
                  >
                    <Send className="w-3 h-3" /> {r.whatsapp_sent ? 'Resend' : 'Send WhatsApp'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(r.subjects_json || []).map((s: any, i: number) => (
                  <div key={i} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
                    <span className="font-semibold text-slate-700">{s.subject}:</span>{' '}
                    <span className="font-bold text-slate-900">
                      {s.marksObtained}/{s.maxMarks}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                <span>{r.teacher_remarks || 'No remarks'}</span>
                {r.whatsapp_sent ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Sent on WhatsApp
                  </span>
                ) : (
                  <span className="text-amber-700 font-semibold">Pending WhatsApp Dispatch</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
