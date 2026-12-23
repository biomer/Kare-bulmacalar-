import { jsPDF } from 'jspdf';
import type {
  CrosswordSlot,
  DailyEdition,
  DailyPuzzle,
  OutputPuzzleMode,
} from '../types/puzzle';
import {
  extractCellNumbersAndSlots,
  GRID_SIZE,
  validateGrid12x12,
} from './crossword12x12';
import { buildSecondPuzzleData, type SecondPuzzleData } from './hiddenSentence';
import {
  BLOCK_GRID_DIM,
  BLOCK_SIZE,
  buildMosaicPuzzleData,
  type MosaicPuzzleData,
} from './mosaicPuzzle';
import { formatTurkishDate } from './turkish';

const A4_W = 210; // mm
const A4_H = 297; // mm
const MARGIN = 10; // mm
const CONTENT_W = A4_W - MARGIN * 2; // 190 mm
const PAGE_BOTTOM = A4_H - MARGIN; // 287 mm
const PX_PER_MM = 8; // ~203 DPI
const PT_TO_MM = 0.352778;

const SANS_FONT = 'Arial, Helvetica, "Plus Jakarta Sans", sans-serif';
const DISPLAY_FONT = 'Arial, Helvetica, "Plus Jakarta Sans", sans-serif';
const MONO_FONT = 'Arial, Helvetica, sans-serif';

interface SinglePreset {
  cellMm: number;
  cluePt: number;
  linePt: number;
  itemGapPt: number;
  headPt: number;
}

const SINGLE_PRESETS: SinglePreset[] = [
  { cellMm: 9.0, cluePt: 9.0, linePt: 11.4, itemGapPt: 2.0, headPt: 10.0 },
  { cellMm: 8.5, cluePt: 8.5, linePt: 10.7, itemGapPt: 1.7, headPt: 9.5 },
  { cellMm: 8.0, cluePt: 8.0, linePt: 10.0, itemGapPt: 1.4, headPt: 9.0 },
  { cellMm: 7.4, cluePt: 7.4, linePt: 9.2, itemGapPt: 1.1, headPt: 8.4 },
  { cellMm: 6.8, cluePt: 6.8, linePt: 8.4, itemGapPt: 0.8, headPt: 7.8 },
  { cellMm: 6.2, cluePt: 6.2, linePt: 7.6, itemGapPt: 0.6, headPt: 7.2 },
];

function createPageCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_W * PX_PER_MM);
  canvas.height = Math.round(A4_H * PX_PER_MM);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('PDF oluşturmak için tuval bağlamı başlatılamadı.');
  }
  ctx.setTransform(PX_PER_MM, 0, 0, PX_PER_MM, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_W, A4_H);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.textBaseline = 'alphabetic';
  return { canvas, ctx };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  const pushToken = (token: string) => {
    if (!current) {
      if (ctx.measureText(token).width <= maxWidth) {
        current = token;
        return;
      }
    } else {
      const candidate = `${current} ${token}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        return;
      }
      lines.push(current);
      current = '';
      if (ctx.measureText(token).width <= maxWidth) {
        current = token;
        return;
      }
    }

    let chunk = '';
    for (const ch of token) {
      const nextChunk = chunk + ch;
      if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = nextChunk;
      }
    }
    current = chunk;
  };

  for (const w of words) {
    pushToken(w);
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function measureClueColumnHeight(
  ctx: CanvasRenderingContext2D,
  slots: CrosswordSlot[],
  colWidth: number,
  preset: SinglePreset
): number {
  const clueMm = preset.cluePt * PT_TO_MM;
  const lineMm = preset.linePt * PT_TO_MM;
  const gapMm = preset.itemGapPt * PT_TO_MM;
  ctx.font = `400 ${clueMm}px ${SANS_FONT}`;
  let total = 6.2; // Header + rule + first baseline gap
  for (const s of slots) {
    const lineText = `${s.number}. ${s.clue || '(Soru hazırlanıyor)'}`;
    const wrapped = wrapTextLines(ctx, lineText, colWidth);
    total += wrapped.length * lineMm + gapMm;
  }
  return total;
}

function drawClueColumn(
  ctx: CanvasRenderingContext2D,
  title: string,
  slots: CrosswordSlot[],
  x: number,
  y: number,
  colWidth: number,
  preset: SinglePreset
) {
  const headMm = preset.headPt * PT_TO_MM;
  const clueMm = preset.cluePt * PT_TO_MM;
  const lineMm = preset.linePt * PT_TO_MM;
  const gapMm = preset.itemGapPt * PT_TO_MM;

  ctx.fillStyle = '#000000';
  ctx.font = `700 ${headMm}px ${SANS_FONT}`;
  ctx.fillText(title, x, y + 3.0);

  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(x, y + 4.1);
  ctx.lineTo(x + colWidth, y + 4.1);
  ctx.stroke();

  let cursorY = y + 6.9;
  for (const s of slots) {
    const prefix = `${s.number}. `;
    const fullText = `${prefix}${s.clue || '(Soru hazırlanıyor)'}`;
    ctx.font = `400 ${clueMm}px ${SANS_FONT}`;
    const wrapped = wrapTextLines(ctx, fullText, colWidth);
    wrapped.forEach((line, idx) => {
      if (idx === 0 && line.startsWith(prefix)) {
        ctx.font = `700 ${clueMm}px ${SANS_FONT}`;
        const prefixW = ctx.measureText(prefix).width;
        ctx.fillText(prefix, x, cursorY);
        ctx.font = `400 ${clueMm}px ${SANS_FONT}`;
        ctx.fillText(line.slice(prefix.length), x + prefixW, cursorY);
      } else {
        ctx.font = `400 ${clueMm}px ${SANS_FONT}`;
        ctx.fillText(line, x, cursorY);
      }
      cursorY += lineMm;
    });
    cursorY += gapMm;
  }
}

function drawCrosswordGrid(
  ctx: CanvasRenderingContext2D,
  grid: (string | null)[][],
  x: number,
  y: number,
  cellMm: number,
  options: {
    cellNumbers?: Record<string, number>;
    showLetters?: boolean;
  }
) {
  const totalSize = GRID_SIZE * cellMm;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, totalSize, totalSize);

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cellX = x + c * cellMm;
      const cellY = y + r * cellMm;
      const val = grid[r]?.[c];

      if (val === null) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(cellX, cellY, cellMm, cellMm);
      } else {
        const num = options.cellNumbers?.[`${r},${c}`];
        if (num) {
          if (options.showLetters) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `400 ${Math.max(1.25, cellMm * 0.22)}px ${MONO_FONT}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(String(num), cellX + 0.32, cellY + 0.26);
          } else {
            ctx.fillStyle = '#000000';
            ctx.font = `700 ${Math.max(1.6, cellMm * 0.27)}px ${MONO_FONT}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(String(num), cellX + 0.5, cellY + 0.4);
          }
        }
        if (options.showLetters && val) {
          ctx.fillStyle = '#000000';
          ctx.font = `700 ${cellMm * 0.5}px ${MONO_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(val, cellX + cellMm * 0.52, cellY + cellMm * 0.6);
        }
      }
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  for (let i = 1; i < GRID_SIZE; i++) {
    const offset = i * cellMm;
    ctx.moveTo(x + offset, y);
    ctx.lineTo(x + offset, y + totalSize);
    ctx.moveTo(x, y + offset);
    ctx.lineTo(x + totalSize, y + offset);
  }
  ctx.stroke();

  ctx.lineWidth = 0.6;
  ctx.strokeRect(x, y, totalSize, totalSize);
}

function drawEditionHeader(
  ctx: CanvasRenderingContext2D,
  edition: DailyEdition,
  rightSubtext: string,
  subtitleOverride?: string
): number {
  const y = MARGIN;
  ctx.fillStyle = '#000000';
  ctx.font = `700 2.3px ${MONO_FONT}`;
  ctx.fillText(
    subtitleOverride || '12×12 KARE BULMACA',
    MARGIN,
    y + 2.3
  );

  ctx.font = `700 5.1px ${DISPLAY_FONT}`;
  ctx.fillText(edition.editionTitle, MARGIN, y + 8.1, CONTENT_W - 64);

  ctx.textAlign = 'right';
  ctx.font = `400 2.5px ${MONO_FONT}`;
  ctx.fillText(formatTurkishDate(edition.date), A4_W - MARGIN, y + 4.3);
  ctx.fillText(rightSubtext, A4_W - MARGIN, y + 8.1);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y + 10.4);
  ctx.lineTo(A4_W - MARGIN, y + 10.4);
  ctx.stroke();

  return y + 13.4;
}

function pickSinglePreset(
  ctx: CanvasRenderingContext2D,
  puzzle: DailyPuzzle,
  subColW: number,
  availCardH: number
): SinglePreset {
  const fixedChrome = 4 + 7.2 + 4.8 + 4; // topPad + cardHeader + gridToCluesGap + bottomPad
  const across = puzzle.slots.filter((s) => s.direction === 'across');
  const down = puzzle.slots.filter((s) => s.direction === 'down');

  for (const preset of SINGLE_PRESETS) {
    const gridMm = GRID_SIZE * preset.cellMm;
    const maxClueH = Math.max(
      measureClueColumnHeight(ctx, across, subColW, preset),
      measureClueColumnHeight(ctx, down, subColW, preset)
    );
    if (fixedChrome + gridMm + maxClueH <= availCardH) {
      return preset;
    }
  }
  return SINGLE_PRESETS[SINGLE_PRESETS.length - 1];
}

