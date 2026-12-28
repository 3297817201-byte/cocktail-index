import { createContext, useContext } from 'react';
import type { BaseSpiritGroup } from './kb';
import type { NavigateOptions } from './router';
import type { Cocktail, SearchIndexEntry } from '../types/kb';

export interface KbContextValue {
  cocktails: Cocktail[];
  cocktailMap: Map<string, Cocktail>;
  searchIndex: SearchIndexEntry[];
  spiritGroups: BaseSpiritGroup[];
  onNavigate: (to: string, opts?: NavigateOptions) => void;
}

const emptyMap = new Map<string, Cocktail>();

export const KbContext = createContext<KbContextValue>({
  cocktails: [],
  cocktailMap: emptyMap,
  searchIndex: [],
  spiritGroups: [],
  onNavigate: () => {},
});

export function useKbContext(): KbContextValue {
  return useContext(KbContext);
}
