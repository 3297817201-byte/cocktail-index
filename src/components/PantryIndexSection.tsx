import { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { assetUrl } from '../lib/assets';
import { routeHref } from '../lib/router';
import {
  consumeIndexViewState,
  saveIndexViewState,
  setExpandOriginFromElement,
} from '../lib/transition';
import {
  EMPTY_FLAVOR_FILTER,
  FLAVOR_KEYS,
  type Cocktail,
  type FlavorFilter,
  type FlavorKey,
  type IngredientsIndex,
  type SearchIndexEntry,
} from '../types/kb';

const BATCH_SIZE = 20;

const FLAVOR_DIMENSIONS: ReadonlyArray<{ key: FlavorKey; label: string }> = [
  { key: 'sour', label: '酸' },
  { key: 'sweet', label: '甜' },
  { key: 'bitter', label: '苦' },
  { key: 'spicy', label: '辛' },
  { key: 'salty', label: '咸' },
  { key: 'alcoholic', label: '酒感' },
];

const FLAVOR_DOT_LEVELS = [1, 2, 3, 4, 5] as const;

function normalizeFlavorFilter(input?: Partial<FlavorFilter> | null): FlavorFilter {
  const out: FlavorFilter = { ...EMPTY_FLAVOR_FILTER };
  if (!input) return out;
  for (const key of FLAVOR_KEYS) {
    const val = input[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 1 && val <= 5) {
      out[key] = Math.round(val);
    }
  }
  return out;
}

/** Top 3 highest-frequency dimensions filling 1 complete 3-column row (zero 3+1 gap); remaining 6 collapse behind "更多原料（共 9 类）" */
const PRIMARY_CATEGORY_IDS = ['base-spirit', 'juice-acid', 'mixer'] as const;
const SECONDARY_CATEGORY_IDS = [
  'syrup',
  'liqueur',
  'fortified-wine',
  'fruit-herb',
  'bitters',
  'other',
] as const;

export const SPIRIT_PARAM_MAP: Record<
  string,
  { type: 'ingredient' | 'baseSpirit'; value: string; label: string }
> = {
  gin: { type: 'ingredient', value: 'gin', label: '金酒' },
  vodka: { type: 'ingredient', value: 'vodka', label: '伏特加' },
  whisky: { type: 'ingredient', value: 'whisky', label: '威士忌' },
  rum: { type: 'ingredient', value: 'rum', label: '朗姆酒' },
  tequila: { type: 'ingredient', value: 'tequila', label: '龙舌兰' },
  brandy: { type: 'ingredient', value: 'brandy', label: '白兰地' },
  'liqueur-aperitif': { type: 'baseSpirit', value: '利口酒与开胃酒', label: '利口酒与开胃酒' },
  'wine-sparkling': { type: 'baseSpirit', value: '葡萄酒与起泡酒', label: '葡萄酒与起泡酒' },
};

interface PantryIndexSectionProps {
  sectionRef?: React.RefObject<HTMLElement | null>;
  cocktails: Cocktail[];
  searchIndex: SearchIndexEntry[];
  ingredientsIndex: IngredientsIndex | null;
  initialMode?: 'all' | 'classics' | 'refreshing';
  initialSpirit?: string | null;
  initialIngredient?: string | null;
  initialFlavors?: Partial<FlavorFilter>;
  embedded?: boolean;
  onNavigate: (to: string, opts?: { fromLabel?: string }) => void;
}

/**
 * Design System v2 Pantry Filter & 4-Column Full 1,215 Cocktail Index:
 * - 3 equal-width filter columns (4/12 each) strictly aligned with 4 equal-width card columns (3/12 each)
 * - Default shows top 4 high-frequency categories; remaining 5 collapse under "更多原料（共 9 类）"
 * - Real-time intersection counts: any unselected ingredient yielding 0 matches is automatically disabled
 * - Manual click-to-expand ↓ arrow (+20 per batch), optical baseline alignment on all cards
 */
export function PantryIndexSection({
  sectionRef,
  cocktails,
  searchIndex,
  ingredientsIndex,
  initialMode = 'all',
  initialSpirit = null,
  initialIngredient = null,
  initialFlavors,
  embedded = false,
  onNavigate,
}: PantryIndexSectionProps) {
  const initialFlavorNorm = normalizeFlavorFilter(initialFlavors);
  const initialFlavorsKey = FLAVOR_KEYS.map((k) => initialFlavorNorm[k]).join(',');
  const hasUrlFlavors = FLAVOR_KEYS.some((k) => initialFlavorNorm[k] > 0);

  const hasUrlFilter =
    initialMode !== 'all' ||
    initialSpirit !== null ||
    initialIngredient !== null ||
    hasUrlFlavors;
  const [saved] = useState(() => (!hasUrlFilter ? consumeIndexViewState() : null));

  const [mode, setMode] = useState<'all' | 'classics' | 'refreshing'>(
    saved ? saved.mode : initialMode,
  );
  const [selectedIngIds, setSelectedIngIds] = useState<string[]>(() => {
    if (saved) return saved.selectedIngIds;
    const out: string[] = [];
    if (initialIngredient) out.push(initialIngredient);
    if (initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'ingredient') {
      const v = SPIRIT_PARAM_MAP[initialSpirit].value;
      if (!out.includes(v)) out.push(v);
    }
    return out;
  });
  const [selectedBaseSpirit, setSelectedBaseSpirit] = useState<string | null>(() => {
    if (saved) return saved.selectedBaseSpirit;
    if (initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'baseSpirit') {
      return SPIRIT_PARAM_MAP[initialSpirit].value;
    }
    return null;
  });
  const [selectedFlavors, setSelectedFlavors] = useState<FlavorFilter>(() =>
    saved?.selectedFlavors
      ? normalizeFlavorFilter(saved.selectedFlavors)
      : initialFlavorNorm,
  );
  const [hoveredDot, setHoveredDot] = useState<{ key: FlavorKey; value: number } | null>(
    null,
  );
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>(
    saved ? saved.expandedCats : {},
  );
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(saved ? saved.visibleCount : BATCH_SIZE);
  const [revealFromIndex, setRevealFromIndex] = useState(0);

  const localSectionRef = useRef<HTMLElement>(null);
  const skipNextResetRef = useRef(Boolean(saved));
  const pendingRestoreScrollRef = useRef<number | null>(saved ? saved.scrollY : null);
  const didMountFilterSyncRef = useRef(false);

  // Sync filter state when user selects a spirit/mode from global header while already on /index
  useEffect(() => {
    if (!didMountFilterSyncRef.current) {
      didMountFilterSyncRef.current = true;
      return;
    }
    setMode(initialMode);
    const nextIngs: string[] = [];
    if (initialIngredient) nextIngs.push(initialIngredient);
    if (initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'ingredient') {
      const v = SPIRIT_PARAM_MAP[initialSpirit].value;
      if (!nextIngs.includes(v)) nextIngs.push(v);
    }
    setSelectedIngIds(nextIngs);
    if (initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'baseSpirit') {
      setSelectedBaseSpirit(SPIRIT_PARAM_MAP[initialSpirit].value);
    } else {
      setSelectedBaseSpirit(null);
    }
    setSelectedFlavors(normalizeFlavorFilter(initialFlavors));
    setVisibleCount(BATCH_SIZE);
    setRevealFromIndex(0);
  }, [initialMode, initialSpirit, initialIngredient, initialFlavorsKey]);

  // Restore scroll position when returning from a cocktail detail page
  useEffect(() => {
    const targetY = pendingRestoreScrollRef.current;
    if (targetY === null || cocktails.length === 0) return;
    pendingRestoreScrollRef.current = null;
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
    });
  }, [cocktails.length]);

  useEffect(() => {
    if (!hasUrlFilter) return;
    setMode(initialMode);
    const nextIngs: string[] = [];
    if (initialIngredient) nextIngs.push(initialIngredient);
    if (initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'ingredient') {
      const v = SPIRIT_PARAM_MAP[initialSpirit].value;
      if (!nextIngs.includes(v)) nextIngs.push(v);
    }
    setSelectedIngIds(nextIngs);
    setSelectedBaseSpirit(
      initialSpirit && SPIRIT_PARAM_MAP[initialSpirit]?.type === 'baseSpirit'
        ? SPIRIT_PARAM_MAP[initialSpirit].value
        : null,
    );
    setSelectedFlavors(normalizeFlavorFilter(initialFlavors));
  }, [hasUrlFilter, initialMode, initialSpirit, initialIngredient, initialFlavorsKey]);

  const classicIdSet = useMemo(
    () => new Set(searchIndex.filter((e) => e.isClassic).map((e) => e.id)),
    [searchIndex],
  );

  const ingredientMap = useMemo(() => {
    const map = new Map<string, { label: string; catId: string; ids: Set<string> }>();
    if (!ingredientsIndex) return map;
    for (const cat of ingredientsIndex.categories) {
      for (const item of cat.items) {
        map.set(item.id, { label: item.label, catId: cat.id, ids: new Set(item.cocktailIds) });
      }
    }
    return map;
  }, [ingredientsIndex]);

  // Auto-open "更多原料" or category row if a restored/URL ingredient is currently collapsed
  useEffect(() => {
    if (selectedIngIds.length === 0 || !ingredientsIndex) return;
    const secondarySet = new Set<string>(SECONDARY_CATEGORY_IDS);
    const needsExpandMore = selectedIngIds.some((id) => {
      const catId = ingredientMap.get(id)?.catId;
      return catId ? secondarySet.has(catId) : false;
    });
    if (needsExpandMore) setShowMoreCategories(true);

    const catsToExpand: string[] = [];
    for (const cat of ingredientsIndex.categories) {
      const top5Ids = new Set(cat.items.filter((x) => x.featured).slice(0, 5).map((x) => x.id));
      if (selectedIngIds.some((id) => ingredientMap.get(id)?.catId === cat.id && !top5Ids.has(id))) {
        catsToExpand.push(cat.id);
      }
    }
    if (catsToExpand.length > 0) {
      setExpandedCats((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const cid of catsToExpand) {
          if (!next[cid]) {
            next[cid] = true;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [selectedIngIds, ingredientMap, ingredientsIndex]);

  const orderedCategories = useMemo(() => {
    if (!ingredientsIndex) return [];
    const byId = new Map(ingredientsIndex.categories.map((c) => [c.id, c]));
    const primary = PRIMARY_CATEGORY_IDS.map((id) => byId.get(id)).filter(
      (c): c is NonNullable<typeof c> => Boolean(c),
    );
    const secondary = SECONDARY_CATEGORY_IDS.map((id) => byId.get(id)).filter(
      (c): c is NonNullable<typeof c> => Boolean(c),
    );
    return showMoreCategories ? [...primary, ...secondary] : primary;
  }, [ingredientsIndex, showMoreCategories]);

  const activeFlavorEntries = useMemo(
    () =>
      FLAVOR_DIMENSIONS.filter(({ key }) => selectedFlavors[key] > 0).map(
        ({ key, label }) => ({
          key,
          label,
          value: selectedFlavors[key],
        }),
      ),
    [selectedFlavors],
  );

  const flavorKey = FLAVOR_KEYS.map((k) => selectedFlavors[k]).join(',');

  const filteredCocktails = useMemo(() => {
    let list = cocktails;

    if (mode === 'classics') {
      list = list.filter((c) => classicIdSet.has(c.id));
    } else if (mode === 'refreshing') {
      list = list.filter((c) => c.flavor.alcoholic <= 2);
    }

    if (selectedBaseSpirit) {
      list = list.filter((c) => c.baseSpirit.includes(selectedBaseSpirit));
    }

    if (selectedIngIds.length > 0) {
      const sets = selectedIngIds
        .map((id) => ingredientMap.get(id)?.ids)
        .filter((s): s is Set<string> => Boolean(s));
      if (sets.length > 0) {
        list = list.filter((c) => sets.every((s) => s.has(c.id)));
      }
    }

    if (activeFlavorEntries.length > 0) {
      list = list.filter((c) =>
        activeFlavorEntries.every(({ key, value }) => (c.flavor?.[key] ?? 0) >= value),
      );
      list = [...list].sort((a, b) => {
        let distA = 0;
        let distB = 0;
        for (const { key, value } of activeFlavorEntries) {
          distA += Math.abs((a.flavor?.[key] ?? 0) - value);
          distB += Math.abs((b.flavor?.[key] ?? 0) - value);
        }
        return distA - distB;
      });
    }

    return list;
  }, [
    cocktails,
    mode,
    classicIdSet,
    selectedBaseSpirit,
    selectedIngIds,
    ingredientMap,
    activeFlavorEntries,
  ]);

  // Real-time remaining hit counts per ingredient under current filter intersection
  const remainingCountByIng = useMemo(() => {
    const counts = new Map<string, number>();
    if (!ingredientsIndex || filteredCocktails.length === 0) return counts;
    const currentSet = new Set(filteredCocktails.map((c) => c.id));
    for (const cat of ingredientsIndex.categories) {
      for (const item of cat.items) {
        let hit = 0;
        for (const cid of item.cocktailIds) {
          if (currentSet.has(cid)) hit += 1;
        }
        counts.set(item.id, hit);
      }
    }
    return counts;
  }, [ingredientsIndex, filteredCocktails]);

  useEffect(() => {
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setVisibleCount(BATCH_SIZE);
    setRevealFromIndex(0);
  }, [mode, selectedIngIds, selectedBaseSpirit, flavorKey]);

  const handleExpandMore = () => {
    setRevealFromIndex(visibleCount);
    setVisibleCount((prev) => Math.min(filteredCocktails.length, prev + BATCH_SIZE));
  };

  const toggleIngredient = (id: string) => {
    setSelectedIngIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleFlavorDot = (key: FlavorKey, level: number) => {
    setSelectedFlavors((prev) => ({
      ...prev,
      [key]: prev[key] === level ? 0 : level,
    }));
  };

  const resetFlavors = () => {
    setSelectedFlavors({ ...EMPTY_FLAVOR_FILTER });
    setHoveredDot(null);
  };

  const resetFilters = () => {
    setMode('all');
    setSelectedIngIds([]);
    setSelectedBaseSpirit(null);
    setSelectedFlavors({ ...EMPTY_FLAVOR_FILTER });
    setHoveredDot(null);
  };

  const hasIngredientFilters = selectedIngIds.length > 0 || selectedBaseSpirit !== null;
  const hasFlavorFilters = activeFlavorEntries.length > 0;
  const activeFilterCount = selectedIngIds.length + (selectedBaseSpirit ? 1 : 0);
  const hasAnyFilters = mode !== 'all' || hasIngredientFilters || hasFlavorFilters;
  const shown = filteredCocktails.slice(0, visibleCount);
  const filterKey = `${mode}-${selectedBaseSpirit ?? ''}-${selectedIngIds.join(',')}-${flavorKey}`;

  return (
    <section
      ref={(el) => {
        (localSectionRef as React.MutableRefObject<HTMLElement | null>).current = el;
        if (sectionRef) {
          (sectionRef as React.MutableRefObject<HTMLElement | null>).current = el;
        }
      }}
      id={embedded ? 'home-pantry-section' : undefined}
      className="pantry-section-shell"
      aria-label="按原料找酒与全部鸡尾酒图鉴"
    >
      {/* 6-Dimension 5-Dot Flavor Filter Bar (Book Card FLAVOR Aesthetic) */}
      <div
        className={`flavor-filter-bar${hasFlavorFilters ? ' has-active' : ''}`}
        data-flavor-filter="true"
        data-active-flavor-count={activeFlavorEntries.length}
        role="region"
        aria-label="按风味圆点筛选"
      >
        <div className="flavor-filter__head">
          <span className="flavor-filter__label">按风味</span>
          {hasFlavorFilters && (
            <button
              type="button"
              className="flavor-filter__reset flavor-filter__reset--mobile"
              data-flavor-reset-mobile="true"
              onClick={resetFlavors}
            >
              重置风味
            </button>
          )}
        </div>

        <div className="flavor-filter__axes">
          {FLAVOR_DIMENSIONS.map(({ key, label }) => {
            const selectedVal = selectedFlavors[key];
            const hoveredVal = hoveredDot?.key === key ? hoveredDot.value : 0;
            const isHovered = hoveredVal > 0;
            const isActive = selectedVal > 0;

            return (
              <div
                key={key}
                className={`flavor-filter__axis${isActive ? ' is-active' : ''}${isHovered ? ' is-hovering' : ''}`}
                data-flavor-axis={key}
                data-flavor-value={selectedVal}
                onPointerLeave={() =>
                  setHoveredDot((prev) => (prev?.key === key ? null : prev))
                }
              >
                <span className="flavor-filter__axis-name">{label}</span>
                <div
                  className="flavor-filter__dots"
                  role="group"
                  aria-label={`${label}，当前${selectedVal > 0 ? ` ${selectedVal} 分` : '不限'}`}
                >
                  {FLAVOR_DOT_LEVELS.map((level) => {
                    const isSelectedDot = level <= selectedVal;
                    const isCancelPreview = isHovered && hoveredVal === selectedVal && isSelectedDot;
                    const isPreviewAdd =
                      isHovered &&
                      hoveredVal !== selectedVal &&
                      level <= hoveredVal &&
                      !isSelectedDot;
                    const isPreviewDim =
                      isHovered &&
                      hoveredVal !== selectedVal &&
                      hoveredVal < selectedVal &&
                      level > hoveredVal &&
                      isSelectedDot;
                    const isHoverTarget = isHovered && level === hoveredVal;

                    const dotClass = [
                      'flavor-filter__dot-btn',
                      isSelectedDot ? 'is-on' : '',
                      isPreviewAdd ? 'is-preview' : '',
                      isPreviewDim ? 'is-preview-dim' : '',
                      isCancelPreview ? 'is-cancel-preview' : '',
                      isHoverTarget ? 'is-hover-target' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    const tooltipText =
                      selectedVal === level
                        ? `再次点击取消「${label}」筛选`
                        : `点击设为 ${level} 分${label}（再次点击取消）`;

                    return (
                      <button
                        key={level}
                        type="button"
                        className={dotClass}
                        data-flavor-dot={`${key}-${level}`}
                        aria-pressed={selectedVal === level}
                        aria-label={tooltipText}
                        title={tooltipText}
                        onPointerEnter={(e) => {
                          if (e.pointerType === 'mouse') {
                            setHoveredDot({ key, value: level });
                          }
                        }}
                        onClick={() => toggleFlavorDot(key, level)}
                      >
                        <span className="flavor-filter__dot-core" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>

                {isHovered && (
                  <span className="flavor-filter__hint" aria-hidden="true">
                    {hoveredVal === selectedVal
                      ? '再次点击取消'
                      : `点击设为 ${hoveredVal} 分`}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className={`flavor-filter__reset flavor-filter__reset--desktop${hasFlavorFilters ? ' is-visible' : ''}`}
          data-flavor-reset="true"
          tabIndex={hasFlavorFilters ? 0 : -1}
          aria-hidden={!hasFlavorFilters}
          onClick={resetFlavors}
        >
          重置风味
        </button>
      </div>

      {/* Mobile-only compact filter toggle bar (hidden on desktop >=901px) */}
      <div className="pantry-mobile-bar">
        <button
          type="button"
          className={`pantry-mobile-toggle${mobileFilterOpen ? ' is-open' : ''}${activeFilterCount > 0 ? ' has-active' : ''}`}
          data-mobile-filter-toggle="true"
          aria-expanded={mobileFilterOpen}
          onClick={() => setMobileFilterOpen((v) => !v)}
        >
          <span className="pantry-mobile-toggle__left">
            <SlidersHorizontal size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>按原料筛选</span>
            {activeFilterCount > 0 && (
              <span className="pantry-mobile-badge">已选 {activeFilterCount}</span>
            )}
          </span>
          <span className="pantry-mobile-toggle__state">
            {mobileFilterOpen ? '收起 ↑' : '展开 ↓'}
          </span>
        </button>

        {hasIngredientFilters && (
          <button
            type="button"
            className="pantry-mobile-clear"
            onClick={resetFilters}
          >
            清空
          </button>
        )}
      </div>

      {/* 3 Equal-Width Column Swiss Filter Matrix (4/12 each) */}
      <div className={`pantry-panel${mobileFilterOpen ? ' is-mobile-open' : ''}`}>
        <div className="pantry-grid" data-categories-expanded={showMoreCategories ? 'true' : 'false'}>
          {orderedCategories.map((cat) => {
            const isExpanded = Boolean(expandedCats[cat.id]);
            const rawFeatured = cat.items.filter((x) => x.featured);
            // Cap collapsed display at 5 items so "+N" always stays cleanly on the same line at 1440px
            const featuredItems = rawFeatured.slice(0, 5);
            const extraCount = Math.max(0, cat.items.length - featuredItems.length);
            const visibleItems = isExpanded ? cat.items : featuredItems;

            return (
              <div
                key={cat.id}
                className={`pantry-cat-card${isExpanded ? ' is-expanded' : ''}`}
                data-category-id={cat.id}
              >
                <button
                  type="button"
                  className="pantry-cat-label"
                  onClick={() =>
                    extraCount > 0 &&
                    setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                  }
                  aria-expanded={isExpanded}
                >
                  <img
                    src={assetUrl('/kb/brand/Chevron.svg')}
                    alt=""
                    className={`pantry-cat-chevron${isExpanded ? ' is-open' : ''}`}
                    width={6}
                    height={10}
                  />
                  <span>{cat.label}</span>
                </button>

                <div className="pantry-items">
                  {visibleItems.map((item) => {
                    const active = selectedIngIds.includes(item.id);
                    const remaining = remainingCountByIng.get(item.id) ?? 0;
                    const isDisabled = !active && remaining === 0 && cocktails.length > 0;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`pantry-item${active ? ' is-selected' : ''}${isDisabled ? ' is-disabled' : ''}`}
                        data-ingredient-id={item.id}
                        data-remaining-count={remaining}
                        aria-pressed={active}
                        disabled={isDisabled}
                        title={
                          isDisabled
                            ? `当前组合下不含「${item.label}」的酒款`
                            : `${item.label}（${remaining} 款）`
                        }
                        onClick={() => {
                          if (!isDisabled) toggleIngredient(item.id);
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}

                  {extraCount > 0 && (
                    <button
                      type="button"
                      className="pantry-expand-btn"
                      aria-label={isExpanded ? `收起更多${cat.label}` : `展开更多${cat.label}`}
                      onClick={() =>
                        setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                      }
                    >
                      {isExpanded ? '收起' : `+${extraCount}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="pantry-more-row">
          <button
            type="button"
            className="pantry-more-btn"
            data-toggle-more-categories="true"
            aria-expanded={showMoreCategories}
            onClick={() => setShowMoreCategories((v) => !v)}
          >
            <span>{showMoreCategories ? '收起更多原料' : '更多原料（共 9 类）'}</span>
            <span className="pantry-more-btn__icon" aria-hidden="true">
              {showMoreCategories ? '↑' : '↓'}
            </span>
          </button>
        </div>
      </div>

      {/* Count Heading + Active "同时包含" Chips + Mode Switch */}
      <div className="index-toolbar" aria-label="筛选结果概览">
        <div className="index-toolbar__left">
          <h1 className="index-count-title" data-filtered-count={filteredCocktails.length}>
            {hasAnyFilters ? '筛选酒款' : '全部酒款'} ·{' '}
            {filteredCocktails.length.toLocaleString('en-US')} 款
          </h1>

          {hasIngredientFilters && (
            <div className="index-active-chips" role="region" aria-label="已选原料筛选">
              <span className="index-chips-prefix">同时包含</span>
              {selectedBaseSpirit && (
                <button
                  type="button"
                  className="index-chip"
                  onClick={() => setSelectedBaseSpirit(null)}
                >
                  {selectedBaseSpirit} ×
                </button>
              )}
              {selectedIngIds.map((id) => {
                const info = ingredientMap.get(id);
                if (!info) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className="index-chip"
                    onClick={() => toggleIngredient(id)}
                  >
                    {info.label} ×
                  </button>
                );
              })}
              <button type="button" className="index-reset-btn" onClick={resetFilters}>
                重置
              </button>
            </div>
          )}
        </div>

        <div className="index-mode-tabs" role="tablist" aria-label="快捷浏览模式">
          {(
            [
              ['all', '全部'],
              ['classics', '经典酒款'],
              ['refreshing', '清爽低度'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={`index-mode-tab${mode === key ? ' is-active' : ''}`}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column Equal-Width Swiss Cocktail Grid (3/12 per card) with Optical Baseline Calibration */}
      {shown.length === 0 ? (
        <div className="index-empty">
          <p>
            {hasFlavorFilters && (hasIngredientFilters || mode !== 'all')
              ? '当前风味与原料组合暂无完全匹配的鸡尾酒。'
              : hasFlavorFilters
                ? '当前风味条件暂无完全匹配的鸡尾酒。'
                : '当前原料组合暂无完全匹配的鸡尾酒。'}
          </p>
          <div className="index-empty__actions">
            {hasFlavorFilters && (
              <button
                type="button"
                className="index-empty__btn"
                data-empty-clear-flavor="true"
                onClick={resetFlavors}
              >
                清空风味条件
              </button>
            )}
            {(!hasFlavorFilters || hasIngredientFilters || mode !== 'all') && (
              <button
                type="button"
                className={`index-empty__btn${hasFlavorFilters ? ' index-empty__btn--subtle' : ''}`}
                onClick={resetFilters}
              >
                清空筛选，查看全部 {cocktails.length.toLocaleString('en-US')} 款
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          key={filterKey}
          className="index-grid index-grid--breathe"
          data-shown-cards={shown.length}
          aria-label="鸡尾酒图鉴列表"
        >
          {shown.map((drink, idx) => {
            const isNewlyRevealed = revealFromIndex > 0 && idx >= revealFromIndex;
            const staggerMs = isNewlyRevealed ? (idx - revealFromIndex) * 20 : 0;

            // Optical baseline & volume calibration:
            // Pin real glass bottom strictly to 10% from frame bottom across every silhouette
            const botPad =
              drink.optical?.thumbBottomPadRatio ?? drink.optical?.bottomPadRatio ?? 0.082;
            const optScale = drink.optical?.opticalScale ?? 1.0;
            const imgSizePct = Number((82 * optScale).toFixed(2));
            const baselinePct = 10;
            const imgBottomPct = Number((baselinePct - botPad * imgSizePct).toFixed(2));

            return (
              <a
                key={drink.id}
                href={routeHref(`/cocktail/${encodeURIComponent(drink.id)}`)}
                className={`index-card${isNewlyRevealed ? ' index-card--reveal' : ''}`}
                style={isNewlyRevealed ? { animationDelay: `${staggerMs}ms` } : undefined}
                data-cocktail-id={drink.id}
                data-flavor={`${drink.flavor.sour},${drink.flavor.sweet},${drink.flavor.bitter},${drink.flavor.spicy},${drink.flavor.salty},${drink.flavor.alcoholic}`}
                onClick={(e) => {
                  e.preventDefault();
                  saveIndexViewState({
                    mode,
                    selectedIngIds,
                    selectedBaseSpirit,
                    selectedFlavors,
                    expandedCats,
                    visibleCount,
                    scrollY: window.scrollY,
                  });
                  setExpandOriginFromElement(drink.id, e.currentTarget);
                  onNavigate(`/cocktail/${encodeURIComponent(drink.id)}`, {
                    fromLabel: '全部图鉴',
                  });
                }}
              >
                <div className="index-card__frame">
                  <span className="index-card__shadow" aria-hidden="true" />
                  <img
                    src={drink.thumb}
                    alt={`${drink.nameZh} ${drink.nameEn}`}
                    className="index-card__img"
                    style={{
                      width: `${imgSizePct}%`,
                      height: `${imgSizePct}%`,
                      bottom: `${imgBottomPct}%`,
                    }}
                    width={480}
                    height={480}
                    loading={idx < 20 ? 'eager' : 'lazy'}
                    decoding="async"
                  />
                </div>
                <div className="index-card__meta">
                  <div className="index-card__zh">{drink.nameZh}</div>
                  <div className="index-card__en">{drink.nameEn}</div>
                </div>
              </a>
            );
          })}
        </div>
      )}

      {/* Manual Click-to-Expand ↓ Arrow (+20 per batch) */}
      {visibleCount < filteredCocktails.length && (
        <div className="index-expand-cue">
          <button
            type="button"
            className="index-expand-btn"
            data-expand-more="true"
            aria-label={`展开更多酒款（已显示 ${shown.length} / ${filteredCocktails.length} 款）`}
            title={`继续展开 · 剩余 ${filteredCocktails.length - shown.length} 款`}
            onClick={handleExpandMore}
          >
            <img
              src={assetUrl('/kb/brand/Down-Circle.svg')}
              alt=""
              width={40}
              height={40}
              className="index-expand-btn__icon"
              draggable={false}
            />
          </button>
          <span className="index-expand-meta">
            {shown.length} / {filteredCocktails.length.toLocaleString('en-US')}
          </span>
        </div>
      )}
    </section>
  );
}
