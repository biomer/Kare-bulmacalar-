import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentConfig,
} from '@google/genai';
import type { CrosswordSlot, DailyEdition } from './src/types/puzzle.ts';
import {
  createDailyEditionForDate,
  editionNeedsAiClues,
  mergeAiCluesIntoEdition,
} from './src/utils/dailyEditionGenerator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

let cachedClient: { apiKey: string; ai: GoogleGenAI } | null = null;

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY ortam değişkeni tanımlı değil. Lütfen Secrets panelinden API anahtarınızı kontrol edin.');
  }
  if (cachedClient && cachedClient.apiKey === apiKey) {
    return cachedClient.ai;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClient = { apiKey, ai };
  return ai;
}

function extractApiErrorInfo(err: unknown) {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const numericStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 0;
  const dailyPrimaryExhausted = Boolean(
    (err as { dailyPrimaryExhausted?: unknown })?.dailyPrimaryExhausted
  );

  const isQuota =
    numericStatus === 429 ||
    rawMessage.includes('429') ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    /quota/i.test(rawMessage);

  const isDailyQuota =
    isQuota &&
    (/GenerateRequestsPerDay/i.test(rawMessage) ||
      /per day limit exceeded/i.test(rawMessage) ||
      /limit:\s*0\b/i.test(rawMessage) ||
      /retry in \d+h/i.test(rawMessage));

  const isAuth =
    numericStatus === 401 ||
    numericStatus === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('GEMINI_API_KEY');

  const isTransient =
    numericStatus === 500 ||
    numericStatus === 502 ||
    numericStatus === 503 ||
    numericStatus === 504 ||
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('DEADLINE_EXCEEDED');

  return {
    status: numericStatus,
    rawMessage,
    isQuota,
    isDailyQuota,
    dailyPrimaryExhausted,
    isAuth,
    isTransient,
  };
}

function formatCleanTurkishError(
  err: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  const info = extractApiErrorInfo(err);
  if (info.dailyPrimaryExhausted && info.isTransient) {
    return {
      status: 429,
      message:
        'Ana modelin günlük ücretsiz kotası doldu ve yedek model şu anda geçici olarak yoğun. Birazdan tekrar deneyebilir veya Settings > Secrets panelinden faturalandırması etkin bir API anahtarı seçebilirsiniz.',
    };
  }
  if (info.isQuota) {
    return {
      status: 429,
      message:
        'Günlük ücretsiz yapay zekâ istek kotasına ulaşıldı. Lütfen bir süre sonra tekrar deneyin veya Settings > Secrets panelinden faturalandırması etkin bir API anahtarı seçin.',
    };
  }
  if (info.isAuth) {
    return {
      status: 403,
      message:
        'Gemini API anahtarı eksik veya geçersiz. Lütfen Settings > Secrets panelinden API anahtarınızı kontrol edin.',
    };
  }
  if (info.isTransient) {
    return {
      status: 503,
      message:
        'Yapay zekâ servisi şu anda yoğun. Lütfen birkaç saniye sonra tekrar deneyin.',
    };
  }
  return {
    status: info.status >= 400 && info.status < 600 ? info.status : 500,
    message: fallbackMessage,
  };
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildConfigForModel(
  model: string,
  config: GenerateContentConfig
): GenerateContentConfig {
  if (config.thinkingConfig) return config;
  // gemini-4-* defaults to HIGH thinking if omitted; LOW slashes clue-gen latency dramatically.
  // gemini-3.1-flash-lite already defaults to MINIMAL, so leave it at default for fastest audit/fallback.
  if (model.startsWith('gemini-4-')) {
    return {
      ...config,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    };
  }
  return config;
}

const PRIMARY_TRANSIENT_COOLDOWN_MS = 60 * 1000;
const PRIMARY_DAILY_COOLDOWN_MS = 15 * 60 * 1000;
let primarySoftCooldownUntil = 0;
let primaryCooldownIsDaily = false;

async function invokeModelJson<T>(
  ai: GoogleGenAI,
  model: string,
  contents: string,
  config: GenerateContentConfig,
  emptyJson: string,
  maxRetries = 1,
  timeoutMs = 15000
): Promise<T> {
  const effectiveConfig = buildConfigForModel(model, config);
  let attempt = 0;
  while (true) {
    try {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          const err = new Error('UNAVAILABLE: Model request timed out') as Error & {
            status?: number;
          };
          err.status = 503;
          reject(err);
        }, timeoutMs);
      });

      let response;
      try {
        response = await Promise.race([
          ai.models.generateContent({
            model,
            contents,
            config: effectiveConfig,
          }),
          timeoutPromise,
        ]);
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
      }

      return JSON.parse((response.text ?? emptyJson).trim()) as T;
    } catch (err) {
      const info = extractApiErrorInfo(err);
      const isMalformedJson = err instanceof SyntaxError;
      const shouldRetry =
        attempt < maxRetries &&
        (info.isTransient ||
          isMalformedJson ||
          (info.isQuota && !info.isDailyQuota));

      if (shouldRetry) {
        attempt += 1;
        const delayMs = info.isQuota ? 1000 * attempt : 450 * attempt;
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }
}

