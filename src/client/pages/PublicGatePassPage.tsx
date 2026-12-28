import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import { formatDateTime } from '../lib/api';

export const PublicGatePassPage: React.FC = () => {
  const { code } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/public/gate-pass/${encodeURIComponent(code || '')}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Invalid or unknown Gate Pass code'))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [code]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-2">
          <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
          <div className="text-sm font-bold text-rose-900">{error}</div>
          <p className="text-xs text-slate-500">Ask the school office or class teacher to verify or re-issue the Gate Pass.</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Verifying gate pass...</div>;
  }

  const { gatePass, school } = data;
  const isToday = Boolean(gatePass.is_today);

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-lg mx-auto mb-3 flex justify-end print:hidden">
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" /> Print Gate Pass Slip
        </button>
      </div>

      <div className="max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-950 text-white p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold">{school?.school_name || 'School Security Gate Pass'}</h1>
              <p className="text-[11px] text-slate-300">
                {school?.address} {school?.phone ? `· ${school.phone}` : ''}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">Pass Code</div>
            <div className="text-sm font-mono font-bold text-white">{gatePass.pass_code}</div>
          </div>
        </div>

        <div
          className={`px-5 py-3 flex items-center gap-2 text-xs font-bold border-b ${
            isToday
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }`}
        >
          {isToday ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              VERIFIED EARLY EXIT PASS — VALID FOR TODAY
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              OLD / EXPIRED PASS — Issued {formatDateTime(gatePass.created_at)}
            </>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-4">
            <div>
              <div className="text-slate-400">Student Name</div>
              <div className="font-bold text-slate-900 text-sm mt-0.5">{gatePass.student_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Class &amp; Adm No</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {gatePass.class_name} {gatePass.class_section} · {gatePass.admission_no}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Registered Parent</div>
              <div className="font-semibold text-slate-800 mt-0.5">{gatePass.parent_name}</div>
            </div>
            <div>
              <div className="text-slate-400">Exit Time</div>
              <div className="font-semibold text-slate-800 mt-0.5">{gatePass.pickup_time}</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Authorized Guardian / Escort</div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {gatePass.pickup_by_name} ({gatePass.relation})
                </div>
                {gatePass.pickup_phone && (
                  <div className="text-xs font-mono text-slate-600 mt-0.5">{gatePass.pickup_phone}</div>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-mono text-[11px] font-bold">
                {gatePass.pass_code}
              </span>
            </div>
            <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
              <strong>Reason:</strong> {gatePass.reason}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-500">
            <span>
              <strong>Verified By Staff:</strong> {gatePass.verified_by}
            </span>
            <span>Issued: {formatDateTime(gatePass.created_at)}</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 text-[11px] text-slate-600 leading-relaxed">
            <strong>Security Guard Note:</strong> Verify the escort&apos;s name &amp; ID/photo and confirm that the pass shows{' '}
            <strong>VALID FOR TODAY</strong> before allowing campus exit. For questions call{' '}
            <strong>{school?.phone || 'the school office'}</strong>.
          </div>
        </div>
      </div>
    </div>
  );
};
