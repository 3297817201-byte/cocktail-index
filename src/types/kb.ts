export interface CocktailIngredient {
  name: string;
  amount: string;
}

export interface CocktailFlavor {
  sour: number;
  sweet: number;
  bitter: number;
  spicy: number;
  salty: number;
  alcoholic: number;
}

export type FlavorKey = keyof CocktailFlavor;

export type FlavorFilter = Record<FlavorKey, number>;

export const FLAVOR_KEYS: readonly FlavorKey[] = [
  'sour',
  'sweet',
  'bitter',
  'spicy',
  'salty',
  'alcoholic',
] as const;

export const EMPTY_FLAVOR_FILTER: FlavorFilter = {
  sour: 0,
  sweet: 0,
  bitter: 0,
  spicy: 0,
  salty: 0,
  alcoholic: 0,
};

export interface OpticalMetrics {
  leftPadRatio: number;
  rightPadRatio: number;
  topPadRatio: number;
  bottomPadRatio: number;
  contentWidthRatio: number;
  contentHeightRatio: number;
  visualMassRatio: number;
  centerXRatio: number;
  centerYRatio: number;
  opticalScale: number;
  thumbBottomPadRatio: number;
  thumbContentHeightRatio: number;
}

/**
 * Single Source of Truth cocktail record.
 * Preserves all sealed copy fields from cocktail-copy-all-1215.json and binds
 * image assets and derivative children strictly by unique `id`.
 */
export interface Cocktail {
  no: string;
  id: string;
  image: string;
  baseSpirit: string[];
  nameZh: string;
  nameEn: string;
  nameJp: string;
  aliases: string[];
  parentId: string | null;
  ingredients: CocktailIngredient[];
  garnish: CocktailIngredient[];
  method: string;
  flavor: CocktailFlavor;
  tastingNotes: string;
  storyYear: string | null;
  storyTitle: string;
  story: string[];
  source: string | null;
  /** Bound thumbnail asset path: /kb/images/thumb/<id>.webp */
  thumb: string;
  /** Bound full-size asset path: /kb/images/full/<id>.webp */
  full: string;
  /** Precomputed derivative child cocktail IDs pointing to this classic */
  childrenIds: string[];
  /** Precomputed non-white optical bounding box metrics */
  optical?: OpticalMetrics;
}

export interface SearchIndexEntry {
  id: string;
  no: string;
  nameZh: string;
  nameEn: string;
  nameJa: string;
  aliases: string[];
  baseSpirit: string[];
  parentId: string | null;
  isClassic: boolean;
  ingredientNames: string[];
  pinyin: string[];
  normalizedTokens: string[];
}

export interface IngredientFilterItem {
  id: string;
  label: string;
  featured: boolean;
  cocktailIds: string[];
  count: number;
}

export interface IngredientCategory {
  id: string;
  label: string;
  column: 0 | 1 | 2;
  row: 0 | 1 | 2;
  items: IngredientFilterItem[];
}

export interface IngredientsIndex {
  totalCocktails: number;
  categories: IngredientCategory[];
}

export interface HeroDrink {
  id: string;
  no: string;
  order: number;
  nameZh: string;
  nameEn: string;
  nameJa: string;
  full?: string;
  thumb?: string;
  flavorTag?: string;
  optical?: OpticalMetrics;
  frameCount: number;
  poster: string;
  frames: string[];
  width: number;
  height: number;
  gridTrack: string;
}

export interface GlasswareItem {
  id: string;
  no: string;
  index: number;
  category: string;
  nameZh: string;
  nameEn: string;
  nameJa: string;
  alias: string | null;
  capacity: string | null;
  description: string;
  representativeDrinksText: string;
  representativeCocktailIds: string[];
  image: string;
}

export interface GlasswareIndex {
  disclaimer: string;
  items: GlasswareItem[];
}

export interface BrandMeta {
  wordmarkSvg: string;
  fontName: string;
  fontSizePt: number;
  trackingEm: number;
  color: string;
  viewBox: string;
  width: number;
  height: number;
  navWordmark: {
    text: string;
    fontFamily: string;
    desktopSizePx: number;
    desktopTrackingEm: number;
    mobileSizePx: number;
    mobileTrackingEm: number;
    color: string;
  };
}
