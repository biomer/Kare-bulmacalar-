import type { DailyEdition } from '../types/puzzle';
import {
  createDailyEditionForDate,
  editionNeedsAiClues,
} from './dailyEditionGenerator';
import { getTodayIsoDate, normalizeClueTerminology } from './turkish';

const STORAGE_KEY = 'kare_bulmaca_12x12_v3';
const LEGACY_STORAGE_KEY = 'dortlu_bulmaca_12x12_v2';

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function createBlankEdition(
  date = getTodayIsoDate(),
  salt = Math.floor(Math.random() * 100000) + 1
): DailyEdition {
  return createDailyEditionForDate(date, salt);
}

export function createStarterEdition(date = getTodayIsoDate()): DailyEdition {
  return createDailyEditionForDate(date, 0);
}

function normalizeLoadedEdition(ed: DailyEdition): DailyEdition {
  const normalizedPuzzles = (Array.isArray(ed.puzzles) ? ed.puzzles : []).map(
    (p) => ({
      ...p,
      title: (p.title || '12×12 Kare Bulmaca')
        .replace(/dörtlü\s+bulmaca/gi, 'Kare Bulmaca')
        .replace(/remix/gi, '')
        .trim(),
      slots: Array.isArray(p.slots)
        ? p.slots.map((s) => ({
            ...s,
            id: `slot_${s.direction}_${s.row}_${s.col}`,
            clue: normalizeClueTerminology(s.clue || ''),
            hint: normalizeClueTerminology(s.hint || ''),
            suggestedClue: s.suggestedClue
              ? normalizeClueTerminology(s.suggestedClue)
              : s.suggestedClue,
          }))
        : [],
    })
  );

  const hasEditsInExtraSlots = normalizedPuzzles
    .slice(1)
    .some((p) =>
      p.slots.some(
        (s) =>
          s.status === 'duzenlendi' ||
          s.status === 'onaylandi' ||
          Boolean(s.clue?.trim())
      )
    );
  const isLegacyPack = normalizedPuzzles.length > 1 && !hasEditsInExtraSlots;

  const finalPuzzles = isLegacyPack
    ? [
        {
          ...normalizedPuzzles[0],
          slotIndex: 1,
          title:
            normalizedPuzzles[0].title === '1. Kare Bulmaca (12×12)'
              ? '12×12 Kare Bulmaca'
              : normalizedPuzzles[0].title,
        },
      ]
    : normalizedPuzzles.length > 0
      ? normalizedPuzzles
      : createStarterEdition(ed.date || getTodayIsoDate()).puzzles;

  const cleanTitle = (ed.editionTitle || 'Kare Bulmaca')
    .replace(/Günlük 4 Kare Bulmaca \(12×12\)/gi, 'Kare Bulmaca')
    .replace(/Dörtlü Bulmaca/gi, 'Kare Bulmaca')
    .replace(/Remix/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const normalized: DailyEdition = {
    ...ed,
    editionTitle: cleanTitle || 'Kare Bulmaca',
    puzzles: finalPuzzles,
  };

  if (!normalized.clueSource) {
    normalized.clueSource = editionNeedsAiClues(normalized) ? 'fallback' : 'ai';
  }

  return normalized;
}

export function loadEditions(): DailyEdition[] {
  const today = getTodayIsoDate();
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    }
    if (!raw) {
      const starter = createStarterEdition(today);
      saveEditions([starter]);
      return [starter];
    }

    const parsed = JSON.parse(raw) as DailyEdition[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const starter = createStarterEdition(today);
      saveEditions([starter]);
      return [starter];
    }

    const normalizedList = parsed.map(normalizeLoadedEdition);
    const hasToday = normalizedList.some((ed) => ed.date === today);

    // Drop legacy unedited sample puzzle that had completely blank clues
    const cleanedList = normalizedList.filter((ed) => {
      if (ed.date === today) return true;
      const slots = ed.puzzles[0]?.slots || [];
      const hasAnyClue = slots.some((s) => Boolean(s.clue?.trim()));
      return hasAnyClue;
    });

    const finalList = hasToday
      ? cleanedList
      : [createStarterEdition(today), ...cleanedList];

    saveEditions(finalList);
    return finalList;
  } catch {
    return [createStarterEdition(today)];
  }
}

export function saveEditions(editions: DailyEdition[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(editions));
  } catch {
    // Ignore quota errors
  }
}
