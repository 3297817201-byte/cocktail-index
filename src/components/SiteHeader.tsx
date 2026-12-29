import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useKbContext } from '../lib/kbContext';
import { navigate, navigateHomeTop, routeHref } from '../lib/router';
import { BrandWordmark } from './BrandWordmark';
import { HomeSearchBar, type SearchPanelMode } from './HomeSearchBar';

interface SiteHeaderProps {
  activePage: 'daily' | 'index' | 'cocktail' | 'glassware' | 'about';
  transparent?: boolean;
}

/**
 * Unified 3-column CSS Grid top header for all subpages on desktop (>=1024px),
 * and clean 2-row compact mobile header (Brand + 首页 + Menu drawer / Full-width Search) on <=900px.
 */
export function SiteHeader({ activePage, transparent = false }: SiteHeaderProps) {
  const { searchIndex, cocktailMap, spiritGroups, onNavigate } = useKbContext();
  const [panelMode, setPanelMode] = useState<SearchPanelMode>('closed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setPanelMode('closed');
  }, [activePage]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleGoHomeTop = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setPanelMode('closed');
    setMobileMenuOpen(false);
    navigateHomeTop();
  };

  const handleNavClick = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setPanelMode('closed');
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <header
      ref={headerRef}
      className={`site-header${transparent ? ' is-transparent' : ''}${mobileMenuOpen ? ' is-menu-open' : ''}`}
    >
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

        <div className="site-header__mobile-actions">
          <a
            href={routeHref('/')}
            className="site-header__mobile-home"
            data-nav-home-mobile="true"
            onClick={handleGoHomeTop}
          >
            首页
          </a>
          <button
            type="button"
            className={`site-header__menu-btn${mobileMenuOpen ? ' is-open' : ''}`}
            aria-label={mobileMenuOpen ? '关闭导航菜单' : '展开导航菜单'}
            aria-expanded={mobileMenuOpen}
            onClick={() => {
              setPanelMode('closed');
              setMobileMenuOpen((v) => !v);
            }}
          >
            {mobileMenuOpen ? <X size={19} strokeWidth={1.6} /> : <Menu size={19} strokeWidth={1.6} />}
          </button>
        </div>

        <HomeSearchBar
          searchIndex={searchIndex}
          cocktailMap={cocktailMap}
          spiritGroups={spiritGroups}
          panelMode={panelMode}
          onPanelModeChange={(mode) => {
            if (mode !== 'closed') setMobileMenuOpen(false);
            setPanelMode(mode);
          }}
          onSelectSpirit={(spiritId) => {
            setPanelMode('closed');
            setMobileMenuOpen(false);
            onNavigate(`/index?spirit=${encodeURIComponent(spiritId)}`);
          }}
          onSelectCocktail={(id) => {
            setPanelMode('closed');
            setMobileMenuOpen(false);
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
            onClick={handleNavClick('/daily')}
          >
            每日推荐
          </a>
          <a
            href={routeHref('/index')}
            className={`site-header__link${activePage === 'index' || activePage === 'cocktail' ? ' is-active' : ''}`}
            onClick={handleNavClick('/index')}
          >
            鸡尾酒图鉴
          </a>
          <a
            href={routeHref('/glassware')}
            className={`site-header__link${activePage === 'glassware' ? ' is-active' : ''}`}
            onClick={handleNavClick('/glassware')}
          >
            杯型图鉴
          </a>
          <a
            href={routeHref('/about')}
            className={`site-header__link${activePage === 'about' ? ' is-active' : ''}`}
            onClick={handleNavClick('/about')}
          >
            关于我们
          </a>
        </nav>
      </div>

      {mobileMenuOpen && (
        <nav className="mobile-nav-drawer" aria-label="移动端快捷导航">
          <a
            href={routeHref('/daily')}
            className={`mobile-nav-drawer__link${activePage === 'daily' ? ' is-active' : ''}`}
            onClick={handleNavClick('/daily')}
          >
            <span>每日推荐</span>
            <span className="mobile-nav-drawer__en">DAILY POUR</span>
          </a>
          <a
            href={routeHref('/index')}
            className={`mobile-nav-drawer__link${activePage === 'index' || activePage === 'cocktail' ? ' is-active' : ''}`}
            onClick={handleNavClick('/index')}
          >
            <span>鸡尾酒图鉴</span>
            <span className="mobile-nav-drawer__en">1,215 INDEX</span>
          </a>
          <a
            href={routeHref('/glassware')}
            className={`mobile-nav-drawer__link${activePage === 'glassware' ? ' is-active' : ''}`}
            onClick={handleNavClick('/glassware')}
          >
            <span>杯型图鉴</span>
            <span className="mobile-nav-drawer__en">21 GLASSWARE</span>
          </a>
          <a
            href={routeHref('/about')}
            className={`mobile-nav-drawer__link${activePage === 'about' ? ' is-active' : ''}`}
            onClick={handleNavClick('/about')}
          >
            <span>关于我们</span>
            <span className="mobile-nav-drawer__en">ABOUT</span>
          </a>
        </nav>
      )}
    </header>
  );
}