function drawSinglePuzzlePage(
  edition: DailyEdition,
  puzzle: DailyPuzzle
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const stats = validateGrid12x12(puzzle.grid);
  const startY = drawEditionHeader(
    ctx,
    edition,
    `12×12 · ${stats.blackCount} boşluk`,
    '12×12 TEKLİ KARE BULMACA'
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W;
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2; // 182 mm
  const innerX = cardX + pad;
  const subGap = 6;
  const subColW = (innerW - subGap) / 2; // 88 mm

  const preset = pickSinglePreset(ctx, puzzle, subColW, cardH);

  // Outer card frame
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  // Card header
  const titleY = cardY + pad + 3.2;
  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(puzzle.title, innerX, titleY, innerW - 46);

  ctx.textAlign = 'right';
  ctx.font = `400 2.3px ${MONO_FONT}`;
  ctx.fillText(
    `${puzzle.slots.length} sözcük · 12×12`,
    cardX + cardW - pad,
    titleY,
    44
  );
  ctx.textAlign = 'left';

  const ruleY = cardY + pad + 5.0;
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, ruleY);
  ctx.lineTo(cardX + cardW - pad, ruleY);
  ctx.stroke();

  // Centered 12x12 grid
  const gridSizeMm = GRID_SIZE * preset.cellMm;
  const gridX = cardX + (cardW - gridSizeMm) / 2;
  const gridY = cardY + pad + 7.2;
  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  drawCrosswordGrid(ctx, puzzle.grid, gridX, gridY, preset.cellMm, {
    cellNumbers,
    showLetters: false,
  });

  // Two wide clue columns below
  const cluesY = gridY + gridSizeMm + 4.8;
  const acrossSlots = puzzle.slots.filter((s) => s.direction === 'across');
  const downSlots = puzzle.slots.filter((s) => s.direction === 'down');

  drawClueColumn(
    ctx,
    'Soldan Sağa',
    acrossSlots,
    innerX,
    cluesY,
    subColW,
    preset
  );
  drawClueColumn(
    ctx,
    'Yukarıdan Aşağıya',
    downSlots,
    innerX + subColW + subGap,
    cluesY,
    subColW,
    preset
  );

  return canvas;
}

function drawSingleAnswerKeyPage(
  edition: DailyEdition,
  puzzle: DailyPuzzle
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const startY = drawEditionHeader(
    ctx,
    edition,
    '12×12 Kare Bulmaca · Çözüm',
    `CEVAP ANAHTARI · ${formatTurkishDate(edition.date)}`
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W; // 190 mm
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2; // 182 mm
  const innerX = cardX + pad;
  const subGap = 6;
  const subColW = (innerW - subGap) / 2; // 88 mm

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(
    `${puzzle.title} — Cevap Anahtarı`,
    innerX,
    cardY + pad + 3.2,
    innerW
  );

  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, cardY + pad + 5.0);
  ctx.lineTo(cardX + cardW - pad, cardY + pad + 5.0);
  ctx.stroke();

  const cellMm = 8.4; // 100.8 mm × 100.8 mm
  const gridMm = GRID_SIZE * cellMm;
  const gridX = cardX + (cardW - gridMm) / 2;
  const gridY = cardY + pad + 7.5;
  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  drawCrosswordGrid(ctx, puzzle.grid, gridX, gridY, cellMm, {
    cellNumbers,
    showLetters: true,
  });

  const listY = gridY + gridMm + 6.0;
  const acrossText = puzzle.slots
    .filter((s) => s.direction === 'across')
    .map((s) => `${s.number}.${s.answer}`)
    .join(' · ');
  const downText = puzzle.slots
    .filter((s) => s.direction === 'down')
    .map((s) => `${s.number}.${s.answer}`)
    .join(' · ');

  const headMm = 9.2 * PT_TO_MM;
  const ansMm = 8.5 * PT_TO_MM;
  const ansLineMm = 11.4 * PT_TO_MM;

  ctx.fillStyle = '#000000';
  ctx.font = `700 ${headMm}px ${SANS_FONT}`;
  ctx.fillText('SOLDAN SAĞA', innerX, listY);
  ctx.fillText('YUKARIDAN AŞAĞIYA', innerX + subColW + subGap, listY);

  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, listY + 1.2);
  ctx.lineTo(innerX + subColW, listY + 1.2);
  ctx.moveTo(innerX + subColW + subGap, listY + 1.2);
  ctx.lineTo(innerX + subColW * 2 + subGap, listY + 1.2);
  ctx.stroke();

  ctx.font = `400 ${ansMm}px ${SANS_FONT}`;
  let ay = listY + 4.4;
  for (const line of wrapTextLines(ctx, acrossText || '-', subColW)) {
    ctx.fillText(line, innerX, ay);
    ay += ansLineMm;
  }

  let dy = listY + 4.4;
  for (const line of wrapTextLines(ctx, downText || '-', subColW)) {
    ctx.fillText(line, innerX + subColW + subGap, dy);
    dy += ansLineMm;
  }

  return canvas;
}

