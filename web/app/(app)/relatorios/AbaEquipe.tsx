'use client';

/** Relatórios, Equipe: um cartão por profissional, com a parte de cada uma no que a equipe produziu. */
import type { ReactNode } from 'react';
import { Users } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { Sk } from '@/components/Skeleton';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ErroDaAba, nota1 } from './pecas';
import { PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export type PessoaDoPeriodo = { id: string; nome: string; valor: number; qtd: number; comissao: number; perdidos: number };
/** O que só esta aba busca. As chaves são o id da profissional. */
export type ExtraEquipe = {
  fotos: Record<string, string | null>;
  horas: Record<string, number>;
  notas: Record<string, { media: number; qtd: number }>;
};

export function AbaEquipe({ carregando, pessoas, totalComissoes, extra, notaFechamento }: {
  carregando: boolean;
  pessoas: PessoaDoPeriodo[];
  totalComissoes: number;
  extra: { dados?: ExtraEquipe; erro?: string; repetir: () => void };
  notaFechamento: ReactNode;
}) {
  if (carregando) return <div className="rel-equipe"><PainelRelatorioSkeleton linhas={4}/><PainelRelatorioSkeleton linhas={4}/><PainelRelatorioSkeleton linhas={4}/></div>;
  if (pessoas.length === 0) return <section className="pc-painel"><Vazio icone={Users} titulo="Sem dados de equipe no período">Cada atendimento concluído entra no cartão de quem atendeu.</Vazio></section>;

  const total = pessoas.reduce((s, p) => s + p.valor, 0);
  const espera = <Sk className="ml-auto h-3.5 w-14"/>;
  const e = extra.dados;

  return (
    <div className="rel-pilha">
      {extra.erro && <ErroDaAba oQue="as horas e as notas da equipe" erro={extra.erro} repetir={extra.repetir}/>}
      <div className="rel-equipe">
        {pessoas.map((p, i) => {
          const parte = total > 0 ? (p.valor / total) * 100 : 0;
          const nota = e?.notas[p.id];
          return (
            <section key={p.id} className="pc-painel rel-pessoa" aria-label={p.nome} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="rel-pessoa-topo"><Retrato nome={p.nome} src={e?.fotos[p.id]} tam={48} equipe/><h2>{p.nome}</h2></div>
              <div className="rel-pessoa-valor">
                <b><Secret>{fmtBRL(p.valor)}</Secret></b>
                <small>{Math.round(parte)}% do que a equipe produziu</small>
                <span className="rel-trilho" aria-hidden><i style={{ width: `${parte}%` }}/></span>
              </div>
              <dl className="rel-ficha">
                <div><dt>Atendimentos</dt><dd>{p.qtd}</dd></div>
                <div><dt>Ticket médio</dt><dd><Secret>{p.qtd > 0 ? fmtBRL(p.valor / p.qtd) : '—'}</Secret></dd></div>
                <div><dt>Comissão</dt><dd><Secret>{fmtBRL(p.comissao)}</Secret></dd></div>
                <div><dt>Faltas e cancelamentos</dt><dd>{p.perdidos}</dd></div>
                {!extra.erro && <>
                  <div><dt>Horas por dia trabalhado</dt><dd>{!e ? espera : e.horas[p.id] ? `${nota1(e.horas[p.id])} h` : '—'}</dd></div>
                  <div><dt>Nota das clientes</dt><dd>{!e ? espera : nota ? <>{nota1(nota.media)} <small>({nota.qtd})</small></> : 'Sem nota'}</dd></div>
                </>}
              </dl>
            </section>
          );
        })}
      </div>
      {totalComissoes > 0 && (
        <p className="pc-painel rel-total solto"><span>Total de comissões no período</span><b><Secret>{fmtBRL(totalComissoes)}</Secret></b></p>
      )}
      {notaFechamento}
    </div>
  );
}
