import React, { useEffect, useRef } from 'react';
import { CheckCheck, Paperclip, Send, Smartphone } from 'lucide-react';

export interface SimMessage {
  id: number | string;
  direction: 'inbound' | 'outbound';
  body: string;
  category?: string;
  media_url?: string | null;
  media_name?: string | null;
  created_at?: string;
}

interface WhatsAppPhonePreviewProps {
  schoolName: string;
  phoneLabel: string;
  messages: SimMessage[];
  inputValue: string;
  onInputChange: (v: string) => void;
  onSend: (text: string) => void;
  sending?: boolean;
  quickReplies?: Array<{ label: string; value: string }>;
}

function renderTextWithLinks(text: string, isOutboundFromSchool: boolean) {
  // Highlight URLs and *bold* WhatsApp tokens
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(https?:\/\/[^\s]+|\*[^*]+\*)/g);
    return (
      <div key={i} className={line.trim() === '' ? 'h-2' : ''}>
        {parts.map((part, idx) => {
          if (part.startsWith('http://') || part.startsWith('https://')) {
            return (
              <a
                key={idx}
                href={part}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium text-sky-700 break-all hover:text-sky-900"
              >
                {part}
              </a>
            );
          }
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={idx} className={isOutboundFromSchool ? 'font-semibold text-slate-900' : 'font-semibold'}>
                {part.slice(1, -1)}
              </strong>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </div>
    );
  });
}

export const WhatsAppPhonePreview: React.FC<WhatsAppPhonePreviewProps> = ({
  schoolName,
  phoneLabel,
  messages,
  inputValue,
  onInputChange,
  onSend,
  sending,
  quickReplies = [
    { label: 'Hi', value: 'Hi' },
    { label: '1 · Fees', value: '1' },
    { label: '3 · Bus Routes', value: '3' },
    { label: '4 · Facilities', value: '4' },
    { label: '5 · Apply Now', value: 'APPLY' },
  ],
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || sending) return;
    onSend(inputValue.trim());
  };

  return (
    <div className="wa-phone-shell flex flex-col rounded-[28px] border-[6px] border-[#3F4B41] bg-[#EFEAE2] shadow-xl overflow-hidden h-[610px]">
      {/* WhatsApp Header */}
      <div className="bg-[#075E54] text-white px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-emerald-200" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{schoolName}</div>
            <div className="text-[11px] text-emerald-200 flex items-center gap-1 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
              Parent View ({phoneLabel})
            </div>
          </div>
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-wider bg-white/15 px-2 py-0.5 rounded-full flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" /> Auto-Reply
        </span>
      </div>

      {/* Chat Messages Area */}
      <div
        className="flex-1 overflow-y-auto p-3 space-y-2.5"
        style={{
          backgroundImage:
            'radial-gradient(rgba(7,94,84,0.06) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        {messages.length === 0 ? (
          <div className="my-12 mx-auto max-w-[240px] bg-amber-50/95 border border-amber-200/80 rounded-xl p-3 text-center text-xs text-amber-900 shadow-xs">
            Send <strong>"Hi"</strong> or tap a quick button below to test the live Admission Bot & WhatsApp notifications!
          </div>
        ) : (
          messages.map((m) => {
            // In Parent Phone Simulator: inbound = sent BY parent (right side green bubble), outbound = received FROM school (left side white bubble)
            const isParentSent = m.direction === 'inbound';
            return (
              <div key={m.id} className={`flex ${isParentSent ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed shadow-xs ${
                    isParentSent
                      ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-xs'
                      : 'bg-white text-slate-800 rounded-tl-xs border border-slate-200/70'
                  }`}
                >
                  {renderTextWithLinks(m.body, !isParentSent)}
                  {m.media_url && (
                    <a
                      href={m.media_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1"
                    >
                      <Paperclip className="w-3 h-3 shrink-0" /> {m.media_name || 'Open Attachment'}
                    </a>
                  )}
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                    <span>
                      {m.created_at
                        ? new Date(m.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                        : 'Now'}
                    </span>
                    {isParentSent && <CheckCheck className="w-3 h-3 text-sky-500" />}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Reply Chips */}
      <div className="px-2.5 py-1.5 bg-[#F0F2F5] border-t border-slate-200 flex gap-1.5 overflow-x-auto shrink-0">
        {quickReplies.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={sending}
            onClick={() => onSend(q.value)}
            className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50 transition cursor-pointer"
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="p-2 bg-[#F0F2F5] flex items-center gap-2 shrink-0">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder="Type as a parent on WhatsApp..."
          className="wa-phone-input flex-1 bg-white rounded-full px-3.5 py-2 text-xs border border-slate-200 focus:outline-none focus:border-emerald-600"
        />
        <button
          type="submit"
          disabled={sending || !inputValue.trim()}
          className="w-9 h-9 rounded-full bg-[#075E54] text-white flex items-center justify-center hover:bg-[#064e46] disabled:opacity-50 transition cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
