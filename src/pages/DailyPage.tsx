import { SiteHeader } from '../components/SiteHeader';
import { DailySection } from '../components/DailySection';
import type { Cocktail } from '../types/kb';

interface DailyPageProps {
  cocktails: Cocktail[];
  onNavigate: (
    to: string,
    opts?: { replace?: boolean; scrollTop?: boolean; fromLabel?: string },
  ) => void;
}

export function DailyPage({ cocktails, onNavigate }: DailyPageProps) {
  return (
    <div className="daily-page">
      <SiteHeader activePage="daily" />
      <DailySection cocktails={cocktails} onNavigate={onNavigate} />
    </div>
  );
}
