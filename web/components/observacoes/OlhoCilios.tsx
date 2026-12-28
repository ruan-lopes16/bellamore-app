import { useId } from 'react';
import { CAIXA_OLHO, desenhoDoOlho, ordemDoOlho } from '@shared/olho-cilios';
import type { MapaCilios } from '@shared/observacoes';

export const NOME_DO_OLHO = { d: 'Olho direito', e: 'Olho esquerdo' } as const;

/** Olho visto de frente, com um fio para cada ponto da pálpebra. */
export function OlhoCilios({ mm, lado, curvatura }: { mm: number[]; lado: 'd' | 'e'; curvatura?: string }) {
  const recorte = `olho${useId().replace(/\W/g, '')}`;
  const o = desenhoDoOlho(mm, lado, curvatura);
  return (
    <svg className="olho" viewBox={CAIXA_OLHO} aria-hidden>
      <defs><clipPath id={recorte}><path d={o.contorno} /></clipPath></defs>
      <path className="olho-guias" d={o.guias} />
      <path className="olho-branco" d={o.contorno} />
      <g clipPath={`url(#${recorte})`}>
        <circle className="olho-iris" cx={o.iris} cy={66} r={29} />
        <circle className="olho-pupila" cx={o.iris} cy={66} r={13} />
        <circle className="olho-luz" cx={o.iris + 9} cy={56} r={4.5} />
      </g>
      <path className="olho-palpebra" d={o.palpebra} />
      <path className="olho-fios" d={o.fios} />
    </svg>
  );
}

/** Diz onde fica o canto de fora: muda de lado entre os olhos. */
export function CantosDoOlho({ lado }: { lado: 'd' | 'e' }) {
  return <span className="olho-cantos" aria-hidden><span>{lado === 'd' ? 'fora' : 'dentro'}</span><span>{lado === 'd' ? 'dentro' : 'fora'}</span></span>;
}

/** Mapping só para leitura: os dois olhos, com o que difere entre eles sublinhado. */
export function MapaDosCilios({ mapa, curvatura }: { mapa: MapaCilios; curvatura?: string }) {
  return (
    <div className="mapa-cilios">
      {(['d', 'e'] as const).map(lado => {
        const mm = mapa.iguais ? mapa.d : mapa[lado];
        return (
          <figure key={lado} role="img" aria-label={`${NOME_DO_OLHO[lado]}, de dentro para fora: ${mm.join(', ')} milímetros`}>
            <figcaption>{NOME_DO_OLHO[lado]}</figcaption>
            <OlhoCilios mm={mm} lado={lado} curvatura={curvatura} />
            <div className="mapa-mm">
              {ordemDoOlho(lado).map(i => <b key={i} className={!mapa.iguais && mapa.d[i] !== mapa.e[i] ? 'difere' : undefined}>{mm[i]}</b>)}
            </div>
            <CantosDoOlho lado={lado} />
          </figure>
        );
      })}
    </div>
  );
}
