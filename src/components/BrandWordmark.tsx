interface BrandWordmarkProps {
  variant: 'hero' | 'header';
  className?: string;
}

/**
 * Single unified site-wide minimalist sans-serif brand wordmark
 * crafted with Zen Kaku Gothic New (optical tracking 0.24em, weight 400/500, --ink-primary).
 */
export function BrandWordmark({ variant, className }: BrandWordmarkProps) {
  return (
    <span
      className={`brand-wordmark brand-wordmark--${variant}${className ? ` ${className}` : ''}`}
      data-brand-wordmark={variant}
    >
      cocktail index
    </span>
  );
}
