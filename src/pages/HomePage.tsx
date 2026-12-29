import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { buildBaseSpiritGroups } from '../lib/kb';
import {
  cancelSmoothScroll,
  getActiveSmoothScroll,
  smoothScrollTo,
} from '../lib/smoothScroll';
import {
  HOME_TOP_EVENT,
  STAGE_SETTLED_EVENT,
  type NavigateOptions,
} from '../lib/router';
import { setExpandOriginFromElement, setRandomBloomTarget } from '../lib/transition';
import type { Cocktail, HeroDrink, IngredientsIndex, SearchIndexEntry } from '../types/kb';
import { BrandWordmark } from '../components/BrandWordmark';
import { HeroShowcase } from '../components/HeroShowcase';
import { HomeSearchBar, type SearchPanelMode } from '../components/HomeSearchBar';
import { DualCenterGallery } from '../components/DualCenterGallery';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

const STAGE1_END_Y = 140;
const STAGE2_START_Y = 152;
const STAGE2_END_Y = 480;
const BRAND_FADE_START_Y = 340;
const BRAND_FADE_END_Y = 480;
const STAGE1_SEARCH_FACTOR = 0.55;
const SECTION_GLIDE_MS = 960;
const HOME_TOP_GLIDE_MS = 620;

function smoothStage2Ease(t: number): number {
  const m0 = 0.42;
  return m0 * t + (3 - 2 * m0) * t * t + (m0 - 2) * t * t * t;
}

interface HomePageProps {
  cocktails: Cocktail[];
  cocktailMap: Map<string, Cocktail>;
  searchIndex: SearchIndexEntry[];
  heroDrinks: HeroDrink[];
  ingredientsIndex: IngredientsIndex | null;
  onNavigate: (to: string, opts?: NavigateOptions) => void;
}

/**
 * Pure 2-Screen Home Loop:
 * Screen 01: A-White-v3 90° Top-Down Five-Cup Living Tabletop + Minimal Header ("关于我们" only)
 *            + Unified BrandWordmark + Search Bar + 4 Core Category Links + Meta & ↓
 * Screen 02: Dual-Center 1,215 Random Gallery + Full 4-Item Docked Header
 *
 * Includes ~960ms gentle glide & zero-collision search docking directly into the 3-column CSS Grid header center slot.
 */
