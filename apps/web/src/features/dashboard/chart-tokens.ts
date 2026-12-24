/**
 * Chart tokens for the dark surface. Same values as the @theme tokens in src/index.css (SVG fills and
 * strokes take hex values, not classes). Status colors come from components/status-colors.ts.
 * Text never uses the series color.
 */
export const CHART = {
  series: '#2bc4e4', // --color-brand: the one hue for single-series charts
  grid: '#2a323c', // --color-border, hairline
  axisText: '#a3adb8', // --color-text-muted
  labelText: '#e8ecef', // --color-text
  surface: '#12161b', // --color-surface (ring around the active dot)
  cursor: 'rgba(163, 173, 184, 0.08)',
} as const;

const numberFormat = new Intl.NumberFormat('es-MX');
export const formatCount = (n: number) => numberFormat.format(n);
