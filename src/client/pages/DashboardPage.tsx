import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  MessageSquareText,
  Settings,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getStoredUser } from '../lib/api';

export const DashboardPage: React.FC = () => {
  const user = getStoredUser();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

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

  if (loading || !data) {
    return <div className="py-20 text-center text-sm text-[#FAF6EC]">Loading workspace...</div>;
  }

  const role = user?.role || 'teacher';
  const isAdmin = role === 'admin';
  const canUseBotDemo = isAdmin || role === 'admission';
  const canViewAdmissions = isAdmin || role === 'admission';
  const canViewAcademics = isAdmin || role === 'teacher';

  const {
    stats,
    school,
    upcomingExams,
    recentInquiries,
    recentMessages,
    recentRuns,
    complianceSummary,
    pendingLeavesList,
  } = data;

  const cards = [
    {
      label: 'Active Students',
      value: stats.activeStudents,
      sub: canViewAcademics ? `${stats.homeworkDispatched} homework sent` : 'Enrolled strength',
      to: '/students',
      roles: ['admin', 'teacher', 'admission', 'accounts'],
    },
    {
      label: 'Upcoming Exams',
      value: upcomingExams.length,
      sub: upcomingExams[0] ? `Next: ${upcomingExams[0].subject} (${upcomingExams[0].exam_date})` : 'No upcoming schedule',
      to: '/exams',
      roles: ['teacher'],
    },
    {
      label: 'Homework Sent',
      value: stats.homeworkDispatched,
      sub: 'Dispatched to parents',
      to: '/homework',
      roles: ['teacher'],
    },
    {
      label: 'Pending Leaves',
      value: stats.pendingLeaves || 0,
      sub: stats.pendingLeaves > 0 ? 'Tap to approve or decline' : 'Awaiting review',
      to: '/attendance?tab=leaves',
      roles: ['teacher'],
    },
    {
      label: 'Admission Leads',
      value: stats.totalInquiries,
      sub: `${stats.activeLeads} active · ${stats.admittedLeads} admitted`,
      to: '/admissions',
      roles: ['admin', 'admission'],
    },
    {
      label: 'Messages Sent',
      value: stats.whatsappSent,
      sub: `${stats.whatsappInbound} replies · ${stats.autoRemindersSent} auto`,
      to: '/logs',
      roles: ['admin'],
    },
    {
      label: 'Pending Fees',
      value: formatINR(stats.pendingFees),
      sub: `${stats.overdueInvoices} overdue · ${formatINR(stats.collectedFees)} collected`,
      to: '/fees',
      roles: ['admin', 'accounts'],
    },
    {
      label: 'Fees Collected',
      value: formatINR(stats.collectedFees),
      sub: `${stats.autoRemindersSent} reminders sent`,
      to: '/fees',
      roles: ['accounts'],
    },
  ].filter((c) => c.roles.includes(role));

  const roleSubtitle =
    role === 'teacher'
      ? 'Assigned classes, roll-no progress, homework & marks'
      : role === 'admission'
        ? 'Parent inquiries, leads & online admission forms'
        : role === 'accounts'
          ? 'Fee invoices, collections & scheduled reminders'
          : `Academic Session ${school?.academic_session || '2026-27'}`;

  return (
    <div className="space-y-6">
      {/* Crisp Operational Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-[#FAF6EC] tracking-tight">
            {school?.school_name || 'School Workspace'}
          </h1>
          <p className="text-xs text-[#E4ECE2] mt-0.5">{roleSubtitle}</p>
        </div>

        {(canUseBotDemo || isAdmin) && (
          <div className="flex flex-wrap items-center gap-2">
            {canUseBotDemo && (
              <Link
                to="/whatsapp"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAF6EC] hover:bg-[#EFE7D8] text-[#1E2720] border border-[#48554A]/25 text-xs font-semibold transition"
              >
                <MessageSquareText className="w-3.5 h-3.5 text-[#72182E]" />
                Messaging &amp; Preview
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#48554A] hover:bg-[#3C473E] text-[#FAF5EB] border border-[#F4EDE0]/20 text-xs font-semibold transition"
              >
                <Settings className="w-3.5 h-3.5" />
                School Setup
              </Link>
            )}
          </div>
        )}
      </div>

      {/* First-Time Checklist (only when empty for Admin) */}
      {stats.activeStudents === 0 && isAdmin && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-900">Setup Checklist</div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
            {[
              { to: '/settings', title: '1. School Profile', sub: 'Fee slabs, bus & facilities' },
              { to: '/settings', title: '2. Staff Accounts', sub: 'Assign classes to teachers' },
              { to: '/students', title: '3. Add Students', sub: 'Directory (LKG–Class 12)' },
              { to: '/whatsapp', title: '4. Preview Replies', sub: 'Test parent WhatsApp desk' },
              { to: '/homework', title: '5. First Dispatch', sub: 'Send homework or fee dues' },
            ].map((step) => (
              <Link
                key={step.title}
                to={step.to}
                className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#72182E]/50 transition"
              >
                <div className="font-semibold text-[#72182E]">{step.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{step.sub}</div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Segmented Metric Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <div
          className={`grid sm:grid-cols-2 ${cards.length >= 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3'} divide-y sm:divide-y-0 sm:divide-x divide-slate-200`}
        >
          {cards.map((c) => (
            <Link key={c.label} to={c.to} className="block p-4 lg:p-5 hover:bg-slate-50/70 transition">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{c.label}</div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{c.value}</div>
              <div className="text-[11px] text-slate-500 mt-1">{c.sub}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Principal Daily Compliance Tracker (Admin only) */}
      {isAdmin && Array.isArray(complianceSummary) && complianceSummary.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Today&apos;s Class Status</h2>
              <p className="text-xs text-slate-500">
                Daily attendance &amp; homework coverage{stats.pendingLeaves > 0 ? ` · ${stats.pendingLeaves} pending leaves` : ''}
              </p>
            </div>
            <Link to="/attendance" className="text-xs font-semibold text-emerald-700 hover:underline shrink-0">
              Open Attendance →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Class</th>
                  <th className="px-4 py-2.5 font-semibold">Students</th>
                  <th className="px-4 py-2.5 font-semibold">Attendance Today</th>
                  <th className="px-5 py-2.5 font-semibold">Homework Today</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {complianceSummary.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {row.name} {row.section}
                      </div>
                      {row.class_teacher_name && (
                        <div className="text-[11px] text-slate-500">{row.class_teacher_name}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{row.student_count}</td>
                    <td className="px-4 py-2.5">
                      {Number(row.attendance_marked) > 0 ? (
                        <span className="ep-keep-status inline-flex items-center gap-1.5 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          Marked ({row.attendance_marked}
                          {Number(row.absent_count) > 0 ? ` · ${row.absent_count} absent` : ''})
                        </span>
                      ) : (
                        <span className="text-amber-800 font-medium">Pending</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5">
                      {Number(row.homework_today) > 0 ? (
                        <span className="ep-keep-status inline-flex items-center gap-1.5 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          {row.homework_today} Posted
                        </span>
                      ) : (
                        <span className="text-slate-500">None yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Operational Activity */}
      <div className={`grid ${isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-5`}>
        {isAdmin && (
          <div className="lg:col-span-2 min-w-0 bg-white rounded-xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Recent WhatsApp Activity</h2>
                <p className="text-xs text-slate-500">Latest inbound &amp; outbound messages</p>
              </div>
              <Link to="/logs" className="text-xs font-semibold text-emerald-700 hover:underline">
                View All →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {recentMessages.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No messages dispatched yet.
                </div>
              ) : (
                recentMessages.map((m: any) => (
                  <div key={m.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`ep-keep-status text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            m.direction === 'inbound'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {m.direction === 'inbound' ? 'Inbound' : m.category.replace('_', ' ')}
                        </span>
                        <span className="text-xs font-semibold text-slate-900">
                          {m.contact_name || m.phone}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">{m.phone}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2 whitespace-pre-line">{m.body}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">{formatDateTime(m.created_at)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        <div className={isAdmin ? 'space-y-5' : 'lg:col-span-2 grid lg:grid-cols-2 gap-5'}>
          {canViewAdmissions && (
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Latest Admission Leads</h2>
                <Link to="/admissions" className="text-xs font-semibold text-emerald-700 hover:underline">
                  Pipeline →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {recentInquiries.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No leads recorded yet.</div>
                ) : (
                  recentInquiries.map((inq: any) => (
                    <div key={inq.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {inq.student_name || inq.parent_name || inq.parent_whatsapp}
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                          {inq.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        {inq.applying_class || inq.inquiry_topic} · {inq.parent_whatsapp}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {canViewAcademics && (role === 'teacher' || (pendingLeavesList || []).length > 0) && (
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Pending Leave Requests</h2>
                <div className="flex items-center gap-3">
                  <Link to="/attendance?tab=messages" className="text-xs font-semibold text-slate-600 hover:underline">
                    Parent Messages
                  </Link>
                  <Link to="/attendance?tab=leaves" className="text-xs font-semibold text-emerald-700 hover:underline">
                    Review →
                  </Link>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {(pendingLeavesList || []).length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No pending leave requests.</div>
                ) : (
                  pendingLeavesList.map((lv: any) => (
                    <Link
                      key={lv.id}
                      to="/attendance?tab=leaves"
                      className="block px-5 py-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {lv.student_name} · {lv.class_name} {lv.class_section}
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800 shrink-0">
                          {lv.from_date === lv.to_date ? lv.from_date : `${lv.from_date} → ${lv.to_date}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-1">
                        {lv.reason}
                        {lv.parent_name ? ` · ${lv.parent_name}` : ''}
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}

          {canViewAcademics && (
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Upcoming Exams</h2>
                <Link to="/exams" className="text-xs font-semibold text-emerald-700 hover:underline">
                  Schedule →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {upcomingExams.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No upcoming exams.</div>
                ) : (
                  upcomingExams.map((ex: any) => (
                    <div key={ex.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {ex.subject} · {ex.class_name} {ex.class_section}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-emerald-700">{ex.exam_date}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{ex.syllabus}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {role === 'accounts' && (
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Recent Scheduled Runs</h2>
                <Link to="/logs" className="text-xs font-semibold text-emerald-700 hover:underline">
                  Logs →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {(recentRuns || []).length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No scheduled runs recorded yet.</div>
                ) : (
                  recentRuns.map((run: any) => (
                    <div key={run.id} className="px-5 py-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 capitalize">{run.trigger_type} Run</div>
                        <div className="text-[11px] text-slate-500">{run.summary || `${run.messages_sent || 0} sent`}</div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">{formatDateTime(run.created_at)}</span>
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
