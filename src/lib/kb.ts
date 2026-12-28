import { assetUrl } from './assets';
import type {
  BrandMeta,
  Cocktail,
  GlasswareIndex,
  HeroDrink,
  IngredientsIndex,
  SearchIndexEntry,
} from '../types/kb';

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(assetUrl(`kb/${path.replace(/^\/+/, '')}`));
  if (!res.ok) {
    throw new Error(`Failed to load knowledge base asset: ${path} (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function loadCocktails(): Promise<Cocktail[]> {
  const list = await fetchJson<Cocktail[]>('cocktails.json');
  return list.map((item) => ({
    ...item,
    thumb: assetUrl(item.thumb),
    full: assetUrl(item.full),
  }));
}

export function loadSearchIndex(): Promise<SearchIndexEntry[]> {
  return fetchJson<SearchIndexEntry[]>('search-index.json');
}

export function loadIngredientsIndex(): Promise<IngredientsIndex> {
  return fetchJson<IngredientsIndex>('ingredients-index.json');
}

export async function loadHeroDrinks(): Promise<HeroDrink[]> {
  const list = await fetchJson<HeroDrink[]>('hero-drinks.json');
  return list.map((item) => ({
    ...item,
    poster: assetUrl(item.poster),
    frames: item.frames.map(assetUrl),
    ...(item.full ? { full: assetUrl(item.full) } : {}),
    ...(item.thumb ? { thumb: assetUrl(item.thumb) } : {}),
  }));
}

export async function loadGlassware(): Promise<GlasswareIndex> {
  const data = await fetchJson<GlasswareIndex>('glassware.json');
  return {
    ...data,
    items: data.items.map((item) => ({
      ...item,
      image: assetUrl(item.image),
    })),
  };
}

export async function loadBrandMeta(): Promise<BrandMeta> {
  const meta = await fetchJson<BrandMeta>('brand-meta.json');
  return {
    ...meta,
    wordmarkSvg: assetUrl(meta.wordmarkSvg),
  };
}

export function buildCocktailMap(cocktails: Cocktail[]): Map<string, Cocktail> {
  const map = new Map<string, Cocktail>();
  for (const item of cocktails) {
    map.set(item.id, item);
  }
  return map;
}

/**
 * Normalize a user query in the same way scripts/build-kb.py normalizes search tokens.
 */
export function normalizeQuery(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_'"’‘`·・.,!?;:()（）【】[\]/\\&+]+/g, '');
}

export interface SearchHit {
  entry: SearchIndexEntry;
  score: number;
  matchType: 'exact-name' | 'exact-alias' | 'name' | 'alias' | 'ja' | 'en' | 'pinyin' | 'ingredient' | 'spirit';
  matchedLabel?: string;
}

function getEnglishAcronyms(nameEn: string): string[] {
  const words = nameEn.normalize('NFKC').match(/[A-Za-z0-9]+/g);
  if (!words || words.length < 2) return [];
  const stop = new Set(['and', 'the', 'of', 'in', 'on', 'a', 'an', 'de', 'la', 'le', 'du', 'with']);
  const out: string[] = [];
  const allInit = words.map((w) => w[0].toLowerCase()).join('');
  if (allInit.length >= 2) out.push(allInit);
  const content = words.filter((w) => !stop.has(w.toLowerCase()));
  if (content.length >= 2) {
    const cInit = content.map((w) => w[0].toLowerCase()).join('');
    if (!out.includes(cInit)) out.push(cInit);
  }
  return out;
}

/**
 * Priority-ranked client-side trilingual + pinyin + ingredient search:
 * 1) Exact match on cocktail name (Zh/En/Ja) or alias (e.g. 草莓金汤力, ジントニック, 黛绮莉, 内格罗尼, 阿佩罗气泡酒)
 * 2) Fuzzy / series / pinyin / acronym match with classic mother cocktails prioritized first (e.g. 金汤力, jtl, G&T)
 * 3) Ingredient & base spirit matches (e.g. 黄瓜 -> 黄瓜金汤力 & cucumber cocktails)
 */
