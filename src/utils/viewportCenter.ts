export interface CenterViewportOptions {
  cellEl?: HTMLElement | null;
  gridEl?: HTMLElement | null;
  areaEl?: HTMLElement | null;
  behavior?: ScrollBehavior;
  /** Minimum offset in px before adjusting scroll (prevents micro-jitter while typing) */
  tolerancePx?: number;
}

/**
 * Centers the active grid section (or the specific cell being typed when the
 * viewport is compact / virtual keyboard is open) within the unobstructed band
 * between any sticky top header and the bottom of the visual viewport.
 */
export function centerCellOrGridInViewport({
  cellEl,
  gridEl,
  areaEl,
  behavior = 'smooth',
  tolerancePx = 20,
}: CenterViewportOptions): void {
  if (typeof window === 'undefined') return;
  const targetGrid = gridEl || areaEl || cellEl;
  if (!targetGrid) return;

  const vv = window.visualViewport;
  const vpTop = vv ? vv.offsetTop : 0;
  const vpHeight = vv ? vv.height : window.innerHeight;
  const vpBottom = vpTop + vpHeight;

  let obstructedTop = vpTop;
  const headerEl =
    document.querySelector('header.no-print') ||
    document.querySelector('header');
  if (headerEl) {
    const hRect = headerEl.getBoundingClientRect();
    if (hRect.height > 0 && hRect.top <= vpTop + 12 && hRect.bottom > vpTop) {
      obstructedTop = Math.max(vpTop, hRect.bottom);
    }
  }

  const safeTop = obstructedTop + 10;
  const safeBottom = vpBottom - 10;
  const safeHeight = Math.max(80, safeBottom - safeTop);
  const safeCenterY = safeTop + safeHeight / 2;

  const cellRect = cellEl?.getBoundingClientRect() ?? null;
  const gridRect = gridEl?.getBoundingClientRect() ?? null;
  const areaRect = areaEl?.getBoundingClientRect() ?? null;

  const isKeyboardLikelyOpen =
    Boolean(vv) && vv!.height < window.innerHeight * 0.85;

  let desiredDelta = 0;

  if (
    cellRect &&
    (isKeyboardLikelyOpen || !gridRect || gridRect.height > safeHeight - 16)
  ) {
    // Compact viewport or virtual keyboard open: dead-center the typed cell itself
    const cellCenterY = cellRect.top + cellRect.height / 2;
    desiredDelta = cellCenterY - safeCenterY;

    // If the entire grid actually fits inside the safe band, keep the grid framed cleanly
    if (gridRect && gridRect.height <= safeHeight - 16) {
      const projectedGridTop = gridRect.top - desiredDelta;
      const projectedGridBottom = gridRect.bottom - desiredDelta;
      if (projectedGridTop < safeTop) {
        desiredDelta -= safeTop - projectedGridTop;
      } else if (projectedGridBottom > safeBottom) {
        desiredDelta += projectedGridBottom - safeBottom;
      }
    }
  } else if (areaRect && areaRect.height <= safeHeight - 16) {
    // Full inspector + grid fits comfortably: center the entire section
    const areaCenterY = areaRect.top + areaRect.height / 2;
    desiredDelta = areaCenterY - safeCenterY;
  } else if (gridRect && gridRect.height <= safeHeight - 16) {
    // Grid itself fits comfortably: center the entire 12x12 grid
    const gridCenterY = gridRect.top + gridRect.height / 2;
    desiredDelta = gridCenterY - safeCenterY;
  } else if (cellRect) {
    const cellCenterY = cellRect.top + cellRect.height / 2;
    desiredDelta = cellCenterY - safeCenterY;
  } else if (gridRect) {
    const gridCenterY = gridRect.top + gridRect.height / 2;
    desiredDelta = gridCenterY - safeCenterY;
  }

  // Always correct immediately if the typed cell is clipped by the sticky header or keyboard
  const isCellClipped =
    cellRect !== null &&
    (cellRect.top < safeTop || cellRect.bottom > safeBottom);

  const effectiveTolerance = isCellClipped ? 4 : tolerancePx;
  if (Math.abs(desiredDelta) <= effectiveTolerance) return;

  window.scrollBy({
    top: desiredDelta,
    behavior,
  });
}
