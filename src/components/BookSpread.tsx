import type { ReactNode } from 'react';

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
  return (
    <div
      ref={wrapRef}
      className={`book-spread-wrap${wrapClassName ? ` ${wrapClassName}` : ''}`}
      data-book-id={testId}
      data-expand-state={expandState}
    >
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
  );
}
