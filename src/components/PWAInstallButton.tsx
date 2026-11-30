import React, { useState } from "react";
import { Download, WifiOff, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-95 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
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
          className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#18181C] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#242429] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[#FF6B35]" />
          <span>Install iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-white/[0.08] bg-[#18181C]/95 backdrop-blur-xl p-6 text-[#FAFAFA]">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Pasang Sonus di iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                  aria-label="Tutup panduan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-neutral-300">
                <li>1. Ketuk tombol Share di bilah bawah Safari.</li>
                <li>2. Gulir ke bawah dan pilih Add to Home Screen.</li>
                <li>3. Ketuk Add untuk memakai Sonus secara offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] py-2.5 text-sm font-bold text-white transition hover:opacity-95"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#18181C] px-3 py-1.5 text-xs font-semibold text-[#FF6B35] whitespace-nowrap shrink-0"
    >
      <WifiOff className="h-3.5 w-3.5" />
      <span>Offline</span>
    </div>
  );
};
