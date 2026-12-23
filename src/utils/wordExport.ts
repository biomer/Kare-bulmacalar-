import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  LineRuleType,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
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

// Exact millimeter -> OOXML twips (dxa) conversion (1 mm = 56.692913 dxa)
const mm = (val: number) => Math.round(val * 56.692913);
const ptHalf = (pt: number) => Math.round(pt * 2);
const ptDxa = (pt: number) => Math.round(pt * 20);

const FONT_FAMILY = 'Arial';

// A4 geometry identical to pdfExport.ts
const A4_W_MM = 210;
const A4_H_MM = 297;
const MARGIN_MM = 10;
const CONTENT_W_MM = A4_W_MM - MARGIN_MM * 2; // 190 mm
const CARD_PAD_MM = 4;
const CARD_INNER_W_MM = CONTENT_W_MM - CARD_PAD_MM * 2; // 182 mm
const SUB_GAP_MM = 6;
const SUB_COL_W_MM = (CARD_INNER_W_MM - SUB_GAP_MM) / 2; // 88 mm

const TOTAL_W_DXA = mm(CONTENT_W_MM); // 10772
const CARD_PAD_DXA = mm(CARD_PAD_MM); // 227
const CARD_INNER_W_DXA = TOTAL_W_DXA - CARD_PAD_DXA * 2; // 10318
const SUB_GAP_DXA = mm(SUB_GAP_MM); // 340
const SUB_COL_W_DXA = Math.floor((CARD_INNER_W_DXA - SUB_GAP_DXA) / 2); // 4989
const SUB_GAP_EXACT_DXA = CARD_INNER_W_DXA - SUB_COL_W_DXA * 2; // 340

interface SinglePreset {
  cellMm: number;
  cluePt: number;
  linePt: number;
  itemGapPt: number;
  headPt: number;
}

// Mirrors pdfExport.ts adaptive presets so 1 single puzzle fits cleanly on 1 A4 page
const SINGLE_PRESETS: SinglePreset[] = [
  { cellMm: 9.0, cluePt: 9.0, linePt: 11.4, itemGapPt: 2.0, headPt: 10.0 },
  { cellMm: 8.5, cluePt: 8.5, linePt: 10.7, itemGapPt: 1.7, headPt: 9.5 },
  { cellMm: 8.0, cluePt: 8.0, linePt: 10.0, itemGapPt: 1.4, headPt: 9.0 },
  { cellMm: 7.4, cluePt: 7.4, linePt: 9.2, itemGapPt: 1.1, headPt: 8.4 },
  { cellMm: 6.8, cluePt: 6.8, linePt: 8.4, itemGapPt: 0.8, headPt: 7.8 },
  { cellMm: 6.2, cluePt: 6.2, linePt: 7.6, itemGapPt: 0.6, headPt: 7.2 },
];

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'auto',
} as const;

const NO_TABLE_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
} as const;

const NO_CELL_MARGINS = {
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
} as const;

function estimateClueColumnMm(
  slots: CrosswordSlot[],
  colWidthMm: number,
  preset: SinglePreset
): number {
  const avgCharMm = preset.cluePt * 0.5 * 0.352778;
  const charsPerLine = Math.max(24, Math.floor(colWidthMm / avgCharMm));
  const lineMm = preset.linePt * 0.352778;
  const gapMm = preset.itemGapPt * 0.352778;
  let totalMm = 6.2;
  for (const s of slots) {
    const text = `${s.number}. ${s.clue || '(Soru hazırlanıyor)'}`;
    const lines = Math.max(1, Math.ceil(text.length / charsPerLine));
    totalMm += lines * lineMm + gapMm;
  }
  return totalMm;
}

function pickSinglePreset(puzzle: DailyPuzzle, availCardMm: number): SinglePreset {
  const fixedChromeMm = 20.0; // card header + gaps + top/bottom padding
  const across = puzzle.slots.filter((s) => s.direction === 'across');
  const down = puzzle.slots.filter((s) => s.direction === 'down');

  for (const preset of SINGLE_PRESETS) {
    const gridMm = GRID_SIZE * preset.cellMm;
    const maxClueMm = Math.max(
      estimateClueColumnMm(across, SUB_COL_W_MM, preset),
      estimateClueColumnMm(down, SUB_COL_W_MM, preset)
    );
    if (fixedChromeMm + gridMm + maxClueMm <= availCardMm) {
      return preset;
    }
  }
  return SINGLE_PRESETS[SINGLE_PRESETS.length - 1];
}

function makeSpacerParagraph(heightMm: number): Paragraph {
  return new Paragraph({
    spacing: {
      before: 0,
      after: 0,
      line: mm(heightMm),
      lineRule: LineRuleType.EXACT,
    },
    children: [
      new TextRun({
        text: '',
        font: FONT_FAMILY,
        size: 2,
      }),
    ],
  });
}

