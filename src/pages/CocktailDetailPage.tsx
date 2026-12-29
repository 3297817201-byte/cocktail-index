import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SiteHeader } from '../components/SiteHeader';
import { BookSpread } from '../components/BookSpread';
import { ArcRecommendations } from '../components/ArcRecommendations';
import { assetUrl } from '../lib/assets';
import { getBackTarget, navigateBack } from '../lib/router';
import { cancelSmoothScroll, smoothScrollTo } from '../lib/smoothScroll';
import { consumeExpandOrigin, consumeRandomBloomTarget } from '../lib/transition';
import type { Cocktail } from '../types/kb';

const FLAVOR_ROWS: Array<
  [keyof Cocktail['flavor'], string, keyof Cocktail['flavor'], string]
> = [
  ['sour', '酸', 'sweet', '甜'],
  ['bitter', '苦', 'spicy', '辛'],
  ['salty', '咸', 'alcoholic', '酒感'],
];

type TearState = 'recipe' | 'tearing' | 'story' | 'reattaching';

const TEAR_OFF_MS = 560;
const REATTACH_MS = 420;
const EXPAND_MS = 440;
const RANDOM_BLOOM_MS = 540;
const ARC_GLIDE_MS = 960;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

interface CocktailDetailPageProps {
  cocktailId: string;
  cocktails: Cocktail[];
  cocktailMap: Map<string, Cocktail>;
  onNavigate: (to: string) => void;
}

