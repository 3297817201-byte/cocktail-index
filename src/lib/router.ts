import { useCallback, useEffect, useState } from 'react';
import { BASE_PATH, BASE_URL } from './assets';
import { cancelSmoothScroll } from './smoothScroll';
import { FLAVOR_KEYS, type FlavorFilter } from '../types/kb';

export function stripBasePath(pathname: string): string {
  if (!BASE_PATH) {
    return pathname || '/';
  }
  if (pathname === BASE_PATH || pathname === `${BASE_PATH}/`) {
    return '/';
  }
  if (pathname.startsWith(`${BASE_PATH}/`)) {
    return pathname.slice(BASE_PATH.length) || '/';
  }
  return pathname || '/';
}

export function routeHref(to: string): string {
  if (!to) return BASE_URL;
  const clean = to.startsWith('/') ? to : `/${to}`;
  if (!BASE_PATH) return clean;
  if (clean === '/') return BASE_URL;
  if (clean === BASE_PATH || clean.startsWith(`${BASE_PATH}/`)) return clean;
  return `${BASE_PATH}${clean}`;
}

export function withBasePath(to: string): string {
  const url = new URL(to, window.location.origin);
  const internalPathname = stripBasePath(url.pathname);
  const normalizedInternal = internalPathname.startsWith('/')
    ? internalPathname
    : `/${internalPathname}`;

  let fullPathname: string;
  if (!BASE_PATH) {
    fullPathname = normalizedInternal;
  } else if (normalizedInternal === '/') {
    fullPathname = BASE_URL;
  } else {
    fullPathname = `${BASE_PATH}${normalizedInternal}`;
  }
  return `${fullPathname}${url.search}${url.hash}`;
}

export type AppRoute =
  | { page: 'home' }
  | { page: 'daily' }
  | {
      page: 'index';
      mode: 'all' | 'classics' | 'refreshing';
      spirit: string | null;
      ingredient: string | null;
      flavors: Partial<FlavorFilter>;
    }
  | { page: 'cocktail'; id: string }
  | { page: 'glassware'; id: string | null }
  | { page: 'about'; section: 'intro' | 'xiaomo' | 'business' };

export type TransitionDirection = 'initial' | 'forward' | 'back';
export type TransitionKind = 'spatial' | 'random-bloom';

export interface NavOriginEntry {
  url: string;
  label: string;
  scrollY: number;
}

export interface NavigateOptions {
  replace?: boolean;
  scrollTop?: boolean;
  fromLabel?: string;
  direction?: 'forward' | 'back';
  transitionKind?: TransitionKind;
}

export const HOME_TOP_EVENT = 'cocktail:home-top';
export const STAGE_SETTLED_EVENT = 'cocktail:stage-settled';

const navStack: NavOriginEntry[] = [];
let pendingRestoreScrollY: number | null = null;
let lastDirection: TransitionDirection = 'initial';
let lastKind: TransitionKind = 'spatial';
let lastShouldScrollTop = true;
let navSeq = 0;
let programmaticPopInFlight = false;

function dispatchProgrammaticPop(): void {
  programmaticPopInFlight = true;
  try {
    window.dispatchEvent(new PopStateEvent('popstate'));
  } finally {
    programmaticPopInFlight = false;
  }
}

export function parseLocation(pathname: string, search: string, hash: string): AppRoute {
  const cleanPath = stripBasePath(pathname).replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (cleanPath === '/daily') {
    return { page: 'daily' };
  }

  if (cleanPath === '/index') {
    const rawMode = params.get('mode');
    const mode: 'all' | 'classics' | 'refreshing' =
      rawMode === 'classics' || rawMode === 'refreshing' ? rawMode : 'all';
    const flavors: Partial<FlavorFilter> = {};
    for (const k of FLAVOR_KEYS) {
      const raw = params.get(k);
      if (raw !== null) {
        const parsed = Number.parseInt(raw, 10);
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 5) {
          flavors[k] = parsed;
        }
      }
    }
    return {
      page: 'index',
      mode,
      spirit: params.get('spirit'),
      ingredient: params.get('ing'),
      flavors,
    };
  }

  if (cleanPath.startsWith('/cocktail/')) {
    const id = decodeURIComponent(cleanPath.slice('/cocktail/'.length));
    if (id) return { page: 'cocktail', id };
  }

  if (cleanPath === '/glassware') {
    return { page: 'glassware', id: null };
  }
  if (cleanPath.startsWith('/glassware/')) {
    const id = decodeURIComponent(cleanPath.slice('/glassware/'.length));
    return { page: 'glassware', id: id || null };
  }

  if (cleanPath === '/about') {
    const h = hash.replace(/^#/, '');
    const section = h === 'intro' || h === 'business' ? h : 'xiaomo';
    return { page: 'about', section };
  }

  return { page: 'home' };
}