function buildMastheadTable(
  edition: DailyEdition,
  subtitle: string,
  rightSubtext: string
): Table {
  const leftW = mm(126);
  const rightW = TOTAL_W_DXA - leftW;
  const bottomBorder = {
    style: BorderStyle.SINGLE,
    size: 12, // 1.5pt
    color: '000000',
  };

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [leftW, rightW],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: bottomBorder,
            },
            margins: { top: 0, left: 0, right: 60, bottom: mm(1.8) },
            children: [
              new Paragraph({
                spacing: {
                  before: 0,
                  after: ptDxa(1),
                  line: ptDxa(7.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: subtitle,
                    font: FONT_FAMILY,
                    size: ptHalf(6.5),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(15.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: edition.editionTitle,
                    font: FONT_FAMILY,
                    size: ptHalf(14),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: rightW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: bottomBorder,
            },
            margins: { top: 0, left: 60, right: 0, bottom: mm(1.8) },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: {
                  before: 0,
                  after: ptDxa(1.5),
                  line: ptDxa(8.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: formatTurkishDate(edition.date),
                    font: FONT_FAMILY,
                    size: ptHalf(7),
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(8.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: rightSubtext,
                    font: FONT_FAMILY,
                    size: ptHalf(7),
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildCrosswordGridTable(
  grid: (string | null)[][],
  options: {
    cellMm: number;
    cellNumbers?: Record<string, number>;
    showLetters?: boolean;
  }
): Table {
  const { cellMm, cellNumbers, showLetters } = options;
  const cellDxa = mm(cellMm);
  const gridW = GRID_SIZE * cellDxa;
  const numPt = showLetters
    ? Math.max(4.0, Number((cellMm * 0.62).toFixed(1)))
    : Math.max(5.0, Number((cellMm * 0.72).toFixed(1)));
  const letterPt = Math.max(8.0, Number((cellMm * 1.42).toFixed(1)));

  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4, // 0.5pt
    color: '000000',
  };
  const thickBorder = {
    style: BorderStyle.SINGLE,
    size: 10, // 1.25pt outer border
    color: '000000',
  };

  const rows: TableRow[] = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    const cells: TableCell[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = grid[r]?.[c];
      const cellBorders = {
        top: r === 0 ? thickBorder : thinBorder,
        bottom: r === GRID_SIZE - 1 ? thickBorder : thinBorder,
        left: c === 0 ? thickBorder : thinBorder,
        right: c === GRID_SIZE - 1 ? thickBorder : thinBorder,
      };

      if (cell === null) {
        cells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: '000000',
            },
            margins: NO_CELL_MARGINS,
            children: [
              new Paragraph({
                spacing: {
                  before: 0,
                  after: 0,
                  line: 20,
                  lineRule: LineRuleType.EXACT,
                },
                children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
              }),
            ],
          })
        );
      } else if (showLetters) {
        const num = cellNumbers?.[`${r},${c}`];
        const topLineDxa = Math.round(cellDxa * 0.3);
        const letterLineDxa = Math.max(120, cellDxa - topLineDxa - 24);
        cells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: cellBorders,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'FFFFFF',
            },
            margins: { top: 10, left: 18, right: 10, bottom: 6 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: {
                  before: 0,
                  after: 0,
                  line: topLineDxa,
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: num ? String(num) : ' ',
                    font: FONT_FAMILY,
                    size: ptHalf(numPt),
                    color: '94A3B8',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: {
                  before: 0,
                  after: 0,
                  line: letterLineDxa,
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: cell || ' ',
                    font: FONT_FAMILY,
                    size: ptHalf(letterPt),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          })
        );
      } else {
        const num = cellNumbers?.[`${r},${c}`];
        cells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: cellBorders,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'FFFFFF',
            },
            margins: { top: 18, left: 26, right: 8, bottom: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(numPt + 1.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: num
                  ? [
                      new TextRun({
                        text: String(num),
                        font: FONT_FAMILY,
                        size: ptHalf(numPt),
                        bold: true,
                        color: '000000',
                      }),
                    ]
                  : [],
              }),
            ],
          })
        );
      }
    }

    rows.push(
      new TableRow({
        cantSplit: true,
        height: { value: cellDxa, rule: HeightRule.EXACT },
        children: cells,
      })
    );
  }

  return new Table({
    alignment: AlignmentType.CENTER,
    width: { size: gridW, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: Array(GRID_SIZE).fill(cellDxa),
    borders: {
      top: thickBorder,
      bottom: thickBorder,
      left: thickBorder,
      right: thickBorder,
      insideHorizontal: thinBorder,
      insideVertical: thinBorder,
    },
    rows,
  });
}

function buildClueListParagraphs(
  heading: string,
  slots: CrosswordSlot[],
  preset: SinglePreset
): Paragraph[] {
  const headRule = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const out: Paragraph[] = [
    new Paragraph({
      border: { bottom: headRule },
      spacing: {
        before: 0,
        after: ptDxa(2.6),
        line: ptDxa(preset.headPt + 2.0),
        lineRule: LineRuleType.EXACT,
      },
      children: [
        new TextRun({
          text: heading,
          font: FONT_FAMILY,
          size: ptHalf(preset.headPt),
          bold: true,
          color: '000000',
        }),
      ],
    }),
  ];

  slots.forEach((s, idx) => {
    const isLast = idx === slots.length - 1;
    out.push(
      new Paragraph({
        spacing: {
          before: 0,
          after: isLast ? 0 : ptDxa(preset.itemGapPt),
          line: ptDxa(preset.linePt),
          lineRule: LineRuleType.EXACT,
        },
        children: [
          new TextRun({
            text: `${s.number}. `,
            font: FONT_FAMILY,
            size: ptHalf(preset.cluePt),
            bold: true,
            color: '000000',
          }),
          new TextRun({
            text: s.clue || '(Soru hazırlanıyor)',
            font: FONT_FAMILY,
            size: ptHalf(preset.cluePt),
            color: '000000',
          }),
        ],
      })
    );
  });

  return out;
}

function buildSinglePuzzleCardTable(puzzle: DailyPuzzle): Table {
  const availCardMm = 260;
  const preset = pickSinglePreset(puzzle, availCardMm);
  const cardHeightDxa = mm(availCardMm);
  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  const stats = validateGrid12x12(puzzle.grid);
  const across = puzzle.slots.filter((s) => s.direction === 'across');
  const down = puzzle.slots.filter((s) => s.direction === 'down');

  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const titleLeftW = Math.round(CARD_INNER_W_DXA * 0.72);
  const titleRightW = CARD_INNER_W_DXA - titleLeftW;
  const headerTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [titleLeftW, titleRightW],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: titleLeftW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 0, right: 40, bottom: mm(1.2) },
            children: [
              new Paragraph({
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(12),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: puzzle.title,
                    font: FONT_FAMILY,
                    size: ptHalf(10.2),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: titleRightW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 40, right: 0, bottom: mm(1.2) },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(8.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: `${puzzle.slots.length} sözcük · 12×12 · ${stats.blackCount} boşluk`,
                    font: FONT_FAMILY,
                    size: ptHalf(6.8),
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const gridTable = buildCrosswordGridTable(puzzle.grid, {
    cellMm: preset.cellMm,
    cellNumbers,
    showLetters: false,
  });

  const cluesTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [SUB_COL_W_DXA, SUB_GAP_EXACT_DXA, SUB_COL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: SUB_COL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: buildClueListParagraphs('Soldan Sağa', across, preset),
          }),
          new TableCell({
            width: { size: SUB_GAP_EXACT_DXA, type: WidthType.DXA },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: SUB_COL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: buildClueListParagraphs('Yukarıdan Aşağıya', down, preset),
          }),
        ],
      }),
    ],
  });

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              headerTable,
              makeSpacerParagraph(2.2),
              gridTable,
              makeSpacerParagraph(4.8),
              cluesTable,
            ],
          }),
        ],
      }),
    ],
  });
}

