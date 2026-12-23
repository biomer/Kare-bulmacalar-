import { useCallback, useEffect, useRef, useState } from 'react';
import { ArchiveView } from './components/ArchiveView';
import { ExportPublishView } from './components/ExportPublishView';
import { PlayableAppView } from './components/PlayableAppView';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { PrintSheet } from './components/PrintSheet';
import { OfflineIndicator, TopBar } from './components/TopBar';
import type { AppView, DailyEdition, OutputPuzzleMode } from './types/puzzle';
import {
  createDailyEditionForDate,
  editionNeedsAiClues,
  mergeAiCluesIntoEdition,
} from './utils/dailyEditionGenerator';
import {
  createBlankEdition,
  loadEditions,
  makeId,
  saveEditions,
} from './utils/storage';
import { decodeEditionSnapshot } from './utils/shareSnapshot';
import { getTodayIsoDate } from './utils/turkish';

function resolveInitialView(): AppView {
  if (typeof window === 'undefined') return 'play';
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'play' || param === 'export' || param === 'archive') {
    return param;
  }
  return 'play';
}

export default function App() {
  const [editions, setEditions] = useState<DailyEdition[]>(() => loadEditions());
  const [activeEditionId, setActiveEditionId] = useState<string>(() => {
    const list = loadEditions();
    const today = getTodayIsoDate();
    return list.find((e) => e.date === today)?.id || list[0]?.id || '';
  });
  const [activeView, setActiveView] = useState<AppView>(() =>
    resolveInitialView()
  );
  const [includeAnswerKeyInPrint, setIncludeAnswerKeyInPrint] = useState(true);
  const [outputMode, setOutputMode] = useState<OutputPuzzleMode>('all');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [isEnrichingClues, setIsEnrichingClues] = useState(false);

  const attemptedAiSyncRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    saveEditions(editions);
  }, [editions]);

  // Upgrade fallback clues with Gemini AI daily clues when online
  const enrichEditionWithServerClues = useCallback(
    async (targetEdition: DailyEdition, useDailyEndpoint = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (attemptedAiSyncRef.current.has(targetEdition.id)) return;
      if (!editionNeedsAiClues(targetEdition)) return;

      attemptedAiSyncRef.current.add(targetEdition.id);
      setIsEnrichingClues(true);
      try {
        if (useDailyEndpoint) {
          const res = await fetch(
            `/api/puzzles/daily?date=${encodeURIComponent(targetEdition.date)}`
          );
          if (res.ok) {
            const data = (await res.json()) as { edition?: DailyEdition };
            const serverEd = data.edition;
            if (
              serverEd &&
              Array.isArray(serverEd.puzzles) &&
              serverEd.puzzles.length > 0 &&
              !editionNeedsAiClues(serverEd)
            ) {
              setEditions((prev) =>
                prev.map((ed) => {
                  if (ed.id !== targetEdition.id) return ed;
                  // Keep existing edition/puzzle IDs if grid matches, otherwise adopt server edition with preserved id
                  const localPuzzle = ed.puzzles[0];
                  const serverPuzzle = serverEd.puzzles[0];
                  return {
                    ...serverEd,
                    id: ed.id,
                    puzzles: [
                      {
                        ...serverPuzzle,
                        id: localPuzzle?.id || serverPuzzle.id,
                      },
                    ],
                  };
                })
              );
              return;
            }
          }
        }

        const puzzle = targetEdition.puzzles[0];
        if (!puzzle) return;
        const readySlots = puzzle.slots.filter(
          (s) => !s.answer.includes('_') && s.answer.length >= 2
        );
        if (readySlots.length === 0) return;

        const clueMap = new Map<
          string,
          {
            clue: string;
            hint: string;
            category: string;
            difficulty: 'Kolay' | 'Orta' | 'Zor';
          }
        >();

        const batchSize = 25;
        for (let i = 0; i < readySlots.length; i += batchSize) {
          const slice = readySlots.slice(i, i + batchSize);
          const res = await fetch('/api/puzzles/generate-clues', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              puzzleTitle: puzzle.title,
              puzzleType: 'kare',
              tone: puzzle.tone,
              theme: puzzle.theme,
              entries: slice.map((t) => ({
                id: t.id,
                answer: t.answer,
                length: t.length,
                direction: t.direction,
              })),
            }),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            clues?: Array<Record<string, unknown>>;
          };
          const list = Array.isArray(data.clues) ? data.clues : [];
          const sliceIds = new Set(slice.map((s) => s.id));
          list.forEach((item, idx) => {
            const rawId = String(item.id ?? '').trim();
            const targetId = sliceIds.has(rawId)
              ? rawId
              : list.length === slice.length
                ? slice[idx].id
                : rawId;
            const clue = String(item.clue ?? '').trim();
            if (!targetId || !clue) return;
            const difficulty =
              item.difficulty === 'Kolay' || item.difficulty === 'Zor'
                ? item.difficulty
                : 'Orta';
            clueMap.set(targetId, {
              clue,
              hint: String(item.hint ?? '').trim(),
              category: String(item.category || puzzle.theme || 'Genel').trim(),
              difficulty,
            });
          });
        }

        if (clueMap.size > 0) {
          setEditions((prev) =>
            prev.map((ed) =>
              ed.id === targetEdition.id
                ? mergeAiCluesIntoEdition(ed, clueMap)
                : ed
            )
          );
        }
      } catch {
        // Offline or quota fallback remains seamlessly playable
      } finally {
        setIsEnrichingClues(false);
      }
    },
    []
  );

  // Automatic daily puzzle check on mount, window focus, and midnight rollover
  const ensureTodayPuzzleExists = useCallback(() => {
    const today = getTodayIsoDate();
    setEditions((prev) => {
      const existingToday = prev.find((e) => e.date === today);
      if (existingToday) {
        return prev;
      }
      const created = createDailyEditionForDate(today, 0);
      setActiveEditionId(created.id);
      return [created, ...prev];
    });
  }, []);

  useEffect(() => {
    ensureTodayPuzzleExists();
    const timer = window.setInterval(ensureTodayPuzzleExists, 60 * 1000);
    const onFocus = () => ensureTodayPuzzleExists();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureTodayPuzzleExists();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ensureTodayPuzzleExists]);

  const activeEdition =
    editions.find((e) => e.id === activeEditionId) || editions[0];

  useEffect(() => {
    if (!activeEdition) return;
    if (editionNeedsAiClues(activeEdition)) {
      const isDefaultDaily = activeEdition.id.endsWith('_0');
      void enrichEditionWithServerClues(activeEdition, isDefaultDaily);
    }
  }, [activeEdition, enrichEditionWithServerClues]);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#paket=')) return;
    let active = true;
    decodeEditionSnapshot(hash).then((shared) => {
      if (!active || !shared) return;
      const imported: DailyEdition = {
        ...shared,
        id: makeId('ed'),
        editionTitle: `${shared.editionTitle} (Paylaşılan)`,
        updatedAt: new Date().toISOString(),
      };
      setEditions((prev) => [imported, ...prev]);
      setActiveEditionId(imported.id);
      setActiveView('play');
      window.history.replaceState(null, '', window.location.pathname);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCreateNewEdition = (date: string) => {
    const salt = Math.floor(Math.random() * 100000) + 1;
    const fresh = createBlankEdition(date, salt);
    setEditions((prev) => [fresh, ...prev]);
    setActiveEditionId(fresh.id);
    setActiveView('play');
    void enrichEditionWithServerClues(fresh, false);
  };

  const handleDuplicateEdition = (id: string) => {
    const source = editions.find((e) => e.id === id);
    if (!source) return;
    const now = new Date().toISOString();
    const copy: DailyEdition = {
      ...JSON.parse(JSON.stringify(source)),
      id: makeId('ed'),
      editionTitle: `${source.editionTitle} (Kopya)`,
      createdAt: now,
      updatedAt: now,
    };
    setEditions((prev) => [copy, ...prev]);
    setActiveEditionId(copy.id);
    setActiveView('play');
  };

  const handleDeleteEdition = (id: string) => {
    if (editions.length <= 1) return;
    const next = editions.filter((e) => e.id !== id);
    setEditions(next);
    if (activeEditionId === id && next[0]) {
      setActiveEditionId(next[0].id);
    }
  };

  const handleImportEdition = (imported: DailyEdition) => {
    const normalized: DailyEdition = {
      ...imported,
      id: makeId('ed'),
      updatedAt: new Date().toISOString(),
    };
    setEditions((prev) => [normalized, ...prev]);
    setActiveEditionId(normalized.id);
    setActiveView('play');
  };

  const handleTriggerPrint = () => {
    setShowPrintModal(true);
  };

  return (
    <>
      <div className="no-print min-h-screen flex flex-col bg-[#EFF4EC] text-[#18291E]">
        <TopBar
          activeView={activeView}
          onSelectView={setActiveView}
          onQuickPrint={handleTriggerPrint}
        />

        <main className="flex-1 pb-44 sm:pb-32">
          {activeView === 'play' && activeEdition && (
            <PlayableAppView
              edition={activeEdition}
              isSyncingClues={isEnrichingClues}
            />
          )}

          {activeView === 'export' && activeEdition && (
            <ExportPublishView
              edition={activeEdition}
              includeAnswerKeyInPrint={includeAnswerKeyInPrint}
              onToggleAnswerKey={setIncludeAnswerKeyInPrint}
              outputMode={outputMode}
              onChangeOutputMode={setOutputMode}
            />
          )}

          {activeView === 'archive' && (
            <ArchiveView
              editions={editions}
              activeEditionId={activeEdition?.id || ''}
              onSelectEdition={(id) => {
                setActiveEditionId(id);
                setActiveView('play');
              }}
              onOpenExport={(id) => {
                setActiveEditionId(id);
                setActiveView('export');
              }}
              onCreateNewEdition={handleCreateNewEdition}
              onDuplicateEdition={handleDuplicateEdition}
              onDeleteEdition={handleDeleteEdition}
              onImportEdition={handleImportEdition}
            />
          )}
        </main>

        <OfflineIndicator />
      </div>

      {activeEdition && showPrintModal && (
        <PrintPreviewModal
          edition={activeEdition}
          includeAnswerKey={includeAnswerKeyInPrint}
          onToggleAnswerKey={setIncludeAnswerKeyInPrint}
          outputMode={outputMode}
          onChangeOutputMode={setOutputMode}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {activeEdition && (
        <PrintSheet
          edition={activeEdition}
          includeAnswerKey={includeAnswerKeyInPrint}
          outputMode={outputMode}
        />
      )}
    </>
  );
}
