/**
 * Custom rAF-driven smooth scrolling with graceful easeInOutQuart pacing (~950ms).
 * Immediately yields control if the user interrupts via touch, key, or manual scrollbar drag.
 */

let activeRafId: number | null = null;
let activeTargetY: number | null = null;
let activeDirection: number = 0;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

export function cancelSmoothScroll(): void {
  if (activeRafId !== null) {
    cancelAnimationFrame(activeRafId);
    activeRafId = null;
  }
  activeTargetY = null;
  activeDirection = 0;
}

export function getActiveSmoothScroll(): {
  active: boolean;
  targetY: number | null;
  direction: number;
} {
  return {
    active: activeRafId !== null,
    targetY: activeTargetY,
    direction: activeDirection,
  };
}

export function smoothScrollTo(
  targetY: number,
  durationMs = 960,
  onComplete?: () => void,
): void {
  cancelSmoothScroll();

  const maxScroll = Math.max(
    0,
    document.documentElement.scrollHeight - window.innerHeight,
  );
  const clampedTarget = Math.max(0, Math.min(maxScroll, Math.round(targetY)));
  const startY = window.scrollY;
  const delta = clampedTarget - startY;

  if (Math.abs(delta) < 1 || prefersReducedMotion() || durationMs <= 0) {
    window.scrollTo(0, clampedTarget);
    onComplete?.();
    return;
  }

  activeTargetY = clampedTarget;
  activeDirection = delta > 0 ? 1 : -1;
  const startTime = performance.now();

  const step = (now: number) => {
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / durationMs);
    const eased = easeInOutQuart(t);
    const nextY = startY + delta * eased;
    window.scrollTo(0, nextY);

    if (t < 1) {
      activeRafId = requestAnimationFrame(step);
    } else {
      activeRafId = null;
      activeTargetY = null;
      activeDirection = 0;
      window.scrollTo(0, clampedTarget);
      onComplete?.();
    }
  };

  activeRafId = requestAnimationFrame(step);
}