function buildSingleAnswerKeyCardTable(puzzle: DailyPuzzle): Table {
  const availCardMm = 260;
  const cardHeightDxa = mm(availCardMm);
  const { cellNumbers } = extractCellNumbersAndSlots(puzzle.grid);
  const acrossText = puzzle.slots
    .filter((s) => s.direction === 'across')
    .map((s) => `${s.number}.${s.answer}`)
    .join(' · ');
  const downText = puzzle.slots
    .filter((s) => s.direction === 'down')
    .map((s) => `${s.number}.${s.answer}`)
    .join(' · ');

  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const titlePara = new Paragraph({
    border: { bottom: cardBorder },
    spacing: {
      before: 0,
      after: ptDxa(3),
      line: ptDxa(12),
      lineRule: LineRuleType.EXACT,
    },
    children: [
      new TextRun({
        text: `${puzzle.title} — Cevap Anahtarı`,
        font: FONT_FAMILY,
        size: ptHalf(10.2),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const solvedGrid = buildCrosswordGridTable(puzzle.grid, {
    cellMm: 8.4, // 100.8 mm × 100.8 mm (matches pdfExport.ts)
    cellNumbers,
    showLetters: true,
  });

  const makeAnswerCol = (heading: string, body: string) =>
    new TableCell({
      width: { size: SUB_COL_W_DXA, type: WidthType.DXA },
      verticalAlign: VerticalAlign.TOP,
      borders: {
        top: NO_BORDER,
        bottom: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
      },
      margins: NO_CELL_MARGINS,
      children: [
        new Paragraph({
          border: { bottom: cardBorder },
          spacing: {
            before: 0,
            after: ptDxa(2.4),
            line: ptDxa(11),
            lineRule: LineRuleType.EXACT,
          },
          children: [
            new TextRun({
              text: heading,
              font: FONT_FAMILY,
              size: ptHalf(9.2),
              bold: true,
              color: '000000',
            }),
          ],
        }),
        new Paragraph({
          spacing: {
            before: 0,
            after: 0,
            line: ptDxa(11.4),
            lineRule: LineRuleType.EXACT,
          },
          children: [
            new TextRun({
              text: body || '-',
              font: FONT_FAMILY,
              size: ptHalf(8.5),
              color: '000000',
            }),
          ],
        }),
      ],
    });

  const answersTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [SUB_COL_W_DXA, SUB_GAP_EXACT_DXA, SUB_COL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          makeAnswerCol('SOLDAN SAĞA', acrossText),
          new TableCell({
            width: { size: SUB_GAP_EXACT_DXA, type: WidthType.DXA },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: [new Paragraph({ children: [] })],
          }),
          makeAnswerCol('YUKARIDAN AŞAĞIYA', downText),
        ],
      }),
    ],
  });

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              titlePara,
              makeSpacerParagraph(2.5),
              solvedGrid,
              makeSpacerParagraph(5.5),
              answersTable,
            ],
          }),
        ],
      }),
    ],
  });
}

function buildAllLetterGridTable(
  secondData: SecondPuzzleData,
  cellMm: number,
  highlightGaps: boolean
): Table {
  const cellDxa = mm(cellMm);
  const gridW = GRID_SIZE * cellDxa;
  const letterPt = Math.max(8.5, Number((cellMm * 1.48).toFixed(1)));

  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };
  const thickBorder = {
    style: BorderStyle.SINGLE,
    size: 10,
    color: '000000',
  };

  const rows: TableRow[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const cells: TableCell[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      const isGap = Boolean(secondData.isGapCell[r]?.[c]);
      const letter = secondData.grid[r]?.[c] || ' ';
      const cellBorders = {
        top: r === 0 ? thickBorder : thinBorder,
        bottom: r === GRID_SIZE - 1 ? thickBorder : thinBorder,
        left: c === 0 ? thickBorder : thinBorder,
        right: c === GRID_SIZE - 1 ? thickBorder : thinBorder,
      };
      cells.push(
        new TableCell({
          width: { size: cellDxa, type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: cellBorders,
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: highlightGaps && isGap ? 'DCE8D8' : 'FFFFFF',
          },
          margins: NO_CELL_MARGINS,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: {
                before: 0,
                after: 0,
                line: Math.max(120, Math.round(cellDxa * 0.72)),
                lineRule: LineRuleType.EXACT,
              },
              children: [
                new TextRun({
                  text: letter,
                  font: FONT_FAMILY,
                  size: ptHalf(letterPt),
                  bold: true,
                  color: '000000',
                }),
              ],
            }),
          ],
        })
      );
    }
    rows.push(
      new TableRow({
        cantSplit: true,
        height: { value: cellDxa, rule: HeightRule.EXACT },
        children: cells,
      })
    );
  }

  return new Table({
    alignment: AlignmentType.CENTER,
    width: { size: gridW, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: Array(GRID_SIZE).fill(cellDxa),
    borders: {
      top: thickBorder,
      bottom: thickBorder,
      left: thickBorder,
      right: thickBorder,
      insideHorizontal: thinBorder,
      insideVertical: thinBorder,
    },
    rows,
  });
}

