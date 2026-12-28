import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, ShieldCheck, Ticket } from 'lucide-react';
import { api, apiUrl, formatDateTime, formatDispatchResult, getStoredUser, isNativeApp } from '../lib/api';

const RELATIONS = ['Father', 'Mother', 'Guardian', 'Grandparent', 'Uncle / Aunt', 'Sibling (Adult)'];

export const GatePassPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';

  const [students, setStudents] = useState<any[]>([]);
  const [gatePasses, setGatePasses] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    studentId: '',
    pickupByName: '',
    relation: 'Father',
    pickupPhone: '',
    reason: '',
    notifyParent: true,
  });

  const load = async () => {
    try {
      const [sRes, gRes] = await Promise.all([api.get('/api/students'), api.get('/api/gate-passes')]);
      const st = sRes.students || [];
      setStudents(st);
      setGatePasses(gRes.gatePasses || []);
      if (st.length > 0) {
        setForm((p) => (p.studentId ? p : { ...p, studentId: String(st[0].id) }));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load gate pass log.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.studentId) {
      setError('Select a student first before issuing an early pickup gate pass.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/gate-passes', {
        studentId: Number(form.studentId),
        pickupByName: form.pickupByName,
        relation: form.relation,
        pickupPhone: form.pickupPhone,
        reason: form.reason,
        notifyParent: form.notifyParent,
      });

      setForm((p) => ({ ...p, pickupByName: '', pickupPhone: '', reason: '' }));
      const passCode = res.gatePass?.pass_code || 'Issued';
      if (form.notifyParent) {
        const outcome = formatDispatchResult(res, `Gate Pass ${passCode} issued & WhatsApp safety alert sent to parent!`);
        if (outcome.ok) notify(outcome.message);
        else setError(`Gate Pass ${passCode} logged. ${outcome.message}`);
      } else {
        notify(`Gate Pass ${passCode} issued.`);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not issue gate pass.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Early Pickup &amp; Gate Pass Verification</h1>
        <p className="text-xs text-slate-500">
          Log authorized mid-day campus exits and send an instant WhatsApp safety verification alert to registered parents.
        </p>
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
            : 'No enrolled students found yet. Add students under Students & Parents first.'}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleIssue} className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Issue Verified Gate Pass
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student Leaving Early *</label>
            <select
              required
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">{students.length === 0 ? 'No students available' : 'Select Student'}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} — {s.class_name} {s.class_section} (Parent: {s.parent_name})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Picked Up By (Name) *</label>
              <input
                required
                placeholder="e.g. Rajesh Verma"
                value={form.pickupByName}
                onChange={(e) => setForm({ ...form, pickupByName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Relation with Student *</label>
              <select
                value={form.relation}
                onChange={(e) => setForm({ ...form, relation: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {RELATIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Guardian / Pickup Person Mobile (Gets Digital Pass on WhatsApp)
            </label>
            <input
              placeholder="e.g. +919876543210 (Pass sent here too if different from Parent)"
              value={form.pickupPhone}
              onChange={(e) => setForm({ ...form, pickupPhone: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Reason for Early Pickup *</label>
            <input
              required
              placeholder="e.g. Doctor appointment / Family urgency"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
            <input
              type="checkbox"
              checked={form.notifyParent}
              onChange={(e) => setForm({ ...form, notifyParent: e.target.checked })}
            />
            Send Digital Gate Pass to Parent&apos;s + Guardian&apos;s WhatsApp (so escort can show at exit gate)
          </label>

          <button
            type="submit"
            disabled={saving || students.length === 0}
            className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Issuing Gate Pass...' : 'Issue Gate Pass & Notify Parent'}
          </button>
        </form>

        <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-3">Pass Code</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Picked Up By</th>
                <th className="px-4 py-3">Time &amp; Reason</th>
                <th className="px-4 py-3 text-right">Parent Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gatePasses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    <Ticket className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                    No early pickup gate passes issued yet.
                  </td>
                </tr>
              ) : (
                gatePasses.map((gp) => (
                  <tr key={gp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">{gp.pass_code}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{gp.student_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {gp.class_name} {gp.class_section}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {gp.pickup_by_name} ({gp.relation})
                      </div>
                      {gp.pickup_phone && <div className="text-[11px] text-slate-500">{gp.pickup_phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{gp.pickup_time}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1">{gp.reason}</div>
                      <div className="text-[10px] text-slate-400">
                        By {gp.verified_by} · {formatDateTime(gp.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={isNativeApp() ? apiUrl(`/pass/${gp.pass_code}`) : `/pass/${gp.pass_code}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                        >
                          <ExternalLink className="w-3 h-3" /> View Pass
                        </a>
                        {gp.parent_notified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Alert Sent
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Logged</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
