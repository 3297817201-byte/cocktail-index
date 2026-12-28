import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { routeHref } from '../lib/router';
import { setExpandOriginFromElement } from '../lib/transition';
import type { Cocktail } from '../types/kb';

/**
 * Curated high-aesthetic classics used only to seed the very first 2 center cards on initial load
 * so every visit opens with an editorial color balance while still shuffling all 1,215 cocktails.
 */
const ICONIC_SEED_IDS = [
  'negroni',
  'mojito',
  'aperol-spritz',
  'dry-martini',
  'gin-tonic',
  'cosmopolitan',
  'espresso-martini',
  'daiquiri',
  'whiskey-sour',
  'bramble',
  'margarita',
  'gin-fizz',
  'clover-club',
  'gin-basil-smash',
  'mai-tai',
  'old-fashioned',
  'manhattan',
  'paper-plane',
  'pina-colada',
  'blue-hawaii',
];

const SNAP_DURATION_MS = 360;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function shuffleAllCocktails(list: Cocktail[], seedIconicCenter: boolean): Cocktail[] {
  if (list.length <= 1) return list;
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  if (seedIconicCenter && arr.length >= 4) {
    const seedSet = new Set(ICONIC_SEED_IDS);
    const iconicIdxs: number[] = [];
    for (let i = 0; i < arr.length; i++) {
      if (seedSet.has(arr[i].id)) iconicIdxs.push(i);
    }
    if (iconicIdxs.length >= 2) {
      const a = iconicIdxs[0];
      [arr[1], arr[a]] = [arr[a], arr[1]];
      const b = arr.findIndex((c, idx) => idx !== 1 && seedSet.has(c.id));
      if (b !== -1) {
        [arr[2], arr[b]] = [arr[b], arr[2]];
      }
    }
  }

  return arr;
}

function computeLayoutParams(trackW: number, trackH: number) {
  const safeW = Math.max(960, trackW || 1440);
  const safeH = Math.max(480, trackH || 620);

  const scaleW = clamp(safeW / 1440, 0.78, 1.24);
  const scaleH = clamp((safeH - 32) / 540, 0.76, 1.24);
  const cardScale = Math.min(scaleW, scaleH);
  const cardW = Math.round(316 * cardScale);
  const cardH = Math.round(540 * cardScale);

  const dxCenter = cardW * 0.595;
  const dxOuter = safeW * 0.5;
  const dxMid = dxCenter + (dxOuter - dxCenter) * 0.578;
  const dxFar = dxOuter + cardW * 0.45;

  return {
    cardW,
    cardH,
    cardScale,
    stops: [
      [0.0, 0, 1.0, 1.0],
      [0.5, dxCenter, 1.0, 1.0],
      [1.5, dxMid, 0.68, 0.96],
      [2.5, dxOuter, 0.5, 0.88],
      [3.35, dxFar, 0.42, 0.0],
    ] as Array<[number, number, number, number]>,
  };
}

function evalDualCenterSlot(
  u: number,
  stops: Array<[number, number, number, number]>,
): { dx: number; scale: number; opacity: number; zIndex: number } {
  const au = Math.abs(u);
  const sgn = u < 0 ? -1 : 1;

  if (au >= stops[stops.length - 1][0]) {
    return { dx: sgn * stops[stops.length - 1][1], scale: 0.42, opacity: 0, zIndex: 1 };
  }

  let i = 0;
  while (i < stops.length - 2 && au > stops[i + 1][0]) {
    i++;
  }
  const [u0, x0, s0, o0] = stops[i];
  const [u1, x1, s1, o1] = stops[i + 1];
  const t = (au - u0) / (u1 - u0);
  const ts = t * t * (3 - 2 * t);
  const dx = sgn * (x0 + (x1 - x0) * t);
  const scale = s0 + (s1 - s0) * ts;
  const opacity = o0 + (o1 - o0) * ts;
  const zIndex = Math.round(30 - au * 6);
  return { dx, scale, opacity, zIndex };
}

interface DualCenterGalleryProps {
  sectionRef?: React.RefObject<HTMLElement | null>;
  cocktails: Cocktail[];
  onSelectCocktail: (id: string) => void;
  onBrowseIndex: () => void;
  onBrowseDaily: () => void;
}

