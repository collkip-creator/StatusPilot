import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'settings',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return variant === 'settings' ? (
      <div className="text-xs text-emerald-700 font-medium">
        Running as installed standalone app
      </div>
    ) : null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'sidebar'
            ? 'w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap min-h-[38px]'
            : 'px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium flex items-center gap-1.5 min-h-[40px]'
        }
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap min-h-[38px]'
              : 'px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium flex items-center gap-1.5 min-h-[40px]'
          }
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Install on iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Install StatusPilot on iOS
                </h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4">
                <li>Tap the Share button in Safari&apos;s toolbar.</li>
                <li>Scroll down and choose Add to Home Screen.</li>
                <li>Launch StatusPilot directly from your home screen offline or online.</li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-lg bg-[#0B192C] text-white text-xs font-medium"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return variant === 'settings' ? (
    <div className="text-xs text-slate-500">
      Open this app in Android Chrome to install directly to your home screen, or use the GitHub Actions APK build workflow.
    </div>
  ) : null;
};
