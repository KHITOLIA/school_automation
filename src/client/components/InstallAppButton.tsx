import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import {
  ANDROID_APK_WORKFLOW_URL,
  clearDeferredInstallPrompt,
  isPwaStandalone,
  subscribeInstallPrompt,
} from '../lib/api';

interface InstallAppButtonProps {
  variant?: 'header' | 'dark' | 'light';
}

export const InstallAppButton: React.FC<InstallAppButtonProps> = ({ variant = 'header' }) => {
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [standalone, setStandalone] = useState(() => isPwaStandalone());
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    const syncStandalone = () => setStandalone(isPwaStandalone());
    syncStandalone();
    const unsub = subscribeInstallPrompt(setInstallPrompt);
    window.addEventListener('appinstalled', syncStandalone);
    return () => {
      unsub();
      window.removeEventListener('appinstalled', syncStandalone);
    };
  }, []);

  if (standalone) return null;

  const handleInstallClick = async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          clearDeferredInstallPrompt();
          return;
        }
      } catch {
        // Fall through to install guide modal
      }
    }
    setShowGuideModal(true);
  };

  const buttonClass =
    variant === 'dark'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold transition cursor-pointer'
      : variant === 'light'
        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer whitespace-nowrap transition'
        : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer whitespace-nowrap transition';

  const modal = showGuideModal
    ? createPortal(
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Install EduPulse Mobile App / APK</h3>
                  <p className="text-[11px] text-slate-500">Use as a full-screen mobile app on Android, iPhone, or Desktop.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {installPrompt && (
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice?.outcome === 'accepted') {
                    clearDeferredInstallPrompt();
                    setShowGuideModal(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                One-Tap Install App Now
              </button>
            )}

            <div className="space-y-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
              <div className="font-bold text-slate-900">Option 1 — Instant Browser App Install (Zero Download)</div>
              <div>
                <strong>Android (Chrome / Edge):</strong> Tap browser menu <strong>⋮</strong> (top right) → tap{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </div>
              <div className="flex items-start gap-1.5">
                <Share className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  <strong>iPhone / iPad (Safari):</strong> Tap <strong>Share</strong> → scroll down &amp; tap{' '}
                  <strong>Add to Home Screen</strong>.
                </span>
              </div>
              <div>
                <strong>Laptop / Desktop (Chrome / Edge):</strong> Click the <strong>Install</strong> icon in the address bar (or{' '}
                <strong>⋮ → Cast, save, and share → Install</strong>).
              </div>
            </div>

            <div className="space-y-2 text-xs bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
              <div className="font-bold text-emerald-950">Option 2 — Android Native Installer (.APK)</div>
              <p className="text-[11px] text-emerald-900">
                Download the latest compiled <code className="bg-emerald-100 px-1 rounded">EduPulse-School-Android-APK</code> artifact from GitHub Actions:
              </p>
              <a
                href={ANDROID_APK_WORKFLOW_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Open Android APK Downloads
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button type="button" onClick={handleInstallClick} className={buttonClass}>
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>Install App / APK</span>
        {variant === 'header' && <span className="sm:hidden">Install App</span>}
      </button>
      {modal}
    </>
  );
};
