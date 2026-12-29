import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

interface StatusNoticeProps {
  variant?: 'success' | 'error' | 'warning' | 'info';
  children: React.ReactNode;
  className?: string;
}

const STYLES = {
  success: {
    wrap: 'bg-[#FAF6EC] border-[#48554A]/30 border-l-[3px] border-l-[#2E6B47] text-[#1E2720]',
    icon: CheckCircle2,
    iconCls: 'text-[#2E6B47]',
  },
  error: {
    wrap: 'bg-rose-50 border-rose-200 border-l-[3px] border-l-[#72182E] text-rose-900',
    icon: AlertCircle,
    iconCls: 'text-[#72182E]',
  },
  warning: {
    wrap: 'bg-amber-50 border-amber-200 border-l-[3px] border-l-amber-600 text-amber-950',
    icon: AlertTriangle,
    iconCls: 'text-amber-700',
  },
  info: {
    wrap: 'bg-[#FAF6EC] border-[#48554A]/25 border-l-[3px] border-l-[#48554A] text-[#1E2720]',
    icon: Info,
    iconCls: 'text-[#48554A]',
  },
};

export const StatusNotice: React.FC<StatusNoticeProps> = ({
  variant = 'info',
  children,
  className = '',
}) => {
  const cfg = STYLES[variant];
  const Icon = cfg.icon;
  return (
    <div
      className={`ep-keep-status flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-xs ${cfg.wrap} ${className}`}
    >
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.iconCls}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};
