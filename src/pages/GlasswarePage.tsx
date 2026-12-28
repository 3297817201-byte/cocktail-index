import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SiteHeader } from '../components/SiteHeader';
import { BookSpread } from '../components/BookSpread';
import { getBackTarget, navigateBack, routeHref } from '../lib/router';
import type { Cocktail, GlasswareIndex, GlasswareItem } from '../types/kb';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const FAMILY_FILTERS: Array<{ id: string; label: string; match: (g: GlasswareItem) => boolean }> = [
  { id: 'all', label: '全部 21 款', match: () => true },
  { id: 'stemmed', label: '高脚鸡尾酒杯', match: (g) => g.category === '高脚鸡尾酒杯' || g.category === '高脚酒杯' },
  { id: 'straight', label: '直身与矮身杯', match: (g) => g.category === '直身与矮身杯' },
  { id: 'curved', label: '曲线与气泡酒杯', match: (g) => g.category === '曲线与气泡酒杯' },
  { id: 'special', label: '特殊与品鉴器皿', match: (g) => g.category === '特殊器皿' || g.category === '烈酒杯' || g.category === '闻香杯' },
];

interface GlasswarePageProps {
  glasswareIndex: GlasswareIndex | null;
  selectedGlassId: string | null;
  cocktailMap: Map<string, Cocktail>;
  onNavigate: (to: string, opts?: { replace?: boolean; scrollTop?: boolean }) => void;
}