function buildWordsByLengthParagraphs(
  groups: Array<{ length: number; words: string[] }>,
  fontPt: number,
  linePt: number,
  gapPt: number
): Paragraph[] {
  const headRule = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const out: Paragraph[] = [
    new Paragraph({
      border: { bottom: headRule },
      spacing: {
        before: 0,
        after: ptDxa(2.6),
        line: ptDxa(fontPt + 3.2),
        lineRule: LineRuleType.EXACT,
      },
      children: [
        new TextRun({
          text: 'BÜTÜN KELİMELER (HARF SAYISINA GÖRE)',
          font: FONT_FAMILY,
          size: ptHalf(fontPt + 0.8),
          bold: true,
          color: '000000',
        }),
      ],
    }),
  ];

  if (groups.length === 0) {
    out.push(
      new Paragraph({
        spacing: { before: 0, after: 0, line: ptDxa(linePt), lineRule: LineRuleType.EXACT },
        children: [
          new TextRun({
            text: 'Henüz yerleştirilmiş kelime bulunmuyor.',
            font: FONT_FAMILY,
            size: ptHalf(fontPt),
            color: '000000',
          }),
        ],
      })
    );
    return out;
  }

  groups.forEach((g, idx) => {
    const isLast = idx === groups.length - 1;
    out.push(
      new Paragraph({
        spacing: {
          before: 0,
          after: isLast ? 0 : ptDxa(gapPt),
          line: ptDxa(linePt),
          lineRule: LineRuleType.EXACT,
        },
        children: [
          new TextRun({
            text: `${g.length} Harfliler (${g.words.length}): `,
            font: FONT_FAMILY,
            size: ptHalf(fontPt),
            bold: true,
            color: '000000',
          }),
          new TextRun({
            text: g.words.join(' · '),
            font: FONT_FAMILY,
            size: ptHalf(fontPt),
            color: '000000',
          }),
        ],
      })
    );
  });

  return out;
}

function buildSecondPuzzleCardTable(
  puzzle: DailyPuzzle,
  secondData: SecondPuzzleData
): Table {
  const availCardMm = 260;
  const cardHeightDxa = mm(availCardMm);
  const totalWords = secondData.wordsByLength.reduce(
    (acc, g) => acc + g.words.length,
    0
  );
  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const wordListSize =
    secondData.wordsByLength.length > 6 || totalWords > 38 || secondData.gapCount > 24
      ? 7.4
      : 8.4;
  const cellMm =
    secondData.wordsByLength.length > 6 || totalWords > 38 || secondData.gapCount > 24
      ? 7.6
      : 8.5;

  const titleLeftW = Math.round(CARD_INNER_W_DXA * 0.68);
  const titleRightW = CARD_INNER_W_DXA - titleLeftW;
  const headerTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [titleLeftW, titleRightW],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: titleLeftW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 0, right: 40, bottom: mm(1.2) },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: ptDxa(12), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: `${puzzle.title} — Kelime Avı & Gizli Cümle`,
                    font: FONT_FAMILY,
                    size: ptHalf(10.0),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: titleRightW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 40, right: 0, bottom: mm(1.2) },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 0, after: 0, line: ptDxa(8.5), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: `${totalWords} kelime · ${secondData.gapCount} gizli harf`,
                    font: FONT_FAMILY,
                    size: ptHalf(6.8),
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const instrPara = new Paragraph({
    spacing: { before: 0, after: 0, line: ptDxa(9.5), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: 'Aşağıda harf sayısına göre listelenen kelimeleri 12×12 harf karesinde bulunuz. Arada kalan harfler soldan sağa okunduğunda gizli cümleyi oluşturur.',
        font: FONT_FAMILY,
        size: ptHalf(7.4),
        color: '000000',
      }),
    ],
  });

  const gridTable = buildAllLetterGridTable(secondData, cellMm, false);
  const wordParas = buildWordsByLengthParagraphs(
    secondData.wordsByLength,
    wordListSize,
    wordListSize + 2.8,
    1.8
  );

  const blankSentenceLabelPara = new Paragraph({
    spacing: { before: ptDxa(4), after: ptDxa(2.2), line: ptDxa(10.5), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: `Gizli Cümle (${secondData.gapCount} Harf):`,
        font: FONT_FAMILY,
        size: ptHalf(8.2),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const gapCount = Math.max(0, secondData.gapCount);
  const singleRowLimit = 34;
  const perRow = gapCount <= singleRowLimit ? Math.max(1, gapCount) : 28;
  const colsCount = Math.min(perRow, Math.max(1, gapCount));
  const gapMm = gapCount > 27 ? 0.65 : 0.8;
  const boxMm =
    gapCount <= 27
      ? 5.7
      : Math.max(
          4.4,
          Math.min(
            5.7,
            Number(
              ((CARD_INNER_W_MM - (colsCount - 1) * gapMm) / colsCount).toFixed(2)
            )
          )
        );
  const boxDxa = mm(boxMm);
  const gapDxa = mm(gapMm);
  const boxBorder = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: '000000',
  };
  const colWidths: number[] = [];
  for (let c = 0; c < colsCount; c++) {
    colWidths.push(boxDxa);
    if (c < colsCount - 1) colWidths.push(gapDxa);
  }
  const tableTotalW = colWidths.reduce((a, b) => a + b, 0);
  const boxRowsCount = Math.max(1, Math.ceil(gapCount / perRow));
  const boxRows: TableRow[] = [];
  for (let r = 0; r < boxRowsCount; r++) {
    const rowCells: TableCell[] = [];
    for (let c = 0; c < colsCount; c++) {
      const idx = r * perRow + c;
      const isBox = idx < gapCount;
      rowCells.push(
        new TableCell({
          width: { size: boxDxa, type: WidthType.DXA },
          borders: isBox
            ? {
                top: boxBorder,
                bottom: boxBorder,
                left: boxBorder,
                right: boxBorder,
              }
            : {
                top: NO_BORDER,
                bottom: NO_BORDER,
                left: NO_BORDER,
                right: NO_BORDER,
              },
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: 'FFFFFF',
          },
          margins: NO_CELL_MARGINS,
          children: [
            new Paragraph({
              spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
              children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
            }),
          ],
        })
      );
      if (c < colsCount - 1) {
        rowCells.push(
          new TableCell({
            width: { size: gapDxa, type: WidthType.DXA },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
                children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
              }),
            ],
          })
        );
      }
    }
    boxRows.push(
      new TableRow({
        cantSplit: true,
        height: { value: boxDxa, rule: HeightRule.EXACT },
        children: rowCells,
      })
    );
    if (r < boxRowsCount - 1) {
      const spacerCells: TableCell[] = colWidths.map(
        (w) =>
          new TableCell({
            width: { size: w, type: WidthType.DXA },
            borders: {
              top: NO_BORDER,
              bottom: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
            },
            margins: NO_CELL_MARGINS,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
                children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
              }),
            ],
          })
      );
      boxRows.push(
        new TableRow({
          cantSplit: true,
          height: { value: mm(1.4), rule: HeightRule.EXACT },
          children: spacerCells,
        })
      );
    }
  }

  const gapBoxesTable = new Table({
    width: { size: tableTotalW, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: colWidths,
    borders: NO_TABLE_BORDERS,
    rows: boxRows,
  });

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              headerTable,
              makeSpacerParagraph(1.8),
              instrPara,
              makeSpacerParagraph(2.6),
              gridTable,
              makeSpacerParagraph(4.6),
              ...wordParas,
              blankSentenceLabelPara,
              ...(gapCount > 0 ? [gapBoxesTable] : []),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildSecondAnswerKeyCardTable(
  puzzle: DailyPuzzle,
  secondData: SecondPuzzleData
): Table {
  const availCardMm = 260;
  const cardHeightDxa = mm(availCardMm);
  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const totalWords = secondData.wordsByLength.reduce(
    (acc, g) => acc + g.words.length,
    0
  );
  const wordListSize = secondData.wordsByLength.length > 6 || totalWords > 38 ? 7.4 : 8.2;
  const cellMm = secondData.wordsByLength.length > 6 || totalWords > 38 ? 7.5 : 8.2;

  const titlePara = new Paragraph({
    border: { bottom: cardBorder },
    spacing: { before: 0, after: ptDxa(2.2), line: ptDxa(12), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: `${puzzle.title} — Gizli Cümle ve Harf Sayısına Göre Kelimeler`,
        font: FONT_FAMILY,
        size: ptHalf(10.0),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const notePara = new Paragraph({
    spacing: { before: 0, after: 0, line: ptDxa(9), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: 'Gölgeli kareler cevapların arasındaki boşluklara yerleştirilen anlamlı cümle harflerini gösterir.',
        font: FONT_FAMILY,
        size: ptHalf(7.2),
        color: '000000',
      }),
    ],
  });

  const gridTable = buildAllLetterGridTable(secondData, cellMm, true);

  const revealTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [CARD_INNER_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'EDF3EB',
            },
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: ptDxa(1.5), line: ptDxa(9.5), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: `GİZLİ CÜMLE (${secondData.gapCount} HARF):`,
                    font: FONT_FAMILY,
                    size: ptHalf(7.8),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 0, after: 0, line: ptDxa(11.5), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: secondData.sentence || '-',
                    font: FONT_FAMILY,
                    size: ptHalf(9.2),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const wordParas = buildWordsByLengthParagraphs(
    secondData.wordsByLength,
    wordListSize,
    wordListSize + 2.6,
    1.6
  );

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              titlePara,
              notePara,
              makeSpacerParagraph(2.2),
              gridTable,
              makeSpacerParagraph(4.0),
              revealTable,
              makeSpacerParagraph(3.8),
              ...wordParas,
            ],
          }),
        ],
      }),
    ],
  });
}

