import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, CreditCard, ExternalLink, Plus, Send } from 'lucide-react';
import { api, apiUrl, formatDispatchResult, formatINR, isNativeApp } from '../lib/api';

const FEE_STATUS_BADGE: Record<string, string> = {
  paid: 'ep-keep-status bg-emerald-100 text-emerald-800',
  pending: 'ep-keep-status bg-amber-100 text-amber-800',
  partial: 'ep-keep-status bg-sky-100 text-sky-800',
  overdue: 'ep-keep-status bg-rose-100 text-rose-800',
};

export const FeesPage: React.FC = () => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    mode: 'single',
    studentId: '',
    classId: '',
    feeTitle: 'Q4 Tuition & Transport Fee',
    amountDue: '',
    dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    sendReminderNow: true,
  });

  const load = async () => {
    const [fRes, sRes, cRes] = await Promise.all([
      api.get(`/api/fees?status=${statusFilter}`),
      api.get('/api/students'),
      api.get('/api/classes'),
    ]);
    setInvoices(fRes.invoices || []);
    setSummary(fRes.summary || {});
    setStudents(sRes.students || []);
    setClasses(cRes.classes || []);
    if (!form.studentId && sRes.students?.length) {
      setForm((p) => ({
        ...p,
        studentId: String(sRes.students[0].id),
        classId: cRes.classes?.[0]?.id ? String(cRes.classes[0].id) : '',
      }));
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.post('/api/fees', {
        mode: form.mode,
        studentId: form.mode === 'single' ? Number(form.studentId) : undefined,
        classId: form.mode === 'class' ? Number(form.classId) : undefined,
        feeTitle: form.feeTitle,
        amountDue: form.amountDue ? Number(form.amountDue) : undefined,
        dueDate: form.dueDate,
        sendReminderNow: form.sendReminderNow,
      });
      setShowCreate(false);
      if (form.sendReminderNow) {
        const outcome = formatDispatchResult(res, `Created ${res.createdCount} invoice(s) & sent ${res.reminded} WhatsApp reminder(s)!`);
        if (outcome.ok) notify(outcome.message);
        else setError(outcome.message);
      } else {
        notify(`Created ${res.createdCount} fee invoice(s)!`);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to create fee invoice.');
    }
  };

  const handleRecordPayment = async (inv: any) => {
    setError(null);
    try {
      const res = await api.post(`/api/fees/${inv.id}/pay`, {
        amount: inv.amount_due - inv.amount_paid,
        paymentMethod: 'UPI',
      });
      const outcome = formatDispatchResult(res, `Payment recorded for ${inv.student_name} & WhatsApp receipt sent!`);
      if (outcome.ok) notify(outcome.message);
      else setError(`Payment recorded in portal. ${outcome.message}`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment.');
    }
  };

  const handleRemindOne = async (inv: any) => {
    setError(null);
    try {
      const res = await api.post(`/api/fees/${inv.id}/remind`);
      const outcome = formatDispatchResult(res, `Fee reminder sent to ${inv.parent_name} on WhatsApp!`);
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to send fee reminder.');
    }
  };

  const handleRemindAll = async () => {
    setError(null);
    try {
      const res = await api.post('/api/fees/remind-all-due');
      const outcome = formatDispatchResult(res, `Dispatched ${res.sentCount} automatic fee reminder(s) on WhatsApp!`);
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to send fee reminders.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Fee Management & Automated WhatsApp Reminders</h1>
          <p className="text-xs text-slate-500">
            Generate class or student invoices, send automated due/overdue reminders, and issue instant WhatsApp fee receipts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleRemindAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" /> Remind All Due Parents
          </button>
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create Fee Invoice
          </button>
        </div>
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
          No students enrolled yet. Go to <strong>Students &amp; Parents</strong> to add students before generating fee invoices.
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-semibold text-slate-500">Total Fee Balance Due</div>
          <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{formatINR(summary.total_due)}</div>
          <div className="text-[11px] text-slate-500 mt-1">{summary.overdue_count || 0} overdue · {summary.pending_count || 0} upcoming</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-semibold text-slate-500">Collected Fees</div>
          <div className="text-2xl font-bold ep-keep-status text-emerald-700 mt-1 tabular-nums">{formatINR(summary.total_collected)}</div>
          <div className="text-[11px] text-slate-500 mt-1">WhatsApp receipts sent automatically</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="text-xs font-semibold text-slate-500">Auto-Reminder Policy</div>
          <div className="text-sm font-bold text-slate-900 mt-1.5">3 days before + every 5 days overdue</div>
          <div className="text-[11px] text-slate-500 mt-1">Configurable in School & API Setup</div>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Invoice Mode *</label>
            <select
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
            >
              <option value="single">Single Student Invoice</option>
              <option value="class">Generate for Entire Class</option>
            </select>
          </div>

          {form.mode === 'single' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Select Student *</label>
              <select
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">{students.length === 0 ? 'Add students first' : 'Choose a student'}</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.class_name} {s.class_section})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Select Class *</label>
              <select
                value={form.classId}
                onChange={(e) => setForm({ ...form, classId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">{classes.length === 0 ? 'Create a class first' : 'Choose a class'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.section} ({c.student_count} students)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fee Title / Head *</label>
            <input
              required
              placeholder="e.g. Q4 Tuition & Transport Fee"
              value={form.feeTitle}
              onChange={(e) => setForm({ ...form, feeTitle: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fee Amount ₹ (Leave blank = monthly fee)</label>
            <input
              type="number"
              placeholder="e.g. 4500"
              value={form.amountDue}
              onChange={(e) => setForm({ ...form, amountDue: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fee Due Date *</label>
            <input
              type="date"
              required
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex items-center justify-between gap-2 pb-1">
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={form.sendReminderNow}
                onChange={(e) => setForm({ ...form, sendReminderNow: e.target.checked })}
              />
              Send WhatsApp reminder now
            </label>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
              Generate
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {['all', 'overdue', 'pending', 'partial', 'paid'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
              statusFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3">Student & Parent</th>
              <th className="px-4 py-3">Fee Head</th>
              <th className="px-4 py-3">Due / Paid</th>
              <th className="px-4 py-3">Due Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.map((inv) => {
              const balance = inv.amount_due - inv.amount_paid;
              return (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-700">{inv.invoice_no}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">
                      {inv.student_name} <span className="font-normal text-slate-500">({inv.class_name})</span>
                    </div>
                    <div className="text-slate-500">{inv.parent_name} · {inv.parent_whatsapp}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{inv.fee_title}</td>
                  <td className="px-4 py-3 tabular-nums">
                    <div className="font-bold text-slate-900">{formatINR(inv.amount_due)}</div>
                    {inv.amount_paid > 0 && (
                      <div className="text-[11px] ep-keep-status text-emerald-700">Paid: {formatINR(inv.amount_paid)}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-600">{inv.due_date}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${FEE_STATUS_BADGE[inv.status]}`}>
                      {inv.status}
                    </span>
                    <div className="text-[10px] text-slate-400 mt-0.5">{inv.reminder_count} reminders sent</div>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {inv.receipt_token && (
                      <a
                        href={isNativeApp() ? apiUrl(`/receipt/${inv.receipt_token}`) : `/receipt/${inv.receipt_token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3 h-3" /> Receipt
                      </a>
                    )}
                    {balance > 0 ? (
                      <>
                        <button
                          onClick={() => handleRemindOne(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                        >
                          <Send className="w-3 h-3" /> Remind
                        </button>
                        <button
                          onClick={() => handleRecordPayment(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" /> Mark Paid
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Paid
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
