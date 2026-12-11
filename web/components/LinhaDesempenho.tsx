/**
 * Evolução da receita (Dashboard e Início da profissional): receita acumulada dia a dia do mês
 * exibido (linha cheia + área) contra o mês anterior (tracejada), no mesmo eixo de dias.
 * Escala pelo maior valor das duas séries; ocupa toda a largura do painel.
 *
 * `tema="claro"` é o do painel off-white do Dashboard; `"escuro"` é o do card roxo.
 */
const CORES = {
  escuro: {
    anterior: 'rgba(255,255,255,0.35)', area: 'rgba(139,92,240,0.35)', linha: '#C9B3FF',
    legenda: 'rgba(255,255,255,0.65)', legendaAnterior: 'rgba(255,255,255,0.5)', grade: 'transparent',
  },
  claro: {
    anterior: 'var(--color-ink4)', area: 'rgba(44,23,80,0.07)', linha: 'var(--color-primary)',
    legenda: 'var(--color-ink3)', legendaAnterior: 'var(--color-ink4)', grade: 'var(--color-border-soft)',
  },
} as const;

export function LinhaDesempenho({
  atual, anterior, totalDias, rotuloAtual, rotuloAnterior, altura = 70, tema = 'escuro',
}: {
  /** Acumulado por dia do mês exibido (até hoje no mês atual). */
  atual: number[];
  /** Acumulado por dia do mês anterior (completo). */
  anterior: number[];
  /** Dias do mês exibido (eixo X). */
  totalDias: number;
  rotuloAtual: string;
  rotuloAnterior: string;
  altura?: number;
  tema?: 'escuro' | 'claro';
}) {
  const c = CORES[tema];
  const W = 346, H = altura, PAD = 4;
  const dias = Math.max(totalDias, anterior.length, atual.length, 2);
  const max = Math.max(1, ...atual, ...anterior);
  const x = (i: number) => (i / (dias - 1)) * W;
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2);
  const caminho = (serie: number[]) => serie.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const ultimo = atual.length - 1;
  const temAtual = atual.length > 1;

  return (
    <div style={{ marginTop: 14 }}>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Evolução da receita: acumulado de ${rotuloAtual} comparado a ${rotuloAnterior}`}
        style={{ display: 'block', overflow: 'visible' }}>
        {tema === 'claro' && [0.25, 0.5, 0.75].map(f => (
          <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke={c.grade} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {tema === 'claro' && (
          <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--color-border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
        {anterior.length > 1 && (
          <path d={caminho(anterior)} fill="none" stroke={c.anterior} strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        )}
        {temAtual && (
          <>
            <path d={`${caminho(atual)} L${x(ultimo).toFixed(1)} ${H} L0 ${H} Z`} fill={c.area} />
            <path d={caminho(atual)} fill="none" stroke={c.linha} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      <div className="flex items-center gap-4" style={{ marginTop: 8, fontSize: 12, color: c.legenda }}>
        <span className="inline-flex items-center gap-1.5 capitalize">
          <span style={{ width: 14, height: 3, borderRadius: 2, background: c.linha }} />{rotuloAtual}
        </span>
        <span className="inline-flex items-center gap-1.5 capitalize">
          <span style={{ width: 14, height: 0, borderTop: `2px dashed ${c.legendaAnterior}` }} />{rotuloAnterior}
        </span>
      </div>
    </div>
  );
}
