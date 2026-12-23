import type {
  CrosswordDirection,
  CrosswordSlot,
  EntryStatus,
} from '../types/puzzle.ts';
import { stripForGrid, toTurkishUpperCase } from './turkish.ts';
import { getWordsByLength, TURKISH_LEXICON } from './turkishLexicon.ts';

export const GRID_SIZE = 12;
export const MAX_BLACK_CELLS = 30;

const CHAR_FREQ: Record<string, number> = (() => {
  const freq: Record<string, number> = {};
  for (let i = 0; i < TURKISH_LEXICON.length; i++) {
    const w = TURKISH_LEXICON[i];
    for (let j = 0; j < w.length; j++) {
      const ch = w[j];
      freq[ch] = (freq[ch] || 0) + 1;
    }
  }
  return freq;
})();

export interface Template12x12 {
  name: string;
  description: string;
  mask: string[]; // 12 rows of 12 chars: '.' = white, '#' = black
}

// Every template is strictly 12x12, <= 30 black cells, zero 1-letter runs/islands, fully connected
export const TEMPLATES_12X12: Template12x12[] = [
  {
    name: 'Klasik Gazete (22 Boşluk)',
    description: '22 siyah kare, sıfır tek harf, 2-6 harfli akıcı kelimeler',
    mask: [
      '.....#......',
      '.....#......',
      '...#....#...',
      '..#....#....',
      '....#....#..',
      '##....#.....',
      '.....#....##',
      '..#....#....',
      '....#....#..',
      '...#....#...',
      '......#.....',
      '......#.....',
    ],
  },
  {
    name: 'Köşeli Simetri (24 Boşluk)',
    description: '24 siyah kare, dengeli yatay ve dikey kesişimler',
    mask: [
      '#.....#.....',
      '......#.....',
      '...#....#...',
      '....#....#..',
      '..#....#....',
      '.....#....##',
      '##....#.....',
      '....#....#..',
      '..#....#....',
      '...#....#...',
      '.....#......',
      '.....#.....#',
    ],
  },
  {
    name: 'Çapraz Örgü (22 Boşluk)',
    description: '22 siyah kare, yüksek kesişim yoğunluğu',
    mask: [
      '......#.....',
      '......#.....',
      '..#....#....',
      '...#....#...',
      '....#....#..',
      '##...#......',
      '......#...##',
      '..#....#....',
      '...#....#...',
      '....#....#..',
      '.....#......',
      '.....#......',
    ],
  },
  {
    name: 'Dikey Blok (24 Boşluk)',
    description: '24 siyah kare, sıkı çerçeveli gazete düzeni',
    mask: [
      '#....#......',
      '.....#......',
      '..#....#....',
      '...#....#...',
      '....#....#..',
      '.....#....##',
      '##....#.....',
      '..#....#....',
      '...#....#...',
      '....#....#..',
      '......#.....',
      '......#....#',
    ],
  },
];

export function createGridFromTemplate(templateIndex: number): (string | null)[][] {
  const tpl = TEMPLATES_12X12[templateIndex % TEMPLATES_12X12.length];
  return tpl.mask.map((rowStr) =>
    rowStr.split('').map((ch) => (ch === '#' ? null : ''))
  );
}

export function countBlackCells(grid: (string | null)[][]): number {
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r]?.[c] === null) count++;
    }
  }
  return count;
}

export function countUnfilledWhiteCells(grid: (string | null)[][]): number {
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r]?.[c] === '') count++;
    }
  }
  return count;
}

export interface GridValidationReport {
  blackCount: number;
  whiteCount: number;
  unfilledCount: number;
  singleLetterIslands: number;
  isValidDensity: boolean;
  isConnected: boolean;
}

export function validateGrid12x12(grid: (string | null)[][]): GridValidationReport {
  let blackCount = 0;
  let whiteCount = 0;
  let unfilledCount = 0;
  let firstWhite: [number, number] | null = null;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = grid[r]?.[c];
      if (cell === null) {
        blackCount++;
      } else {
        whiteCount++;
        if (cell === '') unfilledCount++;
        if (!firstWhite) firstWhite = [r, c];
      }
    }
  }

  let visitedCount = 0;
  if (firstWhite) {
    const seen = new Set<string>();
    const queue: [number, number][] = [firstWhite];
    seen.add(`${firstWhite[0]},${firstWhite[1]}`);
    while (queue.length > 0) {
      const [r, c] = queue.shift()!;
      visitedCount++;
      for (const [dr, dc] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (
          nr >= 0 &&
          nr < GRID_SIZE &&
          nc >= 0 &&
          nc < GRID_SIZE &&
          grid[nr][nc] !== null
        ) {
          const k = `${nr},${nc}`;
          if (!seen.has(k)) {
            seen.add(k);
            queue.push([nr, nc]);
          }
        }
      }
    }
  }

  let singleLetterIslands = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] === null) continue;
      const hasH =
        (c > 0 && grid[r][c - 1] !== null) ||
        (c < GRID_SIZE - 1 && grid[r][c + 1] !== null);
      const hasV =
        (r > 0 && grid[r - 1][c] !== null) ||
        (r < GRID_SIZE - 1 && grid[r + 1][c] !== null);
      if (!hasH && !hasV) singleLetterIslands++;
    }
  }

  return {
    blackCount,
    whiteCount,
    unfilledCount,
    singleLetterIslands,
    isValidDensity: blackCount <= MAX_BLACK_CELLS,
    isConnected: whiteCount === 0 || visitedCount === whiteCount,
  };
}

export interface ExtractedSlotMeta {
  number: number;
  direction: CrosswordDirection;
  row: number;
  col: number;
  length: number;
  answer: string;
  isComplete: boolean;
}

export function extractCellNumbersAndSlots(grid: (string | null)[][]): {
  cellNumbers: Record<string, number>;
  extracted: ExtractedSlotMeta[];
} {
  const cellNumbers: Record<string, number> = {};
  const extracted: ExtractedSlotMeta[] = [];
  let nextNum = 1;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r]?.[c] === null) continue;

      const startsAcross =
        (c === 0 || grid[r][c - 1] === null) &&
        c + 1 < GRID_SIZE &&
        grid[r][c + 1] !== null;

      const startsDown =
        (r === 0 || grid[r - 1][c] === null) &&
        r + 1 < GRID_SIZE &&
        grid[r + 1][c] !== null;

      if (!startsAcross && !startsDown) continue;

      const num = nextNum++;
      cellNumbers[`${r},${c}`] = num;

      if (startsAcross) {
        let len = 0;
        let word = '';
        let complete = true;
        while (c + len < GRID_SIZE && grid[r][c + len] !== null) {
          const ch = grid[r][c + len] || '';
          if (!ch) complete = false;
          word += ch || '_';
          len++;
        }
        extracted.push({
          number: num,
          direction: 'across',
          row: r,
          col: c,
          length: len,
          answer: word,
          isComplete: complete,
        });
      }

      if (startsDown) {
        let len = 0;
        let word = '';
        let complete = true;
        while (r + len < GRID_SIZE && grid[r + len][c] !== null) {
          const ch = grid[r + len][c] || '';
          if (!ch) complete = false;
          word += ch || '_';
          len++;
        }
        extracted.push({
          number: num,
          direction: 'down',
          row: r,
          col: c,
          length: len,
          answer: word,
          isComplete: complete,
        });
      }
    }
  }

  return { cellNumbers, extracted };
}

export function syncSlotsWithGrid(
  grid: (string | null)[][],
  previousSlots: CrosswordSlot[],
  defaultCategory = 'Genel Kültür',
  customWords: string[] = []
): CrosswordSlot[] {
  const { extracted } = extractCellNumbersAndSlots(grid);
  const customSet = new Set(customWords.map((w) => stripForGrid(w)));

  const byGeom = new Map<string, CrosswordSlot>();
  const byAnswer = new Map<string, CrosswordSlot>();
  for (const s of previousSlots) {
    byGeom.set(`${s.direction}:${s.row}:${s.col}:${s.length}`, s);
    if (s.answer && !s.answer.includes('_')) {
      byAnswer.set(s.answer, s);
    }
  }

  return extracted.map((meta) => {
    const geomMatch = byGeom.get(
      `${meta.direction}:${meta.row}:${meta.col}:${meta.length}`
    );
    const ansMatch = !meta.answer.includes('_')
      ? byAnswer.get(meta.answer)
      : undefined;

    const preserved =
      geomMatch && geomMatch.answer === meta.answer
        ? geomMatch
        : ansMatch || geomMatch;

    const sameAnswer = preserved && preserved.answer === meta.answer;

    return {
      id: `slot_${meta.direction}_${meta.row}_${meta.col}`,
      number: meta.number,
      direction: meta.direction,
      row: meta.row,
      col: meta.col,
      length: meta.length,
      answer: meta.answer,
      userNote: sameAnswer ? preserved.userNote : '',
      clue: sameAnswer ? preserved.clue : '',
      hint: sameAnswer ? preserved.hint : '',
      category: sameAnswer ? preserved.category : defaultCategory,
      difficulty: sameAnswer ? preserved.difficulty : 'Orta',
      status: sameAnswer
        ? preserved.status
        : ('taslak' as EntryStatus),
      isCustomWord: customSet.has(meta.answer),
      auditStatus: sameAnswer ? preserved.auditStatus : undefined,
      auditNote: sameAnswer ? preserved.auditNote : undefined,
      suggestedClue: sameAnswer ? preserved.suggestedClue : undefined,
    };
  });
}

