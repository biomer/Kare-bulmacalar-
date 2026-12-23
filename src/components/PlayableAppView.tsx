import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Check,
  Eye,
  Grid3X3,
  Lightbulb,
  PartyPopper,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  CrosswordSlot,
  DailyEdition,
  DailyPuzzle,
} from '../types/puzzle';
import {
  extractCellNumbersAndSlots,
  GRID_SIZE,
} from '../utils/crossword12x12';
import { buildSecondPuzzleData } from '../utils/hiddenSentence';
import {
  BLOCK_SIZE,
  buildMosaicPuzzleData,
  mosaicCellsEqual,
  type MosaicPiece,
} from '../utils/mosaicPuzzle';
import { formatTurkishDate, stripForGrid } from '../utils/turkish';
import { centerCellOrGridInViewport } from '../utils/viewportCenter';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  shape: 'rect' | 'circle';
  alpha: number;
}

const CONFETTI_COLORS = [
  '#4e7b52', // almond green
  '#76a578', // soft sage
  '#a6c89e', // light çağla
  '#243e29', // deep forest
  '#c89b3c', // warm gold
  '#059669', // emerald
];

const ConfettiBurst: React.FC<{ burstKey: number; grand: boolean }> = ({
  burstKey,
  grand,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey <= 0) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const w = window.innerWidth;
    const h = window.innerHeight;
    const totalCount = grand ? 150 : 100;
    const particles: ConfettiParticle[] = [];

    const spawnOrigin = (
      ox: number,
      oy: number,
      angleBase: number,
      count: number
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = angleBase + (Math.random() - 0.5) * 1.15;
        const speed = 7 + Math.random() * (grand ? 13 : 10.5);
        particles.push({
          x: ox,
          y: oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (2 + Math.random() * 4),
          size: 5 + Math.random() * 6,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.22,
          tilt: Math.random() * Math.PI,
          vTilt: 0.08 + Math.random() * 0.12,
          shape: i % 5 === 0 ? 'circle' : 'rect',
          alpha: 1,
        });
      }
    };

    spawnOrigin(w * 0.18, h * 0.62, -Math.PI / 3, Math.floor(totalCount * 0.36));
    spawnOrigin(
      w * 0.82,
      h * 0.62,
      (-2 * Math.PI) / 3,
      Math.floor(totalCount * 0.36)
    );
    spawnOrigin(w * 0.5, h * 0.24, Math.PI / 2, Math.floor(totalCount * 0.28));

    let rafId = 0;
    const start = performance.now();
    const durationMs = grand ? 3500 : 2800;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      let alive = false;
      for (const p of particles) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.26;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vRot;
        p.tilt += p.vTilt;

        if (elapsed > durationMs * 0.6) {
          p.alpha = Math.max(
            0,
            1 - (elapsed - durationMs * 0.6) / (durationMs * 0.4)
          );
        }

        if (p.alpha > 0.02 && p.y < window.innerHeight + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.tilt))));
          ctx.fillStyle = p.color;
          if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
          }
          ctx.restore();
        }
      }

      if (alive && elapsed < durationMs) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [burstKey, grand]);

  if (burstKey <= 0) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
};

const PROGRESS_STORAGE_KEY = 'kare_bulmaca_progress_v1';

interface SavedProgress {
  guesses: Record<string, string>;
  revealedCells: Record<string, boolean>;
  mosaicPlacements: Record<string, Record<string, number>>;
  hsFoundSlots: Record<string, string[]>;
  hsSentenceLetters: Record<string, Record<number, string>>;
  hsRevealedGaps: Record<string, Record<number, boolean>>;
}

function loadSavedProgress(): SavedProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return {
        guesses: {},
        revealedCells: {},
        mosaicPlacements: {},
        hsFoundSlots: {},
        hsSentenceLetters: {},
        hsRevealedGaps: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      guesses: parsed.guesses && typeof parsed.guesses === 'object' ? parsed.guesses : {},
      revealedCells:
        parsed.revealedCells && typeof parsed.revealedCells === 'object'
          ? parsed.revealedCells
          : {},
      mosaicPlacements:
        parsed.mosaicPlacements && typeof parsed.mosaicPlacements === 'object'
          ? parsed.mosaicPlacements
          : {},
      hsFoundSlots:
        parsed.hsFoundSlots && typeof parsed.hsFoundSlots === 'object'
          ? parsed.hsFoundSlots
          : {},
      hsSentenceLetters:
        parsed.hsSentenceLetters && typeof parsed.hsSentenceLetters === 'object'
          ? parsed.hsSentenceLetters
          : {},
      hsRevealedGaps:
        parsed.hsRevealedGaps && typeof parsed.hsRevealedGaps === 'object'
          ? parsed.hsRevealedGaps
          : {},
    };
  } catch {
    return {
      guesses: {},
      revealedCells: {},
      mosaicPlacements: {},
      hsFoundSlots: {},
      hsSentenceLetters: {},
      hsRevealedGaps: {},
    };
  }
}

interface PlayableAppViewProps {
  edition: DailyEdition;
  isSyncingClues?: boolean;
}

