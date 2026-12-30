import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildBaseSpiritGroups,
  buildCocktailMap,
  loadCocktails,
  loadGlassware,
  loadHeroDrinks,
  loadIngredientsIndex,
  loadSearchIndex,
} from './lib/kb';
import { KbContext } from './lib/kbContext';
import {
  consumePendingRouteScrollY,
  HOME_TOP_EVENT,
  STAGE_SETTLED_EVENT,
  useRoute,
  type RouteSnapshot,
  type TransitionDirection,
} from './lib/router';
import { hasPendingExpandOrigin } from './lib/transition';
import type {
  Cocktail,
  GlasswareIndex,
  HeroDrink,
  IngredientsIndex,
  SearchIndexEntry,
} from './types/kb';
import { HomePage } from './pages/HomePage';
import { DailyPage } from './pages/DailyPage';
import { IngredientsIndexPage } from './pages/IngredientsIndexPage';
import { CocktailDetailPage } from './pages/CocktailDetailPage';
import { GlasswarePage } from './pages/GlasswarePage';
import { AboutPage } from './pages/AboutPage';

type SpatialPhase = 'idle' | 'exiting' | 'entering';

const EXIT_FORWARD_MS = 210;
const EXIT_BACK_MS = 190;
const ENTER_FORWARD_MS = 510;
const ENTER_BACK_MS = 460;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function applyScrollForRoute(snap: RouteSnapshot) {
  const restoreY = consumePendingRouteScrollY();
  if (restoreY !== null) {
    window.scrollTo({ top: restoreY, left: 0, behavior: 'instant' as ScrollBehavior });
    requestAnimationFrame(() => {
      window.scrollTo({ top: restoreY, left: 0, behavior: 'instant' as ScrollBehavior });
    });
    return;
  }
  if (snap.shouldScrollTop) {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    });
  }
}