function shuffleArray<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeRng(seed: number): () => number {
  let state = (seed % 2147483647) || 1;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/**
 * Fast forward-checking MRV CSP backtracking solver for 12x12 grids.
 * Preserves black cells and existing user letters, places priorityWords first,
 * and fills remaining white cells with non-duplicate Turkish words.
 */
export function fillGrid12x12(
  inputGrid: (string | null)[][],
  priorityWords: string[] = [],
  seed = 1,
  timeBudgetMs = 650,
  allowRetry = true,
  strictPriority = false,
  preferredWords: string[] = []
): {
  success: boolean;
  grid: (string | null)[][];
  placedCustomWords: string[];
  unplacedCustomWords: string[];
} {
  const startTime = Date.now();
  const grid: (string | null)[][] = inputGrid.map((r) => [...r]);
  const { extracted } = extractCellNumbersAndSlots(grid);

  if (extracted.length === 0) {
    return {
      success: false,
      grid,
      placedCustomWords: [],
      unplacedCustomWords: priorityWords,
    };
  }

  const rng = makeRng(seed);

  const slots = extracted.map((s) => {
    const coords: Array<[number, number]> = [];
    for (let i = 0; i < s.length; i++) {
      coords.push(
        s.direction === 'across' ? [s.row, s.col + i] : [s.row + i, s.col]
      );
    }
    return { ...s, coords, crossingSlotIndices: [] as number[] };
  });

  // Map each cell to the slot indices covering it so forward checking only checks crossing slots
  const cellToSlots = new Map<string, number[]>();
  slots.forEach((s, idx) => {
    for (const [r, c] of s.coords) {
      const k = `${r},${c}`;
      const list = cellToSlots.get(k) ?? [];
      list.push(idx);
      cellToSlots.set(k, list);
    }
  });
  slots.forEach((s, idx) => {
    const cross = new Set<number>();
    for (const [r, c] of s.coords) {
      for (const other of cellToSlots.get(`${r},${c}`) ?? []) {
        if (other !== idx) cross.add(other);
      }
    }
    s.crossingSlotIndices = Array.from(cross);
  });

  const cleanPriority = Array.from(
    new Set(
      priorityWords
        .map((w) => stripForGrid(w))
        .filter((w) => w.length >= 2 && w.length <= 12)
    )
  );

  const placedCustomWords: string[] = [];
  const unplacedCustomWords: string[] = [];
  const usedWords = new Set<string>();

  for (const s of slots) {
    let full = true;
    let word = '';
    for (const [r, c] of s.coords) {
      const ch = grid[r][c] || '';
      if (!ch) full = false;
      word += ch;
    }
    if (full && word.length === s.length) {
      usedWords.add(word);
    }
  }

  const cleanPreferred = Array.from(
    new Set(
      preferredWords
        .map((w) => stripForGrid(w))
        .filter((w) => w.length >= 2 && w.length <= 12)
    )
  );
  const preferredSet = new Set(cleanPreferred);

  const scoreWord = (w: string): number => {
    let total = 0;
    for (let i = 0; i < w.length; i++) {
      total += CHAR_FREQ[w[i]] || 1;
    }
    const base = total / w.length;
    return preferredSet.has(w) ? base * 10 + 10000 : base;
  };

  const poolByLen = new Map<number, string[]>();
  const validSetByLen = new Map<number, Set<string>>();
  const posIndexByLen = new Map<number, Array<Map<string, string[]>>>();
  const neededLengths = new Set(slots.map((s) => s.length));
  for (const len of neededLengths) {
    const base = getWordsByLength(len);
    const extras = [...cleanPriority, ...cleanPreferred].filter(
      (w) => w.length === len
    );
    const unique = Array.from(new Set([...extras, ...base]));
    validSetByLen.set(len, new Set(unique));
    // Sort by common-letter friendliness with mild seeded jitter for variety
    const scored = unique.map((w) => ({
      w,
      score: scoreWord(w) * (0.85 + rng() * 0.3),
    }));
    scored.sort((a, b) => b.score - a.score);
    const ordered = scored.map((x) => x.w);
    poolByLen.set(len, ordered);

    const posMaps: Array<Map<string, string[]>> = Array.from(
      { length: len },
      () => new Map<string, string[]>()
    );
    for (let wIdx = 0; wIdx < ordered.length; wIdx++) {
      const w = ordered[wIdx];
      for (let i = 0; i < len; i++) {
        const ch = w[i];
        let bucket = posMaps[i].get(ch);
        if (!bucket) {
          bucket = [];
          posMaps[i].set(ch, bucket);
        }
        bucket.push(w);
      }
    }
    posIndexByLen.set(len, posMaps);
  }

  const pickSearchPool = (slotIdx: number): string[] => {
    const s = slots[slotIdx];
    const posMaps = posIndexByLen.get(s.length);
    if (!posMaps) return [];

    let bestBucket: string[] | null = null;
    for (let i = 0; i < s.length; i++) {
      const [r, c] = s.coords[i];
      const cell = grid[r][c];
      if (cell) {
        const bucket = posMaps[i].get(cell);
        if (!bucket || bucket.length === 0) return [];
        if (!bestBucket || bucket.length < bestBucket.length) {
          bestBucket = bucket;
        }
      }
    }
    return bestBucket ?? (poolByLen.get(s.length) ?? []);
  };

  const getCandidates = (slotIdx: number, cap = Infinity): string[] => {
    const s = slots[slotIdx];
    const pool = pickSearchPool(slotIdx);
    const results: string[] = [];
    for (let p = 0; p < pool.length; p++) {
      const w = pool[p];
      if (usedWords.has(w)) continue;
      let match = true;
      for (let i = 0; i < s.length; i++) {
        const [r, c] = s.coords[i];
        const cell = grid[r][c];
        if (cell && cell !== w[i]) {
          match = false;
          break;
        }
      }
      if (match) {
        results.push(w);
        if (results.length >= cap) break;
      }
    }
    return results;
  };

  const hasAnyCandidate = (slotIdx: number): boolean => {
    const s = slots[slotIdx];
    const pool = pickSearchPool(slotIdx);
    for (let p = 0; p < pool.length; p++) {
      const w = pool[p];
      if (usedWords.has(w)) continue;
      let match = true;
      for (let i = 0; i < s.length; i++) {
        const [r, c] = s.coords[i];
        const cell = grid[r][c];
        if (cell && cell !== w[i]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
    return false;
  };

  const isSlotComplete = (slotIdx: number): boolean => {
    for (const [r, c] of slots[slotIdx].coords) {
      if (!grid[r][c]) return false;
    }
    return true;
  };

  // Place priorityWords into slots that intersect cleanly and keep crossing slots viable
  for (const pw of cleanPriority) {
    if (usedWords.has(pw)) {
      placedCustomWords.push(pw);
      continue;
    }
    let bestSlot: (typeof slots)[number] | null = null;
    let bestSlotScore = -Infinity;

    for (const s of slots) {
      if (s.length !== pw.length) continue;
      let fits = true;
      let intersections = 0;
      for (let i = 0; i < pw.length; i++) {
        const [r, c] = s.coords[i];
        const cur = grid[r][c];
        if (cur) {
          if (cur !== pw[i]) {
            fits = false;
            break;
          }
          intersections++;
        }
      }
      if (!fits) continue;

      const prevLetters = s.coords.map(([r, c]) => grid[r][c] || '');
      for (let i = 0; i < pw.length; i++) {
        const [r, c] = s.coords[i];
        grid[r][c] = pw[i];
      }

      let viable = true;
      let minCrossCands = 10;
      for (const ci of s.crossingSlotIndices) {
        if (isSlotComplete(ci)) {
          let cw = '';
          for (const [cr, cc] of slots[ci].coords) cw += grid[cr][cc];
          const vs = validSetByLen.get(slots[ci].length);
          if (usedWords.has(cw) || (vs && !vs.has(cw))) {
            viable = false;
            break;
          }
        } else {
          const cc = getCandidates(ci, 6).length;
          if (cc < 3) {
            viable = false;
            break;
          }
          if (cc < minCrossCands) minCrossCands = cc;
        }
      }

      for (let i = 0; i < pw.length; i++) {
        const [r, c] = s.coords[i];
        grid[r][c] = prevLetters[i];
      }

      if (viable) {
        const score = intersections * 120 + minCrossCands * 6 + rng() * 15;
        if (score > bestSlotScore) {
          bestSlotScore = score;
          bestSlot = s;
        }
      }
    }

    if (bestSlot) {
      for (let i = 0; i < pw.length; i++) {
        const [r, c] = bestSlot.coords[i];
        grid[r][c] = pw[i];
      }
      usedWords.add(pw);
      placedCustomWords.push(pw);
    } else {
      unplacedCustomWords.push(pw);
    }
  }

  let steps = 0;
  let timedOut = false;

  const backtrack = (): boolean => {
    if (timedOut) return false;
    steps++;
    if ((steps & 7) === 0 && Date.now() - startTime > timeBudgetMs) {
      timedOut = true;
      return false;
    }

    let bestIdx = -1;
    let bestCands: string[] = [];
    let bestCount = Infinity;
    let fallbackEmptyIdx = -1;
    let fallbackEmptyScore = Infinity;

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      let hasFixed = false;
      let complete = true;
      for (let j = 0; j < s.coords.length; j++) {
        const [r, c] = s.coords[j];
        if (grid[r][c]) hasFixed = true;
        else complete = false;
      }
      if (complete) continue;

      if (!hasFixed && s.length >= 3 && s.length <= 8) {
        const est = (poolByLen.get(s.length)?.length ?? 0) - s.crossingSlotIndices.length * 2;
        if (est < fallbackEmptyScore) {
          fallbackEmptyScore = est;
          fallbackEmptyIdx = i;
        }
        continue;
      }

      const cands = getCandidates(i, 60);
      if (cands.length === 0) return false;
      if (cands.length < bestCount) {
        bestCount = cands.length;
        bestIdx = i;
        bestCands = cands;
        if (bestCount === 1) break;
      }
    }

    if (bestIdx === -1) {
      if (fallbackEmptyIdx === -1) return true;
      bestIdx = fallbackEmptyIdx;
      bestCands = getCandidates(bestIdx, 60);
      if (bestCands.length === 0) return false;
    }

    const slot = slots[bestIdx];
    const limit = Math.min(bestCands.length, 30);

    for (let k = 0; k < limit; k++) {
      if (timedOut) break;
      const candidate = bestCands[k];
      const crossWasComplete = slot.crossingSlotIndices.map((ci) =>
        isSlotComplete(ci)
      );
      const prevLetters: string[] = [];
      for (let i = 0; i < slot.length; i++) {
        const [r, c] = slot.coords[i];
        prevLetters.push(grid[r][c] || '');
        grid[r][c] = candidate[i];
      }
      usedWords.add(candidate);

      // Forward check crossing slots immediately (including slots newly completed by this move)
      let forwardOk = true;
      const newlyCompletedWords: string[] = [];
      for (let cPos = 0; cPos < slot.crossingSlotIndices.length; cPos++) {
        const crossIdx = slot.crossingSlotIndices[cPos];
        if (crossWasComplete[cPos]) continue;
        if (isSlotComplete(crossIdx)) {
          let cw = '';
          for (const [cr, cc] of slots[crossIdx].coords) {
            cw += grid[cr][cc];
          }
          const validSet = validSetByLen.get(slots[crossIdx].length);
          if (
            usedWords.has(cw) ||
            newlyCompletedWords.includes(cw) ||
            (validSet && !validSet.has(cw))
          ) {
            forwardOk = false;
            break;
          }
          newlyCompletedWords.push(cw);
        } else if (!hasAnyCandidate(crossIdx)) {
          forwardOk = false;
          break;
        }
      }

      if (forwardOk) {
        for (const cw of newlyCompletedWords) usedWords.add(cw);
        if (backtrack()) return true;
        for (const cw of newlyCompletedWords) usedWords.delete(cw);
      }

      usedWords.delete(candidate);
      for (let i = 0; i < slot.length; i++) {
        const [r, c] = slot.coords[i];
        grid[r][c] = prevLetters[i];
      }
    }

    return false;
  };

  const solved = backtrack();

  if (!solved && allowRetry) {
    const subBudget = Math.max(110, Math.min(180, timeBudgetMs));
    const offsets = [17, 43, 79, 113];
    for (let i = 0; i < offsets.length; i++) {
      const attempt = fillGrid12x12(
        inputGrid,
        priorityWords,
        seed + offsets[i],
        subBudget,
        false,
        strictPriority,
        preferredWords
      );
      if (attempt.success) return attempt;
    }
    if (priorityWords.length > 0 && !strictPriority) {
      const combinedPreferred = Array.from(
        new Set([...cleanPriority, ...cleanPreferred])
      );
      for (const offset of [151, 197]) {
        const fallback = fillGrid12x12(
          inputGrid,
          [],
          seed + offset,
          subBudget,
          false,
          false,
          combinedPreferred
        );
        if (fallback.success) return fallback;
      }
    }
  }

  let finalPlaced = placedCustomWords;
  let finalUnplaced = unplacedCustomWords;
  if (solved && cleanPriority.length > 0) {
    const finalSlots = extractCellNumbersAndSlots(grid).extracted;
    const finalWordSet = new Set(
      finalSlots.filter((s) => s.isComplete).map((s) => s.answer)
    );
    finalPlaced = cleanPriority.filter((w) => finalWordSet.has(w));
    finalUnplaced = cleanPriority.filter((w) => !finalWordSet.has(w));
  }

  return {
    success: solved,
    grid: solved ? grid : inputGrid,
    placedCustomWords: finalPlaced,
    unplacedCustomWords: finalUnplaced,
  };
}

let seedSequence = 1;

export function createFreshSeed(): number {
  seedSequence = (seedSequence + 7919) % 1000000;
  const randPart = Math.floor(Math.random() * 100000000);
  const timePart = Date.now() % 100000000;
  return ((timePart ^ randPart ^ seedSequence) % 2147483645) + 1;
}

interface LayoutEval {
  hard: number;
  soft: number;
  badBlacks: number[];
  longRunCells: number[];
}

function evaluateHumanLayout(isBlack: boolean[][]): LayoutEval {
  let hard = 0;
  let soft = 0;
  const badBlacksSet = new Set<number>();
  const longRunCellsSet = new Set<number>();

  // 1. Forbid 2x2 solid black blocks
  for (let r = 0; r < GRID_SIZE - 1; r++) {
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      if (
        isBlack[r][c] &&
        isBlack[r + 1][c] &&
        isBlack[r][c + 1] &&
        isBlack[r + 1][c + 1]
      ) {
        hard += 300;
        badBlacksSet.add(r * GRID_SIZE + c);
        badBlacksSet.add((r + 1) * GRID_SIZE + c);
        badBlacksSet.add(r * GRID_SIZE + c + 1);
        badBlacksSet.add((r + 1) * GRID_SIZE + c + 1);
      }
    }
  }

  let twoRuns = 0;
  let sixRuns = 0;

  // 2. Horizontal run constraints
  for (let r = 0; r < GRID_SIZE; r++) {
    let rb = 0;
    let c = 0;
    while (c < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = c;
        while (c < GRID_SIZE && isBlack[r][c]) {
          rb++;
          c++;
        }
        if (c - bs > 2) {
          hard += 250 * (c - bs - 2);
          for (let k = bs; k < c; k++) badBlacksSet.add(r * GRID_SIZE + k);
        }
      } else {
        const ws = c;
        while (c < GRID_SIZE && !isBlack[r][c]) c++;
        const len = c - ws;
        if (len === 1) {
          hard += 600;
          if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
          if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
        } else if (len === 2) {
          twoRuns++;
        } else if (len === 6) {
          sixRuns++;
        } else if (len >= 7) {
          hard += 180 * (len - 6);
          for (let k = ws + 2; k <= c - 3; k++) {
            longRunCellsSet.add(r * GRID_SIZE + k);
          }
        }
      }
    }
    if (rb === 0) soft += 25;
    if (rb > 3) soft += 30 * (rb - 3);
  }

  // 3. Vertical run constraints
  for (let c = 0; c < GRID_SIZE; c++) {
    let cb = 0;
    let r = 0;
    while (r < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = r;
        while (r < GRID_SIZE && isBlack[r][c]) {
          cb++;
          r++;
        }
        if (r - bs > 2) {
          hard += 250 * (r - bs - 2);
          for (let k = bs; k < r; k++) badBlacksSet.add(k * GRID_SIZE + c);
        }
      } else {
        const ws = r;
        while (r < GRID_SIZE && !isBlack[r][c]) r++;
        const len = r - ws;
        if (len === 1) {
          hard += 600;
          if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
          if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
        } else if (len === 2) {
          twoRuns++;
        } else if (len === 6) {
          sixRuns++;
        } else if (len >= 7) {
          hard += 180 * (len - 6);
          for (let k = ws + 2; k <= r - 3; k++) {
            longRunCellsSet.add(k * GRID_SIZE + c);
          }
        }
      }
    }
    if (cb === 0) soft += 25;
    if (cb > 3) soft += 30 * (cb - 3);
  }

  // Encourage rich 3-6 letter words and crisp scattered single blacks
  if (twoRuns > 8) soft += 25 * (twoRuns - 8);
  soft += Math.max(0, twoRuns - 4) * 4;
  soft += Math.max(0, sixRuns - 10) * 3;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) continue;
      if (r < GRID_SIZE - 1 && isBlack[r + 1][c]) soft += 6;
      if (c < GRID_SIZE - 1 && isBlack[r][c + 1]) soft += 6;
    }
  }

  // 4. White-cell connectivity
  let whiteCount = 0;
  let startR = -1;
  let startC = -1;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) {
        whiteCount++;
        if (startR === -1) {
          startR = r;
          startC = c;
        }
      }
    }
  }
  if (startR !== -1) {
    const seen = new Uint8Array(GRID_SIZE * GRID_SIZE);
    const q = [startR * GRID_SIZE + startC];
    seen[q[0]] = 1;
    let visited = 0;
    while (q.length > 0) {
      const idx = q.pop()!;
      visited++;
      const r = (idx / GRID_SIZE) | 0;
      const c = idx % GRID_SIZE;
      if (r > 0 && !isBlack[r - 1][c]) {
        const ni = (r - 1) * GRID_SIZE + c;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (r < GRID_SIZE - 1 && !isBlack[r + 1][c]) {
        const ni = (r + 1) * GRID_SIZE + c;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (c > 0 && !isBlack[r][c - 1]) {
        const ni = r * GRID_SIZE + c - 1;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (c < GRID_SIZE - 1 && !isBlack[r][c + 1]) {
        const ni = r * GRID_SIZE + c + 1;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
    }
    if (visited !== whiteCount) {
      hard += 500 + (whiteCount - visited) * 40;
    }
  }

  return {
    hard,
    soft,
    badBlacks: Array.from(badBlacksSet),
    longRunCells: Array.from(longRunCellsSet),
  };
}

/**
 * Generates an organic, non-templated, human-like 12x12 black-cell layout
 * from scratch on every call: 22-30 black cells, zero 1-letter stubs,
 * zero 2x2 black blocks, fully connected white region, and natural 2-6 letter word runs.
 */
export function generateRandomHumanLayout12x12(
  seed?: number
): (string | null)[][] {
  const rng = makeRng(seed ?? createFreshSeed());
  let bestGrid: (string | null)[][] | null = null;
  let bestScore = Infinity;
  let validRestarts = 0;

  for (let restart = 0; restart < 28; restart++) {
    const numBlacks =
      restart < 20
        ? 22 + Math.floor(rng() * 9) // 22..30 natural newspaper density
        : 25 + Math.floor(rng() * 6); // 25..30 fallback density
    const cells = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }

    const blacks = cells.slice(0, numBlacks);
    const whites = cells.slice(numBlacks);
    const isBlack = Array.from({ length: GRID_SIZE }, () =>
      Array<boolean>(GRID_SIZE).fill(false)
    );
    for (const idx of blacks) {
      isBlack[(idx / GRID_SIZE) | 0][idx % GRID_SIZE] = true;
    }

    let cur = evaluateHumanLayout(isBlack);
    let curTotal = cur.hard + cur.soft;

    for (let step = 0; step < 1400; step++) {
      if (cur.hard === 0 && cur.soft <= 32) break;

      let bi = Math.floor(rng() * blacks.length);
      if (cur.badBlacks.length > 0 && rng() < 0.7) {
        const targetB =
          cur.badBlacks[Math.floor(rng() * cur.badBlacks.length)];
        const foundBi = blacks.indexOf(targetB);
        if (foundBi !== -1) bi = foundBi;
      }

      let wi = Math.floor(rng() * whites.length);
      if (cur.longRunCells.length > 0 && rng() < 0.7) {
        const targetW =
          cur.longRunCells[Math.floor(rng() * cur.longRunCells.length)];
        const foundWi = whites.indexOf(targetW);
        if (foundWi !== -1) wi = foundWi;
      }

      const bPos = blacks[bi];
      const wPos = whites[wi];
      const br = (bPos / GRID_SIZE) | 0;
      const bc = bPos % GRID_SIZE;
      const wr = (wPos / GRID_SIZE) | 0;
      const wc = wPos % GRID_SIZE;

      isBlack[br][bc] = false;
      isBlack[wr][wc] = true;

      const nxt = evaluateHumanLayout(isBlack);
      const nxtTotal = nxt.hard + nxt.soft;
      const temp = step < 450 ? 22 : step < 950 ? 6 : 1.5;

      if (
        nxtTotal <= curTotal ||
        rng() < Math.exp((curTotal - nxtTotal) / temp)
      ) {
        cur = nxt;
        curTotal = nxtTotal;
        blacks[bi] = wPos;
        whites[wi] = bPos;
      } else {
        isBlack[br][bc] = true;
        isBlack[wr][wc] = false;
      }
    }

    if (cur.hard === 0) {
      validRestarts++;
      const candidate = isBlack.map((row) => row.map((b) => (b ? null : '')));
      if (cur.soft <= 36 || validRestarts >= 3) {
        return candidate;
      }
      if (curTotal < bestScore) {
        bestScore = curTotal;
        bestGrid = candidate;
      }
    }
  }

  if (bestGrid) return bestGrid;
  // Emergency fallback (should practically never be reached)
  return createGridFromTemplate(Math.floor(rng() * TEMPLATES_12X12.length));
}

export interface ParsedUserWordsResult {
  validWords: string[];
  cluesByWord: Record<string, string>;
  ignoredTokens: Array<{ token: string; reason: 'too_short' | 'too_long' }>;
}

/**
 * Parses user-provided word lists (comma, semicolon, space, or newline separated)
 * and optional "KELİME: soru" lines into normalized 2-12 letter Turkish grid words.
 */
export function parseUserWordsInput(rawText: string): ParsedUserWordsResult {
  const validWords: string[] = [];
  const seen = new Set<string>();
  const cluesByWord: Record<string, string> = {};
  const ignoredTokens: Array<{ token: string; reason: 'too_short' | 'too_long' }> = [];

  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) continue;

    const colonIdx = trimmedLine.indexOf(':');
    if (colonIdx > 0) {
      const left = trimmedLine.slice(0, colonIdx).trim();
      const right = trimmedLine.slice(colonIdx + 1).trim();
      if (left && !/[,;\s]/.test(left)) {
        const cleaned = stripForGrid(left);
        if (cleaned.length >= 2 && cleaned.length <= GRID_SIZE) {
          if (!seen.has(cleaned)) {
            seen.add(cleaned);
            validWords.push(cleaned);
          }
          if (right && !cluesByWord[cleaned]) {
            cluesByWord[cleaned] = right;
          }
        } else if (cleaned.length === 1) {
          ignoredTokens.push({ token: left, reason: 'too_short' });
        } else if (cleaned.length > GRID_SIZE) {
          ignoredTokens.push({ token: left, reason: 'too_long' });
        }
        continue;
      }
    }

    const tokens = trimmedLine.split(/[,;\s]+/);
    for (const tok of tokens) {
      const t = tok.trim();
      if (!t) continue;
      const cleaned = stripForGrid(t);
      if (cleaned.length >= 2 && cleaned.length <= GRID_SIZE) {
        if (!seen.has(cleaned)) {
          seen.add(cleaned);
          validWords.push(cleaned);
        }
      } else if (cleaned.length === 1) {
        ignoredTokens.push({ token: t, reason: 'too_short' });
      } else if (cleaned.length > GRID_SIZE) {
        ignoredTokens.push({ token: t, reason: 'too_long' });
      }
    }
  }

  return { validWords, cluesByWord, ignoredTokens };
}