function buildMosaicBoardTable(
  mosaicData: MosaicPuzzleData,
  options: { cellMm: number; solved: boolean }
): Table {
  const { cellMm, solved } = options;
  const cellDxa = mm(cellMm);
  const gridW = GRID_SIZE * cellDxa;
  const letterPt = Math.max(7.5, Number((cellMm * 1.4).toFixed(1)));
  const slotPt = Math.max(5.5, Number((cellMm * 0.85).toFixed(1)));

  const outerBorder = {
    style: BorderStyle.SINGLE,
    size: 12,
    color: '000000',
  };
  const blockBorder = {
    style: BorderStyle.SINGLE,
    size: 10,
    color: '000000',
  };
  const innerSolidBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };
  const innerLightBorder = {
    style: BorderStyle.SINGLE,
    size: 3,
    color: 'CBD5E1',
  };

  const slotNumberMap = new Map<string, number>();
  mosaicData.emptySlotCoords.forEach((s) => {
    slotNumberMap.set(`${s.br},${s.bc}`, s.slotNumber);
  });

  const rows: TableRow[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const br = Math.floor(r / BLOCK_SIZE);
    const lr = r % BLOCK_SIZE;
    const cells: TableCell[] = [];

    for (let c = 0; c < GRID_SIZE; c++) {
      const bc = Math.floor(c / BLOCK_SIZE);
      const lc = c % BLOCK_SIZE;
      const blk = mosaicData.blocks[br][bc];
      const showBlock = blk.isAnchor || solved;
      const val = blk.cells[lr]?.[lc];

      const innerH = showBlock ? innerSolidBorder : innerLightBorder;
      const innerV = showBlock ? innerSolidBorder : innerLightBorder;

      const cellBorders = {
        top: r === 0 ? outerBorder : lr === 0 ? blockBorder : innerH,
        bottom:
          r === GRID_SIZE - 1
            ? outerBorder
            : lr === BLOCK_SIZE - 1
              ? blockBorder
              : innerH,
        left: c === 0 ? outerBorder : lc === 0 ? blockBorder : innerV,
        right:
          c === GRID_SIZE - 1
            ? outerBorder
            : lc === BLOCK_SIZE - 1
              ? blockBorder
              : innerV,
      };

      if (showBlock) {
        if (val === null) {
          cells.push(
            new TableCell({
              width: { size: cellDxa, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: cellBorders,
              shading: {
                type: ShadingType.CLEAR,
                color: 'auto',
                fill: '000000',
              },
              margins: NO_CELL_MARGINS,
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
                  children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
                }),
              ],
            })
          );
        } else {
          cells.push(
            new TableCell({
              width: { size: cellDxa, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: cellBorders,
              shading: {
                type: ShadingType.CLEAR,
                color: 'auto',
                fill: blk.isAnchor ? 'EDF3EB' : 'FFFFFF',
              },
              margins: NO_CELL_MARGINS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: {
                    before: 0,
                    after: 0,
                    line: Math.max(110, Math.round(cellDxa * 0.72)),
                    lineRule: LineRuleType.EXACT,
                  },
                  children: [
                    new TextRun({
                      text: val || ' ',
                      font: FONT_FAMILY,
                      size: ptHalf(letterPt),
                      bold: true,
                      color: '000000',
                    }),
                  ],
                }),
              ],
            })
          );
        }
      } else {
        const slotNum = slotNumberMap.get(`${br},${bc}`) ?? 0;
        const label = lr === 0 && lc === 0 && slotNum > 0 ? `A${slotNum}` : '';
        cells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: cellBorders,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'FFFFFF',
            },
            margins: { top: 14, left: 18, right: 4, bottom: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: {
                  before: 0,
                  after: 0,
                  line: ptDxa(slotPt + 1.5),
                  lineRule: LineRuleType.EXACT,
                },
                children: label
                  ? [
                      new TextRun({
                        text: label,
                        font: FONT_FAMILY,
                        size: ptHalf(slotPt),
                        bold: true,
                        color: '64748B',
                      }),
                    ]
                  : [],
              }),
            ],
          })
        );
      }
    }

    rows.push(
      new TableRow({
        cantSplit: true,
        height: { value: cellDxa, rule: HeightRule.EXACT },
        children: cells,
      })
    );
  }

  return new Table({
    alignment: AlignmentType.CENTER,
    width: { size: gridW, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: Array(GRID_SIZE).fill(cellDxa),
    borders: {
      top: outerBorder,
      bottom: outerBorder,
      left: outerBorder,
      right: outerBorder,
      insideHorizontal: innerSolidBorder,
      insideVertical: innerSolidBorder,
    },
    rows,
  });
}

