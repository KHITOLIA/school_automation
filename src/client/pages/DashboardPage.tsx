import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CreditCard,
  MessageSquareText,
  Send,
  Sparkles,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getStoredUser } from '../lib/api';

export const DashboardPage: React.FC = () => {
  const user = getStoredUser();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await api.get('/api/dashboard/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const triggerSweep = async () => {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await api.post('/api/automations/run-now');
      setRunResult(`Sent ${res.totalSent} messages (${res.summary})`);
      await load();
    } finally {
      setRunning(false);
    }
  };

  if (loading || !data) {
    return <div className="py-20 text-center text-sm text-slate-500">Loading school automation command center...</div>;
  }

  const { stats, school, upcomingExams, recentInquiries, recentMessages } = data;

  const cards = [
    {
      label: 'Active Students',
      value: stats.activeStudents,
      sub: `${stats.homeworkDispatched} homework alerts sent`,
      icon: Users,
      tone: 'bg-emerald-50 text-emerald-700',
      to: '/students',
    },
    {
      label: 'Admission Inquiries',
      value: stats.totalInquiries,
      sub: `${stats.activeLeads} active leads · ${stats.admittedLeads} admitted`,
      icon: UserPlus,
      tone: 'bg-sky-50 text-sky-700',
      to: '/admissions',
    },
    {
      label: 'WhatsApp Dispatched',
      value: stats.whatsappSent,
      sub: `${stats.whatsappInbound} parent replies · ${stats.autoRemindersSent} auto-reminders`,
      icon: MessageSquareText,
      tone: 'bg-violet-50 text-violet-700',
      to: '/whatsapp',
    },
    {
      label: 'Pending Fees',
      value: formatINR(stats.pendingFees),
      sub: `${stats.overdueInvoices} overdue · ${formatINR(stats.collectedFees)} collected`,
      icon: CreditCard,
      tone: 'bg-amber-50 text-amber-700',
      to: '/fees',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 lg:p-7 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-400/20 px-2.5 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" />
            {school?.whatsapp_provider === 'simulator'
              ? 'Built-In Simulator Mode (Ready for Meta/Twilio API)'
              : `${school?.whatsapp_provider?.toUpperCase()} WhatsApp API Connected`}
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold mt-2.5 tracking-tight">
            {school?.school_name || 'School Automation'}
          </h1>
          <p className="text-slate-300 text-xs lg:text-sm mt-1">
            Automated Admission Inquiry Bot, Daily Homework, Exam Reminders, Worksheets, Diary, Marks & Fee Reminders.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/whatsapp"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition"
          >
            <MessageSquareText className="w-4 h-4" />
            Test WhatsApp Bot Live
          </Link>
          <button
            onClick={triggerSweep}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
          >
            <Zap className="w-4 h-4 text-amber-300" />
            {running ? 'Running Cron...' : 'Run Exam & Fee Scheduler'}
          </button>
        </div>
      </div>

      {runResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ⚡ {runResult}
        </div>
      )}

      {stats.activeStudents === 0 && user?.role === 'admin' && (
        <div className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-3">
          <div className="text-sm font-bold text-slate-900">
            Fresh Workspace Ready — Follow These Steps to Test From Scratch:
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <Link to="/settings" className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-400">
              <div className="font-bold text-emerald-800">1. School Info & Fees</div>
              <div className="text-slate-500 mt-0.5">Add fee slabs, bus routes & facilities for bot replies.</div>
            </Link>
            <Link to="/settings" className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-400">
              <div className="font-bold text-emerald-800">2. Staff Logins</div>
              <div className="text-slate-500 mt-0.5">Create Teacher, Admission & Accounts staff accounts.</div>
            </Link>
            <Link to="/students" className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-400">
              <div className="font-bold text-emerald-800">3. Classes & Students</div>
              <div className="text-slate-500 mt-0.5">Add your first class and student + parent WhatsApp.</div>
            </Link>
            <Link to="/whatsapp" className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-400">
              <div className="font-bold text-emerald-800">4. Test Parent Bot</div>
              <div className="text-slate-500 mt-0.5">Simulate a parent inquiry & admission form capture.</div>
            </Link>
            <Link to="/homework" className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-400">
              <div className="font-bold text-emerald-800">5. Send Homework & Fees</div>
              <div className="text-slate-500 mt-0.5">Publish homework, marks, or fee reminders.</div>
            </Link>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <Link
            key={c.label}
            to={c.to}
            className="group bg-white rounded-2xl border border-slate-200/80 p-5 hover:border-emerald-300 hover:shadow-sm transition"
          >
            <div className="flex items-center justify-between">
              <div className={`w-10 h-10 rounded-xl ${c.tone} flex items-center justify-center`}>
                <c.icon className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 transition" />
            </div>
            <div className="mt-4 text-2xl font-bold text-slate-900 tabular-nums">{c.value}</div>
            <div className="text-xs font-semibold text-slate-700 mt-0.5">{c.label}</div>
            <div className="text-[11px] text-slate-500 mt-1">{c.sub}</div>
          </Link>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { to: '/homework', label: 'Send Homework', icon: BookOpen, desc: 'Auto-notify class parents' },
          { to: '/exams', label: 'Exam & Worksheets', icon: CalendarClock, desc: 'Dates, syllabus & PDFs' },
          { to: '/notices', label: 'Diary & Notices', icon: Bell, desc: 'PTM, holidays & events' },
          { to: '/results', label: 'Publish Marks', icon: Award, desc: 'Report cards on WhatsApp' },
          { to: '/fees', label: 'Fee Reminders', icon: Send, desc: 'Due alerts & receipts' },
        ].map((q) => (
          <Link
            key={q.to}
            to={q.to}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 hover:border-emerald-400 hover:bg-emerald-50/30 transition flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <q.icon className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">{q.label}</div>
              <div className="text-[11px] text-slate-500">{q.desc}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Main Split Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent WhatsApp Stream */}
        <div className="lg:col-span-2 min-w-0 bg-white rounded-2xl border border-slate-200/80 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Live WhatsApp Automation Stream</h2>
              <p className="text-xs text-slate-500">Real-time outbound parent updates and incoming inquiries</p>
            </div>
            <Link to="/logs" className="text-xs font-semibold text-emerald-700 hover:underline">
              View All Logs →
            </Link>
          </div>
          <div className="space-y-2.5">
            {recentMessages.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No WhatsApp messages dispatched yet. Test the bot in WhatsApp Bot & Inbox or publish homework.
              </div>
            ) : (
              recentMessages.map((m: any) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50/70 border border-slate-200/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          m.direction === 'inbound'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {m.direction === 'inbound' ? 'Parent In' : m.category.replace('_', ' ')}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">
                        {m.contact_name || m.phone}
                      </span>
                      <span className="text-[11px] text-slate-400">{m.phone}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2 whitespace-pre-line">{m.body}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">{formatDateTime(m.created_at)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Recent Admission Leads & Upcoming Exams */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Latest Admission Inquiries</h2>
              <Link to="/admissions" className="text-xs font-semibold text-emerald-700 hover:underline">
                Pipeline →
              </Link>
            </div>
            <div className="space-y-2.5">
              {recentInquiries.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">No admission leads captured yet.</div>
              ) : (
                recentInquiries.map((inq: any) => (
                  <div key={inq.id} className="p-3 rounded-xl border border-slate-200/70 bg-slate-50/60">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {inq.student_name || inq.parent_name || inq.parent_whatsapp}
                      </span>
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        {inq.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {inq.applying_class || inq.inquiry_topic} · {inq.parent_whatsapp}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Upcoming Exams (Auto-Remind)</h2>
              <Link to="/exams" className="text-xs font-semibold text-emerald-700 hover:underline">
                Manage →
              </Link>
            </div>
            <div className="space-y-2.5">
              {upcomingExams.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">No upcoming exams scheduled yet.</div>
              ) : (
                upcomingExams.map((ex: any) => (
                  <div key={ex.id} className="p-3 rounded-xl border border-slate-200/70 bg-slate-50/60">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {ex.subject} · {ex.class_name} {ex.class_section}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">{ex.exam_date}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 line-clamp-1">{ex.syllabus}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