interface SecondPreset {
  cellMm: number;
  fontPt: number;
  linePt: number;
  gapPt: number;
}

const SECOND_PRESETS: SecondPreset[] = [
  { cellMm: 9.2, fontPt: 9.0, linePt: 12.2, gapPt: 2.2 },
  { cellMm: 8.6, fontPt: 8.4, linePt: 11.2, gapPt: 1.8 },
  { cellMm: 8.0, fontPt: 7.8, linePt: 10.4, gapPt: 1.5 },
  { cellMm: 7.4, fontPt: 7.2, linePt: 9.6, gapPt: 1.2 },
  { cellMm: 6.8, fontPt: 6.8, linePt: 8.8, gapPt: 1.0 },
];

function drawAllLetterGrid(
  ctx: CanvasRenderingContext2D,
  secondData: SecondPuzzleData,
  x: number,
  y: number,
  cellMm: number,
  highlightGaps: boolean
) {
  const totalSize = GRID_SIZE * cellMm;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cellX = x + c * cellMm;
      const cellY = y + r * cellMm;
      const isGap = secondData.isGapCell[r]?.[c];
      const letter = secondData.grid[r]?.[c] || '';

      ctx.fillStyle = highlightGaps && isGap ? '#DCE8D8' : '#ffffff';
      ctx.fillRect(cellX, cellY, cellMm, cellMm);

      if (letter) {
        ctx.fillStyle = '#000000';
        ctx.font = `700 ${cellMm * 0.54}px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, cellX + cellMm * 0.5, cellY + cellMm * 0.54);
      }
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  for (let i = 1; i < GRID_SIZE; i++) {
    const offset = i * cellMm;
    ctx.moveTo(x + offset, y);
    ctx.lineTo(x + offset, y + totalSize);
    ctx.moveTo(x, y + offset);
    ctx.lineTo(x + totalSize, y + offset);
  }
  ctx.stroke();

  ctx.lineWidth = 0.6;
  ctx.strokeRect(x, y, totalSize, totalSize);
}

function measureWordsByLengthHeight(
  ctx: CanvasRenderingContext2D,
  groups: Array<{ length: number; words: string[] }>,
  width: number,
  preset: SecondPreset
): number {
  const fontMm = preset.fontPt * PT_TO_MM;
  const lineMm = preset.linePt * PT_TO_MM;
  const gapMm = preset.gapPt * PT_TO_MM;
  let total = 7.0; // section header + line

  ctx.font = `400 ${fontMm}px ${SANS_FONT}`;
  for (const g of groups) {
    const lineText = `${g.length} Harfliler (${g.words.length}): ${g.words.join(' · ')}`;
    const wrapped = wrapTextLines(ctx, lineText, width);
    total += wrapped.length * lineMm + gapMm;
  }
  return total;
}

function pickSecondPreset(
  ctx: CanvasRenderingContext2D,
  groups: Array<{ length: number; words: string[] }>,
  innerW: number,
  availCardH: number,
  extraBottomMm: number
): SecondPreset {
  const fixedChrome = 4 + 13.5 + 5.0 + extraBottomMm + 4;
  for (const preset of SECOND_PRESETS) {
    const gridMm = GRID_SIZE * preset.cellMm;
    const listH = measureWordsByLengthHeight(ctx, groups, innerW, preset);
    if (fixedChrome + gridMm + listH <= availCardH) {
      return preset;
    }
  }
  return SECOND_PRESETS[SECOND_PRESETS.length - 1];
}

function drawWordsByLengthSection(
  ctx: CanvasRenderingContext2D,
  groups: Array<{ length: number; words: string[] }>,
  x: number,
  y: number,
  width: number,
  preset: SecondPreset
): number {
  const headMm = (preset.fontPt + 0.8) * PT_TO_MM;
  const fontMm = preset.fontPt * PT_TO_MM;
  const lineMm = preset.linePt * PT_TO_MM;
  const gapMm = preset.gapPt * PT_TO_MM;

  ctx.fillStyle = '#000000';
  ctx.font = `700 ${headMm}px ${SANS_FONT}`;
  ctx.fillText('BÜTÜN KELİMELER (HARF SAYISINA GÖRE)', x, y + 3.0);

  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(x, y + 4.2);
  ctx.lineTo(x + width, y + 4.2);
  ctx.stroke();

  let cursorY = y + 7.4;
  if (groups.length === 0) {
    ctx.font = `400 ${fontMm}px ${SANS_FONT}`;
    ctx.fillText('Henüz yerleştirilmiş kelime bulunmuyor.', x, cursorY);
    return cursorY + lineMm;
  }

  for (const g of groups) {
    const prefix = `${g.length} Harfliler (${g.words.length}): `;
    const fullText = `${prefix}${g.words.join(' · ')}`;
    ctx.font = `400 ${fontMm}px ${SANS_FONT}`;
    const wrapped = wrapTextLines(ctx, fullText, width);

    wrapped.forEach((line, idx) => {
      if (idx === 0 && line.startsWith(prefix)) {
        ctx.font = `700 ${fontMm}px ${SANS_FONT}`;
        const pw = ctx.measureText(prefix).width;
        ctx.fillText(prefix, x, cursorY);
        ctx.font = `400 ${fontMm}px ${SANS_FONT}`;
        ctx.fillText(line.slice(prefix.length), x + pw, cursorY);
      } else {
        ctx.font = `400 ${fontMm}px ${SANS_FONT}`;
        ctx.fillText(line, x, cursorY);
      }
      cursorY += lineMm;
    });
    cursorY += gapMm;
  }

  return cursorY;
}

function drawSecondPuzzlePage(
  edition: DailyEdition,
  puzzle: DailyPuzzle,
  secondData: SecondPuzzleData
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const totalWords = secondData.wordsByLength.reduce(
    (acc, g) => acc + g.words.length,
    0
  );
  const startY = drawEditionHeader(
    ctx,
    edition,
    `12×12 Tüm Harfler · ${totalWords} kelime`,
    '2. BULMACA · KELİME AVI & GİZLİ CÜMLE'
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W;
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2;
  const innerX = cardX + pad;

  const gapCount = Math.max(0, secondData.gapCount);
  const singleRowLimit = 34;
  const boxGapMm = gapCount > 27 ? 0.65 : 0.8;
  const maxBoxesPerRow = gapCount <= singleRowLimit ? Math.max(1, gapCount) : 28;
  const boxMm =
    gapCount <= 27
      ? 5.7
      : Math.max(
          4.4,
          Math.min(
            5.7,
            Number(
              ((innerW - (maxBoxesPerRow - 1) * boxGapMm) / maxBoxesPerRow).toFixed(2)
            )
          )
        );
  const boxesPerRow = maxBoxesPerRow;
  const boxRows = Math.max(1, Math.ceil(Math.max(1, gapCount) / boxesPerRow));
  const boxesBlockH = 4.2 + boxRows * (boxMm + 1.4);

  const preset = pickSecondPreset(
    ctx,
    secondData.wordsByLength,
    innerW,
    cardH,
    boxesBlockH + 2.5
  );

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  const titleY = cardY + pad + 3.2;
  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(
    `${puzzle.title} — Kelime Avı & Gizli Cümle`,
    innerX,
    titleY,
    innerW - 48
  );

  ctx.textAlign = 'right';
  ctx.font = `400 2.3px ${MONO_FONT}`;
  ctx.fillText(
    `${totalWords} kelime · ${secondData.gapCount} gizli harf`,
    cardX + cardW - pad,
    titleY,
    46
  );
  ctx.textAlign = 'left';

  const ruleY = cardY + pad + 5.0;
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, ruleY);
  ctx.lineTo(cardX + cardW - pad, ruleY);
  ctx.stroke();

  ctx.font = `400 2.6px ${SANS_FONT}`;
  ctx.fillText(
    'Aşağıda harf sayısına göre listelenen kelimeleri 12×12 harf karesinde bulunuz. Arada kalan harfler soldan sağa okunduğunda gizli cümleyi verir.',
    innerX,
    ruleY + 3.6,
    innerW
  );

  const gridSizeMm = GRID_SIZE * preset.cellMm;
  const gridX = cardX + (cardW - gridSizeMm) / 2;
  const gridY = cardY + pad + 12.2;
  drawAllLetterGrid(ctx, secondData, gridX, gridY, preset.cellMm, false);

  const listY = gridY + gridSizeMm + 5.2;
  const afterListY = drawWordsByLengthSection(
    ctx,
    secondData.wordsByLength,
    innerX,
    listY,
    innerW,
    preset
  );

  const maxStartY = cardY + cardH - pad - boxesBlockH;
  const labelY = Math.min(maxStartY + 2.4, afterListY + 3.8);
  ctx.fillStyle = '#000000';
  ctx.font = `700 2.8px ${SANS_FONT}`;
  ctx.fillText(`Gizli Cümle (${secondData.gapCount} Harf):`, innerX, labelY, innerW);

  const boxesStartY = labelY + 2.2;
  for (let i = 0; i < secondData.gapCount; i++) {
    const r = Math.floor(i / boxesPerRow);
    const c = i % boxesPerRow;
    const bx = innerX + c * (boxMm + boxGapMm);
    const by = boxesStartY + r * (boxMm + 1.4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx, by, boxMm, boxMm);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.32;
    ctx.strokeRect(bx, by, boxMm, boxMm);
  }

  return canvas;
}

function drawSecondAnswerKeyPage(
  edition: DailyEdition,
  puzzle: DailyPuzzle,
  secondData: SecondPuzzleData
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const startY = drawEditionHeader(
    ctx,
    edition,
    '2. Bulmaca · Gizli Cümle Çözümü',
    `CEVAP ANAHTARI (2. BULMACA) · ${formatTurkishDate(edition.date)}`
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W;
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2;
  const innerX = cardX + pad;

  const preset = pickSecondPreset(ctx, secondData.wordsByLength, innerW, cardH, 16);

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(
    `${puzzle.title} — Gizli Cümle ve Harf Sayısına Göre Kelimeler`,
    innerX,
    cardY + pad + 3.2,
    innerW
  );

  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, cardY + pad + 5.0);
  ctx.lineTo(cardX + cardW - pad, cardY + pad + 5.0);
  ctx.stroke();

  ctx.font = `400 2.5px ${SANS_FONT}`;
  ctx.fillText(
    'Gölgeli kareler cevapların arasındaki boşluklara yerleştirilen anlamlı cümle harflerini gösterir.',
    innerX,
    cardY + pad + 8.6,
    innerW
  );

  const gridSizeMm = GRID_SIZE * preset.cellMm;
  const gridX = cardX + (cardW - gridSizeMm) / 2;
  const gridY = cardY + pad + 11.4;
  drawAllLetterGrid(ctx, secondData, gridX, gridY, preset.cellMm, true);

  const revealY = gridY + gridSizeMm + 5.2;
  ctx.fillStyle = '#EDF3EB';
  ctx.fillRect(innerX, revealY - 3.4, innerW, 9.5);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.25;
  ctx.strokeRect(innerX, revealY - 3.4, innerW, 9.5);

  ctx.fillStyle = '#000000';
  ctx.font = `700 2.8px ${SANS_FONT}`;
  ctx.fillText(
    `GİZLİ CÜMLE (${secondData.gapCount} HARF):`,
    innerX + 2.5,
    revealY + 0.4
  );
  ctx.font = `700 3.2px ${SANS_FONT}`;
  ctx.fillText(secondData.sentence || '-', innerX + 2.5, revealY + 4.5, innerW - 5);

  drawWordsByLengthSection(
    ctx,
    secondData.wordsByLength,
    innerX,
    revealY + 9.2,
    innerW,
    preset
  );

  return canvas;
}

function drawMosaicMiniBlock(
  ctx: CanvasRenderingContext2D,
  cells: (string | null)[][],
  x: number,
  y: number,
  cellMm: number,
  tintColor?: string
) {
  const size = BLOCK_SIZE * cellMm;
  for (let lr = 0; lr < BLOCK_SIZE; lr++) {
    for (let lc = 0; lc < BLOCK_SIZE; lc++) {
      const cx = x + lc * cellMm;
      const cy = y + lr * cellMm;
      const val = cells[lr]?.[lc];
      if (val === null) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(cx, cy, cellMm, cellMm);
      } else {
        ctx.fillStyle = tintColor || '#ffffff';
        ctx.fillRect(cx, cy, cellMm, cellMm);
        if (val) {
          ctx.fillStyle = '#000000';
          ctx.font = `700 ${cellMm * 0.54}px ${MONO_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(val, cx + cellMm * 0.5, cy + cellMm * 0.54);
        }
      }
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  for (let i = 1; i < BLOCK_SIZE; i++) {
    ctx.moveTo(x + i * cellMm, y);
    ctx.lineTo(x + i * cellMm, y + size);
    ctx.moveTo(x, y + i * cellMm);
    ctx.lineTo(x + size, y + i * cellMm);
  }
  ctx.stroke();

  ctx.lineWidth = 0.55;
  ctx.strokeRect(x, y, size, size);
}