export function GlasswarePage({
  glasswareIndex,
  selectedGlassId,
  cocktailMap,
  onNavigate,
}: GlasswarePageProps) {
  const [familyId, setFamilyId] = useState('all');
  const [isStripDragging, setIsStripDragging] = useState(false);

  const stripRef = useRef<HTMLElement>(null);
  const stripDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, pointerId: -1, startX: 0, startScrollLeft: 0, moved: false });
  const suppressPillClickRef = useRef(false);

  const items = glasswareIndex?.items ?? [];

  const filteredItems = useMemo(() => {
    const f = FAMILY_FILTERS.find((x) => x.id === familyId) ?? FAMILY_FILTERS[0];
    return items.filter(f.match);
  }, [items, familyId]);

  const activeItem = useMemo(() => {
    if (items.length === 0) return null;
    if (selectedGlassId) {
      const exact = items.find((g) => g.id === selectedGlassId);
      if (exact) return exact;
    }
    return filteredItems[0] ?? items[0];
  }, [items, filteredItems, selectedGlassId]);

  const activeIdx = activeItem ? items.findIndex((g) => g.id === activeItem.id) : 0;

  const selectGlass = (item: GlasswareItem) => {
    onNavigate(`/glassware/${encodeURIComponent(item.id)}`, { scrollTop: false });
  };

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !activeItem) return;
    if (strip.scrollWidth <= strip.clientWidth) return;
    const activeBtn = strip.querySelector<HTMLButtonElement>(
      `[data-glass-id="${CSS.escape(activeItem.id)}"]`,
    );
    if (!activeBtn) return;
    const targetLeft =
      activeBtn.offsetLeft - strip.clientWidth / 2 + activeBtn.clientWidth / 2;
    strip.scrollTo({
      left: Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, targetLeft)),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [activeItem?.id, familyId]);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const onStripWheel = (e: WheelEvent) => {
      if (strip.scrollWidth <= strip.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        strip.scrollLeft += e.deltaY * 0.85;
      }
    };
    strip.addEventListener('wheel', onStripWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onStripWheel);
  }, [glasswareIndex, familyId]);

  const handleStripPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const strip = stripRef.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    stripDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: strip.scrollLeft,
      moved: false,
    };
  };

  const handleStripPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const strip = stripRef.current;
    const drag = stripDragRef.current;
    if (!strip || !drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true;
      setIsStripDragging(true);
      try {
        strip.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    if (drag.moved) {
      strip.scrollLeft = drag.startScrollLeft - dx;
    }
  };

  const handleStripPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const strip = stripRef.current;
    const drag = stripDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const wasDragged = drag.moved;
    drag.active = false;
    drag.moved = false;
    setIsStripDragging(false);
    if (strip) {
      try {
        if (strip.hasPointerCapture(e.pointerId)) {
          strip.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    if (wasDragged) {
      suppressPillClickRef.current = true;
      window.setTimeout(() => {
        suppressPillClickRef.current = false;
      }, 240);
    }
  };

  useEffect(() => {
    if (items.length === 0) return;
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
        const next = items[(activeIdx + 1) % items.length];
        if (next) selectGlass(next);
      } else if (e.key === 'ArrowLeft') {
        const prev = items[(activeIdx - 1 + items.length) % items.length];
        if (prev) selectGlass(prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items, activeIdx]);

  if (!glasswareIndex || !activeItem) {
    return (
      <div className="glassware-page">
        <SiteHeader activePage="glassware" />
        <main className="detail-loading">正在加载杯型图鉴…</main>
      </div>
    );
  }

  const linkedCocktails = activeItem.representativeCocktailIds
    .map((cid) => cocktailMap.get(cid))
    .filter((c): c is Cocktail => Boolean(c));

  const backTarget = getBackTarget();

  // Owner's exact original 817 x 665px glassware book spread right page
  const rightContent = (
    <div key={activeItem.id} className="book-right-inner glassware-right-inner glassware-breathe">
      <header className="book-right-head">
        <div className="book-right-title-row">
          <div className="book-right-title-group">
            <h1 className="book-right-zh">{activeItem.nameZh}</h1>
            <span className="book-right-en">{activeItem.nameEn}</span>
          </div>
          <span className="book-right-no">{activeItem.no}</span>
        </div>
        {activeItem.nameJa && <div className="book-right-ja">{activeItem.nameJa}</div>}
      </header>

      <div className="glassware-right-body">
        <div className="recipe-sections">
          <div className="recipe-row-group">
            <div className="recipe-label">GLASSWARE</div>
            <div className="recipe-list">
              <div className="recipe-line">
                <span className="recipe-line__name">类型</span>
                <span className="recipe-line__dots" aria-hidden="true" />
                <span className="recipe-line__amt">{activeItem.category}</span>
              </div>
              {activeItem.alias && (
                <div className="recipe-line">
                  <span className="recipe-line__name">别名</span>
                  <span className="recipe-line__dots" aria-hidden="true" />
                  <span className="recipe-line__amt">{activeItem.alias}</span>
                </div>
              )}
              {activeItem.capacity && (
                <div className="recipe-line">
                  <span className="recipe-line__name">常见容量</span>
                  <span className="recipe-line__dots" aria-hidden="true" />
                  <span className="recipe-line__amt">{activeItem.capacity}</span>
                </div>
              )}
            </div>
          </div>

          <div className="recipe-row-group">
            <div className="recipe-label">FORM &amp; USE</div>
            <p className="recipe-method">{activeItem.description}</p>
          </div>
        </div>

        <div className="recipe-tasting glassware-reps">
          <div className="recipe-tasting__label">REPRESENTATIVE DRINKS</div>
          <p className="glassware-reps__line">
            <span className="glassware-reps__prefix">代表酒款：</span>
            {linkedCocktails.length > 0 ? (
              <span className="glassware-reps__links">
                {linkedCocktails.map((drink, i) => (
                  <Fragment key={drink.id}>
                    {i > 0 && <span className="glassware-reps__sep">、</span>}
                    <a
                      href={routeHref(`/cocktail/${encodeURIComponent(drink.id)}`)}
                      className="glassware-rep-link"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/cocktail/${encodeURIComponent(drink.id)}`);
                      }}
                    >
                      {drink.nameZh}
                    </a>
                  </Fragment>
                ))}
              </span>
            ) : (
              <span className="glassware-reps__plain">{activeItem.representativeDrinksText}</span>
            )}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="glassware-page page-breathe-enter">
      <SiteHeader activePage="glassware" />

      <main className="glassware-main">
        <div className="glassware-back-row">
          <button
            type="button"
            className="page-back-btn"
            onClick={() => navigateBack('/')}
          >
            ← {backTarget.label}
          </button>
        </div>

        <div className="glassware-controls">
          <div className="glassware-families" role="tablist" aria-label="杯型系列">
            {FAMILY_FILTERS.map((fam) => (
              <button
                key={fam.id}
                type="button"
                role="tab"
                aria-selected={familyId === fam.id}
                className={`glassware-family-btn${familyId === fam.id ? ' is-active' : ''}`}
                onClick={() => {
                  setFamilyId(fam.id);
                  const matching = items.filter(fam.match);
                  if (matching.length > 0 && !matching.some((g) => g.id === activeItem.id)) {
                    selectGlass(matching[0]);
                  }
                }}
              >
                {fam.label}
              </button>
            ))}
          </div>

          <div className="glassware-pager">
            <button
              type="button"
              className="glassware-nav-btn"
              aria-label="上一款杯型"
              onClick={() => selectGlass(items[(activeIdx - 1 + items.length) % items.length])}
            >
              <ChevronLeft size={15} strokeWidth={1.5} />
            </button>
            <span className="glassware-counter">
              {activeItem.no} / {items.length}
            </span>
            <button
              type="button"
              className="glassware-nav-btn"
              aria-label="下一款杯型"
              onClick={() => selectGlass(items[(activeIdx + 1) % items.length])}
            >
              <ChevronRight size={15} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Physical Open-Book Spread (100% shared 817 x 665px master BookSpread) */}
        <section className="detail-book-stage" aria-label={`${activeItem.nameZh} 杯型档案`}>
          <BookSpread
            leftKey={activeItem.id}
            leftTitleEn={activeItem.nameEn}
            leftTitleJa={activeItem.nameJa}
            leftImageSrc={activeItem.image}
            leftImageAlt={`${activeItem.nameZh} ${activeItem.nameEn}`}
            leftImageClassName="book-left-img--glassware glassware-breathe"
            rightContent={rightContent}
            testId={activeItem.id}
          />
        </section>

        {/* Single-row horizontally scrollable 21-glass switcher strip with soft edge fade masks */}
        <nav
          ref={stripRef}
          className={`glassware-strip${isStripDragging ? ' is-dragging' : ''}`}
          aria-label="21 款杯型快速切换"
          onPointerDown={handleStripPointerDown}
          onPointerMove={handleStripPointerMove}
          onPointerUp={handleStripPointerEnd}
          onPointerCancel={handleStripPointerEnd}
        >
          {filteredItems.map((g) => {
            const isActive = g.id === activeItem.id;
            return (
              <button
                key={g.id}
                type="button"
                className={`glassware-pill${isActive ? ' is-active' : ''}`}
                data-glass-id={g.id}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  if (suppressPillClickRef.current) return;
                  selectGlass(g);
                }}
              >
                <span className="glassware-pill__no">{g.no}</span>
                <span>{g.nameZh}</span>
              </button>
            );
          })}
        </nav>

        <p className="glassware-disclaimer">{glasswareIndex.disclaimer}</p>
      </main>
    </div>
  );
}
