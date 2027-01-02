import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2, ClipboardCheck, Clock, Lock, MessageSquare, Plus, Send, XCircle } from 'lucide-react';
import { api, formatDateTime, formatDispatchResult, getStoredUser } from '../lib/api';
import { StatusNotice } from '../components/StatusNotice';

type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

const STATUS_STYLES: Record<AttendanceStatus, string> = {
  present: 'ep-keep-status bg-emerald-600 text-white border-emerald-600',
  absent: 'ep-keep-status bg-rose-600 text-white border-rose-600',
  late: 'ep-keep-status bg-amber-500 text-white border-amber-500',
  leave: 'ep-keep-status bg-sky-600 text-white border-sky-600',
};

export const AttendancePage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'attendance' | 'leaves' | 'messages'>(() => {
    const requested = searchParams.get('tab');
    if (requested === 'leaves' || requested === 'messages') return requested;
    return 'attendance';
  });

  const [classes, setClasses] = useState<any[]>([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entries, setEntries] = useState<any[]>([]);
  const [studentsForLeave, setStudentsForLeave] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [leaveFilter, setLeaveFilter] = useState('all');
  const [parentThreads, setParentThreads] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [notifyAbsentees, setNotifyAbsentees] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Manual leave log form
  const [showLogLeave, setShowLogLeave] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    studentId: '',
    fromDate: new Date().toISOString().slice(0, 10),
    toDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const loadClasses = async () => {
    try {
      const [cRes, sRes] = await Promise.all([api.get('/api/classes'), api.get('/api/students')]);
      const list = cRes.classes || [];
      setClasses(list);
      setStudentsForLeave(sRes.students || []);
      if (list.length > 0) {
        setClassId((prev) => prev || String(list[0].id));
      }
      if (sRes.students?.length > 0) {
        setLeaveForm((prev) => (prev.studentId ? prev : { ...prev, studentId: String(sRes.students[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load classes.');
    }
  };

  const loadAttendance = async (cid: string, dt: string) => {
    if (!cid) {
      setEntries([]);
      return;
    }
    setLoadingSheet(true);
    try {
      const res = await api.get(`/api/attendance?classId=${cid}&date=${dt}`);
      setEntries(res.entries || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load attendance sheet.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const loadLeaves = async () => {
    try {
      const res = await api.get(`/api/leaves?status=${leaveFilter}`);
      setLeaves(res.leaves || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load leave requests.');
    }
  };

  const loadParentThreads = async () => {
    try {
      const res = await api.get('/api/teacher/parent-messages');
      const list = res.threads || [];
      setParentThreads(list);
      setSelectedStudentId((prev) => (prev && list.some((t: any) => t.studentId === prev) ? prev : list[0]?.studentId ?? null));
    } catch (err: any) {
      setError(err?.message || 'Failed to load parent conversations.');
    }
  };

  useEffect(() => {
    loadClasses();
    loadParentThreads();
  }, []);

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'leaves' || requested === 'attendance' || requested === 'messages') {
      setTab(requested);
    }
  }, [searchParams]);

  useEffect(() => {
    if (classId) loadAttendance(classId, date);
  }, [classId, date]);

  useEffect(() => {
    loadLeaves();
  }, [leaveFilter]);

  const setStudentStatus = (studentId: number, status: AttendanceStatus) => {
    setEntries((prev) =>
      prev.map((e) => (e.studentId === studentId && !e.lockedLeave ? { ...e, status } : e))
    );
  };

  const setStudentRemark = (studentId: number, remarks: string) => {
    setEntries((prev) =>
      prev.map((e) => (e.studentId === studentId && !e.lockedLeave ? { ...e, remarks } : e))
    );
  };

  const markAllPresent = () => {
    setEntries((prev) => prev.map((e) => (e.lockedLeave ? e : { ...e, status: 'present' })));
  };

  const handleSaveAttendance = async () => {
    if (!classId || entries.length === 0) return;
    const editableEntries = entries.filter((e) => !e.lockedLeave);
    if (editableEntries.length === 0) {
      notify('All students on this register have audit-locked Parent WhatsApp Leaves (no changes allowed).');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await api.post('/api/attendance', {
        classId: Number(classId),
        date,
        entries: editableEntries.map((e) => ({
          studentId: e.studentId,
          status: e.status,
          remarks: e.remarks,
        })),
        notifyAbsentees,
      });

      const absentTotal = entries.filter((e) => e.status === 'absent').length;
      if (notifyAbsentees && res.attempted > 0) {
        const outcome = formatDispatchResult(
          res,
          `Attendance saved (${res.savedCount} students) & WhatsApp alerts sent to ${res.sentCount} absent parent(s)!`
        );
        if (outcome.ok) notify(outcome.message);
        else setError(outcome.message);
      } else {
        notify(`Attendance saved for ${res.savedCount} student(s)${absentTotal === 0 ? ' (100% present!)' : ''}.`);
      }
      await loadAttendance(classId, date);
    } catch (err: any) {
      setError(err?.message || 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewLeave = async (leaveId: number, action: 'approve' | 'decline') => {
    setError(null);
    try {
      const res = await api.patch(`/api/leaves/${leaveId}`, { action });
      const msg =
        action === 'approve'
          ? 'Leave approved, attendance synced automatically, and WhatsApp confirmation sent!'
          : 'Leave declined and parent updated on WhatsApp.';
      const outcome = formatDispatchResult(res, msg);
      if (outcome.ok) notify(outcome.message);
      else notify(`${msg} (${outcome.message})`);
      await Promise.all([loadLeaves(), classId ? loadAttendance(classId, date) : Promise.resolve()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to update leave request.');
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/api/leaves', {
        studentId: Number(leaveForm.studentId),
        fromDate: leaveForm.fromDate,
        toDate: leaveForm.toDate,
        reason: leaveForm.reason,
      });
      setShowLogLeave(false);
      setLeaveForm((p) => ({ ...p, reason: '' }));
      notify('Leave request logged for review.');
      await loadLeaves();
    } catch (err: any) {
      setError(err?.message || 'Could not log leave request.');
    }
  };

  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const counts = {
    present: entries.filter((e) => e.status === 'present').length,
    absent: entries.filter((e) => e.status === 'absent').length,
    late: entries.filter((e) => e.status === 'late').length,
    leave: entries.filter((e) => e.status === 'leave').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance &amp; Leaves</h1>
          <p className="text-xs text-slate-500">
            Daily roll call, absentee alerts &amp; parent leave requests.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('attendance');
              setSearchParams({}, { replace: true });
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'attendance' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Daily Attendance
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('leaves');
              setSearchParams({ tab: 'leaves' }, { replace: true });
              loadLeaves();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'leaves' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <span>Leave Requests</span>
            {pendingLeavesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                {pendingLeavesCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('messages');
              setSearchParams({ tab: 'messages' }, { replace: true });
              loadParentThreads();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'messages' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Parent Messages</span>
          </button>
        </div>
      </div>

      {error && <StatusNotice variant="error">{error}</StatusNotice>}

      {toast && <StatusNotice variant="success">{toast}</StatusNotice>}

      {classes.length === 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          {isTeacher
            ? 'No classes assigned to you yet. Ask your School Admin to assign your classes under School & API Setup → Staff Accounts.'
            : 'No classes found yet. Go to Students & Parents to create a class and add students first.'}
        </div>
      )}

      {tab === 'attendance' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Class &amp; Section *</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold min-w-[180px]"
                >
                  <option value="">Select Class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.section} ({c.student_count} students)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Attendance Date *</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={markAllPresent}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Mark All Present
                </button>
              )}
            </div>

            {entries.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex gap-2 text-[11px] font-bold">
                  <span className="ep-keep-status px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800">Present: {counts.present}</span>
                  <span className="ep-keep-status px-2.5 py-1 rounded-full bg-rose-50 text-rose-800">Absent: {counts.absent}</span>
                  <span className="ep-keep-status px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">Late: {counts.late}</span>
                  <span className="ep-keep-status px-2.5 py-1 rounded-full bg-sky-50 text-sky-800">Leave: {counts.leave}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Roll / Adm No</th>
                  <th className="px-4 py-3">Student &amp; Parent</th>
                  <th className="px-4 py-3">Mark Status</th>
                  <th className="px-4 py-3">Note (Optional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingSheet ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      Loading class attendance sheet...
                    </td>
                  </tr>
                ) : entries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      <ClipboardCheck className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                      No active students found in this class yet.
                    </td>
                  </tr>
                ) : (
                  entries.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        {row.rollNo ? `#${row.rollNo}` : row.admissionNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{row.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.parentName} · {row.parentWhatsapp}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex flex-wrap gap-1.5">
                          {(['present', 'absent', 'late', 'leave'] as AttendanceStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={Boolean(row.lockedLeave)}
                              onClick={() => setStudentStatus(row.studentId, st)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold capitalize transition ${
                                row.status === st
                                  ? STATUS_STYLES[st]
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              } ${row.lockedLeave ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                        {row.lockedLeave && (
                          <div className="inline-flex items-center gap-1 text-[10px] text-sky-800 font-semibold mt-1">
                            <Lock className="w-3 h-3" /> Locked (Parent WhatsApp Leave)
                          </div>
                        )}
                        {row.status === 'absent' && row.parentNotified && (
                          <div className="text-[10px] text-emerald-700 font-semibold mt-1">
                            ✓ Parent alerted today
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 min-w-[180px]">
                        <input
                          placeholder="e.g. Fever / Bus late"
                          value={row.remarks}
                          readOnly={Boolean(row.lockedLeave)}
                          disabled={Boolean(row.lockedLeave)}
                          title={row.lockedLeave ? 'Locked audit record from parent WhatsApp leave request' : undefined}
                          onChange={(e) => setStudentRemark(row.studentId, e.target.value)}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${
                            row.lockedLeave
                              ? 'border-sky-200 bg-sky-50/70 text-slate-700 font-medium cursor-not-allowed'
                              : 'border-slate-200'
                          }`}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {entries.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={notifyAbsentees}
                    onChange={(e) => setNotifyAbsentees(e.target.checked)}
                  />
                  Send instant WhatsApp alert to parents of newly marked <strong>Absent</strong> students
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAttendance}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Attendance & Notify'}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'leaves' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {['all', 'pending', 'approved', 'declined'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLeaveFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                    leaveFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            {studentsForLeave.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLogLeave(!showLogLeave)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Log Parent Leave Call
              </button>
            )}
          </div>

          {showLogLeave && (
            <form onSubmit={handleCreateLeave} className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student *</label>
                <select
                  required
                  value={leaveForm.studentId}
                  onChange={(e) => setLeaveForm({ ...leaveForm, studentId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {studentsForLeave.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.class_name} {s.class_section})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">From Date *</label>
                <input
                  type="date"
                  required
                  value={leaveForm.fromDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">To Date *</label>
                <input
                  type="date"
                  required
                  value={leaveForm.toDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, toDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Leave Reason *</label>
                <input
                  required
                  placeholder="e.g. Viral fever / Family wedding"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-2.5 cursor-pointer"
              >
                Submit Leave
              </button>
            </form>
          )}

          <div className="space-y-3">
            {leaves.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-xs text-slate-400">
                <CalendarCheck2 className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                No leave requests found. Parents who text &quot;leave&quot; or &quot;sick&quot; on WhatsApp automatically appear here for their Class Teacher!
              </div>
            ) : (
              leaves.map((l) => (
                <div
                  key={l.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{l.student_name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[10px]">
                        {l.class_name} {l.class_section}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          l.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : l.status === 'declined'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {l.status}
                      </span>
                      <span className="text-[11px] text-slate-400">via {l.source}</span>
                    </div>
                    <div className="text-xs text-slate-700">
                      <strong>Dates:</strong> {l.from_date === l.to_date ? l.from_date : `${l.from_date} → ${l.to_date}`} ·{' '}
                      <strong>Parent:</strong> {l.parent_name || l.parent_phone} ({l.parent_phone})
                    </div>
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg px-3 py-1.5">
                      {l.reason}
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {formatDateTime(l.created_at)}
                      {l.reviewed_by && <span>· Reviewed by {l.reviewed_by}</span>}
                    </div>
                  </div>

                  {l.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewLeave(l.id, 'approve')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Mark Leave
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewLeave(l.id, 'decline')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Decline
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Class Parents ({parentThreads.length})</span>
              <button
                type="button"
                onClick={loadParentThreads}
                className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
              {parentThreads.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No active students in your assigned classes yet.</div>
              ) : (
                parentThreads.map((t) => {
                  const lastMsg = t.messages?.[t.messages.length - 1];
                  return (
                    <button
                      key={t.studentId}
                      type="button"
                      onClick={() => setSelectedStudentId(t.studentId)}
                      className={`w-full text-left px-4 py-3 transition cursor-pointer ${
                        selectedStudentId === t.studentId ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{t.fullName}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 shrink-0">
                          {t.className} {t.classSection}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {t.parentName} · {t.parentWhatsapp}
                      </div>
                      {lastMsg && (
                        <div className="text-[11px] text-slate-600 mt-1 line-clamp-1">
                          {lastMsg.direction === 'inbound' ? 'Parent: ' : 'You/Bot: '}
                          {lastMsg.body}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col min-h-[440px]">
            {(() => {
              const active = parentThreads.find((t) => t.studentId === selectedStudentId);
              if (!active) {
                return (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400 p-8">
                    Select a student to view or send WhatsApp messages to their parent.
                  </div>
                );
              }
              return (
                <>
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {active.fullName} ({active.className} {active.classSection})
                        {active.rollNo ? ` · Roll #${active.rollNo}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Parent: {active.parentName} · {active.parentWhatsapp}
                      </div>
                    </div>
                  </div>
                  <div className="flex-1 p-4 space-y-2.5 max-h-[340px] overflow-y-auto bg-slate-50/60">
                    {active.messages.length === 0 ? (
                      <div className="text-center py-10 text-xs text-slate-400">
                        No parent notes yet. Send a message below to reach {active.parentName} directly on WhatsApp.
                      </div>
                    ) : (
                      active.messages.map((m: any) => (
                        <div
                          key={m.id}
                          className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-xs border ${
                            m.direction === 'inbound'
                              ? 'bg-white border-slate-200 text-slate-900 mr-auto'
                              : 'bg-emerald-50 border-emerald-200 text-slate-900 ml-auto'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1 text-[10px] text-slate-500">
                            <span className="font-semibold uppercase">
                              {m.direction === 'inbound' ? active.parentName : m.category.replace('_', ' ')}
                            </span>
                            <span>{formatDateTime(m.created_at)}</span>
                          </div>
                          <div className="whitespace-pre-line">{m.body}</div>
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!replyText.trim() || sendingReply) return;
                      setError(null);
                      setSendingReply(true);
                      try {
                        const res = await api.post(`/api/teacher/parent-messages/${active.studentId}/reply`, {
                          text: replyText.trim(),
                        });
                        setReplyText('');
                        const outcome = formatDispatchResult(
                          res,
                          `WhatsApp message sent to ${active.parentName}!`
                        );
                        if (outcome.ok) notify(outcome.message);
                        else setError(outcome.message);
                        await loadParentThreads();
                      } catch (err: any) {
                        setError(err?.message || 'Failed to send message to parent.');
                      } finally {
                        setSendingReply(false);
                      }
                    }}
                    className="p-3.5 border-t border-slate-200 flex gap-2"
                  >
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Send WhatsApp update to ${active.parentName} regarding ${active.fullName}...`}
                      className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingReply ? 'Sending...' : 'Send'}
                    </button>
                  </form>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