function buildMosaicMiniPieceTable(
  cellsGrid: (string | null)[][],
  cellMm: number
): Table {
  const cellDxa = mm(cellMm);
  const gridW = BLOCK_SIZE * cellDxa;
  const letterPt = Math.max(7.2, Number((cellMm * 1.38).toFixed(1)));

  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };
  const thickBorder = {
    style: BorderStyle.SINGLE,
    size: 8,
    color: '000000',
  };

  const rows: TableRow[] = [];
  for (let lr = 0; lr < BLOCK_SIZE; lr++) {
    const rowCells: TableCell[] = [];
    for (let lc = 0; lc < BLOCK_SIZE; lc++) {
      const val = cellsGrid[lr]?.[lc];
      const cellBorders = {
        top: lr === 0 ? thickBorder : thinBorder,
        bottom: lr === BLOCK_SIZE - 1 ? thickBorder : thinBorder,
        left: lc === 0 ? thickBorder : thinBorder,
        right: lc === BLOCK_SIZE - 1 ? thickBorder : thinBorder,
      };
      if (val === null) {
        rowCells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: '000000' },
            margins: NO_CELL_MARGINS,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
                children: [new TextRun({ text: '', font: FONT_FAMILY, size: 2 })],
              }),
            ],
          })
        );
      } else {
        rowCells.push(
          new TableCell({
            width: { size: cellDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFFFF' },
            margins: NO_CELL_MARGINS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: {
                  before: 0,
                  after: 0,
                  line: Math.max(100, Math.round(cellDxa * 0.72)),
                  lineRule: LineRuleType.EXACT,
                },
                children: [
                  new TextRun({
                    text: val || ' ',
                    font: FONT_FAMILY,
                    size: ptHalf(letterPt),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          })
        );
      }
    }
    rows.push(
      new TableRow({
        cantSplit: true,
        height: { value: cellDxa, rule: HeightRule.EXACT },
        children: rowCells,
      })
    );
  }

  return new Table({
    alignment: AlignmentType.CENTER,
    width: { size: gridW, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: Array(BLOCK_SIZE).fill(cellDxa),
    borders: {
      top: thickBorder,
      bottom: thickBorder,
      left: thickBorder,
      right: thickBorder,
      insideHorizontal: thinBorder,
      insideVertical: thinBorder,
    },
    rows,
  });
}

function buildMosaicPiecesGridTable(
  mosaicData: MosaicPuzzleData,
  cellMm: number
): Table {
  const cols = 4;
  const rowsCount = 3;
  const colW = Math.floor(CARD_INNER_W_DXA / cols);
  const lastColW = CARD_INNER_W_DXA - colW * (cols - 1);
  const dashedBorder = {
    style: BorderStyle.DASHED,
    size: 4,
    color: '94A3B8',
  };

  const rows: TableRow[] = [];
  for (let r = 0; r < rowsCount; r++) {
    const cells: TableCell[] = [];
    for (let c = 0; c < cols; c++) {
      const piece = mosaicData.pieces[r * cols + c];
      const w = c === cols - 1 ? lastColW : colW;
      cells.push(
        new TableCell({
          width: { size: w, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          borders: {
            top: dashedBorder,
            bottom: dashedBorder,
            left: dashedBorder,
            right: dashedBorder,
          },
          margins: { top: 55, bottom: 75, left: 40, right: 40 },
          children: piece
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: {
                    before: 0,
                    after: ptDxa(2.2),
                    line: ptDxa(9.5),
                    lineRule: LineRuleType.EXACT,
                  },
                  children: [
                    new TextRun({
                      text: `Parça ${piece.pieceNumber}`,
                      font: FONT_FAMILY,
                      size: ptHalf(7.5),
                      bold: true,
                      color: '000000',
                    }),
                  ],
                }),
                buildMosaicMiniPieceTable(piece.cells, cellMm),
              ]
            : [new Paragraph({ children: [] })],
        })
      );
    }
    rows.push(
      new TableRow({
        cantSplit: true,
        children: cells,
      })
    );
  }

  return new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [colW, colW, colW, lastColW],
    borders: NO_TABLE_BORDERS,
    rows,
  });
}

