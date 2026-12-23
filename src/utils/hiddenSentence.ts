import type { DailyPuzzle } from '../types/puzzle.ts';
import { GRID_SIZE } from './crossword12x12.ts';
import { stripForGrid } from './turkish.ts';

/**
 * Curated catalog of genuine, grammatical, meaningful Turkish sentences,
 * proverbs, and aphorisms covering lengths from 5 letters up to 35+ letters.
 * Combined dynamically via exact subset-sum to fit ANY number of gap cells.
 */
const TURKISH_MEANINGFUL_SENTENCES: string[] = [
  // Short clauses / sentences (5 - 14 letters)
  'İyi ol.',
  'Umut et.',
  'Sevgi kalır.',
  'Oku ve yaz.',
  'Bilgi güç.',
  'Emek yüce.',
  'Hayat güzel.',
  'İlim ışıktır.',
  'Bilgi güçtür.',
  'Sabır acıdır.',
  'Az söz çok iş.',
  'Çok oku düşün.',
  'Umut ekmektir.',
  'Bilgi ışıktır.',
  'Emek yücedir.',
  'Hayat güzeldir.',
  'Huzur içimizde.',
  'İyilik kazanır.',
  'Sevgiyle yaşa.',
  'Gülümse yeter.',
  'Vakit nakittir.',
  'İki elin sesi var.',
  'Bir elin nesi var.',
  'Çok oku çok düşün.',
  'Okumak güzeldir.',
  'Sabır güzeldir.',
  'Her şey yolunda.',

  // Medium sentences & proverbs (15 - 24 letters)
  'İyi düşün iyi yaşa.',
  'Söz uçar yazı kalır.',
  'İnsan umutla yaşar.',
  'Gönül sohbet ister.',
  'Ağaç yaşken eğilir.',
  'Yolcu yolunda gerek.',
  'Gülümse hayat güzel.',
  'İyilik yap denize at.',
  'Doğa bize emanettir.',
  'Kitap en iyi dosttur.',
  'Okumak özgürlüktür.',
  'Bilgi aklın ışığıdır.',
  'Sevgi her kapıyı açar.',
  'Akıl akıldan üstündür.',
  'Sözünde duran kazanır.',
  'Sanat ruhun gıdasıdır.',
  'Müzik ruhu dinlendirir.',
  'Ümit fakirin ekmeğidir.',
  'Ne ekersen onu biçersin.',
  'Doğru söz yemin istemez.',
  'İnsan insanın yurdudur.',
  'Birlikten kuvvet doğar.',
  'Azim ile her engel aşılır.',
  'Adalet mülkün temelidir.',
  'Yurtta sulh cihanda sulh.',
  'İyi niyet her kapıyı açar.',
  'Hayat kısa kuşlar uçuyor.',
  'Her şeyin başı sağlıktır.',
  'İşleyen demir pas tutmaz.',
  'İyilik eden iyilik bulur.',
  'Emek olmadan yemek olmaz.',
  'Damlaya damlaya göl olur.',
  'İlim Çin’de de olsa alınız.',
  'Kalem kılıçtan keskindir.',
  'Sabır ile koruk helva olur.',
  'Sakla samanı gelir zamanı.',
  'Güzel gören güzel düşünür.',
  'Dost kara günde belli olur.',
  'Kardeşlik en güçlü bağdır.',
  'Akıl yaşta değil baştadır.',
  'Vatan sevgisi imandandır.',
  'Saygı sevginin temelidir.',
  'Güzel söz kalbe şifa verir.',
  'Güzel ahlak en büyük süstür.',
  'Doğruluk en iyi siyasettir.',
  'Sevgiyle bakan güzel görür.',
  'Güneş her gün yeniden doğar.',
  'Okuyan insan dünyayı tanır.',
  'Okumak en güzel yolculuktur.',
  'Zaman en büyük öğretmendir.',
  'Merak bilimin ilk adımıdır.',
  'Umut hiçbir zaman tükenmez.',
  'Söz gümüşse sükût altındır.',
  'Bilgi paylaştıkça çoğalır.',
  'Denize düşen yılana sarılır.',
  'Doğayı koru geleceği kurtar.',
  'Her yeni gün yeni bir umuttur.',
  'Mutluluk paylaştıkça büyür.',
  'Zamanı iyi kullanan kazanır.',

  // Longer sentences & proverbs (25 - 35 letters)
  'Bugünün işini yarına bırakma.',
  'Gülü seven dikenine katlanır.',
  'Temiz kalp en güzel hazinedir.',
  'Düşünerek konuşmak erdemdir.',
  'Sükût bazen en derin cevaptır.',
  'Yarına umutla bakmak gerekir.',
  'Kalpten gelen söz kalbe işler.',
  'Barış içinde yaşamak güzeldir.',
  'Huzur insanın kendi içindedir.',
  'Çalışan demir her zaman parlar.',
  'Erdem insanı yücelten ışıktır.',
  'Her gün yeni bir başlangıçtır.',
  'Sabır kurtuluşun anahtarıdır.',
  'Çaba gösteren mutlaka başarır.',
  'Kanaat tükenmez bir hazinedir.',
  'İyilik yapan daima huzur bulur.',
  'Güneş girmeyen eve doktor girer.',
  'Küçük adımlar büyük yollar açar.',
  'Sabırla yürüyen menzile ulaşır.',
  'Emek ve sabır zaferin temelidir.',
  'Sabreden derviş muradına ermiş.',
  'İyi bir kitap iyi bir arkadaştır.',
  'Sabahın hayrı geceden bellidir.',
  'Her karanlığın bir sabahı vardır.',
  'Çalışmak başarının anahtarıdır.',
  'Güçlü yarınlar bilgiyle kurulur.',
  'Bilgili insan yolunu aydınlatır.',
  'Kitaplar sessiz öğretmenlerdir.',
  'Gönül hoşluğu en büyük servettir.',
  'Sevgi ve saygı toplumu birleştirir.',
  'Hoşgörü kalpleri birbirine bağlar.',
  'Hayal kurmak başarmanın yarısıdır.',
  'Tatlı dil yılanı deliğinden çıkarır.',
  'Bilmemek ayıp değil öğrenmemek ayıp.',
  'Bilim ve sanat hayatı güzelleştirir.',
  'Gerçek zenginlik gönül zenginliğidir.',
  'Düşünmek ruhun kendiyle konuşmasıdır.',
];

