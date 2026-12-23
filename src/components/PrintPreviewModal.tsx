import React, { useState } from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import type { DailyEdition, OutputPuzzleMode } from '../types/puzzle';
import {
  extractCellNumbersAndSlots,
  validateGrid12x12,
} from '../utils/crossword12x12';
import { buildSecondPuzzleData } from '../utils/hiddenSentence';
import { BLOCK_SIZE, buildMosaicPuzzleData } from '../utils/mosaicPuzzle';
import { exportEditionToPdf } from '../utils/pdfExport';
import { exportEditionToDoc } from '../utils/wordExport';
import { formatTurkishDate } from '../utils/turkish';

interface PrintPreviewModalProps {
  edition: DailyEdition;
  includeAnswerKey: boolean;
  onToggleAnswerKey: (val: boolean) => void;
  onClose: () => void;
  puzzleIndex?: number;
  outputMode?: OutputPuzzleMode;
  onChangeOutputMode?: (mode: OutputPuzzleMode) => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  edition,
  includeAnswerKey,
  onToggleAnswerKey,
  onClose,
  puzzleIndex = 0,
  outputMode: controlledOutputMode,
  onChangeOutputMode,
}) => {
  const [localOutputMode, setLocalOutputMode] = useState<OutputPuzzleMode>('all');
  const outputMode = controlledOutputMode ?? localOutputMode;
  const setOutputMode = onChangeOutputMode ?? setLocalOutputMode;

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingDoc, setIsExportingDoc] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const puzzle = edition.puzzles[puzzleIndex] || edition.puzzles[0];
  if (!puzzle) return null;

  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  const stats = validateGrid12x12(puzzle.grid);
  const across = puzzle.slots.filter((s) => s.direction === 'across');
  const down = puzzle.slots.filter((s) => s.direction === 'down');

  const showFirst = outputMode === 'all' || outputMode === 'kare';
  const showSecond = outputMode === 'all' || outputMode === 'kelime_avi';
  const showThird = outputMode === 'all' || outputMode === 'mozaik';
  const secondData = showSecond ? buildSecondPuzzleData(puzzle) : null;
  const mosaicData = showThird ? buildMosaicPuzzleData(puzzle) : null;
  const totalSecondWords = secondData
    ? secondData.wordsByLength.reduce((acc, g) => acc + g.words.length, 0)
    : 0;
  const slotNumberByCoord = new Map<string, number>();
  const pieceNumByTarget = new Map<string, number>();
  if (mosaicData) {
    mosaicData.emptySlotCoords.forEach((s) => {
      slotNumberByCoord.set(`${s.br},${s.bc}`, s.slotNumber);
    });
    mosaicData.pieces.forEach((p) => {
      pieceNumByTarget.set(`${p.targetBr},${p.targetBc}`, p.pieceNumber);
    });
  }

  const handleDownloadPdf = async () => {
    setStatusMsg(null);
    setIsExportingPdf(true);
    try {
      const filename = await exportEditionToPdf(
        edition,
        includeAnswerKey,
        puzzleIndex,
        outputMode
      );
      setStatusMsg(`"${filename}" PDF dosyası indirildi.`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : 'PDF dosyası oluşturulamadı.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadWord = async () => {
    setStatusMsg(null);
    setIsExportingDoc(true);
    try {
      const filename = await exportEditionToDoc(
        edition,
        includeAnswerKey,
        puzzleIndex,
        outputMode
      );
      setStatusMsg(`"${filename}" Word (.docx) dosyası indirildi.`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : 'Word (.docx) dosyası oluşturulamadı.'
      );
    } finally {
      setIsExportingDoc(false);
    }
  };

  const handleBrowserPrint = () => {
    setStatusMsg(null);
    let printOpened = false;
    const onBeforePrint = () => {
      printOpened = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      window.print();
    } catch {
      // Blocked by browser/iframe sandbox
    }

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!printOpened) {
        setStatusMsg(
          'Tarayıcı önizleme çerçevesi doğrudan yazdırma penceresini kısıtlıyor olabilir. "Word İndir (.docx)" veya "PDF İndir" butonunu kullanabilirsiniz.'
        );
      }
    }, 350);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18291E]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-[#C8D8C2] bg-[#F9FCF7] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#D2E0CC] px-5 py-4 bg-[#EBF2E8]">
          <div>
            <h2
              id="print-modal-title"
              className="font-display text-lg font-bold text-[#18291E]"
            >
              A4 PDF, Word (.docx) ve Baskı Çıktısı
            </h2>
            <p className="text-xs text-[#546B5B] mt-0.5 tabular-nums">
              {edition.editionTitle} · {formatTurkishDate(edition.date)} · 12×12 Tekli Bulmaca, 2. Gizli Cümle &amp; 3. Mozaik (12 Parça)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg border border-[#C8D8C2] bg-[#FCFDFB] p-1.5 text-[#344A3C] hover:bg-[#E1ECE0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-col gap-3 border-b border-[#D2E0CC] px-5 py-3.5 bg-[#F9FCF7]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: '1. + 2. + 3. Bulmaca' },
                  { id: 'kare', label: '1. Kare Bulmaca' },
                  { id: 'kelime_avi', label: '2. Gizli Cümle' },
                  { id: 'mozaik', label: '3. Mozaik (12 Parça)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOutputMode(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    outputMode === opt.id
                      ? 'bg-[#243E29] text-[#F6FAF4] border-[#243E29]'
                      : 'bg-[#FCFDFB] text-[#2A3F31] border-[#C6D6C1] hover:bg-[#E7EFE4]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#2A3F31] cursor-pointer">
              <input
                type="checkbox"
                checked={includeAnswerKey}
                onChange={(e) => onToggleAnswerKey(e.target.checked)}
                className="h-4 w-4 rounded border-[#B7CAB0] accent-[#4E7B52]"
              />
              <span>Ayrı sayfada Cevap Anahtarı ekle</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3.5 py-2 text-xs font-semibold text-[#24382A] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Yazdır
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf || isExportingDoc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {isExportingPdf ? 'PDF Hazırlanıyor...' : 'PDF İndir'}
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={isExportingPdf || isExportingDoc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#243E29] px-4 py-2 text-xs font-semibold text-[#F6FAF4] hover:bg-[#1B301F] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              {isExportingDoc ? 'Word (.docx) Hazırlanıyor...' : 'Word İndir (.docx)'}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="border-b border-[#C6D9C2] bg-[#E8F2E4] px-5 py-2.5 text-xs text-[#1F3A24]">
            {statusMsg}
          </div>
        )}

        {/* Live Single-Puzzle A4 Sheet Preview */}
        <div className="flex-1 overflow-y-auto bg-[#E2ECE0] p-4 sm:p-6 space-y-5">
          {/* Page 1: Single Puzzle */}
          {showFirst && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    12×12 Tekli Kare Bulmaca
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  <div>{formatTurkishDate(edition.date)}</div>
                  <div>12×12 · {stats.blackCount} boşluk</div>
                </div>
              </div>

              <div className="border border-black p-4 flex flex-col gap-4">
                <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
                  <div className="font-display text-sm font-bold truncate">
                    {puzzle.title}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0">
                    {puzzle.slots.length} sözcük · 12×12 · {stats.blackCount} boşluk
                  </div>
                </div>

                <div className="flex justify-center">
                  <table className="border-collapse border-[1.5px] border-black table-fixed bg-white">
                    <tbody>
                      {puzzle.grid.map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, c) => {
                            const num = cellNumbers[`${r},${c}`];
                            if (cell === null) {
                              return (
                                <td
                                  key={`${r}-${c}`}
                                  className="w-[26px] h-[26px] border border-black bg-black p-0"
                                >
                                  <div className="w-[26px] h-[26px]" />
                                </td>
                              );
                            }
                            return (
                              <td
                                key={`${r}-${c}`}
                                className="w-[26px] h-[26px] border border-black bg-white p-0 align-top"
                              >
                                <div className="relative w-[26px] h-[26px]">
                                  {num && (
                                    <span className="absolute top-[1.5px] left-[2px] text-[7px] font-mono font-semibold leading-none text-black">
                                      {num}
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[10.5px] leading-snug">
                  <div>
                    <div className="font-bold border-b border-black pb-0.5 mb-1.5">
                      Soldan Sağa ({across.length})
                    </div>
                    <ol className="space-y-1">
                      {across.map((s) => (
                        <li key={s.id}>
                          <strong>{s.number}.</strong>{' '}
                          {s.clue || '(Soru hazırlanıyor)'}
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <div className="font-bold border-b border-black pb-0.5 mb-1.5">
                      Yukarıdan Aşağıya ({down.length})
                    </div>
                    <ol className="space-y-1">
                      {down.map((s) => (
                        <li key={s.id}>
                          <strong>{s.number}.</strong>{' '}
                          {s.clue || '(Soru hazırlanıyor)'}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Page 2: Single Answer Key (1st Puzzle) */}
          {showFirst && includeAnswerKey && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    CEVAP ANAHTARI · {formatTurkishDate(edition.date)}
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  12×12 Kare Bulmaca · Çözüm
                </div>
              </div>

              <div className="border border-black p-4 space-y-4">
                <div className="font-display text-sm font-bold border-b border-black pb-1.5">
                  {puzzle.title} — Cevap Anahtarı
                </div>
                <div className="flex justify-center">
                  <table className="border-collapse border-[1.5px] border-black table-fixed bg-white">
                    <tbody>
                      {puzzle.grid.map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, c) => {
                            const num = cellNumbers[`${r},${c}`];
                            if (cell === null) {
                              return (
                                <td
                                  key={`${r}-${c}`}
                                  className="w-[24px] h-[24px] border border-black bg-black p-0"
                                >
                                  <div className="w-[24px] h-[24px]" />
                                </td>
                              );
                            }
                            return (
                              <td
                                key={`${r}-${c}`}
                                className="w-[24px] h-[24px] border border-black bg-white p-0 text-center align-middle"
                              >
                                <div className="relative w-[24px] h-[24px] flex items-center justify-center pt-[3px] font-mono text-[11.5px] font-bold leading-none text-black">
                                  {num && (
                                    <span className="absolute top-[1px] left-[1.5px] text-[5.5px] font-normal leading-none text-slate-400">
                                      {num}
                                    </span>
                                  )}
                                  {cell}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[10px] font-mono leading-relaxed pt-1">
                  <div>
                    <div className="font-bold border-b border-black pb-0.5 mb-1">
                      SOLDAN SAĞA
                    </div>
                    <div>
                      {across.map((s) => `${s.number}.${s.answer}`).join(' · ')}
                    </div>
                  </div>
                  <div>
                    <div className="font-bold border-b border-black pb-0.5 mb-1">
                      YUKARIDAN AŞAĞIYA
                    </div>
                    <div>
                      {down.map((s) => `${s.number}.${s.answer}`).join(' · ')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Page 3: 2nd Puzzle Type (All-Letter Grid + Words Listed by Letter Count) */}
          {showSecond && secondData && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    2. BULMACA · KELİME AVI &amp; GİZLİ CÜMLE
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  <div>{formatTurkishDate(edition.date)}</div>
                  <div>12×12 Tüm Harfler · {totalSecondWords} kelime</div>
                </div>
              </div>

              <div className="border border-black p-4 flex flex-col gap-3.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
                  <div className="font-display text-sm font-bold truncate">
                    {puzzle.title} — Kelime Avı &amp; Gizli Cümle
                  </div>
                  <div className="text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0">
                    {totalSecondWords} kelime · {secondData.gapCount} gizli harf
                  </div>
                </div>

                <p className="text-[10.5px] leading-snug text-neutral-800">
                  Aşağıda harf sayısına göre listelenen kelimeleri 12×12 harf karesinde bulunuz. Arada kalan harfler soldan sağa okunduğunda gizli cümleyi oluşturur.
                </p>

                <div className="flex justify-center">
                  <table className="border-collapse border-[1.5px] border-black table-fixed bg-white">
                    <tbody>
                      {secondData.grid.map((row, r) => (
                        <tr key={r}>
                          {row.map((letter, c) => (
                            <td
                              key={`${r}-${c}`}
                              className="w-[26px] h-[26px] border border-black bg-white p-0 text-center align-middle"
                            >
                              <div className="w-[26px] h-[26px] flex items-center justify-center font-mono text-[12px] font-bold leading-none text-black">
                                {letter}
                              </div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-1.5 text-[10.5px] leading-snug pt-1">
                  <div className="font-bold border-b border-black pb-0.5">
                    BÜTÜN KELİMELER (HARF SAYISINA GÖRE)
                  </div>
                  {secondData.wordsByLength.map((group) => (
                    <div key={group.length}>
                      <strong>
                        {group.length} Harfliler ({group.words.length}):
                      </strong>{' '}
                      {group.words.join(' · ')}
                    </div>
                  ))}
                </div>

                <div className="pt-1.5 space-y-1.5">
                  <div className="text-[10.5px] font-bold">
                    Gizli Cümle ({secondData.gapCount} Harf):
                  </div>
                  <div
                    className="grid gap-[2px] w-full"
                    style={{
                      gridTemplateColumns: `repeat(${
                        secondData.gapCount <= 34
                          ? Math.max(1, secondData.gapCount)
                          : Math.ceil(secondData.gapCount / 2)
                      }, minmax(0, 22px))`,
                    }}
                  >
                    {Array.from({ length: secondData.gapCount }).map((_, idx) => (
                      <div
                        key={`prev-gap-box-${idx}`}
                        className="aspect-square border border-black bg-white"
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Page 4: 2nd Puzzle Answer Key */}
          {showSecond && secondData && includeAnswerKey && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    CEVAP ANAHTARI (2. BULMACA) · {formatTurkishDate(edition.date)}
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  2. Bulmaca · Gizli Cümle Çözümü
                </div>
              </div>

              <div className="border border-black p-4 space-y-3.5">
                <div className="font-display text-sm font-bold border-b border-black pb-1.5">
                  {puzzle.title} — Gizli Cümle ve Harf Sayısına Göre Kelimeler
                </div>

                <p className="text-[10.5px] leading-snug text-neutral-800">
                  Gölgeli kareler cevapların arasındaki boşluklara yerleştirilen anlamlı cümle harflerini gösterir.
                </p>

                <div className="flex justify-center">
                  <table className="border-collapse border-[1.5px] border-black table-fixed bg-white">
                    <tbody>
                      {secondData.grid.map((row, r) => (
                        <tr key={r}>
                          {row.map((letter, c) => {
                            const isGap = secondData.isGapCell[r]?.[c];
                            return (
                              <td
                                key={`${r}-${c}`}
                                className={`w-[24px] h-[24px] border border-black p-0 text-center align-middle ${
                                  isGap ? 'bg-[#DCE8D8]' : 'bg-white'
                                }`}
                              >
                                <div className="w-[24px] h-[24px] flex items-center justify-center font-mono text-[11.5px] font-bold leading-none text-black">
                                  {letter}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border border-black bg-[#EDF3EB] px-3 py-2 text-[11px]">
                  <div className="font-bold text-[10px]">
                    GİZLİ CÜMLE ({secondData.gapCount} HARF):
                  </div>
                  <div className="font-bold text-[12px] mt-0.5">
                    {secondData.sentence || '-'}
                  </div>
                </div>

                <div className="space-y-1.5 text-[10.5px] leading-snug">
                  <div className="font-bold border-b border-black pb-0.5">
                    BÜTÜN KELİMELER (HARF SAYISINA GÖRE)
                  </div>
                  {secondData.wordsByLength.map((group) => (
                    <div key={group.length}>
                      <strong>
                        {group.length} Harfliler ({group.words.length}):
                      </strong>{' '}
                      {group.words.join(' · ')}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Page 5: 3rd Puzzle Type (Mozaik Bulmaca: 12 Separated 3x3 Pieces) */}
          {showThird && mosaicData && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    3. BULMACA · MOZAİK BULMACA
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  <div>{formatTurkishDate(edition.date)}</div>
                  <div>12 Parça × 3×3 Dokuzlu Kare</div>
                </div>
              </div>

              <div className="border border-black p-4 flex flex-col gap-3.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
                  <div className="font-display text-sm font-bold truncate">
                    {puzzle.title} — Mozaik Bulmaca (12 Adet Dokuzlu Kare)
                  </div>
                  <div className="text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0">
                    12 ayrık parça · 4 sabit köşe
                  </div>
                </div>

                <p className="text-[10.5px] leading-snug text-neutral-800">
                  Aşağıda ayrılmış 12 adet dokuzlu (3×3) kareyi, üstteki 12×12 birleştirme karesindeki boş alanlara yerleştirerek bulmacayı tamamlayınız.
                </p>

                <div className="flex justify-center">
                  <div className="grid grid-cols-4 border-[1.5px] border-black bg-white">
                    {mosaicData.blocks.map((rowBlocks, br) =>
                      rowBlocks.map((blk, bc) => {
                        const slotNum = slotNumberByCoord.get(`${br},${bc}`) ?? 0;
                        const blockBorderClass = `${
                          bc < 3 ? 'border-r-[1.5px] border-r-black' : ''
                        } ${br < 3 ? 'border-b-[1.5px] border-b-black' : ''}`;
                        return (
                          <div
                            key={`prev-blk-${br}-${bc}`}
                            className={`relative ${blockBorderClass}`}
                          >
                            {!blk.isAnchor && slotNum > 0 && (
                              <span className="absolute top-[2px] left-[3px] z-10 text-[7px] font-mono font-bold text-slate-500 leading-none">
                                Alan {slotNum}
                              </span>
                            )}
                            <div className="grid grid-cols-3">
                              {Array.from({ length: BLOCK_SIZE }).map((_, lr) =>
                                Array.from({ length: BLOCK_SIZE }).map((__, lc) => {
                                  const val = blk.cells[lr]?.[lc];
                                  const innerBorder = `${
                                    lc < BLOCK_SIZE - 1
                                      ? `border-r ${blk.isAnchor ? 'border-black' : 'border-slate-300'}`
                                      : ''
                                  } ${
                                    lr < BLOCK_SIZE - 1
                                      ? `border-b ${blk.isAnchor ? 'border-black' : 'border-slate-300'}`
                                      : ''
                                  }`;
                                  if (!blk.isAnchor) {
                                    return (
                                      <div
                                        key={`prev-c-${br}-${bc}-${lr}-${lc}`}
                                        className={`w-[22px] h-[22px] bg-white ${innerBorder}`}
                                      />
                                    );
                                  }
                                  if (val === null) {
                                    return (
                                      <div
                                        key={`prev-c-${br}-${bc}-${lr}-${lc}`}
                                        className={`w-[22px] h-[22px] bg-black ${innerBorder}`}
                                      />
                                    );
                                  }
                                  return (
                                    <div
                                      key={`prev-c-${br}-${bc}-${lr}-${lc}`}
                                      className={`w-[22px] h-[22px] bg-[#EDF3EB] flex items-center justify-center font-mono text-[10.5px] font-bold text-black ${innerBorder}`}
                                    >
                                      {val}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="pt-1 space-y-2">
                  <div className="font-bold border-b border-black pb-0.5 text-[10.5px]">
                    AYRILMIŞ 12 ADET DOKUZLU KARE (3×3 PARÇALAR)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {mosaicData.pieces.map((piece) => (
                      <div
                        key={`prev-piece-${piece.pieceNumber}`}
                        className="border border-dashed border-slate-500 p-2 flex flex-col items-center gap-1"
                      >
                        <div className="font-mono text-[9.5px] font-bold">
                          Parça {piece.pieceNumber}
                        </div>
                        <div className="grid grid-cols-3 border border-black">
                          {piece.cells.map((row, lr) =>
                            row.map((val, lc) => {
                              const cellBorder = `${
                                lc < BLOCK_SIZE - 1 ? 'border-r border-black' : ''
                              } ${
                                lr < BLOCK_SIZE - 1 ? 'border-b border-black' : ''
                              }`;
                              if (val === null) {
                                return (
                                  <div
                                    key={`prev-pp-${piece.pieceNumber}-${lr}-${lc}`}
                                    className={`w-[20px] h-[20px] bg-black ${cellBorder}`}
                                  />
                                );
                              }
                              return (
                                <div
                                  key={`prev-pp-${piece.pieceNumber}-${lr}-${lc}`}
                                  className={`w-[20px] h-[20px] bg-white flex items-center justify-center font-mono text-[10px] font-bold text-black ${cellBorder}`}
                                >
                                  {val}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Page 6: 3rd Puzzle Answer Key */}
          {showThird && mosaicData && includeAnswerKey && (
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mx-auto max-w-[820px] rounded-lg border border-[#C6D6C1] bg-white p-5 sm:p-6 shadow-sm space-y-4 text-black"
            >
              <div className="border-b-2 border-black pb-2 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider">
                    CEVAP ANAHTARI (3. BULMACA) · {formatTurkishDate(edition.date)}
                  </div>
                  <div className="font-display text-lg font-bold">
                    {edition.editionTitle}
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums">
                  3. Bulmaca · Mozaik Çözümü
                </div>
              </div>

              <div className="border border-black p-4 space-y-4">
                <div className="font-display text-sm font-bold border-b border-black pb-1.5">
                  {puzzle.title} — Mozaik Bulmaca Çözümü (12 Parça Yerleşimi)
                </div>

                <div className="flex justify-center">
                  <div className="grid grid-cols-4 border-[1.5px] border-black bg-white">
                    {mosaicData.blocks.map((rowBlocks, br) =>
                      rowBlocks.map((blk, bc) => {
                        const blockBorderClass = `${
                          bc < 3 ? 'border-r-[1.5px] border-r-black' : ''
                        } ${br < 3 ? 'border-b-[1.5px] border-b-black' : ''}`;
                        return (
                          <div
                            key={`prev-kblk-${br}-${bc}`}
                            className={blockBorderClass}
                          >
                            <div className="grid grid-cols-3">
                              {blk.cells.map((row, lr) =>
                                row.map((val, lc) => {
                                  const innerBorder = `${
                                    lc < BLOCK_SIZE - 1
                                      ? 'border-r border-black'
                                      : ''
                                  } ${
                                    lr < BLOCK_SIZE - 1
                                      ? 'border-b border-black'
                                      : ''
                                  }`;
                                  if (val === null) {
                                    return (
                                      <div
                                        key={`prev-kc-${br}-${bc}-${lr}-${lc}`}
                                        className={`w-[24px] h-[24px] bg-black ${innerBorder}`}
                                      />
                                    );
                                  }
                                  return (
                                    <div
                                      key={`prev-kc-${br}-${bc}-${lr}-${lc}`}
                                      className={`w-[24px] h-[24px] flex items-center justify-center font-mono text-[11px] font-bold text-black ${innerBorder} ${
                                        blk.isAnchor ? 'bg-[#EDF3EB]' : 'bg-white'
                                      }`}
                                    >
                                      {val}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-[10px]">
                  <div className="font-bold border-b border-black pb-0.5 text-[10.5px]">
                    12 PARÇANIN YERLEŞİM ANAHTARI
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1.5 font-mono">
                    {mosaicData.emptySlotCoords.map((slot) => {
                      const pNum = pieceNumByTarget.get(`${slot.br},${slot.bc}`) ?? 0;
                      return (
                        <div key={`prev-leg-${slot.slotNumber}`}>
                          Alan {String(slot.slotNumber).padStart(2, '0')} ({slot.br + 1}.Sıra,{' '}
                          {slot.bc + 1}.Sütun) → <strong>Parça {pNum}</strong>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
