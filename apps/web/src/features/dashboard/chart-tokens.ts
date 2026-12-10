/** Chart tokens for the dark surface (slate-900). Text never uses the series color. */
export const CHART = {
  series: '#22d3ee', // brand-400: the one hue for single-series charts
  grid: '#1e293b', // slate-800, hairline
  axisText: '#94a3b8', // slate-400
  labelText: '#cbd5e1', // slate-300
  cursor: 'rgba(148, 163, 184, 0.08)',
} as const;

const numberFormat = new Intl.NumberFormat('es-MX');
export const formatCount = (n: number) => numberFormat.format(n);