interface SentenceEntry {
  text: string;
  letters: string;
  length: number;
}

const CATALOG: SentenceEntry[] = (() => {
  const seen = new Set<string>();
  const entries: SentenceEntry[] = [];
  for (const raw of TURKISH_MEANINGFUL_SENTENCES) {
    const clean = raw.trim();
    const letters = stripForGrid(clean);
    if (!letters || seen.has(clean)) continue;
    seen.add(clean);
    entries.push({ text: clean, letters, length: letters.length });
  }
  return entries;
})();

export interface GapCoord {
  r: number;
  c: number;
}

export function getGapCoordinates(grid: (string | null)[][]): GapCoord[] {
  const coords: GapCoord[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const val = grid[r]?.[c];
      if (val === null || val === '') {
        coords.push({ r, c });
      }
    }
  }
  return coords;
}

/**
 * Finds meaningful single or combined Turkish sentences whose stripped letter count
 * matches `targetLength` exactly.
 */
export function findExactHiddenSentences(
  targetLength: number,
  maxResults = 16
): string[] {
  if (targetLength <= 0) return [];

  const results: string[] = [];
  const seenJoined = new Set<string>();
  const pushResult = (text: string) => {
    if (results.length >= maxResults) return;
    if (seenJoined.has(text)) return;
    seenJoined.add(text);
    results.push(text);
  };

  // 1. Exact single sentence matches
  for (const entry of CATALOG) {
    if (entry.length === targetLength) {
      pushResult(entry.text);
      if (results.length >= maxResults) return results;
    }
  }

  // 2. Exact two-sentence combinations (distinct entries)
  for (let i = 0; i < CATALOG.length; i++) {
    const a = CATALOG[i];
    if (a.length >= targetLength) continue;
    const needed = targetLength - a.length;
    for (let j = i + 1; j < CATALOG.length; j++) {
      const b = CATALOG[j];
      if (b.length === needed) {
        pushResult(`${a.text} ${b.text}`);
        if (results.length >= maxResults) return results;
      }
    }
  }

  // 3. Multi-sentence exact subset-sum DP for larger gap counts (e.g. partially empty grid)
  const dp: Array<number[] | null> = Array(targetLength + 1).fill(null);
  dp[0] = [];
  for (let i = 0; i < CATALOG.length; i++) {
    const item = CATALOG[i];
    for (let s = targetLength; s >= item.length; s--) {
      if (dp[s] === null && dp[s - item.length] !== null) {
        dp[s] = [...dp[s - item.length]!, i];
      }
    }
    if (dp[targetLength] !== null) break;
  }

  if (dp[targetLength] !== null) {
    pushResult(dp[targetLength]!.map((idx) => CATALOG[idx].text).join(' '));
  }

  // Fallback for edge cases like 1-4 gap cells
  if (results.length === 0) {
    const fallbackWord = 'BİLGİ';
    let composed = '';
    while (stripForGrid(composed).length < targetLength) {
      composed = composed ? `${composed} OKU.` : 'OKU.';
    }
    const letters = stripForGrid(composed);
    if (letters.length === targetLength) {
      pushResult(composed);
    } else {
      pushResult(fallbackWord.slice(0, targetLength));
    }
  }

  return results;
}