interface UserWordScaffold {
  letters: string[][];
  lockedBlack: boolean[][];
  placedWords: string[];
  unplacedWords: string[];
  blackCount: number;
  crossings: number;
  score: number;
  signature: string;
}

function buildUserWordScaffolds(
  words: string[],
  baseSeed: number,
  maxScaffolds = 6,
  countPatternMatches?: (pattern: string) => number
): UserWordScaffold[] {
  if (words.length === 0) return [];

  // Precompute shared-letter frequency across the user's word list
  const charCount: Record<string, number> = {};
  for (const w of words) {
    const uniq = new Set(w.split(''));
    for (const ch of uniq) {
      charCount[ch] = (charCount[ch] || 0) + 1;
    }
  }
  const wordConnectivity = new Map<string, number>();
  for (const w of words) {
    let score = 0;
    for (const ch of w) {
      score += Math.max(0, (charCount[ch] || 1) - 1);
    }
    wordConnectivity.set(w, score);
  }

  const candidatesBySig = new Map<string, UserWordScaffold>();

  for (let trial = 0; trial < 28; trial++) {
    const rng = makeRng(baseSeed + trial * 4099);

    const ordered = [...words]
      .map((w) => ({
        w,
        weight:
          w.length * 10 +
          (wordConnectivity.get(w) || 0) * 4 +
          (trial === 0 ? 0 : rng() * 24),
      }))
      .sort((a, b) => b.weight - a.weight)
      .map((x) => x.w);

    const letters: string[][] = Array.from({ length: GRID_SIZE }, () =>
      Array<string>(GRID_SIZE).fill('')
    );
    const lockedBlack: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
      Array<boolean>(GRID_SIZE).fill(false)
    );
    const hasH: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
      Array<boolean>(GRID_SIZE).fill(false)
    );
    const hasV: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
      Array<boolean>(GRID_SIZE).fill(false)
    );

    let blackCount = 0;
    let totalCrossings = 0;
    const placedWords: string[] = [];
    const placedSet = new Set<string>();

    const wouldTrapBlackCluster = (caps: Array<[number, number]>): boolean => {
      if (caps.length === 0) return false;
      for (const [cr, cc] of caps) {
        lockedBlack[cr][cc] = true;
      }

      let bad = false;
      for (const [cr, cc] of caps) {
        // Check 2x2 black blocks touching (cr, cc)
        for (let dr = -1; dr <= 0 && !bad; dr++) {
          for (let dc = -1; dc <= 0 && !bad; dc++) {
            const r0 = cr + dr;
            const c0 = cc + dc;
            if (r0 < 0 || r0 >= GRID_SIZE - 1 || c0 < 0 || c0 >= GRID_SIZE - 1) {
              continue;
            }
            if (
              lockedBlack[r0][c0] &&
              lockedBlack[r0 + 1][c0] &&
              lockedBlack[r0][c0 + 1] &&
              lockedBlack[r0 + 1][c0 + 1]
            ) {
              bad = true;
            }
          }
        }
        if (bad) break;

        // Check horizontal & vertical black runs > 2
        let hRun = 1;
        for (let c = cc - 1; c >= 0 && lockedBlack[cr][c]; c--) hRun++;
        for (let c = cc + 1; c < GRID_SIZE && lockedBlack[cr][c]; c++) hRun++;
        if (hRun > 2) {
          bad = true;
          break;
        }
        let vRun = 1;
        for (let r = cr - 1; r >= 0 && lockedBlack[r][cc]; r--) vRun++;
        for (let r = cr + 1; r < GRID_SIZE && lockedBlack[r][cc]; r++) vRun++;
        if (vRun > 2) {
          bad = true;
          break;
        }

        // Avoid creating adjacent black pairs or 1-letter white gaps between locked blacks
        for (const [dr, dc] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
          if (lockedBlack[nr][nc]) {
            // Keep locked blacks separated unless at border (prevents trapped corners)
            const atEdge =
              cr === 0 ||
              cr === GRID_SIZE - 1 ||
              cc === 0 ||
              cc === GRID_SIZE - 1 ||
              nr === 0 ||
              nr === GRID_SIZE - 1 ||
              nc === 0 ||
              nc === GRID_SIZE - 1;
            if (!atEdge) {
              bad = true;
              break;
            }
          } else {
            const hasWhiteH =
              (nc > 0 && !lockedBlack[nr][nc - 1]) ||
              (nc < GRID_SIZE - 1 && !lockedBlack[nr][nc + 1]);
            const hasWhiteV =
              (nr > 0 && !lockedBlack[nr - 1][nc]) ||
              (nr < GRID_SIZE - 1 && !lockedBlack[nr + 1][nc]);
            if (!hasWhiteH && !hasWhiteV) {
              bad = true;
              break;
            }
            // Also avoid trapping an empty white cell between two locked blacks along one axis
            const n2r = nr + dr;
            const n2c = nc + dc;
            if (
              letters[nr][nc] === '' &&
              (n2r < 0 ||
                n2r >= GRID_SIZE ||
                n2c < 0 ||
                n2c >= GRID_SIZE ||
                lockedBlack[n2r][n2c])
            ) {
              bad = true;
              break;
            }
          }
        }
        if (bad) break;
      }

      for (const [cr, cc] of caps) {
        lockedBlack[cr][cc] = false;
      }
      return bad;
    };

    const tryPlaceWord = (
      word: string,
      requireIntersection: boolean
    ): boolean => {
      const L = word.length;
      let best: {
        r: number;
        c: number;
        dir: CrosswordDirection;
        crossings: number;
        caps: Array<[number, number]>;
        score: number;
      } | null = null;

      const dirs: CrosswordDirection[] =
        rng() < 0.5 ? ['across', 'down'] : ['down', 'across'];

      for (const dir of dirs) {
        const dr = dir === 'down' ? 1 : 0;
        const dc = dir === 'across' ? 1 : 0;
        const maxR = dir === 'down' ? GRID_SIZE - L : GRID_SIZE - 1;
        const maxC = dir === 'across' ? GRID_SIZE - L : GRID_SIZE - 1;

        for (let r = 0; r <= maxR; r++) {
          for (let c = 0; c <= maxC; c++) {
            // Start & end boundary caps
            const br = r - dr;
            const bc = c - dc;
            if (br >= 0 && bc >= 0 && letters[br][bc] !== '') continue;

            const ar = r + L * dr;
            const ac = c + L * dc;
            if (ar < GRID_SIZE && ac < GRID_SIZE && letters[ar][ac] !== '') {
              continue;
            }

            let valid = true;
            let crossings = 0;
            let tightCorridorCount = 0;
            for (let i = 0; i < L; i++) {
              const rr = r + i * dr;
              const cc = c + i * dc;
              if (lockedBlack[rr][cc]) {
                valid = false;
                break;
              }
              if (dir === 'across' && hasH[rr][cc]) {
                valid = false;
                break;
              }
              if (dir === 'down' && hasV[rr][cc]) {
                valid = false;
                break;
              }

              const existing = letters[rr][cc];
              if (existing !== '') {
                if (existing !== word[i]) {
                  valid = false;
                  break;
                }
                crossings++;
              } else {
                // Prevent parallel uncrossed side-by-side touching
                const p1r = rr - dc;
                const p1c = cc - dr;
                if (
                  p1r >= 0 &&
                  p1c >= 0 &&
                  p1r < GRID_SIZE &&
                  p1c < GRID_SIZE &&
                  letters[p1r][p1c] !== ''
                ) {
                  valid = false;
                  break;
                }
                const p2r = rr + dc;
                const p2c = cc + dr;
                if (
                  p2r >= 0 &&
                  p2c >= 0 &&
                  p2r < GRID_SIZE &&
                  p2c < GRID_SIZE &&
                  letters[p2r][p2c] !== ''
                ) {
                  valid = false;
                  break;
                }
                // Prevent impossible 1-cell empty corridors between two parallel words
                const p1r2 = rr - 2 * dc;
                const p1c2 = cc - 2 * dr;
                if (
                  p1r2 >= 0 &&
                  p1c2 >= 0 &&
                  p1r2 < GRID_SIZE &&
                  p1c2 < GRID_SIZE &&
                  letters[p1r2][p1c2] !== ''
                ) {
                  if (countPatternMatches) {
                    const pat = letters[p1r2][p1c2] + '_' + word[i];
                    const revPat = word[i] + '_' + letters[p1r2][p1c2];
                    const m = dir === 'across' ? countPatternMatches(pat) : countPatternMatches(pat);
                    const mRev = countPatternMatches(revPat);
                    if (Math.max(m, mRev) < 2) {
                      valid = false;
                      break;
                    }
                  }
                  tightCorridorCount++;
                }
                const p2r2 = rr + 2 * dc;
                const p2c2 = cc + 2 * dr;
                if (
                  p2r2 >= 0 &&
                  p2c2 >= 0 &&
                  p2r2 < GRID_SIZE &&
                  p2c2 < GRID_SIZE &&
                  letters[p2r2][p2c2] !== ''
                ) {
                  if (countPatternMatches) {
                    const pat = word[i] + '_' + letters[p2r2][p2c2];
                    const revPat = letters[p2r2][p2c2] + '_' + word[i];
                    if (Math.max(countPatternMatches(pat), countPatternMatches(revPat)) < 2) {
                      valid = false;
                      break;
                    }
                  }
                  tightCorridorCount++;
                }
              }
            }
            if (!valid) continue;
            if (requireIntersection && crossings === 0) continue;

            const caps: Array<[number, number]> = [];
            if (br >= 0 && bc >= 0 && !lockedBlack[br][bc]) caps.push([br, bc]);
            if (
              ar < GRID_SIZE &&
              ac < GRID_SIZE &&
              !lockedBlack[ar][ac] &&
              (ar !== br || ac !== bc)
            ) {
              caps.push([ar, ac]);
            }

            if (blackCount + caps.length > 20) continue;
            if (wouldTrapBlackCluster(caps)) continue;

            const midR = r + ((L - 1) * dr) / 2;
            const midC = c + ((L - 1) * dc) / 2;
            const centerDist = Math.abs(midR - 5.5) + Math.abs(midC - 5.5);
            // Slightly discourage placing tricky Turkish letters like Ğ/J/V right on row/col 0 or 11
            let edgePenalty = 0;
            for (let i = 0; i < L; i++) {
              const rr = r + i * dr;
              const cc = c + i * dc;
              if (
                (rr === 0 || rr === GRID_SIZE - 1 || cc === 0 || cc === GRID_SIZE - 1) &&
                (word[i] === 'Ğ' || word[i] === 'J' || word[i] === 'Ö' || word[i] === 'Ü')
              ) {
                edgePenalty += 12;
              }
            }

            const score =
              crossings * 140 -
              centerDist * 5 -
              caps.length * 18 -
              tightCorridorCount * 65 -
              edgePenalty +
              rng() * 14;

            if (!best || score > best.score) {
              best = { r, c, dir, crossings, caps, score };
            }
          }
        }
      }

      if (!best) return false;

      const dr = best.dir === 'down' ? 1 : 0;
      const dc = best.dir === 'across' ? 1 : 0;
      for (let i = 0; i < L; i++) {
        const rr = best.r + i * dr;
        const cc = best.c + i * dc;
        letters[rr][cc] = word[i];
        if (best.dir === 'across') hasH[rr][cc] = true;
        else hasV[rr][cc] = true;
      }
      for (const [cr, cc] of best.caps) {
        lockedBlack[cr][cc] = true;
        blackCount++;
      }
      totalCrossings += best.crossings;
      placedWords.push(word);
      placedSet.add(word);
      return true;
    };

    // Place anchor word first near center
    tryPlaceWord(ordered[0], false);

    // Iteratively place intersecting user words (multiple passes catch newly enabled crossings)
    let madeProgress = true;
    while (madeProgress) {
      madeProgress = false;
      for (const w of ordered) {
        if (placedSet.has(w)) continue;
        if (tryPlaceWord(w, true)) {
          madeProgress = true;
        }
      }
    }

    // Place any remaining disjoint words if room permits
    for (const w of ordered) {
      if (placedSet.has(w)) continue;
      tryPlaceWord(w, false);
    }

    const unplacedWords = words.filter((w) => !placedSet.has(w));
    const sig = letters.map((row) => row.join(',')).join('|');
    const scaffoldScore =
      placedWords.length * 1000 + totalCrossings * 65 - blackCount * 6;

    const existing = candidatesBySig.get(sig);
    if (!existing || scaffoldScore > existing.score) {
      candidatesBySig.set(sig, {
        letters: letters.map((r) => [...r]),
        lockedBlack: lockedBlack.map((r) => [...r]),
        placedWords,
        unplacedWords,
        blackCount,
        crossings: totalCrossings,
        score: scaffoldScore,
        signature: sig,
      });
    }
  }

  return Array.from(candidatesBySig.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxScaffolds);
}

