'use client';

/** Relatórios, Clientes: quem voltou, quem mais gastou e como está a carteira hoje. */
import Link from 'next/link';
import { ChevronRight, Users } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { ROTULO_FILTRO, type Segmento } from '@shared/clientes-segmentos';
import { DIAS_EM_RISCO, DIAS_NUNCA_ATENDIDA, DIAS_SUMIDA, RECORRENTE_ATENDIMENTOS, VIP_ATENDIMENTOS } from '@shared/clientes-constantes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ErroDaAba, Numeros, Ranking, type Numero } from './pecas';
import { PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export type Carteira = { ativas: number; grupos: Record<Segmento, number> };
export type ClienteDoPeriodo = { id: string; nome: string; valor: number; qtd: number; pct: number };

/** O que cada grupo quer dizer, na ordem em que pede atenção. */
const GRUPOS: { key: Segmento; explica: string; tom?: 'rosa' | 'ambar' }[] = [
  { key: 'recorrente', explica: `${RECORRENTE_ATENDIMENTOS} ou mais visitas, a última há até ${DIAS_EM_RISCO} dias` },
  { key: 'vip', explica: `Gastam mais ou já vieram ${VIP_ATENDIMENTOS} vezes` },
  { key: 'nova', explica: 'Cadastradas neste mês' },
  { key: 'em_risco', explica: `Sem vir há mais de ${DIAS_EM_RISCO} dias`, tom: 'ambar' },
  { key: 'sumida', explica: `Sem vir há mais de ${DIAS_SUMIDA} dias`, tom: 'rosa' },
  { key: 'nunca_atendida', explica: `Cadastradas há ${DIAS_NUNCA_ATENDIDA} dias ou mais, sem nenhuma visita` },
];

export function AbaClientes({ carregando, numeros, clientes, carteira }: {
  carregando: boolean;
  numeros: Numero[];
  clientes: ClienteDoPeriodo[];
  carteira: { dados?: Carteira; erro?: string; repetir: () => void };
}) {
  const c = carteira.dados;
  return (
    <div className="rel-pilha">
      <Numeros itens={numeros} carregando={carregando}/>
      <div className="es-duas">
        {carregando ? <PainelRelatorioSkeleton linhas={6}/> : (
          <section className="pc-painel" aria-label="Clientes que mais gastaram">
            <div className="pc-topo"><h2>Clientes que mais gastaram</h2>{clientes.length > 0 && <span className="fin-apoio">em serviços</span>}</div>
            {clientes.length === 0
              ? <Vazio icone={Users} titulo="Ninguém atendida ainda">Sem atendimentos concluídos no período.</Vazio>
              : <div className="pc-corpo"><Ranking itens={clientes.map(x => ({
                  chave: x.id, nome: x.nome, valor: fmtBRL(x.valor), parte: x.pct, desenho: <Retrato nome={x.nome} tam={36}/>,
                  apoio: `${x.qtd} ${x.qtd === 1 ? 'visita' : 'visitas'}, ticket ${fmtBRL(x.qtd > 0 ? x.valor / x.qtd : 0)}`,
                }))}/></div>}
          </section>
        )}
        <section className="pc-painel" aria-label="Situação da carteira hoje">
          <div className="pc-topo"><h2>Situação da carteira hoje</h2>{c && <span className="fin-apoio">{c.ativas} {c.ativas === 1 ? 'cliente ativa' : 'clientes ativas'}</span>}</div>
          {carteira.erro ? <div className="pc-corpo"><ErroDaAba oQue="a carteira" erro={carteira.erro} repetir={carteira.repetir}/></div>
            : !c ? <div className="pc-corpo"><Sk className="h-72 w-full rounded-xl"/></div>
            : (
              <>
                <ul className="pc-lista rel-carteira">
                  {GRUPOS.map(g => (
                    <li key={g.key}>
                      <Link href={`/clientes?filtro=${g.key === 'nova' ? 'novas' : g.key}`} data-item className={`pc-linha ${g.tom ?? ''}`}>
                        <span className="pc-meio">
                          <b>{ROTULO_FILTRO[g.key]}</b><small>{g.explica}</small>
                          <span className="rel-trilho" aria-hidden><i style={{ width: `${c.ativas > 0 ? (c.grupos[g.key] / c.ativas) * 100 : 0}%` }}/></span>
                        </span>
                        <span className="pc-valor">{c.grupos[g.key]}</span>
                        <ChevronRight size={18} aria-hidden/>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="pc-rodape">A mesma cliente pode estar em mais de um grupo.</p>
              </>
            )}
        </section>
      </div>
    </div>
  );
}
