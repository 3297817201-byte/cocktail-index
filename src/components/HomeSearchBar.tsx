import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { assetUrl } from '../lib/assets';
import {
  normalizeQuery,
  searchCocktailsRanked,
  type BaseSpiritGroup,
  type SearchHit,
} from '../lib/kb';
import { setExpandOriginFromElement } from '../lib/transition';
import type { Cocktail, SearchIndexEntry } from '../types/kb';

export type SearchPanelMode = 'closed' | 'query' | 'spirits';

interface HomeSearchBarProps {
  searchIndex: SearchIndexEntry[];
  cocktailMap: Map<string, Cocktail>;
  spiritGroups: BaseSpiritGroup[];
  panelMode: SearchPanelMode;
  onPanelModeChange: (mode: SearchPanelMode) => void;
  onSelectSpirit: (spiritId: string) => void;
  onSelectCocktail: (cocktailId: string) => void;
  dockRef?: React.RefObject<HTMLDivElement | null>;
  isCompact: boolean;
  embedded?: boolean;
}

function renderHighlighted(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function HomeSearchBar({
  searchIndex,
  cocktailMap,
  spiritGroups,
  panelMode,
  onPanelModeChange,
  onSelectSpirit,
  onSelectCocktail,
  dockRef,
  isCompact,
  embedded = false,
}: HomeSearchBarProps) {
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcuts: "/" and Cmd/Ctrl+K focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        return;
      }
      if (!isEditing && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Dismiss popover on outside click/tap
  useEffect(() => {
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
        if (panelMode !== 'closed') {
          onPanelModeChange('closed');
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [panelMode, onPanelModeChange]);

  const queryHits: SearchHit[] = useMemo(() => {
    if (!query.trim()) return [];
    return searchCocktailsRanked(searchIndex, query, 16);
  }, [searchIndex, query]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, panelMode]);

  const handleInputChange = (val: string) => {
    setQuery(val);
    if (val.trim()) {
      onPanelModeChange('query');
    } else if (panelMode === 'query') {
      onPanelModeChange('closed');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (panelMode !== 'closed') {
        onPanelModeChange('closed');
      } else if (query) {
        setQuery('');
      } else {
        inputRef.current?.blur();
      }
      return;
    }
    if (panelMode !== 'query' || queryHits.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => (prev + 1) % queryHits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => (prev - 1 + queryHits.length) % queryHits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = queryHits[highlightIdx] ?? queryHits[0];
      if (target) {
        onSelectCocktail(target.entry.id);
        onPanelModeChange('closed');
      }
    }
  };

  const toggleSpiritPicker = () => {
    onPanelModeChange(panelMode === 'spirits' ? 'closed' : 'spirits');
  };

  const isJapaneseQuery = /[\u3040-\u30ff]/.test(query);
  const showPopover = panelMode !== 'closed';
  const showPlaceholder = query.length === 0;

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        if (dockRef) {
          (dockRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        }
      }}
      className={
        embedded
          ? 'site-header__search is-docked-dock'
          : `home-search-dock${isCompact ? ' is-docked-dock' : ''}`
      }
    >
      <div
        className={`search-pill${isFocused || showPopover ? ' is-focused' : ''}${isCompact ? ' is-compact' : ''}`}
        role="search"
      >
        <span className="search-pill__icon" aria-hidden="true">
          <img src={assetUrl('/kb/brand/Search.svg')} alt="" width={18} height={18} />
        </span>

        <div className="search-pill__input-wrap">
          <input
            ref={inputRef}
            type="text"
            className="search-pill__input"
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={() => {
              setIsFocused(true);
              if (query.trim()) {
                onPanelModeChange('query');
              }
            }}
            onBlur={() => setIsFocused(false)}
            onKeyDown={handleKeyDown}
            aria-label="搜索鸡尾酒名称、别名或原料"
            aria-expanded={showPopover}
            autoComplete="off"
            spellCheck={false}
          />
          {showPlaceholder && (
            <span className="search-pill__placeholder" aria-hidden="true">
              {isCompact ? (
                '搜酒名、别名或原料'
              ) : (
                <>
                  搜酒名、别名或原料
                  <span className="search-pill__placeholder-extra">
                    （金汤力 / Gin &amp; Tonic / 黄瓜）
                  </span>
                </>
              )}
            </span>
          )}
        </div>

        {query.length > 0 ? (
          <button
            type="button"
            className="search-pill__clear"
            aria-label="清空搜索"
            onClick={() => {
              setQuery('');
              onPanelModeChange('closed');
              inputRef.current?.focus();
            }}
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        ) : (
          <kbd className="search-pill__kbd" aria-hidden="true">
            /
          </kbd>
        )}

        <button
          type="button"
          className={`search-pill__spirit-btn${panelMode === 'spirits' ? ' is-active' : ''}`}
          aria-expanded={panelMode === 'spirits'}
          onClick={toggleSpiritPicker}
        >
          按基酒
        </button>
      </div>

      {showPopover && (
        <div className="search-popover" role="region" aria-label="检索与筛选结果">
          {panelMode === 'spirits' && (
            <>
              <div className="search-popover__header">
                <span className="search-popover__header-title">
                  按八大基酒浏览 · 共 {searchIndex.length.toLocaleString('en-US')} 款
                </span>
                <button
                  type="button"
                  className="search-popover__header-action"
                  onClick={() => onPanelModeChange('closed')}
                >
                  收起
                </button>
              </div>
              <div className="spirit-grid">
                {spiritGroups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    className="spirit-chip"
                    data-spirit-id={group.id}
                    onClick={() => {
                      onPanelModeChange('closed');
                      onSelectSpirit(group.id);
                    }}
                  >
                    <span className="spirit-chip__name">{group.label}</span>
                    <span className="spirit-chip__count">{group.count} 款</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {panelMode === 'query' && (
            <>
              <div className="search-popover__header">
                <span className="search-popover__header-title">
                  搜索“{query.trim()}” · 匹配 {queryHits.length}
                  {queryHits.length >= 16 ? '+' : ''} 款
                </span>
                <button
                  type="button"
                  className="search-popover__header-action"
                  onClick={() => onPanelModeChange('closed')}
                >
                  收起
                </button>
              </div>

              {queryHits.length === 0 ? (
                <div className="search-empty">没有找到匹配的鸡尾酒，试试其他酒名、别名或原料</div>
              ) : (
                <div className="search-results-wrap">
                  <ul className="search-results-list" role="listbox">
                    {queryHits.map((hit, idx) => {
                      const { entry } = hit;
                      const full = cocktailMap.get(entry.id);
                      const thumbSrc =
                        full?.thumb ?? assetUrl(`/kb/images/thumb/${entry.id}.webp`);
                      const isHighlighted = idx === highlightIdx;
                      const showAliasBadge =
                        (hit.matchType === 'exact-alias' || hit.matchType === 'alias') &&
                        hit.matchedLabel &&
                        normalizeQuery(hit.matchedLabel) !== normalizeQuery(entry.nameZh);
                      const showIngredientBadge =
                        hit.matchType === 'ingredient' && hit.matchedLabel;

                      return (
                        <li key={entry.id} role="option" aria-selected={isHighlighted}>
                          <button
                            type="button"
                            className={`search-result-row${isHighlighted ? ' is-highlighted' : ''}`}
                            data-cocktail-id={entry.id}
                            onMouseEnter={() => setHighlightIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setExpandOriginFromElement(entry.id, e.currentTarget);
                              onSelectCocktail(entry.id);
                              onPanelModeChange('closed');
                            }}
                          >
                            <img
                              src={thumbSrc}
                              alt=""
                              className="search-result-row__thumb"
                              width={40}
                              height={40}
                              loading="lazy"
                            />

                            <div className="search-result-row__main">
                              <div className="search-result-row__title-line">
                                <span className="search-result-row__zh">
                                  {renderHighlighted(entry.nameZh, query)}
                                </span>
                                <span className="search-result-row__no">{entry.no}</span>
                                {showAliasBadge && (
                                  <span className="search-result-row__badge">
                                    别名 · {renderHighlighted(hit.matchedLabel ?? '', query)}
                                  </span>
                                )}
                                {showIngredientBadge && (
                                  <span className="search-result-row__badge">
                                    含 {renderHighlighted(hit.matchedLabel ?? '', query)}
                                  </span>
                                )}
                              </div>

                              <div className="search-result-row__sub">
                                <span className="search-result-row__en">
                                  {renderHighlighted(entry.nameEn, query)}
                                </span>
                                {entry.nameJa && (
                                  <>
                                    <span>·</span>
                                    <span className="search-result-row__ja">
                                      {isJapaneseQuery ? (
                                        <mark>{entry.nameJa}</mark>
                                      ) : (
                                        entry.nameJa
                                      )}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="search-result-row__spirits">
                              {entry.baseSpirit.slice(0, 1).map((sp) => (
                                <span key={sp} className="search-result-row__spirit-tag">
                                  {sp}
                                </span>
                              ))}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {queryHits.length > 4 && (
                    <div className="search-results-fade" aria-hidden="true" />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