function drawMosaicPuzzlePage(
  edition: DailyEdition,
  puzzle: DailyPuzzle,
  mosaicData: MosaicPuzzleData
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const startY = drawEditionHeader(
    ctx,
    edition,
    '12 Parça × 3×3 Dokuzlu Kare',
    '3. BULMACA · MOZAİK BULMACA'
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W;
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2;
  const innerX = cardX + pad;

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  const titleY = cardY + pad + 3.2;
  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(
    `${puzzle.title} — Mozaik Bulmaca (12 Adet Dokuzlu Kare)`,
    innerX,
    titleY,
    innerW - 42
  );

  ctx.textAlign = 'right';
  ctx.font = `400 2.3px ${MONO_FONT}`;
  ctx.fillText(
    '12 ayrık parça · 4 sabit köşe',
    cardX + cardW - pad,
    titleY,
    40
  );
  ctx.textAlign = 'left';

  const ruleY = cardY + pad + 5.0;
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, ruleY);
  ctx.lineTo(cardX + cardW - pad, ruleY);
  ctx.stroke();

  ctx.font = `400 2.55px ${SANS_FONT}`;
  ctx.fillText(
    'Aşağıda ayrılmış 12 adet dokuzlu (3×3) kareyi, üstteki 12×12 birleştirme karesindeki boş alanlara yerleştirerek bulmacayı tamamlayınız.',
    innerX,
    ruleY + 3.6,
    innerW
  );

  // Top: 12x12 assembly board with 4 starter anchor 3x3 blocks + 12 empty 3x3 slots
  const boardCellMm = 7.4;
  const blockMm = BLOCK_SIZE * boardCellMm; // 22.2 mm
  const boardMm = GRID_SIZE * boardCellMm; // 88.8 mm
  const boardX = cardX + (cardW - boardMm) / 2;
  const boardY = cardY + pad + 11.6;

  let slotNum = 0;
  for (let br = 0; br < BLOCK_GRID_DIM; br++) {
    for (let bc = 0; bc < BLOCK_GRID_DIM; bc++) {
      const bx = boardX + bc * blockMm;
      const by = boardY + br * blockMm;
      const blk = mosaicData.blocks[br][bc];
      if (blk.isAnchor) {
        drawMosaicMiniBlock(ctx, blk.cells, bx, by, boardCellMm, '#EDF3EB');
      } else {
        slotNum += 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, by, blockMm, blockMm);
        // Light inner 3x3 grid lines
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.18;
        ctx.beginPath();
        for (let i = 1; i < BLOCK_SIZE; i++) {
          ctx.moveTo(bx + i * boardCellMm, by);
          ctx.lineTo(bx + i * boardCellMm, by + blockMm);
          ctx.moveTo(bx, by + i * boardCellMm);
          ctx.lineTo(bx + blockMm, by + i * boardCellMm);
        }
        ctx.stroke();
        // Subtle slot badge
        ctx.fillStyle = '#64748b';
        ctx.font = `700 2.2px ${MONO_FONT}`;
        ctx.fillText(`Alan ${slotNum}`, bx + 1.0, by + 3.0);
      }
    }
  }

  // Thick 3x3 subgrid borders + outer frame on board
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.65;
  ctx.strokeRect(boardX, boardY, boardMm, boardMm);
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (let i = 1; i < BLOCK_GRID_DIM; i++) {
    const off = i * blockMm;
    ctx.moveTo(boardX + off, boardY);
    ctx.lineTo(boardX + off, boardY + boardMm);
    ctx.moveTo(boardX, boardY + off);
    ctx.lineTo(boardX + boardMm, boardY + off);
  }
  ctx.stroke();

  // Bottom: 12 separated & shuffled 3x3 mosaic pieces (4 cols x 3 rows)
  const sepTitleY = boardY + boardMm + 7.4;
  ctx.fillStyle = '#000000';
  ctx.font = `700 3.0px ${SANS_FONT}`;
  ctx.fillText(
    'AYRILMIŞ 12 ADET DOKUZLU KARE (3×3 PARÇALAR)',
    innerX,
    sepTitleY
  );
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(innerX, sepTitleY + 1.4);
  ctx.lineTo(cardX + cardW - pad, sepTitleY + 1.4);
  ctx.stroke();

  const pieceCellMm = 7.4;
  const pieceSizeMm = BLOCK_SIZE * pieceCellMm; // 22.2 mm
  const cols = 4;
  const rows = 3;
  const colGap = 15;
  const rowGap = 7.8;
  const totalPiecesW = cols * pieceSizeMm + (cols - 1) * colGap;
  const piecesStartX = cardX + (cardW - totalPiecesW) / 2;
  const piecesStartY = sepTitleY + 5.2;

  mosaicData.pieces.forEach((piece, idx) => {
    const pr = Math.floor(idx / cols);
    const pc = idx % cols;
    const px = piecesStartX + pc * (pieceSizeMm + colGap);
    const py = piecesStartY + pr * (pieceSizeMm + 5.0 + rowGap);

    ctx.fillStyle = '#000000';
    ctx.font = `700 2.5px ${MONO_FONT}`;
    ctx.fillText(`Parça ${piece.pieceNumber}`, px, py + 2.4);

    // Outer dashed cut guide around piece
    ctx.save();
    ctx.setLineDash([1.1, 0.9]);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.24;
    ctx.strokeRect(
      px - 1.2,
      py + 3.2 - 1.2,
      pieceSizeMm + 2.4,
      pieceSizeMm + 2.4
    );
    ctx.restore();

    drawMosaicMiniBlock(ctx, piece.cells, px, py + 3.2, pieceCellMm);
  });

  void rows;
  return canvas;
}

