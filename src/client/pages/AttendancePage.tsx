import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2, ClipboardCheck, Lock, Mail, MessageSquare, Plus, RefreshCw, Send, XCircle } from 'lucide-react';
import { api, formatDateTime, formatDispatchResult } from '../lib/api';

type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export const AttendancePage: React.FC = () => {
  const today = new Date().toISOString().slice(0, 10);
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'rollcall' | 'leaves' | 'messages'>(() => {
    const t = searchParams.get('tab');
    return t === 'leaves' || t === 'messages' ? t : 'rollcall';
  });
  const [classes, setClasses] = useState<any[]>([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState<any[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<Record<number, AttendanceStatus>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<number, string>>({});
  const [notifyAbsentees, setNotifyAbsentees] = useState(true);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [saving, setSaving] = useState(false);

  const [leaves, setLeaves] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [leaveFilter, setLeaveFilter] = useState<'all' | 'pending' | 'approved' | 'declined'>('all');
  const [showLogLeave, setShowLogLeave] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    studentId: '',
    fromDate: today,
    toDate: today,
    reason: '',
  });
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const [parentThreads, setParentThreads] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const loadBase = async () => {
    try {
      const [cRes, sRes, lRes] = await Promise.all([
        api.get('/api/classes'),
        api.get('/api/students'),
        api.get(`/api/leaves?status=${leaveFilter}`),
      ]);
      const clsList = cRes.classes || [];
      setClasses(clsList);
      setStudents(sRes.students || []);
      setLeaves(lRes.leaves || []);
      if (clsList.length && !classId) {
        setClassId(String(clsList[0].id));
      }
      if (sRes.students?.length && !leaveForm.studentId) {
        setLeaveForm((prev) => ({ ...prev, studentId: String(sRes.students[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load attendance data');
    }
  };

  const loadSheet = async (cid: string, dt: string) => {
    if (!cid) return;
    setLoadingSheet(true);
    try {
      const res = await api.get(`/api/attendance?classId=${cid}&date=${dt}`);
      const list = res.entries || [];
      setEntries(list);
      const nextStatuses: Record<number, AttendanceStatus> = {};
      const nextRemarks: Record<number, string> = {};
      for (const row of list) {
        nextStatuses[row.student_id] = row.status === 'unmarked' ? 'present' : row.status;
        nextRemarks[row.student_id] = row.remarks || '';
      }
      setDraftStatuses(nextStatuses);
      setDraftRemarks(nextRemarks);
    } catch (err: any) {
      setError(err?.message || 'Could not load class roll call');
    } finally {
      setLoadingSheet(false);
    }
  };

  const loadLeaves = async (filterStatus: string) => {
    try {
      const res = await api.get(`/api/leaves?status=${filterStatus}`);
      setLeaves(res.leaves || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load leave requests');
    }
  };

  const loadParentThreads = async () => {
    setLoadingMessages(true);
    try {
      const res = await api.get('/api/teacher/parent-messages');
      const list = res.threads || [];
      setParentThreads(list);
      setSelectedStudentId((prev) => {
        if (prev && list.some((t: any) => t.studentId === prev)) return prev;
        return list.length ? list[0].studentId : null;
      });
    } catch (err: any) {
      setError(err?.message || 'Could not load parent messages');
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'leaves') setTab('leaves');
    else if (requested === 'messages') setTab('messages');
    else if (requested === 'rollcall' || requested === 'attendance') setTab('rollcall');
  }, [searchParams]);

  useEffect(() => {
    loadBase();
    loadParentThreads();
  }, []);

  useEffect(() => {
    if (tab === 'messages') {
      loadParentThreads();
    }
  }, [tab]);

  useEffect(() => {
    if (classId && date) {
      loadSheet(classId, date);
    }
  }, [classId, date]);

  useEffect(() => {
    loadLeaves(leaveFilter);
  }, [leaveFilter]);

  const markAllPresent = () => {
    const next: Record<number, AttendanceStatus> = { ...draftStatuses };
    for (const row of entries) {
      if (!row.lockedLeave) {
        next[row.student_id] = 'present';
      }
    }
    setDraftStatuses(next);
  };

  const handleSaveAttendance = async () => {
    if (!classId || entries.length === 0) return;
    const editableEntries = entries.filter((e) => !e.lockedLeave);
    if (editableEntries.length === 0) {
      notify('All students on this register have audit-locked Parent WhatsApp Leaves (no changes allowed).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        classId: Number(classId),
        date,
        notifyAbsentees,
        entries: editableEntries.map((e) => ({
          studentId: e.student_id,
          status: draftStatuses[e.student_id] || 'present',
          remarks: draftRemarks[e.student_id] || '',
        })),
      };
      const res = await api.post('/api/attendance', payload);
      const outcome = formatDispatchResult(
        res,
        `Attendance saved for ${res.savedCount} student(s)${res.attempted ? ` and alerted ${res.sentCount} absent parent(s) on WhatsApp!` : '!'}`
      );
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await loadSheet(classId, date);
    } catch (err: any) {
      setError(err?.message || 'Failed to save attendance');
    } finally {
      setSaving(false);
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
      setLeaveForm((prev) => ({ ...prev, reason: '' }));
      setShowLogLeave(false);
      notify('Parent leave request logged.');
      await loadLeaves(leaveFilter);
    } catch (err: any) {
      setError(err?.message || 'Failed to log leave request');
    }
  };

  const handleReviewLeave = async (id: number, action: 'approve' | 'decline') => {
    setReviewingId(id);
    setError(null);
    try {
      const res = await api.patch(`/api/leaves/${id}`, { action });
      const outcome = formatDispatchResult(
        res,
        `Leave request ${action === 'approve' ? 'approved (attendance synced) &' : 'declined &'} parent notified on WhatsApp!`
      );
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await loadLeaves(leaveFilter);
      if (classId && date) await loadSheet(classId, date);
    } catch (err: any) {
      setError(err?.message || 'Failed to update leave request');
    } finally {
      setReviewingId(null);
    }
  };

  const counts = entries.reduce(
    (acc, row) => {
      const st = draftStatuses[row.student_id] || 'present';
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, leave: 0 } as Record<AttendanceStatus, number>
  );

  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance &amp; Leaves</h1>
          <p className="text-xs text-slate-500">
            Daily roll call, absentee alerts &amp; parent leave requests.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl self-start">
          <button
            onClick={() => {
              setTab('rollcall');
              setSearchParams({}, { replace: true });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              tab === 'rollcall' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Daily Roll Call
          </button>
          <button
            onClick={() => {
              setTab('leaves');
              setSearchParams({ tab: 'leaves' }, { replace: true });
              loadLeaves(leaveFilter);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              tab === 'leaves' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> Leave Requests
            {pendingLeavesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                {pendingLeavesCount}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setTab('messages');
              setSearchParams({ tab: 'messages' }, { replace: true });
              loadParentThreads();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              tab === 'messages' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> Parent Messages
            {parentThreads.filter((t) => t.latestDirection === 'inbound' && t.latestCategory === 'teacher_note').length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px]">
                {parentThreads.filter((t) => t.latestDirection === 'inbound' && t.latestCategory === 'teacher_note').length}
              </span>
            )}
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {toast}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {tab === 'rollcall' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class &amp; Section</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  {classes.length === 0 ? (
                    <option value="">No classes assigned yet</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.section} ({c.student_count} students)
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Attendance Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={markAllPresent}
                disabled={entries.length === 0}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={handleSaveAttendance}
                disabled={saving || entries.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="ep-keep-status px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800">Present: {counts.present}</span>
              <span className="ep-keep-status px-2.5 py-1 rounded-full bg-rose-50 text-rose-800">Absent: {counts.absent}</span>
              <span className="ep-keep-status px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">Late: {counts.late}</span>
              <span className="ep-keep-status px-2.5 py-1 rounded-full bg-sky-50 text-sky-800">Leave: {counts.leave}</span>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAbsentees}
                onChange={(e) => setNotifyAbsentees(e.target.checked)}
              />
              Auto-send WhatsApp alert to parents of newly marked Absent students
            </label>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
            {loadingSheet ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading roll call...</div>
            ) : entries.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No active students found in this class. Add students in Students &amp; Parents first.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Roll / Adm</th>
                    <th className="px-4 py-3">Student &amp; Parent</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Note / Remarks (Optional)</th>
                    <th className="px-4 py-3">Alert Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((row) => {
                    const st = draftStatuses[row.student_id] || 'present';
                    return (
                      <tr key={row.student_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {row.roll_no ? `#${row.roll_no}` : row.admission_no}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{row.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.parent_name} · {row.parent_whatsapp}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(
                              [
                                { val: 'present', label: 'Present', active: 'ep-keep-status bg-emerald-700 text-white border-emerald-700' },
                                { val: 'absent', label: 'Absent', active: 'ep-keep-status bg-rose-600 text-white border-rose-600' },
                                { val: 'late', label: 'Late', active: 'ep-keep-status bg-amber-600 text-white border-amber-600' },
                                { val: 'leave', label: 'Leave', active: 'ep-keep-status bg-sky-700 text-white border-sky-700' },
                              ] as const
                            ).map((btn) => (
                              <button
                                key={btn.val}
                                type="button"
                                disabled={Boolean(row.lockedLeave)}
                                onClick={() =>
                                  !row.lockedLeave && setDraftStatuses((prev) => ({ ...prev, [row.student_id]: btn.val }))
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                                  st === btn.val
                                    ? btn.active
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                } ${row.lockedLeave ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                          {row.lockedLeave && (
                            <div className="inline-flex items-center gap-1 text-[10px] text-sky-800 font-semibold mt-1">
                              <Lock className="w-3 h-3" /> Locked (Parent WhatsApp Leave)
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 min-w-[180px]">
                          <input
                            type="text"
                            placeholder="e.g. Arrived at 8:25 AM / Fever note"
                            value={draftRemarks[row.student_id] || ''}
                            readOnly={Boolean(row.lockedLeave)}
                            disabled={Boolean(row.lockedLeave)}
                            title={row.lockedLeave ? 'Locked audit record from parent WhatsApp leave request' : undefined}
                            onChange={(e) =>
                              !row.lockedLeave && setDraftRemarks((prev) => ({ ...prev, [row.student_id]: e.target.value }))
                            }
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${
                              row.lockedLeave
                                ? 'border-sky-200 bg-sky-50/70 text-slate-700 font-medium cursor-not-allowed'
                                : 'border-slate-200'
                            }`}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[11px]">
                          {row.status === 'unmarked' ? (
                            <span className="text-slate-400">Not saved yet</span>
                          ) : row.parent_notified ? (
                            <span className="text-emerald-700 font-semibold">✓ Parent Notified</span>
                          ) : (
                            <span className="text-slate-600 font-medium capitalize">Saved ({row.status})</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : tab === 'leaves' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['all', 'pending', 'approved', 'declined'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setLeaveFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    leaveFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowLogLeave(!showLogLeave)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Log Parent Leave Call
            </button>
          </div>

          {showLogLeave && (
            <form
              onSubmit={handleCreateLeave}
              className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student</label>
                <select
                  value={leaveForm.studentId}
                  onChange={(e) => setLeaveForm({ ...leaveForm, studentId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.class_name} {s.class_section})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">From Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.fromDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">To Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.toDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, toDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Reason</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Fever / Out of station"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogLeave(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Save Leave Request
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100">
            {leaves.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No leave requests found. When a registered parent sends &quot;Leave tomorrow due to fever&quot; on WhatsApp, it appears here automatically.
              </div>
            ) : (
              leaves.map((lv) => (
                <div key={lv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{lv.student_name}</span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        ({lv.class_name} {lv.class_section})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          lv.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : lv.status === 'declined'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {lv.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        via {lv.source}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700">
                      <CalendarCheck2 className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
                      <strong>
                        {lv.from_date === lv.to_date ? lv.from_date : `${lv.from_date} to ${lv.to_date}`}
                      </strong>{' '}
                      · &quot;{lv.reason}&quot;
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Parent: {lv.parent_name || lv.parent_phone} · Requested {formatDateTime(lv.created_at)}
                      {lv.reviewed_by ? ` · Reviewed by ${lv.reviewed_by}` : ''}
                    </div>
                  </div>

                  {lv.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        disabled={reviewingId === lv.id}
                        onClick={() => handleReviewLeave(lv.id, 'approve')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Sync Attendance
                      </button>
                      <button
                        disabled={reviewingId === lv.id}
                        onClick={() => handleReviewLeave(lv.id, 'decline')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-50"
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
        (() => {
          const selectedThread = parentThreads.find((t) => t.studentId === selectedStudentId) || null;
          const handleSendParentReply = async (e: React.FormEvent) => {
            e.preventDefault();
            if (!selectedThread || !replyText.trim()) return;
            setSendingReply(true);
            try {
              const res = await api.post(`/api/teacher/parent-messages/${selectedThread.studentId}/reply`, {
                text: replyText.trim(),
              });
              setReplyText('');
              const outcome = formatDispatchResult(
                res,
                `WhatsApp reply sent to ${selectedThread.parentName || selectedThread.parentWhatsapp}`
              );
              if (outcome.ok) notify(outcome.message);
              else setError(outcome.message);
              await loadParentThreads();
            } catch (err: any) {
              setError(err?.message || 'Could not send WhatsApp reply');
            } finally {
              setSendingReply(false);
            }
          };

          return (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[600px]">
                <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Class Parents ({parentThreads.length})</div>
                    <div className="text-[11px] text-slate-500">Scoped strictly to your assigned classes</div>
                  </div>
                  <button
                    onClick={loadParentThreads}
                    disabled={loadingMessages}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    title="Refresh parent messages"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
                  {parentThreads.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No active students found in your assigned classes yet.
                    </div>
                  ) : (
                    parentThreads.map((t) => {
                      const active = selectedThread?.studentId === t.studentId;
                      const lastMsg = t.messages?.[t.messages.length - 1];
                      return (
                        <button
                          key={t.studentId}
                          type="button"
                          onClick={() => setSelectedStudentId(t.studentId)}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                            active ? 'bg-slate-100' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                {t.fullName}
                                <span className="ml-1.5 text-[10px] font-semibold text-slate-500">
                                  ({t.className} {t.classSection})
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {t.parentName} · {t.parentWhatsapp}
                              </div>
                            </div>
                            {t.latestDirection === 'inbound' && t.latestCategory === 'teacher_note' && (
                              <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold shrink-0">
                                Parent Note
                              </span>
                            )}
                          </div>
                          {lastMsg && (
                            <div className="mt-1.5 text-[11px] text-slate-600 line-clamp-2">
                              {lastMsg.direction === 'outbound' ? 'You/Bot: ' : 'Parent: '}
                              {lastMsg.body}
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col max-h-[600px]">
                {!selectedThread ? (
                  <div className="p-10 text-center text-xs text-slate-500 flex-1 flex items-center justify-center">
                    Select a student from the left to view parent messages and reply on WhatsApp.
                  </div>
                ) : (
                  <>
                    <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {selectedThread.fullName} · {selectedThread.className} {selectedThread.classSection}
                          {selectedThread.rollNo ? ` (Roll ${selectedThread.rollNo})` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          Parent: {selectedThread.parentName} · WhatsApp: {selectedThread.parentWhatsapp}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
                      {!selectedThread.messages?.length ? (
                        <div className="text-center text-xs text-slate-500 py-8">
                          No class-teacher messages yet for {selectedThread.fullName}. Send a WhatsApp note below.
                        </div>
                      ) : (
                        selectedThread.messages.map((m: any) => {
                          const isOutbound = m.direction === 'outbound';
                          return (
                            <div key={m.id} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs ${
                                  isOutbound
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              >
                                <div className="flex items-center gap-2 mb-1 text-[10px] opacity-75">
                                  <span className="font-semibold capitalize">
                                    {m.category?.replace('_', ' ') || (isOutbound ? 'Outbound' : 'Parent')}
                                  </span>
                                  <span>· {formatDateTime(m.created_at)}</span>
                                </div>
                                <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                                {m.delivery_status === 'failed' && m.error_message && (
                                  <div className="mt-1 text-[10px] text-rose-300">
                                    Delivery failed: {m.error_message}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form onSubmit={handleSendParentReply} className="p-3.5 border-t border-slate-100 flex gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Reply to ${selectedThread.parentName || 'parent'} on WhatsApp (e.g., homework note, PTM update)...`}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                      <button
                        type="submit"
                        disabled={sendingReply || !replyText.trim()}
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" /> {sendingReply ? 'Sending...' : 'Send Reply'}
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          );
        })()
      )}
    </div>
  );
};
