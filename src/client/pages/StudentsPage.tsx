import React, { useEffect, useState } from 'react';
import { Download, Plus, Search, Trash2, Upload, Users } from 'lucide-react';
import { api, apiUrl, formatINR, getStoredUser } from '../lib/api';

export const StudentsPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const canManageClasses = !user || ['admin', 'admission'].includes(user.role);
  const canManageStudents = !user || ['admin', 'teacher', 'admission'].includes(user.role);

  const [classes, setClasses] = useState<any[]>([]);
  const [teachersList, setTeachersList] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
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
        api.get(`/api/students?classId=${selectedClass}&search=${encodeURIComponent(search)}`),
        user?.role === 'admin' ? api.get('/api/auth/users').catch(() => ({ users: [] })) : Promise.resolve({ users: [] }),
      ]);
      const loadedClasses = cRes.classes || [];
      setClasses(loadedClasses);
      setStudents(sRes.students || []);
      setTeachersList((uRes.users || []).filter((u: any) => u.role === 'teacher'));
      if (loadedClasses.length) {
        setStudentForm((prev) => (prev.classId ? prev : { ...prev, classId: String(loadedClasses[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load classes and students.');
    }
  };

  useEffect(() => {
    load();
  }, [selectedClass, search]);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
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
      notify(`Class "${res.classItem?.name || classForm.name} ${res.classItem?.section || classForm.section}" created.`);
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
      setError('Please create and select a class first before saving a student.');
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
      notify('Student & Parent WhatsApp added!');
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
      notify(`Imported ${res.imported} students successfully!`);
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
      notify('Student deleted.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete student.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Students, Classes & Parent WhatsApp Directory</h1>
          <p className="text-xs text-slate-500">
            Every automated homework, exam, diary, marks card, and fee reminder routes to these parent WhatsApp numbers.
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
                + Add Class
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
                  <Upload className="w-3.5 h-3.5" /> Bulk CSV Import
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
          No classes have been assigned to you yet. Ask your School Admin to assign your classes under{' '}
          <strong>School &amp; API Setup → Staff Accounts</strong>.
        </div>
      )}

      {canManageClasses && classes.length === 0 && !showAddClass && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-amber-900">
          <span>No classes found yet. Create a class first before adding individual students.</span>
          <button
            type="button"
            onClick={() => setShowAddClass(true)}
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold cursor-pointer"
          >
            + Create First Class
          </button>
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
                placeholder="e.g. A, B, or C"
                value={classForm.section}
                onChange={(e) => setClassForm({ ...classForm, section: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Teacher Name (Optional)</label>
              <input
                placeholder="e.g. Mrs. Anita Sharma"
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
              {savingClass ? 'Creating...' : 'Create Class'}
            </button>
          </div>
          {teachersList.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Assign Teacher Access (Optional — selected teachers can view &amp; manage this class):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {teachersList.map((t) => {
                  const checked = classForm.teacherIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        checked
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setClassForm({
                            ...classForm,
                            teacherIds: checked
                              ? classForm.teacherIds.filter((id) => id !== t.id)
                              : [...classForm.teacherIds, t.id],
                          })
                        }
                      />
                      <span>{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}

      {canManageStudents && showCsv && (!isTeacher || classes.length > 0) && (
        <form onSubmit={handleCsvImport} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-800">Paste CSV Rows to Bulk Onboard Students</div>
            <a
              href={apiUrl('/api/students/sample-csv')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              <Download className="w-3.5 h-3.5" /> Download Sample CSV
            </a>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              CSV Data (Header + Student Rows) * — Required columns: full_name, parent_whatsapp, class_name
            </label>
            <textarea
              rows={5}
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
              {importingCsv ? 'Importing...' : 'Import Students'}
            </button>
          </div>
        </form>
      )}

      {canManageStudents && showAddStudent && (!isTeacher || classes.length > 0) && (
        <form onSubmit={handleAddStudent} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          {canManageClasses && classes.length === 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>Please create a class first so you can assign this student to a class.</span>
              <button
                type="button"
                onClick={() => setShowAddClass(true)}
                className="px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                + Add Class
              </button>
            </div>
          )}
          <div className="grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admission No * (Unique ID)</label>
              <input
                required
                placeholder="e.g. DHPS-2699"
                value={studentForm.admissionNo}
                onChange={(e) => setStudentForm({ ...studentForm, admissionNo: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Roll No (Optional)</label>
              <input
                placeholder="e.g. 12"
                value={studentForm.rollNo}
                onChange={(e) => setStudentForm({ ...studentForm, rollNo: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student Full Name *</label>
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
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class &amp; Section *</label>
              <select
                required
                value={studentForm.classId}
                onChange={(e) => setStudentForm({ ...studentForm, classId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">
                  {classes.length === 0 ? 'No classes yet — create a class first' : 'Select Class & Section'}
                </option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.section}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Parent / Guardian Name *</label>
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
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Parent WhatsApp Number * (With +91)</label>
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
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Monthly Tuition Fee (₹)</label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 4500"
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
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, parent, WhatsApp..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
          />
        </div>
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
        >
          <option value="">All Classes ({classes.reduce((a, b) => a + Number(b.student_count || 0), 0)})</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.section} ({c.student_count} students)
            </option>
          ))}
        </select>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="px-4 py-3">Adm No / Roll</th>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Class</th>
              <th className="px-4 py-3">Parent & WhatsApp</th>
              <th className="px-4 py-3">Transport</th>
              <th className="px-4 py-3">Monthly Fee</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono text-slate-600">
                  {s.admission_no} {s.roll_no ? `· #${s.roll_no}` : ''}
                </td>
                <td className="px-4 py-3 font-bold text-slate-900">{s.full_name}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                    {s.class_name} {s.class_section}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-800">{s.parent_name}</div>
                  <div className="text-emerald-700 font-mono">{s.parent_whatsapp}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {s.transport_opted ? s.transport_route || 'School Bus' : 'Self Drop'}
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums">{formatINR(s.monthly_fee_amount)}</td>
                <td className="px-4 py-3 text-right">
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
                </td>
              </tr>
            ))}
            {students.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  <Users className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                  No students matched your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