function drawMosaicAnswerKeyPage(
  edition: DailyEdition,
  puzzle: DailyPuzzle,
  mosaicData: MosaicPuzzleData
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const startY = drawEditionHeader(
    ctx,
    edition,
    '3. Bulmaca · Mozaik Çözümü',
    `CEVAP ANAHTARI (3. BULMACA) · ${formatTurkishDate(edition.date)}`
  );

  const cardX = MARGIN;
  const cardY = startY;
  const cardW = CONTENT_W;
  const cardH = PAGE_BOTTOM - startY;
  const pad = 4;
  const innerW = cardW - pad * 2;
  const innerX = cardX + pad;

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#000000';
  ctx.font = `700 3.6px ${DISPLAY_FONT}`;
  ctx.fillText(
    `${puzzle.title} — Mozaik Bulmaca Çözümü (12 Parça Yerleşimi)`,
    innerX,
    cardY + pad + 3.2,
    innerW
  );

  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(innerX, cardY + pad + 5.0);
  ctx.lineTo(cardX + cardW - pad, cardY + pad + 5.0);
  ctx.stroke();

  const boardCellMm = 8.4;
  const blockMm = BLOCK_SIZE * boardCellMm;
  const boardMm = GRID_SIZE * boardCellMm;
  const boardX = cardX + (cardW - boardMm) / 2;
  const boardY = cardY + pad + 9.0;

  const pieceByTarget = new Map<string, number>();
  mosaicData.pieces.forEach((p) => {
    pieceByTarget.set(`${p.targetBr},${p.targetBc}`, p.pieceNumber);
  });

  for (let br = 0; br < BLOCK_GRID_DIM; br++) {
    for (let bc = 0; bc < BLOCK_GRID_DIM; bc++) {
      const bx = boardX + bc * blockMm;
      const by = boardY + br * blockMm;
      const blk = mosaicData.blocks[br][bc];
      drawMosaicMiniBlock(
        ctx,
        blk.cells,
        bx,
        by,
        boardCellMm,
        blk.isAnchor ? '#EDF3EB' : '#ffffff'
      );
    }
  }

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(boardX, boardY, boardMm, boardMm);
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let i = 1; i < BLOCK_GRID_DIM; i++) {
    const off = i * blockMm;
    ctx.moveTo(boardX + off, boardY);
    ctx.lineTo(boardX + off, boardY + boardMm);
    ctx.moveTo(boardX, boardY + off);
    ctx.lineTo(boardX + boardMm, boardY + off);
  }
  ctx.stroke();

  // Placement legend below solved board
  const mapY = boardY + boardMm + 9.0;
  ctx.fillStyle = '#000000';
  ctx.font = `700 3.1px ${SANS_FONT}`;
  ctx.fillText('12 PARÇANIN YERLEŞİM ANAHTARI', innerX, mapY);

  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(innerX, mapY + 1.5);
  ctx.lineTo(cardX + cardW - pad, mapY + 1.5);
  ctx.stroke();

  const colW = innerW / 3;
  ctx.font = `400 2.9px ${MONO_FONT}`;
  mosaicData.emptySlotCoords.forEach((slot, idx) => {
    const pNum = pieceByTarget.get(`${slot.br},${slot.bc}`) ?? 0;
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const lx = innerX + col * colW;
    const ly = mapY + 6.5 + row * 6.5;
    ctx.fillText(
      `Alan ${String(slot.slotNumber).padStart(2, '0')} (${slot.br + 1}.Sıra, ${slot.bc + 1}.Sütun) → Parça ${pNum}`,
      lx,
      ly
    );
  });

  return canvas;
}

