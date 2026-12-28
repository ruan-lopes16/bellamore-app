/** Valor resumido para gráficos: 18432.5 vira '18,4 mil', 890 vira '890'. O valor inteiro fica no nome acessível. */
export function valorCurto(v: number): string {
  const n = Math.abs(v);
  const sinal = v < 0 && Math.round(n) > 0 ? '−' : '';
  if (n < 999.5) return `${sinal}${Math.round(n)}`;
  const mil = n / 1000;
  return `${sinal}${mil.toFixed(mil >= 99.95 ? 0 : 1).replace(/\.0$/, '').replace('.', ',')} mil`;
}
