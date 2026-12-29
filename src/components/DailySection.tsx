import { useCallback, useMemo, useRef, useState } from 'react';
import { getBackTarget, navigateBack } from '../lib/router';
import { setExpandOriginFromElement } from '../lib/transition';
import type { Cocktail } from '../types/kb';

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

const FLAVOR_ROWS: Array<
  [keyof Cocktail['flavor'], string, keyof Cocktail['flavor'], string]
> = [
  ['sour', '酸', 'sweet', '甜'],
  ['bitter', '苦', 'spicy', '辛'],
  ['salty', '咸', 'alcoholic', '酒感'],
];

const TECHNIQUE_RULES: Array<[string, string[]]> = [
  ['干摇冰摇', ['干摇', '先无冰摇']],
  ['摇和', ['摇匀', '摇和', '摇荡', '摇制', '摇晃']],
  ['滚调', ['滚调', '来回倾倒']],
  ['搅拌', ['搅拌', '调匀', '调和', '冰搅']],
  ['搅打', ['搅打', '搅拌机', '冰沙机', '打成冰沙', '打碎']],
  ['分层', ['分层', '漂浮', '缓缓浮']],
  ['捣压直调', ['捣碎', '轻捣', '捣压']],
  ['直调', ['直调', '直接倒入', '杯中加', '加满冰', '注入', '倒入']],
];

const GLASS_PATTERNS = [
  '尼克与诺拉杯',
  '爱尔兰咖啡杯',
  '笛形香槟杯',
  '玛格丽特杯',
  '浅碟香槟杯',
  '郁金香高脚杯',
  '郁金香杯',
  '香槟笛杯',
  '鸡尾酒杯',
  '马天尼杯',
  '白兰地杯',
  '利口酒杯',
  '香槟碟杯',
  '浅碟杯',
  '碟形杯',
  '蝶形杯',
  '古典杯',
  '岩石杯',
  '威士忌杯',
  '高球杯',
  '海波杯',
  '柯林斯杯',
  '柯林杯',
  '飓风杯',
  '僵尸杯',
  '球形杯',
  '红酒杯',
  '葡萄酒杯',
  '香槟杯',
  '笛形杯',
  '笛杯',
  '酸酒杯',
  '子弹杯',
  '烈酒杯',
  '一口杯',
  '铜杯',
  '马克杯',
  '提基杯',
  '雪莉杯',
  '波特杯',
  '闻香杯',
  '耐热杯',
  '热饮杯',
  '平底杯',
  '长饮杯',
  '直身杯',
  '高脚杯',
  '高杯',
  '矮杯',
  '玻璃杯',
];

