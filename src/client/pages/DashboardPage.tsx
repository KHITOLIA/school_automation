import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  MessageSquareText,
  Send,
  ShieldCheck,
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

  const role = user?.role === 'super_admin' ? 'admin' : (user?.role || 'teacher');
  const isAdmin = role === 'admin';
  const canUseBotDemo = isAdmin || role === 'admission';
  const canViewAdmissions = isAdmin || role === 'admission';
  const canViewFees = isAdmin || role === 'accounts';
  const canRunScheduler = isAdmin || role === 'accounts';
  const canViewAcademics = isAdmin || role === 'teacher';

  const { stats, school, upcomingExams, recentInquiries, recentMessages, recentRuns, complianceSummary } = data;

  const cards = [
    {
      label: 'Active Students',
      value: stats.activeStudents,
      sub: canViewAcademics ? `${stats.homeworkDispatched} homework alerts sent` : 'Enrolled students directory',
      icon: Users,
      tone: 'bg-[#72182E]/12 text-[#72182E]',
      to: '/students',
      roles: ['admin', 'teacher', 'admission', 'accounts'],
    },
    {
      label: 'Upcoming Exams',
      value: upcomingExams.length,
      sub: upcomingExams[0] ? `Next: ${upcomingExams[0].subject} (${upcomingExams[0].exam_date})` : 'Schedule exam & auto-reminders',
      icon: CalendarClock,
      tone: 'bg-[#58665A]/15 text-[#424E44]',
      to: '/exams',
      roles: ['teacher'],
    },
    {
      label: 'Homework Alerts Sent',
      value: stats.homeworkDispatched,
      sub: 'Shared directly to parents on WhatsApp',
      icon: BookOpen,
      tone: 'bg-[#72182E]/12 text-[#72182E]',
      to: '/homework',
      roles: ['teacher'],
    },
    {
      label: 'Pending Leave Requests',
      value: stats.pendingLeaves || 0,
      sub: 'Parent leave notes awaiting review',
      icon: ClipboardCheck,
      tone: 'bg-amber-100 text-amber-800',
      to: '/attendance',
      roles: ['teacher'],
    },
    {
      label: 'Admission Inquiries',
      value: stats.totalInquiries,
      sub: `${stats.activeLeads} active leads · ${stats.admittedLeads} admitted`,
      icon: UserPlus,
      tone: 'bg-[#58665A]/15 text-[#424E44]',
      to: '/admissions',
      roles: ['admin', 'admission'],
    },
    {
      label: 'WhatsApp Dispatched',
      value: stats.whatsappSent,
      sub: `${stats.whatsappInbound} parent replies · ${stats.autoRemindersSent} auto-reminders`,
      icon: MessageSquareText,
      tone: 'bg-[#72182E]/12 text-[#72182E]',
      to: '/logs',
      roles: ['admin'],
    },
    {
      label: 'Pending Fees',
      value: formatINR(stats.pendingFees),
      sub: `${stats.overdueInvoices} overdue · ${formatINR(stats.collectedFees)} collected`,
      icon: CreditCard,
      tone: 'bg-amber-100 text-amber-800',
      to: '/fees',
      roles: ['admin', 'accounts'],
    },
    {
      label: 'Fees Collected',
      value: formatINR(stats.collectedFees),
      sub: `${stats.autoRemindersSent} fee & due reminders sent`,
      icon: Send,
      tone: 'bg-[#58665A]/15 text-[#424E44]',
      to: '/fees',
      roles: ['accounts'],
    },
  ].filter((c) => c.roles.includes(role));

  const quickActions = [
    { to: '/whatsapp', label: 'WhatsApp Bot & Inbox', icon: MessageSquareText, desc: 'Test admission bot & chats', roles: ['admission'] },
    { to: '/admissions', label: 'Admission Leads', icon: UserPlus, desc: 'Track inquiries & forms', roles: ['admission'] },
    { to: '/attendance', label: 'Daily Attendance', icon: ClipboardCheck, desc: stats.pendingLeaves > 0 ? `${stats.pendingLeaves} pending leave reqs` : 'Roll call & absentee alerts', roles: ['admin', 'teacher'] },
    { to: '/homework', label: 'Send Homework', icon: BookOpen, desc: 'Auto-notify class parents', roles: ['admin', 'teacher'] },
    { to: '/exams', label: 'Exam & Worksheets', icon: CalendarClock, desc: 'Dates, syllabus & PDFs', roles: ['admin', 'teacher'] },
    { to: '/notices', label: 'Diary & Notices', icon: Bell, desc: 'PTM, holidays & events', roles: ['admin', 'teacher'] },
    { to: '/results', label: 'Publish Marks', icon: Award, desc: 'Report cards on WhatsApp', roles: ['admin', 'teacher'] },
    { to: '/fees', label: 'Fee Reminders', icon: Send, desc: 'Due alerts & receipts', roles: ['admin', 'accounts'] },
    { to: '/gate-pass', label: 'Early Pickup & Gate', icon: ShieldCheck, desc: 'Digital gate pass & parent alert', roles: ['admin', 'admission', 'teacher'] },
    { to: '/logs', label: 'Automation Logs', icon: Zap, desc: 'Audit scheduled dispatches', roles: ['accounts'] },
  ].filter((q) => q.roles.includes(role));

  const roleSubtitle =
    role === 'teacher'
      ? 'Upload daily homework, exam schedules, worksheets, school diary notices, and marks directly to parents.'
      : role === 'admission'
        ? 'Manage parent WhatsApp inquiries, test the Admission Bot, send admission forms, and convert leads.'
        : role === 'accounts'
          ? 'Manage student fee invoices, track collections, trigger automated fee due reminders, and review logs.'
          : 'Automated Admission Inquiry Bot, Daily Homework, Exam Reminders, Worksheets, Diary, Marks & Fee Reminders.';

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="ep-hero rounded-2xl bg-gradient-to-br from-[#F6EFE3] to-[#EDE2CF] text-[#1E2720] border border-[#48554A]/20 p-6 lg:p-7 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#FAF5EB] bg-[#72182E] px-3 py-1 rounded-full shadow-xs">
            <Sparkles className="w-3.5 h-3.5" />
            {school?.whatsapp_provider === 'simulator'
              ? 'Built-In Simulator Mode (Ready for Meta/Twilio API)'
              : `${school?.whatsapp_provider?.toUpperCase()} WhatsApp API Connected`}
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold mt-2.5 tracking-tight text-[#1E2720]">
            {school?.school_name || 'School Automation'}
          </h1>
          <p className="text-[#4F5B51] text-xs lg:text-sm mt-1">{roleSubtitle}</p>
        </div>

        {(canUseBotDemo || canRunScheduler) && (
          <div className="flex flex-wrap gap-2.5">
            {canUseBotDemo && (
              <Link
                to="/whatsapp"
                className="ep-keep-status inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-bold shadow-xs transition"
              >
                <MessageSquareText className="w-4 h-4" />
                Test WhatsApp Bot Live
              </Link>
            )}
            {canRunScheduler && (
              <button
                onClick={triggerSweep}
                disabled={running}
                className="ep-keep-status inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#58665A] hover:bg-[#48554A] text-[#FAF5EB] text-xs font-semibold transition cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[#F4EDE0]" />
                {running ? 'Running Cron...' : 'Run Exam & Fee Scheduler'}
              </button>
            )}
          </div>
        )}
      </div>

      {runResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ⚡ {runResult}
        </div>
      )}

      {stats.activeStudents === 0 && isAdmin && (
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
      <div className={`grid sm:grid-cols-2 ${cards.length >= 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3'} gap-4`}>
        {cards.map((c) => (
          <Link
            key={c.label}
            to={c.to}
            className="group bg-white rounded-2xl border border-slate-200/80 p-5 hover:border-[#72182E]/45 hover:shadow-sm transition"
          >
            <div className="flex items-center justify-between">
              <div className={`w-10 h-10 rounded-xl ${c.tone} flex items-center justify-center`}>
                <c.icon className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-[#7B8A7D] group-hover:text-[#72182E] transition" />
            </div>
            <div className="mt-4 text-2xl font-bold text-slate-900 tabular-nums">{c.value}</div>
            <div className="text-xs font-semibold text-slate-700 mt-0.5">{c.label}</div>
            <div className="text-[11px] text-slate-500 mt-1">{c.sub}</div>
          </Link>
        ))}
      </div>

      {/* Quick Actions */}
      <div className={`grid grid-cols-2 ${quickActions.length >= 5 ? 'md:grid-cols-5' : quickActions.length === 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-3`}>
        {quickActions.map((q) => (
          <Link
            key={q.to}
            to={q.to}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 hover:border-[#72182E]/45 transition flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-[#72182E]/10 text-[#72182E] flex items-center justify-center shrink-0">
              <q.icon className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">{q.label}</div>
              <div className="text-[11px] text-slate-500">{q.desc}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Principal Daily Compliance Tracker (Admin only) */}
      {isAdmin && Array.isArray(complianceSummary) && complianceSummary.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Today&apos;s Class Compliance Check</h2>
              <p className="text-xs text-slate-500">
                Daily attendance marking and homework upload status across classes{stats.pendingLeaves > 0 ? ` · ${stats.pendingLeaves} leave request(s) pending` : ''}
              </p>
            </div>
            <Link to="/attendance" className="text-xs font-semibold text-emerald-700 hover:underline shrink-0">
              Open Attendance &amp; Leaves →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Class &amp; Section</th>
                  <th className="py-2 px-3 font-semibold">Students</th>
                  <th className="py-2 px-3 font-semibold">Attendance Today</th>
                  <th className="py-2 pl-3 font-semibold">Homework Today</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {complianceSummary.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-slate-900">
                        {row.name} {row.section}
                      </div>
                      {row.class_teacher_name && (
                        <div className="text-[11px] text-slate-500">{row.class_teacher_name}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 tabular-nums">{row.student_count}</td>
                    <td className="py-2.5 px-3">
                      {Number(row.attendance_marked) > 0 ? (
                        <span className="ep-keep-status inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                          <CheckCircle2 className="ep-keep-status w-3 h-3" />
                          Marked ({row.attendance_marked}
                          {Number(row.absent_count) > 0 ? ` · ${row.absent_count} absent` : ''})
                        </span>
                      ) : (
                        <span className="ep-keep-status inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px]">
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3">
                      {Number(row.homework_today) > 0 ? (
                        <span className="ep-keep-status inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                          <CheckCircle2 className="ep-keep-status w-3 h-3" />
                          {row.homework_today} Posted
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold text-[11px]">
                          None yet
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Main Split Grid */}
      <div className={`grid ${isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-6`}>
        {/* Recent WhatsApp Stream (Admin / Super Admin only) */}
        {isAdmin && (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5">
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
                          className={`ep-keep-status text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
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
        )}

        {/* Role-scoped Right/Primary Panels */}
        <div className={isAdmin ? 'space-y-6' : 'lg:col-span-2 grid lg:grid-cols-2 gap-6'}>
          {canViewAdmissions && (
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
          )}

          {canViewAcademics && (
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
          )}

          {role === 'accounts' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">Recent Fee &amp; Scheduler Runs</h2>
                <Link to="/logs" className="text-xs font-semibold text-emerald-700 hover:underline">
                  Automation Logs →
                </Link>
              </div>
              <div className="space-y-2.5">
                {(recentRuns || []).length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-400">No automated scheduler runs recorded yet.</div>
                ) : (
                  recentRuns.map((run: any) => (
                    <div key={run.id} className="p-3 rounded-xl border border-slate-200/70 bg-slate-50/60 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 capitalize">{run.trigger_type} Check</div>
                        <div className="text-[11px] text-slate-500">{run.summary || `${run.messages_sent || 0} reminder(s) sent`}</div>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">{formatDateTime(run.created_at)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
