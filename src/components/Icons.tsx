import React from 'react';

interface IconProps {
  className?: string;
}

/** Ultra-sharp high-contrast brand mark — matches public/logo.svg and build/logo.ico */
export const BrandLogo: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="14" fill="#121214" stroke="#3E3E44" strokeWidth="1.5" />
    <path d="M7 13V7H13" stroke="#B4B4BC" strokeWidth="2" strokeLinecap="square" />
    <path d="M57 51V57H51" stroke="#B4B4BC" strokeWidth="2" strokeLinecap="square" />
    <rect x="15.5" y="9" width="33" height="46" rx="3.5" fill="#FAFAFA" />
    <rect x="20" y="14" width="14.5" height="19" rx="1.6" fill="#121214" />
    <rect x="37.5" y="14" width="6.5" height="11.5" rx="1.3" fill="#73737A" />
    <line x1="20" y1="39" x2="44" y2="39" stroke="#82828A" strokeWidth="2" strokeDasharray="4.5 3" />
    <rect x="20" y="44.5" width="20" height="3.6" rx="1.8" fill="#26262A" />
    <rect x="20" y="50" width="12" height="2.5" rx="1.25" fill="#82828A" />
  </svg>
);

/** Crisp geometric Auto-Pack icon (NO stars or sparkles). */
export const AutoPackIcon: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="1.5" />
    <rect x="4" y="4" width="4.5" height="5" rx="0.5" fill="currentColor" fillOpacity="0.18" />
    <rect x="10" y="4" width="2" height="3.2" rx="0.4" />
    <rect x="4" y="10.5" width="8" height="1.5" rx="0.4" />
  </svg>
);

/** Crisp 2-up stacked layout SVG. */
export const Grid2Icon: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2.5" y="2" width="11" height="5.2" rx="0.8" />
    <rect x="2.5" y="8.8" width="11" height="5.2" rx="0.8" />
  </svg>
);

/** Crisp 4-up grid SVG. */
export const Grid4Icon: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2" y="2" width="5.2" height="5.2" rx="0.8" />
    <rect x="8.8" y="2" width="5.2" height="5.2" rx="0.8" />
    <rect x="2" y="8.8" width="5.2" height="5.2" rx="0.8" />
    <rect x="8.8" y="8.8" width="5.2" height="5.2" rx="0.8" />
  </svg>
);

/** Crisp 6-up grid SVG. */
export const Grid6Icon: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2" y="1.8" width="5.2" height="3.2" rx="0.6" />
    <rect x="8.8" y="1.8" width="5.2" height="3.2" rx="0.6" />
    <rect x="2" y="6.4" width="5.2" height="3.2" rx="0.6" />
    <rect x="8.8" y="6.4" width="5.2" height="3.2" rx="0.6" />
    <rect x="2" y="11" width="5.2" height="3.2" rx="0.6" />
    <rect x="8.8" y="11" width="5.2" height="3.2" rx="0.6" />
  </svg>
);

/** Multi-sheet stack SVG. */
export const SeparateSheetsIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2.5" y="4" width="6.5" height="12" rx="1" />
    <rect x="11" y="4" width="6.5" height="12" rx="1" />
  </svg>
);

/** Stacked layers SVG. */
export const LayersModeIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <path d="M10 3L17 7L10 11L3 7L10 3Z" />
    <path d="M3 10.5L10 14.5L17 10.5" />
    <path d="M3 14L10 18L17 14" />
  </svg>
);

/** Auto-pack across sheets SVG. */
export const PackSheetsIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden="true">
    <rect x="2" y="3" width="7" height="14" rx="1" />
    <rect x="3.5" y="4.8" width="4" height="4.5" rx="0.4" fill="currentColor" fillOpacity="0.22" />
    <rect x="3.5" y="10.8" width="4" height="4.5" rx="0.4" fill="currentColor" fillOpacity="0.22" />
    <rect x="11" y="3" width="7" height="14" rx="1" />
    <rect x="12.5" y="4.8" width="4" height="4.5" rx="0.4" fill="currentColor" fillOpacity="0.22" />
  </svg>
);
