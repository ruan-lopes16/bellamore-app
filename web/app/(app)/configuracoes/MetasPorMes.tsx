'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CampoReais } from '@/components/Campos';
import { formatMoeda, maskMoeda } from '@/lib/masks';
import { metasDoAno, type MetasDoMes } from '@shared/metas-mensais';
import { hojeBRT } from '@shared/periodos';

/** Meta de cada mês do ano. Campo vazio segue a meta geral, que aparece apagada no lugar. */
export function MetasPorMes({ metas, geral, mudar }: { metas: MetasDoMes; geral: string; mudar: (metas: MetasDoMes) => void }) {
  const mesAtual = hojeBRT().slice(0, 7);
  const [ano, setAno] = useState(() => Number(mesAtual.slice(0, 4)));
  const meses = metasDoAno(ano, metas, geral);
  const total = meses.reduce((t, m) => t + m.vale, 0);

  return (
    <section className="cf-metas" aria-labelledby="cf-metas-titulo">
      <div className="cf-metas-topo">
        <h3 id="cf-metas-titulo">Meta de cada mês</h3>
        <span className="cf-metas-ano" role="group" aria-label="Ano">
          <button type="button" aria-label="Ano anterior" onClick={() => setAno(a => a - 1)}><ChevronLeft size={18} /></button>
          <b aria-live="polite">{ano}</b>
          <button type="button" aria-label="Próximo ano" onClick={() => setAno(a => a + 1)}><ChevronRight size={18} /></button>
        </span>
      </div>
      <p className="cf-apoio">Preencha só os meses diferentes. Mês vazio usa a meta geral.</p>
      <div className="cf-metas-lista">
        {meses.map(m => (
          <label key={m.mes} className="pc-campo" data-atual={m.mes === mesAtual || undefined}>
            <span>{m.nome}{m.mes === mesAtual && <i>, mês atual</i>}</span>
            <CampoReais valor={m.propria} onChange={v => mudar({ ...metas, [m.mes]: maskMoeda(v) })} placeholder={geral || 'Sem meta'} />
          </label>
        ))}
      </div>
      {total > 0 && <p className="cf-metas-total">Soma de {ano}: <b>R$ {formatMoeda(total)}</b></p>}
    </section>
  );
}
