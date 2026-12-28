import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, GraduationCap, Printer } from 'lucide-react';
import { formatDateTime, formatINR } from '../lib/api';

export const PublicReceiptPage: React.FC = () => {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/public/receipt/${token}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Fee receipt not found'))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-rose-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading fee receipt...</div>;
  }

  const { invoice, school } = data;
  const balance = Number(invoice.amount_due) - Number(invoice.amount_paid);

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-2xl mx-auto mb-3 flex justify-end print:hidden">
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" /> Print / Save PDF Receipt
        </button>
      </div>

      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-950 text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold">{school?.school_name || 'School Fee Receipt'}</h1>
              <p className="text-xs text-slate-300">
                {school?.address} {school?.phone ? `· ${school.phone}` : ''}
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">Official Fee Receipt</div>
            <div className="text-sm font-mono font-bold text-white mt-0.5">{invoice.invoice_no}</div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-4 text-xs">
            <div>
              <div className="text-slate-400">Student Name</div>
              <div className="font-bold text-slate-900 mt-0.5">{invoice.student_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Class &amp; Admission</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {invoice.class_name} {invoice.class_section} · {invoice.admission_no}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Parent / Guardian</div>
              <div className="font-bold text-slate-900 mt-0.5">{invoice.parent_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Session</div>
              <div className="font-bold text-slate-900 mt-0.5">{school?.academic_session || '2026-27'}</div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-2.5">Fee Particulars</th>
                  <th className="px-4 py-2.5 text-right">Due Date</th>
                  <th className="px-4 py-2.5 text-right">Billed Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">{invoice.fee_title}</td>
                  <td className="px-4 py-3 text-right text-slate-600">{invoice.due_date}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                    {formatINR(invoice.amount_due)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">Total Billed</div>
              <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatINR(invoice.amount_due)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] text-emerald-700">Amount Paid</div>
              <div className="text-base font-bold text-emerald-900 mt-0.5 tabular-nums">
                {formatINR(invoice.amount_paid)}
              </div>
            </div>
            <div
              className={`p-3 rounded-xl border ${
                balance <= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="text-[11px] text-slate-600">Balance Due</div>
              <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">{formatINR(Math.max(0, balance))}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 text-xs">
            <div className="space-y-0.5 text-slate-600">
              <div>
                <strong>Payment Mode:</strong> {invoice.payment_method || 'Pending'}
                {invoice.payment_ref ? ` · Ref: ${invoice.payment_ref}` : ''}
              </div>
              <div>
                <strong>Paid On:</strong> {invoice.paid_at ? formatDateTime(invoice.paid_at) : 'Not paid yet'}
              </div>
            </div>

            {balance <= 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs uppercase">
                <CheckCircle2 className="w-4 h-4" /> Paid in Full
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 font-bold text-xs uppercase">
                {invoice.status}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