function makePatternCounter(extraWords: string[]) {
  const cache = new Map<string, number>();
  const extrasByLen = new Map<number, string[]>();
  for (const ew of extraWords) {
    const arr = extrasByLen.get(ew.length) ?? [];
    arr.push(ew);
    extrasByLen.set(ew.length, arr);
  }

  return (pattern: string): number => {
    const cached = cache.get(pattern);
    if (cached !== undefined) return cached;

    const len = pattern.length;
    const base = getWordsByLength(len);
    const extras = extrasByLen.get(len);
    let count = 0;

    const countInList = (list: string[] | undefined) => {
      if (!list || count >= 8) return;
      for (let i = 0; i < list.length; i++) {
        const w = list[i];
        let ok = true;
        for (let j = 0; j < len; j++) {
          const pch = pattern[j];
          if (pch !== '_' && pch !== w[j]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          count++;
          if (count >= 8) return;
        }
      }
    };

    countInList(extras);
    countInList(base);
    cache.set(pattern, count);
    return count;
  };
}

function evaluateScaffoldBlackLayout(
  isBlack: boolean[][],
  letters: string[][],
  countPatternMatches: (pattern: string) => number
): LayoutEval {
  let hard = 0;
  let soft = 0;
  const badBlacksSet = new Set<number>();
  const longRunCellsSet = new Set<number>();

  // 1. Forbid 2x2 solid black blocks
  for (let r = 0; r < GRID_SIZE - 1; r++) {
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      if (
        isBlack[r][c] &&
        isBlack[r + 1][c] &&
        isBlack[r][c + 1] &&
        isBlack[r + 1][c + 1]
      ) {
        hard += 300;
        badBlacksSet.add(r * GRID_SIZE + c);
        badBlacksSet.add((r + 1) * GRID_SIZE + c);
        badBlacksSet.add(r * GRID_SIZE + c + 1);
        badBlacksSet.add((r + 1) * GRID_SIZE + c + 1);
      }
    }
  }

  // 2. Forbid true 1-letter white islands
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (isBlack[r][c]) continue;
      const hasH =
        (c > 0 && !isBlack[r][c - 1]) ||
        (c < GRID_SIZE - 1 && !isBlack[r][c + 1]);
      const hasV =
        (r > 0 && !isBlack[r - 1][c]) ||
        (r < GRID_SIZE - 1 && !isBlack[r + 1][c]);
      if (!hasH && !hasV) {
        hard += 700;
        if (r > 0) badBlacksSet.add((r - 1) * GRID_SIZE + c);
        if (r < GRID_SIZE - 1) badBlacksSet.add((r + 1) * GRID_SIZE + c);
        if (c > 0) badBlacksSet.add(r * GRID_SIZE + c - 1);
        if (c < GRID_SIZE - 1) badBlacksSet.add(r * GRID_SIZE + c + 1);
      }
    }
  }

  let twoRuns = 0;
  let sixRuns = 0;

  // 3. Horizontal runs
  for (let r = 0; r < GRID_SIZE; r++) {
    let rb = 0;
    let c = 0;
    while (c < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = c;
        while (c < GRID_SIZE && isBlack[r][c]) {
          rb++;
          c++;
        }
        if (c - bs > 2) {
          hard += 250 * (c - bs - 2);
          for (let k = bs; k < c; k++) badBlacksSet.add(r * GRID_SIZE + k);
        }
      } else {
        const ws = c;
        let hasEmpty = false;
        let hasFixed = false;
        let pattern = '';
        while (c < GRID_SIZE && !isBlack[r][c]) {
          const ch = letters[r][c];
          if (ch) {
            hasFixed = true;
            pattern += ch;
          } else {
            hasEmpty = true;
            pattern += '_';
          }
          c++;
        }
        const len = c - ws;
        if (len === 1) {
          if (hasEmpty) {
            hard += 600;
            if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
            if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
          } else {
            soft += 4;
          }
        } else if (hasEmpty) {
          if (len === 2) twoRuns++;
          else if (len === 6) sixRuns++;
          else if (len === 7) {
            soft += 110;
            for (let k = ws + 2; k <= c - 3; k++) {
              if (!letters[r][k]) longRunCellsSet.add(r * GRID_SIZE + k);
            }
          } else if (len >= 8) {
            hard += 200 * (len - 7);
            for (let k = ws + 2; k <= c - 3; k++) {
              if (!letters[r][k]) longRunCellsSet.add(r * GRID_SIZE + k);
            }
          }
          if (len <= GRID_SIZE && hasFixed) {
            const matches = countPatternMatches(pattern);
            if (matches === 0) {
              hard += 500;
              if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
              if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
              for (let k = ws; k < c; k++) {
                if (!letters[r][k]) longRunCellsSet.add(r * GRID_SIZE + k);
              }
            } else if (matches === 1) {
              hard += 300;
              if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
              if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            } else if (matches === 2) {
              hard += 140;
              if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
              if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            } else if (matches < 6) {
              soft += (6 - matches) * 14;
            }
          }
        }
      }
    }
    if (rb === 0) soft += 20;
    if (rb > 3) soft += 25 * (rb - 3);
  }

  // 4. Vertical runs
  for (let c = 0; c < GRID_SIZE; c++) {
    let cb = 0;
    let r = 0;
    while (r < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = r;
        while (r < GRID_SIZE && isBlack[r][c]) {
          cb++;
          r++;
        }
        if (r - bs > 2) {
          hard += 250 * (r - bs - 2);
          for (let k = bs; k < r; k++) badBlacksSet.add(k * GRID_SIZE + c);
        }
      } else {
        const ws = r;
        let hasEmpty = false;
        let hasFixed = false;
        let pattern = '';
        while (r < GRID_SIZE && !isBlack[r][c]) {
          const ch = letters[r][c];
          if (ch) {
            hasFixed = true;
            pattern += ch;
          } else {
            hasEmpty = true;
            pattern += '_';
          }
          r++;
        }
        const len = r - ws;
        if (len === 1) {
          if (hasEmpty) {
            hard += 600;
            if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
            if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
          } else {
            soft += 4;
          }
        } else if (hasEmpty) {
          if (len === 2) twoRuns++;
          else if (len === 6) sixRuns++;
          else if (len === 7) {
            soft += 110;
            for (let k = ws + 2; k <= r - 3; k++) {
              if (!letters[k][c]) longRunCellsSet.add(k * GRID_SIZE + c);
            }
          } else if (len >= 8) {
            hard += 200 * (len - 7);
            for (let k = ws + 2; k <= r - 3; k++) {
              if (!letters[k][c]) longRunCellsSet.add(k * GRID_SIZE + c);
            }
          }
          if (len <= GRID_SIZE && hasFixed) {
            const matches = countPatternMatches(pattern);
            if (matches === 0) {
              hard += 500;
              if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
              if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
              for (let k = ws; k < r; k++) {
                if (!letters[k][c]) longRunCellsSet.add(k * GRID_SIZE + c);
              }
            } else if (matches === 1) {
              hard += 300;
              if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
              if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            } else if (matches === 2) {
              hard += 140;
              if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
              if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            } else if (matches < 6) {
              soft += (6 - matches) * 14;
            }
          }
        }
      }
    }
    if (cb === 0) soft += 20;
    if (cb > 3) soft += 25 * (cb - 3);
  }

  if (twoRuns > 8) soft += 25 * (twoRuns - 8);
  soft += Math.max(0, twoRuns - 4) * 4;
  soft += Math.max(0, sixRuns - 10) * 3;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) continue;
      if (r < GRID_SIZE - 1 && isBlack[r + 1][c]) soft += 6;
      if (c < GRID_SIZE - 1 && isBlack[r][c + 1]) soft += 6;
    }
  }

  // 5. White-cell connectivity
  let whiteCount = 0;
  let startR = -1;
  let startC = -1;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) {
        whiteCount++;
        if (startR === -1) {
          startR = r;
          startC = c;
        }
      }
    }
  }
  if (startR !== -1) {
    const seen = new Uint8Array(GRID_SIZE * GRID_SIZE);
    const q = [startR * GRID_SIZE + startC];
    seen[q[0]] = 1;
    let visited = 0;
    while (q.length > 0) {
      const idx = q.pop()!;
      visited++;
      const r = (idx / GRID_SIZE) | 0;
      const c = idx % GRID_SIZE;
      for (const [nr, nc] of [
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1],
      ]) {
        if (
          nr >= 0 &&
          nr < GRID_SIZE &&
          nc >= 0 &&
          nc < GRID_SIZE &&
          !isBlack[nr][nc]
        ) {
          const ni = nr * GRID_SIZE + nc;
          if (!seen[ni]) {
            seen[ni] = 1;
            q.push(ni);
          }
        }
      }
    }
    if (visited !== whiteCount) {
      hard += 500 + (whiteCount - visited) * 40;
    }
  }

  return {
    hard,
    soft,
    badBlacks: Array.from(badBlacksSet),
    longRunCells: Array.from(longRunCellsSet),
  };
}