export async function exportEditionToPdf(
  edition: DailyEdition,
  includeAnswerKey: boolean,
  puzzleIndex = 0,
  outputMode: OutputPuzzleMode = 'all'
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const targetPuzzle = edition.puzzles[puzzleIndex] || edition.puzzles[0];
  if (!targetPuzzle) {
    throw new Error('Dışa aktarılacak bulmaca bulunamadı.');
  }

  const pages: HTMLCanvasElement[] = [];

  if (outputMode === 'all' || outputMode === 'kare') {
    pages.push(drawSinglePuzzlePage(edition, targetPuzzle));
    if (includeAnswerKey) {
      pages.push(drawSingleAnswerKeyPage(edition, targetPuzzle));
    }
  }

  if (outputMode === 'all' || outputMode === 'kelime_avi') {
    const secondData = buildSecondPuzzleData(targetPuzzle);
    pages.push(drawSecondPuzzlePage(edition, targetPuzzle, secondData));
    if (includeAnswerKey) {
      pages.push(drawSecondAnswerKeyPage(edition, targetPuzzle, secondData));
    }
  }

  if (outputMode === 'all' || outputMode === 'mozaik') {
    const mosaicData = buildMosaicPuzzleData(targetPuzzle);
    pages.push(drawMosaicPuzzlePage(edition, targetPuzzle, mosaicData));
    if (includeAnswerKey) {
      pages.push(drawMosaicAnswerKeyPage(edition, targetPuzzle, mosaicData));
    }
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((pageCanvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    const imgData = pageCanvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, A4_W, A4_H, undefined, 'FAST');
  });

  const prefix =
    outputMode === 'kelime_avi'
      ? 'kelime-avi-gizli-cumle-12x12'
      : outputMode === 'mozaik'
        ? 'mozaik-bulmaca-12-parca-12x12'
        : 'kare-bulmaca-uclu-set-12x12';
  const filename = `${prefix}-${edition.date || 'bulmaca'}.pdf`;
  pdf.save(filename);
  return filename;
}