function getDateWithOffset(dayOffset: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateStamp(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const wd = WEEKDAYS[date.getDay()];
  return `${y} · ${m} · ${d} · ${wd}`;
}

function formatShortDate(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}.${d}`;
}

/** Deterministic unsigned 32-bit FNV-1a + avalanche hash locking a unique cocktail per YYYY-MM-DD */
function pickDailyCocktail(cocktails: Cocktail[], dateKey: string): Cocktail | null {
  if (cocktails.length === 0) return null;
  let h = 2166136261 >>> 0;
  const seed = `cocktail-index-daily::${dateKey}`;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return cocktails[(h >>> 0) % cocktails.length];
}

function extractTechnique(method: string): string {
  for (const [label, keywords] of TECHNIQUE_RULES) {
    if (keywords.some((kw) => method.includes(kw))) {
      return label;
    }
  }
  return '直调';
}

function extractGlass(method: string): string {
  for (const pattern of GLASS_PATTERNS) {
    if (method.includes(pattern)) {
      return pattern;
    }
  }
  return '经典酒杯';
}

export interface DailySectionProps {
  cocktails: Cocktail[];
  onNavigate: (
    to: string,
    opts?: { replace?: boolean; scrollTop?: boolean; fromLabel?: string },
  ) => void;
}

/**
 * Design System v2 Left-Aligned Swiss Editorial Daily Recommendation (/daily):
 * - Header strictly left-aligned with container grid (zero meaningless orphan "day")
 * - 12-column Swiss Grid: Left 5 cols high-res card + 1 col whitespace + Right 6 cols editorial copy
 * - Disabled state uses strictly --ink-disabled (#9AA3AE) with opacity: 1
 */
export function DailySection({ cocktails, onNavigate }: DailySectionProps) {
  const [dayOffset, setDayOffset] = useState(0);
  const [randomCocktailId, setRandomCocktailId] = useState<string | null>(null);
  const [swapCount, setSwapCount] = useState(0);

  const cardRef = useRef<HTMLButtonElement>(null);

  const selectedDate = useMemo(() => getDateWithOffset(dayOffset), [dayOffset]);
  const dateKey = useMemo(() => formatDateKey(selectedDate), [selectedDate]);
  const dateStamp = useMemo(() => formatDateStamp(selectedDate), [selectedDate]);
  const shortDate = useMemo(() => formatShortDate(selectedDate), [selectedDate]);

  const dailyCocktail = useMemo(
    () => pickDailyCocktail(cocktails, dateKey),
    [cocktails, dateKey],
  );

  const activeCocktail = useMemo(() => {
    if (randomCocktailId) {
      const found = cocktails.find((c) => c.id === randomCocktailId);
      if (found) return found;
    }
    return dailyCocktail;
  }, [cocktails, randomCocktailId, dailyCocktail]);

  const isInspirationMode = randomCocktailId !== null;
  const isToday = dayOffset === 0 && !isInspirationMode;

  const handlePrevDay = useCallback(() => {
    setRandomCocktailId(null);
    setDayOffset((d) => d - 1);
    setSwapCount((n) => n + 1);
  }, []);

  const handleNextDay = useCallback(() => {
    if (dayOffset >= 0 && !randomCocktailId) return;
    setRandomCocktailId(null);
    setDayOffset((d) => Math.min(0, d + 1));
    setSwapCount((n) => n + 1);
  }, [dayOffset, randomCocktailId]);

  const handleResetToday = useCallback(() => {
    setRandomCocktailId(null);
    setDayOffset(0);
    setSwapCount((n) => n + 1);
  }, []);

  const handleRandomInspiration = useCallback(() => {
    if (cocktails.length < 2) return;
    const currentId = activeCocktail?.id ?? '';
    let picked = cocktails[Math.floor(Math.random() * cocktails.length)];
    let guard = 0;
    while (picked.id === currentId && guard < 8) {
      picked = cocktails[Math.floor(Math.random() * cocktails.length)];
      guard += 1;
    }
    setRandomCocktailId(picked.id);
    setSwapCount((n) => n + 1);
  }, [cocktails, activeCocktail?.id]);

  const handleOpenDetail = useCallback(() => {
    if (!activeCocktail) return;
    if (cardRef.current) {
      setExpandOriginFromElement(activeCocktail.id, cardRef.current);
    }
    onNavigate(`/cocktail/${encodeURIComponent(activeCocktail.id)}`, {
      fromLabel: '每日推荐',
    });
  }, [activeCocktail, onNavigate]);

  const backTarget = getBackTarget();

  if (!activeCocktail) {
    return (
      <main className="daily-main page-container">
        <div className="detail-loading">正在准备今日推荐…</div>
      </main>
    );
  }

  const baseSpiritList =
    activeCocktail.baseSpirit.length > 0 ? activeCocktail.baseSpirit : ['无酒精 / 复合'];
  const techniqueText = extractTechnique(activeCocktail.method);
  const glassText = extractGlass(activeCocktail.method);

  const eyebrowLabel = isInspirationMode
    ? 'RANDOM INSPIRATION'
    : dayOffset === 0
      ? "TODAY'S POUR"
      : `ARCHIVE · ${shortDate}`;

  const transitionKey = `${activeCocktail.id}-${swapCount}`;

  return (
    <main
      className="daily-main page-container"
      data-daily-date={dateKey}
      data-daily-cocktail-id={activeCocktail.id}
      data-daily-mode={isInspirationMode ? 'random' : dayOffset === 0 ? 'today' : 'past'}
      aria-label="每日推荐"
    >
      <div className="daily-top-group">
        <div className="page-back-row">
          <button
            type="button"
            className="page-back-btn"
            onClick={() => navigateBack('/')}
          >
            ← {backTarget.label}
          </button>
        </div>

        <header className="daily-header">
          <div className="daily-date-stamp">{dateStamp}</div>
          <h1 className="daily-title">每日推荐</h1>
        </header>
      </div>

      {/* 12-Column Swiss Grid: Left 5 cols Card + 1 col Air + Right 6 cols Editorial */}
      <div
        key={transitionKey}
        className="daily-stage daily-breathe"
        aria-label={`${activeCocktail.nameZh} 每日推荐`}
      >
        <button
          ref={cardRef}
          type="button"
          className="daily-card"
          onClick={handleOpenDetail}
          aria-label={`打开 ${activeCocktail.nameZh} 完整酒卡`}
        >
          <div className="daily-card__head">
            <span className="daily-card__no">{activeCocktail.no}</span>
            <h2 className="daily-card__zh">{activeCocktail.nameZh}</h2>
            <span className="daily-card__en">{activeCocktail.nameEn}</span>
            {activeCocktail.nameJp && (
              <span className="daily-card__ja">{activeCocktail.nameJp}</span>
            )}
          </div>
          <div className="daily-card__media">
            <img
              src={activeCocktail.full}
              alt={`${activeCocktail.nameZh} ${activeCocktail.nameEn}`}
              className="daily-card__img"
              draggable={false}
            />
          </div>
        </button>

        <div className="daily-editorial">
          <div className="daily-eyebrow">{eyebrowLabel}</div>

          <p className="daily-tasting">
            {activeCocktail.tastingNotes || activeCocktail.method}
          </p>

          <div className="daily-divider" aria-hidden="true" />

          <dl className="daily-specs">
            <div className="daily-spec">
              <dt className="daily-spec__label">基酒</dt>
              <dd className="daily-spec__value daily-spec__value--stack">
                {baseSpiritList.map((sp) => (
                  <span key={sp} className="daily-spec__line">
                    {sp}
                  </span>
                ))}
              </dd>
            </div>
            <div className="daily-spec">
              <dt className="daily-spec__label">制法</dt>
              <dd className="daily-spec__value">{techniqueText}</dd>
            </div>
            <div className="daily-spec">
              <dt className="daily-spec__label">杯型</dt>
              <dd className="daily-spec__value">{glassText}</dd>
            </div>
          </dl>

          <div className="daily-flavor" aria-label="六维风味特征">
            <div className="daily-flavor__label">FLAVOR PROFILE</div>
            <div className="daily-flavor__matrix">
              {FLAVOR_ROWS.map(([k1, l1, k2, l2]) => (
                <div key={k1} className="daily-flavor__row">
                  <div className="daily-flavor__cell">
                    <span className="daily-flavor__name">{l1}</span>
                    <span
                      className="flavor-dots"
                      aria-label={`${l1} ${activeCocktail.flavor[k1]} / 5`}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span
                          key={n}
                          className={`flavor-dot${n <= activeCocktail.flavor[k1] ? ' is-on' : ''}`}
                        />
                      ))}
                    </span>
                  </div>
                  <div className="daily-flavor__cell">
                    <span className="daily-flavor__name daily-flavor__name--wide">{l2}</span>
                    <span
                      className="flavor-dots"
                      aria-label={`${l2} ${activeCocktail.flavor[k2]} / 5`}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span
                          key={n}
                          className={`flavor-dot${n <= activeCocktail.flavor[k2] ? ' is-on' : ''}`}
                        />
                      ))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="daily-cta-row">
            <button
              type="button"
              className="daily-open-btn"
              onClick={handleOpenDetail}
            >
              <span>打开今日酒卡</span>
              <span className="daily-open-btn__arrow" aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              className="daily-inspire-pill"
              data-daily-action="random-inspire-mobile"
              onClick={handleRandomInspiration}
            >
              换一杯灵感
            </button>
          </div>
        </div>
      </div>

      <footer className="daily-footer" aria-label="往日回顾与灵感切换">
        <div className="daily-day-nav">
          <button
            type="button"
            className="daily-ctrl-btn"
            data-daily-action="prev-day"
            onClick={handlePrevDay}
          >
            ← 前一天
          </button>

          <span className="daily-day-status">
            {isInspirationMode
              ? '灵感抽选'
              : dayOffset === 0
                ? `今日 · ${shortDate}`
                : shortDate}
          </span>

          {!isToday && (
            <button
              type="button"
              className="daily-ctrl-btn daily-ctrl-btn--reset"
              data-daily-action="reset-today"
              onClick={handleResetToday}
            >
              {isInspirationMode ? '回到今日推荐' : '回到今日'}
            </button>
          )}

          <button
            type="button"
            className="daily-ctrl-btn"
            data-daily-action="next-day"
            disabled={dayOffset >= 0 && !isInspirationMode}
            onClick={handleNextDay}
          >
            后一天 →
          </button>
        </div>

        <button
          type="button"
          className="daily-ctrl-btn daily-ctrl-btn--inspire"
          data-daily-action="random-inspire"
          onClick={handleRandomInspiration}
        >
          换一杯灵感
        </button>
      </footer>
    </main>
  );
}