async function generateJsonWithFallback<T>(
  ai: GoogleGenAI,
  options: {
    primaryModel?: string;
    fallbackModel?: string;
    contents: string;
    config: GenerateContentConfig;
    emptyJson?: string;
  }
): Promise<T> {
  const primaryModel = options.primaryModel ?? PRIMARY_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_MODEL;
  const emptyJson = options.emptyJson ?? '{}';

  const now = Date.now();
  if (
    primaryModel === PRIMARY_MODEL &&
    now < primarySoftCooldownUntil &&
    fallbackModel &&
    fallbackModel !== primaryModel
  ) {
    try {
      return await invokeModelJson<T>(
        ai,
        fallbackModel,
        options.contents,
        options.config,
        emptyJson,
        2,
        10000
      );
    } catch (fallbackErr) {
      if (primaryCooldownIsDaily) {
        if (fallbackErr && typeof fallbackErr === 'object') {
          (fallbackErr as { dailyPrimaryExhausted?: boolean }).dailyPrimaryExhausted = true;
        }
        throw fallbackErr;
      }
      // Transient cooldown only — clear and retry primary fresh
      primarySoftCooldownUntil = 0;
    }
  }

  try {
    // Try primary once (fast failover to fallbackModel instead of stalling past proxy timeout)
    const result = await invokeModelJson<T>(
      ai,
      primaryModel,
      options.contents,
      options.config,
      emptyJson,
      fallbackModel && fallbackModel !== primaryModel ? 0 : 1,
      9500
    );
    if (primaryModel === PRIMARY_MODEL) {
      primarySoftCooldownUntil = 0;
      primaryCooldownIsDaily = false;
    }
    return result;
  } catch (primaryErr) {
    const info = extractApiErrorInfo(primaryErr);
    const isMalformedJson = primaryErr instanceof SyntaxError;
    console.info(
      `Primary model (${primaryModel}) unavailable (${info.status || 'ERR'}), failing over to ${fallbackModel}.`
    );

    if (
      (info.isQuota || info.isTransient || isMalformedJson) &&
      fallbackModel &&
      fallbackModel !== primaryModel
    ) {
      if (primaryModel === PRIMARY_MODEL) {
        primaryCooldownIsDaily = info.isDailyQuota;
        primarySoftCooldownUntil =
          Date.now() +
          (info.isDailyQuota ? PRIMARY_DAILY_COOLDOWN_MS : PRIMARY_TRANSIENT_COOLDOWN_MS);
      }
      try {
        return await invokeModelJson<T>(
          ai,
          fallbackModel,
          options.contents,
          options.config,
          emptyJson,
          2,
          10000
        );
      } catch (fallbackErr) {
        if (info.isDailyQuota && fallbackErr && typeof fallbackErr === 'object') {
          (fallbackErr as { dailyPrimaryExhausted?: boolean }).dailyPrimaryExhausted = true;
        }
        throw fallbackErr;
      }
    }
    throw primaryErr;
  }
}

interface ClueEntryInput {
  id: string;
  answer: string;
  length?: number;
  direction?: 'across' | 'down';
  crossingContext?: string[];
  userNote?: string;
  existingClue?: string;
}

interface AuditEntryInput {
  id: string;
  answer: string;
  clue: string;
}

function normalizeTrUpper(text: string): string {
  return text.toLocaleUpperCase('tr-TR').replace(/[^A-ZÇĞİÖŞÜ]/g, '');
}

function normalizeClueTerminology(text: string): string {
  if (!text) return text;
  let out = text;

  const L = '(?<![a-zçğıöşüA-ZÇĞİÖŞÜ])';
  const R = '(?![a-zçğıöşüA-ZÇĞİÖŞÜ])';

  out = out.replace(
    new RegExp(`${L}TANRISAL(LIK|LIĞI|LIĞA|LIKTA|LIKTAN)?${R}`, 'g'),
    (_, suf = '') => (suf ? `İLÂHÎ${suf}` : 'İLÂHÎ')
  );
  out = out.replace(
    new RegExp(`${L}[Tt]anrısal(lık|lığı|lığa|lıkta|lıktan|ca)?${R}`, 'g'),
    (_, suf = '') => {
      if (!suf) return 'İlâhî';
      const map: Record<string, string> = {
        lık: 'lik',
        lığı: 'liği',
        lığa: 'liğe',
        lıkta: 'likte',
        lıktan: 'likten',
        ca: 'ce',
      };
      return `İlâhî${map[suf] ?? suf}`;
    }
  );

  out = out.replace(new RegExp(`${L}Tanrı['’]?nın${R}`, 'g'), "Allah'ın");
  out = out.replace(new RegExp(`${L}Tanrı['’]?ya${R}`, 'g'), "Allah'a");
  out = out.replace(new RegExp(`${L}Tanrı['’]?yı${R}`, 'g'), "Allah'ı");
  out = out.replace(new RegExp(`${L}Tanrı['’]?da${R}`, 'g'), "Allah'ta");
  out = out.replace(new RegExp(`${L}Tanrı['’]?dan${R}`, 'g'), "Allah'tan");
  out = out.replace(new RegExp(`${L}Tanrı['’]?dır${R}`, 'g'), "Allah'tır");
  out = out.replace(new RegExp(`${L}Tanrı['’]?yla${R}`, 'g'), "Allah'la");
  out = out.replace(new RegExp(`${L}Tanrı['’]?la${R}`, 'g'), "Allah'la");
  out = out.replace(new RegExp(`${L}Tanrı['’]?sız${R}`, 'g'), "Allah'sız");
  out = out.replace(new RegExp(`${L}Tanrı['’]?sı${R}`, 'g'), "Allah'ı");
  out = out.replace(new RegExp(`${L}Tanrı${R}`, 'g'), 'Allah');
  out = out.replace(new RegExp(`${L}TANRI${R}`, 'g'), 'ALLAH');

  out = out.replace(new RegExp(`${L}tanrısının${R}`, 'g'), 'ilâhının');
  out = out.replace(new RegExp(`${L}tanrısına${R}`, 'g'), 'ilâhına');
  out = out.replace(new RegExp(`${L}tanrısını${R}`, 'g'), 'ilâhını');
  out = out.replace(new RegExp(`${L}tanrısında${R}`, 'g'), 'ilâhında');
  out = out.replace(new RegExp(`${L}tanrısından${R}`, 'g'), 'ilâhından');
  out = out.replace(new RegExp(`${L}tanrısı${R}`, 'g'), 'ilâhı');
  out = out.replace(new RegExp(`${L}tanrının${R}`, 'g'), 'ilâhın');
  out = out.replace(new RegExp(`${L}tanrıya${R}`, 'g'), 'ilâha');
  out = out.replace(new RegExp(`${L}tanrıyı${R}`, 'g'), 'ilâhı');
  out = out.replace(new RegExp(`${L}tanrıda${R}`, 'g'), 'ilâhta');
  out = out.replace(new RegExp(`${L}tanrıdan${R}`, 'g'), 'ilâhtan');
  out = out.replace(new RegExp(`${L}tanrıdır${R}`, 'g'), 'ilâhtır');
  out = out.replace(new RegExp(`${L}tanrıyla${R}`, 'g'), 'ilâhla');
  out = out.replace(new RegExp(`${L}tanrılı${R}`, 'g'), 'ilâhlı');
  out = out.replace(new RegExp(`${L}tanrısız${R}`, 'g'), 'ilâhsız');
  out = out.replace(
    new RegExp(`${L}tanrılar([a-zçğıöşü]*)${R}`, 'g'),
    'ilâhlar$1'
  );
  out = out.replace(new RegExp(`${L}tanrı${R}`, 'g'), 'ilâh');

  return out;
}