const RARE_WORD_ENDINGS = new Set(['Ö', 'G', 'B', 'J', 'Ğ', 'D', 'C', 'V']);

function evaluateScaffoldGeometryFast(
  isBlack: boolean[][],
  letters: string[][]
): LayoutEval {
  let hard = 0;
  let soft = 0;
  const badBlacksSet = new Set<number>();
  const longRunCellsSet = new Set<number>();

  for (let r = 0; r < GRID_SIZE - 1; r++) {
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      if (
        isBlack[r][c] &&
        isBlack[r + 1][c] &&
        isBlack[r][c + 1] &&
        isBlack[r + 1][c + 1]
      ) {
        hard += 300;
        badBlacksSet.add(r * GRID_SIZE + c);
        badBlacksSet.add((r + 1) * GRID_SIZE + c);
        badBlacksSet.add(r * GRID_SIZE + c + 1);
        badBlacksSet.add((r + 1) * GRID_SIZE + c + 1);
      }
    }
  }

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (isBlack[r][c]) continue;
      const hasH =
        (c > 0 && !isBlack[r][c - 1]) ||
        (c < GRID_SIZE - 1 && !isBlack[r][c + 1]);
      const hasV =
        (r > 0 && !isBlack[r - 1][c]) ||
        (r < GRID_SIZE - 1 && !isBlack[r + 1][c]);
      if (!hasH && !hasV) {
        hard += 700;
        if (r > 0) badBlacksSet.add((r - 1) * GRID_SIZE + c);
        if (r < GRID_SIZE - 1) badBlacksSet.add((r + 1) * GRID_SIZE + c);
        if (c > 0) badBlacksSet.add(r * GRID_SIZE + c - 1);
        if (c < GRID_SIZE - 1) badBlacksSet.add(r * GRID_SIZE + c + 1);
      }
    }
  }

  let twoRuns = 0;
  let sixRuns = 0;

  for (let r = 0; r < GRID_SIZE; r++) {
    let rb = 0;
    let c = 0;
    while (c < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = c;
        while (c < GRID_SIZE && isBlack[r][c]) {
          rb++;
          c++;
        }
        if (c - bs > 2) {
          hard += 250 * (c - bs - 2);
          for (let k = bs; k < c; k++) badBlacksSet.add(r * GRID_SIZE + k);
        }
      } else {
        const ws = c;
        let hasEmpty = false;
        let hasFixed = false;
        while (c < GRID_SIZE && !isBlack[r][c]) {
          if (letters[r][c]) hasFixed = true;
          else hasEmpty = true;
          c++;
        }
        const len = c - ws;
        if (len === 1) {
          if (hasEmpty) {
            hard += 600;
            if (ws > 0) badBlacksSet.add(r * GRID_SIZE + ws - 1);
            if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
          } else {
            soft += 3;
          }
        } else if (hasEmpty) {
          if (len === 2) twoRuns++;
          else if (len === 6) sixRuns++;
          else if (len === 7) {
            soft += 110;
            for (let k = ws + 2; k <= c - 3; k++) {
              if (!letters[r][k]) longRunCellsSet.add(r * GRID_SIZE + k);
            }
          } else if (len >= 8) {
            hard += 200 * (len - 7);
            for (let k = ws + 2; k <= c - 3; k++) {
              if (!letters[r][k]) longRunCellsSet.add(r * GRID_SIZE + k);
            }
          }
          if (hasFixed && len <= 6) {
            const endCh = letters[r][c - 1];
            if (endCh && RARE_WORD_ENDINGS.has(endCh)) {
              soft += 55;
              if (c < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            }
          }
        }
      }
    }
    if (rb === 0) soft += 18;
    if (rb > 3) soft += 25 * (rb - 3);
  }

  for (let c = 0; c < GRID_SIZE; c++) {
    let cb = 0;
    let r = 0;
    while (r < GRID_SIZE) {
      if (isBlack[r][c]) {
        const bs = r;
        while (r < GRID_SIZE && isBlack[r][c]) {
          cb++;
          r++;
        }
        if (r - bs > 2) {
          hard += 250 * (r - bs - 2);
          for (let k = bs; k < r; k++) badBlacksSet.add(k * GRID_SIZE + c);
        }
      } else {
        const ws = r;
        let hasEmpty = false;
        let hasFixed = false;
        while (r < GRID_SIZE && !isBlack[r][c]) {
          if (letters[r][c]) hasFixed = true;
          else hasEmpty = true;
          r++;
        }
        const len = r - ws;
        if (len === 1) {
          if (hasEmpty) {
            hard += 600;
            if (ws > 0) badBlacksSet.add((ws - 1) * GRID_SIZE + c);
            if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
          } else {
            soft += 3;
          }
        } else if (hasEmpty) {
          if (len === 2) twoRuns++;
          else if (len === 6) sixRuns++;
          else if (len === 7) {
            soft += 110;
            for (let k = ws + 2; k <= r - 3; k++) {
              if (!letters[k][c]) longRunCellsSet.add(k * GRID_SIZE + c);
            }
          } else if (len >= 8) {
            hard += 200 * (len - 7);
            for (let k = ws + 2; k <= r - 3; k++) {
              if (!letters[k][c]) longRunCellsSet.add(k * GRID_SIZE + c);
            }
          }
          if (hasFixed && len <= 6) {
            const endCh = letters[r - 1][c];
            if (endCh && RARE_WORD_ENDINGS.has(endCh)) {
              soft += 55;
              if (r < GRID_SIZE) badBlacksSet.add(r * GRID_SIZE + c);
            }
          }
        }
      }
    }
    if (cb === 0) soft += 18;
    if (cb > 3) soft += 25 * (cb - 3);
  }

  if (twoRuns > 8) soft += 25 * (twoRuns - 8);
  soft += Math.max(0, twoRuns - 4) * 4;
  soft += Math.max(0, sixRuns - 10) * 3;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) continue;
      if (r < GRID_SIZE - 1 && isBlack[r + 1][c]) soft += 6;
      if (c < GRID_SIZE - 1 && isBlack[r][c + 1]) soft += 6;
    }
  }

  let whiteCount = 0;
  let startR = -1;
  let startC = -1;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isBlack[r][c]) {
        whiteCount++;
        if (startR === -1) {
          startR = r;
          startC = c;
        }
      }
    }
  }
  if (startR !== -1) {
    const seen = new Uint8Array(GRID_SIZE * GRID_SIZE);
    const q = [startR * GRID_SIZE + startC];
    seen[q[0]] = 1;
    let visited = 0;
    while (q.length > 0) {
      const idx = q.pop()!;
      visited++;
      const r = (idx / GRID_SIZE) | 0;
      const c = idx % GRID_SIZE;
      if (r > 0 && !isBlack[r - 1][c]) {
        const ni = (r - 1) * GRID_SIZE + c;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (r < GRID_SIZE - 1 && !isBlack[r + 1][c]) {
        const ni = (r + 1) * GRID_SIZE + c;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (c > 0 && !isBlack[r][c - 1]) {
        const ni = r * GRID_SIZE + c - 1;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
      if (c < GRID_SIZE - 1 && !isBlack[r][c + 1]) {
        const ni = r * GRID_SIZE + c + 1;
        if (!seen[ni]) {
          seen[ni] = 1;
          q.push(ni);
        }
      }
    }
    if (visited !== whiteCount) {
      hard += 500 + (whiteCount - visited) * 40;
    }
  }

  return {
    hard,
    soft,
    badBlacks: Array.from(badBlacksSet),
    longRunCells: Array.from(longRunCellsSet),
  };
}

function completeBlackLayoutAroundScaffold(
  scaffold: UserWordScaffold,
  countPatternMatches: (pattern: string) => number,
  seed: number
): (string | null)[][] | null {
  const rng = makeRng(seed);
  const mutable: number[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!scaffold.lockedBlack[r][c] && scaffold.letters[r][c] === '') {
        mutable.push(r * GRID_SIZE + c);
      }
    }
  }

  let bestGrid: (string | null)[][] | null = null;
  let bestScore = Infinity;
  let validFound = 0;

  for (let attempt = 0; attempt < 5; attempt++) {
    const targetBlacks = Math.min(
      MAX_BLACK_CELLS,
      Math.max(scaffold.blackCount, [27, 29, 25, 28, 30][attempt])
    );
    const addNeeded = Math.max(
      0,
      Math.min(targetBlacks - scaffold.blackCount, mutable.length)
    );
    const shuffled = shuffleArray(mutable, rng);
    const blacks = shuffled.slice(0, addNeeded);
    const whites = shuffled.slice(addNeeded);

    const isBlack = scaffold.lockedBlack.map((row) => [...row]);
    for (const idx of blacks) {
      isBlack[(idx / GRID_SIZE) | 0][idx % GRID_SIZE] = true;
    }

    // Phase 1: ultra-fast pure geometry SA
    let cur = evaluateScaffoldGeometryFast(isBlack, scaffold.letters);
    let curTotal = cur.hard * 4 + cur.soft;

    if (blacks.length > 0 && whites.length > 0) {
      for (let step = 0; step < 720; step++) {
        if (cur.hard === 0 && cur.soft <= 50) break;

        let bi = Math.floor(rng() * blacks.length);
        if (cur.badBlacks.length > 0 && rng() < 0.72) {
          const targetB =
            cur.badBlacks[Math.floor(rng() * cur.badBlacks.length)];
          const foundBi = blacks.indexOf(targetB);
          if (foundBi !== -1) bi = foundBi;
        }

        let wi = Math.floor(rng() * whites.length);
        if (cur.longRunCells.length > 0 && rng() < 0.72) {
          const targetW =
            cur.longRunCells[Math.floor(rng() * cur.longRunCells.length)];
          const foundWi = whites.indexOf(targetW);
          if (foundWi !== -1) wi = foundWi;
        }

        const bPos = blacks[bi];
        const wPos = whites[wi];
        const br = (bPos / GRID_SIZE) | 0;
        const bc = bPos % GRID_SIZE;
        const wr = (wPos / GRID_SIZE) | 0;
        const wc = wPos % GRID_SIZE;

        isBlack[br][bc] = false;
        isBlack[wr][wc] = true;

        const nxt = evaluateScaffoldGeometryFast(isBlack, scaffold.letters);
        const nxtTotal = nxt.hard * 4 + nxt.soft;
        const temp = step < 240 ? 25 : step < 500 ? 7 : 1.5;

        if (
          nxtTotal <= curTotal ||
          rng() < Math.exp((curTotal - nxtTotal) / temp)
        ) {
          cur = nxt;
          curTotal = nxtTotal;
          blacks[bi] = wPos;
          whites[wi] = bPos;
        } else {
          isBlack[br][bc] = true;
          isBlack[wr][wc] = false;
        }
      }
    }

    if (cur.hard !== 0) continue;

    // Phase 2: validate pattern matchability and polish if needed
    let fullEval = evaluateScaffoldBlackLayout(
      isBlack,
      scaffold.letters,
      countPatternMatches
    );
    if (fullEval.hard > 0 && blacks.length > 0 && whites.length > 0) {
      let fullTotal = fullEval.hard * 4 + fullEval.soft;
      for (let step = 0; step < 220; step++) {
        if (fullEval.hard === 0 && fullEval.soft <= 60) break;

        let bi = Math.floor(rng() * blacks.length);
        if (fullEval.badBlacks.length > 0 && rng() < 0.75) {
          const targetB =
            fullEval.badBlacks[Math.floor(rng() * fullEval.badBlacks.length)];
          const foundBi = blacks.indexOf(targetB);
          if (foundBi !== -1) bi = foundBi;
        }
        let wi = Math.floor(rng() * whites.length);
        if (fullEval.longRunCells.length > 0 && rng() < 0.75) {
          const targetW =
            fullEval.longRunCells[Math.floor(rng() * fullEval.longRunCells.length)];
          const foundWi = whites.indexOf(targetW);
          if (foundWi !== -1) wi = foundWi;
        }

        const bPos = blacks[bi];
        const wPos = whites[wi];
        const br = (bPos / GRID_SIZE) | 0;
        const bc = bPos % GRID_SIZE;
        const wr = (wPos / GRID_SIZE) | 0;
        const wc = wPos % GRID_SIZE;

        isBlack[br][bc] = false;
        isBlack[wr][wc] = true;

        const nxt = evaluateScaffoldBlackLayout(
          isBlack,
          scaffold.letters,
          countPatternMatches
        );
        const nxtTotal = nxt.hard * 4 + nxt.soft;
        if (nxtTotal <= fullTotal || rng() < Math.exp((fullTotal - nxtTotal) / 4)) {
          fullEval = nxt;
          fullTotal = nxtTotal;
          blacks[bi] = wPos;
          whites[wi] = bPos;
        } else {
          isBlack[br][bc] = true;
          isBlack[wr][wc] = false;
        }
      }
    }

    if (fullEval.hard === 0) {
      validFound++;
      const total = fullEval.soft;
      const candidate = isBlack.map((row, r) =>
        row.map((b, c) => (b ? null : scaffold.letters[r][c] || ''))
      );
      if (total <= 75) return candidate;
      if (total < bestScore) {
        bestScore = total;
        bestGrid = candidate;
      }
      if (validFound >= 2) return bestGrid;
    }
  }

  return bestGrid;
}