export function CocktailDetailPage({
  cocktailId,
  cocktails,
  cocktailMap,
  onNavigate,
}: CocktailDetailPageProps) {
  const [tearState, setTearState] = useState<TearState>('recipe');
  const [expandState, setExpandState] = useState<'settled' | 'expanding' | 'closing'>('settled');
  const [isArcFocused, setIsArcFocused] = useState(false);

  const mainRef = useRef<HTMLElement>(null);
  const bookParallaxRef = useRef<HTMLDivElement>(null);
  const arcBlockRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const recipeLayerRef = useRef<HTMLDivElement>(null);
  const tearZipRef = useRef<HTMLDivElement>(null);
  const swipeStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    maxDist: number;
    mode: 'undecided' | 'horizontal' | 'vertical';
    startFace: TearState;
    dragSpan: number;
    lastProgress: number;
    captured: boolean;
  } | null>(null);
  const dragSettleTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressResetTimerRef = useRef<number | null>(null);
  const tearTimerRef = useRef<number | null>(null);
  const arcRef = useRef<HTMLElement>(null);

  const cocktail = cocktailMap.get(cocktailId) ?? cocktails[0] ?? null;

  const clearTearTimer = useCallback(() => {
    if (tearTimerRef.current !== null) {
      window.clearTimeout(tearTimerRef.current);
      tearTimerRef.current = null;
    }
  }, []);

  const clearDragStyles = useCallback(() => {
    if (dragSettleTimerRef.current !== null) {
      window.clearTimeout(dragSettleTimerRef.current);
      dragSettleTimerRef.current = null;
    }
    const layer = recipeLayerRef.current;
    if (layer) {
      layer.classList.remove('is-dragging-tear');
      layer.style.transition = '';
      layer.style.transform = '';
      layer.style.opacity = '';
      layer.style.boxShadow = '';
    }
    const zip = tearZipRef.current;
    if (zip) {
      zip.style.transition = '';
      zip.style.transform = '';
      zip.style.opacity = '';
    }
  }, []);

  const clearSuppressTimer = useCallback(() => {
    if (suppressResetTimerRef.current !== null) {
      window.clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
  }, []);

  const armSuppressNextClick = useCallback(() => {
    suppressNextClickRef.current = true;
    clearSuppressTimer();
    suppressResetTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = false;
      suppressResetTimerRef.current = null;
    }, 300);
  }, [clearSuppressTimer]);

  // Reset to Recipe face when switching to another cocktail
  useEffect(() => {
    clearTearTimer();
    clearDragStyles();
    clearSuppressTimer();
    suppressNextClickRef.current = false;
    swipeStartRef.current = null;
    cancelSmoothScroll();
    setTearState('recipe');
    setIsArcFocused(false);
    return () => {
      clearTearTimer();
      clearDragStyles();
      clearSuppressTimer();
      cancelSmoothScroll();
    };
  }, [cocktailId, clearTearTimer, clearDragStyles, clearSuppressTimer]);

  // Continuous symmetric scroll parallax between Book Card <-> Variations Arc
  useEffect(() => {
    const getTransitionDistance = () => {
      const vh = window.innerHeight || 900;
      return Math.round(clamp(vh * 0.76, 480, 740));
    };

    const applyParallax = () => {
      const isMobile = window.innerWidth <= 900;
      const reduced = prefersReducedMotion() || isMobile;
      const dist = getTransitionDistance();
      const p = reduced ? 0 : clamp(window.scrollY / dist, 0, 1);

      const bookScale = 1 - 0.24 * p;
      const bookOpacity = 1 - 0.68 * p;
      const bookY = -28 * p;

      const arcScale = reduced ? 1 : 0.78 + 0.22 * p;
      const arcOpacity = reduced ? 1 : 0.25 + 0.75 * p;
      const arcY = reduced ? 0 : 48 * (1 - p);

      const bookEl = bookParallaxRef.current;
      if (bookEl) {
        if (isMobile) {
          bookEl.style.transform = '';
          bookEl.style.opacity = '';
        } else {
          bookEl.style.transform = `translate3d(0, ${bookY.toFixed(1)}px, 0) scale(${bookScale.toFixed(4)})`;
          bookEl.style.opacity = bookOpacity.toFixed(4);
        }
      }

      const arcEl = arcBlockRef.current;
      if (arcEl) {
        if (isMobile) {
          arcEl.style.transform = '';
          arcEl.style.opacity = '';
        } else {
          arcEl.style.transform = `translate3d(0, ${arcY.toFixed(1)}px, 0) scale(${arcScale.toFixed(4)})`;
          arcEl.style.opacity = arcOpacity.toFixed(4);
        }
      }

      const mainEl = mainRef.current;
      if (mainEl) {
        mainEl.setAttribute('data-parallax-progress', p.toFixed(3));
        mainEl.setAttribute('data-book-scale', bookScale.toFixed(3));
        mainEl.setAttribute('data-arc-scale', arcScale.toFixed(3));
      }

      const nextArcFocused = p >= 0.5;
      setIsArcFocused((prev) => (prev === nextArcFocused ? prev : nextArcFocused));
    };

    applyParallax();
    window.addEventListener('scroll', applyParallax, { passive: true });
    window.addEventListener('resize', applyParallax, { passive: true });
    return () => {
      window.removeEventListener('scroll', applyParallax);
      window.removeEventListener('resize', applyParallax);
    };
  }, [cocktail?.id]);

  // Shared-Origin FLIP Scale-Expand OR Dedicated Center Spatial Bloom
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !cocktail) return;

    const origin = consumeExpandOrigin(cocktail.id);
    const isRandomBloom = !origin && consumeRandomBloomTarget(cocktail.id);

    if ((!origin && !isRandomBloom) || prefersReducedMotion()) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      setExpandState('settled');
      return;
    }

    let startTransform: string;
    let startOpacity: string;
    let durationMs: number;

    if (origin) {
      const target = el.getBoundingClientRect();
      const dx =
        origin.rect.left + origin.rect.width / 2 - (target.left + target.width / 2);
      const dy =
        origin.rect.top + origin.rect.height / 2 - (target.top + target.height / 2);
      const sx = origin.rect.width / target.width;
      const sy = origin.rect.height / target.height;
      const startScale = Math.max(0.24, Math.min(0.88, Math.min(sx, sy)));
      startTransform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${startScale.toFixed(4)})`;
      startOpacity = '0.38';
      durationMs = EXPAND_MS;
    } else {
      startTransform = 'translate3d(0, 28px, 0) scale(0.84)';
      startOpacity = '0';
      durationMs = RANDOM_BLOOM_MS;
    }

    el.style.transition = 'none';
    el.style.transformOrigin = 'center center';
    el.style.transform = startTransform;
    el.style.opacity = startOpacity;
    setExpandState('expanding');

    let raf2 = 0;
    let settleTimer = 0;
    const raf1 = requestAnimationFrame(() => {
      void el.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => {
        el.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${isRandomBloom ? 360 : 280}ms ease`;
        el.style.transform = 'translate3d(0, 0, 0) scale(1)';
        el.style.opacity = '1';
        settleTimer = window.setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.opacity = '';
          setExpandState('settled');
        }, durationMs + 30);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (settleTimer) window.clearTimeout(settleTimer);
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
    };
  }, [cocktail?.id]);

  const triggerTearOff = useCallback(() => {
    clearDragStyles();
    setTearState((prev) => {
      if (prev === 'story' || prev === 'tearing') return prev;
      clearTearTimer();
      if (prefersReducedMotion()) return 'story';
      tearTimerRef.current = window.setTimeout(() => {
        setTearState('story');
        tearTimerRef.current = null;
      }, TEAR_OFF_MS);
      return 'tearing';
    });
  }, [clearTearTimer, clearDragStyles]);

  const triggerReattach = useCallback(() => {
    clearDragStyles();
    setTearState((prev) => {
      if (prev === 'recipe' || prev === 'reattaching') return prev;
      clearTearTimer();
      if (prefersReducedMotion()) return 'recipe';
      tearTimerRef.current = window.setTimeout(() => {
        setTearState('recipe');
        tearTimerRef.current = null;
      }, REATTACH_MS);
      return 'reattaching';
    });
  }, [clearTearTimer, clearDragStyles]);

  const toggleTear = useCallback(() => {
    if (tearState === 'recipe' || tearState === 'reattaching') {
      triggerTearOff();
    } else {
      triggerReattach();
    }
  }, [tearState, triggerTearOff, triggerReattach]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        triggerTearOff();
      } else if (e.key === 'ArrowLeft') {
        triggerReattach();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerTearOff, triggerReattach]);

  const handleRightPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('button, a')) return;
      if (tearState === 'tearing' || tearState === 'reattaching') return;

      clearDragStyles();
      const rect = e.currentTarget.getBoundingClientRect();
      const dragSpan = clamp(rect.width * 0.65, 96, 260);
      swipeStartRef.current = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        maxDist: 0,
        mode: 'undecided',
        startFace: tearState,
        dragSpan,
        lastProgress: 0,
        captured: false,
      };
    },
    [tearState, clearDragStyles],
  );

  const handleRightPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const start = swipeStartRef.current;
      if (!start || start.pointerId !== e.pointerId) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const dist = Math.hypot(dx, dy);
      if (dist > start.maxDist) {
        start.maxDist = dist;
      }
      if (start.maxDist > 8) {
        armSuppressNextClick();
      }

      if (start.mode === 'undecided' && dist >= 8) {
        if (Math.abs(dx) >= Math.abs(dy) * 1.1) {
          start.mode = 'horizontal';
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            start.captured = true;
          } catch {
            // Ignore capture errors on synthetic events
          }
        } else if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          start.mode = 'vertical';
          return;
        }
      }

      if (start.mode !== 'horizontal' || prefersReducedMotion()) return;

      const layer = recipeLayerRef.current;
      const zip = tearZipRef.current;
      if (!layer) return;

      if (start.startFace === 'recipe') {
        if (dx > 0) {
          const p = clamp(dx / start.dragSpan, 0, 1);
          start.lastProgress = p;
          const tx = p * 124;
          const ty = p * 88;
          const rot = p * 9.5;
          const opacity = 1 - p * 0.48;
          layer.classList.add('is-dragging-tear');
          layer.style.transition = 'none';
          layer.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
          layer.style.opacity = opacity.toFixed(3);
          layer.style.boxShadow = `-${(p * 14).toFixed(1)}px ${(p * 18).toFixed(1)}px ${(p * 32).toFixed(1)}px rgba(31, 41, 55, ${(p * 0.12).toFixed(3)})`;
          if (zip) {
            zip.style.transition = 'none';
            zip.style.transform = `scaleY(${clamp(p * 1.7, 0, 1).toFixed(3)})`;
            zip.style.opacity = clamp(p * 1.4, 0, 0.88).toFixed(3);
          }
        } else {
          start.lastProgress = 0;
          layer.classList.remove('is-dragging-tear');
          layer.style.transform = '';
          layer.style.opacity = '';
          layer.style.boxShadow = '';
          if (zip) {
            zip.style.transform = '';
            zip.style.opacity = '';
          }
        }
      } else if (start.startFace === 'story') {
        if (dx < 0) {
          const p = clamp(-dx / start.dragSpan, 0, 1);
          start.lastProgress = p;
          const tx = (1 - p) * 140;
          const ty = (1 - p) * 102;
          const rot = (1 - p) * 10;
          const opacity = clamp(p * 1.15, 0, 1);
          layer.classList.add('is-dragging-tear');
          layer.style.transition = 'none';
          layer.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
          layer.style.opacity = opacity.toFixed(3);
          layer.style.boxShadow = `-${((1 - p) * 12).toFixed(1)}px ${((1 - p) * 16).toFixed(1)}px ${((1 - p) * 28).toFixed(1)}px rgba(31, 41, 55, ${((1 - p) * 0.1).toFixed(3)})`;
        } else {
          start.lastProgress = 0;
          layer.classList.remove('is-dragging-tear');
          layer.style.transform = '';
          layer.style.opacity = '';
          layer.style.boxShadow = '';
        }
      }
    },
    [armSuppressNextClick],
  );

  const settleFromLiveDrag = useCallback(
    (targetFace: 'recipe' | 'story', commit: boolean) => {
      const layer = recipeLayerRef.current;
      const zip = tearZipRef.current;
      if (!layer) {
        clearDragStyles();
        if (commit) setTearState(targetFace);
        return;
      }

      if (zip) {
        zip.style.transition = 'opacity 180ms ease';
        zip.style.opacity = '0';
      }

      const durationMs = commit ? 300 : 220;
      layer.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durationMs}ms ease, box-shadow ${durationMs}ms ease`;

      if (targetFace === 'story') {
        layer.style.transform = 'translate3d(172px, 148px, 0) rotate(12deg)';
        layer.style.opacity = '0';
        layer.style.boxShadow = '-16px 24px 38px rgba(31, 41, 55, 0)';
      } else {
        layer.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
        layer.style.opacity = '1';
        layer.style.boxShadow = '0 0 0 rgba(31, 41, 55, 0)';
      }

      dragSettleTimerRef.current = window.setTimeout(() => {
        dragSettleTimerRef.current = null;
        if (commit) {
          setTearState(targetFace);
        }
        clearDragStyles();
      }, durationMs + 16);
    },
    [clearDragStyles],
  );

  const finishRightPointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const start = swipeStartRef.current;
      if (!start || start.pointerId !== e.pointerId) return;
      swipeStartRef.current = null;

      if (start.captured) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      }

      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const dist = Math.hypot(dx, dy);
      const maxDist = Math.max(start.maxDist, dist);

      const thresholdPx = window.innerWidth <= 900 ? 28 : 34;
      const triggeredTear = !cancelled && (dx >= thresholdPx || (dx >= 20 && dy >= 24) || start.lastProgress >= 0.24);
      const triggeredLeft = !cancelled && (dx <= -thresholdPx || (start.startFace === 'story' && start.lastProgress >= 0.24));

      if (maxDist > 8 || triggeredTear || triggeredLeft) {
        armSuppressNextClick();
      }

      if (start.mode === 'horizontal' && start.lastProgress > 0.02 && !prefersReducedMotion()) {
        if (start.startFace === 'recipe') {
          if (triggeredTear) {
            settleFromLiveDrag('story', true);
          } else {
            settleFromLiveDrag('recipe', false);
          }
        } else if (start.startFace === 'story') {
          if (triggeredLeft) {
            settleFromLiveDrag('recipe', true);
          } else {
            settleFromLiveDrag('story', false);
          }
        }
        return;
      }

      clearDragStyles();
      if (cancelled) return;

      if (triggeredTear) {
        if (start.startFace === 'recipe') triggerTearOff();
      } else if (triggeredLeft) {
        if (start.startFace === 'story') triggerReattach();
        else if (start.startFace === 'recipe') triggerTearOff();
      }
    },
    [armSuppressNextClick, clearDragStyles, settleFromLiveDrag, triggerTearOff, triggerReattach],
  );

  const handleRightPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      finishRightPointer(e, false);
    },
    [finishRightPointer],
  );

  const handleRightPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      finishRightPointer(e, true);
    },
    [finishRightPointer],
  );

  const handleRightClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        clearSuppressTimer();
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest('button, a')) return;
      toggleTear();
    },
    [toggleTear, clearSuppressTimer],
  );

  const handleToggleArcGlide = useCallback(() => {
    const vh = window.innerHeight || 900;
    const dist = Math.round(clamp(vh * 0.76, 480, 740));
    const currentProgress = clamp(window.scrollY / dist, 0, 1);
    if (isArcFocused || currentProgress >= 0.5) {
      smoothScrollTo(0, ARC_GLIDE_MS);
    } else {
      smoothScrollTo(dist, ARC_GLIDE_MS);
    }
  }, [isArcFocused]);

  const backTarget = getBackTarget();

  const handleBack = () => {
    cancelSmoothScroll();
    navigateBack('/');
  };

  if (!cocktail) {
    return (
      <div className="detail-page">
        <SiteHeader activePage="cocktail" />
        <main className="detail-loading">正在加载酒款档案…</main>
      </div>
    );
  }

  const totalRecipeLines = cocktail.ingredients.length + cocktail.garnish.length;
  const isDense = totalRecipeLines >= 8;
  const isVeryDense = totalRecipeLines >= 11;
  const isStoryActive = tearState === 'story' || tearState === 'tearing';

  // Owner's original right-page header: Chinese + English on same row, #no top-right, Japanese below
  const headerBlock = (
    <header className="book-right-head">
      <div className="book-right-title-row">
        <div className="book-right-title-group">
          <h1 className="book-right-zh">{cocktail.nameZh}</h1>
          <span className="book-right-en">{cocktail.nameEn}</span>
        </div>
        <span className="book-right-no">{cocktail.no}</span>
      </div>
      {cocktail.nameJp && <div className="book-right-ja">{cocktail.nameJp}</div>}
    </header>
  );

  const rightContent = (
    <div
      className={`book-right-stack${isDense ? ' is-dense' : ''}${isVeryDense ? ' is-very-dense' : ''}${expandState === 'expanding' ? ' is-expanding' : ''}`}
      data-book-face={isStoryActive ? 'story' : 'recipe'}
      data-tear-state={tearState}
    >
      <div
        ref={tearZipRef}
        className={`book-tear-zip${tearState === 'tearing' ? ' is-ripping' : ''}`}
        aria-hidden="true"
      />

      <div className="book-layer book-layer--story" aria-hidden={!isStoryActive}>
        {headerBlock}
        <div className="book-face book-face--story">
          <div className="story-content">
            {cocktail.storyYear && <div className="story-year">{cocktail.storyYear}</div>}
            {cocktail.storyTitle && <h3 className="story-title">{cocktail.storyTitle}</h3>}
            <div className="story-paragraphs">
              {cocktail.story.map((para, idx) => (
                <p key={idx} className="story-para">
                  {para}
                </p>
              ))}
            </div>
          </div>
          {cocktail.source && <div className="story-source">{cocktail.source}</div>}
        </div>
      </div>

      <div
        ref={recipeLayerRef}
        className={`book-layer book-layer--recipe is-state-${tearState}`}
        aria-hidden={tearState === 'story'}
      >
        {headerBlock}
        <div className="book-face book-face--recipe">
          <div className="recipe-sections">
            <div className="recipe-block">
              <div className="recipe-row-group">
                <div className="recipe-label">INGREDIENTS</div>
                <div className="recipe-list">
                  {cocktail.ingredients.map((ing, idx) => (
                    <div key={`${ing.name}-${idx}`} className="recipe-line">
                      <span className="recipe-line__name">{ing.name}</span>
                      <span className="recipe-line__dots" aria-hidden="true" />
                      <span className="recipe-line__amt">{ing.amount}</span>
                    </div>
                  ))}
                </div>
              </div>

              {cocktail.garnish.length > 0 && (
                <div className="recipe-row-group recipe-row-group--garnish">
                  <div className="recipe-label">GARNISH</div>
                  <div className="recipe-list">
                    {cocktail.garnish.map((g, idx) => (
                      <div key={`${g.name}-${idx}`} className="recipe-line">
                        <span className="recipe-line__name">{g.name}</span>
                        <span className="recipe-line__dots" aria-hidden="true" />
                        <span className="recipe-line__amt">{g.amount}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="recipe-row-group recipe-row-group--method">
              <div className="recipe-label">METHOD</div>
              <p className="recipe-method">{cocktail.method}</p>
            </div>

            <div className="recipe-row-group recipe-row-group--flavor">
              <div className="recipe-label-stack">
                <div className="recipe-label">FLAVOR</div>
                <div className="recipe-sublabel">主观评价</div>
              </div>
              <div className="flavor-matrix">
                {FLAVOR_ROWS.map(([k1, l1, k2, l2]) => (
                  <div key={k1} className="flavor-pair-row">
                    <div className="flavor-cell">
                      <span className="flavor-cell__name">{l1}</span>
                      <span
                        className="flavor-dots"
                        aria-label={`${l1} ${cocktail.flavor[k1]} / 5`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <span
                            key={n}
                            className={`flavor-dot${n <= cocktail.flavor[k1] ? ' is-on' : ''}`}
                          />
                        ))}
                      </span>
                    </div>
                    <div className="flavor-cell">
                      <span className="flavor-cell__name flavor-cell__name--wide">{l2}</span>
                      <span
                        className="flavor-dots"
                        aria-label={`${l2} ${cocktail.flavor[k2]} / 5`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <span
                            key={n}
                            className={`flavor-dot${n <= cocktail.flavor[k2] ? ' is-on' : ''}`}
                          />
                        ))}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {cocktail.tastingNotes && (
            <div className="recipe-tasting">
              <div className="recipe-tasting__label">TASTING NOTES</div>
              <p className="recipe-tasting__text">{cocktail.tastingNotes}</p>
            </div>
          )}
        </div>
      </div>

      {/* Original minimalist 2-dot page indicator (• •) */}
      <div className="book-dots book-dots--floating" role="tablist" aria-label="切换配方与故事页">
        <button
          type="button"
          role="tab"
          aria-selected={!isStoryActive}
          aria-label="配方与风味"
          className={`book-dot${!isStoryActive ? ' is-active' : ''}`}
          onClick={triggerReattach}
        />
        <button
          type="button"
          role="tab"
          aria-selected={isStoryActive}
          aria-label="沿虚线撕开故事页"
          className={`book-dot${isStoryActive ? ' is-active' : ''}`}
          onClick={triggerTearOff}
        />
      </div>
    </div>
  );

  return (
    <div className="detail-page">
      <SiteHeader activePage="cocktail" />

      <main ref={mainRef} className="detail-main">
        <div className="detail-back-bar">
          <button type="button" className="detail-back-btn page-back-btn" onClick={handleBack}>
            ← {backTarget.label}
          </button>
          <span className="detail-flip-hint">
            <span className="detail-flip-hint__desktop">
              {isStoryActive ? '点击贴回配方 · 或按 ← / →' : '沿虚线撕开故事 · 或按 ← / →'}
            </span>
            <span className="detail-flip-hint__mobile">
              {isStoryActive ? '轻滑或点击右页贴回配方' : '向右轻滑或点击右页撕开故事'}
            </span>
          </span>
        </div>

        {/* Upper Physical Open-Book Spread (exact 817 x 665px) */}
        <section className="detail-book-stage" aria-label={`${cocktail.nameZh} 酒款档案`}>
          <div ref={bookParallaxRef} className="detail-book-parallax">
            <BookSpread
              wrapRef={wrapRef}
              wrapClassName={expandState === 'closing' ? 'is-closing' : undefined}
              expandState={expandState}
              leftTitleEn={cocktail.nameEn}
              leftTitleJa={cocktail.nameJp}
              leftImageSrc={cocktail.full}
              leftImageAlt={`${cocktail.nameZh} ${cocktail.nameEn}`}
              rightContent={rightContent}
              onRightClick={handleRightClick}
              onRightPointerDown={handleRightPointerDown}
              onRightPointerMove={handleRightPointerMove}
              onRightPointerUp={handleRightPointerUp}
              onRightPointerCancel={handleRightPointerCancel}
              rightAriaLabel="右页内容，点击或向右轻滑沿虚线撕开查看故事页"
              testId={cocktail.id}
            />
          </div>
        </section>

        {/* Minimalist centered circular arrow (rotates 180deg cleanly, no redundant text label) */}
        <div className="detail-arc-cue">
          <button
            type="button"
            className={`detail-arc-cue__btn${isArcFocused ? ' is-up' : ''}`}
            aria-label={isArcFocused ? '返回酒卡详情' : '查看衍生推荐'}
            title={isArcFocused ? '返回酒卡详情' : '查看衍生推荐'}
            data-arrow-direction={isArcFocused ? 'up' : 'down'}
            onClick={handleToggleArcGlide}
          >
            <img
              src={assetUrl('/kb/brand/Down-Circle.svg')}
              alt=""
              width={37}
              height={37}
              className="detail-arc-cue__icon"
              draggable={false}
            />
          </button>
        </div>

        {/* Lower Variations Arc Block (smoothly grows from scale 0.78 -> 1.0 as user scrolls down) */}
        <div ref={arcBlockRef} className="detail-arc-block">
          <ArcRecommendations
            sectionRef={arcRef}
            cocktail={cocktail}
            allCocktails={cocktails}
            cocktailMap={cocktailMap}
            onSelectCocktail={(id) => onNavigate(`/cocktail/${encodeURIComponent(id)}`)}
          />
        </div>
      </main>
    </div>
  );
}
