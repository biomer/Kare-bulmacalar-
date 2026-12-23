import React from 'react';
import type { DailyEdition, OutputPuzzleMode } from '../types/puzzle';
import {
  extractCellNumbersAndSlots,
  validateGrid12x12,
} from '../utils/crossword12x12';
import { buildSecondPuzzleData } from '../utils/hiddenSentence';
import { BLOCK_SIZE, buildMosaicPuzzleData } from '../utils/mosaicPuzzle';
import { formatTurkishDate } from '../utils/turkish';

interface PrintSheetProps {
  edition: DailyEdition;
  includeAnswerKey: boolean;
  puzzleIndex?: number;
  outputMode?: OutputPuzzleMode;
}

const BlackCellFill: React.FC = () => (
  <svg
    viewBox="0 0 20 20"
    preserveAspectRatio="none"
    aria-hidden="true"
    className="block w-full h-full"
  >
    <rect width="20" height="20" fill="#000000" />
  </svg>
);

export const PrintSheet: React.FC<PrintSheetProps> = ({
  edition,
  includeAnswerKey,
  puzzleIndex = 0,
  outputMode = 'all',
}) => {
  const puzzle = edition.puzzles[puzzleIndex] || edition.puzzles[0];
  if (!puzzle) return null;

  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  const stats = validateGrid12x12(puzzle.grid);
  const acrossSlots = puzzle.slots.filter((s) => s.direction === 'across');
  const downSlots = puzzle.slots.filter((s) => s.direction === 'down');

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

  return (
    <div
      className="print-only bg-white text-black"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      {/* Page 1: Single 12x12 Crossword */}
      {showFirst && (
        <div>
          <header className="border-b-2 border-black pb-2 mb-3.5 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                12×12 Tekli Kare Bulmaca
              </div>
              <h1 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h1>
            </div>
            <div className="text-right text-[11px] font-mono tabular-nums">
              <div>{formatTurkishDate(edition.date)}</div>
              <div>12×12 · {stats.blackCount} boşluk</div>
            </div>
          </header>

          <section className="print-avoid-break border border-black p-4 flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
              <h2 className="font-display text-base font-bold truncate">
                {puzzle.title}
              </h2>
              <span className="text-[10px] font-mono whitespace-nowrap shrink-0 tabular-nums">
                {puzzle.slots.length} sözcük · 12×12 · {stats.blackCount} boşluk
              </span>
            </div>

            <div className="flex justify-center pt-1">
              <table
                className="print-crossword-table border-collapse border-[1.5px] border-black table-fixed bg-white"
                aria-label={`${puzzle.title} 12x12 Bulmaca Izgarası`}
              >
                <tbody>
                  {puzzle.grid.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => {
                        const num = cellNumbers[`${r},${c}`];
                        if (cell === null) {
                          return (
                            <td
                              key={`${r}-${c}`}
                              className="print-crossword-cell print-crossword-black w-[30px] h-[30px] border border-black bg-black p-0"
                            >
                              <div className="w-[30px] h-[30px]">
                                <BlackCellFill />
                              </div>
                            </td>
                          );
                        }
                        return (
                          <td
                            key={`${r}-${c}`}
                            className="print-crossword-cell w-[30px] h-[30px] border border-black bg-white p-0 align-top"
                          >
                            <div className="relative w-[30px] h-[30px]">
                              {num && (
                                <span className="absolute top-[1.5px] left-[2px] text-[8px] font-mono font-semibold leading-none text-black">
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

            <div className="grid grid-cols-2 gap-5 text-[10px] leading-snug pt-1">
              <div>
                <div className="font-bold border-b border-black pb-0.5 mb-1.5 text-[11px]">
                  Soldan Sağa
                </div>
                <ol className="space-y-1">
                  {acrossSlots.map((s) => (
                    <li key={s.id}>
                      <strong>{s.number}.</strong>{' '}
                      {s.clue || '(Soru hazırlanıyor)'}
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                <div className="font-bold border-b border-black pb-0.5 mb-1.5 text-[11px]">
                  Yukarıdan Aşağıya
                </div>
                <ol className="space-y-1">
                  {downSlots.map((s) => (
                    <li key={s.id}>
                      <strong>{s.number}.</strong>{' '}
                      {s.clue || '(Soru hazırlanıyor)'}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Page 2: Single Answer Key (1st Puzzle) */}
      {showFirst && includeAnswerKey && (
        <section className="print-break-before pt-2 space-y-4">
          <div className="border-b-2 border-black pb-2 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                CEVAP ANAHTARI · {formatTurkishDate(edition.date)}
              </div>
              <h2 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h2>
            </div>
            <span className="text-[11px] font-mono">12×12 Kare Bulmaca · Çözüm</span>
          </div>

          <div className="print-avoid-break border border-black p-4 space-y-4">
            <h3 className="font-bold text-base border-b border-black pb-1.5">
              {puzzle.title} — Cevap Anahtarı
            </h3>

            <div className="flex justify-center">
              <table
                className="print-crossword-table border-collapse border-[1.5px] border-black table-fixed bg-white"
                aria-label={`${puzzle.title} Cevap Anahtarı Izgarası`}
              >
                <tbody>
                  {puzzle.grid.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => {
                        const num = cellNumbers[`${r},${c}`];
                        return cell === null ? (
                          <td
                            key={`${r}-${c}`}
                            className="print-crossword-cell print-crossword-black w-[28px] h-[28px] border border-black bg-black p-0"
                          >
                            <div className="w-[28px] h-[28px]">
                              <BlackCellFill />
                            </div>
                          </td>
                        ) : (
                          <td
                            key={`${r}-${c}`}
                            className="print-crossword-cell w-[28px] h-[28px] border border-black bg-white p-0 text-center align-middle"
                          >
                            <div className="relative w-[28px] h-[28px] flex items-center justify-center pt-[4px] font-mono text-[13px] font-bold leading-none text-black">
                              {num && (
                                <span className="absolute top-[1px] left-[2px] text-[6.5px] font-normal leading-none text-slate-400">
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

            <div className="grid grid-cols-2 gap-5 text-[10px] font-mono leading-relaxed pt-1">
              <div>
                <div className="font-bold border-b border-black pb-0.5 mb-1.5">
                  SOLDAN SAĞA
                </div>
                <div>
                  {acrossSlots.map((s) => `${s.number}.${s.answer}`).join(' · ')}
                </div>
              </div>
              <div>
                <div className="font-bold border-b border-black pb-0.5 mb-1.5">
                  YUKARIDAN AŞAĞIYA
                </div>
                <div>
                  {downSlots.map((s) => `${s.number}.${s.answer}`).join(' · ')}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Page 3: 2nd Puzzle Type (12x12 All-Letter Grid with Hidden Sentence + Words by Length) */}
      {showSecond && secondData && (
        <section className={`${showFirst ? 'print-break-before pt-2' : ''} space-y-4`}>
          <header className="border-b-2 border-black pb-2 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                2. BULMACA · KELİME AVI &amp; GİZLİ CÜMLE
              </div>
              <h2 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h2>
            </div>
            <div className="text-right text-[11px] font-mono tabular-nums">
              <div>{formatTurkishDate(edition.date)}</div>
              <div>12×12 Tüm Harfler · {totalSecondWords} kelime</div>
            </div>
          </header>

          <div className="print-avoid-break border border-black p-4 space-y-3.5">
            <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
              <h3 className="font-display text-base font-bold truncate">
                {puzzle.title} — Kelime Avı &amp; Gizli Cümle
              </h3>
              <span className="text-[10px] font-mono whitespace-nowrap shrink-0 tabular-nums">
                {totalSecondWords} kelime · {secondData.gapCount} gizli harf
              </span>
            </div>

            <p className="text-[10px] leading-snug">
              Aşağıda harf sayısına göre listelenen kelimeleri 12×12 harf karesinde bulunuz. Arada kalan harfler soldan sağa okunduğunda gizli cümleyi oluşturur.
            </p>

            <div className="flex justify-center">
              <table
                className="print-crossword-table border-collapse border-[1.5px] border-black table-fixed bg-white"
                aria-label={`${puzzle.title} 2. Bulmaca Tüm Harfler Izgarası`}
              >
                <tbody>
                  {secondData.grid.map((row, r) => (
                    <tr key={r}>
                      {row.map((letter, c) => (
                        <td
                          key={`${r}-${c}`}
                          className="print-crossword-cell w-[28px] h-[28px] border border-black bg-white p-0 text-center align-middle"
                        >
                          <div className="w-[28px] h-[28px] flex items-center justify-center font-mono text-[13px] font-bold leading-none text-black">
                            {letter}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5 text-[10px] leading-snug pt-1">
              <div className="font-bold border-b border-black pb-0.5 text-[10.5px]">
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
                    key={`print-gap-box-${idx}`}
                    className="aspect-square border border-black bg-white"
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Page 4: 2nd Puzzle Answer Key (Shaded Gaps + Revealed Sentence + Words by Length) */}
      {showSecond && secondData && includeAnswerKey && (
        <section className="print-break-before pt-2 space-y-4">
          <div className="border-b-2 border-black pb-2 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                CEVAP ANAHTARI (2. BULMACA) · {formatTurkishDate(edition.date)}
              </div>
              <h2 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h2>
            </div>
            <span className="text-[11px] font-mono">2. Bulmaca · Gizli Cümle Çözümü</span>
          </div>

          <div className="print-avoid-break border border-black p-4 space-y-3.5">
            <h3 className="font-bold text-base border-b border-black pb-1.5">
              {puzzle.title} — Gizli Cümle ve Harf Sayısına Göre Kelimeler
            </h3>

            <p className="text-[10px] leading-snug">
              Gölgeli kareler cevapların arasındaki boşluklara yerleştirilen anlamlı cümle harflerini gösterir.
            </p>

            <div className="flex justify-center">
              <table
                className="print-crossword-table border-collapse border-[1.5px] border-black table-fixed bg-white"
                aria-label={`${puzzle.title} 2. Bulmaca Çözüm Izgarası`}
              >
                <tbody>
                  {secondData.grid.map((row, r) => (
                    <tr key={r}>
                      {row.map((letter, c) => {
                        const isGap = secondData.isGapCell[r]?.[c];
                        return (
                          <td
                            key={`${r}-${c}`}
                            className={`print-crossword-cell w-[26px] h-[26px] border border-black p-0 text-center align-middle ${
                              isGap ? 'bg-[#DCE8D8]' : 'bg-white'
                            }`}
                          >
                            <div className="w-[26px] h-[26px] flex items-center justify-center font-mono text-[12px] font-bold leading-none text-black">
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

            <div className="space-y-1.5 text-[10px] leading-snug">
              <div className="font-bold border-b border-black pb-0.5 text-[10.5px]">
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
        </section>
      )}

      {/* Page 5: 3rd Puzzle Type (Mozaik Bulmaca: 12 Separated 3x3 Pieces) */}
      {showThird && mosaicData && (
        <section
          className={`${showFirst || showSecond ? 'print-break-before pt-2' : ''} space-y-4`}
        >
          <header className="border-b-2 border-black pb-2 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                3. BULMACA · MOZAİK BULMACA
              </div>
              <h2 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h2>
            </div>
            <div className="text-right text-[11px] font-mono tabular-nums">
              <div>{formatTurkishDate(edition.date)}</div>
              <div>12 Parça × 3×3 Dokuzlu Kare</div>
            </div>
          </header>

          <div className="print-avoid-break border border-black p-4 space-y-3.5">
            <div className="flex items-baseline justify-between gap-2 border-b border-black pb-1.5">
              <h3 className="font-display text-base font-bold truncate">
                {puzzle.title} — Mozaik Bulmaca (12 Adet Dokuzlu Kare)
              </h3>
              <span className="text-[10px] font-mono whitespace-nowrap shrink-0 tabular-nums">
                12 ayrık parça · 4 sabit köşe
              </span>
            </div>

            <p className="text-[10px] leading-snug">
              Aşağıda ayrılmış 12 adet dokuzlu (3×3) kareyi, üstteki 12×12 birleştirme karesindeki boş alanlara yerleştirerek bulmacayı tamamlayınız.
            </p>

            {/* 12x12 Assembly Frame */}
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
                        key={`p-blk-${br}-${bc}`}
                        className={`relative ${blockBorderClass}`}
                      >
                        {!blk.isAnchor && slotNum > 0 && (
                          <span className="absolute top-[2px] left-[3px] z-10 text-[7.5px] font-mono font-bold text-slate-500 leading-none">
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
                                    key={`p-c-${br}-${bc}-${lr}-${lc}`}
                                    className={`w-[24px] h-[24px] bg-white ${innerBorder}`}
                                  />
                                );
                              }

                              if (val === null) {
                                return (
                                  <div
                                    key={`p-c-${br}-${bc}-${lr}-${lc}`}
                                    className={`print-crossword-black w-[24px] h-[24px] bg-black ${innerBorder}`}
                                  >
                                    <BlackCellFill />
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={`p-c-${br}-${bc}-${lr}-${lc}`}
                                  className={`w-[24px] h-[24px] bg-[#EDF3EB] flex items-center justify-center font-mono text-[11px] font-bold text-black ${innerBorder}`}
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

            {/* 12 Separated 3x3 Pieces */}
            <div className="pt-1 space-y-2">
              <div className="font-bold border-b border-black pb-0.5 text-[10.5px]">
                AYRILMIŞ 12 ADET DOKUZLU KARE (3×3 PARÇALAR)
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {mosaicData.pieces.map((piece) => (
                  <div
                    key={`p-piece-${piece.pieceNumber}`}
                    className="border border-dashed border-slate-500 p-1.5 flex flex-col items-center gap-1"
                  >
                    <div className="font-mono text-[9px] font-bold">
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
                                key={`pp-${piece.pieceNumber}-${lr}-${lc}`}
                                className={`print-crossword-black w-[21px] h-[21px] bg-black ${cellBorder}`}
                              >
                                <BlackCellFill />
                              </div>
                            );
                          }
                          return (
                            <div
                              key={`pp-${piece.pieceNumber}-${lr}-${lc}`}
                              className={`w-[21px] h-[21px] bg-white flex items-center justify-center font-mono text-[10.5px] font-bold text-black ${cellBorder}`}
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
        </section>
      )}

      {/* Page 6: 3rd Puzzle Answer Key (Solved 12x12 Mosaic + Placement Key) */}
      {showThird && mosaicData && includeAnswerKey && (
        <section className="print-break-before pt-2 space-y-4">
          <div className="border-b-2 border-black pb-2 flex items-end justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider">
                CEVAP ANAHTARI (3. BULMACA) · {formatTurkishDate(edition.date)}
              </div>
              <h2 className="font-display text-xl font-bold">
                {edition.editionTitle}
              </h2>
            </div>
            <span className="text-[11px] font-mono">3. Bulmaca · Mozaik Çözümü</span>
          </div>

          <div className="print-avoid-break border border-black p-4 space-y-4">
            <h3 className="font-bold text-base border-b border-black pb-1.5">
              {puzzle.title} — Mozaik Bulmaca Çözümü (12 Parça Yerleşimi)
            </h3>

            <div className="flex justify-center">
              <div className="grid grid-cols-4 border-[1.5px] border-black bg-white">
                {mosaicData.blocks.map((rowBlocks, br) =>
                  rowBlocks.map((blk, bc) => {
                    const blockBorderClass = `${
                      bc < 3 ? 'border-r-[1.5px] border-r-black' : ''
                    } ${br < 3 ? 'border-b-[1.5px] border-b-black' : ''}`;
                    return (
                      <div
                        key={`pk-blk-${br}-${bc}`}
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
                                    key={`pk-c-${br}-${bc}-${lr}-${lc}`}
                                    className={`print-crossword-black w-[26px] h-[26px] bg-black ${innerBorder}`}
                                  >
                                    <BlackCellFill />
                                  </div>
                                );
                              }
                              return (
                                <div
                                  key={`pk-c-${br}-${bc}-${lr}-${lc}`}
                                  className={`w-[26px] h-[26px] flex items-center justify-center font-mono text-[12px] font-bold text-black ${innerBorder} ${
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
              <div className="grid grid-cols-3 gap-x-4 gap-y-1.5 font-mono">
                {mosaicData.emptySlotCoords.map((slot) => {
                  const pNum = pieceNumByTarget.get(`${slot.br},${slot.bc}`) ?? 0;
                  return (
                    <div key={`pk-leg-${slot.slotNumber}`}>
                      Alan {String(slot.slotNumber).padStart(2, '0')} ({slot.br + 1}.Sıra,{' '}
                      {slot.bc + 1}.Sütun) → <strong>Parça {pNum}</strong>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