function carveWordsIntoProvenLayout(
  baseGrid: (string | null)[][],
  words: string[],
  countPatternMatches: (pattern: string) => number,
  seed: number,
  maxCarve = 4,
  preferShorterFirst = false
): { grid: (string | null)[][]; placedWords: string[] } {
  const rng = makeRng(seed);
  const grid: (string | null)[][] = baseGrid.map((r) => [...r]);
  const hasH: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<boolean>(GRID_SIZE).fill(false)
  );
  const hasV: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<boolean>(GRID_SIZE).fill(false)
  );
  const lockedWhite: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<boolean>(GRID_SIZE).fill(false)
  );
  const lockedBlack: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<boolean>(GRID_SIZE).fill(false)
  );

  let blackCount = countBlackCells(grid);
  const placedWords: string[] = [];
  const placedSet = new Set<string>();

  // Longest-first tries to claim 7-12 letter spans; shorter-first preserves 2-6 letter template geometry reliably
  const ordered = [...words].sort((a, b) => {
    if (preferShorterFirst) {
      const aFit = a.length <= 6 ? 0 : 1;
      const bFit = b.length <= 6 ? 0 : 1;
      if (aFit !== bFit) return aFit - bFit;
    }
    return b.length - a.length || (rng() < 0.5 ? -1 : 1);
  });

  const isGeometryValid = (): boolean => {
    for (let r = 0; r < GRID_SIZE - 1; r++) {
      for (let c = 0; c < GRID_SIZE - 1; c++) {
        if (
          grid[r][c] === null &&
          grid[r + 1][c] === null &&
          grid[r][c + 1] === null &&
          grid[r + 1][c + 1] === null
        ) {
          return false;
        }
      }
    }
    const { extracted } = extractCellNumbersAndSlots(grid);
    for (const s of extracted) {
      if (s.isComplete) continue;
      if (s.length >= 7) return false;
      if (s.answer.replace(/_/g, '').length > 0 && countPatternMatches(s.answer) < 4) {
        return false;
      }
    }
    const report = validateGrid12x12(grid);
    return (
      report.blackCount <= MAX_BLACK_CELLS &&
      report.singleLetterIslands === 0 &&
      report.isConnected
    );
  };

  for (const word of ordered) {
    if (placedWords.length >= maxCarve) break;
    if (placedSet.has(word)) continue;
    const L = word.length;
    let best: {
      r: number;
      c: number;
      dir: CrosswordDirection;
      score: number;
    } | null = null;

    const dirs: CrosswordDirection[] =
      rng() < 0.5 ? ['across', 'down'] : ['down', 'across'];

    for (const dir of dirs) {
      const dr = dir === 'down' ? 1 : 0;
      const dc = dir === 'across' ? 1 : 0;
      const maxR = dir === 'down' ? GRID_SIZE - L : GRID_SIZE - 1;
      const maxC = dir === 'across' ? GRID_SIZE - L : GRID_SIZE - 1;

      for (let r = 0; r <= maxR; r++) {
        for (let c = 0; c <= maxC; c++) {
          const br = r - dr;
          const bc = c - dc;
          const ar = r + L * dr;
          const ac = c + L * dc;

          if (br >= 0 && bc >= 0 && lockedWhite[br][bc]) continue;
          if (ar < GRID_SIZE && ac < GRID_SIZE && lockedWhite[ar][ac]) continue;

          let fits = true;
          let crossings = 0;
          let clearedBlacks = 0;

          for (let i = 0; i < L; i++) {
            const rr = r + i * dr;
            const cc = c + i * dc;
            if (dir === 'across' && hasH[rr][cc]) {
              fits = false;
              break;
            }
            if (dir === 'down' && hasV[rr][cc]) {
              fits = false;
              break;
            }
            const cell = grid[rr][cc];
            if (cell === null) {
              if (lockedBlack[rr][cc]) {
                fits = false;
                break;
              }
              clearedBlacks++;
            } else if (cell !== '') {
              if (cell !== word[i]) {
                fits = false;
                break;
              }
              crossings++;
            }
          }
          if (!fits) continue;
          // Preserve 2-5 letter layouts strictly; allow carving 1 black for 6-letter and up to 3 for 7-12 letter words
          if (L <= 5 && clearedBlacks > 0) continue;
          if (L === 6 && clearedBlacks > 1) continue;
          if (L >= 7 && clearedBlacks > 3) continue;

          let addedBlacks = 0;
          if (br >= 0 && bc >= 0 && grid[br][bc] !== null) addedBlacks++;
          if (
            ar < GRID_SIZE &&
            ac < GRID_SIZE &&
            grid[ar][ac] !== null &&
            (ar !== br || ac !== bc)
          ) {
            addedBlacks++;
          }
          if (L <= 5 && addedBlacks > 0) continue;
          if (blackCount - clearedBlacks + addedBlacks > MAX_BLACK_CELLS) continue;

          // Apply temporarily and validate grid & crossing pattern matches
          const saved: Array<[number, number, string | null]> = [];
          const saveAndSet = (rr: number, cc: number, val: string | null) => {
            saved.push([rr, cc, grid[rr][cc]]);
            grid[rr][cc] = val;
          };
          if (br >= 0 && bc >= 0 && grid[br][bc] !== null) {
            saveAndSet(br, bc, null);
          }
          if (ar < GRID_SIZE && ac < GRID_SIZE && grid[ar][ac] !== null) {
            saveAndSet(ar, ac, null);
          }
          for (let i = 0; i < L; i++) {
            saveAndSet(r + i * dr, c + i * dc, word[i]);
          }

          const ok = isGeometryValid();

          // Restore
          for (let sIdx = saved.length - 1; sIdx >= 0; sIdx--) {
            const [rr, cc, val] = saved[sIdx];
            grid[rr][cc] = val;
          }

          if (!ok) continue;

          const score =
            crossings * 120 -
            clearedBlacks * 22 -
            addedBlacks * 28 +
            rng() * 12;
          if (!best || score > best.score) {
            best = { r, c, dir, score };
          }
        }
      }
    }

    if (best) {
      const dr = best.dir === 'down' ? 1 : 0;
      const dc = best.dir === 'across' ? 1 : 0;
      const br = best.r - dr;
      const bc = best.c - dc;
      const ar = best.r + L * dr;
      const ac = best.c + L * dc;
      if (br >= 0 && bc >= 0) {
        if (grid[br][bc] !== null) blackCount++;
        grid[br][bc] = null;
        lockedBlack[br][bc] = true;
      }
      if (ar < GRID_SIZE && ac < GRID_SIZE) {
        if (grid[ar][ac] !== null) blackCount++;
        grid[ar][ac] = null;
        lockedBlack[ar][ac] = true;
      }
      for (let i = 0; i < L; i++) {
        const rr = best.r + i * dr;
        const cc = best.c + i * dc;
        if (grid[rr][cc] === null) blackCount--;
        grid[rr][cc] = word[i];
        lockedWhite[rr][cc] = true;
        if (best.dir === 'across') hasH[rr][cc] = true;
        else hasV[rr][cc] = true;
      }
      placedWords.push(word);
      placedSet.add(word);
    }
  }

  return { grid, placedWords };
}

