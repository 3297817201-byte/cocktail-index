import { SiteHeader } from '../components/SiteHeader';
import { PantryIndexSection } from '../components/PantryIndexSection';
import { getBackTarget, navigateBack } from '../lib/router';
import type { Cocktail, IngredientsIndex, SearchIndexEntry } from '../types/kb';

interface IngredientsIndexPageProps {
  cocktails: Cocktail[];
  searchIndex: SearchIndexEntry[];
  ingredientsIndex: IngredientsIndex | null;
  initialMode: 'all' | 'classics' | 'refreshing';
  initialSpirit: string | null;
  initialIngredient: string | null;
  onNavigate: (to: string, opts?: { fromLabel?: string }) => void;
}

export function IngredientsIndexPage({
  cocktails,
  searchIndex,
  ingredientsIndex,
  initialMode,
  initialSpirit,
  initialIngredient,
  onNavigate,
}: IngredientsIndexPageProps) {
  const backTarget = getBackTarget();

  return (
    <div className="index-page page-breathe-enter">
      <SiteHeader activePage="index" />

      <main className="index-main page-container">
        <div className="page-back-row">
          <button
            type="button"
            className="page-back-btn"
            onClick={() => navigateBack('/')}
          >
            ← {backTarget.label}
          </button>
        </div>

        <PantryIndexSection
          cocktails={cocktails}
          searchIndex={searchIndex}
          ingredientsIndex={ingredientsIndex}
          initialMode={initialMode}
          initialSpirit={initialSpirit}
          initialIngredient={initialIngredient}
          onNavigate={onNavigate}
        />
      </main>
    </div>
  );
}
