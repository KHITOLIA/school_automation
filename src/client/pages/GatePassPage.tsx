import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, ShieldCheck, Ticket } from 'lucide-react';
import { api, formatDateTime, formatDispatchResult } from '../lib/api';

export const GatePassPage: React.FC = () => {
  const [students, setStudents] = useState<any[]>([]);
  const [gatePasses, setGatePasses] = useState<any[]>([]);
  const [studentId, setStudentId] = useState('');
  const [pickupByName, setPickupByName] = useState('');
  const [relation, setRelation] = useState('Father');
  const [pickupPhone, setPickupPhone] = useState('');
  const [reason, setReason] = useState('');
  const [notifyParent, setNotifyParent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [sRes, gRes] = await Promise.all([api.get('/api/students'), api.get('/api/gate-passes')]);
      const list = sRes.students || [];
      setStudents(list);
      setGatePasses(gRes.gatePasses || []);
      if (list.length && !studentId) {
        setStudentId(String(list[0].id));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load gate pass logs');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      setError('Please select a student first.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.post('/api/gate-passes', {
        studentId: Number(studentId),
        pickupByName,
        relation,
        pickupPhone,
        reason,
        notifyParent,
      });
      setPickupByName('');
      setPickupPhone('');
      setReason('');
      const outcome = formatDispatchResult(
        res,
        `Gate Pass ${res.gatePass?.pass_code || ''} issued & instant pickup safety alert sent to parent on WhatsApp!`
      );
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to issue gate pass');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Early Pickup &amp; Digital Gate Pass Verification</h1>
        <p className="text-xs text-slate-500">
          Log authorized early dismissals at the gate/reception and send an instant WhatsApp safety confirmation to parents.
        </p>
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

      <div className="grid lg:grid-cols-5 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" /> Issue Digital Gate Pass
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Student Leaving Early</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              {students.length === 0 ? (
                <option value="">No students available</option>
              ) : (
                students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.class_name} {s.class_section})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Picked Up By (Name)</label>
              <input
                type="text"
                required
                placeholder="e.g. Rajesh Verma"
                value={pickupByName}
                onChange={(e) => setPickupByName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Relation</label>
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="Father">Father</option>
                <option value="Mother">Mother</option>
                <option value="Guardian">Guardian</option>
                <option value="Uncle / Relative">Uncle / Relative</option>
                <option value="Authorized Escort">Authorized Escort</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Guardian / Pickup Person Mobile (Gets Digital Pass on WhatsApp)
            </label>
            <input
              type="text"
              placeholder="e.g. +919876543210 (Pass sent here too if different from Parent)"
              value={pickupPhone}
              onChange={(e) => setPickupPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Reason for Early Exit</label>
            <input
              type="text"
              required
              placeholder="e.g. Medical checkup / Family emergency"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyParent}
              onChange={(e) => setNotifyParent(e.target.checked)}
            />
            Send Digital Gate Pass to Parent&apos;s + Guardian&apos;s WhatsApp (so escort can show at exit gate)
          </label>

          <button
            type="submit"
            disabled={saving || students.length === 0}
            className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Issuing Gate Pass...' : 'Generate Gate Pass & Notify Parent'}
          </button>
        </form>

        <div className="lg:col-span-3 space-y-3">
          {gatePasses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-xs text-slate-400">
              No early pickup gate passes logged yet.
            </div>
          ) : (
            gatePasses.map((gp) => (
              <div key={gp.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold">
                        <Ticket className="w-3 h-3" /> {gp.pass_code}
                      </span>
                      <span className="text-sm font-bold text-slate-900">{gp.student_name}</span>
                      <span className="text-xs text-slate-500">
                        ({gp.class_name} {gp.class_section})
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">
                      Picked up by <strong>{gp.pickup_by_name}</strong> ({gp.relation})
                      {gp.pickup_phone ? ` · ${gp.pickup_phone}` : ''} at <strong>{gp.pickup_time}</strong>
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <div className="inline-flex items-center gap-2">
                      <a
                        href={`/pass/${gp.pass_code}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3 h-3" /> View Pass
                      </a>
                      {gp.parent_notified ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Alert Sent
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500">Logged</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">{formatDateTime(gp.created_at)}</div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span>Reason: {gp.reason}</span>
                  <span>Verified by {gp.verified_by}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
