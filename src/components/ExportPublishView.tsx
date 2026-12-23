import React, { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { DailyEdition, OutputPuzzleMode } from '../types/puzzle';
import { exportEditionToPdf } from '../utils/pdfExport';
import { exportEditionToDoc } from '../utils/wordExport';
import { formatTurkishDate } from '../utils/turkish';

interface ExportPublishViewProps {
  edition: DailyEdition;
  onUpdateEdition?: (updated: DailyEdition) => void;
  includeAnswerKeyInPrint: boolean;
  onToggleAnswerKey: (val: boolean) => void;
  outputMode?: OutputPuzzleMode;
  onChangeOutputMode?: (mode: OutputPuzzleMode) => void;
  onTriggerPrint?: () => void;
}

const EXPORT_MODES: Array<{
  id: OutputPuzzleMode;
  title: string;
  description: string;
}> = [
  {
    id: 'all',
    title: '1. + 2. + 3. Bulmaca (Üçü Birlikte)',
    description:
      'Kare bulmaca, gizli cümleli kare ve 12 parçalı mozaik bulmacayı tek dosyada indirir.',
  },
  {
    id: 'kare',
    title: '1. Kare Bulmaca (12×12)',
    description: 'Klasik 12×12 kare bulmaca ızgarası ve soruları.',
  },
  {
    id: 'kelime_avi',
    title: '2. Gizli Cümleli Kare Bulmaca',
    description:
      '12×12 tüm harfli kelime avı karesi, harf sayısına göre kelime listesi ve gizli cümle kutuları.',
  },
  {
    id: 'mozaik',
    title: '3. Mozaik Bulmaca (12 Parça)',
    description: '4 sabit kareli 12×12 birleştirme alanı ve ayrılmış 12 dokuzlu parça.',
  },
];

export const ExportPublishView: React.FC<ExportPublishViewProps> = ({
  edition,
  includeAnswerKeyInPrint,
  onToggleAnswerKey,
  outputMode = 'all',
  onChangeOutputMode,
}) => {
  const [selectedPuzzleIndex, setSelectedPuzzleIndex] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [docNotice, setDocNotice] = useState<string | null>(null);

  const handleDownloadPdf = async (mode: OutputPuzzleMode) => {
    onChangeOutputMode?.(mode);
    setDocNotice(null);
    setBusyKey(`pdf:${mode}`);
    try {
      const filename = await exportEditionToPdf(
        edition,
        includeAnswerKeyInPrint,
        selectedPuzzleIndex,
        mode
      );
      setDocNotice(`"${filename}" PDF dosyası indirildi.`);
    } catch (err) {
      setDocNotice(
        err instanceof Error ? err.message : 'PDF dosyası oluşturulamadı.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadWord = async (mode: OutputPuzzleMode) => {
    onChangeOutputMode?.(mode);
    setDocNotice(null);
    setBusyKey(`doc:${mode}`);
    try {
      const filename = await exportEditionToDoc(
        edition,
        includeAnswerKeyInPrint,
        selectedPuzzleIndex,
        mode
      );
      setDocNotice(`"${filename}" Word (.docx) dosyası indirildi.`);
    } catch (err) {
      setDocNotice(
        err instanceof Error
          ? err.message
          : 'Word (.docx) dosyası oluşturulamadı.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-[920px] px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CFDDC9] pb-4">
        <div>
          <div className="text-xs text-[#546B5B] tabular-nums">
            {formatTurkishDate(edition.date)} · {edition.editionTitle}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18291E] mt-0.5">
            PDF ve Word Çıktıları
          </h1>
          <p className="text-sm text-[#4B6153] mt-1">
            Günlük bulmacalar için PDF ve Word (.docx) indirme bağlantıları.
          </p>
        </div>

        {edition.puzzles.length > 1 && (
          <div className="shrink-0">
            <label className="block text-[11px] font-medium text-[#546B5B] mb-1">
              Bulmaca Seçimi
            </label>
            <select
              value={selectedPuzzleIndex}
              onChange={(e) => setSelectedPuzzleIndex(Number(e.target.value))}
              className="rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#18291E] focus:border-[#4E7B52] focus:outline-none"
            >
              {edition.puzzles.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <section className="rounded-xl border border-[#CFDDC9] bg-[#F9FCF7] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DBE5D6] pb-3.5">
          <h2 className="font-display text-base font-semibold text-[#18291E]">
            PDF ve Word (.docx) İndirme Bağlantıları
          </h2>
          <label className="flex items-center gap-2 text-xs sm:text-sm text-[#2A3F31] cursor-pointer">
            <input
              type="checkbox"
              checked={includeAnswerKeyInPrint}
              onChange={(e) => onToggleAnswerKey(e.target.checked)}
              className="h-4 w-4 rounded border-[#B7CAB0] accent-[#4E7B52]"
            />
            <span>Ayrı sayfalarda Cevap Anahtarı ekle</span>
          </label>
        </div>

        <div className="divide-y divide-[#DCE6D8]">
          {EXPORT_MODES.map((mode) => {
            const isPdfBusy = busyKey === `pdf:${mode.id}`;
            const isDocBusy = busyKey === `doc:${mode.id}`;
            const isSelected = outputMode === mode.id;

            return (
              <div
                key={mode.id}
                className={`py-4 first:pt-2 last:pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isSelected ? 'rounded-lg' : ''
                }`}
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-[#18291E]">
                    {mode.title}
                  </div>
                  <p className="text-xs text-[#546B5B]">{mode.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleDownloadPdf(mode.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isPdfBusy ? 'PDF Hazırlanıyor...' : 'PDF İndir'}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleDownloadWord(mode.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#243E29] px-4 py-2 text-xs font-semibold text-[#F6FAF4] hover:bg-[#1B301F] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {isDocBusy ? 'Word Hazırlanıyor...' : 'Word İndir (.docx)'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {docNotice && (
          <p className="text-xs text-[#1F3A24] bg-[#E8F2E4] border border-[#C3D9BF] rounded-lg px-3 py-2">
            {docNotice}
          </p>
        )}
      </section>
    </div>
  );
};