export function getWordsGroupedByLength(
  puzzle: DailyPuzzle
): Array<{ length: number; words: string[] }> {
  const byLen = new Map<number, Set<string>>();

  for (const slot of puzzle.slots) {
    if (!slot.answer || slot.answer.includes('_')) continue;
    const clean = stripForGrid(slot.answer);
    if (clean.length < 2) continue;
    let bucket = byLen.get(clean.length);
    if (!bucket) {
      bucket = new Set<string>();
      byLen.set(clean.length, bucket);
    }
    bucket.add(clean);
  }

  return Array.from(byLen.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([length, set]) => ({
      length,
      words: Array.from(set).sort((x, y) => x.localeCompare(y, 'tr-TR')),
    }));
}

export interface SecondPuzzleData {
  grid: string[][];
  isGapCell: boolean[][];
  sentence: string;
  letters: string;
  gapCount: number;
  enteredLetterCount: number;
  isExactMatch: boolean;
  delta: number;
  wordsByLength: Array<{ length: number; words: string[] }>;
}

export function buildSecondPuzzleData(puzzle: DailyPuzzle): SecondPuzzleData {
  const gaps = getGapCoordinates(puzzle.grid);
  const gapCount = gaps.length;
  const customRaw = (puzzle.hiddenSentence || '').trim();

  let activeSentence = '';
  let activeLetters = '';
  let enteredLetterCount = 0;
  let isExactMatch = true;
  let delta = 0;

  if (customRaw) {
    const customLetters = stripForGrid(customRaw);
    enteredLetterCount = customLetters.length;
    delta = gapCount - enteredLetterCount;

    if (enteredLetterCount === gapCount) {
      activeSentence = customRaw;
      activeLetters = customLetters;
      isExactMatch = true;
    } else if (enteredLetterCount < gapCount) {
      isExactMatch = false;
      const tailPool = findExactHiddenSentences(delta, 1);
      const tailText = tailPool[0] || '';
      const tailLetters = stripForGrid(tailText);
      activeSentence = tailText ? `${customRaw} ${tailText}` : customRaw;
      activeLetters = `${customLetters}${tailLetters}`.slice(0, gapCount);
    } else {
      isExactMatch = false;
      activeSentence = customRaw;
      activeLetters = customLetters.slice(0, gapCount);
    }
  } else {
    const candidates = findExactHiddenSentences(gapCount, 8);
    const pickIdx = (puzzle.templateIndex || 0) % Math.max(1, candidates.length);
    activeSentence = candidates[pickIdx] || candidates[0] || '';
    activeLetters = stripForGrid(activeSentence);
    enteredLetterCount = activeLetters.length;
    isExactMatch = activeLetters.length === gapCount;
    delta = gapCount - enteredLetterCount;
  }

  const grid: string[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<string>(GRID_SIZE).fill('')
  );
  const isGapCell: boolean[][] = Array.from({ length: GRID_SIZE }, () =>
    Array<boolean>(GRID_SIZE).fill(false)
  );

  let gapCursor = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = puzzle.grid[r]?.[c];
      if (cell === null || cell === '') {
        isGapCell[r][c] = true;
        grid[r][c] = activeLetters[gapCursor] || 'A';
        gapCursor++;
      } else {
        grid[r][c] = cell;
      }
    }
  }

  return {
    grid,
    isGapCell,
    sentence: activeSentence,
    letters: activeLetters,
    gapCount,
    enteredLetterCount,
    isExactMatch,
    delta,
    wordsByLength: getWordsGroupedByLength(puzzle),
  };
}
