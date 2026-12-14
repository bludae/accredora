/**
 * Chart colours for Recharts. Recharts needs plain colour strings (it cannot
 * read Tailwind classes), so the brand palette from app/globals.css is
 * repeated here. Keep the two in sync.
 */
export const CHART = {
  brand: '#6257D9',
  brandMid: '#8A80E4',
  brandSoft: '#C9C4F3',
  ink: '#151A2D',
  success: '#16826F',
  warning: '#D58A1F',
  danger: '#D14343',
  neutral: '#C3C8D8',
  grid: '#E6E9F2',
  axis: '#DBDFEB',
  tick: '#6B7287',
  cursor: 'rgba(98, 87, 217, 0.06)',
} as const;

/** Distinct, colour-blind-friendlier series colours for clusters/topics. */
export const SERIES_COLORS = [
  '#6257D9', // indigo (brand)
  '#16826F', // teal
  '#D58A1F', // amber
  '#D14343', // red
  '#2F80C8', // blue
  '#B4479B', // magenta
  '#151A2D', // ink
] as const;

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#DBDFEB',
  borderRadius: 10,
  boxShadow: '0 6px 20px -6px rgba(21, 26, 45, 0.18)',
  fontSize: 12,
} as const;
