import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SiteHeader } from '../components/SiteHeader';
import { assetUrl } from '../lib/assets';
import { getBackTarget, navigateBack } from '../lib/router';
import type { Cocktail } from '../types/kb';

const SCREEN_COUNT = 3;
const ABOUT_GLASS_IDS = ['dry-martini', 'bramble', 'negroni'] as const;
const SCREEN_LABELS = ['关于小默', '关于此网站', '商务合作'] as const;

// Twin-gear interlocking arc parameters (virtual pivots mirrored on outer left & outer right)
const GEAR_RADIUS_PX = 610;
const STEP_ANGLE_DEG = 56;
const STEP_ANGLE_RAD = (STEP_ANGLE_DEG * Math.PI) / 180;
const GLASS_TILT_DEG = 18;
const COPY_TILT_DEG = 10.5;
const TURN_DURATION_MS = 860;
const WHEEL_LOCK_MS = 920;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function modScreen(n: number): number {
  return ((n % SCREEN_COUNT) + SCREEN_COUNT) % SCREEN_COUNT;
}

function cyclicDelta(itemIdx: number, pos: number): number {
  let d = (itemIdx - pos) % SCREEN_COUNT;
  if (d > SCREEN_COUNT / 2) d -= SCREEN_COUNT;
  if (d < -SCREEN_COUNT / 2) d += SCREEN_COUNT;
  return d;
}

