'use client';

/**
 * As comissões uma a uma, com busca, filtro e o total de cada grupo. Serve o histórico de uma
 * profissional (gestão) e "Minhas comissões". Agrupa por dia; em trimestre, semestre e ano, por mês.
 */
import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import { Percent, Search } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { filtrarPorBusca } from '@shared/busca';
import {
  FILTROS_COMISSAO, agruparComissoesPorData, filtrarComissoes, resumoComissoes, type ComissaoItem, type FiltroComissao,
} from '@shared/comissoes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { chaveDiaBRT, hojeBRT, horaBRT, rotuloDataBR, rotuloDataHoraBRT, type PeriodoComissao } from '@shared/periodos';

export function HistoricoComissoes({ itens, periodo, campoBusca, icone }: {
  itens: ComissaoItem[];
  periodo: PeriodoComissao;
  campoBusca: RefObject<HTMLInputElement | null>;
  /** Ícone do serviço no lugar da coluna de horário (que passa para a linha de baixo). */
  icone?: (c: ComissaoItem) => ReactNode;
}) {
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  const [busca, setBusca] = useState('');
  const porMes = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';
  const hoje = hojeBRT();

  const grupos = useMemo(() => agruparComissoesPorData(
    filtrarPorBusca(filtrarComissoes(itens, filtro), busca, c => [c.clienteNome, c.servicoNome]), periodo,
  ), [itens, filtro, busca, periodo]);

  /** Dentro de um dia basta a hora; num mês, o dia também. Sem atendimento, vale o dia em que a comissão nasceu. */
  function quando(c: ComissaoItem): string {
    if (!c.dataAtendimento) return porMes ? rotuloDataBR(chaveDiaBRT(c.criadaEm)).slice(0, 5) : '';
    return porMes ? rotuloDataHoraBRT(c.dataAtendimento) : horaBRT(c.dataAtendimento);
  }

  return (
    <section className="pc-painel" aria-label="Comissões uma a uma">
      <div className="cms-ferramentas">
        <div className="ag-busca pc-busca relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
          <input ref={campoBusca} data-busca type="search" value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(''); } }}
            placeholder="Buscar cliente ou serviço" aria-label="Buscar cliente ou serviço" autoComplete="off"
            className="w-full pl-9 pr-3 border border-border bg-surface text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
          <kbd aria-hidden>/</kbd>
        </div>
        <div className="pc-filtros" role="group" aria-label="Situação">
          {FILTROS_COMISSAO.map(f => (
            <button key={f.key} type="button" aria-pressed={filtro === f.key} onClick={() => setFiltro(f.key)}>
              {f.label} <small>{filtrarComissoes(itens, f.key).length}</small>
            </button>
          ))}
        </div>
      </div>

      {grupos.length === 0 ? (
        itens.length === 0 ? (
          <Vazio icone={Percent} titulo="Sem comissões">Nenhuma comissão neste período.</Vazio>
        ) : (
          <Vazio icone={Search} titulo={busca.trim() ? <>Nada encontrado para “{busca.trim()}”</> : 'Nenhuma comissão neste filtro'}>
            Mude o filtro ou a busca.
          </Vazio>
        )
      ) : grupos.map(g => (
        <div key={g.chave}>
          <h3 className="pc-dia cms-dia">
            <span>{g.chave === hoje ? `Hoje, ${g.rotulo.split(', ').pop()}` : g.rotulo}</span>
            <span><Secret>{fmtBRL(resumoComissoes(g.itens).total)}</Secret></span>
          </h3>
          <ul className="pc-lista">
            {g.itens.map(c => (
              <li key={c.id}>
                <div className="pc-linha cms-linha">
                  {icone ? icone(c) : <span className={`cms-hora${porMes ? ' data' : ''}`}>{quando(c)}</span>}
                  <span className="pc-meio">
                    <b>{c.servicoNome}</b>
                    <small>{[icone && quando(c), c.clienteNome].filter(Boolean).join(', ')}</small>
                  </span>
                  <span className="cms-conta"><Secret>{fmtBRL(c.valorServico)}</Secret> × {String(c.percentual).replace('.', ',')}%</span>
                  <span className="cms-ganho">
                    <b><Secret>{fmtBRL(c.valorComissao)}</Secret></b>
                    <span className={`pc-selo ${c.status === 'pago' ? 'verde' : 'ambar'}`}>{c.status === 'pago' ? 'Pago' : 'Pendente'}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