export const PlayableAppView: React.FC<PlayableAppViewProps> = ({
  edition,
  isSyncingClues = false,
}) => {
  const initialProgress = useMemo(() => loadSavedProgress(), []);
  const [playMode, setPlayMode] = useState<
    'crossword' | 'hidden_sentence' | 'mosaic'
  >('crossword');
  const [selectedPuzzleIndex, setSelectedPuzzleIndex] = useState(0);
  const [guesses, setGuesses] = useState<Record<string, string>>(
    () => initialProgress.guesses
  );
  const [revealedCells, setRevealedCells] = useState<Record<string, boolean>>(
    () => initialProgress.revealedCells
  );
  const [shownClueHints, setShownClueHints] = useState<Record<string, boolean>>(
    {}
  );
  const [selectedCell, setSelectedCell] = useState<{
    r: number;
    c: number;
    dir: 'across' | 'down';
  } | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [hintFeedback, setHintFeedback] = useState<string | null>(null);
  const [celebratedPuzzles, setCelebratedPuzzles] = useState<
    Record<string, boolean>
  >({});
  const [confettiState, setConfettiState] = useState<{
    key: number;
    grand: boolean;
  }>({ key: 0, grand: false });

  // Interactive 2nd Puzzle (Gizli Cümleli Kare Bulmaca) state
  const [hsFoundSlots, setHsFoundSlots] = useState<Record<string, string[]>>(
    () => initialProgress.hsFoundSlots
  );
  const [hsSentenceLetters, setHsSentenceLetters] = useState<
    Record<string, Record<number, string>>
  >(() => initialProgress.hsSentenceLetters);
  const [hsRevealedGaps, setHsRevealedGaps] = useState<
    Record<string, Record<number, boolean>>
  >(() => initialProgress.hsRevealedGaps);
  const [hsDragStart, setHsDragStart] = useState<{ r: number; c: number } | null>(
    null
  );
  const [hsDragCurrent, setHsDragCurrent] = useState<{
    r: number;
    c: number;
  } | null>(null);
  const [hsChecked, setHsChecked] = useState<Record<string, boolean>>({});
  const [hsFeedback, setHsFeedback] = useState<string | null>(null);
  const [hsCelebrated, setHsCelebrated] = useState<Record<string, boolean>>({});
  const hsIsDraggingRef = useRef(false);
  const hsSkipNextClickRef = useRef(false);

  // Interactive 3rd Puzzle (Mozaik Bulmaca: 12 separated 3x3 pieces) state
  const [mosaicShuffleSeed, setMosaicShuffleSeed] = useState(0);
  const [mosaicPlacements, setMosaicPlacements] = useState<
    Record<string, Record<string, number>>
  >(() => initialProgress.mosaicPlacements);
  const [selectedPieceNum, setSelectedPieceNum] = useState<number | null>(null);
  const [mosaicChecked, setMosaicChecked] = useState<Record<string, boolean>>(
    {}
  );
  const [mosaicHintsUsed, setMosaicHintsUsed] = useState<Record<string, number>>(
    {}
  );
  const [mosaicCelebrated, setMosaicCelebrated] = useState<
    Record<string, boolean>
  >({});
  const [mosaicFeedback, setMosaicFeedback] = useState<string | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({
          guesses,
          revealedCells,
          mosaicPlacements,
          hsFoundSlots,
          hsSentenceLetters,
          hsRevealedGaps,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    guesses,
    revealedCells,
    mosaicPlacements,
    hsFoundSlots,
    hsSentenceLetters,
    hsRevealedGaps,
  ]);

  const puzzle: DailyPuzzle =
    edition.puzzles[selectedPuzzleIndex] || edition.puzzles[0];

  const { cellNumbers } = useMemo(
    () => extractCellNumbersAndSlots(puzzle.grid),
    [puzzle.grid]
  );

  const isPuzzleSolved = useMemo(() => {
    let hasLetter = false;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const expected = puzzle.grid[r]?.[c];
        if (expected === null || !expected) continue;
        hasLetter = true;
        if ((guesses[`${puzzle.id}:${r},${c}`] || '') !== expected) {
          return false;
        }
      }
    }
    return hasLetter;
  }, [puzzle.grid, puzzle.id, guesses]);

  const isSlotSolved = (slot: CrosswordSlot) => {
    for (let i = 0; i < slot.length; i++) {
      const r = slot.direction === 'across' ? slot.row : slot.row + i;
      const c = slot.direction === 'across' ? slot.col + i : slot.col;
      const expected = puzzle.grid[r]?.[c];
      if (!expected) return false;
      if ((guesses[`${puzzle.id}:${r},${c}`] || '') !== expected) {
        return false;
      }
    }
    return true;
  };

  const solvedWordCount = puzzle.slots.filter((s) => isSlotSolved(s)).length;

  useEffect(() => {
    if (isPuzzleSolved && !celebratedPuzzles[puzzle.id]) {
      setCelebratedPuzzles((prev) => ({ ...prev, [puzzle.id]: true }));
      setConfettiState((prev) => ({
        key: prev.key + 1,
        grand: true,
      }));
    }
  }, [isPuzzleSolved, puzzle.id, celebratedPuzzles]);

  // Gizli Cümleli Kare Bulmaca derived data & completion tracking
  const secondData = useMemo(() => buildSecondPuzzleData(puzzle), [puzzle]);

  const currentHsFoundSet = useMemo(
    () => new Set<string>(hsFoundSlots[puzzle.id] || []),
    [hsFoundSlots, puzzle.id]
  );

  const currentHsGapLetters = hsSentenceLetters[puzzle.id] || {};
  const currentHsRevealedGaps = hsRevealedGaps[puzzle.id] || {};

  const hsFoundCellSet = useMemo(() => {
    const cells = new Set<string>();
    for (const slot of puzzle.slots) {
      if (!currentHsFoundSet.has(slot.id)) continue;
      for (let i = 0; i < slot.length; i++) {
        const r = slot.direction === 'across' ? slot.row : slot.row + i;
        const c = slot.direction === 'across' ? slot.col + i : slot.col;
        cells.add(`${r},${c}`);
      }
    }
    return cells;
  }, [puzzle.slots, currentHsFoundSet]);

  const hsFoundWordAnswers = useMemo(() => {
    const totalByWord = new Map<string, number>();
    const foundByWord = new Map<string, number>();
    for (const slot of puzzle.slots) {
      const clean = stripForGrid(slot.answer);
      if (clean.length < 2) continue;
      totalByWord.set(clean, (totalByWord.get(clean) || 0) + 1);
      if (currentHsFoundSet.has(slot.id)) {
        foundByWord.set(clean, (foundByWord.get(clean) || 0) + 1);
      }
    }
    const doneWords = new Set<string>();
    for (const [w, total] of totalByWord.entries()) {
      if ((foundByWord.get(w) || 0) >= total) {
        doneWords.add(w);
      }
    }
    return doneWords;
  }, [puzzle.slots, currentHsFoundSet]);

  const hsFoundSlotCount = useMemo(
    () => puzzle.slots.filter((s) => currentHsFoundSet.has(s.id)).length,
    [puzzle.slots, currentHsFoundSet]
  );

  const hsCorrectGapCount = useMemo(() => {
    let correct = 0;
    for (let i = 0; i < secondData.gapCount; i++) {
      if ((currentHsGapLetters[i] || '') === (secondData.letters[i] || '')) {
        correct += 1;
      }
    }
    return correct;
  }, [secondData.gapCount, secondData.letters, currentHsGapLetters]);

  const isHsSolved =
    secondData.gapCount > 0 && hsCorrectGapCount === secondData.gapCount;

  useEffect(() => {
    if (
      playMode === 'hidden_sentence' &&
      isHsSolved &&
      !hsCelebrated[puzzle.id]
    ) {
      setHsCelebrated((prev) => ({ ...prev, [puzzle.id]: true }));
      setConfettiState((prev) => ({
        key: prev.key + 1,
        grand: true,
      }));
    }
  }, [playMode, isHsSolved, puzzle.id, hsCelebrated]);

  const hsPreviewCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!hsDragStart) return set;
    const end = hsDragCurrent || hsDragStart;
    if (hsDragStart.r !== end.r && hsDragStart.c !== end.c) {
      set.add(`${hsDragStart.r},${hsDragStart.c}`);
      return set;
    }
    const minR = Math.min(hsDragStart.r, end.r);
    const maxR = Math.max(hsDragStart.r, end.r);
    const minC = Math.min(hsDragStart.c, end.c);
    const maxC = Math.max(hsDragStart.c, end.c);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        set.add(`${r},${c}`);
      }
    }
    return set;
  }, [hsDragStart, hsDragCurrent]);

  const tryCommitHsSelection = useCallback(
    (
      start: { r: number; c: number },
      end: { r: number; c: number }
    ): boolean => {
      if (start.r !== end.r && start.c !== end.c) return false;
      if (start.r === end.r && start.c === end.c) return false;
      const minR = Math.min(start.r, end.r);
      const maxR = Math.max(start.r, end.r);
      const minC = Math.min(start.c, end.c);
      const maxC = Math.max(start.c, end.c);
      const isHoriz = minR === maxR;
      const matched = puzzle.slots.find((s) =>
        isHoriz
          ? s.direction === 'across' &&
            s.row === minR &&
            s.col === minC &&
            s.col + s.length - 1 === maxC
          : s.direction === 'down' &&
            s.col === minC &&
            s.row === minR &&
            s.row + s.length - 1 === maxR
      );
      if (!matched) {
        setHsFeedback(
          'Seçtiğiniz aralık listedeki bir kelimeyle eşleşmedi. Başlangıç ve bitiş harflerini seçin.'
        );
        return false;
      }
      if (currentHsFoundSet.has(matched.id)) {
        setHsFeedback(`"${matched.answer}" kelimesi zaten bulunmuş.`);
        return true;
      }
      setHsFoundSlots((prev) => ({
        ...prev,
        [puzzle.id]: [...(prev[puzzle.id] || []), matched.id],
      }));
      setHsFeedback(`"${matched.answer}" bulundu!`);
      return true;
    },
    [puzzle.id, puzzle.slots, currentHsFoundSet]
  );

  const handleHsFindOneWord = () => {
    const nextSlot = puzzle.slots.find((s) => !currentHsFoundSet.has(s.id));
    if (!nextSlot) {
      setHsFeedback(
        'Tüm kelimeler zaten bulundu! Kalan beyaz kareleri soldan sağa okuyarak gizli cümleyi yazın.'
      );
      return;
    }
    setHsFoundSlots((prev) => ({
      ...prev,
      [puzzle.id]: [...(prev[puzzle.id] || []), nextSlot.id],
    }));
    setHsDragStart(null);
    setHsDragCurrent(null);
    setHsFeedback(`"${nextSlot.answer}" kelimesi ızgarada işaretlendi.`);
  };

  const handleHsRevealGapLetter = () => {
    if (isHsSolved) return;
    for (let i = 0; i < secondData.gapCount; i++) {
      const expected = secondData.letters[i] || '';
      if (!expected) continue;
      if ((currentHsGapLetters[i] || '') !== expected) {
        setHsSentenceLetters((prev) => ({
          ...prev,
          [puzzle.id]: {
            ...(prev[puzzle.id] || {}),
            [i]: expected,
          },
        }));
        setHsRevealedGaps((prev) => ({
          ...prev,
          [puzzle.id]: {
            ...(prev[puzzle.id] || {}),
            [i]: true,
          },
        }));
        setHsChecked((prev) => ({ ...prev, [puzzle.id]: false }));
        setHsFeedback(`Gizli cümlenin ${i + 1}. harfi açıldı: "${expected}".`);
        const nextEl = document.getElementById(
          `hs-gap-${puzzle.id}-${i}`
        ) as HTMLInputElement | null;
        nextEl?.focus({ preventScroll: true });
        return;
      }
    }
  };

  const handleHsGapInput = (idx: number, raw: string) => {
    const prevVal = currentHsGapLetters[idx] || '';
    const stripped = stripForGrid(raw);
    let cleaned = '';
    if (stripped.length === 0) {
      cleaned = '';
    } else if (stripped.length === 1) {
      cleaned = stripped;
    } else if (prevVal && stripped[0] === prevVal) {
      cleaned = stripped.slice(-1);
    } else if (prevVal && stripped[stripped.length - 1] === prevVal) {
      cleaned = stripped[0];
    } else {
      cleaned = stripped.slice(-1);
    }

    setHsSentenceLetters((prev) => ({
      ...prev,
      [puzzle.id]: {
        ...(prev[puzzle.id] || {}),
        [idx]: cleaned,
      },
    }));
    setHsRevealedGaps((prev) => {
      const cur = prev[puzzle.id];
      if (!cur?.[idx]) return prev;
      const nextMap = { ...cur };
      delete nextMap[idx];
      return { ...prev, [puzzle.id]: nextMap };
    });
    setHsChecked((prev) => ({ ...prev, [puzzle.id]: false }));
    setHsFeedback(null);

    if (cleaned && idx + 1 < secondData.gapCount) {
      const nextEl = document.getElementById(
        `hs-gap-${puzzle.id}-${idx + 1}`
      ) as HTMLInputElement | null;
      nextEl?.focus({ preventScroll: true });
    }
  };

  const handleHsGapKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number
  ) => {
    if (e.key === 'Backspace' && !(currentHsGapLetters[idx] || '')) {
      if (idx > 0) {
        e.preventDefault();
        const prevEl = document.getElementById(
          `hs-gap-${puzzle.id}-${idx - 1}`
        ) as HTMLInputElement | null;
        prevEl?.focus({ preventScroll: true });
      }
    } else if (e.key === 'ArrowRight' && idx + 1 < secondData.gapCount) {
      e.preventDefault();
      const nextEl = document.getElementById(
        `hs-gap-${puzzle.id}-${idx + 1}`
      ) as HTMLInputElement | null;
      nextEl?.focus({ preventScroll: true });
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      const prevEl = document.getElementById(
        `hs-gap-${puzzle.id}-${idx - 1}`
      ) as HTMLInputElement | null;
      prevEl?.focus({ preventScroll: true });
    }
  };

  const handleHsReset = () => {
    setHsFoundSlots((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setHsSentenceLetters((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setHsRevealedGaps((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setHsChecked((prev) => ({ ...prev, [puzzle.id]: false }));
    setHsCelebrated((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setHsDragStart(null);
    setHsDragCurrent(null);
    setHsFeedback(null);
  };

  // Mozaik derived data & completion tracking
  const mosaicData = useMemo(
    () => buildMosaicPuzzleData(puzzle, mosaicShuffleSeed),
    [puzzle, mosaicShuffleSeed]
  );

  const pieceByNumber = useMemo(() => {
    const map = new Map<number, MosaicPiece>();
    mosaicData.pieces.forEach((p) => map.set(p.pieceNumber, p));
    return map;
  }, [mosaicData]);

  const currentMosaicSlots = mosaicPlacements[puzzle.id] || {};

  const placedPieceNumbers = useMemo(() => {
    return new Set<number>(Object.values(currentMosaicSlots));
  }, [currentMosaicSlots]);

  const mosaicCorrectCount = useMemo(() => {
    let correct = 0;
    for (const slot of mosaicData.emptySlotCoords) {
      const pNum = currentMosaicSlots[`${slot.br},${slot.bc}`];
      if (!pNum) continue;
      const piece = pieceByNumber.get(pNum);
      const expectedBlk = mosaicData.blocks[slot.br]?.[slot.bc];
      if (piece && expectedBlk && mosaicCellsEqual(piece.cells, expectedBlk.cells)) {
        correct += 1;
      }
    }
    return correct;
  }, [mosaicData, currentMosaicSlots, pieceByNumber]);

  const isMosaicSolved = mosaicCorrectCount === mosaicData.totalPieces;

  useEffect(() => {
    if (playMode === 'mosaic' && isMosaicSolved && !mosaicCelebrated[puzzle.id]) {
      setMosaicCelebrated((prev) => ({ ...prev, [puzzle.id]: true }));
      setConfettiState((prev) => ({
        key: prev.key + 1,
        grand: true,
      }));
    }
  }, [playMode, isMosaicSolved, puzzle.id, mosaicCelebrated]);

  const placePieceIntoSlot = (pieceNum: number, slotKey: string) => {
    setMosaicPlacements((prev) => {
      const existing = { ...(prev[puzzle.id] || {}) };
      for (const [k, v] of Object.entries(existing)) {
        if (v === pieceNum) {
          delete existing[k];
        }
      }
      existing[slotKey] = pieceNum;
      return { ...prev, [puzzle.id]: existing };
    });
    setMosaicChecked((prev) => ({ ...prev, [puzzle.id]: false }));
    setMosaicFeedback(null);
    setSelectedPieceNum(null);
  };

  const handleMosaicSlotClick = (br: number, bc: number) => {
    const slotKey = `${br},${bc}`;
    const currentPiece = currentMosaicSlots[slotKey];

    if (selectedPieceNum !== null) {
      if (currentPiece === selectedPieceNum) {
        setSelectedPieceNum(null);
        return;
      }
      placePieceIntoSlot(selectedPieceNum, slotKey);
      return;
    }

    if (currentPiece !== undefined) {
      setMosaicPlacements((prev) => {
        const nextMap = { ...(prev[puzzle.id] || {}) };
        delete nextMap[slotKey];
        return { ...prev, [puzzle.id]: nextMap };
      });
      setMosaicChecked((prev) => ({ ...prev, [puzzle.id]: false }));
      setMosaicFeedback(`Parça ${currentPiece} parça havuzuna geri alındı.`);
    }
  };

  const handleMosaicHint = () => {
    if (isMosaicSolved) return;

    // Find first empty or wrong slot
    const targetSlot = mosaicData.emptySlotCoords.find((slot) => {
      const pNum = currentMosaicSlots[`${slot.br},${slot.bc}`];
      if (!pNum) return true;
      const piece = pieceByNumber.get(pNum);
      const blk = mosaicData.blocks[slot.br]?.[slot.bc];
      return !piece || !blk || !mosaicCellsEqual(piece.cells, blk.cells);
    });
    if (!targetSlot) return;

    const expectedBlk = mosaicData.blocks[targetSlot.br][targetSlot.bc];
    // Prefer an unplaced matching piece first, otherwise fall back to its exact target piece
    const matchingPiece =
      mosaicData.pieces.find(
        (p) =>
          !placedPieceNumbers.has(p.pieceNumber) &&
          mosaicCellsEqual(p.cells, expectedBlk.cells)
      ) ||
      mosaicData.pieces.find(
        (p) =>
          p.targetBr === targetSlot.br && p.targetBc === targetSlot.bc
      );

    if (!matchingPiece) return;

    placePieceIntoSlot(
      matchingPiece.pieceNumber,
      `${targetSlot.br},${targetSlot.bc}`
    );
    setMosaicHintsUsed((prev) => ({
      ...prev,
      [puzzle.id]: (prev[puzzle.id] || 0) + 1,
    }));
    setMosaicFeedback(
      `Parça ${matchingPiece.pieceNumber} → Alan ${targetSlot.slotNumber} konumuna yerleştirildi.`
    );
  };

  const handleMosaicCheck = () => {
    setMosaicChecked((prev) => ({ ...prev, [puzzle.id]: true }));
    const placedTotal = Object.keys(currentMosaicSlots).length;
    if (placedTotal === 0) {
      setMosaicFeedback('Henüz birleştirme alanına parça yerleştirmediniz.');
      return;
    }
    if (isMosaicSolved) {
      setMosaicFeedback('Tebrikler! 12 dokuzlu karenin tamamı doğru birleştirildi.');
    } else {
      setMosaicFeedback(
        `${placedTotal} parçadan ${mosaicCorrectCount} tanesi doğru yerde (${mosaicData.totalPieces - mosaicCorrectCount} parça eksik veya farklı yerde).`
      );
    }
  };

  const handleMosaicReset = () => {
    setMosaicPlacements((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setMosaicChecked((prev) => ({ ...prev, [puzzle.id]: false }));
    setMosaicHintsUsed((prev) => ({ ...prev, [puzzle.id]: 0 }));
    setMosaicCelebrated((prev) => {
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setSelectedPieceNum(null);
    setMosaicFeedback(null);
    setMosaicShuffleSeed((s) => s + 1);
  };

  const activeClue = useMemo(() => {
    if (!selectedCell) return null;
    const matches = puzzle.slots.filter((s) => {
      if (s.direction === 'across') {
        return (
          s.row === selectedCell.r &&
          selectedCell.c >= s.col &&
          selectedCell.c < s.col + s.length
        );
      }
      return (
        s.col === selectedCell.c &&
        selectedCell.r >= s.row &&
        selectedCell.r < s.row + s.length
      );
    });
    if (matches.length === 0) return null;
    return matches.find((m) => m.direction === selectedCell.dir) || matches[0];
  }, [puzzle.slots, selectedCell]);

  const activeWordCells = useMemo(() => {
    const set = new Set<string>();
    if (!activeClue) return set;
    for (let i = 0; i < activeClue.length; i++) {
      const r =
        activeClue.direction === 'across'
          ? activeClue.row
          : activeClue.row + i;
      const c =
        activeClue.direction === 'across'
          ? activeClue.col + i
          : activeClue.col;
      set.add(`${r},${c}`);
    }
    return set;
  }, [activeClue]);

  const isActiveWordSolved = activeClue ? isSlotSolved(activeClue) : false;

  const revealedHintLetterCount = useMemo(() => {
    const prefix = `${puzzle.id}:`;
    let count = 0;
    for (const key of Object.keys(revealedCells)) {
      if (!key.startsWith(prefix) || !revealedCells[key]) continue;
      const coords = key.slice(prefix.length).split(',');
      const r = Number(coords[0]);
      const c = Number(coords[1]);
      const expected = puzzle.grid[r]?.[c];
      if (expected && guesses[key] === expected) {
        count += 1;
      }
    }
    return count;
  }, [puzzle.id, puzzle.grid, revealedCells, guesses]);

  const gridMatrixRef = useRef<HTMLDivElement | null>(null);
  const selectedCellRef = useRef<{
    r: number;
    c: number;
    dir: 'across' | 'down';
  } | null>(null);
  const isGridInputFocusedRef = useRef(false);
  const isPointerDownRef = useRef(false);
  const pointerStartCellRef = useRef<{
    r: number;
    c: number;
    wasAlreadySelected: boolean;
  } | null>(null);
  const pointerResetTimerRef = useRef<number | null>(null);
  const scrollTimersRef = useRef<number[]>([]);
  const scrollRafRef = useRef<number | null>(null);

  const commitSelectedCell = useCallback(
    (
      next:
        | { r: number; c: number; dir: 'across' | 'down' }
        | null
    ) => {
      selectedCellRef.current = next;
      setSelectedCell(next);
    },
    []
  );

  useEffect(() => {
    selectedCellRef.current = selectedCell;
  }, [selectedCell]);

  useEffect(() => {
    return () => {
      if (pointerResetTimerRef.current !== null) {
        window.clearTimeout(pointerResetTimerRef.current);
      }
    };
  }, []);

  const clearScheduledScrolls = useCallback(() => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    for (const tid of scrollTimersRef.current) {
      window.clearTimeout(tid);
    }
    scrollTimersRef.current = [];
  }, []);

  useEffect(() => clearScheduledScrolls, [clearScheduledScrolls]);

  const ensureGridVisibleInViewport = useCallback(
    (
      focusCoords?: { r: number; c: number } | null,
      behavior: ScrollBehavior = 'smooth',
      tolerancePx = 12
    ) => {
      if (typeof window === 'undefined') return;
      const cellEl = focusCoords
        ? document.getElementById(
            `play-${puzzle.id}-${focusCoords.r}-${focusCoords.c}`
          )
        : null;
      centerCellOrGridInViewport({
        cellEl,
        gridEl: gridMatrixRef.current,
        areaEl: gridMatrixRef.current,
        behavior,
        tolerancePx,
      });
    },
    [puzzle.id]
  );

  const scheduleEnsureGridVisible = useCallback(
    (focusCoords?: { r: number; c: number } | null) => {
      if (typeof window === 'undefined') return;
      clearScheduledScrolls();
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        ensureGridVisibleInViewport(focusCoords, 'smooth', 12);
      });
      const t1 = window.setTimeout(
        () => ensureGridVisibleInViewport(focusCoords, 'auto', 12),
        180
      );
      const t2 = window.setTimeout(
        () => ensureGridVisibleInViewport(focusCoords, 'auto', 8),
        420
      );
      scrollTimersRef.current.push(t1, t2);
    },
    [clearScheduledScrolls, ensureGridVisibleInViewport]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewportState = () => {
      if (!isGridInputFocusedRef.current) return;
      requestAnimationFrame(() => {
        ensureGridVisibleInViewport(selectedCellRef.current, 'auto', 8);
      });
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewportState);
    vv?.addEventListener('scroll', syncViewportState);
    window.addEventListener('resize', syncViewportState);
    return () => {
      vv?.removeEventListener('resize', syncViewportState);
      vv?.removeEventListener('scroll', syncViewportState);
      window.removeEventListener('resize', syncViewportState);
    };
  }, [ensureGridVisibleInViewport]);

  const focusCell = (r: number, c: number, dir: 'across' | 'down') => {
    commitSelectedCell({ r, c, dir });
    const el = document.getElementById(
      `play-${puzzle.id}-${r}-${c}`
    ) as HTMLInputElement | null;
    if (el && document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    scheduleEnsureGridVisible({ r, c });
  };

  const handleCellInput = (r: number, c: number, raw: string) => {
    const key = `${puzzle.id}:${r},${c}`;
    const prev = guesses[key] || '';
    const stripped = stripForGrid(raw);
    let cleaned = '';
    if (stripped.length === 0) {
      cleaned = '';
    } else if (stripped.length === 1) {
      cleaned = stripped;
    } else if (prev && stripped[0] === prev) {
      cleaned = stripped.slice(-1);
    } else if (prev && stripped[stripped.length - 1] === prev) {
      cleaned = stripped[0];
    } else {
      cleaned = stripped.slice(-1);
    }

    setGuesses((prevMap) => ({
      ...prevMap,
      [key]: cleaned,
    }));
    setRevealedCells((prevMap) => {
      if (!prevMap[key]) return prevMap;
      const next = { ...prevMap };
      delete next[key];
      return next;
    });
    setCheckedMap((prevMap) => ({ ...prevMap, [puzzle.id]: false }));
    setHintFeedback(null);

    const curSel = selectedCellRef.current;
    if (cleaned && curSel) {
      const dir = activeClue?.direction || curSel.dir;
      const nr = dir === 'down' ? r + 1 : r;
      const nc = dir === 'across' ? c + 1 : c;
      if (
        nr >= 0 &&
        nr < GRID_SIZE &&
        nc >= 0 &&
        nc < GRID_SIZE &&
        puzzle.grid[nr][nc] !== null
      ) {
        focusCell(nr, nc, dir);
        return;
      }
    }
    scheduleEnsureGridVisible({ r, c });
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    r: number,
    c: number
  ) => {
    const dir = activeClue?.direction || selectedCell?.dir || 'across';

    if (e.key === 'Backspace') {
      const key = `${puzzle.id}:${r},${c}`;
      const currentVal = guesses[key] || '';
      if (currentVal) {
        scheduleEnsureGridVisible({ r, c });
        return;
      }

      const pr = dir === 'down' ? r - 1 : r;
      const pc = dir === 'across' ? c - 1 : c;
      if (
        pr >= 0 &&
        pr < GRID_SIZE &&
        pc >= 0 &&
        pc < GRID_SIZE &&
        puzzle.grid[pr][pc] !== null
      ) {
        e.preventDefault();
        focusCell(pr, pc, dir);
      }
      return;
    }

    let dr = 0;
    let dc = 0;
    let nextDir = dir;
    if (e.key === 'ArrowRight') {
      dc = 1;
      nextDir = 'across';
    } else if (e.key === 'ArrowLeft') {
      dc = -1;
      nextDir = 'across';
    } else if (e.key === 'ArrowDown') {
      dr = 1;
      nextDir = 'down';
    } else if (e.key === 'ArrowUp') {
      dr = -1;
      nextDir = 'down';
    } else {
      return;
    }

    e.preventDefault();
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
      if (puzzle.grid[nr][nc] !== null) {
        focusCell(nr, nc, nextDir);
        return;
      }
      nr += dr;
      nc += dc;
    }
  };

  const handleRevealOneLetter = () => {
    if (isPuzzleSolved) return;

    let target: { r: number; c: number; dir: 'across' | 'down' } | null = null;

    if (selectedCell) {
      const selExpected = puzzle.grid[selectedCell.r]?.[selectedCell.c];
      const selVal =
        guesses[`${puzzle.id}:${selectedCell.r},${selectedCell.c}`] || '';
      if (selExpected && selVal !== selExpected) {
        target = selectedCell;
      }
    }

    if (!target && activeClue) {
      for (let i = 0; i < activeClue.length; i++) {
        const r =
          activeClue.direction === 'across'
            ? activeClue.row
            : activeClue.row + i;
        const c =
          activeClue.direction === 'across'
            ? activeClue.col + i
            : activeClue.col;
        const expected = puzzle.grid[r]?.[c];
        if (!expected) continue;
        if ((guesses[`${puzzle.id}:${r},${c}`] || '') !== expected) {
          target = { r, c, dir: activeClue.direction };
          break;
        }
      }
    }

    if (!target) {
      outer: for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const expected = puzzle.grid[r]?.[c];
          if (!expected) continue;
          if ((guesses[`${puzzle.id}:${r},${c}`] || '') !== expected) {
            target = { r, c, dir: selectedCell?.dir || 'across' };
            break outer;
          }
        }
      }
    }

    if (!target) return;

    const expected = puzzle.grid[target.r]?.[target.c];
    if (!expected) return;

    const key = `${puzzle.id}:${target.r},${target.c}`;
    setGuesses((prev) => ({
      ...prev,
      [key]: expected,
    }));
    setRevealedCells((prev) => ({
      ...prev,
      [key]: true,
    }));
    setCheckedMap((prev) => ({ ...prev, [puzzle.id]: false }));
    setHintFeedback(`"${expected}" harfi açıldı.`);
    focusCell(target.r, target.c, target.dir);
  };

  const handleRevealWord = () => {
    if (!activeClue || isActiveWordSolved) return;

    const nextGuesses: Record<string, string> = {};
    const nextRevealed: Record<string, boolean> = {};
    let openedCount = 0;

    for (let i = 0; i < activeClue.length; i++) {
      const r =
        activeClue.direction === 'across'
          ? activeClue.row
          : activeClue.row + i;
      const c =
        activeClue.direction === 'across'
          ? activeClue.col + i
          : activeClue.col;
      const expected = puzzle.grid[r]?.[c];
      if (!expected) continue;
      const key = `${puzzle.id}:${r},${c}`;
      const currentVal = guesses[key] || '';
      if (currentVal !== expected) {
        nextGuesses[key] = expected;
        nextRevealed[key] = true;
        openedCount += 1;
      }
    }

    if (openedCount === 0) return;

    setGuesses((prev) => ({ ...prev, ...nextGuesses }));
    setRevealedCells((prev) => ({ ...prev, ...nextRevealed }));
    setCheckedMap((prev) => ({ ...prev, [puzzle.id]: false }));
    setHintFeedback(
      `${activeClue.number} ${
        activeClue.direction === 'across' ? 'Soldan Sağa' : 'Yukarıdan Aşağıya'
      } kelimesi gösterildi.`
    );
  };

  const handleToggleClueHint = () => {
    if (!activeClue?.hint) return;
    const key = `${puzzle.id}:${activeClue.id}`;
    setShownClueHints((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleReset = () => {
    const prefix = `${puzzle.id}:`;
    setGuesses((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith(prefix)) delete next[k];
      });
      return next;
    });
    setRevealedCells((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith(prefix)) delete next[k];
      });
      return next;
    });
    setShownClueHints((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith(prefix)) delete next[k];
      });
      return next;
    });
    setCheckedMap((prev) => ({ ...prev, [puzzle.id]: false }));
    setCelebratedPuzzles((prev) => {
      if (!prev[puzzle.id]) return prev;
      const next = { ...prev };
      delete next[puzzle.id];
      return next;
    });
    setHintFeedback(null);
  };

  const acrossSlots = puzzle.slots.filter((s) => s.direction === 'across');
  const downSlots = puzzle.slots.filter((s) => s.direction === 'down');
  const isActiveClueHintVisible = Boolean(
    activeClue?.hint && shownClueHints[`${puzzle.id}:${activeClue.id}`]
  );

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 py-6 space-y-6">
      <ConfettiBurst burstKey={confettiState.key} grand={confettiState.grand} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#CFDDC9] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#546B5B] tabular-nums">
            <span>{formatTurkishDate(edition.date)} · Günlük 12×12 Kare Bulmaca</span>
            {isSyncingClues && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#E5F1E2] px-2 py-0.5 text-[11px] font-medium text-[#2E5D34]">
                Sorular güncelleniyor…
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-[#18291E] mt-0.5">
            {edition.editionTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-wrap rounded-lg border border-[#C6D6C1] bg-[#E8F1E4] p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setPlayMode('crossword')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                playMode === 'crossword'
                  ? 'bg-[#243E29] text-[#F6FAF4]'
                  : 'text-[#2D4434] hover:bg-[#DCE9D7]'
              }`}
            >
              1. Kare Bulmaca
            </button>
            <button
              type="button"
              onClick={() => setPlayMode('hidden_sentence')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                playMode === 'hidden_sentence'
                  ? 'bg-[#243E29] text-[#F6FAF4]'
                  : 'text-[#2D4434] hover:bg-[#DCE9D7]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              2. Gizli Cümleli Kare
            </button>
            <button
              type="button"
              onClick={() => setPlayMode('mosaic')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                playMode === 'mosaic'
                  ? 'bg-[#243E29] text-[#F6FAF4]'
                  : 'text-[#2D4434] hover:bg-[#DCE9D7]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              3. Mozaik (12 Parça)
            </button>
          </div>

          {edition.puzzles.length > 1 && (
            <select
              value={selectedPuzzleIndex}
              onChange={(e) => {
                setSelectedPuzzleIndex(Number(e.target.value));
                commitSelectedCell(null);
                setHintFeedback(null);
                setSelectedPieceNum(null);
                setMosaicFeedback(null);
                setHsDragStart(null);
                setHsDragCurrent(null);
                setHsFeedback(null);
              }}
              aria-label="Bulmaca seç"
              className="rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#18291E] focus:border-[#4E7B52] focus:outline-none"
            >
              {edition.puzzles.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {p.title}
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2 text-sm font-semibold tabular-nums text-[#24382A]">
            <Trophy
              className={`w-4 h-4 ${
                (
                  playMode === 'mosaic'
                    ? isMosaicSolved
                    : playMode === 'hidden_sentence'
                      ? isHsSolved
                      : isPuzzleSolved
                )
                  ? 'text-[#4E7B52]'
                  : 'text-[#7D9483]'
              }`}
            />
            <span>
              {playMode === 'mosaic'
                ? `${mosaicCorrectCount} / ${mosaicData.totalPieces} Parça Birleştirildi`
                : playMode === 'hidden_sentence'
                  ? `${hsFoundSlotCount} / ${puzzle.slots.length} Kelime · ${hsCorrectGapCount}/${secondData.gapCount} Gizli Harf`
                  : `${solvedWordCount} / ${puzzle.slots.length} Kelime Çözüldü`}
            </span>
          </div>
        </div>
      </div>

      {/* Mode 2: Interactive Gizli Cümleli Kare Bulmaca */}
      {playMode === 'hidden_sentence' && (
        <div className="rounded-xl border border-[#CFDDC9] bg-[#F9FCF7] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DBE5D6] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#18291E]">
                {puzzle.title} — Gizli Cümleli Kare Bulmaca
              </h2>
              <p className="text-xs text-[#546B5B] mt-0.5">
                Sağda harf sayısına göre verilen kelimeleri 12×12 harf karesinde başlangıç ve bitiş harfine dokunarak (veya sürükleyerek) işaretleyin. Kalan açık kareleri soldan sağa okuyup aşağıdaki gizli cümle kutularına yazın.
              </p>
            </div>
            <button
              type="button"
              onClick={handleHsReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#2A3F31] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Sıfırla
            </button>
          </div>

          <AnimatePresence>
            {isHsSolved && (
              <motion.div
                key={`hs-celebrate-${puzzle.id}`}
                initial={{ opacity: 0, y: -8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[#BBD4B5] bg-[#E5F1E2] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#4E7B52] text-white flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#18291E]">
                      Tebrikler! Gizli cümleyi doğru çözdünüz: “{secondData.sentence}”
                    </div>
                    <div className="text-xs text-[#345439] mt-0.5 tabular-nums">
                      {secondData.gapCount} harfli gizli cümle tamamlandı · {hsFoundSlotCount}/{puzzle.slots.length} kelime işaretlendi
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfettiState((prev) => ({
                      key: prev.key + 1,
                      grand: true,
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#B6CEB0] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#24382A] hover:bg-[#EDF5EB] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PartyPopper className="w-3.5 h-3.5" />
                  Tekrar Kutla
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: 12x12 All-Letter Grid + Action Controls + Hidden Sentence Boxes */}
            <div className="lg:col-span-6 space-y-4">
              <div
                onPointerLeave={() => {
                  if (hsIsDraggingRef.current && hsDragStart) {
                    hsIsDraggingRef.current = false;
                    setHsDragCurrent(null);
                  }
                }}
                className="grid grid-cols-12 gap-0 border-2 border-[#233728] bg-[#233728] rounded-md w-full max-w-[492px] overflow-hidden select-none touch-manipulation"
                style={{
                  gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
                }}
              >
                {secondData.grid.map((row, rIdx) =>
                  row.map((letter, cIdx) => {
                    const coordKey = `${rIdx},${cIdx}`;
                    const isFoundCell = hsFoundCellSet.has(coordKey);
                    const isPreviewCell = hsPreviewCellSet.has(coordKey);
                    const isStartCell =
                      hsDragStart?.r === rIdx && hsDragStart?.c === cIdx;
                    const cellBorderClass = `${
                      cIdx < GRID_SIZE - 1 ? 'border-r border-[#C4D3BF]' : ''
                    } ${
                      rIdx < GRID_SIZE - 1 ? 'border-b border-[#C4D3BF]' : ''
                    }`;

                    return (
                      <button
                        key={`hs-cell-${rIdx}-${cIdx}`}
                        type="button"
                        onPointerDown={() => {
                          hsSkipNextClickRef.current = false;
                          if (!hsDragStart) {
                            hsIsDraggingRef.current = true;
                            setHsDragStart({ r: rIdx, c: cIdx });
                            setHsDragCurrent({ r: rIdx, c: cIdx });
                          }
                        }}
                        onPointerEnter={() => {
                          if (hsIsDraggingRef.current && hsDragStart) {
                            setHsDragCurrent({ r: rIdx, c: cIdx });
                          }
                        }}
                        onPointerUp={() => {
                          if (!hsIsDraggingRef.current || !hsDragStart) return;
                          hsIsDraggingRef.current = false;
                          if (
                            hsDragStart.r !== rIdx ||
                            hsDragStart.c !== cIdx
                          ) {
                            hsSkipNextClickRef.current = true;
                            tryCommitHsSelection(hsDragStart, {
                              r: rIdx,
                              c: cIdx,
                            });
                            setHsDragStart(null);
                            setHsDragCurrent(null);
                          }
                        }}
                        onClick={() => {
                          if (hsSkipNextClickRef.current) {
                            hsSkipNextClickRef.current = false;
                            return;
                          }
                          if (!hsDragStart) {
                            setHsDragStart({ r: rIdx, c: cIdx });
                            setHsDragCurrent({ r: rIdx, c: cIdx });
                            setHsFeedback(
                              'Şimdi kelimenin son harfine tıklayın.'
                            );
                            return;
                          }
                          if (
                            hsDragStart.r === rIdx &&
                            hsDragStart.c === cIdx
                          ) {
                            setHsDragStart(null);
                            setHsDragCurrent(null);
                            return;
                          }
                          if (
                            hsDragStart.r !== rIdx &&
                            hsDragStart.c !== cIdx
                          ) {
                            setHsDragStart({ r: rIdx, c: cIdx });
                            setHsDragCurrent({ r: rIdx, c: cIdx });
                            setHsFeedback(
                              'Aynı satır veya sütundaki son harfe tıklayın.'
                            );
                            return;
                          }
                          tryCommitHsSelection(hsDragStart, {
                            r: rIdx,
                            c: cIdx,
                          });
                          setHsDragStart(null);
                          setHsDragCurrent(null);
                        }}
                        aria-label={`Satır ${rIdx + 1} Sütun ${cIdx + 1} Harf ${letter}`}
                        className={`min-w-0 aspect-square flex items-center justify-center font-mono text-sm font-bold transition-colors cursor-pointer focus:outline-none ${cellBorderClass} ${
                          isStartCell
                            ? 'bg-[#4E7B52] text-white ring-2 ring-inset ring-[#243E29] z-10'
                            : isPreviewCell
                              ? 'bg-[#C3E0BE] text-[#18291E]'
                              : isFoundCell
                                ? 'bg-[#DCEBD8] text-[#285430]'
                                : 'bg-[#FCFDFB] text-[#18291E] hover:bg-[#EFF5ED]'
                        }`}
                      >
                        {letter}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHsChecked((prev) => ({ ...prev, [puzzle.id]: true }));
                      if (isHsSolved) {
                        setHsFeedback(
                          `Harika! Gizli cümle doğru: "${secondData.sentence}"`
                        );
                      } else {
                        setHsFeedback(
                          `${secondData.gapCount} harften ${hsCorrectGapCount} tanesi doğru yerleştirildi.`
                        );
                      }
                    }}
                    className="rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] cursor-pointer whitespace-nowrap"
                  >
                    Kontrol Et
                  </button>
                  <button
                    type="button"
                    onClick={handleHsFindOneWord}
                    disabled={hsFoundSlotCount >= puzzle.slots.length}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Bir Kelime Bul
                  </button>
                  <button
                    type="button"
                    onClick={handleHsRevealGapLetter}
                    disabled={isHsSolved}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Bir Gizli Harf Aç
                  </button>
                </div>
                {hsFeedback && (
                  <p className="text-xs font-medium text-[#2D5E38]">
                    {hsFeedback}
                  </p>
                )}
              </div>

              {/* Hidden Sentence Letter Boxes */}
              <div className="rounded-lg border border-[#CBDAC6] bg-[#FCFDFB] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#18291E]">
                    Gizli Cümle ({secondData.gapCount} Harf)
                  </span>
                  <span className="text-[11px] font-mono text-[#546B5B] tabular-nums">
                    {hsCorrectGapCount}/{secondData.gapCount} harf
                  </span>
                </div>
                <div
                  className="grid gap-[3px] w-full"
                  style={{
                    gridTemplateColumns: `repeat(${
                      secondData.gapCount <= 18
                        ? Math.max(1, secondData.gapCount)
                        : secondData.gapCount <= 34
                          ? Math.ceil(secondData.gapCount / 2)
                          : Math.ceil(secondData.gapCount / 3)
                    }, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: secondData.gapCount }).map((_, idx) => {
                    const val = currentHsGapLetters[idx] || '';
                    const expected = secondData.letters[idx] || '';
                    const showCheck = Boolean(hsChecked[puzzle.id]);
                    const isCorrect =
                      showCheck && val !== '' && val === expected;
                    const isWrong = showCheck && val !== '' && val !== expected;
                    const isRev = Boolean(currentHsRevealedGaps[idx]);

                    return (
                      <input
                        key={`hs-gap-box-${puzzle.id}-${idx}`}
                        id={`hs-gap-${puzzle.id}-${idx}`}
                        type="text"
                        inputMode="text"
                        maxLength={2}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={val}
                        onChange={(e) => handleHsGapInput(idx, e.target.value)}
                        onKeyDown={(e) => handleHsGapKeyDown(e, idx)}
                        aria-label={`Gizli cümle ${idx + 1}. harf`}
                        className={`aspect-square min-w-0 w-full rounded border text-center font-mono text-xs sm:text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-[#4E7B52] ${
                          isHsSolved || isCorrect
                            ? 'border-[#4E7B52] bg-[#E5F2E2] text-[#18291E]'
                            : isWrong
                              ? 'border-[#C55A5A] bg-[#FCEAEA] text-[#8E2A2A]'
                              : isRev
                                ? 'border-[#5C9479] bg-[#E2EFEA] text-[#2D614D]'
                                : 'border-[#8FA892] bg-white text-[#18291E]'
                        }`}
                      />
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#546B5B]">
                  Bulduğunuz kelimeler kareden elendikçe geriye kalan harfler soldan sağa yukarıdan aşağıya gizli cümleyi oluşturur.
                </p>
              </div>
            </div>

            {/* Right: Words Listed by Letter Count */}
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#DBE5D6] pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#18291E]">
                  Bütün Kelimeler (Harf Sayısına Göre)
                </h3>
                <span className="text-[11px] font-mono text-[#546B5B] tabular-nums">
                  {hsFoundSlotCount} / {puzzle.slots.length} bulundu
                </span>
              </div>

              <div className="rounded-lg border border-[#CBDAC6] bg-[#FCFDFB] p-4 space-y-3 max-h-[540px] overflow-y-auto">
                {secondData.wordsByLength.map((group) => (
                  <div key={`hs-grp-${group.length}`} className="space-y-1.5">
                    <div className="text-xs font-bold text-[#18291E]">
                      {group.length} Harfliler ({group.words.length}):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.words.map((word) => {
                        const found = hsFoundWordAnswers.has(word);
                        return (
                          <span
                            key={`hs-w-${group.length}-${word}`}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs transition-colors ${
                              found
                                ? 'border-[#B6D0B2] bg-[#E5F1E2] text-[#4D6C53] line-through'
                                : 'border-[#D3DFCE] bg-[#F6FAF4] text-[#18291E] font-medium'
                            }`}
                          >
                            {word}
                            {found && <Check className="w-3 h-3 text-[#3F6642]" />}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: Interactive 12-Piece Mozaik Bulmaca */}
      {playMode === 'mosaic' && (
        <div className="rounded-xl border border-[#CFDDC9] bg-[#F9FCF7] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DBE5D6] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#18291E]">
                {puzzle.title} — Mozaik Bulmaca (12 Adet Dokuzlu Kare)
              </h2>
              <p className="text-xs text-[#546B5B] mt-0.5">
                Sağdaki ayrılmış 12 adet dokuzlu (3×3) parçadan birini seçip (veya sürükleyip) sol taraftaki boş 3×3 alanlara yerleştirerek 12×12 bulmacayı birleştirin.
              </p>
            </div>
            <button
              type="button"
              onClick={handleMosaicReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#2A3F31] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Karıştır / Sıfırla
            </button>
          </div>

          <AnimatePresence>
            {isMosaicSolved && (
              <motion.div
                key={`mosaic-celebrate-${puzzle.id}`}
                initial={{ opacity: 0, y: -8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[#BBD4B5] bg-[#E5F1E2] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#4E7B52] text-white flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#18291E]">
                      Tebrikler! 12 dokuzlu karenin tamamını doğru birleştirdiniz!
                    </div>
                    <div className="text-xs text-[#345439] mt-0.5 tabular-nums">
                      12×12 mozaik bulmaca tamamlandı ·{' '}
                      {(mosaicHintsUsed[puzzle.id] || 0) === 0
                        ? 'Hiç ipucu kullanılmadan çözüldü'
                        : `${mosaicHintsUsed[puzzle.id]} ipucu kullanıldı`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfettiState((prev) => ({
                      key: prev.key + 1,
                      grand: true,
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#B6CEB0] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#24382A] hover:bg-[#EDF5EB] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PartyPopper className="w-3.5 h-3.5" />
                  Tekrar Kutla
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: 12x12 Assembly Frame */}
            <div className="lg:col-span-6 space-y-4">
              <div className="w-full max-w-[492px] mx-auto lg:mx-0">
                <div className="grid grid-cols-4 border-2 border-[#233728] bg-[#233728] rounded-md overflow-hidden aspect-square">
                  {mosaicData.blocks.map((rowBlocks, br) =>
                    rowBlocks.map((blk, bc) => {
                      const slotKey = `${br},${bc}`;
                      const slotCoord = mosaicData.emptySlotCoords.find(
                        (s) => s.br === br && s.bc === bc
                      );
                      const placedNum = currentMosaicSlots[slotKey];
                      const placedPiece =
                        placedNum !== undefined
                          ? pieceByNumber.get(placedNum)
                          : undefined;
                      const showCheck = Boolean(mosaicChecked[puzzle.id]);
                      const isCorrectSlot =
                        Boolean(placedPiece) &&
                        mosaicCellsEqual(placedPiece!.cells, blk.cells);
                      const isWrongSlot =
                        showCheck && Boolean(placedPiece) && !isCorrectSlot;
                      const isCheckedCorrect =
                        showCheck && Boolean(placedPiece) && isCorrectSlot;
                      const isDragTarget = dragOverSlot === slotKey;

                      const blockBorder = `${
                        bc < 3 ? 'border-r-2 border-r-[#233728]' : ''
                      } ${br < 3 ? 'border-b-2 border-b-[#233728]' : ''}`;

                      if (blk.isAnchor) {
                        return (
                          <div
                            key={`play-mblk-${slotKey}`}
                            title="Sabit başlangıç karesi"
                            className={`relative grid grid-cols-3 bg-[#DCEAD8] ${blockBorder}`}
                          >
                            {blk.cells.map((row, lr) =>
                              row.map((val, lc) => {
                                const inner = `${
                                  lc < BLOCK_SIZE - 1
                                    ? 'border-r border-[#8FA892]'
                                    : ''
                                } ${
                                  lr < BLOCK_SIZE - 1
                                    ? 'border-b border-[#8FA892]'
                                    : ''
                                }`;
                                if (val === null) {
                                  return (
                                    <div
                                      key={`play-mc-${slotKey}-${lr}-${lc}`}
                                      className={`bg-[#233728] ${inner}`}
                                    />
                                  );
                                }
                                return (
                                  <div
                                    key={`play-mc-${slotKey}-${lr}-${lc}`}
                                    className={`bg-[#DCEAD8] flex items-center justify-center font-mono text-xs sm:text-sm font-bold text-[#18291E] select-none ${inner}`}
                                  >
                                    {val}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        );
                      }

                      return (
                        <button
                          key={`play-mblk-${slotKey}`}
                          type="button"
                          onClick={() => handleMosaicSlotClick(br, bc)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverSlot !== slotKey) {
                              setDragOverSlot(slotKey);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverSlot === slotKey) {
                              setDragOverSlot(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverSlot(null);
                            const raw = e.dataTransfer.getData('text/plain');
                            const pNum = Number(raw);
                            if (Number.isInteger(pNum) && pieceByNumber.has(pNum)) {
                              placePieceIntoSlot(pNum, slotKey);
                            }
                          }}
                          aria-label={
                            placedPiece
                              ? `Alan ${slotCoord?.slotNumber ?? ''}: Parça ${placedPiece.pieceNumber} yerleştirildi. Kaldırmak için tıklayın.`
                              : `Alan ${slotCoord?.slotNumber ?? ''}: Boş 3×3 yerleştirme alanı`
                          }
                          className={`relative grid grid-cols-3 text-left transition-colors cursor-pointer focus:outline-none ${blockBorder} ${
                            isDragTarget
                              ? 'bg-[#CEE5CA] ring-2 ring-inset ring-[#3B6B40]'
                              : isWrongSlot
                                ? 'bg-[#FCEAEA] ring-2 ring-inset ring-[#C55A5A]'
                                : isCheckedCorrect || isMosaicSolved
                                  ? 'bg-[#E5F2E2] ring-1 ring-inset ring-[#4E7B52]'
                                  : selectedPieceNum !== null
                                    ? 'bg-[#F3F8F1] hover:bg-[#DFECDC]'
                                    : 'bg-[#FCFDFB] hover:bg-[#F1F6EF]'
                          }`}
                        >
                          {!placedPiece && slotCoord && (
                            <span className="pointer-events-none absolute top-0.5 left-1 z-10 text-[9px] font-mono font-bold text-[#6C8272]">
                              Alan {slotCoord.slotNumber}
                            </span>
                          )}
                          {placedPiece && (
                            <span className="pointer-events-none absolute bottom-0.5 right-1 z-10 rounded bg-[#243E29]/85 px-1 text-[8px] font-mono font-bold text-white leading-tight">
                              P{placedPiece.pieceNumber}
                            </span>
                          )}
                          {Array.from({ length: BLOCK_SIZE }).map((_, lr) =>
                            Array.from({ length: BLOCK_SIZE }).map((__, lc) => {
                              const val = placedPiece
                                ? placedPiece.cells[lr]?.[lc]
                                : '';
                              const inner = `${
                                lc < BLOCK_SIZE - 1
                                  ? `border-r ${placedPiece ? 'border-[#647E68]' : 'border-[#DCE6D8]'}`
                                  : ''
                              } ${
                                lr < BLOCK_SIZE - 1
                                  ? `border-b ${placedPiece ? 'border-[#647E68]' : 'border-[#DCE6D8]'}`
                                  : ''
                              }`;

                              if (!placedPiece) {
                                return (
                                  <div
                                    key={`play-empty-${slotKey}-${lr}-${lc}`}
                                    className={inner}
                                  />
                                );
                              }
                              if (val === null) {
                                return (
                                  <div
                                    key={`play-placed-${slotKey}-${lr}-${lc}`}
                                    className={`bg-[#233728] ${inner}`}
                                  />
                                );
                              }
                              return (
                                <div
                                  key={`play-placed-${slotKey}-${lr}-${lc}`}
                                  className={`flex items-center justify-center font-mono text-xs sm:text-sm font-bold text-[#18291E] select-none ${inner}`}
                                >
                                  {val}
                                </div>
                              );
                            })
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMosaicCheck}
                    className="rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] cursor-pointer whitespace-nowrap"
                  >
                    Kontrol Et
                  </button>
                  <button
                    type="button"
                    onClick={handleMosaicHint}
                    disabled={isMosaicSolved}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Bir Parça Yerleştir
                  </button>
                </div>
                {mosaicFeedback && (
                  <p className="text-xs font-medium text-[#2D5E38]">
                    {mosaicFeedback}
                  </p>
                )}
              </div>
            </div>

            {/* Right: 12 Separated 3x3 Pieces Pool */}
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#DBE5D6] pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#18291E]">
                  Ayrılmış 12 Dokuzlu Kare ({mosaicData.totalPieces - placedPieceNumbers.size} kalan)
                </h3>
                <span className="text-[11px] text-[#546B5B]">
                  {selectedPieceNum !== null
                    ? `Parça ${selectedPieceNum} seçili — boş alana dokunun`
                    : 'Önce parça seçin veya sürükleyin'}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {mosaicData.pieces.map((piece) => {
                  const isPlaced = placedPieceNumbers.has(piece.pieceNumber);
                  const isSelected = selectedPieceNum === piece.pieceNumber;
                  return (
                    <button
                      key={`tray-piece-${piece.pieceNumber}`}
                      type="button"
                      draggable={!isPlaced}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'text/plain',
                          String(piece.pieceNumber)
                        );
                        setSelectedPieceNum(piece.pieceNumber);
                      }}
                      onClick={() => {
                        if (isPlaced) {
                          // Clicking a placed piece in the tray returns it to the tray
                          setMosaicPlacements((prev) => {
                            const nextMap = { ...(prev[puzzle.id] || {}) };
                            for (const [k, v] of Object.entries(nextMap)) {
                              if (v === piece.pieceNumber) delete nextMap[k];
                            }
                            return { ...prev, [puzzle.id]: nextMap };
                          });
                          setMosaicChecked((prev) => ({
                            ...prev,
                            [puzzle.id]: false,
                          }));
                          setSelectedPieceNum(piece.pieceNumber);
                          return;
                        }
                        setSelectedPieceNum((prev) =>
                          prev === piece.pieceNumber ? null : piece.pieceNumber
                        );
                      }}
                      className={`rounded-lg border p-2 flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#3B6B40] bg-[#D6E8D2] ring-2 ring-[#4E7B52] shadow-sm'
                          : isPlaced
                            ? 'border-dashed border-[#CBD8C6] bg-[#EFF4ED] opacity-50 hover:opacity-80'
                            : 'border-dashed border-[#8EA88E] bg-[#FCFDFB] hover:border-[#4E7B52] hover:bg-[#EDF4EB]'
                      }`}
                    >
                      <span className="font-mono text-[11px] font-bold text-[#243E29]">
                        Parça {piece.pieceNumber}
                        {isPlaced ? ' ✓' : ''}
                      </span>
                      <div className="grid grid-cols-3 border border-[#233728] bg-white pointer-events-none">
                        {piece.cells.map((row, lr) =>
                          row.map((val, lc) => {
                            const cellBorder = `${
                              lc < BLOCK_SIZE - 1
                                ? 'border-r border-[#8CA58F]'
                                : ''
                            } ${
                              lr < BLOCK_SIZE - 1
                                ? 'border-b border-[#8CA58F]'
                                : ''
                            }`;
                            if (val === null) {
                              return (
                                <div
                                  key={`tray-pc-${piece.pieceNumber}-${lr}-${lc}`}
                                  className={`w-[22px] h-[22px] bg-[#233728] ${cellBorder}`}
                                />
                              );
                            }
                            return (
                              <div
                                key={`tray-pc-${piece.pieceNumber}-${lr}-${lc}`}
                                className={`w-[22px] h-[22px] bg-white flex items-center justify-center font-mono text-[11px] font-bold text-[#18291E] ${cellBorder}`}
                              >
                                {val}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active 12x12 Playable Board */}
      {playMode === 'crossword' && (
      <div className="rounded-xl border border-[#CFDDC9] bg-[#F9FCF7] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DBE5D6] pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#18291E]">
              {puzzle.title}
            </h2>
            <p className="text-xs text-[#546B5B] mt-0.5 tabular-nums">
              {puzzle.theme ? `Tema: ${puzzle.theme} · ` : ''}12×12
              {revealedHintLetterCount > 0
                ? ` · ${revealedHintLetterCount} ipucu harfi açıldı`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#2A3F31] hover:bg-[#E7EFE4] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sıfırla
          </button>
        </div>

        <AnimatePresence>
          {isPuzzleSolved && (
            <motion.div
              key={`celebrate-${puzzle.id}`}
              initial={{ opacity: 0, y: -8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.985 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#BBD4B5] bg-[#E5F1E2] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#4E7B52] text-white flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-[#18291E]">
                    Harika! 12×12 kare bulmacayı eksiksiz tamamladınız!
                  </div>
                  <div className="text-xs text-[#345439] mt-0.5 tabular-nums">
                    {puzzle.slots.length} kelime tamamlandı ·{' '}
                    {revealedHintLetterCount === 0
                      ? 'Hiç harf ipucu açılmadan çözüldü'
                      : `${revealedHintLetterCount} ipucu harfi kullanıldı`}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setConfettiState((prev) => ({
                    key: prev.key + 1,
                    grand: true,
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#B6CEB0] bg-[#FCFDFB] px-3 py-1.5 text-xs font-medium text-[#24382A] hover:bg-[#EDF5EB] cursor-pointer whitespace-nowrap shrink-0"
              >
                <PartyPopper className="w-3.5 h-3.5" />
                Tekrar Kutla
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {activeClue ? (
          <div className="rounded-lg bg-[#243E29] text-[#F4F9F2] px-4 py-3 text-sm space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-[#BCE0B8] mr-2 tabular-nums">
                  {activeClue.number}{' '}
                  {activeClue.direction === 'across'
                    ? 'Soldan Sağa'
                    : 'Yukarıdan Aşağıya'}{' '}
                  ({activeClue.length} harf):
                </span>
                <span>
                  {activeClue.clue || `${activeClue.length} harfli Türkçe sözcük`}
                </span>
              </div>
              {activeClue.hint && (
                <button
                  type="button"
                  onClick={handleToggleClueHint}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#BCE0B8] hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {isActiveClueHintVisible ? 'İpucunu Gizle' : 'Yazılı İpucu'}
                </button>
              )}
            </div>
            {isActiveClueHintVisible && (
              <div className="text-xs text-[#DCEAD8] border-t border-[#36563D] pt-1.5">
                <span className="font-semibold text-[#BCE0B8] mr-1.5">
                  İpucu:
                </span>
                {activeClue.hint}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-[#C8D8C2] bg-[#EAEFE7] px-4 py-2.5 text-xs text-[#465C4E]">
            İpucu ve kelime araçlarını kullanmak için ızgaradan bir kutucuk veya
            yandaki listeden bir soru seçin.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div ref={gridMatrixRef} className="pb-1">
              <div
                className="grid grid-cols-12 gap-0 border-2 border-[#233728] bg-[#233728] rounded-md w-full max-w-[492px] overflow-hidden touch-manipulation"
                style={{
                  gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
                }}
              >
                {puzzle.grid.map((row, rIdx) =>
                  row.map((expected, cIdx) => {
                    const num = cellNumbers[`${rIdx},${cIdx}`];
                    const cellBorderClass = `${
                      cIdx < GRID_SIZE - 1 ? 'border-r border-[#364D3B]' : ''
                    } ${
                      rIdx < GRID_SIZE - 1 ? 'border-b border-[#364D3B]' : ''
                    }`;

                    if (expected === null) {
                      return (
                        <div
                          key={`${rIdx}-${cIdx}`}
                          className={`min-w-0 aspect-square bg-[#233728] ${cellBorderClass}`}
                        />
                      );
                    }
                    const key = `${puzzle.id}:${rIdx},${cIdx}`;
                    const val = guesses[key] || '';
                    const isSel =
                      selectedCell?.r === rIdx && selectedCell?.c === cIdx;
                    const isInActiveWord = activeWordCells.has(
                      `${rIdx},${cIdx}`
                    );
                    const isRevealed =
                      Boolean(revealedCells[key]) && val === expected;
                    const showCheck = checkedMap[puzzle.id];
                    const isCorrect =
                      showCheck && val !== '' && val === expected;
                    const isWrong = showCheck && val !== '' && val !== expected;

                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        className={`relative min-w-0 aspect-square transition-colors ${cellBorderClass} ${
                          isSel
                            ? 'bg-[#C3E0BE] ring-2 ring-inset ring-[#3B6B40] z-10'
                            : isPuzzleSolved
                              ? 'bg-[#E5F2E2]'
                              : isCorrect
                                ? 'bg-[#E2EFE0]'
                                : isWrong
                                  ? 'bg-[#FCEAEA]'
                                  : isInActiveWord
                                    ? 'bg-[#DFECDC]'
                                    : isRevealed
                                      ? 'bg-[#E2EFEA]'
                                      : 'bg-[#FCFDFB]'
                        }`}
                      >
                        {num && (
                          <span className="pointer-events-none absolute top-[1px] left-[2px] text-[6.5px] sm:text-[7px] font-mono font-normal leading-none text-[#68806F]/80 select-none">
                            {num}
                          </span>
                        )}
                        <input
                          id={`play-${puzzle.id}-${rIdx}-${cIdx}`}
                          type="text"
                          inputMode="text"
                          enterKeyHint="done"
                          maxLength={2}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          value={val}
                          onPointerDown={() => {
                            if (pointerResetTimerRef.current !== null) {
                              window.clearTimeout(pointerResetTimerRef.current);
                              pointerResetTimerRef.current = null;
                            }
                            isPointerDownRef.current = true;
                            const prev = selectedCellRef.current;
                            pointerStartCellRef.current = {
                              r: rIdx,
                              c: cIdx,
                              wasAlreadySelected:
                                prev?.r === rIdx && prev?.c === cIdx,
                            };
                          }}
                          onPointerUp={() => {
                            if (pointerResetTimerRef.current !== null) {
                              window.clearTimeout(pointerResetTimerRef.current);
                            }
                            pointerResetTimerRef.current = window.setTimeout(
                              () => {
                                pointerResetTimerRef.current = null;
                                isPointerDownRef.current = false;
                                pointerStartCellRef.current = null;
                              },
                              300
                            );
                          }}
                          onPointerCancel={() => {
                            isPointerDownRef.current = false;
                            pointerStartCellRef.current = null;
                          }}
                          onFocus={() => {
                            isGridInputFocusedRef.current = true;
                            if (!isPointerDownRef.current) {
                              const prev = selectedCellRef.current;
                              if (prev?.r !== rIdx || prev?.c !== cIdx) {
                                commitSelectedCell({
                                  r: rIdx,
                                  c: cIdx,
                                  dir: prev?.dir || 'across',
                                });
                              }
                              scheduleEnsureGridVisible({ r: rIdx, c: cIdx });
                            }
                          }}
                          onBlur={(e) => {
                            const nextEl =
                              e.relatedTarget as HTMLElement | null;
                            if (nextEl?.id?.startsWith('play-')) return;
                            window.setTimeout(() => {
                              const activeEl =
                                document.activeElement as HTMLElement | null;
                              if (!activeEl?.id?.startsWith('play-')) {
                                isGridInputFocusedRef.current = false;
                              }
                            }, 60);
                          }}
                          onClick={(e) => {
                            if (pointerResetTimerRef.current !== null) {
                              window.clearTimeout(pointerResetTimerRef.current);
                              pointerResetTimerRef.current = null;
                            }
                            isPointerDownRef.current = false;
                            const startInfo = pointerStartCellRef.current;
                            pointerStartCellRef.current = null;

                            const prev = selectedCellRef.current;
                            const wasAlreadySelected =
                              startInfo &&
                              startInfo.r === rIdx &&
                              startInfo.c === cIdx
                                ? startInfo.wasAlreadySelected
                                : prev?.r === rIdx && prev?.c === cIdx;

                            if (wasAlreadySelected) {
                              const nextDir: 'across' | 'down' =
                                prev?.dir === 'across' ? 'down' : 'across';
                              commitSelectedCell({
                                r: rIdx,
                                c: cIdx,
                                dir: nextDir,
                              });
                            } else {
                              commitSelectedCell({
                                r: rIdx,
                                c: cIdx,
                                dir: 'across',
                              });
                            }
                            if (document.activeElement !== e.currentTarget) {
                              e.currentTarget.focus({ preventScroll: true });
                            }
                            scheduleEnsureGridVisible({ r: rIdx, c: cIdx });
                          }}
                          onKeyDown={(e) => handleCellKeyDown(e, rIdx, cIdx)}
                          onChange={(e) =>
                            handleCellInput(rIdx, cIdx, e.target.value)
                          }
                          aria-label={`Satır ${rIdx + 1} Sütun ${cIdx + 1}`}
                          className={`min-w-0 w-full h-full bg-transparent text-center font-mono text-sm font-bold uppercase leading-none focus:outline-none pt-1.5 caret-[#3B6B40] touch-manipulation ${
                            isRevealed
                              ? 'text-[#2D614D] underline decoration-[#5C9479]/80 decoration-dotted underline-offset-2'
                              : 'text-[#18291E]'
                          }`}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCheckedMap((prev) => ({ ...prev, [puzzle.id]: true }));
                    setHintFeedback(null);
                  }}
                  className="rounded-lg bg-[#4E7B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3F6642] cursor-pointer whitespace-nowrap"
                >
                  Kontrol Et
                </button>
                <button
                  type="button"
                  onClick={handleRevealOneLetter}
                  disabled={isPuzzleSolved}
                  title="Seçili kutucuktaki veya aktif kelimedeki sıradaki harfi açar"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Bir Harf Aç
                </button>
                <button
                  type="button"
                  onClick={handleRevealWord}
                  disabled={!activeClue || isActiveWordSolved}
                  title={
                    activeClue
                      ? 'Seçili kelimenin tüm harflerini gösterir'
                      : 'Önce bir kelime seçin'
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6C1] bg-[#FCFDFB] px-3 py-2 text-xs font-medium text-[#24382A] hover:bg-[#E7EFE4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Kelimeyi Göster
                </button>
                {activeClue?.hint && (
                  <button
                    type="button"
                    onClick={handleToggleClueHint}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap ${
                      isActiveClueHintVisible
                        ? 'border-[#96B993] bg-[#E5F1E2] text-[#1D3B22]'
                        : 'border-[#C6D6C1] bg-[#FCFDFB] text-[#24382A] hover:bg-[#E7EFE4]'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    Yazılı İpucu
                  </button>
                )}
              </div>

              {hintFeedback && (
                <p className="text-xs text-[#2D5E38] font-medium">
                  {hintFeedback}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs max-h-[560px] overflow-y-auto pr-1">
            <div>
              <h3 className="font-semibold text-[#18291E] mb-2 border-b border-[#DBE5D6] pb-1.5">
                Soldan Sağa ({acrossSlots.length})
              </h3>
              <ul className="space-y-2">
                {acrossSlots.map((s) => {
                  const solved = isSlotSolved(s);
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setHintFeedback(null);
                          focusCell(s.row, s.col, 'across');
                        }}
                        className={`flex items-start gap-1.5 text-left leading-relaxed cursor-pointer w-full rounded px-1.5 py-0.5 transition-colors ${
                          activeClue?.id === s.id
                            ? 'font-semibold text-[#1E3B23] bg-[#E3EEE0]'
                            : solved
                              ? 'text-[#738A79] hover:text-[#344A3C]'
                              : 'text-[#2D4234] hover:text-[#18291E] hover:bg-[#EDF4EB]'
                        }`}
                      >
                        <span className="flex-1">
                          <strong className="font-mono text-[#18291E] mr-1.5 tabular-nums">
                            {s.number}.
                          </strong>
                          <span className={solved ? 'line-through' : ''}>
                            {s.clue || 'Soru bekleniyor'}
                          </span>
                        </span>
                        {solved && (
                          <Check className="w-3.5 h-3.5 text-[#4E7B52] shrink-0 mt-0.5" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="font-semibold text-[#18291E] mb-2 border-b border-[#DBE5D6] pb-1.5">
                Yukarıdan Aşağıya ({downSlots.length})
              </h3>
              <ul className="space-y-2">
                {downSlots.map((s) => {
                  const solved = isSlotSolved(s);
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setHintFeedback(null);
                          focusCell(s.row, s.col, 'down');
                        }}
                        className={`flex items-start gap-1.5 text-left leading-relaxed cursor-pointer w-full rounded px-1.5 py-0.5 transition-colors ${
                          activeClue?.id === s.id
                            ? 'font-semibold text-[#1E3B23] bg-[#E3EEE0]'
                            : solved
                              ? 'text-[#738A79] hover:text-[#344A3C]'
                              : 'text-[#2D4234] hover:text-[#18291E] hover:bg-[#EDF4EB]'
                        }`}
                      >
                        <span className="flex-1">
                          <strong className="font-mono text-[#18291E] mr-1.5 tabular-nums">
                            {s.number}.
                          </strong>
                          <span className={solved ? 'line-through' : ''}>
                            {s.clue || 'Soru bekleniyor'}
                          </span>
                        </span>
                        {solved && (
                          <Check className="w-3.5 h-3.5 text-[#4E7B52] shrink-0 mt-0.5" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