export function searchCocktailsRanked(
  index: SearchIndexEntry[],
  rawQuery: string,
  limit = 16,
): SearchHit[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const qNorm = normalizeQuery(trimmed);
  const qLower = trimmed.normalize('NFKC').toLowerCase();
  if (!qNorm && !qLower) return [];

  const isJapaneseQuery = /[\u3040-\u30ff]/.test(trimmed);
  const isLatinQuery = /^[a-z0-9\s&'\-.]+$/i.test(trimmed.normalize('NFKC'));

  const hits: SearchHit[] = [];

  for (const entry of index) {
    let score = 0;
    let matchType: SearchHit['matchType'] = 'name';
    let matchedLabel: string | undefined;

    const zhNorm = normalizeQuery(entry.nameZh);
    const enNorm = normalizeQuery(entry.nameEn);
    const jaNorm = normalizeQuery(entry.nameJa);
    const classicBoost = entry.isClassic ? 45 : entry.parentId === null ? 15 : 0;

    // Tier 1A: Exact number or exact primary name (Zh / En / Ja)
    if (entry.no.toLowerCase() === qLower || entry.no.replace('#', '') === qNorm) {
      score = 1000 + classicBoost;
      matchType = 'exact-name';
      matchedLabel = entry.no;
    } else if (zhNorm === qNorm) {
      score = 1000 + classicBoost;
      matchType = 'exact-name';
      matchedLabel = entry.nameZh;
    } else if (jaNorm && jaNorm === qNorm) {
      score = 995 + classicBoost;
      matchType = 'ja';
      matchedLabel = entry.nameJa;
    } else if (enNorm && enNorm === qNorm) {
      score = 995 + classicBoost;
      matchType = 'en';
      matchedLabel = entry.nameEn;
    }

    // Tier 1B: Exact alias match (e.g. 黛绮莉 -> 大吉利, 内格罗尼 -> 尼格罗尼, 阿佩罗气泡酒 -> 阿佩罗橙光)
    if (score === 0) {
      for (const al of entry.aliases) {
        if (normalizeQuery(al) === qNorm) {
          score = 960 + classicBoost;
          matchType = 'exact-alias';
          matchedLabel = al;
          break;
        }
      }
    }

    // Tier 2A: Exact pinyin or exact English acronym (e.g. jtl -> 金汤力, G&T -> gt -> 金汤力)
    if (score === 0 && isLatinQuery) {
      const acronyms = getEnglishAcronyms(entry.nameEn);
      if (acronyms.includes(qNorm)) {
        score = 910 + classicBoost;
        matchType = 'en';
        matchedLabel = entry.nameEn;
      } else if (entry.pinyin.includes(qNorm)) {
        // Distinguish primary name pinyin (first 2 items) from alias pinyin
        const idxPy = entry.pinyin.indexOf(qNorm);
        score = (idxPy <= 1 ? 905 : 885) + classicBoost;
        matchType = 'pinyin';
        matchedLabel = entry.nameZh;
      }
    }

    // Tier 2B: Prefix / substring match on primary names & aliases (classics strongly favored)
    if (score === 0) {
      if (zhNorm.startsWith(qNorm)) {
        score = 820 + classicBoost;
        matchType = 'name';
        matchedLabel = entry.nameZh;
      } else if (jaNorm && jaNorm.startsWith(qNorm)) {
        score = 815 + classicBoost;
        matchType = 'ja';
        matchedLabel = entry.nameJa;
      } else if (enNorm && enNorm.startsWith(qNorm)) {
        score = 810 + classicBoost;
        matchType = 'en';
        matchedLabel = entry.nameEn;
      } else if (zhNorm.includes(qNorm)) {
        // Direct primary-name substring matches outrank secondary alias prefixes
        score = 775 + classicBoost - Math.min(20, zhNorm.length - qNorm.length);
        matchType = 'name';
        matchedLabel = entry.nameZh;
      } else if (jaNorm && jaNorm.includes(qNorm)) {
        score = 765 + classicBoost;
        matchType = 'ja';
        matchedLabel = entry.nameJa;
      } else if (enNorm && enNorm.includes(qNorm)) {
        score = 760 + classicBoost;
        matchType = 'en';
        matchedLabel = entry.nameEn;
      } else {
        for (const al of entry.aliases) {
          const alNorm = normalizeQuery(al);
          if (alNorm.includes(qNorm)) {
            score = (alNorm.startsWith(qNorm) ? 740 : 715) + classicBoost;
            matchType = 'alias';
            matchedLabel = al;
            break;
          }
        }
      }
    }

    // Tier 2C: Pinyin prefix/substring match
    if (score === 0 && isLatinQuery && qNorm.length >= 2) {
      for (const py of entry.pinyin) {
        if (py.startsWith(qNorm)) {
          score = 640 + classicBoost;
          matchType = 'pinyin';
          matchedLabel = entry.nameZh;
          break;
        }
        if (py.includes(qNorm)) {
          score = 590 + classicBoost;
          matchType = 'pinyin';
          matchedLabel = entry.nameZh;
          break;
        }
      }
    }

    // Tier 3: Ingredient & garnish match (e.g. 黄瓜)
    if (score === 0) {
      for (const ing of entry.ingredientNames) {
        const ingNorm = normalizeQuery(ing);
        if (ingNorm === qNorm || ingNorm.includes(qNorm)) {
          score = (ingNorm === qNorm ? 530 : 500) + classicBoost;
          matchType = 'ingredient';
          matchedLabel = ing;
          break;
        }
      }
    }

    // Tier 3B: Base spirit or other normalized token fallback
    if (score === 0) {
      for (const sp of entry.baseSpirit) {
        if (normalizeQuery(sp).includes(qNorm)) {
          score = 430 + classicBoost;
          matchType = 'spirit';
          matchedLabel = sp;
          break;
        }
      }
    }

    if (score === 0 && !isJapaneseQuery) {
      for (const tok of entry.normalizedTokens) {
        if (tok.includes(qNorm)) {
          score = 380 + classicBoost;
          matchType = 'name';
          break;
        }
      }
    }

    if (score > 0) {
      hits.push({ entry, score, matchType, matchedLabel });
    }
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.entry.isClassic !== b.entry.isClassic) return a.entry.isClassic ? -1 : 1;
    return a.entry.no.localeCompare(b.entry.no, 'en', { numeric: true });
  });

  return hits.slice(0, limit);
}

