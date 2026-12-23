import React, { useRef } from 'react';
import {
  CalendarCheck,
  CopyPlus,
  Play,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DailyEdition } from '../types/puzzle';
import { GRID_SIZE } from '../utils/crossword12x12';
import { formatTurkishDate, getTodayIsoDate } from '../utils/turkish';

interface ArchiveViewProps {
  editions: DailyEdition[];
  activeEditionId: string;
  onSelectEdition: (id: string) => void;
  onOpenExport: (id: string) => void;
  onCreateNewEdition: (date: string) => void;
  onDuplicateEdition: (id: string) => void;
  onDeleteEdition: (id: string) => void;
  onImportEdition: (edition: DailyEdition) => void;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  editions,
  activeEditionId,
  onSelectEdition,
  onOpenExport,
  onCreateNewEdition,
  onDuplicateEdition,
  onDeleteEdition,
  onImportEdition,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const today = getTodayIsoDate();

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DailyEdition;
      const validStructure =
        parsed &&
        Array.isArray(parsed.puzzles) &&
        parsed.puzzles.length >= 1 &&
        parsed.puzzles.every(
          (p) =>
            Array.isArray(p.grid) &&
            p.grid.length === GRID_SIZE &&
            Array.isArray(p.slots)
        );
      if (validStructure) {
        onImportEdition(parsed);
      }
    } catch {
      // Invalid file ignored
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#CFDDC9] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#18291E]">
            Kare Bulmaca Arşivi
          </h1>
          <p className="text-xs text-[#546B5B] mt-1">
            Her gün otomatik olarak yeni bir 12×12 kare bulmaca üretilir ve arşivde çevrimdışı oynanabilecek şekilde saklanır.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#F9FCF7] px-3.5 py-2 text-xs font-semibold text-[#24382A] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            JSON Yükle
          </button>
          <button
            type="button"
            onClick={() => onCreateNewEdition(today)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Yeni Bulmaca Üret
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#C3D8BD] bg-[#E8F2E4] px-4 py-3 flex items-center gap-3 text-xs text-[#1F3A24]">
        <CalendarCheck className="w-4 h-4 text-[#3F6642] shrink-0" />
        <span>
          <strong>Günlük Otomatik Üretim Aktif:</strong> Uygulama her yeni günde ({formatTurkishDate(today)}) günün 12×12 kare bulmacasını, gizli cümle bulmacasını ve mozaik parçalarını otomatik olarak oluşturur.
        </span>
      </div>

      <div className="rounded-xl border border-[#CFDDC9] bg-[#F9FCF7] divide-y divide-[#D7E3D2]">
        {editions.map((ed) => {
          const isActive = ed.id === activeEditionId;
          const isToday = ed.date === today;
          const primaryPuzzle = ed.puzzles[0];
          const totalItems = primaryPuzzle?.slots?.length || 0;
          const readyItems = (primaryPuzzle?.slots || []).filter((slot) =>
            Boolean(slot.clue?.trim())
          ).length;

          return (
            <div
              key={ed.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#546B5B] tabular-nums">
                  <span className="font-mono font-semibold text-[#2B4232]">
                    {ed.date}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTurkishDate(ed.date)}</span>
                  <span aria-hidden="true">·</span>
                  <span>12×12</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {readyItems}/{totalItems} soru hazır
                  </span>
                  {isToday && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#3C6640]">
                        Bugünün Bulmacası
                      </span>
                    </>
                  )}
                  {isActive && !isToday && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#3C6640]">
                        Seçili Bulmaca
                      </span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-lg font-semibold text-[#18291E]">
                  {ed.editionTitle}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectEdition(ed.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#243E29] px-3.5 py-2 text-xs font-semibold text-[#F6FAF4] hover:bg-[#1B301F] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Uygulamada Aç
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExport(ed.id)}
                  title="PDF, Word ve yazdırma çıktısı al"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Çıktı Al
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateEdition(ed.id)}
                  title="Kopyasını oluştur"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  Çoğalt
                </button>
                {editions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteEdition(ed.id)}
                    title="Bulmacayı sil"
                    className="p-2 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] text-[#566E5E] hover:bg-[#FCECEC] hover:text-[#9E3434] hover:border-[#E5BEBE] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