export function HomePage({
  cocktails,
  cocktailMap,
  searchIndex,
  heroDrinks: _heroDrinks,
  ingredientsIndex,
  onNavigate,
}: HomePageProps) {
  const [panelMode, setPanelMode] = useState<SearchPanelMode>('closed');
  const [isDocked, setIsDocked] = useState(false);
  const [isBrandVisible, setIsBrandVisible] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const homeHeaderRef = useRef<HTMLElement>(null);

  const heroSectionRef = useRef<HTMLElement>(null);
  const searchAnchorRef = useRef<HTMLDivElement>(null);
  const dockSlotRef = useRef<HTMLDivElement>(null);
  const homeBrandRef = useRef<HTMLButtonElement>(null);
  const dockNavLinksRef = useRef<HTMLDivElement>(null);
  const wordmarkWrapRef = useRef<HTMLDivElement>(null);
  const glassesStageRef = useRef<HTMLDivElement>(null);
  const quickLinksRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const searchDockRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLElement>(null);

  const restRectRef = useRef({ top: 520, left: 420, width: 600 });
  const dockedRectRef = useRef({ top: 16, left: 520, width: 400 });
  const panelModeRef = useRef<SearchPanelMode>('closed');
  const wheelCooldownUntilRef = useRef(0);
  const applyScrollGeometryRef = useRef<() => void>(() => {});
  const measureAndApplyRef = useRef<() => void>(() => {});

  useEffect(() => {
    panelModeRef.current = panelMode;
  }, [panelMode]);

  useEffect(() => {
    if (!isBrandVisible && mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [isBrandVisible, mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (homeHeaderRef.current && !homeHeaderRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  // Synchronous two-stage zero-overlap scroll geometry docking smoothly into the CSS Grid center slot
  useEffect(() => {
    const measureSlots = () => {
      if (searchAnchorRef.current) {
        const r = searchAnchorRef.current.getBoundingClientRect();
        restRectRef.current = {
          top: Math.round(r.top + window.scrollY),
          left: r.left,
          width: r.width,
        };
      }
      if (dockSlotRef.current) {
        const s = dockSlotRef.current.getBoundingClientRect();
        if (s.width > 0) {
          dockedRectRef.current = {
            top: Math.round(s.top + (s.height - 40) / 2),
            left: s.left,
            width: s.width,
          };
        }
      }
    };

    const applyScrollGeometry = () => {
      const y = Math.max(0, window.scrollY);
      const rest = restRectRef.current;
      const docked = dockedRectRef.current;

      const p1 = clamp(y / STAGE1_END_Y, 0, 1);
      const heroOpacity = p1 >= 1 ? 0 : Math.pow(1 - p1, 1.35);
      const heroLift = -p1 * 28;
      const quickOpacity = clamp(1 - y / 105, 0, 1);
      const footerOpacity = clamp(1 - y / 95, 0, 1);

      const wm = wordmarkWrapRef.current;
      if (wm) {
        wm.style.opacity = heroOpacity.toFixed(4);
        wm.style.transform = `translate3d(0, ${heroLift.toFixed(1)}px, 0)`;
        wm.style.visibility = heroOpacity <= 0.001 ? 'hidden' : 'visible';
      }

      const gs = glassesStageRef.current;
      if (gs) {
        gs.style.setProperty('--flatlay-p', p1.toFixed(4));
        gs.style.opacity = heroOpacity.toFixed(4);
        gs.style.visibility = heroOpacity <= 0.001 ? 'hidden' : 'visible';
        gs.classList.toggle('is-scroll-hidden', heroOpacity <= 0.08);
      }

      const ql = quickLinksRef.current;
      if (ql) {
        ql.style.opacity = quickOpacity.toFixed(4);
        ql.style.transform = `translate3d(0, ${(-p1 * 14).toFixed(1)}px, 0)`;
        ql.style.visibility = quickOpacity <= 0.001 ? 'hidden' : 'visible';
        ql.style.pointerEvents = quickOpacity <= 0.05 ? 'none' : 'auto';
      }

      const ft = footerRef.current;
      if (ft) {
        ft.style.opacity = footerOpacity.toFixed(4);
        ft.style.transform = `translate3d(0, ${(p1 * 12).toFixed(1)}px, 0)`;
        ft.style.visibility = footerOpacity <= 0.001 ? 'hidden' : 'visible';
      }

      let currentTop: number;
      let currentLeft: number;
      let currentWidth: number;
      let dockedNow = false;

      if (y <= STAGE2_START_Y) {
        currentTop = rest.top - y * STAGE1_SEARCH_FACTOR;
        currentLeft = rest.left;
        currentWidth = rest.width;
      } else {
        const s2StartTop = rest.top - STAGE2_START_Y * STAGE1_SEARCH_FACTOR;
        const t2 = clamp((y - STAGE2_START_Y) / (STAGE2_END_Y - STAGE2_START_Y), 0, 1);
        const easedTop = smoothStage2Ease(t2);
        const easedGeo = 1 - Math.pow(1 - t2, 2.2);
        currentTop = s2StartTop + (docked.top - s2StartTop) * easedTop;
        currentLeft = rest.left + (docked.left - rest.left) * easedGeo;
        currentWidth = rest.width + (docked.width - rest.width) * easedGeo;
        dockedNow = t2 >= 0.72;
      }

      const dock = searchDockRef.current;
      if (dock) {
        dock.style.top = `${currentTop.toFixed(1)}px`;
        dock.style.left = `${currentLeft.toFixed(1)}px`;
        dock.style.width = `${currentWidth.toFixed(1)}px`;
        dock.style.transform = 'none';
      }

      const brandT = clamp(
        (y - BRAND_FADE_START_Y) / (BRAND_FADE_END_Y - BRAND_FADE_START_Y),
        0,
        1,
      );
      const brandOpacity = brandT * brandT * (3 - 2 * brandT);
      const brandEl = homeBrandRef.current;
      if (brandEl) {
        brandEl.style.opacity = brandOpacity.toFixed(4);
        brandEl.style.transform = `translate3d(0, ${((1 - brandOpacity) * 4).toFixed(1)}px, 0)`;
        brandEl.style.pointerEvents = brandOpacity > 0.1 ? 'auto' : 'none';
        brandEl.style.visibility = brandOpacity <= 0.001 ? 'hidden' : 'visible';
      }

      const dockNavEl = dockNavLinksRef.current;
      if (dockNavEl) {
        dockNavEl.style.opacity = brandOpacity.toFixed(4);
        dockNavEl.style.transform = `translate3d(0, ${((1 - brandOpacity) * 4).toFixed(1)}px, 0)`;
        dockNavEl.style.pointerEvents = brandOpacity > 0.1 ? 'auto' : 'none';
        dockNavEl.style.visibility = brandOpacity <= 0.001 ? 'hidden' : 'visible';
      }

      const brandNow = brandT >= 0.5;
      setIsBrandVisible((prev) => (prev === brandNow ? prev : brandNow));
      setIsDocked((prev) => (prev === dockedNow ? prev : dockedNow));
    };

    const onResize = () => {
      measureSlots();
      applyScrollGeometry();
    };

    applyScrollGeometryRef.current = applyScrollGeometry;
    measureAndApplyRef.current = onResize;

    measureSlots();
    applyScrollGeometry();
    const rafInit = requestAnimationFrame(onResize);
    window.addEventListener('scroll', applyScrollGeometry, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener(STAGE_SETTLED_EVENT, onResize);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      if (searchAnchorRef.current) ro.observe(searchAnchorRef.current);
      if (dockSlotRef.current) ro.observe(dockSlotRef.current);
    }

    let fontsActive = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (fontsActive) onResize();
      });
    }

    return () => {
      fontsActive = false;
      cancelAnimationFrame(rafInit);
      window.removeEventListener('scroll', applyScrollGeometry);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(STAGE_SETTLED_EVENT, onResize);
      ro?.disconnect();
    };
  }, []);

  // Gentle ~960ms easeInOutQuart full-screen glide between Screen 01 (Hero) <-> Screen 02 (Gallery)
  useEffect(() => {
    const getAnchors = () => {
      const vh = window.innerHeight || 900;
      const galleryTop = galleryRef.current
        ? Math.round(galleryRef.current.getBoundingClientRect().top + window.scrollY)
        : vh;
      return [0, galleryTop];
    };

    const pickNextAnchor = (y: number, dir: 1 | -1, list: number[]): number | null => {
      if (dir > 0) {
        for (const a of list) {
          if (a > y + 18) return a;
        }
        return null;
      }
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i] < y - 18) return list[i];
      }
      return null;
    };

    const onWheel = (e: WheelEvent) => {
      if (panelModeRef.current !== 'closed') {
        const target = e.target as HTMLElement | null;
        if (target?.closest('.search-popover')) return;
      }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (Math.abs(e.deltaY) < 4) return;

      const dir: 1 | -1 = e.deltaY > 0 ? 1 : -1;
      const list = getAnchors();
      const y = window.scrollY;
      const active = getActiveSmoothScroll();

      if (active.active) {
        e.preventDefault();
        if (active.direction !== 0 && active.direction !== dir) {
          wheelCooldownUntilRef.current = performance.now() + 260;
          const redirectTarget = pickNextAnchor(y, dir, list);
          if (redirectTarget !== null) {
            smoothScrollTo(redirectTarget, SECTION_GLIDE_MS);
          }
        }
        return;
      }

      if (performance.now() < wheelCooldownUntilRef.current) {
        e.preventDefault();
        return;
      }

      const targetY = pickNextAnchor(y, dir, list);
      if (targetY !== null) {
        e.preventDefault();
        wheelCooldownUntilRef.current = performance.now() + 360;
        smoothScrollTo(targetY, SECTION_GLIDE_MS, () => {
          wheelCooldownUntilRef.current = performance.now() + 220;
        });
      }
    };

    const onManualInterrupt = () => {
      cancelSmoothScroll();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.clientX >= document.documentElement.clientWidth) {
        cancelSmoothScroll();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onManualInterrupt, { passive: true });
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onManualInterrupt);
      window.removeEventListener('mousedown', onMouseDown);
      cancelSmoothScroll();
    };
  }, []);

  const spiritGroups = useMemo(
    () => buildBaseSpiritGroups(cocktails, ingredientsIndex),
    [cocktails, ingredientsIndex],
  );

  const handleOpenCocktail = useCallback(
    (id: string, originEl?: HTMLElement | null) => {
      cancelSmoothScroll();
      if (originEl) {
        setExpandOriginFromElement(id, originEl);
      }
      onNavigate(`/cocktail/${encodeURIComponent(id)}`);
    },
    [onNavigate],
  );

  const handleRandomCocktail = useCallback(() => {
    if (cocktails.length === 0) return;
    cancelSmoothScroll();
    setPanelMode('closed');
    const picked = cocktails[Math.floor(Math.random() * cocktails.length)];
    setRandomBloomTarget(picked.id);
    onNavigate(`/cocktail/${encodeURIComponent(picked.id)}`, {
      fromLabel: '首页',
      transitionKind: 'random-bloom',
    });
  }, [cocktails, onNavigate]);

  const scrollToTop = useCallback(() => {
    cancelSmoothScroll();
    wheelCooldownUntilRef.current = 0;
    setPanelMode('closed');

    if (window.scrollY <= 1) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      measureAndApplyRef.current();
      return;
    }

    smoothScrollTo(0, HOME_TOP_GLIDE_MS, () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      wheelCooldownUntilRef.current = 0;
      measureAndApplyRef.current();
    });
  }, []);

  useEffect(() => {
    const onHomeTop = () => {
      scrollToTop();
    };
    window.addEventListener(HOME_TOP_EVENT, onHomeTop);
    return () => window.removeEventListener(HOME_TOP_EVENT, onHomeTop);
  }, [scrollToTop]);

  const scrollToGallery = useCallback(() => {
    const targetY = galleryRef.current
      ? Math.round(galleryRef.current.getBoundingClientRect().top + window.scrollY)
      : window.innerHeight || 900;
    smoothScrollTo(targetY, SECTION_GLIDE_MS);
  }, []);

  const totalCount = cocktails.length > 0 ? cocktails.length.toLocaleString('en-US') : '1,215';

  return (
    <div className="home-page">
      {/* Unified 3-Column CSS Grid Header (matches SiteHeader column edges 100%) */}
      <header
        ref={homeHeaderRef}
        className={`home-header${isDocked ? ' is-docked' : ''}${mobileMenuOpen ? ' is-menu-open' : ''}`}
      >
        <div className="site-header__inner page-container">
          <button
            ref={homeBrandRef}
            type="button"
            className="home-header__brand"
            aria-label="返回首页"
            title="返回首页"
            aria-hidden={!isBrandVisible}
            tabIndex={isBrandVisible ? 0 : -1}
            onClick={() => {
              setMobileMenuOpen(false);
              scrollToTop();
            }}
          >
            <BrandWordmark variant="header" />
          </button>

          {/* Mobile-only right action group (Screen 01: 关于我们 only; Screen 02: 首页 + Menu) */}
          <div className="home-header__mobile-actions">
            {isBrandVisible ? (
              <>
                <button
                  type="button"
                  className="site-header__mobile-home"
                  data-nav-home-mobile="true"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    scrollToTop();
                  }}
                >
                  首页
                </button>
                <button
                  type="button"
                  className={`site-header__menu-btn${mobileMenuOpen ? ' is-open' : ''}`}
                  aria-label={mobileMenuOpen ? '关闭导航菜单' : '展开导航菜单'}
                  aria-expanded={mobileMenuOpen}
                  onClick={() => {
                    setPanelMode('closed');
                    setMobileMenuOpen((v) => !v);
                  }}
                >
                  {mobileMenuOpen ? <X size={19} strokeWidth={1.6} /> : <Menu size={19} strokeWidth={1.6} />}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="site-header__link home-header__mobile-about"
                onClick={() => {
                  cancelSmoothScroll();
                  onNavigate('/about');
                }}
              >
                关于我们
              </button>
            )}
          </div>

          {/* Measured CSS Grid center slot for zero-collision docked search bar landing */}
          <div ref={dockSlotRef} className="home-header__search-slot" aria-hidden="true" />

          <nav className="site-header__nav" aria-label="主导航">
            <div
              ref={dockNavLinksRef}
              className="home-header__dock-links"
              aria-hidden={!isBrandVisible}
            >
              <button
                type="button"
                className="site-header__link"
                data-nav-home="true"
                tabIndex={isBrandVisible ? 0 : -1}
                onClick={scrollToTop}
              >
                首页
              </button>
              <button
                type="button"
                className="site-header__link"
                tabIndex={isBrandVisible ? 0 : -1}
                onClick={() => {
                  cancelSmoothScroll();
                  onNavigate('/daily');
                }}
              >
                每日推荐
              </button>
              <button
                type="button"
                className="site-header__link"
                tabIndex={isBrandVisible ? 0 : -1}
                onClick={() => {
                  cancelSmoothScroll();
                  onNavigate('/index');
                }}
              >
                鸡尾酒图鉴
              </button>
              <button
                type="button"
                className="site-header__link"
                tabIndex={isBrandVisible ? 0 : -1}
                onClick={() => {
                  cancelSmoothScroll();
                  onNavigate('/glassware');
                }}
              >
                杯型图鉴
              </button>
            </div>
            <button
              type="button"
              className="site-header__link"
              onClick={() => {
                cancelSmoothScroll();
                onNavigate('/about');
              }}
            >
              关于我们
            </button>
          </nav>
        </div>

        {mobileMenuOpen && isBrandVisible && (
          <nav className="mobile-nav-drawer" aria-label="移动端快捷导航">
            <button
              type="button"
              className="mobile-nav-drawer__link"
              onClick={() => {
                setMobileMenuOpen(false);
                cancelSmoothScroll();
                onNavigate('/daily');
              }}
            >
              <span>每日推荐</span>
              <span className="mobile-nav-drawer__en">DAILY POUR</span>
            </button>
            <button
              type="button"
              className="mobile-nav-drawer__link"
              onClick={() => {
                setMobileMenuOpen(false);
                cancelSmoothScroll();
                onNavigate('/index');
              }}
            >
              <span>鸡尾酒图鉴</span>
              <span className="mobile-nav-drawer__en">1,215 INDEX</span>
            </button>
            <button
              type="button"
              className="mobile-nav-drawer__link"
              onClick={() => {
                setMobileMenuOpen(false);
                cancelSmoothScroll();
                onNavigate('/glassware');
              }}
            >
              <span>杯型图鉴</span>
              <span className="mobile-nav-drawer__en">21 GLASSWARE</span>
            </button>
            <button
              type="button"
              className="mobile-nav-drawer__link"
              onClick={() => {
                setMobileMenuOpen(false);
                cancelSmoothScroll();
                onNavigate('/about');
              }}
            >
              <span>关于我们</span>
              <span className="mobile-nav-drawer__en">ABOUT</span>
            </button>
          </nav>
        )}
      </header>

      {/* Screen 01: A-White-v3 90° Top-Down Five-Cup Pure-White Tabletop */}
      <main ref={heroSectionRef} className="home-hero" aria-label="鸡尾酒博物馆首页">
        <HeroShowcase
          onSelectCocktail={handleOpenCocktail}
          stageRef={glassesStageRef}
          heroRef={heroSectionRef}
        />

        <div className="home-stage page-container">
          <div ref={wordmarkWrapRef} className="home-wordmark-wrap">
            <BrandWordmark variant="hero" />
          </div>

          <div ref={searchAnchorRef} className="home-search-anchor" aria-hidden="true" />

          <div ref={quickLinksRef} className="home-quick-links" aria-label="首页四大核心分类入口">
            <button
              type="button"
              className="home-quick-link"
              onClick={() => {
                cancelSmoothScroll();
                onNavigate('/index');
              }}
            >
              鸡尾酒图鉴
            </button>
            <button
              type="button"
              className="home-quick-link"
              onClick={() => {
                cancelSmoothScroll();
                onNavigate('/daily');
              }}
            >
              每日推荐
            </button>
            <button
              type="button"
              className="home-quick-link"
              onClick={() => {
                cancelSmoothScroll();
                onNavigate('/glassware');
              }}
            >
              杯型图鉴
            </button>
            <button
              type="button"
              className="home-quick-link"
              onClick={handleRandomCocktail}
            >
              随机一杯
            </button>
          </div>
        </div>

        <footer ref={footerRef} className="home-footer page-container">
          <div className="home-scroll-cue">
            <button
              type="button"
              className="home-scroll-btn"
              aria-label="向下浏览双中心画廊"
              onClick={scrollToGallery}
            >
              <svg
                width="16"
                height="20"
                viewBox="0 0 16 20"
                fill="none"
                aria-hidden="true"
              >
                <line
                  x1="8"
                  y1="1.5"
                  x2="8"
                  y2="17.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <polyline
                  points="2.5,12 8,17.5 13.5,12"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div className="home-museum-count" data-total-cocktails={cocktails.length}>
              {totalCount} COCKTAILS · 支持中 / EN / 日语检索
            </div>
          </div>
        </footer>
      </main>

      {/* Scroll-Docking Search Pill */}
      <HomeSearchBar
        searchIndex={searchIndex}
        cocktailMap={cocktailMap}
        spiritGroups={spiritGroups}
        panelMode={panelMode}
        onPanelModeChange={setPanelMode}
        onSelectSpirit={(spiritId) => {
          cancelSmoothScroll();
          onNavigate(`/index?spirit=${encodeURIComponent(spiritId)}`);
        }}
        onSelectCocktail={handleOpenCocktail}
        dockRef={searchDockRef}
        isCompact={isDocked}
      />

      {/* Screen 02: Dual-Center 1,215 Random Gallery + Light Entry Links */}
      <DualCenterGallery
        sectionRef={galleryRef}
        cocktails={cocktails}
        onSelectCocktail={handleOpenCocktail}
        onBrowseIndex={() => {
          cancelSmoothScroll();
          onNavigate('/index');
        }}
        onBrowseDaily={() => {
          cancelSmoothScroll();
          onNavigate('/daily');
        }}
      />
    </div>
  );
}
