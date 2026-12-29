import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { setExpandOriginFromElement } from '../lib/transition';
import type { Cocktail } from '../types/kb';

const ARC_SNAP_MS = 520;
const BASE_CARD_W = 264;
const BASE_CARD_H = 454;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

const ARC_STOPS: Array<[number, number, number, number, number, number]> = [
  [0.0, 0, 0, 1.0, 0, 1.0],
  [1.0, 276, 22, 0.864, 2.8, 0.96],
  [2.0, 528, 60, 0.788, 5.8, 0.9],
  [3.0, 760, 114, 0.72, 8.5, 0.0],
];

function evalArcSlot(
  u: number,
  spreadScale: number,
): {
  dx: number;
  dy: number;
  scale: number;
  rotate: number;
  opacity: number;
  zIndex: number;
} {
  const au = Math.abs(u);
  const sgn = u < 0 ? -1 : 1;
  const last = ARC_STOPS[ARC_STOPS.length - 1];
  if (au >= last[0]) {
    return {
      dx: sgn * last[1] * spreadScale,
      dy: last[2],
      scale: last[3],
      rotate: sgn * last[4],
      opacity: 0,
      zIndex: 1,
    };
  }

  let i = 0;
  while (i < ARC_STOPS.length - 2 && au > ARC_STOPS[i + 1][0]) {
    i++;
  }
  const [u0, x0, y0, s0, r0, o0] = ARC_STOPS[i];
  const [u1, x1, y1, s1, r1, o1] = ARC_STOPS[i + 1];
  const t = (au - u0) / (u1 - u0);
  const ts = t * t * (3 - 2 * t);

  const dx = sgn * (x0 + (x1 - x0) * t) * spreadScale;
  const dy = y0 + (y1 - y0) * ts;
  const scale = s0 + (s1 - s0) * ts;
  const rotate = sgn * (r0 + (r1 - r0) * t);
  const opacity = o0 + (o1 - o0) * ts;
  const zIndex = Math.round(25 - au * 6);
  return { dx, dy, scale, rotate, opacity, zIndex };
}

interface ArcRecommendationsProps {
  sectionRef?: React.RefObject<HTMLElement | null>;
  cocktail: Cocktail;
  allCocktails: Cocktail[];
  cocktailMap: Map<string, Cocktail>;
  onSelectCocktail: (id: string) => void;
}