export function DualCenterGallery({
  sectionRef,
  cocktails,
  onSelectCocktail,
  onBrowseIndex,
  onBrowseDaily,
}: DualCenterGalleryProps) {
  const [centerPos, setCenterPos] = useState(1.5);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverZone, setHoverZone] = useState<'left' | 'right' | null>(null);
  const [trackSize, setTrackSize] = useState({ w: 1440, h: 620 });

  const trackRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(1.5);
  const animRef = useRef<number | null>(null);
  const wheelSnapTimerRef = useRef<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startPos: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startPos: 1.5,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    moved: false,
  });

  const deck = useMemo(() => shuffleAllCocktails(cocktails, true), [cocktails]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setTrackSize({ w: r.width, h: r.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(
    () => computeLayoutParams(trackSize.w, trackSize.h),
    [trackSize.w, trackSize.h],
  );

  const n = deck.length;
  const centerFloor = Math.floor(centerPos);
  useEffect(() => {
    if (n === 0) return;
    for (let k = centerFloor - 6; k <= centerFloor + 7; k++) {
      const idx = ((k % n) + n) % n;
      const item = deck[idx];
      if (item) {
        const img = new Image();
        img.decoding = 'async';
        img.src = item.thumb;
      }
    }
  }, [deck, n, centerFloor]);

  const stopAnim = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  }, []);

  const setPosImmediate = useCallback((next: number) => {
    posRef.current = next;
    setCenterPos(next);
  }, []);

  const snapToNearest = useCallback(
    (targetRaw: number) => {
      stopAnim();
      const target = Math.round(targetRaw - 0.5) + 0.5;
      if (prefersReducedMotion()) {
        setPosImmediate(target);
        return;
      }
      const from = posRef.current;
      const diff = target - from;
      if (Math.abs(diff) < 0.001) {
        setPosImmediate(target);
        return;
      }
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / SNAP_DURATION_MS);
        const eased = 1 - Math.pow(1 - p, 3);
        const cur = from + diff * eased;
        setPosImmediate(cur);
        if (p < 1) {
          animRef.current = requestAnimationFrame(step);
        } else {
          animRef.current = null;
        }
      };
      animRef.current = requestAnimationFrame(step);
    },
    [stopAnim, setPosImmediate],
  );

  const stepBy = useCallback(
    (delta: number) => {
      const currentSnapped = Math.round(posRef.current - 0.5) + 0.5;
      snapToNearest(currentSnapped + delta);
    },
    [snapToNearest],
  );

  useEffect(() => {
    return () => {
      stopAnim();
      if (wheelSnapTimerRef.current !== null) {
        window.clearTimeout(wheelSnapTimerRef.current);
      }
    };
  }, [stopAnim]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    stopAnim();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startPos: posRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const trackEl = trackRef.current;
    if (trackEl && !dragRef.current.active) {
      const r = trackEl.getBoundingClientRect();
      const relX = e.clientX - (r.left + r.width / 2);
      const centerHalfSpan = layout.cardW * 1.12;
      if (relX < -centerHalfSpan) {
        setHoverZone('left');
      } else if (relX > centerHalfSpan) {
        setHoverZone('right');
      } else {
        setHoverZone(null);
      }
    }

    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) >= 6) {
      d.moved = true;
    }
    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instVel = -(e.clientX - d.lastX) / layout.cardW / (dt / 1000);
    d.velocity = d.velocity * 0.65 + instVel * 0.35;
    d.lastX = e.clientX;
    d.lastTime = now;

    const nextPos = d.startPos - dx / layout.cardW;
    setPosImmediate(nextPos);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const wasMoved = d.moved;
    d.active = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasMoved) {
      const momentum = Math.max(-0.65, Math.min(0.65, d.velocity * 0.16));
      snapToNearest(posRef.current + momentum);
      return;
    }

    const trackEl = trackRef.current;
    if (!trackEl) return;

    const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (target?.closest('.gallery-arrow')) return;

    const cardEl = target?.closest('.gallery-card') as HTMLElement | null;
    if (cardEl) {
      const u = Number(cardEl.getAttribute('data-slot-u') || '0');
      const cid = cardEl.getAttribute('data-gallery-id');
      if (Math.abs(u) <= 0.72 && cid) {
        setExpandOriginFromElement(cid, cardEl);
        onSelectCocktail(cid);
        return;
      }
      stepBy(u < 0 ? -1 : 1);
      return;
    }

    const r = trackEl.getBoundingClientRect();
    const relX = e.clientX - (r.left + r.width / 2);
    if (Math.abs(relX) > 24) {
      stepBy(relX < 0 ? -1 : 1);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.15 || Math.abs(e.deltaX) < 2) {
      return;
    }
    e.preventDefault();
    stopAnim();
    const nextPos = posRef.current + e.deltaX / (layout.cardW * 1.15);
    setPosImmediate(nextPos);
    if (wheelSnapTimerRef.current !== null) {
      window.clearTimeout(wheelSnapTimerRef.current);
    }
    wheelSnapTimerRef.current = window.setTimeout(() => {
      snapToNearest(posRef.current);
    }, 110);
  };

  const virtualSlots = useMemo(() => {
    if (n === 0) return [];
    const startK = Math.floor(centerPos) - 4;
    const endK = Math.ceil(centerPos) + 4;
    const out: Array<{ k: number; drink: Cocktail; u: number }> = [];
    for (let k = startK; k <= endK; k++) {
      const u = k - centerPos;
      if (Math.abs(u) > 3.35) continue;
      const idx = ((k % n) + n) % n;
      out.push({ k, drink: deck[idx], u });
    }
    return out;
  }, [deck, n, centerPos]);

  const totalCount = n > 0 ? n.toLocaleString('en-US') : '1,215';

  return (
    <section
      ref={sectionRef}
      id="gallery-section"
      className="gallery-screen"
      aria-label="鸡尾酒图鉴 · 全量随机双中心画廊"
      data-deck-size={n}
    >
      <div
        ref={trackRef}
        className={`gallery-track${isDragging ? ' is-dragging' : ''}${hoverZone ? ` is-hover-${hoverZone}` : ''}`}
        data-center-pos={centerPos.toFixed(3)}
        data-rendered-cards={virtualSlots.length}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onPointerLeave={() => setHoverZone(null)}
        onWheel={handleWheel}
        role="region"
        aria-roledescription="carousel"
        aria-label="双中心直立六卡横滑画廊，点击两侧切屏、点击中心卡展开详情、支持拖动与方向键"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            stepBy(1);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            stepBy(-1);
          }
        }}
      >
        {virtualSlots.map(({ k, drink, u }) => {
          const { dx, scale, opacity, zIndex } = evalDualCenterSlot(u, layout.stops);
          const isCenter = Math.abs(u) <= 0.72;

          return (
            <article
              key={k}
              className={`gallery-card${isCenter ? ' is-center' : ' is-side'}`}
              data-gallery-id={drink.id}
              data-slot-u={u.toFixed(2)}
              data-scale={scale.toFixed(3)}
              style={{
                width: `${layout.cardW}px`,
                height: `${layout.cardH}px`,
                transform: `translate3d(calc(-50% + ${dx.toFixed(1)}px), -50%, 0) scale(${scale.toFixed(4)})`,
                opacity: opacity.toFixed(3),
                zIndex,
              }}
            >
              <div className="gallery-card__head">
                <h3 className="gallery-card__zh">{drink.nameZh}</h3>
                <p className="gallery-card__en">{drink.nameEn}</p>
              </div>
              <div className="gallery-card__media">
                <img
                  src={drink.thumb}
                  alt={`${drink.nameZh} ${drink.nameEn}`}
                  className="gallery-card__img"
                  draggable={false}
                />
              </div>
            </article>
          );
        })}

        <button
          type="button"
          className={`gallery-arrow gallery-arrow--left${hoverZone === 'left' ? ' is-highlighted' : ''}`}
          aria-label="向左切换酒款"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBy(-1)}
        >
          <ChevronLeft size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          className={`gallery-arrow gallery-arrow--right${hoverZone === 'right' ? ' is-highlighted' : ''}`}
          aria-label="向右切换酒款"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBy(1)}
        >
          <ChevronRight size={18} strokeWidth={1.5} />
        </button>
      </div>

      {/* Pure light entry links below the gallery (redundant Gallery-Wordmark.svg removed) */}
      <div className="gallery-bottom page-container">
        <div className="gallery-bottom__actions">
          <a
            href={routeHref('/index')}
            className="gallery-entry-link gallery-entry-link--primary"
            onClick={(e) => {
              e.preventDefault();
              onBrowseIndex();
            }}
          >
            <span>浏览全部 {totalCount} 款图鉴</span>
            <span className="gallery-entry-link__arrow" aria-hidden="true">→</span>
          </a>
          <span className="gallery-bottom__divider" aria-hidden="true" />
          <a
            href={routeHref('/daily')}
            className="gallery-entry-link"
            onClick={(e) => {
              e.preventDefault();
              onBrowseDaily();
            }}
          >
            <span>今日推荐</span>
            <span className="gallery-entry-link__arrow" aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}
