import type { DailyPuzzle } from '../types/puzzle';
import { GRID_SIZE } from './crossword12x12';

export const BLOCK_SIZE = 3; // 3x3 = 9 cells ("dokuzlu kare")
export const BLOCK_GRID_DIM = GRID_SIZE / BLOCK_SIZE; // 4x4 = 16 blocks

// Distributed Latin-spread anchors: 1 anchor per 3-row band & 1 per 3-col band.
// Leaving exactly 16 - 4 = 12 separated 3x3 pieces for the user to reassemble.
const ANCHOR_BLOCK_COORDS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 3],
  [2, 0],
  [3, 2],
];

export interface MosaicBlock {
  blockIndex: number; // 0..15 in 4x4 block grid
  br: number; // 0..3
  bc: number; // 0..3
  isAnchor: boolean;
  // 3x3 cells: null = black cell, '' = unfilled white cell, 'A'..'Ü' = letter
  cells: (string | null)[][];
}

export interface MosaicPiece {
  pieceNumber: number; // 1..12 displayed label in shuffled order
  targetBr: number;
  targetBc: number;
  targetSlotNumber: number; // 1..12 matching the empty 3x3 slots on the board
  cells: (string | null)[][];
}

export interface MosaicPuzzleData {
  blocks: MosaicBlock[][]; // 4x4 grid of 3x3 blocks
  pieces: MosaicPiece[]; // Exactly 12 separated & shuffled 3x3 pieces
  emptySlotCoords: Array<{ slotNumber: number; br: number; bc: number }>;
  totalPieces: number; // 12
  anchorCount: number; // 4
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeSeededRng(seed: number): () => number {
  let s = seed || 123456789;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function isAnchorBlock(br: number, bc: number): boolean {
  return ANCHOR_BLOCK_COORDS.some(([ar, ac]) => ar === br && ac === bc);
}

export function mosaicCellsEqual(
  a: (string | null)[][],
  b: (string | null)[][]
): boolean {
  for (let r = 0; r < BLOCK_SIZE; r++) {
    for (let c = 0; c < BLOCK_SIZE; c++) {
      if ((a[r]?.[c] ?? null) !== (b[r]?.[c] ?? null)) {
        return false;
      }
    }
  }
  return true;
}

export function buildMosaicPuzzleData(
  puzzle: DailyPuzzle,
  extraShuffleSeed = 0
): MosaicPuzzleData {
  const blocks: MosaicBlock[][] = [];
  const emptySlotCoords: Array<{ slotNumber: number; br: number; bc: number }> = [];
  const rawPieces: Array<{
    targetBr: number;
    targetBc: number;
    targetSlotNumber: number;
    cells: (string | null)[][];
  }> = [];

  let slotCounter = 0;
  for (let br = 0; br < BLOCK_GRID_DIM; br++) {
    const rowBlocks: MosaicBlock[] = [];
    for (let bc = 0; bc < BLOCK_GRID_DIM; bc++) {
      const cells: (string | null)[][] = [];
      for (let lr = 0; lr < BLOCK_SIZE; lr++) {
        const row: (string | null)[] = [];
        for (let lc = 0; lc < BLOCK_SIZE; lc++) {
          const val = puzzle.grid[br * BLOCK_SIZE + lr]?.[bc * BLOCK_SIZE + lc];
          row.push(val === undefined ? null : val);
        }
        cells.push(row);
      }

      const anchor = isAnchorBlock(br, bc);
      rowBlocks.push({
        blockIndex: br * BLOCK_GRID_DIM + bc,
        br,
        bc,
        isAnchor: anchor,
        cells,
      });

      if (!anchor) {
        slotCounter += 1;
        emptySlotCoords.push({ slotNumber: slotCounter, br, bc });
        rawPieces.push({
          targetBr: br,
          targetBc: bc,
          targetSlotNumber: slotCounter,
          cells,
        });
      }
    }
    blocks.push(rowBlocks);
  }

  // Deterministic Fisher-Yates shuffle so 12 separated 3x3 pieces are scrambled cleanly
  const seedBase = hashString(`${puzzle.id}:${puzzle.templateIndex}:${extraShuffleSeed}`);
  const rng = makeSeededRng(seedBase);
  const shuffled = [...rawPieces];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Ensure it's not accidentally left in identity order
  const isIdentity = shuffled.every((p, idx) => p.targetSlotNumber === idx + 1);
  if (isIdentity && shuffled.length > 1) {
    [shuffled[0], shuffled[shuffled.length - 1]] = [
      shuffled[shuffled.length - 1],
      shuffled[0],
    ];
  }

  const pieces: MosaicPiece[] = shuffled.map((item, idx) => ({
    pieceNumber: idx + 1,
    targetBr: item.targetBr,
    targetBc: item.targetBc,
    targetSlotNumber: item.targetSlotNumber,
    cells: item.cells,
  }));

  return {
    blocks,
    pieces,
    emptySlotCoords,
    totalPieces: pieces.length, // 12
    anchorCount: ANCHOR_BLOCK_COORDS.length, // 4
  };
}
