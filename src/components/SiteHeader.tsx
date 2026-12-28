import { useState } from 'react';
import { useKbContext } from '../lib/kbContext';
import { navigate, navigateHomeTop, routeHref } from '../lib/router';
import { BrandWordmark } from './BrandWordmark';
import { HomeSearchBar, type SearchPanelMode } from './HomeSearchBar';

interface SiteHeaderProps {
  activePage: 'daily' | 'index' | 'cocktail' | 'glassware' | 'about';
  transparent?: boolean;
}

/**
 * Unified 3-column CSS Grid top header for all subpages:
 * Left:   Unified minimalist brand wordmark ("cocktail index" -> Home scrollY=0)
 * Center: Docked 1,215 trilingual search pill (zero absolute positioning)
 * Right:  Stable 5-item navigation: 首页 · 每日推荐 · 鸡尾酒图鉴 · 杯型图鉴 · 关于我们
 */
export function SiteHeader({ activePage, transparent = false }: SiteHeaderProps) {
  const { searchIndex, cocktailMap, spiritGroups, onNavigate } = useKbContext();
  const [panelMode, setPanelMode] = useState<SearchPanelMode>('closed');

  const handleGoHomeTop = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setPanelMode('closed');
    navigateHomeTop();
  };

  return (
    <header className={`site-header${transparent ? ' is-transparent' : ''}`}>
      <div className="site-header__inner page-container">
        <a
          href={routeHref('/')}
          className="site-header__brand"
          aria-label="返回首页"
          title="返回首页"
          onClick={handleGoHomeTop}
        >
          <BrandWordmark variant="header" />
        </a>

        <HomeSearchBar
          searchIndex={searchIndex}
          cocktailMap={cocktailMap}
          spiritGroups={spiritGroups}
          panelMode={panelMode}
          onPanelModeChange={setPanelMode}
          onSelectSpirit={(spiritId) => {
            setPanelMode('closed');
            onNavigate(`/index?spirit=${encodeURIComponent(spiritId)}`);
          }}
          onSelectCocktail={(id) => {
            setPanelMode('closed');
            onNavigate(`/cocktail/${encodeURIComponent(id)}`);
          }}
          isCompact
          embedded
        />

        <nav className="site-header__nav" aria-label="全站导航">
          <a
            href={routeHref('/')}
            className="site-header__link"
            data-nav-home="true"
            onClick={handleGoHomeTop}
          >
            首页
          </a>
          <a
            href={routeHref('/daily')}
            className={`site-header__link${activePage === 'daily' ? ' is-active' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              setPanelMode('closed');
              navigate('/daily');
            }}
          >
            每日推荐
          </a>
          <a
            href={routeHref('/index')}
            className={`site-header__link${activePage === 'index' || activePage === 'cocktail' ? ' is-active' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              setPanelMode('closed');
              navigate('/index');
            }}
          >
            鸡尾酒图鉴
          </a>
          <a
            href={routeHref('/glassware')}
            className={`site-header__link${activePage === 'glassware' ? ' is-active' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              setPanelMode('closed');
              navigate('/glassware');
            }}
          >
            杯型图鉴
          </a>
          <a
            href={routeHref('/about')}
            className={`site-header__link${activePage === 'about' ? ' is-active' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              setPanelMode('closed');
              navigate('/about');
            }}
          >
            关于我们
          </a>
        </nav>
      </div>
    </header>
  );
}