export function ArcRecommendations({
  sectionRef,
  cocktail,
  allCocktails,
  cocktailMap,
  onSelectCocktail,
}: ArcRecommendationsProps) {
  const [arcPos, setArcPos] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [stageWidth, setStageWidth] = useState(1440);

  const stageRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(0);
  const animRef = useRef<number | null>(null);
  const wheelSnapRef = useRef<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startPos: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
    axisLock: 'none' | 'x' | 'y';
    captured: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startPos: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    moved: false,
    axisLock: 'none',
    captured: false,
  });

  const { title, pool, isDerivativeSeries } = useMemo(() => {
    const picked: Cocktail[] = [];
    const seen = new Set<string>([cocktail.id]);

    const pushIfValid = (id: string) => {
      if (seen.has(id)) return;
      const item = cocktailMap.get(id);
      if (item) {
        seen.add(item.id);
        picked.push(item);
      }
    };

    let hasDerivatives = false;
    if (cocktail.childrenIds.length > 0) {
      hasDerivatives = true;
      const orderedChildren = [...cocktail.childrenIds].sort((a, b) => {
        const ca = cocktailMap.get(a);
        const cb = cocktailMap.get(b);
        const aDirect = ca?.nameZh.includes(cocktail.nameZh) ? 0 : 1;
        const bDirect = cb?.nameZh.includes(cocktail.nameZh) ? 0 : 1;
        return aDirect - bDirect;
      });
      for (const cid of orderedChildren) {
        pushIfValid(cid);
      }
    } else if (cocktail.parentId) {
      const parent = cocktailMap.get(cocktail.parentId);
      if (parent) {
        hasDerivatives = true;
        pushIfValid(parent.id);
        for (const sib of parent.childrenIds) {
          pushIfValid(sib);
        }
      }
    }

    const primarySpirit = cocktail.baseSpirit[0] ?? '';
    if (picked.length < 7) {
      const sameSpirit = allCocktails.filter(
        (c) => !seen.has(c.id) && primarySpirit && c.baseSpirit.includes(primarySpirit),
      );
      sameSpirit.sort((a, b) => {
        const aClassic = a.parentId === null ? 0 : 1;
        const bClassic = b.parentId === null ? 0 : 1;
        if (aClassic !== bClassic) return aClassic - bClassic;
        return a.no.localeCompare(b.no, 'en', { numeric: true });
      });
      for (const c of sameSpirit) {
        pushIfValid(c.id);
        if (picked.length >= 9) break;
      }
    }

    const heading = hasDerivatives
      ? '衍生推荐系列'
      : `更多${primarySpirit || '经典'}调饮`;

    return {
      title: heading,
      pool: picked,
      isDerivativeSeries: hasDerivatives,
    };
  }, [cocktail, allCocktails, cocktailMap]);

  const stopAnim = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  }, []);

  const setPosImmediate = useCallback((next: number) => {
    posRef.current = next;
    setArcPos(next);
  }, []);

  useEffect(() => {
    stopAnim();
    setPosImmediate(0);
  }, [cocktail.id, stopAnim, setPosImmediate]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0) setStageWidth(r.width);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      stopAnim();
      if (wheelSnapRef.current !== null) {
        window.clearTimeout(wheelSnapRef.current);
      }
    };
  }, [stopAnim]);

  const animateToPos = useCallback(
    (targetPos: number) => {
      stopAnim();
      const snapped = Math.round(targetPos);
      if (prefersReducedMotion()) {
        setPosImmediate(snapped);
        return;
      }
      const from = posRef.current;
      const diff = snapped - from;
      if (Math.abs(diff) < 0.001) {
        setPosImmediate(snapped);
        return;
      }
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / ARC_SNAP_MS);
        const eased = 1 - Math.pow(1 - p, 3);
        setPosImmediate(from + diff * eased);
        if (p < 1) {
          animRef.current = requestAnimationFrame(tick);
        } else {
          animRef.current = null;
        }
      };
      animRef.current = requestAnimationFrame(tick);
    },
    [stopAnim, setPosImmediate],
  );

  const stepBy = useCallback(
    (delta: number) => {
      const base = Math.round(posRef.current);
      animateToPos(base + delta);
    },
    [animateToPos],
  );

  const isMobileStage = stageWidth <= 900;
  const cardScale = isMobileStage ? clamp(stageWidth / 610, 0.56, 0.86) : 1;
  const spreadScale = isMobileStage ? cardScale : clamp(stageWidth / 1440, 0.88, 1.18);
  const dragPitch = 276 * spreadScale;
  const mobileStageHeight = isMobileStage
    ? Math.round(BASE_CARD_H * cardScale + 44 * cardScale + 18)
    : undefined;
  const mobileCardTop = isMobileStage
    ? Math.round(-BASE_CARD_H * (1 - cardScale) * 0.5 + 8)
    : undefined;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stopAnim();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPos: posRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
      axisLock: 'none',
      captured: false,
    };
    if (!isMobileStage) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current.captured = true;
      } catch {
        // Ignore
      }
      setIsDragging(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.axisLock === 'none' && (Math.abs(dx) >= 6 || Math.abs(dy) >= 6)) {
      if (Math.abs(dx) >= Math.abs(dy) * 1.05) {
        d.axisLock = 'x';
        if (!d.captured) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            d.captured = true;
          } catch {
            // Ignore
          }
        }
        setIsDragging(true);
      } else {
        d.axisLock = 'y';
        d.active = false;
        setIsDragging(false);
        return;
      }
    }

    if (d.axisLock === 'y') return;
    if (Math.abs(dx) >= 6) {
      d.moved = true;
    }
    if (!d.moved && isMobileStage) return;

    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instVel = -(e.clientX - d.lastX) / dragPitch / (dt / 1000);
    d.velocity = d.velocity * 0.65 + instVel * 0.35;
    d.lastX = e.clientX;
    d.lastTime = now;

    setPosImmediate(d.startPos - dx / dragPitch);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const wasMoved = d.moved;
    const wasCaptured = d.captured;
    d.active = false;
    d.captured = false;
    setIsDragging(false);
    if (wasCaptured) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }

    if (wasMoved) {
      const momentum = clamp(d.velocity * 0.16, -0.75, 0.75);
      animateToPos(posRef.current + momentum);
      return;
    }

    if (e.type === 'pointercancel') return;

    const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (target?.closest('.arc-arrow')) return;

    const cardEl = target?.closest('.arc-card') as HTMLElement | null;
    if (cardEl) {
      const k = Number(cardEl.getAttribute('data-arc-k') || '0');
      const u = Number(cardEl.getAttribute('data-arc-u') || '0');
      const cid = cardEl.getAttribute('data-arc-id');
      if (Math.abs(u) <= 0.38 && cid) {
        setExpandOriginFromElement(cid, cardEl);
        onSelectCocktail(cid);
        return;
      }
      animateToPos(k);
      return;
    }

    const stageEl = stageRef.current;
    if (stageEl) {
      const r = stageEl.getBoundingClientRect();
      const relX = e.clientX - (r.left + r.width / 2);
      if (Math.abs(relX) > 40) {
        stepBy(relX < 0 ? -1 : 1);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.15 || Math.abs(e.deltaX) < 2) {
      return;
    }
    e.preventDefault();
    stopAnim();
    setPosImmediate(posRef.current + e.deltaX / (dragPitch * 1.15));
    if (wheelSnapRef.current !== null) {
      window.clearTimeout(wheelSnapRef.current);
    }
    wheelSnapRef.current = window.setTimeout(() => {
      animateToPos(posRef.current);
    }, 110);
  };

  const n = pool.length;
  const visibleSlots = useMemo(() => {
    if (n === 0) return [];
    const startK = Math.floor(arcPos) - 3;
    const endK = Math.ceil(arcPos) + 3;
    const out: Array<{ k: number; u: number; item: Cocktail }> = [];
    for (let k = startK; k <= endK; k++) {
      const u = k - arcPos;
      if (Math.abs(u) > 3.0) continue;
      const idx = ((k % n) + n) % n;
      out.push({ k, u, item: pool[idx] });
    }
    return out;
  }, [pool, n, arcPos]);

  if (n === 0) return null;

  return (
    <section
      ref={sectionRef}
      className="arc-section"
      aria-label={title}
      data-arc-mode={isDerivativeSeries ? 'derivatives' : 'spirit'}
    >
      <h2 className="arc-heading">{title}</h2>

      <div
        ref={stageRef}
        className={`arc-stage${isDragging ? ' is-dragging' : ''}`}
        data-arc-pos={arcPos.toFixed(3)}
        style={mobileStageHeight ? { height: `${mobileStageHeight}px` } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onWheel={handleWheel}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${title}，支持拖动、点击侧卡居中聚焦、点击中心主卡打开详情`}
      >
        {visibleSlots.map(({ k, u, item }) => {
          const { dx, dy, scale, rotate, opacity, zIndex } = evalArcSlot(u, spreadScale);
          const isCenter = Math.abs(u) <= 0.38;
          const finalDy = dy * cardScale;
          const finalScale = scale * cardScale;

          return (
            <article
              key={`${cocktail.id}-${k}`}
              className={`arc-card${isCenter ? ' is-center' : ' is-side'}`}
              data-arc-id={item.id}
              data-arc-k={k}
              data-arc-u={u.toFixed(2)}
              data-arc-rotate={rotate.toFixed(2)}
              data-arc-scale={finalScale.toFixed(3)}
              style={{
                width: `${BASE_CARD_W}px`,
                height: `${BASE_CARD_H}px`,
                top: mobileCardTop !== undefined ? `${mobileCardTop}px` : undefined,
                transform: `translate3d(calc(-50% + ${dx.toFixed(1)}px), ${finalDy.toFixed(1)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${finalScale.toFixed(4)})`,
                opacity: opacity.toFixed(3),
                zIndex,
              }}
            >
              <div className="arc-card__head">
                <div className="arc-card__zh">{item.nameZh}</div>
                <div className="arc-card__en">{item.nameEn}</div>
              </div>
              <div className="arc-card__media">
                <img
                  src={item.thumb}
                  alt={`${item.nameZh} ${item.nameEn}`}
                  className="arc-card__img"
                  draggable={false}
                />
              </div>
            </article>
          );
        })}

        <button
          type="button"
          className="arc-arrow arc-arrow--left"
          aria-label="向左滑动推荐"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBy(-1)}
        >
          <ChevronLeft size={16} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          className="arc-arrow arc-arrow--right"
          aria-label="向右滑动推荐"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => stepBy(1)}
        >
          <ChevronRight size={16} strokeWidth={1.5} />
        </button>
      </div>
    </section>
  );
}