function buildMosaicPuzzleCardTable(
  puzzle: DailyPuzzle,
  mosaicData: MosaicPuzzleData
): Table {
  const availCardMm = 260;
  const cardHeightDxa = mm(availCardMm);
  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const titleLeftW = Math.round(CARD_INNER_W_DXA * 0.7);
  const titleRightW = CARD_INNER_W_DXA - titleLeftW;
  const headerTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [titleLeftW, titleRightW],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: titleLeftW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 0, right: 40, bottom: mm(1.2) },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: ptDxa(12), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: `${puzzle.title} — Mozaik Bulmaca (12 Adet Dokuzlu Kare)`,
                    font: FONT_FAMILY,
                    size: ptHalf(9.8),
                    bold: true,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: titleRightW, type: WidthType.DXA },
            verticalAlign: VerticalAlign.BOTTOM,
            borders: {
              top: NO_BORDER,
              left: NO_BORDER,
              right: NO_BORDER,
              bottom: cardBorder,
            },
            margins: { top: 0, left: 40, right: 0, bottom: mm(1.2) },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 0, after: 0, line: ptDxa(8.5), lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: '12 ayrık parça · 4 sabit köşe',
                    font: FONT_FAMILY,
                    size: ptHalf(6.8),
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const instrPara = new Paragraph({
    spacing: { before: 0, after: 0, line: ptDxa(9.5), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: 'Aşağıda ayrılmış 12 adet dokuzlu (3×3) kareyi, üstteki 12×12 birleştirme karesindeki A1–A12 boş alanlarına yerleştirerek bulmacayı tamamlayınız.',
        font: FONT_FAMILY,
        size: ptHalf(7.4),
        color: '000000',
      }),
    ],
  });

  const boardTable = buildMosaicBoardTable(mosaicData, {
    cellMm: 6.8,
    solved: false,
  });

  const sepHeading = new Paragraph({
    border: { bottom: cardBorder },
    spacing: {
      before: 0,
      after: ptDxa(2.6),
      line: ptDxa(10.5),
      lineRule: LineRuleType.EXACT,
    },
    children: [
      new TextRun({
        text: 'AYRILMIŞ 12 ADET DOKUZLU KARE (3×3 PARÇALAR)',
        font: FONT_FAMILY,
        size: ptHalf(8.2),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const piecesGrid = buildMosaicPiecesGridTable(mosaicData, 6.6);

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              headerTable,
              makeSpacerParagraph(1.6),
              instrPara,
              makeSpacerParagraph(2.4),
              boardTable,
              makeSpacerParagraph(4.2),
              sepHeading,
              makeSpacerParagraph(1.6),
              piecesGrid,
            ],
          }),
        ],
      }),
    ],
  });
}

function buildMosaicAnswerKeyCardTable(
  puzzle: DailyPuzzle,
  mosaicData: MosaicPuzzleData
): Table {
  const availCardMm = 260;
  const cardHeightDxa = mm(availCardMm);
  const cardBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '000000',
  };

  const pieceByTarget = new Map<string, number>();
  mosaicData.pieces.forEach((p) => {
    pieceByTarget.set(`${p.targetBr},${p.targetBc}`, p.pieceNumber);
  });

  const titlePara = new Paragraph({
    border: { bottom: cardBorder },
    spacing: { before: 0, after: ptDxa(2.8), line: ptDxa(12), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: `${puzzle.title} — Mozaik Bulmaca Çözümü (12 Parça Yerleşimi)`,
        font: FONT_FAMILY,
        size: ptHalf(10.0),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const solvedBoard = buildMosaicBoardTable(mosaicData, {
    cellMm: 8.4,
    solved: true,
  });

  const legendHead = new Paragraph({
    border: { bottom: cardBorder },
    spacing: { before: 0, after: ptDxa(2.5), line: ptDxa(11), lineRule: LineRuleType.EXACT },
    children: [
      new TextRun({
        text: '12 PARÇANIN YERLEŞİM ANAHTARI',
        font: FONT_FAMILY,
        size: ptHalf(9.0),
        bold: true,
        color: '000000',
      }),
    ],
  });

  const legColW = Math.floor(CARD_INNER_W_DXA / 3);
  const legLastW = CARD_INNER_W_DXA - legColW * 2;
  const legRows: TableRow[] = [];
  for (let r = 0; r < 4; r++) {
    const legCells: TableCell[] = [];
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c;
      const slot = mosaicData.emptySlotCoords[idx];
      const pNum = slot ? pieceByTarget.get(`${slot.br},${slot.bc}`) ?? 0 : 0;
      const w = c === 2 ? legLastW : legColW;
      legCells.push(
        new TableCell({
          width: { size: w, type: WidthType.DXA },
          borders: {
            top: NO_BORDER,
            bottom: NO_BORDER,
            left: NO_BORDER,
            right: NO_BORDER,
          },
          margins: { top: 45, bottom: 45, left: 20, right: 20 },
          children: slot
            ? [
                new Paragraph({
                  spacing: { before: 0, after: 0, line: ptDxa(11), lineRule: LineRuleType.EXACT },
                  children: [
                    new TextRun({
                      text: `Alan ${String(slot.slotNumber).padStart(2, '0')} (${slot.br + 1}.Sıra, ${slot.bc + 1}.Sütun) → `,
                      font: FONT_FAMILY,
                      size: ptHalf(8.2),
                      color: '000000',
                    }),
                    new TextRun({
                      text: `Parça ${pNum}`,
                      font: FONT_FAMILY,
                      size: ptHalf(8.2),
                      bold: true,
                      color: '000000',
                    }),
                  ],
                }),
              ]
            : [new Paragraph({ children: [] })],
        })
      );
    }
    legRows.push(new TableRow({ cantSplit: true, children: legCells }));
  }

  const legendTable = new Table({
    width: { size: CARD_INNER_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [legColW, legColW, legLastW],
    borders: NO_TABLE_BORDERS,
    rows: legRows,
  });

  void BLOCK_GRID_DIM;

  return new Table({
    width: { size: TOTAL_W_DXA, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [TOTAL_W_DXA],
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: cardHeightDxa, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: TOTAL_W_DXA, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: cardBorder,
              bottom: cardBorder,
              left: cardBorder,
              right: cardBorder,
            },
            margins: {
              top: CARD_PAD_DXA,
              right: CARD_PAD_DXA,
              bottom: CARD_PAD_DXA,
              left: CARD_PAD_DXA,
            },
            children: [
              titlePara,
              makeSpacerParagraph(2.4),
              solvedBoard,
              makeSpacerParagraph(5.5),
              legendHead,
              makeSpacerParagraph(1.5),
              legendTable,
            ],
          }),
        ],
      }),
    ],
  });
}

