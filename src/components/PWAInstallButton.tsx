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
        className="inline-flex items-center gap-2 rounded-full bg-[#1DB954] px-3.5 py-2 text-xs font-bold text-[#121212] transition hover:bg-[#1ED760] whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-2 rounded-full bg-[#242424] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#303030] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[#1DB954]" />
          <span>Install iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#181818] p-6 text-white">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Pasang AURA SOUND di iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
                  aria-label="Tutup panduan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-neutral-300">
                <li>1. Ketuk tombol Share di bilah bawah Safari.</li>
                <li>2. Gulir ke bawah dan pilih Add to Home Screen.</li>
                <li>3. Ketuk Add untuk memakai AURA SOUND secara offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-full bg-[#1DB954] py-2.5 text-sm font-bold text-[#121212] transition hover:bg-[#1ED760]"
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
      className="inline-flex items-center gap-1.5 rounded-full bg-[#242424] px-3 py-1.5 text-xs font-semibold text-[#1ED760] whitespace-nowrap shrink-0"
    >
      <WifiOff className="h-3.5 w-3.5" />
      <span>Offline</span>
    </div>
  );
};