function inferCurrentPageLabel(): string {
  const route = parseLocation(
    window.location.pathname,
    window.location.search,
    window.location.hash,
  );
  if (route.page === 'home') {
    const vh = window.innerHeight || 900;
    if (window.scrollY >= vh * 0.55) return '双中心画廊';
    return '首页';
  }
  if (route.page === 'daily') return '每日推荐';
  if (route.page === 'index') return '全部图鉴';
  if (route.page === 'glassware') return '杯型图鉴';
  if (route.page === 'about') return '关于我们';
  if (route.page === 'cocktail') return '上一款酒';
  return '首页';
}

export function getBackTarget(): { label: string; hasHistory: boolean } {
  const prev = navStack[navStack.length - 1];
  if (!prev) {
    return { label: '返回首页', hasHistory: false };
  }
  return { label: `返回${prev.label}`, hasHistory: true };
}

export function consumePendingRouteScrollY(): number | null {
  const y = pendingRestoreScrollY;
  pendingRestoreScrollY = null;
  return y;
}

export function navigate(to: string, opts?: NavigateOptions) {
  cancelSmoothScroll();
  const targetUrl = new URL(withBasePath(to), window.location.origin);
  const currentUrl =
    window.location.pathname + window.location.search + window.location.hash;
  const nextUrl = targetUrl.pathname + targetUrl.search + targetUrl.hash;

  const curRoute = parseLocation(
    window.location.pathname,
    window.location.search,
    window.location.hash,
  );
  const nextRoute = parseLocation(targetUrl.pathname, targetUrl.search, targetUrl.hash);

  if (!opts?.replace && nextUrl !== currentUrl) {
    const isSameGlasswareBrowse =
      curRoute.page === 'glassware' && nextRoute.page === 'glassware';
    if (!isSameGlasswareBrowse) {
      navStack.push({
        url: currentUrl,
        label: opts?.fromLabel ?? inferCurrentPageLabel(),
        scrollY: Math.round(window.scrollY),
      });
      if (navStack.length > 30) navStack.shift();
    }
  }

  pendingRestoreScrollY = null;
  lastDirection = opts?.direction ?? 'forward';
  lastKind = opts?.transitionKind ?? 'spatial';
  lastShouldScrollTop = opts?.scrollTop !== false;
  navSeq += 1;

  if (opts?.replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }
  dispatchProgrammaticPop();
}

export function navigateHomeTop(): void {
  cancelSmoothScroll();
  pendingRestoreScrollY = null;
  const currentUrl =
    window.location.pathname + window.location.search + window.location.hash;
  const homeUrl = withBasePath('/');
  const isAlreadyHomeRoot =
    stripBasePath(window.location.pathname) === '/' &&
    !window.location.search &&
    !window.location.hash;

  if (!isAlreadyHomeRoot) {
    navStack.push({
      url: currentUrl,
      label: inferCurrentPageLabel(),
      scrollY: Math.round(window.scrollY),
    });
    if (navStack.length > 30) navStack.shift();
    window.history.pushState(null, '', homeUrl);
  }

  lastDirection = 'back';
  lastKind = 'spatial';
  lastShouldScrollTop = true;
  navSeq += 1;
  dispatchProgrammaticPop();
  window.dispatchEvent(new CustomEvent(HOME_TOP_EVENT));
}

export function navigateBack(fallback = '/'): void {
  cancelSmoothScroll();
  const prev = navStack.pop();
  lastDirection = 'back';
  lastKind = 'spatial';
  navSeq += 1;

  if (!prev) {
    pendingRestoreScrollY = null;
    lastShouldScrollTop = true;
    window.history.pushState(null, '', withBasePath(fallback));
    dispatchProgrammaticPop();
    return;
  }

  pendingRestoreScrollY = prev.scrollY;
  lastShouldScrollTop = false;
  window.history.pushState(null, '', prev.url);
  dispatchProgrammaticPop();
}

export interface RouteSnapshot {
  route: AppRoute;
  routeKey: number;
  direction: TransitionDirection;
  kind: TransitionKind;
  shouldScrollTop: boolean;
}

export function useRoute(): {
  snapshot: RouteSnapshot;
  route: AppRoute;
  go: (to: string, opts?: NavigateOptions) => void;
} {
  const [snapshot, setSnapshot] = useState<RouteSnapshot>(() => ({
    route: parseLocation(window.location.pathname, window.location.search, window.location.hash),
    routeKey: 0,
    direction: 'initial',
    kind: 'spatial',
    shouldScrollTop: true,
  }));

  useEffect(() => {
    const onPop = () => {
      if (!programmaticPopInFlight) {
        // Native browser Back/Forward navigation: advance navSeq so App always transitions!
        cancelSmoothScroll();
        pendingRestoreScrollY = null;
        lastDirection = 'back';
        lastKind = 'spatial';
        lastShouldScrollTop = true;
        navSeq += 1;
      }
      setSnapshot({
        route: parseLocation(
          window.location.pathname,
          window.location.search,
          window.location.hash,
        ),
        routeKey: navSeq,
        direction: lastDirection,
        kind: lastKind,
        shouldScrollTop: lastShouldScrollTop,
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((to: string, opts?: NavigateOptions) => {
    navigate(to, opts);
  }, []);

  return { snapshot, route: snapshot.route, go };
}
