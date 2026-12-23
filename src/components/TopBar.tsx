import React, { useState } from 'react';
import { Download, Printer, Smartphone, WifiOff } from 'lucide-react';
import type { AppView } from '../types/puzzle';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onQuickPrint: () => void;
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-[#C3D4BE] bg-[#F9FCF7] px-3.5 py-2 text-xs font-semibold text-[#18291E] hover:bg-[#E5EFE2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        Uygulamayı Kur
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#C3D4BE] bg-[#F9FCF7] px-3.5 py-2 text-xs font-semibold text-[#18291E] hover:bg-[#E5EFE2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5" />
          iOS’a Ekle
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18291E]/45 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#C8D8C2] bg-[#F9FCF7] p-6 shadow-xl">
              <h3 className="text-lg font-semibold text-[#18291E]">
                iPhone / iPad Ana Ekrana Ekle
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#465C4E]">
                1. Safari alt menüsündeki <strong>Paylaş</strong> simgesine dokunun.
                <br />
                2. Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğini seçin.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#4E7B52] py-2.5 text-sm font-medium text-white hover:bg-[#3F6642] transition-colors cursor-pointer"
              >
                Kapat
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
    <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#2E4D33] px-3.5 py-2 text-xs font-medium text-[#F4F9F2] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Çevrimdışı Mod — Kayıtlı bulmacalar yerel hafızadan çalışıyor.</span>
    </div>
  );
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  onQuickPrint,
}) => {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'play', label: 'Uygulama Modu' },
    { id: 'export', label: 'Çıktı' },
    { id: 'archive', label: 'Arşiv' },
  ];

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#CFDDC9] bg-[#F6FAF4]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6 h-16">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('play')}
          className="font-display text-lg font-bold tracking-tight text-[#18291E] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kare Bulmaca
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Ana gezinme"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#18291E] font-semibold'
                    : 'text-[#52695A] hover:text-[#18291E]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#4E7B52]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onQuickPrint}
            className="inline-flex items-center gap-2 rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF / Word Çıktı
          </button>
        </div>
      </div>

      {/* Mobile secondary nav strip */}
      <div className="flex md:hidden items-center justify-around border-t border-[#D6E2D0] px-2 py-1.5 bg-[#E7EFE4]">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#F9FCF7] text-[#18291E] shadow-sm font-semibold'
                  : 'text-[#4B6153]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
