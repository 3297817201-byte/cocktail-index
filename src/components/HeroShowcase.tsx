import { useEffect, useMemo, useRef, useState } from 'react';
import { assetUrl } from '../lib/assets';
import { setExpandOriginFromElement } from '../lib/transition';

interface TooltipPlacement {
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  vAlign: 'above' | 'middle';
}

interface FlatlayCupSpec {
  id: string;
  no: string;
  nameZh: string;
  nameEn: string;
  flavor: string;
  src: string;
  srcSize: number;
  sourceX: number;
  sourceY: number;
  baseWidth: number;
  narrowWidth?: number;
  zIndex: number;
  parallaxX: number;
  parallaxY: number;
  driftX: number;
  driftY: number;
  hoverRotateDeg: number;
  enterDelayMs: number;
  hitDiameterRatio: number;
  getAnchor: (W: number, H: number, s: number) => { x: number; y: number };
  getTooltipPos: (
    W: number,
    H: number,
    anchorX: number,
    anchorY: number,
    width: number,
  ) => TooltipPlacement;
}

/**
 * Exact A-White-v3 90-degree top-down 5-cup layout specification
 * Calibrated strictly from layers-a/README.md & layout.json (sub-pixel anchor mapping).
 */
const FLATLAY_CUPS: readonly FlatlayCupSpec[] = [
  {
    id: 'mojito',
    no: '#058',
    nameZh: '莫吉托',
    nameEn: 'Mojito',
    flavor: '鲜薄荷 · 青柠气泡',
    src: assetUrl('/kb/flatlay/mojito.webp'),
    srcSize: 724,
    sourceX: 351,
    sourceY: 330,
    baseWidth: 348,
    zIndex: 10,
    parallaxX: 8.5,
    parallaxY: 6.5,
    driftX: -74,
    driftY: -36,
    hoverRotateDeg: 4.5,
    enterDelayMs: 0,
    hitDiameterRatio: 0.76,
    getAnchor: (_W, H, s) => ({ x: 160 * s, y: 0.316 * H }),
    getTooltipPos: (_W, _H, anchorX, anchorY, w) => ({
      x: Math.max(24, anchorX - 0.3 * w),
      y: Math.max(82, anchorY - 0.44 * w - 12),
      align: 'left',
      vAlign: 'above',
    }),
  },
  {
    id: 'negroni',
    no: '#020',
    nameZh: '尼格罗尼',
    nameEn: 'Negroni',
    flavor: '苦橙草本 · 甘醇微苦',
    src: assetUrl('/kb/flatlay/negroni.webp'),
    srcSize: 724,
    sourceX: 341,
    sourceY: 327,
    baseWidth: 394,
    zIndex: 20,
    parallaxX: 9.5,
    parallaxY: 7.5,
    driftX: -88,
    driftY: 28,
    hoverRotateDeg: -4.2,
    enterDelayMs: 65,
    hitDiameterRatio: 0.76,
    getAnchor: (_W, H, s) => ({ x: 44 * s, y: 0.69 * H }),
    getTooltipPos: (_W, _H, anchorX, anchorY, w) => ({
      x: Math.max(24, anchorX + 0.44 * w + 14),
      y: anchorY - 0.14 * w,
      align: 'left',
      vAlign: 'middle',
    }),
  },
  {
    id: 'whiskey-sour',
    no: '#033',
    nameZh: '威士忌酸',
    nameEn: 'Whiskey Sour',
    flavor: '鲜柠檬 · 绵密蛋白泡沫',
    src: assetUrl('/kb/flatlay/whiskey-sour.webp'),
    srcSize: 724,
    sourceX: 341,
    sourceY: 329,
    baseWidth: 256,
    narrowWidth: 228,
    zIndex: 30,
    parallaxX: 6.0,
    parallaxY: 5.5,
    driftX: -32,
    driftY: 76,
    hoverRotateDeg: 5.2,
    enterDelayMs: 120,
    hitDiameterRatio: 0.76,
    getAnchor: (W, H, s) => ({ x: (W < 1160 ? 348 : 380) * s, y: 0.855 * H }),
    getTooltipPos: (_W, _H, anchorX, anchorY, w) => ({
      x: Math.max(120, anchorX),
      y: anchorY - 0.45 * w - 12,
      align: 'center',
      vAlign: 'above',
    }),
  },
  {
    id: 'aperol-spritz',
    no: '#096',
    nameZh: '阿佩罗橙光',
    nameEn: 'Aperol Spritz',
    flavor: '蜜橙微苦 · 轻盈起泡',
    src: assetUrl('/kb/flatlay/aperol-spritz.webp'),
    srcSize: 887,
    sourceX: 424,
    sourceY: 429,
    baseWidth: 438,
    zIndex: 40,
    parallaxX: 10.5,
    parallaxY: 8.0,
    driftX: 88,
    driftY: -30,
    hoverRotateDeg: -4.5,
    enterDelayMs: 45,
    hitDiameterRatio: 0.76,
    getAnchor: (W, H, s) => ({ x: W - 94 * s, y: 0.374 * H }),
    getTooltipPos: (W, _H, anchorX, anchorY, w) => ({
      x: Math.min(W - 32, anchorX - 0.06 * w),
      y: Math.max(82, anchorY - 0.44 * w - 12),
      align: 'right',
      vAlign: 'above',
    }),
  },
  {
    id: 'clover-club',
    no: '#009',
    nameZh: '三叶草俱乐部',
    nameEn: 'Clover Club',
    flavor: '覆盆子酸甜 · 丝绒泡沫',
    src: assetUrl('/kb/flatlay/clover-club.webp'),
    srcSize: 887,
    sourceX: 395,
    sourceY: 435,
    baseWidth: 312,
    zIndex: 50,
    parallaxX: 8.0,
    parallaxY: 6.5,
    driftX: 68,
    driftY: 62,
    hoverRotateDeg: 4.8,
    enterDelayMs: 95,
    hitDiameterRatio: 0.76,
    getAnchor: (W, H, s) => ({ x: W - 296 * s, y: 0.789 * H }),
    getTooltipPos: (_W, _H, anchorX, anchorY, w) => ({
      x: anchorX - 0.45 * w - 14,
      y: anchorY - 0.06 * w,
      align: 'right',
      vAlign: 'middle',
    }),
  },
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface HeroShowcaseProps {
  onSelectCocktail: (cocktailId: string, originEl?: HTMLElement | null) => void;
  stageRef?: React.RefObject<HTMLDivElement | null>;
  heroRef?: React.RefObject<HTMLElement | null>;
}

/**
 * A-White-v3 90-Degree Top-Down Five-Cup Living Tabletop
 * - True-alpha high-res overhead WebP photography with original natural caustics
 * - Sub-pixel exact anchor placement across 1024 / 1280 / 1440 / 1920 desktop viewports
 * - Staggered breathing entrance, rAF-damped spatial micro-parallax (clamped strictly inside safe clearance)
 * - Circular rim hit-zones so transparent edges never steal hover or trigger prematurely
 * - Single-cup gentle tilt/lift on hover, sibling dim to 0.52, inward-safe floating cocktail label
 * - Synchronized outward radial drift & fade-out on scroll toward Screen 02
 */
export function HeroShowcase({
  onSelectCocktail,
  stageRef,
  heroRef,
}: HeroShowcaseProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [entered, setEntered] = useState<boolean>(() => prefersReducedMotion());
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? Math.max(window.innerHeight, 600) : 900,
  }));

  const cupElRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scaleRef = useRef<number>(1);

  // Measure hero box accurately on mount and viewport resize
  useEffect(() => {
    const updateSize = () => {
      const el = heroRef?.current;
      const w = el ? el.clientWidth : window.innerWidth;
      const minH = w <= 900 ? 580 : 680;
      const h = el ? el.clientHeight : Math.max(window.innerHeight, minH);
      if (w > 0 && h > 0) {
        scaleRef.current = Math.min(w / 1440, h / 900);
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    updateSize();
    window.addEventListener('resize', updateSize, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && heroRef?.current) {
      ro = new ResizeObserver(updateSize);
      ro.observe(heroRef.current);
    }
    return () => {
      window.removeEventListener('resize', updateSize);
      ro?.disconnect();
    };
  }, [heroRef]);

  // Gentle staggered entrance settle
  useEffect(() => {
    if (entered) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [entered]);

  // Lightweight damped rAF mouse spatial micro-parallax (auto-stops when settled)
  useEffect(() => {
    if (prefersReducedMotion()) return;

    let targetNx = 0;
    let targetNy = 0;
    let curNx = 0;
    let curNy = 0;
    let rafId: number | null = null;

    const applyParallax = (nx: number, ny: number) => {
      const ampScale = Math.min(1, scaleRef.current);
      for (let i = 0; i < FLATLAY_CUPS.length; i++) {
        const el = cupElRefs.current[i];
        if (!el) continue;
        const spec = FLATLAY_CUPS[i];
        const px = nx * spec.parallaxX * ampScale;
        const py = ny * spec.parallaxY * ampScale;
        el.style.setProperty('--px', `${px.toFixed(2)}px`);
        el.style.setProperty('--py', `${py.toFixed(2)}px`);
      }
    };

    const tick = () => {
      const dx = targetNx - curNx;
      const dy = targetNy - curNy;
      curNx += dx * 0.085;
      curNy += dy * 0.085;

      if (Math.abs(dx) < 0.0015 && Math.abs(dy) < 0.0015) {
        curNx = targetNx;
        curNy = targetNy;
        applyParallax(curNx, curNy);
        rafId = null;
        return;
      }

      applyParallax(curNx, curNy);
      rafId = requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (window.innerWidth <= 900) return;
      if (window.scrollY > 180) return;
      const w = window.innerWidth || 1440;
      const h = window.innerHeight || 900;
      const nx = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
      targetNx = nx;
      targetNy = ny;
      ensureLoop();
    };

    const onMouseLeave = () => {
      targetNx = 0;
      targetNy = 0;
      ensureLoop();
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const isMobile = viewport.w <= 900;

  const layoutItems = useMemo(() => {
    const { w: W, h: H } = viewport;

    if (W <= 900) {
      // Mobile portrait calibrated 5-cup composition:
      // Top 2 cups (mojito left, aperol-spritz right) & Bottom 3 cups (negroni, whiskey-sour, clover-club)
      // Strict central white breathing corridor (y ≈ 0.34H..0.60H) for wordmark, search bar & 4 links (0 overlap).
      const mobileSpecs: Record<
        string,
        { ax: number; ay: number; wRatio: number; hRatio: number; hitRatio: number }
      > = {
        mojito: { ax: 0.14, ay: 0.135, wRatio: 0.42, hRatio: 0.23, hitRatio: 0.82 },
        'aperol-spritz': { ax: 0.9, ay: 0.205, wRatio: 0.45, hRatio: 0.24, hitRatio: 0.82 },
        negroni: { ax: 0.08, ay: 0.745, wRatio: 0.43, hRatio: 0.235, hitRatio: 0.82 },
        'whiskey-sour': { ax: 0.48, ay: 0.77, wRatio: 0.33, hRatio: 0.185, hitRatio: 0.84 },
        'clover-club': { ax: 0.91, ay: 0.755, wRatio: 0.41, hRatio: 0.225, hitRatio: 0.82 },
      };

      return FLATLAY_CUPS.map((cup) => {
        const m = mobileSpecs[cup.id] ?? {
          ax: 0.5,
          ay: 0.5,
          wRatio: 0.36,
          hRatio: 0.2,
          hitRatio: 0.8,
        };
        const width = Math.min(W * m.wRatio, H * m.hRatio);
        const height = width;
        const scale = width / cup.srcSize;
        const anchor = { x: W * m.ax, y: H * m.ay };
        const left = anchor.x - cup.sourceX * scale;
        const top = anchor.y - cup.sourceY * scale;
        const originX = (cup.sourceX / cup.srcSize) * 100;
        const originY = (cup.sourceY / cup.srcSize) * 100;
        const tooltip = cup.getTooltipPos(W, H, anchor.x, anchor.y, width);

        return {
          cup: { ...cup, hitDiameterRatio: m.hitRatio },
          width,
          height,
          left,
          top,
          anchor,
          originX,
          originY,
          tooltip,
        };
      });
    }

    const s = Math.min(W / 1440, H / 900);

    return FLATLAY_CUPS.map((cup) => {
      const baseW = W < 1160 && cup.narrowWidth ? cup.narrowWidth : cup.baseWidth;
      const width = baseW * s;
      const height = width;
      const scale = width / cup.srcSize;
      const anchor = cup.getAnchor(W, H, s);
      const left = anchor.x - cup.sourceX * scale;
      const top = anchor.y - cup.sourceY * scale;
      const originX = (cup.sourceX / cup.srcSize) * 100;
      const originY = (cup.sourceY / cup.srcSize) * 100;
      const tooltip = cup.getTooltipPos(W, H, anchor.x, anchor.y, width);

      return {
        cup,
        width,
        height,
        left,
        top,
        anchor,
        originX,
        originY,
        tooltip,
      };
    });
  }, [viewport]);

  const activeItem = useMemo(
    () => (isMobile ? null : layoutItems.find((item) => item.cup.id === hoveredId) ?? null),
    [isMobile, layoutItems, hoveredId],
  );

  return (
    <div
      ref={stageRef}
      className={`flatlay-stage${entered ? ' is-entered' : ''}${hoveredId ? ' has-hover' : ''}`}
      role="group"
      aria-label="五款经典鸡尾酒90度俯拍桌面陈列"
    >
      {layoutItems.map(({ cup, width, height, left, top, originX, originY }, idx) => {
        const isHovered = hoveredId === cup.id;

        return (
          <div
            key={cup.id}
            ref={(el) => {
              cupElRefs.current[idx] = el;
            }}
            className={`flatlay-cup${isHovered ? ' is-hovered' : ''}`}
            data-drink-id={cup.id}
            style={
              {
                left: `${left.toFixed(2)}px`,
                top: `${top.toFixed(2)}px`,
                width: `${width.toFixed(2)}px`,
                height: `${height.toFixed(2)}px`,
                zIndex: isHovered ? 60 : cup.zIndex,
                '--drift-x': `${cup.driftX}px`,
                '--drift-y': `${cup.driftY}px`,
                '--hover-rot': `${cup.hoverRotateDeg}deg`,
                '--enter-delay': `${cup.enterDelayMs}ms`,
              } as React.CSSProperties
            }
          >
            <div className="flatlay-cup__enter">
              <div className="flatlay-cup__dim">
                <div
                  className="flatlay-cup__visual"
                  style={{
                    transformOrigin: `${originX.toFixed(2)}% ${originY.toFixed(2)}%`,
                  }}
                >
                  <img
                    src={cup.src}
                    alt={`${cup.nameZh} ${cup.nameEn}`}
                    className="flatlay-cup__img"
                    width={cup.srcSize}
                    height={cup.srcSize}
                    draggable={false}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              className="flatlay-cup__hit"
              data-flatlay-hit={cup.id}
              style={{
                left: `${originX.toFixed(2)}%`,
                top: `${originY.toFixed(2)}%`,
                width: `${(cup.hitDiameterRatio * 100).toFixed(1)}%`,
                height: `${(cup.hitDiameterRatio * 100).toFixed(1)}%`,
              }}
              aria-label={`${cup.nameZh} ${cup.nameEn}，${cup.flavor}，点击打开实体酒卡`}
              onMouseEnter={() => setHoveredId(cup.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === cup.id ? null : prev))}
              onFocus={() => setHoveredId(cup.id)}
              onBlur={() => setHoveredId((prev) => (prev === cup.id ? null : prev))}
              onClick={(e) => {
                setExpandOriginFromElement(cup.id, e.currentTarget);
                onSelectCocktail(cup.id, e.currentTarget);
              }}
            />
          </div>
        );
      })}

      {/* Inward-safe floating micro-label (clamped away from clipped viewport edges) */}
      <div
        className={`flatlay-tooltip${activeItem ? ' is-visible' : ''}${
          activeItem ? ` align-${activeItem.tooltip.align} valign-${activeItem.tooltip.vAlign}` : ''
        }`}
        data-flatlay-tooltip={activeItem?.cup.id ?? ''}
        aria-hidden={!activeItem}
        style={
          activeItem
            ? {
                left: `${activeItem.tooltip.x.toFixed(1)}px`,
                top: `${activeItem.tooltip.y.toFixed(1)}px`,
              }
            : undefined
        }
      >
        {activeItem && (
          <>
            <span className="flatlay-tooltip__name">{activeItem.cup.nameZh}</span>
            <span className="flatlay-tooltip__sep" aria-hidden="true">
              ·
            </span>
            <span className="flatlay-tooltip__flavor">{activeItem.cup.flavor}</span>
          </>
        )}
      </div>
    </div>
  );
}