/**
 * Generates a complete, valid 12x12 crossword built AROUND user-provided words.
 * Places as many user words (2-12 letters) as possible with valid intersections first,
 * locks them in place, shapes valid black cells (<= 30), and fills remaining cells from TURKISH_LEXICON.
 */
export function generateCrosswordFromUserWords(
  rawWords: string[],
  seed?: number
): {
  success: boolean;
  grid: (string | null)[][];
  placedCustomWords: string[];
  unplacedCustomWords: string[];
} {
  const startTime = Date.now();
  const MAX_TOTAL_MS = 2300;

  const cleanWords = Array.from(
    new Set(
      rawWords
        .map((w) => stripForGrid(w))
        .filter((w) => w.length >= 2 && w.length <= GRID_SIZE)
    )
  );

  const baseSeed = seed ?? createFreshSeed();
  if (cleanWords.length === 0) {
    return generateAndFillRandom12x12([], baseSeed);
  }

  const countPatternMatches = makePatternCounter(cleanWords);

  type UserWordGenResult = {
    success: boolean;
    grid: (string | null)[][];
    placedCustomWords: string[];
    unplacedCustomWords: string[];
  };
  const bestTracker: { result: UserWordGenResult | null } = { result: null };

  const recordCandidate = (grid: (string | null)[][]): boolean => {
    const finalSlots = extractCellNumbersAndSlots(grid).extracted;
    const finalWordSet = new Set(
      finalSlots.filter((s) => s.isComplete).map((s) => s.answer)
    );
    const placed = cleanWords.filter((w) => finalWordSet.has(w));
    const unplaced = cleanWords.filter((w) => !finalWordSet.has(w));
    if (
      !bestTracker.result ||
      placed.length > bestTracker.result.placedCustomWords.length
    ) {
      bestTracker.result = {
        success: true,
        grid,
        placedCustomWords: placed,
        unplacedCustomWords: unplaced,
      };
    }
    return placed.length === cleanWords.length;
  };

  // Stage 1: Carve user words onto proven newspaper layouts (fast & keeps empty slots <= 6)
  const stage1MaxCarve = [4, 4, 3];
  for (let cTry = 0; cTry < 3; cTry++) {
    if (cTry > 1 && Date.now() - startTime > 1100) break;
    const trySeed = baseSeed + cTry * 6133;
    const baseLayout =
      cTry < 3
        ? createGridFromTemplate((baseSeed + cTry) % TEMPLATES_12X12.length)
        : generateRandomHumanLayout12x12(trySeed);
    const carved = carveWordsIntoProvenLayout(
      baseLayout,
      cleanWords,
      countPatternMatches,
      trySeed + 19,
      stage1MaxCarve[cTry],
      cTry >= 1
    );
    const remainingExtras = cleanWords.filter(
      (w) => !carved.placedWords.includes(w)
    );
    const extraPriority = remainingExtras.filter((w) => w.length <= 6).slice(0, 3);
    let filled =
      extraPriority.length > 0
        ? fillGrid12x12(
            carved.grid,
            extraPriority,
            trySeed + 71,
            120,
            false,
            false,
            remainingExtras
          )
        : { success: false, grid: carved.grid, placedCustomWords: [], unplacedCustomWords: [] };
    if (!filled.success) {
      filled = fillGrid12x12(
        carved.grid,
        [],
        trySeed + 173,
        150,
        false,
        false,
        remainingExtras
      );
      if (!filled.success) {
        filled = fillGrid12x12(
          carved.grid,
          [],
          trySeed + 311,
          150,
          false,
          false,
          remainingExtras
        );
      }
    }
    if (filled.success && recordCandidate(filled.grid)) {
      return bestTracker.result!;
    }
  }

  // Stage 2: Scaffold-first web + two-phase black layout (excels when many long words interlock)
  const byLengthPriority = [...cleanWords].sort((a, b) => b.length - a.length);
  const subsets: string[][] = [cleanWords];
  const seenSubKeys = new Set<string>([cleanWords.join('|')]);
  const addSubset = (list: string[]) => {
    const key = list.join('|');
    if (list.length > 0 && !seenSubKeys.has(key)) {
      seenSubKeys.add(key);
      subsets.push(list);
    }
  };
  if (cleanWords.length > 6) {
    addSubset(byLengthPriority.slice(0, Math.min(6, Math.ceil(cleanWords.length * 0.65))));
  }
  if (cleanWords.length > 4) {
    addSubset(byLengthPriority.slice(0, 4));
  }
  if (cleanWords.length > 3) {
    addSubset(byLengthPriority.slice(0, 3));
  }
  if (cleanWords.length > 2) {
    addSubset(byLengthPriority.slice(0, 2));
  }

  for (let sIdx = 0; sIdx < subsets.length; sIdx++) {
    if (Date.now() - startTime > 1950) break;
    const subset = subsets[sIdx];
    if (
      bestTracker.result &&
      subset.length <= bestTracker.result.placedCustomWords.length
    ) {
      continue;
    }
    const maxScaf = sIdx === 0 ? 1 : 2;
    const scaffolds = buildUserWordScaffolds(
      subset,
      baseSeed + sIdx * 17389,
      maxScaf,
      countPatternMatches
    );

    for (let i = 0; i < scaffolds.length; i++) {
      if (Date.now() - startTime > 1950) break;
      const scaffold = scaffolds[i];
      if (
        bestTracker.result &&
        scaffold.placedWords.length <= bestTracker.result.placedCustomWords.length
      ) {
        continue;
      }
      const attemptSeed = baseSeed + sIdx * 17389 + i * 1009;
      const completed = completeBlackLayoutAroundScaffold(
        scaffold,
        countPatternMatches,
        attemptSeed
      );
      if (!completed) continue;

      const remainingExtras = cleanWords.filter(
        (w) => !scaffold.placedWords.includes(w)
      );
      const filled = fillGrid12x12(
        completed,
        [],
        attemptSeed + 71,
        150,
        false,
        true,
        remainingExtras
      );
      if (filled.success && recordCandidate(filled.grid)) {
        return bestTracker.result!;
      }
    }
  }

  if (bestTracker.result) return bestTracker.result;

  // Fast 2-word template safety net before full random fallback
  for (let sTry = 0; sTry < 2; sTry++) {
    const sSeed = baseSeed + 41000 + sTry * 7919;
    const tpl = createGridFromTemplate((baseSeed + sTry + 2) % TEMPLATES_12X12.length);
    const carved = carveWordsIntoProvenLayout(
      tpl,
      cleanWords,
      countPatternMatches,
      sSeed,
      2,
      true
    );
    const remainingExtras = cleanWords.filter(
      (w) => !carved.placedWords.includes(w)
    );
    const filled = fillGrid12x12(
      carved.grid,
      [],
      sSeed + 37,
      220,
      false,
      false,
      remainingExtras
    );
    if (filled.success) {
      recordCandidate(filled.grid);
      if (bestTracker.result) return bestTracker.result;
    }
  }

  // Final safety fallback: use standard random fill prioritizing user words cleanly
  const fallback = generateAndFillRandom12x12(cleanWords, baseSeed + 50021, 3);
  if (fallback.success) {
    recordCandidate(fallback.grid);
    return bestTracker.result!;
  }
  return fallback;
}