function formatCengelClue(text: string): string {
  let out = normalizeClueTerminology(text.trim()).replace(/\s+/g, ' ');
  if (!out) return out;
  // Strip trailing single sentence period typical in encyclopedic sentences, keeping abbreviations/ellipses intact
  if (
    out.endsWith('.') &&
    !out.endsWith('...') &&
    !/\b(vb|vs|vd|bkz|dr|prof|ör|örn|yy|m\.ö|m\.s)\.$/i.test(out)
  ) {
    out = out.slice(0, -1).trim();
  }
  return out;
}

const TERMINOLOGY_RULE =
  'Terminoloji kuralı: Sorularda ve ipuçlarında "Tanrı" yerine kesinlikle "Allah", küçük harfli cins isim olarak "tanrı" yerine "ilâh", "tanrısal" yerine "İlâhî" kelimesini kullan.';

const CENGEL_STYLE_RULE =
  'Çengel bulmaca kısalık kuralı: Her "clue" (soru) çengel bulmaca kutucuğuna sığacak kadar OLABİLDİĞİNCE KISA olmalıdır (tercihen 1-3 kelime, en fazla 4 kelime ve ~35 karakter). Uzun cümle, yüklem, "nedir / hangisidir / denir / verilen ad" gibi dolgu sözleri ASLA kullanma; doğrudan en kısa eşanlamlıyı veya öbek tanımı yaz. Örnekler: SU->"İçilen sıvı", ELMA->"Bir meyve", ANKARA->"Başkentimiz", AL->"Kırmızı", ATA->"Ced, büyükbaba", NEHİR->"Büyük akarsu", MASA->"Çalışma mobilyası".';

const PUZZLE_TYPE_GUIDANCE: Record<string, string> = {
  kare: 'Türk gazetesi çengel bulmaca tarzı: olabildiğince kısa (1-4 kelime), eksiz/cümlesiz, doğrudan eşanlamlı veya en öz tanım.',
  kelime: 'Çengel bulmaca / sözcük avı tarzı: kelimenin anlamını veren en kısa (1-4 kelime) net çağrışım.',
  bilgi: 'Kısa genel kültür çengel bulmaca tarzı: olabildiğince kısa (1-4 kelime), net bilgi tanımı.',
  baglanti: 'Kısa zekâ & mecaz çengel bulmaca tarzı: 1-4 kelimelik öz ve zekice ipucu.',
};

const DAILY_CACHE_FILE = '/tmp/kare-bulmaca-daily-cache.json';
const dailyCache = new Map<string, DailyEdition>();
const dailyInFlight = new Map<string, Promise<DailyEdition>>();

