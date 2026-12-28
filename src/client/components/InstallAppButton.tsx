import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { api, ANDROID_APK_WORKFLOW_URL, clearDeferredInstallPrompt, isPwaStandalone, subscribeInstallPrompt } from '../lib/api';
import { BrandLogo } from './BrandLogo';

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
      ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F4EDE0]/15 border border-[#F4EDE0]/35 text-[#FAF5EB] hover:bg-[#F4EDE0]/25 text-xs font-semibold transition cursor-pointer'
      : variant === 'light'
        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9CFBE] bg-[#F4EDE0] hover:bg-[#EAE0CE] text-[#1E2720] text-xs font-semibold cursor-pointer whitespace-nowrap transition'
        : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D9CFBE] bg-[#F4EDE0] hover:bg-[#EAE0CE] text-[#1E2720] text-xs font-semibold cursor-pointer whitespace-nowrap transition';

  const modal = showGuideModal
    ? createPortal(
        <div
          className="fixed inset-0 z-50 bg-[#232B24]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md bg-[#F4EDE0] rounded-2xl border border-[#48554A]/25 shadow-xl p-5 space-y-4 text-left text-[#1E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BrandLogo size="sm" />
                <div>
                  <h3 className="text-sm font-bold text-[#1E2720]">Install EduPulse Mobile App / APK</h3>
                  <p className="text-[11px] text-[#556358]">Use as a full-screen mobile app on Android, iPhone, or Desktop.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 rounded-lg text-[#556358] hover:text-[#72182E] cursor-pointer"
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
                className="w-full py-2.5 px-4 rounded-xl bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                One-Tap Install App Now
              </button>
            )}

            <div className="space-y-2.5 text-xs text-[#2B372D] bg-[#FAF6EC] border border-[#48554A]/20 rounded-xl p-3.5">
              <div className="font-bold text-[#1E2720]">Option 1 — Instant Browser App Install (Zero Download)</div>
              <div>
                <strong>Android (Chrome / Edge):</strong> Tap browser menu <strong>⋮</strong> (top right) → tap{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </div>
              <div className="flex items-start gap-1.5">
                <Share className="w-3.5 h-3.5 text-[#556358] shrink-0 mt-0.5" />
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

            <div className="space-y-2 text-xs bg-[#FAF6EC] border border-[#72182E]/25 rounded-xl p-3.5">
              <div className="font-bold text-[#72182E]">Option 2 — Android Native Installer (.APK)</div>
              <p className="text-[11px] text-[#48554A]">
                Download the latest compiled <code className="bg-[#EAE0CE] px-1 rounded text-[#1E2720]">EduPulse-School-Android-APK</code> artifact from GitHub Actions:
              </p>
              <a
                href={ANDROID_APK_WORKFLOW_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-semibold"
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
        {variant === 'header' && <span className="sm:hidden">Install</span>}
      </button>
      {modal}
    </>
  );
};