export function generateAndFillRandom12x12(
  priorityWords: string[] = [],
  seed?: number,
  maxLayoutAttempts = 4
): {
  success: boolean;
  grid: (string | null)[][];
  placedCustomWords: string[];
  unplacedCustomWords: string[];
} {
  const baseSeed = seed ?? createFreshSeed();
  let lastLayout = generateRandomHumanLayout12x12(baseSeed);

  for (let i = 0; i < maxLayoutAttempts; i++) {
    const attemptSeed = baseSeed + i * 9973;
    const layout =
      i === 0 ? lastLayout : generateRandomHumanLayout12x12(attemptSeed);
    lastLayout = layout;

    const filled = fillGrid12x12(
      layout,
      priorityWords,
      attemptSeed + 31,
      260,
      true,
      false,
      priorityWords
    );
    if (filled.success) {
      return filled;
    }
  }

  // Template safety net so generation never returns an empty/failed grid
  const tplGrid = createGridFromTemplate(baseSeed % TEMPLATES_12X12.length);
  const tplFilled = fillGrid12x12(
    tplGrid,
    [],
    baseSeed + 7919,
    280,
    true,
    false,
    priorityWords
  );
  if (tplFilled.success) {
    const finalSlots = extractCellNumbersAndSlots(tplFilled.grid).extracted;
    const finalWordSet = new Set(
      finalSlots.filter((s) => s.isComplete).map((s) => s.answer)
    );
    const cleanP = Array.from(new Set(priorityWords.map((w) => stripForGrid(w))));
    return {
      success: true,
      grid: tplFilled.grid,
      placedCustomWords: cleanP.filter((w) => finalWordSet.has(w)),
      unplacedCustomWords: cleanP.filter((w) => !finalWordSet.has(w)),
    };
  }

  return {
    success: false,
    grid: lastLayout,
    placedCustomWords: [],
    unplacedCustomWords: priorityWords,
  };
}

export function applyAnswerToGrid(
  inputGrid: (string | null)[][],
  slot: { direction: CrosswordDirection; row: number; col: number; length: number },
  rawAnswer: string
): (string | null)[][] {
  const next = inputGrid.map((r) => [...r]);
  const cleaned = toTurkishUpperCase(rawAnswer).replace(/[^A-ZÇĞİÖŞÜ]/g, '');
  for (let i = 0; i < slot.length; i++) {
    const r = slot.direction === 'down' ? slot.row + i : slot.row;
    const c = slot.direction === 'across' ? slot.col + i : slot.col;
    if (next[r]?.[c] !== null) {
      next[r][c] = cleaned[i] || '';
    }
  }
  return next;
}

export function getLexiconStats() {
  return { totalWords: TURKISH_LEXICON.length };
}
