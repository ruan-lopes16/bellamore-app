/**
 * Linha de desempenho do card roxo (Dashboard e Início da profissional): receita acumulada dia a
 * dia do mês exibido (linha cheia + área) contra o mês anterior (tracejada), no mesmo eixo de dias.
 * Escala pelo maior valor das duas séries; ocupa toda a largura do card.
 */
export function LinhaDesempenho({
  atual, anterior, totalDias, rotuloAtual, rotuloAnterior, altura = 70,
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
}) {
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
        aria-label={`Linha de desempenho: receita acumulada em ${rotuloAtual} comparada a ${rotuloAnterior}`}
        style={{ display: 'block', overflow: 'visible' }}>
        {anterior.length > 1 && (
          <path d={caminho(anterior)} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        )}
        {temAtual && (
          <>
            <path d={`${caminho(atual)} L${x(ultimo).toFixed(1)} ${H} L0 ${H} Z`} fill="rgba(139,92,240,0.35)" />
            <path d={caminho(atual)} fill="none" stroke="#C9B3FF" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      <div className="flex items-center gap-4" style={{ marginTop: 6, fontFamily: 'var(--font-sans)', fontSize: 10.5, color: 'rgba(255,255,255,0.65)' }}>
        <span className="inline-flex items-center gap-1.5">
          <span style={{ width: 14, height: 3, borderRadius: 2, background: '#C9B3FF' }} />{rotuloAtual}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span style={{ width: 14, height: 0, borderTop: '2px dashed rgba(255,255,255,0.5)' }} />{rotuloAnterior}
        </span>
      </div>
    </div>
  );
}
