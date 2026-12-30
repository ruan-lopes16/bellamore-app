'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Deslizante } from '@/components/Campos';
import { formatMoeda, maskComCursor, maskMoeda, parseMoeda } from '@/lib/masks';
import { hojeBRT } from '@shared/periodos';
import { nomeDoMes, type MetasDoMes } from '@shared/metas-mensais';
import { MetasPorMes } from './MetasPorMes';
import { diasAbertosNoMes, type Horarios, type MudarCampos } from './tipos';

const PASSO = 500;

export function SecaoMeta({ meta, metasMes, horarios, mudar: gravar }: { meta: string; metasMes: MetasDoMes | null; horarios: Horarios; mudar: MudarCampos }) {
  const mudar = (metaMensal: string) => gravar({ metaMensal });
  const valor = parseMoeda(meta);
  // A conta por dia é do mês atual: usa a meta dele quando há uma.
  const hoje = hojeBRT();
  const propria = parseMoeda(metasMes?.[hoje.slice(0, 7)] ?? '');
  const doMes = propria || valor;
  // O fim do controle sai da meta de quando a tela abriu: mudar durante o arrasto faria o botão fugir do dedo.
  const [teto] = useState(() => Math.max(50000, Math.ceil((valor * 1.5) / 10000) * 10000));
  const fim = Math.max(teto, Math.ceil(valor / 10000) * 10000);
  const dias = diasAbertosNoMes(horarios, hoje);

  return (
    <>
      <p className="cf-apoio">{metasMes ? 'Meta geral de faturamento bruto: vale em todo mês sem meta própria.' : 'Define a meta de faturamento bruto para o mês.'} Aparece como barra de progresso no Início.</p>
      <label className="cf-valor">
        <span className="sr-only">{metasMes ? 'Meta geral de receita' : 'Meta mensal de receita'}</span>
        <i aria-hidden>R$</i>
        <input value={meta} onChange={e => maskComCursor(e.target, maskMoeda, mudar)} inputMode="decimal" placeholder="0,00" autoComplete="off"/>
      </label>
      <Deslizante valor={valor} min={0} max={fim} passo={PASSO} rotulo="Ajustar a meta" texto={`R$ ${formatMoeda(valor)}`}
        onChange={v => mudar(v ? formatMoeda(v) : '')}/>
      <p className="cf-pontas" aria-hidden><span>R$ 0</span><span>R$ {(fim / 1000).toLocaleString('pt-BR')} mil</span></p>
      <p className="pc-nota marca">
        <CalendarDays size={18} aria-hidden/>
        <span>
          {doMes <= 0
            ? 'Sem meta definida, o Início mostra só o faturamento.'
            : dias > 0
              ? <>{propria > 0 ? `Pela meta de ${nomeDoMes(hoje)}, são` : 'São'} <b>R$ {formatMoeda(Math.round((doMes / dias) * 100) / 100)}</b> por dia aberto, em {dias} {dias === 1 ? 'dia' : 'dias'} deste mês.</>
              : 'Marque os dias em que o estúdio abre, em Horários, para ver a meta por dia.'}
        </span>
      </p>
      {metasMes && <MetasPorMes metas={metasMes} geral={meta} mudar={m => gravar({ metasMes: m })}/>}
    </>
  );
}
