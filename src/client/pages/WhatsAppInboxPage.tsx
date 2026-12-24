import React, { useEffect, useState } from 'react';
import { Bot, PauseCircle, PlayCircle, Plus, RefreshCw, Send, Smartphone } from 'lucide-react';
import { api, formatDateTime } from '../lib/api';
import { WhatsAppPhonePreview, type SimMessage } from '../components/WhatsAppPhonePreview';

export const WhatsAppInboxPage: React.FC = () => {
  const [threads, setThreads] = useState<any[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [session, setSession] = useState<any>(null);
  const [student, setStudent] = useState<any>(null);
  const [inquiry, setInquiry] = useState<any>(null);
  const [schoolName, setSchoolName] = useState('School WhatsApp');

  // Simulator controls
  const [simPhone, setSimPhone] = useState('+919000000001');
  const [simName, setSimName] = useState('Test Parent');
  const [simInput, setSimInput] = useState('');
  const [simSending, setSimSending] = useState(false);

  // Staff manual reply
  const [staffReply, setStaffReply] = useState('');
  const [replySending, setReplySending] = useState(false);

  const loadThreads = async (preferPhone?: string) => {
    const [tRes, sRes] = await Promise.all([
      api.get('/api/whatsapp/threads'),
      api.get('/api/public/school'),
    ]);
    setThreads(tRes.threads || []);
    if (sRes.school?.school_name) setSchoolName(sRes.school.school_name);

    const target = preferPhone || selectedPhone || tRes.threads?.[0]?.phone || '';
    if (target) {
      setSelectedPhone(target);
      await loadThreadDetail(target);
    }
  };

  const loadThreadDetail = async (phone: string) => {
    if (!phone) return;
    const res = await api.get(`/api/whatsapp/threads/${encodeURIComponent(phone)}`);
    setMessages(res.messages || []);
    setSession(res.session);
    setStudent(res.student);
    setInquiry(res.inquiry);
  };

  useEffect(() => {
    loadThreads();
  }, []);

  const handleSimSend = async (text: string) => {
    setSimSending(true);
    setSimInput('');
    try {
      await api.post('/api/simulator/incoming', {
        phone: simPhone,
        contactName: simName,
        text,
      });
      await loadThreads(simPhone);
    } finally {
      setSimSending(false);
    }
  };

  const handleStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffReply.trim() || !selectedPhone) return;
    setReplySending(true);
    try {
      await api.post(`/api/whatsapp/threads/${encodeURIComponent(selectedPhone)}/reply`, {
        text: staffReply.trim(),
      });
      setStaffReply('');
      await loadThreads(selectedPhone);
    } finally {
      setReplySending(false);
    }
  };

  const handleToggleBot = async () => {
    if (!selectedPhone) return;
    const nextPaused = !session?.bot_paused;
    await api.post(`/api/whatsapp/threads/${encodeURIComponent(selectedPhone)}/toggle-bot`, {
      paused: nextPaused,
    });
    await loadThreadDetail(selectedPhone);
  };

  const startFreshParentTest = () => {
    const rand = Math.floor(1000 + Math.random() * 8999);
    const newPhone = `+91989900${rand}`;
    setSimPhone(newPhone);
    setSimName(`Parent Test #${rand}`);
    setSelectedPhone(newPhone);
    setMessages([]);
    setInquiry(null);
    setStudent(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">WhatsApp Inbox & Live Admission Bot Simulator</h1>
          <p className="text-xs text-slate-500">
            Test parent admission inquiries on the right phone mockup or reply directly to any parent conversation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={startFreshParentTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Parent Test Number
          </button>
          <button
            onClick={() => loadThreads(selectedPhone)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid xl:grid-cols-12 gap-5 items-start">
        {/* Left: Conversation Threads */}
        <div className="xl:col-span-3 min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">Recent Chats ({threads.length})</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
            {threads.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No WhatsApp conversations yet. Send "Hi" in the right-hand Parent Simulator to start your first test!
              </div>
            ) : (
              threads.map((t) => (
                <button
                  key={t.phone}
                  onClick={() => {
                    setSelectedPhone(t.phone);
                    setSimPhone(t.phone);
                    setSimName(t.display_name || t.phone);
                    loadThreadDetail(t.phone);
                  }}
                  className={`w-full text-left p-3.5 hover:bg-slate-50 transition cursor-pointer ${
                    selectedPhone === t.phone ? 'bg-emerald-50/80 border-l-4 border-l-emerald-600' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">{t.display_name}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">{formatDateTime(t.last_at)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t.phone}</div>
                  <p className="text-[11px] text-slate-600 mt-1 line-clamp-1">{t.last_message}</p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Center: Staff Chat View & Manual Takeover */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 flex flex-col h-[610px] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                {student?.parent_name || inquiry?.parent_name || selectedPhone || 'Select a thread'}
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                <span>{selectedPhone}</span>
                {student && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                    Student: {student.full_name} ({student.class_name})
                  </span>
                )}
                {!student && inquiry && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                    Lead #{inquiry.id} · {inquiry.status}
                  </span>
                )}
              </div>
            </div>
            {selectedPhone && (
              <button
                onClick={handleToggleBot}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  session?.bot_paused
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {session?.bot_paused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                {session?.bot_paused ? 'Resume Bot' : 'Bot Active'}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
            {messages.map((m: any) => {
              const isOutbound = m.direction === 'outbound';
              return (
                <div key={m.id} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                      isOutbound
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-800 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 text-[10px] opacity-75">
                      <Bot className="w-3 h-3" />
                      <span className="uppercase font-bold">{isOutbound ? m.category.replace('_', ' ') : 'Parent'}</span>
                    </div>
                    <div className="whitespace-pre-line break-words">{m.body}</div>
                    <div className="mt-1 text-[10px] opacity-70 text-right">{formatDateTime(m.created_at)}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleStaffReply} className="p-3 border-t border-slate-200 bg-white space-y-1.5">
            <label className="block text-[10px] font-semibold text-slate-500">
              Manual Staff Reply (Sends directly to parent&apos;s WhatsApp)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={staffReply}
                onChange={(e) => setStaffReply(e.target.value)}
                placeholder="Type your reply to the parent..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={replySending || !selectedPhone || !staffReply.trim()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Reply
              </button>
            </div>
          </form>
        </div>

        {/* Right: Parent Phone Simulator */}
        <div className="xl:col-span-4 space-y-2.5">
          <div className="bg-white rounded-xl border border-slate-200/80 p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-slate-800">Simulated Parent WhatsApp Number</label>
                <input
                  type="text"
                  placeholder="e.g. +919900112233"
                  value={simPhone}
                  onChange={(e) => setSimPhone(e.target.value)}
                  className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 w-36 mt-0.5"
                />
              </div>
            </div>
            <button
              onClick={() => loadThreadDetail(simPhone)}
              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Sync Chat
            </button>
          </div>

          <WhatsAppPhonePreview
            schoolName={schoolName}
            phoneLabel={simPhone}
            messages={selectedPhone === simPhone ? messages : []}
            inputValue={simInput}
            onInputChange={setSimInput}
            onSend={handleSimSend}
            sending={simSending}
          />
        </div>
      </div>
    </div>
  );
};
