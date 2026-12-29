import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';

const BOOK_DESIGN_WIDTH = 817;
const MOBILE_BREAKPOINT = 900;

function computeMobileBookScale(): number | null {
  if (typeof window === 'undefined' || window.innerWidth > MOBILE_BREAKPOINT) {
    return null;
  }
  const gutter = window.innerWidth >= 600 ? 32 : 24;
  return Math.min(1, Math.max(0.32, (window.innerWidth - gutter) / BOOK_DESIGN_WIDTH));
}

interface BookSpreadProps {
  leftTitleEn: string;
  leftTitleJa: string;
  leftImageSrc: string;
  leftImageAlt: string;
  leftImageClassName?: string;
  leftKey?: string;
  rightContent: ReactNode;
  wrapRef?: React.RefObject<HTMLDivElement | null>;
  wrapClassName?: string;
  expandState?: string;
  onRightClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onRightPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onRightPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onRightPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onRightPointerCancel?: (e: React.PointerEvent<HTMLDivElement>) => void;
  rightAriaLabel?: string;
  testId?: string;
}

/**
 * Shared physical open-book spread container used identically by:
 * - Page 04 Cocktail Detail (Detail-Recipe-1440.pdf & 11 金汤力 · 故事.pdf)
 * - Page 05 Glassware Index (杯卡 01 · 马天尼杯.pdf)
 *
 * Features exact vertical dashed center spine + seamless left/right/bottom/top
 * linear gradient drop shadows joined by quarter-radial corner fades (0 seams, 0 notches).
 */
export function BookSpread({
  leftTitleEn,
  leftTitleJa,
  leftImageSrc,
  leftImageAlt,
  leftImageClassName,
  leftKey,
  rightContent,
  wrapRef,
  wrapClassName,
  expandState,
  onRightClick,
  onRightPointerDown,
  onRightPointerMove,
  onRightPointerUp,
  onRightPointerCancel,
  rightAriaLabel,
  testId,
}: BookSpreadProps) {
  const [mobileScale, setMobileScale] = useState<number | null>(() => computeMobileBookScale());

  useLayoutEffect(() => {
    const updateScale = () => {
      const next = computeMobileBookScale();
      setMobileScale((prev) => {
        if (prev === null && next === null) return prev;
        if (prev !== null && next !== null && Math.abs(prev - next) < 0.0005) return prev;
        return next;
      });
    };
    updateScale();
    window.addEventListener('resize', updateScale, { passive: true });
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const wrapStyle =
    mobileScale !== null
      ? ({ '--book-mobile-scale': mobileScale.toFixed(5) } as CSSProperties)
      : undefined;

  return (
    <div
      ref={wrapRef}
      className={`book-spread-wrap${wrapClassName ? ` ${wrapClassName}` : ''}`}
      style={wrapStyle}
      data-book-id={testId}
      data-expand-state={expandState}
    >
      <div className="book-spread-canvas">
        {/* Seamless soft outer gradient lighting & corner radial shadows */}
        <div className="book-shadow book-shadow--left" aria-hidden="true" />
        <div className="book-shadow book-shadow--right" aria-hidden="true" />
        <div className="book-shadow book-shadow--bottom" aria-hidden="true" />
        <div className="book-shadow book-shadow--top" aria-hidden="true" />
        <div className="book-shadow book-shadow--bl" aria-hidden="true" />
        <div className="book-shadow book-shadow--br" aria-hidden="true" />
        <div className="book-shadow book-shadow--tl" aria-hidden="true" />
        <div className="book-shadow book-shadow--tr" aria-hidden="true" />

        <div className="book-spread">
          {/* Left Page — strictly stationary across all right-page flips */}
          <div className="book-page book-page--left">
            <div key={leftKey} className={`book-left-head${leftKey ? ' glassware-breathe' : ''}`}>
              <h2 className="book-left-en">{leftTitleEn}</h2>
              {leftTitleJa && <p className="book-left-ja">{leftTitleJa}</p>}
            </div>
            <div className="book-left-media">
              <img
                key={leftKey}
                src={leftImageSrc}
                alt={leftImageAlt}
                className={`book-left-img${leftImageClassName ? ` ${leftImageClassName}` : ''}`}
                draggable={false}
              />
            </div>
          </div>

          {/* Center vertical dashed fold line */}
          <div className="book-spine" aria-hidden="true" />

          {/* Right Page — dynamic content pane */}
          <div
            className="book-page book-page--right"
            aria-label={rightAriaLabel}
            onClick={onRightClick}
            onPointerDown={onRightPointerDown}
            onPointerMove={onRightPointerMove}
            onPointerUp={onRightPointerUp}
            onPointerCancel={onRightPointerCancel}
          >
            {rightContent}
          </div>
        </div>
      </div>
    </div>
  );
}
