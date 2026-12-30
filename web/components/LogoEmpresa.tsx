/**
 * Logo do estúdio no topo do Dashboard / Início (padrão do dono, 2026-12): a logo enviada em
 * Configurações; sem logo, as iniciais do nome sobre o roxo da marca.
 */
export function LogoEmpresa({ nome, logoUrl, tamanho = 40 }: { nome: string; logoUrl: string | null; tamanho?: number }) {
  const iniciais = nome.trim().split(/\s+/).slice(0, 2).map(p => p[0] ?? '').join('').toUpperCase() || 'B';
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" width={tamanho} height={tamanho}
          style={{ width: tamanho, height: tamanho, borderRadius: 12, objectFit: 'cover', flexShrink: 0, background: 'var(--color-surface)', border: '1px solid var(--color-border-soft)' }} />
      ) : (
        <span aria-hidden className="flex items-center justify-center"
          style={{ width: tamanho, height: tamanho, borderRadius: 12, background: 'var(--color-primary)', color: 'var(--color-on-solid)', fontFamily: 'var(--font-sans)', fontSize: Math.round(tamanho * 0.4), fontWeight: 700, flexShrink: 0 }}>
          {iniciais}
        </span>
      )}
      <p className="bm-faixa-titulo break-words" style={{ fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 700 }}>{nome}</p>
    </div>
  );
}