export function App() {
  const { snapshot, go } = useRoute();

  const [cocktails, setCocktails] = useState<Cocktail[]>([]);
  const [searchIndex, setSearchIndex] = useState<SearchIndexEntry[]>([]);
  const [heroDrinks, setHeroDrinks] = useState<HeroDrink[]>([]);
  const [ingredientsIndex, setIngredientsIndex] = useState<IngredientsIndex | null>(null);
  const [glasswareIndex, setGlasswareIndex] = useState<GlasswareIndex | null>(null);

  // Direction-aware Spatial Depth Route Transition controller
  const [displayed, setDisplayed] = useState<RouteSnapshot>(snapshot);
  const [phase, setPhase] = useState<SpatialPhase>('idle');
  const [animDir, setAnimDir] = useState<TransitionDirection>('initial');
  const exitTimerRef = useRef<number | null>(null);
  const enterTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadCocktails(),
      loadSearchIndex(),
      loadHeroDrinks(),
      loadIngredientsIndex(),
      loadGlassware(),
    ])
      .then(([cList, sIdx, hList, ingIdx, glassIdx]) => {
        if (!active) return;
        setCocktails(cList);
        setSearchIndex(sIdx);
        setHeroDrinks(hList);
        setIngredientsIndex(ingIdx);
        setGlasswareIndex(glassIdx);
      })
      .catch((err) => {
        console.error('Knowledge base initialization failed:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (snapshot.routeKey === displayed.routeKey) return;

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }

    const isSameHome =
      displayed.route.page === 'home' && snapshot.route.page === 'home';
    const isSameGlassware =
      displayed.route.page === 'glassware' && snapshot.route.page === 'glassware';
    const isSameIndexFilter =
      displayed.route.page === 'index' && snapshot.route.page === 'index';
    const isFlipToDetail =
      snapshot.route.page === 'cocktail' && hasPendingExpandOrigin();

    // Already on Home: skip spatial fade and glide cleanly back to top
    if (isSameHome) {
      setDisplayed(snapshot);
      setPhase('idle');
      setAnimDir('initial');
      if (snapshot.shouldScrollTop) {
        window.dispatchEvent(new CustomEvent(HOME_TOP_EVENT));
      }
      return;
    }

    // Instant swap for reduced motion, intra-page tab switches, or coordinate-exact FLIP cards
    if (prefersReducedMotion() || isSameGlassware || isSameIndexFilter || isFlipToDetail) {
      setDisplayed(snapshot);
      setPhase('idle');
      setAnimDir('initial');
      return;
    }

    const dir: TransitionDirection =
      snapshot.direction === 'back' ? 'back' : 'forward';
    const exitMs = dir === 'back' ? EXIT_BACK_MS : EXIT_FORWARD_MS;
    const enterMs = dir === 'back' ? ENTER_BACK_MS : ENTER_FORWARD_MS;

    setAnimDir(dir);
    setPhase('exiting');

    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      setDisplayed(snapshot);
      setPhase('entering');

      enterTimerRef.current = window.setTimeout(() => {
        enterTimerRef.current = null;
        setPhase('idle');
      }, enterMs);
    }, exitMs);
  }, [snapshot, displayed.routeKey, displayed.route.page]);

  // Apply scroll reset/restoration AFTER React commits the new page (and unmounts /about overflow lock)
  useLayoutEffect(() => {
    if (displayed.routeKey === 0) return;
    applyScrollForRoute(displayed);
  }, [displayed.routeKey]);

  // Once spatial stage settles to untransformed idle state, notify HomePage to re-measure exact viewport slots
  useEffect(() => {
    if (phase !== 'idle') return;
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent(STAGE_SETTLED_EVENT));
    });
    return () => cancelAnimationFrame(rafId);
  }, [phase, displayed.routeKey]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (enterTimerRef.current !== null) window.clearTimeout(enterTimerRef.current);
    };
  }, []);

  const cocktailMap = useMemo(() => buildCocktailMap(cocktails), [cocktails]);
  const spiritGroups = useMemo(
    () => buildBaseSpiritGroups(cocktails, ingredientsIndex),
    [cocktails, ingredientsIndex],
  );
  const kbContextValue = useMemo(
    () => ({
      cocktails,
      cocktailMap,
      searchIndex,
      spiritGroups,
      onNavigate: go,
    }),
    [cocktails, cocktailMap, searchIndex, spiritGroups, go],
  );

  const route = displayed.route;
  let pageNode: React.ReactNode;

  if (route.page === 'daily') {
    pageNode = <DailyPage cocktails={cocktails} onNavigate={go} />;
  } else if (route.page === 'index') {
    pageNode = (
      <IngredientsIndexPage
        cocktails={cocktails}
        searchIndex={searchIndex}
        ingredientsIndex={ingredientsIndex}
        initialMode={route.mode}
        initialSpirit={route.spirit}
        initialIngredient={route.ingredient}
        initialFlavors={route.flavors}
        onNavigate={go}
      />
    );
  } else if (route.page === 'cocktail') {
    pageNode = (
      <CocktailDetailPage
        cocktailId={route.id}
        cocktails={cocktails}
        cocktailMap={cocktailMap}
        onNavigate={go}
      />
    );
  } else if (route.page === 'glassware') {
    pageNode = (
      <GlasswarePage
        glasswareIndex={glasswareIndex}
        selectedGlassId={route.id}
        cocktailMap={cocktailMap}
        onNavigate={go}
      />
    );
  } else if (route.page === 'about') {
    pageNode = <AboutPage cocktailMap={cocktailMap} initialSection={route.section} />;
  } else {
    pageNode = (
      <HomePage
        cocktails={cocktails}
        cocktailMap={cocktailMap}
        searchIndex={searchIndex}
        heroDrinks={heroDrinks}
        ingredientsIndex={ingredientsIndex}
        onNavigate={go}
      />
    );
  }

  const stageClass =
    phase === 'exiting'
      ? `spatial-stage is-exiting-${animDir === 'back' ? 'back' : 'forward'}`
      : phase === 'entering'
        ? `spatial-stage is-entering-${animDir === 'back' ? 'back' : 'forward'}`
        : 'spatial-stage';

  return (
    <KbContext.Provider value={kbContextValue}>
      <div
        className={stageClass}
        data-spatial-phase={phase}
        data-spatial-dir={animDir}
        data-route-page={route.page}
      >
        {pageNode}
      </div>
    </KbContext.Provider>
  );
}
