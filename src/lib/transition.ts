import type { FlavorFilter } from '../types/kb';

/**
 * Lightweight client-side transition & state store for:
 * 1) Shared-origin FLIP scale-expand animation when opening any cocktail book card
 * 2) Preserving /index filter selections & scroll position on return
 */

export interface ExpandOrigin {
  cocktailId: string;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  timestamp: number;
}

export interface RandomBloomTarget {
  cocktailId: string;
  timestamp: number;
}

export interface SavedIndexState {
  mode: 'all' | 'classics' | 'refreshing';
  selectedIngIds: string[];
  selectedBaseSpirit: string | null;
  selectedFlavors?: FlavorFilter;
  expandedCats: Record<string, boolean>;
  visibleCount: number;
  scrollY: number;
}

let pendingOrigin: ExpandOrigin | null = null;
let pendingRandomBloom: RandomBloomTarget | null = null;
let savedIndexState: SavedIndexState | null = null;

export function hasPendingExpandOrigin(): boolean {
  if (!pendingOrigin) return false;
  if (performance.now() - pendingOrigin.timestamp > 1500) {
    pendingOrigin = null;
    return false;
  }
  return true;
}

export function setRandomBloomTarget(cocktailId: string): void {
  pendingOrigin = null;
  pendingRandomBloom = { cocktailId, timestamp: performance.now() };
}

export function consumeRandomBloomTarget(cocktailId: string): boolean {
  if (!pendingRandomBloom) return false;
  const current = pendingRandomBloom;
  pendingRandomBloom = null;
  if (current.cocktailId !== cocktailId) return false;
  return performance.now() - current.timestamp <= 2000;
}

export function setExpandOriginFromElement(
  cocktailId: string,
  el: HTMLElement | null | undefined,
): void {
  if (!el) {
    pendingOrigin = null;
    return;
  }
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) {
    pendingOrigin = null;
    return;
  }
  pendingOrigin = {
    cocktailId,
    rect: {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    },
    timestamp: performance.now(),
  };
}

export function consumeExpandOrigin(cocktailId: string): ExpandOrigin | null {
  if (!pendingOrigin) return null;
  const current = pendingOrigin;
  pendingOrigin = null;
  if (current.cocktailId !== cocktailId) return null;
  // Ignore stale origins older than 1.5s
  if (performance.now() - current.timestamp > 1500) return null;
  return current;
}

export function saveIndexViewState(state: SavedIndexState): void {
  savedIndexState = {
    ...state,
    selectedIngIds: [...state.selectedIngIds],
    selectedFlavors: state.selectedFlavors ? { ...state.selectedFlavors } : undefined,
    expandedCats: { ...state.expandedCats },
  };
}

export function consumeIndexViewState(): SavedIndexState | null {
  const s = savedIndexState;
  savedIndexState = null;
  return s;
}

export function clearIndexViewState(): void {
  savedIndexState = null;
}
