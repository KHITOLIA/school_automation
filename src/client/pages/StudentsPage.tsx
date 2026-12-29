import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Download, ExternalLink, Loader2, Plus, Search, Trash2, Upload, Users, X } from 'lucide-react';
import { api, formatDateTime, formatINR, getStoredUser } from '../lib/api';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';

export const StudentsPage: React.FC = () => {
  const user = getStoredUser();
  const effectiveRole = user?.role === 'super_admin' ? 'admin' : user?.role;
  const isTeacher = effectiveRole === 'teacher';
  const canManageClasses = !effectiveRole || ['admin', 'admission'].includes(effectiveRole);
  const canManageStudents = !effectiveRole || ['admin', 'teacher', 'admission'].includes(effectiveRole);

  const [classes, setClasses] = useState<any[]>([]);
  const [teachersList, setTeachersList] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
  const [rollSearch, setRollSearch] = useState('');
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showAddClass, setShowAddClass] = useState(false);
  const [showCsv, setShowCsv] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingClass, setSavingClass] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Student-wise Roll No Progress Modal
  const [progressOpen, setProgressOpen] = useState(false);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressData, setProgressData] = useState<any>(null);

  const [classForm, setClassForm] = useState({ name: '', section: 'A', classTeacherName: '', teacherIds: [] as number[] });
  const [studentForm, setStudentForm] = useState({
    admissionNo: '',
    rollNo: '',
    fullName: '',
    classId: '',
    parentName: '',
    parentWhatsapp: '',
    parentEmail: '',
    transportOpted: false,
    transportRoute: '',
    monthlyFeeAmount: 4500,
  });

  const load = async () => {
    try {
      const [cRes, sRes, uRes] = await Promise.all([
        api.get('/api/classes'),
        api.get(
          `/api/students?classId=${selectedClass}&rollNo=${encodeURIComponent(rollSearch)}&search=${encodeURIComponent(search)}`
        ),
        effectiveRole === 'admin' ? api.get('/api/auth/users').catch(() => ({ users: [] })) : Promise.resolve({ users: [] }),
      ]);
      const loadedClasses = cRes.classes || [];
      setClasses(loadedClasses);
      setStudents(sRes.students || []);
      setTeachersList((uRes.users || []).filter((u: any) => u.role === 'teacher'));
      if (loadedClasses.length) {
        setStudentForm((prev) => (prev.classId ? prev : { ...prev, classId: String(loadedClasses[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load directory.');
    }
  };

  useEffect(() => {
    load();
  }, [selectedClass, search, rollSearch]);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const openProgress = async (studentId: number) => {
    setProgressOpen(true);
    setProgressLoading(true);
    setProgressData(null);
    try {
      const res = await api.get(`/api/students/${studentId}/progress`);
      setProgressData(res);
    } catch (err: any) {
      setError(err?.message || 'Could not load student progress report.');
      setProgressOpen(false);
    } finally {
      setProgressLoading(false);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingClass(true);
    try {
      const res = await api.post('/api/classes', classForm);
      const createdId = res.classItem?.id ? String(res.classItem.id) : '';
      setClassForm({ name: '', section: 'A', classTeacherName: '', teacherIds: [] });
      setShowAddClass(false);
      if (createdId) {
        setStudentForm((prev) => ({ ...prev, classId: prev.classId || createdId }));
      }
      notify(`Class "${res.classItem?.name || classForm.name} ${res.classItem?.section || classForm.section}" added.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not create class.');
    } finally {
      setSavingClass(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!studentForm.classId) {
      setError('Select a class first.');
      return;
    }
    setSavingStudent(true);
    try {
      await api.post('/api/students', {
        ...studentForm,
        classId: Number(studentForm.classId),
        monthlyFeeAmount: Number(studentForm.monthlyFeeAmount || 0),
      });
      setShowAddStudent(false);
      setStudentForm({
        admissionNo: '',
        rollNo: '',
        fullName: '',
        classId: classes[0]?.id ? String(classes[0].id) : String(studentForm.classId),
        parentName: '',
        parentWhatsapp: '',
        parentEmail: '',
        transportOpted: false,
        transportRoute: '',
        monthlyFeeAmount: 4500,
      });
      notify('Student saved.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not add student.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setImportingCsv(true);
    try {
      const res = await api.post('/api/students/import-csv', { csvText });
      setShowCsv(false);
      setCsvText('');
      notify(`Imported ${res.imported} students.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    setDeletingId(id);
    try {
      await api.delete(`/api/students/${id}`);
      notify('Student removed.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete student.');
    } finally {
      setDeletingId(null);
    }
  };

  const progressModal = progressOpen
    ? createPortal(
        <div
          className="fixed inset-0 z-50 bg-[#232B24]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setProgressOpen(false)}
        >
          <div
            className="w-full max-w-3xl bg-[#F4EDE0] rounded-2xl border border-[#48554A]/25 shadow-2xl overflow-hidden text-[#1E2720] my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-br from-[#58665A] to-[#48554A] text-[#FAF5EB] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#DCE5DA]">
                  Student Progress Report · {progressData?.student?.class_name || ''} {progressData?.student?.class_section || ''}
                </div>
                <h2 className="text-lg font-bold mt-0.5">
                  {progressLoading
                    ? 'Loading student progress...'
                    : `${progressData?.student?.roll_no ? `Roll #${progressData.student.roll_no} · ` : ''}${progressData?.student?.full_name || ''}`}
                </h2>
                {progressData?.student && (
                  <p className="text-xs text-[#DCE5DA] mt-0.5">
                    Adm No: {progressData.student.admission_no} · Parent: {progressData.student.parent_name} ({progressData.student.parent_whatsapp})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setProgressOpen(false)}
                className="p-1.5 rounded-lg bg-[#F4EDE0]/15 text-[#FAF5EB] hover:bg-[#72182E] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 overflow-y-auto">
              {progressLoading || !progressData ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs font-semibold text-[#556358]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#72182E]" /> Loading records...
                </div>
              ) : (
                <>
                  {/* 4 Key Progress Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-3.5">
                      <div className="text-[11px] font-semibold text-[#556358]">Attendance</div>
                      <div className="text-xl font-bold text-[#1E2720] mt-0.5 tabular-nums">
                        {progressData.attendance.attendancePct !== null ? `${progressData.attendance.attendancePct}%` : '—'}
                      </div>
                      <div className="text-[11px] text-[#556358] mt-0.5">
                        {progressData.attendance.presentDays}P · {progressData.attendance.absentDays}A · {progressData.attendance.leaveDays}L
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-3.5">
                      <div className="text-[11px] font-semibold text-[#556358]">Latest Exam</div>
                      <div className="text-xl font-bold text-[#72182E] mt-0.5 tabular-nums">
                        {progressData.results?.[0]
                          ? `${Number(progressData.results[0].percentage).toFixed(1)}%`
                          : '—'}
                      </div>
                      <div className="text-[11px] text-[#556358] mt-0.5">
                        {progressData.results?.[0]
                          ? `Grade ${progressData.results[0].overall_grade}${progressData.results[0].rank_in_class ? ` · Rank #${progressData.results[0].rank_in_class}` : ''}`
                          : 'No marks yet'}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-3.5">
                      <div className="text-[11px] font-semibold text-[#556358]">Assessments</div>
                      <div className="text-xl font-bold text-[#1E2720] mt-0.5 tabular-nums">
                        {progressData.results?.length || 0}
                      </div>
                      <div className="text-[11px] text-[#556358] mt-0.5">
                        {progressData.homeworkCount} class homework
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-3.5">
                      <div className="text-[11px] font-semibold text-[#556358]">Leaves &amp; Exits</div>
                      <div className="text-xl font-bold text-[#1E2720] mt-0.5 tabular-nums">
                        {(progressData.leaves?.length || 0) + (progressData.gatePasses?.length || 0)}
                      </div>
                      <div className="text-[11px] text-[#556358] mt-0.5">
                        {progressData.leaves?.length || 0} leaves · {progressData.gatePasses?.length || 0} passes
                      </div>
                    </div>
                  </div>

                  {/* Exam Results Breakdown */}
                  <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-4 space-y-3">
                    <div className="text-xs font-bold text-[#1E2720]">Exam &amp; Subject Performance</div>
                    {progressData.results.length === 0 ? (
                      <div className="text-xs text-[#556358] py-3">No exam results recorded yet.</div>
                    ) : (
                      <div className="space-y-3">
                        {progressData.results.map((r: any) => (
                          <div key={r.id} className="rounded-xl border border-[#48554A]/15 bg-[#F4EDE0]/60 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="text-xs font-bold text-[#1E2720]">{r.exam_cycle}</span>
                                <span className="ml-2 text-xs font-bold text-[#72182E]">
                                  {r.total_obtained}/{r.total_max} ({Number(r.percentage).toFixed(1)}% · {r.overall_grade})
                                </span>
                              </div>
                              <a
                                href={`/report-card/${r.result_token}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#72182E] hover:underline"
                              >
                                Report Card <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(r.subjects_json || []).map((sub: any, idx: number) => (
                                <span
                                  key={idx}
                                  className="px-2 py-1 rounded-lg bg-[#FAF6EC] border border-[#48554A]/15 text-[11px] font-semibold text-[#1E2720]"
                                >
                                  {sub.subject}: {sub.marksObtained}/{sub.maxMarks} ({sub.grade})
                                </span>
                              ))}
                            </div>
                            {r.teacher_remarks && (
                              <div className="text-[11px] text-[#556358]">Remarks: {r.teacher_remarks}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Attendance & Gate Activity */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-4 space-y-2">
                      <div className="text-xs font-bold text-[#1E2720]">Recent Attendance</div>
                      {progressData.attendance.recent.length === 0 ? (
                        <div className="text-xs text-[#556358] py-2">No attendance marked yet.</div>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {progressData.attendance.recent.map((a: any, idx: number) => (
                            <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-[#48554A]/10 last:border-0">
                              <span className="font-mono text-[#556358]">{a.attendance_date}</span>
                              <span
                                className={`ep-keep-status px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  a.status === 'present'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : a.status === 'absent'
                                      ? 'bg-rose-100 text-rose-800'
                                      : a.status === 'late'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {a.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#FAF6EC] border border-[#48554A]/20 p-4 space-y-2">
                      <div className="text-xs font-bold text-[#1E2720]">
                        {progressData.fees?.length > 0 ? 'Fee Ledger' : 'Leaves & Early Pickups'}
                      </div>
                      {progressData.fees?.length > 0 ? (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {progressData.fees.map((f: any) => (
                            <div key={f.id} className="flex items-center justify-between text-xs py-1 border-b border-[#48554A]/10 last:border-0">
                              <span className="font-medium truncate mr-2">{f.fee_title}</span>
                              <span className="font-bold shrink-0">{formatINR(f.amount_due)} ({f.status})</span>
                            </div>
                          ))}
                        </div>
                      ) : progressData.leaves.length === 0 && progressData.gatePasses.length === 0 ? (
                        <div className="text-xs text-[#556358] py-2">No leave requests or gate passes.</div>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
                          {progressData.leaves.map((l: any) => (
                            <div key={`l-${l.id}`} className="py-1 border-b border-[#48554A]/10">
                              Leave ({l.from_date}): <strong>{l.status}</strong> — {l.reason}
                            </div>
                          ))}
                          {progressData.gatePasses.map((g: any) => (
                            <div key={`g-${g.id}`} className="py-1 border-b border-[#48554A]/10">
                              Gate Pass {g.pass_code} · {g.pickup_by_name} ({formatDateTime(g.created_at)})
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Students &amp; Roll-No Progress</h1>
          <p className="text-xs text-slate-500">
            Classes (LKG–12), student directory &amp; individual progress reports.
          </p>
        </div>
        {canManageStudents && (
          <div className="flex flex-wrap gap-2">
            {canManageClasses && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setShowAddClass(!showAddClass);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                + Add Section
              </button>
            )}
            {(!isTeacher || classes.length > 0) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowCsv(!showCsv);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> CSV Import
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowAddStudent(!showAddStudent);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Student
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          ⚠️ {error}
        </div>
      )}

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {isTeacher && classes.length === 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          No classes assigned yet. Ask Admin to assign classes under <strong>School &amp; API Setup → Staff Accounts</strong>.
        </div>
      )}

      {canManageClasses && showAddClass && (
        <form onSubmit={handleAddClass} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Name *</label>
              <input
                required
                placeholder="e.g. Class 7"
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Section *</label>
              <input
                required
                placeholder="e.g. B"
                value={classForm.section}
                onChange={(e) => setClassForm({ ...classForm, section: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Teacher</label>
              <input
                placeholder="e.g. Anita Sharma"
                value={classForm.classTeacherName}
                onChange={(e) => setClassForm({ ...classForm, classTeacherName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingClass}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-2.5 cursor-pointer disabled:opacity-60"
            >
              {savingClass ? 'Adding...' : 'Add Section'}
            </button>
          </div>
          {teachersList.length > 0 && (
            <div className="pt-2 border-t border-slate-100 max-w-sm">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Assign Teachers</label>
              <MultiSelectDropdown
                options={teachersList.map((t) => ({ id: t.id, label: t.name, sublabel: t.subjects || t.email }))}
                selectedIds={classForm.teacherIds}
                onChange={(ids) => setClassForm({ ...classForm, teacherIds: ids })}
                placeholder="Select teachers..."
                searchPlaceholder="Search teacher..."
              />
            </div>
          )}
        </form>
      )}

      {canManageStudents && showCsv && (!isTeacher || classes.length > 0) && (
        <form onSubmit={handleCsvImport} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-800">Bulk CSV Import</div>
            <a
              href="/api/students/sample-csv"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              <Download className="w-3.5 h-3.5" /> Sample CSV
            </a>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              CSV Rows * (full_name, parent_whatsapp, class_name)
            </label>
            <textarea
              rows={4}
              required
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="admission_no,roll_no,full_name,class_name,section,parent_name,parent_whatsapp,parent_email,transport_opted,transport_route,monthly_fee_amount"
              className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={importingCsv}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {importingCsv ? 'Importing...' : 'Import'}
            </button>
          </div>
        </form>
      )}

      {canManageStudents && showAddStudent && (!isTeacher || classes.length > 0) && (
        <form onSubmit={handleAddStudent} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admission No *</label>
              <input
                required
                placeholder="e.g. DHPS-2699"
                value={studentForm.admissionNo}
                onChange={(e) => setStudentForm({ ...studentForm, admissionNo: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Roll No</label>
              <input
                placeholder="e.g. 12"
                value={studentForm.rollNo}
                onChange={(e) => setStudentForm({ ...studentForm, rollNo: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student Name *</label>
              <input
                required
                minLength={2}
                placeholder="e.g. Aarav Verma"
                value={studentForm.fullName}
                onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class *</label>
              <select
                required
                value={studentForm.classId}
                onChange={(e) => setStudentForm({ ...studentForm, classId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select Class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.section}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Parent Name *</label>
              <input
                required
                minLength={2}
                placeholder="e.g. Rajesh Verma"
                value={studentForm.parentName}
                onChange={(e) => setStudentForm({ ...studentForm, parentName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Parent WhatsApp *</label>
              <input
                required
                minLength={8}
                placeholder="e.g. +919876543210"
                value={studentForm.parentWhatsapp}
                onChange={(e) => setStudentForm({ ...studentForm, parentWhatsapp: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Monthly Fee (₹)</label>
              <input
                type="number"
                min={0}
                placeholder="4500"
                value={studentForm.monthlyFeeAmount}
                onChange={(e) => setStudentForm({ ...studentForm, monthlyFeeAmount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingStudent}
              className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold py-2.5 cursor-pointer disabled:opacity-60"
            >
              {savingStudent ? 'Saving...' : 'Save Student'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, Adm No, WhatsApp..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <input
          value={rollSearch}
          onChange={(e) => setRollSearch(e.target.value)}
          placeholder="Roll No..."
          className="w-28 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono"
        />
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
        >
          <option value="">All Assigned Classes ({students.length})</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.section} ({c.student_count})
            </option>
          ))}
        </select>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="px-4 py-3">Roll No</th>
              <th className="px-4 py-3">Student &amp; Adm No</th>
              <th className="px-4 py-3">Class</th>
              <th className="px-4 py-3">Parent &amp; WhatsApp</th>
              <th className="px-4 py-3">Progress Summary</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono font-bold text-[#72182E] whitespace-nowrap">
                  {s.roll_no ? `#${s.roll_no}` : '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="font-bold text-slate-900">{s.full_name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{s.admission_no}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold whitespace-nowrap">
                    {s.class_name} {s.class_section}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-800">{s.parent_name}</div>
                  <div className="text-emerald-700 font-mono">{s.parent_whatsapp}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      Att: {s.attendance_pct !== null && s.attendance_pct !== undefined ? `${s.attendance_pct}%` : '—'}
                    </span>
                    {s.latest_pct !== null && s.latest_pct !== undefined ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#72182E]/10 text-[#72182E] text-[11px] font-bold">
                        {Number(s.latest_pct).toFixed(0)}% ({s.latest_grade})
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">No marks</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openProgress(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-[11px] font-semibold cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" /> Progress
                    </button>
                    {canManageStudents && (
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => handleDelete(s.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                        title="Delete Student"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {students.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  <Users className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                  No students matched your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {progressModal}
    </div>
  );
};