export function buildWordDocument(
  edition: DailyEdition,
  includeAnswerKey: boolean,
  puzzleIndex = 0,
  outputMode: OutputPuzzleMode = 'all'
): Document {
  const targetPuzzle = edition.puzzles[puzzleIndex] || edition.puzzles[0];
  if (!targetPuzzle) {
    throw new Error('Dışa aktarılacak bulmaca bulunamadı.');
  }

  const stats = validateGrid12x12(targetPuzzle.grid);
  const children: Array<Paragraph | Table> = [];

  const pushPageBreakIfNeeded = () => {
    if (children.length > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  };

  if (outputMode === 'all' || outputMode === 'kare') {
    children.push(
      buildMastheadTable(
        edition,
        '12×12 TEKLİ KARE BULMACA',
        `12×12 · ${stats.blackCount} boşluk`
      ),
      makeSpacerParagraph(2.8),
      buildSinglePuzzleCardTable(targetPuzzle)
    );

    if (includeAnswerKey) {
      pushPageBreakIfNeeded();
      children.push(
        buildMastheadTable(
          edition,
          `CEVAP ANAHTARI · ${formatTurkishDate(edition.date)}`,
          '12×12 Kare Bulmaca · Çözüm'
        ),
        makeSpacerParagraph(2.8),
        buildSingleAnswerKeyCardTable(targetPuzzle)
      );
    }
  }

  if (outputMode === 'all' || outputMode === 'kelime_avi') {
    const secondData = buildSecondPuzzleData(targetPuzzle);
    const totalWords = secondData.wordsByLength.reduce(
      (acc, g) => acc + g.words.length,
      0
    );
    pushPageBreakIfNeeded();
    children.push(
      buildMastheadTable(
        edition,
        '2. BULMACA · KELİME AVI & GİZLİ CÜMLE',
        `12×12 Tüm Harfler · ${totalWords} kelime`
      ),
      makeSpacerParagraph(2.8),
      buildSecondPuzzleCardTable(targetPuzzle, secondData)
    );

    if (includeAnswerKey) {
      pushPageBreakIfNeeded();
      children.push(
        buildMastheadTable(
          edition,
          `CEVAP ANAHTARI (2. BULMACA) · ${formatTurkishDate(edition.date)}`,
          '2. Bulmaca · Gizli Cümle Çözümü'
        ),
        makeSpacerParagraph(2.8),
        buildSecondAnswerKeyCardTable(targetPuzzle, secondData)
      );
    }
  }

  if (outputMode === 'all' || outputMode === 'mozaik') {
    const mosaicData = buildMosaicPuzzleData(targetPuzzle);
    pushPageBreakIfNeeded();
    children.push(
      buildMastheadTable(
        edition,
        '3. BULMACA · MOZAİK BULMACA',
        '12 Parça × 3×3 Dokuzlu Kare'
      ),
      makeSpacerParagraph(2.8),
      buildMosaicPuzzleCardTable(targetPuzzle, mosaicData)
    );

    if (includeAnswerKey) {
      pushPageBreakIfNeeded();
      children.push(
        buildMastheadTable(
          edition,
          `CEVAP ANAHTARI (3. BULMACA) · ${formatTurkishDate(edition.date)}`,
          '3. Bulmaca · Mozaik Çözümü'
        ),
        makeSpacerParagraph(2.8),
        buildMosaicAnswerKeyCardTable(targetPuzzle, mosaicData)
      );
    }
  }

  return new Document({
    creator: 'Kare Bulmaca Stüdyosu',
    title: edition.editionTitle,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            color: '000000',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: mm(A4_W_MM),
              height: mm(A4_H_MM),
            },
            margin: {
              top: mm(MARGIN_MM),
              right: mm(MARGIN_MM),
              bottom: mm(MARGIN_MM),
              left: mm(MARGIN_MM),
            },
          },
        },
        children,
      },
    ],
  });
}

export async function buildWordDocumentBlob(
  edition: DailyEdition,
  includeAnswerKey: boolean,
  puzzleIndex = 0,
  outputMode: OutputPuzzleMode = 'all'
): Promise<Blob> {
  const doc = buildWordDocument(edition, includeAnswerKey, puzzleIndex, outputMode);
  return await Packer.toBlob(doc);
}

export async function exportEditionToDoc(
  edition: DailyEdition,
  includeAnswerKey: boolean,
  puzzleIndex = 0,
  outputMode: OutputPuzzleMode = 'all'
): Promise<string> {
  const blob = await buildWordDocumentBlob(
    edition,
    includeAnswerKey,
    puzzleIndex,
    outputMode
  );
  const url = URL.createObjectURL(blob);
  const prefix =
    outputMode === 'kelime_avi'
      ? 'kelime-avi-gizli-cumle-12x12'
      : outputMode === 'mozaik'
        ? 'mozaik-bulmaca-12-parca-12x12'
        : outputMode === 'all'
          ? 'kare-bulmaca-uclu-set-12x12'
          : 'kare-bulmaca-12x12';
  const filename = `${prefix}-${edition.date || 'bulmaca'}.docx`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(url), 60000);

  return filename;
}
