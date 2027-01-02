import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw, Zap } from 'lucide-react';
import { api, formatDateTime } from '../lib/api';

export const AutomationLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [category, setCategory] = useState('all');
  const [running, setRunning] = useState(false);

  const load = async () => {
    const [lRes, rRes] = await Promise.all([
      api.get(`/api/whatsapp/logs?category=${category}`),
      api.get('/api/automations/runs'),
    ]);
    setLogs(lRes.logs || []);
    setRuns(rRes.runs || []);
  };

  useEffect(() => {
    load();
  }, [category]);

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await api.post('/api/automations/run-now');
      await load();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">WhatsApp &amp; Cron Logs</h1>
          <p className="text-xs text-slate-500">
            Message delivery status &amp; scheduled runs.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleRunNow}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> {running ? 'Running...' : 'Trigger Scheduler Now'}
          </button>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        {[
          'all',
          'admission_bot',
          'admission_alert',
          'attendance',
          'leave_request',
          'teacher_note',
          'fee_query',
          'homework',
          'exam_reminder',
          'worksheet',
          'diary',
          'notice',
          'holiday',
          'ptm',
          'marks',
          'fee_reminder',
          'fee_receipt',
        ].map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase cursor-pointer ${
              category === cat ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {cat.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Recipient / Sender</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{l.contact_name || l.phone}</div>
                    <div className="text-[11px] font-mono text-slate-400">{l.phone}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                      {l.direction === 'inbound' ? 'Parent In' : l.category.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    <div className="line-clamp-2 text-slate-700 whitespace-pre-line">{l.body}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`ep-keep-status px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        l.delivery_status === 'failed'
                          ? 'bg-rose-100 text-rose-800'
                          : l.provider === 'simulator'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {l.delivery_status} ({l.provider})
                    </span>
                    {l.error_message && (
                      <div className="mt-1 text-[11px] font-medium text-rose-700 max-w-xs leading-snug">
                        {l.error_message}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Activity className="w-4 h-4 text-emerald-700" />
            Automated Cron Runs
          </div>
          <div className="space-y-2.5">
            {runs.map((run) => (
              <div key={run.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 uppercase text-[10px]">{run.triggered_by}</span>
                  <span className="text-[10px] text-slate-400">{formatDateTime(run.created_at)}</span>
                </div>
                <div className="text-slate-700 mt-1">{run.summary}</div>
                <div className="text-emerald-700 font-semibold mt-1">{run.messages_dispatched} dispatched</div>
              </div>
            ))}
            {runs.length === 0 && (
              <div className="text-xs text-slate-400 py-6 text-center">No scheduler runs recorded yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
