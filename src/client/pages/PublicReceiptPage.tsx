import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, GraduationCap, Printer, Receipt } from 'lucide-react';
import { apiUrl, formatDateTime, formatINR } from '../lib/api';

export const PublicReceiptPage: React.FC = () => {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(apiUrl(`/api/public/receipt/${token}`))
      .then(async (r) => {
        if (!r.ok) throw new Error('Fee receipt not found');
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-rose-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading fee receipt...</div>;
  }

  const { invoice: inv, school } = data;
  const balance = Math.max(0, Number(inv.amount_due || 0) - Number(inv.amount_paid || 0));

  return (
    <div className="min-h-screen bg-[#F7F8F5] py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex justify-end no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print / Save Fee Receipt PDF
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-950 text-white p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold">{school?.school_name}</h1>
                <p className="text-xs text-slate-300">
                  {school?.address} · {school?.phone}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-emerald-300 font-bold">
                <Receipt className="w-3.5 h-3.5" /> Official Fee Receipt
              </div>
              <div className="text-sm font-mono font-bold mt-0.5">{inv.invoice_no}</div>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200/80 text-xs">
              <div>
                <div className="text-slate-500">Student Name</div>
                <div className="font-bold text-slate-900 text-sm">{inv.student_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Class &amp; Section</div>
                <div className="font-bold text-slate-900 text-sm">
                  {inv.class_name} {inv.class_section}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Admission No / Roll No</div>
                <div className="font-semibold text-slate-800">
                  {inv.admission_no} · #{inv.roll_no || '-'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Parent / Guardian</div>
                <div className="font-semibold text-slate-800">{inv.parent_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Payment Reference</div>
                <div className="font-mono font-semibold text-slate-800">
                  {inv.payment_ref || '—'} ({inv.payment_method || 'Pending'})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Payment Date</div>
                <div className="font-semibold text-slate-800">
                  {inv.paid_at ? formatDateTime(inv.paid_at) : `Due: ${inv.due_date}`}
                </div>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-100 text-slate-600 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Particulars / Fee Head</th>
                  <th className="px-4 py-3 text-right">Billed Amount</th>
                  <th className="px-4 py-3 text-right">Paid Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">{inv.fee_title}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatINR(inv.amount_due)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">
                    {formatINR(inv.amount_paid)}
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-emerald-50 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-3">Remaining Balance</td>
                  <td className="px-4 py-3 text-right" colSpan={2}>
                    {balance === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-800">
                        <CheckCircle2 className="w-4 h-4" /> ₹0 — FULLY PAID
                      </span>
                    ) : (
                      <span className="text-rose-700">{formatINR(balance)} Due</span>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>Session: {school?.academic_session}</span>
              <span>Authorized Signatory — {school?.principal_name}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