function easeInOutQuart(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

function resolveSectionIndex(section: 'intro' | 'xiaomo' | 'business'): number {
  if (section === 'intro') return 1;
  if (section === 'business') return 2;
  return 0;
}

interface AboutPageProps {
  cocktailMap: Map<string, Cocktail>;
  initialSection: 'intro' | 'xiaomo' | 'business';
}

export function AboutPage({ cocktailMap, initialSection }: AboutPageProps) {
  const initialIdx = resolveSectionIndex(initialSection);

  const [wheelPos, setWheelPos] = useState<number>(initialIdx);
  const [isSpinning, setIsSpinning] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false,
  );

  const posRef = useRef<number>(initialIdx);
  const targetPosRef = useRef<number>(initialIdx);
  const rafRef = useRef<number | null>(null);
  const wheelLockUntilRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelAccumResetRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchBoundaryRef = useRef<{ atTop: boolean; atBottom: boolean }>({
    atTop: true,
    atBottom: true,
  });
  const mobileScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onResize = () => {
      setIsMobileViewport(window.innerWidth <= 900);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const glasses = useMemo(
    () =>
      ABOUT_GLASS_IDS.map((id) => ({
        id,
        cocktail: cocktailMap.get(id) ?? null,
        src: cocktailMap.get(id)?.full ?? assetUrl(`/kb/images/full/${id}.webp`),
      })),
    [cocktailMap],
  );

  // Strictly lock document to 100dvh / 100vh with zero extra scrollable whitespace while on /about
  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlHeight = document.documentElement.style.height;
    const prevBodyHeight = document.body.style.height;

    window.scrollTo(0, 0);
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const vhUnit = window.innerWidth <= 900 ? '100dvh' : '100vh';
    document.documentElement.style.height = vhUnit;
    document.body.style.height = vhUnit;

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.height = prevHtmlHeight;
      document.body.style.height = prevBodyHeight;
    };
  }, [isMobileViewport]);

  useEffect(() => {
    const idx = resolveSectionIndex(initialSection);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    posRef.current = idx;
    targetPosRef.current = idx;
    setWheelPos(idx);
    setIsSpinning(false);
  }, [initialSection]);

  const animateToPos = useCallback((nextTarget: number) => {
    targetPosRef.current = nextTarget;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (prefersReducedMotion()) {
      posRef.current = nextTarget;
      setWheelPos(nextTarget);
      setIsSpinning(false);
      return;
    }

    const startPos = posRef.current;
    const delta = nextTarget - startPos;
    if (Math.abs(delta) < 0.0005) {
      posRef.current = nextTarget;
      setWheelPos(nextTarget);
      setIsSpinning(false);
      return;
    }

    const startTime = performance.now();
    setIsSpinning(true);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = clamp(elapsed / TURN_DURATION_MS, 0, 1);
      const eased = easeInOutQuart(t);
      const current = startPos + delta * eased;
      posRef.current = current;
      setWheelPos(current);

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        posRef.current = nextTarget;
        setWheelPos(nextTarget);
        setIsSpinning(false);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const stepGear = useCallback(
    (dir: 1 | -1) => {
      const base = Math.round(targetPosRef.current);
      animateToPos(base + dir);
    },
    [animateToPos],
  );

  const jumpToScreen = useCallback(
    (screenIdx: number) => {
      const base = Math.round(targetPosRef.current);
      const delta = cyclicDelta(screenIdx, base);
      if (Math.abs(delta) < 0.001) return;
      animateToPos(base + Math.round(delta));
    },
    [animateToPos],
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (wheelAccumResetRef.current !== null) {
        window.clearTimeout(wheelAccumResetRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (isMobileViewport) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.search-popover')) return;
      e.preventDefault();
      const now = performance.now();
      if (now < wheelLockUntilRef.current) return;

      const dy = e.deltaY;
      if (Math.abs(dy) < 2) return;

      wheelAccumRef.current += dy;
      if (wheelAccumResetRef.current !== null) {
        window.clearTimeout(wheelAccumResetRef.current);
      }
      wheelAccumResetRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelAccumResetRef.current = null;
      }, 160);

      if (Math.abs(dy) >= 12 || Math.abs(wheelAccumRef.current) >= 28) {
        const dir: 1 | -1 = (Math.abs(dy) >= 12 ? dy : wheelAccumRef.current) > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + WHEEL_LOCK_MS;
        stepGear(dir);
      }
    };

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
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        stepGear(1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        stepGear(-1);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.search-popover, .mobile-nav-drawer, .site-header')) {
        touchStartYRef.current = null;
        return;
      }
      touchStartYRef.current = e.touches[0].clientY;
      const scrollEl = mobileScrollRef.current;
      if (isMobileViewport && scrollEl) {
        touchBoundaryRef.current = {
          atTop: scrollEl.scrollTop <= 6,
          atBottom: scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 6,
        };
      } else {
        touchBoundaryRef.current = { atTop: true, atBottom: true };
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchStartYRef.current === null || e.changedTouches.length === 0) return;
      const dy = touchStartYRef.current - e.changedTouches[0].clientY;
      touchStartYRef.current = null;
      const threshold = isMobileViewport ? 48 : 36;
      if (Math.abs(dy) < threshold) return;
      if (isMobileViewport) {
        if (dy > 0 && touchBoundaryRef.current.atBottom) {
          stepGear(1);
        } else if (dy < 0 && touchBoundaryRef.current.atTop) {
          stepGear(-1);
        }
      } else {
        stepGear(dy > 0 ? 1 : -1);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [stepGear, isMobileViewport]);

  const activeIndex = modScreen(Math.round(wheelPos));
  const backTarget = getBackTarget();

  useEffect(() => {
    if (isMobileViewport && mobileScrollRef.current) {
      mobileScrollRef.current.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [activeIndex, isMobileViewport]);

  /**
   * Natural reading scroll direction:
   * Scrolling DOWN (wheelPos: 0 -> 1) rotates the LEFT wheel COUNTER-CLOCKWISE
   * so outgoing copy arcs UPWARD (y < 0) and incoming copy arcs UPWARD from BELOW (y > 0 -> 0).
   */
  const getLeftGearStyle = (itemIdx: number): React.CSSProperties => {
    const delta = cyclicDelta(itemIdx, wheelPos);
    const absD = Math.abs(delta);
    const alpha = delta * STEP_ANGLE_RAD;
    const x = GEAR_RADIUS_PX * (Math.cos(alpha) - 1);
    const y = GEAR_RADIUS_PX * Math.sin(alpha);
    const rot = delta * COPY_TILT_DEG;
    const scale = 1 - 0.12 * Math.min(1, absD);
    const opacity = clamp(1 - Math.pow(absD / 0.86, 2.0), 0, 1);

    return {
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
      opacity: Number(opacity.toFixed(4)),
      visibility: opacity <= 0.002 ? 'hidden' : 'visible',
      pointerEvents: absD < 0.15 ? 'auto' : 'none',
      zIndex: Math.round((1.5 - absD) * 10),
    };
  };

  /**
   * Scrolling DOWN (wheelPos: 0 -> 1) rotates the RIGHT wheel CLOCKWISE
   * so the outgoing glass arcs UPWARD (y < 0) and the incoming glass swings UPWARD from BELOW (y > 0 -> 0) into 0°.
   */
  const getRightGearStyle = (itemIdx: number): React.CSSProperties => {
    const delta = cyclicDelta(itemIdx, wheelPos);
    const absD = Math.abs(delta);
    const alpha = delta * STEP_ANGLE_RAD;
    const x = GEAR_RADIUS_PX * (1 - Math.cos(alpha));
    const y = GEAR_RADIUS_PX * Math.sin(alpha);
    const rot = -delta * GLASS_TILT_DEG;
    const scale = 1 - 0.14 * Math.min(1, absD);
    const opacity = clamp(1 - Math.pow(absD / 0.88, 2.0), 0, 1);

    return {
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
      opacity: Number(opacity.toFixed(4)),
      visibility: opacity <= 0.002 ? 'hidden' : 'visible',
      zIndex: Math.round((1.5 - absD) * 10),
    };
  };

  const leftGuideDeg = -wheelPos * STEP_ANGLE_DEG;
  const rightGuideDeg = wheelPos * STEP_ANGLE_DEG;

  const tickAngles = useMemo(
    () => Array.from({ length: 24 }, (_, i) => (i * 360) / 24),
    [],
  );

  const activeGlass = glasses[activeIndex] ?? glasses[0];

  if (isMobileViewport) {
    return (
      <div className="about-page about-page--mobile page-breathe-enter">
        <SiteHeader activePage="about" transparent />

        <div
          className="about-mobile-shell"
          data-active-screen={activeIndex}
          data-active-glass={ABOUT_GLASS_IDS[activeIndex]}
        >
          {/* Compact top bar: Back + 01 / 02 / 03 chapter tabs */}
          <div className="about-mobile-topbar page-container">
            <button
              type="button"
              className="page-back-btn about-mobile-back"
              onClick={() => navigateBack('/')}
            >
              ← {backTarget.label}
            </button>

            <div className="about-mobile-tabs" role="tablist" aria-label="关于我们章节切换">
              {SCREEN_LABELS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={activeIndex === idx}
                  className={`about-mobile-tab${activeIndex === idx ? ' is-active' : ''}`}
                  data-about-mobile-tab={idx}
                  onClick={() => jumpToScreen(idx)}
                >
                  <span>{String(idx + 1).padStart(2, '0')}</span>
                  <span className="about-mobile-tab__label">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Vertically scrollable content pane: guarantees 0 text clipping even at 375x667 */}
          <div ref={mobileScrollRef} className="about-mobile-scroll">
            <main
              key={activeIndex}
              className="about-mobile-body page-container about-mobile-breathe"
              aria-label={`关于我们 · ${SCREEN_LABELS[activeIndex]}`}
            >
              <div className="about-mobile-hero-glass">
                <img
                  src={activeGlass.src}
                  alt=""
                  className="about-mobile-glass-img"
                  draggable={false}
                />
              </div>

              {activeIndex === 0 && (
                <article className="about-panel about-panel--xiaomo" data-about-panel="0">
                  <h1 className="about-title">你好，我是小默。</h1>
                  <p className="about-en">Hi, I&apos;m Xiaomo.</p>
                  <div className="about-prose">
                    <p className="about-body">
                      一名专注于品牌视觉与数字设计的视觉设计师，也是 Cocktail Index 的独立创作者。
                    </p>
                    <p className="about-body">
                      我一直对事物背后的结构与秩序充满好奇。从字体、色彩、图像与版式，到品牌系统、数字交互与人工智能，我希望通过设计重新理解那些看似熟悉的事物，并尝试赋予它们新的表达方式。
                    </p>
                    <p className="about-body">
                      在接触酒馆品牌设计的过程中，我逐渐发现，鸡尾酒本身就是一种极具视觉表现力的媒介——杯型、色泽、透明度、材料与风味组合，共同构成了一个丰富而独特的视觉世界。于是我尝试将传统平面设计的思考方式与现代数字技术结合，重新构建一份属于互联网的鸡尾酒图鉴。
                    </p>
                    <p className="about-body">
                      对我而言，设计不仅是创造好看的画面，更是整理信息、建立秩序，以及改善人与事物之间的连接。Cocktail Index 是一个不断尝试、修正与生长的作品，欢迎与你交流关于设计、技术，以及任何有趣的想法。
                    </p>
                  </div>
                  <img
                    src={assetUrl('/kb/brand/Xiaomo.svg')}
                    alt="Xiaomo"
                    className="about-sig-xiaomo"
                    width={116}
                    height={31}
                    draggable={false}
                  />
                </article>
              )}

              {activeIndex === 1 && (
                <article className="about-panel about-panel--intro" data-about-panel="1">
                  <h1 className="about-title">从一杯酒开始。</h1>
                  <p className="about-en">It begins with a cocktail.</p>
                  <div className="about-prose">
                    <p className="about-body">
                      Cocktail Index 是一份持续更新的数字鸡尾酒图鉴，也是一个围绕鸡尾酒文化、视觉设计与知识探索展开的独立项目。
                    </p>
                    <p className="about-body">
                      从经典酒谱中流传至今的配方，到现代调酒师不断创造的风味组合，每一杯鸡尾酒都有属于自己的形态、性格与故事。它们不仅仅是不同原料之间的组合，也承载着不同时代的生活方式、地域文化和人们对味觉的想象。
                    </p>
                    <p className="about-body">
                      我们将散落在书籍、历史资料、酒谱与吧台之间的 1,215 款鸡尾酒与 21 种经典杯型重新整理，通过统一的视觉语言、实体酒卡般的克制排版与轻量化交互，建立一个开放、易于阅读的鸡尾酒知识空间。
                    </p>
                    <p className="about-body">
                      在这里，你可以用中、英、日文或手边原料快速检索配方、沿虚线撕开纸页读一杯酒的故事，也可以从经典出发探索更多衍生可能。Cocktail Index 并不试图定义唯一的标准答案，希望每一次查阅，都能成为一次新的发现。
                    </p>
                  </div>
                </article>
              )}

              {activeIndex === 2 && (
                <article className="about-panel about-panel--business" data-about-panel="2">
                  <h1 className="about-title">让设计走进你的酒馆。</h1>
                  <p className="about-en">Designed for your bar.</p>
                  <p className="about-biz-intro">
                    Cocktail Index 的视觉设计不仅服务于数字图鉴本身，也希望能够延伸至真实的商业空间与品牌体验。如果你正在经营一家酒馆、筹备新的餐饮品牌，或正在寻找具有统一视觉风格的鸡尾酒素材，希望这里积累的设计经验与视觉资源能为你的项目提供帮助。
                  </p>

                  <div className="about-services">
                    <div className="about-service">
                      <h2 className="about-service__title">视觉素材与商业授权</h2>
                      <p className="about-service__desc">
                        提供风格统一的高清鸡尾酒图像、透明背景素材及系列化视觉素材包，支持单款选购、主题分类与批量交付，可应用于酒单、海报、社交媒体及数字平台。
                      </p>
                    </div>
                    <div className="about-service">
                      <h2 className="about-service__title">酒卡与酒单定制</h2>
                      <p className="about-service__desc">
                        结合酒馆自身品牌定位、空间气质与酒款特色，提供独立的酒卡系统、纸质实体酒单及数字酒单设计，让酒单既是清晰的阅读工具，也成为品牌视觉的一部分。
                      </p>
                    </div>
                    <div className="about-service">
                      <h2 className="about-service__title">品牌视觉设计</h2>
                      <p className="about-service__desc">
                        从品牌识别到实际落地，提供酒馆品牌视觉系统、宣传物料、包装及数字界面等相关设计服务，让每一个品牌拥有属于自己的视觉语言。
                      </p>
                    </div>
                  </div>

                  <p className="about-biz-closing">
                    如需了解完整素材目录、商业授权方式、定制方案及项目报价，欢迎与我联系。
                  </p>

                  <img
                    src={assetUrl('/kb/brand/Invitation.svg')}
                    alt="Let's work together."
                    className="about-sig-invitation"
                    width={240}
                    height={36}
                    draggable={false}
                  />
                </article>
              )}
            </main>
          </div>

          {/* Fixed bottom screen stepper: 上一屏 · 01 / 03 · 下一屏 */}
          <nav className="about-mobile-nav page-container" aria-label="关于我们翻屏控制">
            <button
              type="button"
              className="about-mobile-step-btn"
              data-about-mobile-step="prev"
              onClick={() => stepGear(-1)}
            >
              <ChevronUp size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>上一屏</span>
            </button>

            <div className="about-mobile-indicator">
              <span className="about-mobile-counter" aria-live="polite">
                {String(activeIndex + 1).padStart(2, '0')} / 03
              </span>
              <div className="about-mobile-dots">
                {SCREEN_LABELS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    aria-current={activeIndex === idx ? 'step' : undefined}
                    className={`about-dot${activeIndex === idx ? ' is-active' : ''}`}
                    onClick={() => jumpToScreen(idx)}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              className="about-mobile-step-btn"
              data-about-mobile-step="next"
              onClick={() => stepGear(1)}
            >
              <span>下一屏</span>
              <ChevronDown size={15} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </div>
    );
  }

  return (
    <div className="about-page page-breathe-enter">
      <SiteHeader activePage="about" transparent />

      {/* Back button strictly aligned to container left gutter */}
      <div className="about-back-wrap page-container">
        <button
          type="button"
          className="page-back-btn about-back-btn"
          onClick={() => navigateBack('/')}
        >
          ← {backTarget.label}
        </button>
      </div>

      {/* Strictly 100vh locked 12-column twin-gear interlocking stage */}
      <div className="about-stage-clip">
        <main
          className={`about-stage page-container${isSpinning ? ' is-spinning' : ''}`}
          data-active-screen={activeIndex}
          data-active-glass={ABOUT_GLASS_IDS[activeIndex]}
          data-wheel-pos={wheelPos.toFixed(3)}
          data-spinning={isSpinning ? 'true' : 'false'}
          aria-label="关于 Cocktail Index 双齿轮转盘展厅"
        >
          {/* Whisper-subtle Swiss mechanical hairline arc guides */}
          <svg
            className={`about-gear-guides${isSpinning ? ' is-spinning' : ''}`}
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <g transform={`translate(153, 450) rotate(${leftGuideDeg.toFixed(2)})`}>
              <circle
                cx="0"
                cy="0"
                r="610"
                fill="none"
                stroke="#E5E8EC"
                strokeWidth="1.5"
                strokeDasharray="3 11"
              />
              {tickAngles.map((deg) => (
                <line
                  key={`l-${deg}`}
                  x1="604"
                  y1="0"
                  x2="616"
                  y2="0"
                  stroke="#C8CFD8"
                  strokeWidth="1.5"
                  transform={`rotate(${deg})`}
                />
              ))}
            </g>

            <g transform={`translate(1413, 450) rotate(${rightGuideDeg.toFixed(2)})`}>
              <circle
                cx="0"
                cy="0"
                r="610"
                fill="none"
                stroke="#E5E8EC"
                strokeWidth="1.5"
                strokeDasharray="3 11"
              />
              {tickAngles.map((deg) => (
                <line
                  key={`r-${deg}`}
                  x1="-616"
                  y1="0"
                  x2="-604"
                  y2="0"
                  stroke="#C8CFD8"
                  strokeWidth="1.5"
                  transform={`rotate(${deg})`}
                />
              ))}
            </g>
          </svg>

          {/* Left 7 Columns: Editorial Copy Turntable (counter-clockwise upward on scroll down) */}
          <div className="about-copy-stage">
            {/* Screen 01: 关于小默 */}
            <div
              className="about-panel-orbit"
              style={getLeftGearStyle(0)}
              data-about-panel="0"
              aria-hidden={activeIndex !== 0}
            >
              <article className="about-panel about-panel--xiaomo">
                <h1 className="about-title">你好，我是小默。</h1>
                <p className="about-en">Hi, I&apos;m Xiaomo.</p>
                <div className="about-prose">
                  <p className="about-body">
                    一名专注于品牌视觉与数字设计的视觉设计师，也是 Cocktail Index 的独立创作者。
                  </p>
                  <p className="about-body">
                    我一直对事物背后的结构与秩序充满好奇。从字体、色彩、图像与版式，到品牌系统、数字交互与人工智能，我希望通过设计重新理解那些看似熟悉的事物，并尝试赋予它们新的表达方式。
                  </p>
                  <p className="about-body">
                    在接触酒馆品牌设计的过程中，我逐渐发现，鸡尾酒本身就是一种极具视觉表现力的媒介——杯型、色泽、透明度、材料与风味组合，共同构成了一个丰富而独特的视觉世界。于是我尝试将传统平面设计的思考方式与现代数字技术结合，重新构建一份属于互联网的鸡尾酒图鉴。
                  </p>
                  <p className="about-body">
                    对我而言，设计不仅是创造好看的画面，更是整理信息、建立秩序，以及改善人与事物之间的连接。Cocktail Index 是一个不断尝试、修正与生长的作品，欢迎与你交流关于设计、技术，以及任何有趣的想法。
                  </p>
                </div>
                <img
                  src={assetUrl('/kb/brand/Xiaomo.svg')}
                  alt="Xiaomo"
                  className="about-sig-xiaomo"
                  width={116}
                  height={31}
                  draggable={false}
                />
              </article>
            </div>

            {/* Screen 02: 关于此网站 */}
            <div
              className="about-panel-orbit"
              style={getLeftGearStyle(1)}
              data-about-panel="1"
              aria-hidden={activeIndex !== 1}
            >
              <article className="about-panel about-panel--intro">
                <h1 className="about-title">从一杯酒开始。</h1>
                <p className="about-en">It begins with a cocktail.</p>
                <div className="about-prose">
                  <p className="about-body">
                    Cocktail Index 是一份持续更新的数字鸡尾酒图鉴，也是一个围绕鸡尾酒文化、视觉设计与知识探索展开的独立项目。
                  </p>
                  <p className="about-body">
                    从经典酒谱中流传至今的配方，到现代调酒师不断创造的风味组合，每一杯鸡尾酒都有属于自己的形态、性格与故事。它们不仅仅是不同原料之间的组合，也承载着不同时代的生活方式、地域文化和人们对味觉的想象。
                  </p>
                  <p className="about-body">
                    我们将散落在书籍、历史资料、酒谱与吧台之间的 1,215 款鸡尾酒与 21 种经典杯型重新整理，通过统一的视觉语言、实体酒卡般的克制排版与轻量化交互，建立一个开放、易于阅读的鸡尾酒知识空间。
                  </p>
                  <p className="about-body">
                    在这里，你可以用中、英、日文或手边原料快速检索配方、沿虚线撕开纸页读一杯酒的故事，也可以从经典出发探索更多衍生可能。Cocktail Index 并不试图定义唯一的标准答案，希望每一次查阅，都能成为一次新的发现。
                  </p>
                </div>
              </article>
            </div>

            {/* Screen 03: 商务合作 */}
            <div
              className="about-panel-orbit"
              style={getLeftGearStyle(2)}
              data-about-panel="2"
              aria-hidden={activeIndex !== 2}
            >
              <article className="about-panel about-panel--business">
                <h1 className="about-title">让设计走进你的酒馆。</h1>
                <p className="about-en">Designed for your bar.</p>
                <p className="about-biz-intro">
                  Cocktail Index 的视觉设计不仅服务于数字图鉴本身，也希望能够延伸至真实的商业空间与品牌体验。如果你正在经营一家酒馆、筹备新的餐饮品牌，或正在寻找具有统一视觉风格的鸡尾酒素材，希望这里积累的设计经验与视觉资源能为你的项目提供帮助。
                </p>

                <div className="about-services">
                  <div className="about-service">
                    <h2 className="about-service__title">视觉素材与商业授权</h2>
                    <p className="about-service__desc">
                      提供风格统一的高清鸡尾酒图像、透明背景素材及系列化视觉素材包，支持单款选购、主题分类与批量交付，可应用于酒单、海报、社交媒体及数字平台。
                    </p>
                  </div>
                  <div className="about-service">
                    <h2 className="about-service__title">酒卡与酒单定制</h2>
                    <p className="about-service__desc">
                      结合酒馆自身品牌定位、空间气质与酒款特色，提供独立的酒卡系统、纸质实体酒单及数字酒单设计，让酒单既是清晰的阅读工具，也成为品牌视觉的一部分。
                    </p>
                  </div>
                  <div className="about-service">
                    <h2 className="about-service__title">品牌视觉设计</h2>
                    <p className="about-service__desc">
                      从品牌识别到实际落地，提供酒馆品牌视觉系统、宣传物料、包装及数字界面等相关设计服务，让每一个品牌拥有属于自己的视觉语言。
                    </p>
                  </div>
                </div>

                <p className="about-biz-closing">
                  如需了解完整素材目录、商业授权方式、定制方案及项目报价，欢迎与我联系。
                </p>

                <img
                  src={assetUrl('/kb/brand/Invitation.svg')}
                  alt="Let's work together."
                  className="about-sig-invitation"
                  width={240}
                  height={36}
                  draggable={false}
                />
              </article>
            </div>
          </div>

          {/* Right Elastic 5 Columns: Cocktail Glass Turntable (clockwise upward on scroll down) */}
          <div className="about-glass-window" aria-hidden="true">
            {glasses.map((g, idx) => (
              <div
                key={g.id}
                className="about-glass-slot"
                style={getRightGearStyle(idx)}
                data-about-glass={g.id}
              >
                <img
                  src={g.src}
                  alt=""
                  className={`about-glass-img about-glass-img--${g.id}`}
                  draggable={false}
                />
              </div>
            ))}
          </div>

          {/* Right-edge restrained turntable rail */}
          <nav className="about-rail" aria-label="关于页面转盘切换">
            <button
              type="button"
              className="about-rail__step"
              aria-label="转至上一屏"
              onClick={() => stepGear(-1)}
            >
              <ChevronUp size={16} strokeWidth={1.5} />
            </button>

            <div className="about-dots">
              {SCREEN_LABELS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  aria-current={activeIndex === idx ? 'step' : undefined}
                  className={`about-dot${activeIndex === idx ? ' is-active' : ''}`}
                  onClick={() => jumpToScreen(idx)}
                />
              ))}
            </div>

            <button
              type="button"
              className="about-rail__step"
              aria-label="转至下一屏"
              onClick={() => stepGear(1)}
            >
              <ChevronDown size={16} strokeWidth={1.5} />
            </button>

            <span className="about-rail__counter" aria-live="polite">
              {String(activeIndex + 1).padStart(2, '0')} / 03
            </span>
          </nav>
        </main>
      </div>
    </div>
  );
}