function loadDailyCacheFromDisk() {
  try {
    if (!fs.existsSync(DAILY_CACHE_FILE)) return;
    const raw = fs.readFileSync(DAILY_CACHE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, DailyEdition>;
    if (parsed && typeof parsed === 'object') {
      for (const [key, ed] of Object.entries(parsed)) {
        if (ed && Array.isArray(ed.puzzles) && ed.puzzles.length > 0) {
          dailyCache.set(key, ed);
        }
      }
    }
  } catch {
    // Ignore cache read failures
  }
}

function saveDailyCacheToDisk() {
  try {
    const entries = Array.from(dailyCache.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 30);
    const obj: Record<string, DailyEdition> = {};
    for (const [k, v] of entries) {
      obj[k] = v;
    }
    fs.writeFileSync(DAILY_CACHE_FILE, JSON.stringify(obj), 'utf-8');
  } catch {
    // Ignore cache write failures
  }
}

function getIstanbulIsoDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function buildServerCrossingContext(
  slot: CrosswordSlot,
  allSlots: CrosswordSlot[]
): string[] {
  const contexts: string[] = [];
  for (const other of allSlots) {
    if (other.id === slot.id || other.direction === slot.direction) continue;
    if (slot.direction === 'across') {
      const withinCol = other.col >= slot.col && other.col < slot.col + slot.length;
      const withinRow = slot.row >= other.row && slot.row < other.row + other.length;
      if (withinCol && withinRow) {
        contexts.push(
          `${other.number}D(${other.answer.includes('_') ? `${other.length}h` : other.answer})`
        );
      }
    } else {
      const withinRow = other.row >= slot.row && other.row < slot.row + slot.length;
      const withinCol = slot.col >= other.col && slot.col < other.col + other.length;
      if (withinRow && withinCol) {
        contexts.push(
          `${other.number}Y(${other.answer.includes('_') ? `${other.length}h` : other.answer})`
        );
      }
    }
  }
  return contexts.slice(0, 3);
}

async function enrichEditionCluesWithAI(edition: DailyEdition): Promise<DailyEdition> {
  if (!process.env.GEMINI_API_KEY) {
    return edition;
  }
  const puzzle = edition.puzzles[0];
  if (!puzzle || !puzzle.slots.length) return edition;

  const ai = getAIClient();
  const typeGuide = PUZZLE_TYPE_GUIDANCE.kare;
  const systemInstruction = `Türk gazetesi çengel bulmaca editörüsün. Verilen kelimeler için çengel bulmacada sorulacak şekilde OLABİLDİĞİNCE KISA, net Türkçe sorular üret.
Kurallar:
- ${CENGEL_STYLE_RULE}
- Soru ve ipucunda cevabın kendisini/kökünü ASLA geçirme; kusursuz Türkçe imla kullan.
- ${typeGuide} Üslup: ${puzzle.tone}.${puzzle.theme ? ` Tema: "${puzzle.theme}".` : ''}
- "clue": çengel bulmaca tanımı (tercihen 1-3 kelime, en fazla 4 kelime). "hint": 1-3 kelimelik çok kısa çağrışım. "category": 1-2 kelime. "difficulty": "Kolay" | "Orta" | "Zor".
- ${TERMINOLOGY_RULE}`;

  const readySlots = puzzle.slots.filter(
    (s) => !s.answer.includes('_') && s.answer.length >= 2
  );
  const clueMap = new Map<
    string,
    { clue: string; hint: string; category: string; difficulty: 'Kolay' | 'Orta' | 'Zor' }
  >();

  const batchSize = 25;
  for (let i = 0; i < readySlots.length; i += batchSize) {
    const slice = readySlots.slice(i, i + batchSize);
    const formattedList = slice
      .map((s, idx) => {
        const dir = s.direction === 'down' ? 'D' : 'Y';
        const cross = buildServerCrossingContext(s, puzzle.slots);
        const crossStr = cross.length > 0 ? ` | Kesişen:${cross.join(',')}` : '';
        return `${idx + 1}. ${s.id} | ${s.answer} (${s.length},${dir})${crossStr}`;
      })
      .join('\n');

    try {
      const parsed = await generateJsonWithFallback<{
        clues?: Array<Record<string, unknown>>;
      }>(ai, {
        primaryModel: PRIMARY_MODEL,
        fallbackModel: FALLBACK_MODEL,
        contents: `Başlık: "${puzzle.title}"\n${slice.length} kelime için soru üret:\n${formattedList}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    clue: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    category: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                  },
                  required: ['id', 'clue', 'hint', 'category', 'difficulty'],
                },
              },
            },
            required: ['clues'],
          },
        },
        emptyJson: '{"clues":[]}',
      });

      const rawClues = Array.isArray(parsed.clues) ? parsed.clues : [];
      const sliceIds = new Set(slice.map((s) => s.id));
      rawClues.forEach((item, idx) => {
        const rawId = String(item.id ?? '').trim();
        const resolvedId = sliceIds.has(rawId)
          ? rawId
          : rawClues.length === slice.length
            ? slice[idx].id
            : rawId;
        const clueText = formatCengelClue(String(item.clue ?? ''));
        if (!resolvedId || !clueText) return;
        const difficulty =
          item.difficulty === 'Kolay' || item.difficulty === 'Zor'
            ? item.difficulty
            : 'Orta';
        clueMap.set(resolvedId, {
          clue: clueText,
          hint: formatCengelClue(String(item.hint ?? '')),
          category: String(item.category || puzzle.theme || 'Genel').trim(),
          difficulty,
        });
      });
    } catch (err) {
      console.info(
        `Daily AI clue batch skipped (fallback kept): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  return clueMap.size > 0 ? mergeAiCluesIntoEdition(edition, clueMap) : edition;
}

async function ensureServerDailyEdition(
  date: string,
  salt = 0,
  forceFresh = false
): Promise<DailyEdition> {
  const cacheKey = `${date}:${salt}`;
  const existing = dailyCache.get(cacheKey);
  if (!forceFresh && existing && !editionNeedsAiClues(existing)) {
    return existing;
  }

  const inflight = dailyInFlight.get(cacheKey);
  if (inflight && !forceFresh) {
    return inflight;
  }

  const task = (async () => {
    const base =
      !forceFresh && existing
        ? existing
        : createDailyEditionForDate(date, salt);
    const enriched = await enrichEditionCluesWithAI(base);
    dailyCache.set(cacheKey, enriched);
    saveDailyCacheToDisk();
    return enriched;
  })();

  dailyInFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    dailyInFlight.delete(cacheKey);
  }
}

async function startServer() {
  loadDailyCacheFromDisk();
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Allow PWABuilder, Bubblewrap, and Play verification tools to read PWA/TWA assets cross-origin
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.path === '/manifest.webmanifest' ||
      req.path === '/twa-manifest.json' ||
      req.path === '/sw.js' ||
      req.path === '/privacy' ||
      req.path === '/privacy.html' ||
      req.path.startsWith('/.well-known/') ||
      /\.(png|svg|ico)$/i.test(req.path)
    ) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    }
    next();
  });

  // Digital Asset Links endpoint for Android Play Store TWA verification
  app.get('/.well-known/assetlinks.json', (req: Request, res: Response) => {
    const pkg = typeof req.query.package === 'string' && req.query.package.trim()
      ? req.query.package.trim()
      : process.env.TWA_PACKAGE_NAME || 'com.karebulmaca.app';
    const rawSha = typeof req.query.sha256 === 'string' && req.query.sha256.trim()
      ? req.query.sha256.trim()
      : process.env.TWA_SHA256 || 'REPLACE_WITH_YOUR_PLAY_CONSOLE_SHA256_FINGERPRINT';
    const fingerprints = rawSha
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: pkg,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  // Dynamic Bubblewrap TWA manifest for building Android APK/AAB
  app.get('/twa-manifest.json', (req: Request, res: Response) => {
    const pkg = typeof req.query.package === 'string' && req.query.package.trim()
      ? req.query.package.trim()
      : process.env.TWA_PACKAGE_NAME || 'com.karebulmaca.app';
    const hostFromReq =
      req.get('x-forwarded-host') ||
      req.get('host') ||
      'ais-pre-4m7pkmcqsgeom5vmm7ceo5-299235349046.europe-west2.run.app';
    const cleanHost = hostFromReq.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const versionCode = Number(req.query.versionCode) || 1;
    const versionName =
      typeof req.query.versionName === 'string' && req.query.versionName.trim()
        ? req.query.versionName.trim()
        : '1.0.0';

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      packageId: pkg,
      host: cleanHost,
      name: 'Kare Bulmaca',
      launcherName: 'Kare Bulmaca',
      display: 'standalone',
      themeColor: '#243E29',
      themeColorDark: '#18291E',
      navigationColor: '#243E29',
      navigationColorDark: '#18291E',
      navigationDividerColor: '#CFDDC9',
      navigationDividerColorDark: '#243E29',
      backgroundColor: '#EFF4EC',
      enableNotifications: true,
      startUrl: '/',
      iconUrl: `https://${cleanHost}/pwa-512x512.png`,
      maskableIconUrl: `https://${cleanHost}/pwa-maskable-512x512.png`,
      splashScreenFadeOutDuration: 300,
      signingKey: {
        path: './android.keystore',
        alias: 'karebulmaca',
      },
      appVersionName: versionName,
      appVersionCode: versionCode,
      shortcuts: [
        {
          name: 'Bugünün Bulmacası',
          shortName: 'Oyna',
          url: `https://${cleanHost}/?view=play`,
          chosenIconUrl: `https://${cleanHost}/pwa-192x192.png`,
        },
        {
          name: 'Bulmaca Arşivi',
          shortName: 'Arşiv',
          url: `https://${cleanHost}/?view=archive`,
          chosenIconUrl: `https://${cleanHost}/pwa-192x192.png`,
        },
      ],
      generatorApp: 'bubblewrap-cli',
      webManifestUrl: `https://${cleanHost}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      features: {
        playBilling: { enabled: false },
        locationDelegation: { enabled: false },
      },
      orientation: 'portrait',
      fingerprints: [],
      isChromeOSOnly: false,
      isMetaQuest: false,
      fullScopeUrl: `https://${cleanHost}/`,
      minSdkVersion: 21,
      enableSiteSettingsShortcut: true,
    });
  });

  // Google Play Store required Privacy Policy routes
  app.get(['/privacy', '/privacy-policy'], (_req: Request, res: Response) => {
    const privacyFile = path.resolve(__dirname, 'public', 'privacy.html');
    res.sendFile(privacyFile);
  });

  // 0. Automatic daily puzzle generation & retrieval endpoint
  app.get('/api/puzzles/daily', async (req: Request, res: Response) => {
    try {
      const requestedDate =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : getIstanbulIsoDate();
      const salt = Number(req.query.salt) || 0;
      const edition = await ensureServerDailyEdition(requestedDate, salt, false);
      res.json({ edition });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Günlük bulmaca hazırlanamadı.'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/puzzles/daily/regenerate', async (req: Request, res: Response) => {
    try {
      const { date, salt } = req.body as { date?: string; salt?: number };
      const targetDate =
        typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? date
          : getIstanbulIsoDate();
      const effectiveSalt =
        typeof salt === 'number' && Number.isFinite(salt)
          ? Math.floor(salt)
          : Math.floor(Math.random() * 100000) + 1;
      const edition = await ensureServerDailyEdition(targetDate, effectiveSalt, true);
      res.json({ edition });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Yeni günlük bulmaca üretilemedi.'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1. Generate clues for a puzzle batch using gemini-4-hydrogen (length + crossing context aware)
  app.post('/api/puzzles/generate-clues', async (req: Request, res: Response) => {
    try {
      const {
        puzzleTitle = 'Günlük Bulmaca',
        puzzleType = 'kare',
        tone = 'Klasik Gazete',
        theme = '',
        entries = [],
      } = req.body as {
        puzzleTitle?: string;
        puzzleType?: string;
        tone?: string;
        theme?: string;
        entries?: ClueEntryInput[];
      };

      if (!Array.isArray(entries) || entries.length === 0) {
        res.status(400).json({ error: 'Soru üretmek için en az bir cevap girişi yapmalısınız.' });
        return;
      }

      const ai = getAIClient();
      const typeGuide = PUZZLE_TYPE_GUIDANCE[puzzleType] || PUZZLE_TYPE_GUIDANCE.kare;

      const systemInstruction = `Türk gazetesi çengel bulmaca editörüsün. Verilen kelimeler için çengel bulmacada sorulacak şekilde OLABİLDİĞİNCE KISA, net Türkçe sorular üret.
Kurallar:
- ${CENGEL_STYLE_RULE}
- Soru ve ipucunda cevabın kendisini/kökünü ASLA geçirme; kusursuz Türkçe imla kullan.
- ${typeGuide} Üslup: ${tone}.${theme ? ` Tema: "${theme}".` : ''}
- "clue": çengel bulmaca tanımı (tercihen 1-3 kelime, en fazla 4 kelime). "hint": 1-3 kelimelik çok kısa çağrışım. "category": 1-2 kelime. "difficulty": "Kolay" | "Orta" | "Zor".
- ${TERMINOLOGY_RULE}`;

      const formattedList = entries
        .map((e, idx) => {
          const dir = e.direction === 'down' ? 'D' : 'Y';
          const len = e.length || e.answer.length;
          const cross =
            e.crossingContext && e.crossingContext.length > 0
              ? ` | Kesişen:${e.crossingContext.slice(0, 3).join(',')}`
              : '';
          return `${idx + 1}. ${e.id} | ${e.answer} (${len},${dir})${cross}${e.userNote ? ` | Not:${e.userNote}` : ''}`;
        })
        .join('\n');

      const parsed = await generateJsonWithFallback<{ clues?: Array<Record<string, unknown>> }>(ai, {
        primaryModel: PRIMARY_MODEL,
        fallbackModel: FALLBACK_MODEL,
        contents: `Başlık: "${puzzleTitle}"\n${entries.length} kelime için soru üret:\n${formattedList}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    clue: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    category: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                  },
                  required: ['id', 'clue', 'hint', 'category', 'difficulty'],
                },
              },
            },
            required: ['clues'],
          },
        },
        emptyJson: '{"clues":[]}',
      });

      const rawClues = Array.isArray(parsed.clues) ? parsed.clues : [];
      const entryIds = new Set(entries.map((e) => e.id));
      const normalizedClues = rawClues.map((item, idx) => {
        const rawId = String(item.id ?? '').trim();
        const resolvedId = entryIds.has(rawId)
          ? rawId
          : rawClues.length === entries.length
            ? entries[idx].id
            : rawId;
        return {
          ...item,
          id: resolvedId,
          clue: formatCengelClue(String(item.clue ?? '')),
          hint: formatCengelClue(String(item.hint ?? '')),
        };
      });

      res.json({ clues: normalizedClues });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Soru üretimi sırasında bir hata oluştu.'
      );
      if (formatted.status === 429 || formatted.status === 503) {
        console.info(`generate-clues throttled (${formatted.status}): ${formatted.message}`);
      } else {
        console.warn(`generate-clues failed (${formatted.status}): ${formatted.message}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Suggest answer + clue + hint for a selected 12x12 grid gap/pattern with word length & crossing context
  app.post('/api/puzzles/suggest-slot', async (req: Request, res: Response) => {
    try {
      const {
        puzzleTitle = '12×12 Kare Bulmaca',
        tone = 'Klasik Gazete',
        theme = '',
        pattern = '',
        length = 0,
        direction = 'across',
        slotNumber = 1,
        userNote = '',
        instruction = '',
        crossingContext = [],
        existingAnswers = [],
      } = req.body as {
        puzzleTitle?: string;
        tone?: string;
        theme?: string;
        pattern?: string;
        length?: number;
        direction?: 'across' | 'down';
        slotNumber?: number;
        userNote?: string;
        instruction?: string;
        crossingContext?: string[];
        existingAnswers?: string[];
      };

      const targetLength = Number(length) || pattern.length;
      if (targetLength < 2 || targetLength > 12) {
        res.status(400).json({ error: 'Geçerli bir kelime uzunluğu (2-12 harf) seçilmelidir.' });
        return;
      }

      const cleanPattern = pattern
        .toLocaleUpperCase('tr-TR')
        .replace(/[^A-ZÇĞİÖŞÜ_]/g, '');

      if (cleanPattern.length !== targetLength) {
        res.status(400).json({ error: 'Seçili kelime deseni hedef uzunlukla eşleşmiyor.' });
        return;
      }

      const ai = getAIClient();
      const dirLabel = direction === 'down' ? 'Yukarıdan Aşağıya' : 'Soldan Sağa';
      const hasKnownLetters = /[A-ZÇĞİÖŞÜ]/.test(cleanPattern);
      const excludeList = existingAnswers
        .map((w) => normalizeTrUpper(w))
        .filter((w) => w.length >= 2)
        .slice(0, 60);

      const systemInstruction = `Sen uzman bir Türk kare bulmaca hazırlayıcısısın. 12×12 kare bulmaca ızgarasındaki seçili bir boşluk için:
1. TAM OLARAK ${targetLength} harfli, gerçek Türkçe sözlük kelimesi (veya yaygın özel ad/kavram) öner.
2. Desen kısıtı: "${cleanPattern}" ("_" karakteri herhangi bir Türkçe harf olabilir; bilinen harfler AYNI konumda birebir korunmalıdır!).
3. Bulmacada hâlihazırda kullanılan şu kelimeleri tekrar önerme: ${excludeList.join(', ') || 'yok'}.
4. Bulmaca teması (${theme || 'Genel Kültür'}), üslup (${tone}), yön (${dirLabel}) ve kesişen komşu kelimelerin bağlamını dikkate al.
5. Her önerilen kelime için çengel bulmacada sorulacak şekilde OLABİLDİĞİNCE KISA "clue" (1-4 kelime, uzun cümle yok, en öz tanım veya eşanlamlı) ve 1-3 kelimelik "hint" üret. ${CENGEL_STYLE_RULE} Soru ve ipucu içinde cevabın kendisi veya kökü ASLA geçmemelidir.
6. ${TERMINOLOGY_RULE}
7. En fazla 3 farklı seçenek döndür; en iyi uyan ilk sırada olsun.`;

      const userPrompt = `Bulmaca: "${puzzleTitle}"
Seçili Konum: ${slotNumber} ${dirLabel}
Hedef Uzunluk: TAM ${targetLength} harf
Mevcut Izgara Deseni: "${cleanPattern}" ${hasKnownLetters ? '(Sabit harflere kesinlikle uy)' : '(Tamamı boş alan)'}
${crossingContext.length > 0 ? `Kesişen Komşu Bağlamı:\n- ${crossingContext.join('\n- ')}` : 'Kesişen Bağlam: Henüz komşular boş'}
${userNote ? `Editör Notu: "${userNote}"` : ''}
${instruction ? `Özel Editör Talebi: "${instruction}"` : ''}

Lütfen desene ve tam olarak ${targetLength} harf uzunluğuna birebir uyan 3 Türkçe cevap, soru ve ipucu önerisi üret.`;

      const parsed = await generateJsonWithFallback<{ suggestions?: Record<string, unknown>[] }>(ai, {
        primaryModel: PRIMARY_MODEL,
        fallbackModel: FALLBACK_MODEL,
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    answer: { type: Type.STRING },
                    clue: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    category: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                  required: ['answer', 'clue', 'hint', 'category', 'difficulty', 'rationale'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
        emptyJson: '{"suggestions":[]}',
      });

      const rawList = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];

      const excludeSet = new Set(excludeList);
      const validSuggestions = rawList
        .map((item: Record<string, unknown>) => {
          const ans = normalizeTrUpper(String(item.answer || ''));
          return {
            answer: ans,
            clue: formatCengelClue(String(item.clue || '')),
            hint: formatCengelClue(String(item.hint || '')),
            category: String(item.category || theme || 'Genel Kültür').trim(),
            difficulty:
              item.difficulty === 'Kolay' || item.difficulty === 'Zor'
                ? item.difficulty
                : 'Orta',
            rationale: String(item.rationale || '').trim(),
          };
        })
        .filter((s: { answer: string; clue: string }) => {
          if (s.answer.length !== targetLength || !s.clue) return false;
          if (excludeSet.has(s.answer)) return false;
          for (let i = 0; i < targetLength; i++) {
            if (cleanPattern[i] !== '_' && cleanPattern[i] !== s.answer[i]) {
              return false;
            }
          }
          return true;
        });

      res.json({ suggestions: validSuggestions });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Boşluk için AI önerisi üretilemedi.'
      );
      if (formatted.status === 429 || formatted.status === 503) {
        console.info(`suggest-slot throttled (${formatted.status}): ${formatted.message}`);
      } else {
        console.warn(`suggest-slot failed (${formatted.status}): ${formatted.message}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Regenerate a single clue with optional editor instruction
  app.post('/api/puzzles/regenerate-single', async (req: Request, res: Response) => {
    try {
      const {
        puzzleType = 'kare',
        tone = 'Klasik Gazete',
        theme = '',
        answer,
        direction = 'across',
        crossingContext = [],
        userNote = '',
        currentClue = '',
        instruction = '',
      } = req.body as {
        puzzleType?: string;
        tone?: string;
        theme?: string;
        answer?: string;
        direction?: 'across' | 'down';
        crossingContext?: string[];
        userNote?: string;
        currentClue?: string;
        instruction?: string;
      };

      if (!answer || !answer.trim()) {
        res.status(400).json({ error: 'Cevap metni boş olamaz.' });
        return;
      }

      const ai = getAIClient();
      const typeGuide = PUZZLE_TYPE_GUIDANCE[puzzleType] || PUZZLE_TYPE_GUIDANCE.kare;
      const dirLabel = direction === 'down' ? 'Yukarıdan Aşağıya' : 'Soldan Sağa';

      const parsed = await generateJsonWithFallback<Record<string, unknown>>(ai, {
        primaryModel: PRIMARY_MODEL,
        fallbackModel: FALLBACK_MODEL,
        contents: `Cevap: "${answer}" (${answer.trim().length} harf, ${dirLabel})
${crossingContext.length > 0 ? `Kesişen Komşu Bağlamı: ${crossingContext.join(', ')}` : ''}
${userNote ? `Editör Notu: "${userNote}"` : ''}
${currentClue ? `Mevcut Soru (bundan farklı bir alternatif üret): "${currentClue}"` : ''}
${instruction ? `Özel Editör Talebi: "${instruction}"` : ''}
Bulmaca Türü: ${typeGuide}
Üslup: ${tone}${theme ? ` · Tema: ${theme}` : ''}

Bu cevap için çengel bulmacada sorulacak şekilde OLABİLDİĞİNCE KISA (1-4 kelime, uzun cümle kurmadan, eşanlamlısı veya en öz tanımı), cevabı veya kökünü metinde geçirmeyen yeni bir Türkçe soru ve 1-3 kelimelik kısa ipucu üret.
${CENGEL_STYLE_RULE}
${TERMINOLOGY_RULE}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clue: { type: Type.STRING },
              hint: { type: Type.STRING },
              category: { type: Type.STRING },
              difficulty: { type: Type.STRING },
            },
            required: ['clue', 'hint', 'category', 'difficulty'],
          },
        },
        emptyJson: '{}',
      });

      res.json({
        ...parsed,
        clue: formatCengelClue(String(parsed.clue ?? '')),
        hint: formatCengelClue(String(parsed.hint ?? '')),
      });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Alternatif soru üretilemedi.'
      );
      if (formatted.status === 429 || formatted.status === 503) {
        console.info(`regenerate-single throttled (${formatted.status}): ${formatted.message}`);
      } else {
        console.warn(`regenerate-single failed (${formatted.status}): ${formatted.message}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Fast low-latency audit of generated/edited clues using gemini-3.1-flash-lite
  app.post('/api/puzzles/audit-clues', async (req: Request, res: Response) => {
    try {
      const { entries = [] } = req.body as { entries?: AuditEntryInput[] };
      if (!Array.isArray(entries) || entries.length === 0) {
        res.status(400).json({ error: 'Denetlenecek soru bulunamadı.' });
        return;
      }

      const ai = getAIClient();
      const formatted = entries
        .map((e, i) => `${i + 1}. ID="${e.id}" | Cevap="${e.answer}" | Soru="${e.clue}"`)
        .join('\n');

      const parsed = await generateJsonWithFallback<{ results?: Array<Record<string, unknown>> }>(ai, {
        primaryModel: FALLBACK_MODEL,
        fallbackModel: PRIMARY_MODEL,
        contents: `Sen titiz bir Türkçe çengel bulmaca redaktörüsün. Aşağıdaki soru-cevap çiftlerini denetle:
1. Soruda cevabın kendisi veya açık kökü geçiyor mu? (Cevap sızıntısı)
2. Soru belirsiz mi, birden çok alakasız cevaba gidebiliyor mu?
3. İmla veya anlam hatası var mı?
4. ${TERMINOLOGY_RULE}
5. Çengel bulmaca kısalık kuralı: Soru 5 kelimeden uzunsa veya gereksiz uzun bir cümleyse status="warning" verip "suggestedClue" olarak 1-4 kelimelik olabildiğince kısa çengel bulmaca tanımı yaz.

Eğer sorun yoksa status="ok" ver. Sorun varsa status="warning", kısa Türkçe "issue" açıklaması ve 1-4 kelimelik kısa "suggestedClue" yaz.

Denetlenecek liste:
${formatted}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              results: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    status: { type: Type.STRING },
                    issue: { type: Type.STRING },
                    suggestedClue: { type: Type.STRING },
                  },
                  required: ['id', 'status', 'issue', 'suggestedClue'],
                },
              },
            },
            required: ['results'],
          },
        },
        emptyJson: '{"results":[]}',
      });

      const normalizedResults = (parsed.results ?? []).map((r) => ({
        ...r,
        issue: normalizeClueTerminology(String(r.issue ?? '')),
        suggestedClue: formatCengelClue(String(r.suggestedClue ?? '')),
      }));

      res.json({ results: normalizedResults });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Kalite kontrolü başarısız oldu.'
      );
      if (formatted.status === 429 || formatted.status === 503) {
        console.info(`audit-clues throttled (${formatted.status}): ${formatted.message}`);
      } else {
        console.warn(`audit-clues failed (${formatted.status}): ${formatted.message}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Suggest meaningful Turkish sentences matching exact gap letter count for the 2nd puzzle type
  app.post('/api/puzzles/generate-hidden-sentence', async (req: Request, res: Response) => {
    try {
      const {
        targetLength = 0,
        theme = '',
        puzzleTitle = 'Günlük Bulmaca',
      } = req.body as {
        targetLength?: number;
        theme?: string;
        puzzleTitle?: string;
      };

      const exactLen = Number(targetLength);
      if (!Number.isInteger(exactLen) || exactLen < 4 || exactLen > 144) {
        res.status(400).json({ error: 'Geçerli bir hedef harf sayısı (4-144) gereklidir.' });
        return;
      }

      const ai = getAIClient();
      const parsed = await generateJsonWithFallback<{ sentences?: string[] }>(ai, {
        primaryModel: FALLBACK_MODEL,
        fallbackModel: PRIMARY_MODEL,
        contents: `Türkçe bulmaca için boşluklara yerleştirilecek ${exactLen} harfli anlamlı cümleler üret.
Başlık: "${puzzleTitle}"${theme ? ` · Tema: "${theme}"` : ''}

Kurallar:
- Boşluk, nokta ve virgül HARİÇ harf sayısı (A-Z, Ç, Ğ, İ, Ö, Ş, Ü) TAM OLARAK ${exactLen} olmalı!
- Her biri tam, anlamlı ve düzgün Türkçe bir cümle veya özlü söz olsun (kesik kelime olmasın).
- 4 farklı seçenek üret.
- ${TERMINOLOGY_RULE}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sentences: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['sentences'],
          },
        },
        emptyJson: '{"sentences":[]}',
      });

      const exactMatches = (parsed.sentences ?? [])
        .map((s) => normalizeClueTerminology(String(s || '').trim()))
        .filter((s) => normalizeTrUpper(s).length === exactLen);

      res.json({ sentences: exactMatches });
    } catch (error) {
      const formatted = formatCleanTurkishError(
        error,
        'Anlamlı cümle önerisi alınamadı.'
      );
      if (formatted.status === 429 || formatted.status === 503) {
        console.info(`generate-hidden-sentence throttled (${formatted.status}): ${formatted.message}`);
      } else {
        console.warn(`generate-hidden-sentence failed (${formatted.status}): ${formatted.message}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Ensure unmatched /api/* routes and Express body/middleware errors always return JSON, never HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API uç noktası bulunamadı.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const formatted = formatCleanTurkishError(err, 'API isteği işlenemedi.');
    res.status(formatted.status).json({ error: formatted.message });
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Kare Bulmaca server listening on http://0.0.0.0:${PORT}`);
    // Pre-generate today's daily puzzle in background and refresh every 15 minutes
    void ensureServerDailyEdition(getIstanbulIsoDate()).catch((err) => {
      console.info('Initial daily puzzle warmup skipped:', err instanceof Error ? err.message : String(err));
    });
    setInterval(() => {
      void ensureServerDailyEdition(getIstanbulIsoDate()).catch(() => {
        // Ignore background warmup errors
      });
    }, 15 * 60 * 1000);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