export function searchCocktails(
  index: SearchIndexEntry[],
  rawQuery: string,
): SearchIndexEntry[] {
  return searchCocktailsRanked(index, rawQuery, 1215).map((h) => h.entry);
}

export interface BaseSpiritGroup {
  id: string;
  label: string;
  count: number;
  cocktailIds: string[];
}

const SPIRIT_ORDER = [
  { id: 'gin', label: '金酒' },
  { id: 'vodka', label: '伏特加' },
  { id: 'whisky', label: '威士忌' },
  { id: 'rum', label: '朗姆酒' },
  { id: 'tequila', label: '龙舌兰' },
  { id: 'brandy', label: '白兰地' },
  { id: 'liqueur-aperitif', label: '利口酒与开胃酒' },
  { id: 'wine-sparkling', label: '葡萄酒与起泡酒' },
];

/**
 * Build the 8 base spirit groups using real counts from ingredients-index.json (for the 6 core spirits)
 * and cocktails.json (for all 8 baseSpirit categories), strictly bound to valid cocktail IDs.
 */
export function buildBaseSpiritGroups(
  cocktails: Cocktail[],
  ingredientsIndex: IngredientsIndex | null,
): BaseSpiritGroup[] {
  const ingMap = new Map<string, string[]>();
  const baseCat = ingredientsIndex?.categories.find((c) => c.id === 'base-spirit');
  if (baseCat) {
    for (const item of baseCat.items) {
      if (item.featured) {
        ingMap.set(item.label, item.cocktailIds);
      }
    }
  }

  const bySpirit = new Map<string, string[]>();
  for (const c of cocktails) {
    for (const sp of c.baseSpirit) {
      const list = bySpirit.get(sp) ?? [];
      list.push(c.id);
      bySpirit.set(sp, list);
    }
  }

  return SPIRIT_ORDER.map((spec) => {
    const ids = bySpirit.get(spec.label) ?? ingMap.get(spec.label) ?? [];
    return {
      id: spec.id,
      label: spec.label,
      count: ids.length,
      cocktailIds: ids,
    };
  }).filter((g) => g.count > 0);
}
