'use client';

/** Relatórios, Avaliações: a nota do estúdio, como ela se divide e o que as clientes disseram. */
import { useState } from 'react';
import { Star } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { Vazio } from '@/components/Vazio';
import type { AvaliacaoRow, ResumoAvaliacoes } from '@shared/relatorios';
import { chaveDiaBRT, rotuloDataBR } from '@shared/periodos';
import { ErroDaAba, Estrelas, nota1 } from './pecas';
import { PainelRelatorioSkeleton } from './RelatoriosSkeleton';

const PASSO = 20;

export function AbaAvaliacoes({ avaliacoes, resumo, erro, repetir }: {
  avaliacoes?: AvaliacaoRow[];
  resumo: ResumoAvaliacoes;
  erro?: string;
  repetir: () => void;
}) {
  const [limite, setLimite] = useState(PASSO);
  if (erro) return <ErroDaAba oQue="as avaliações" erro={erro} repetir={repetir}/>;
  if (!avaliacoes) return <div className="rel-duas"><PainelRelatorioSkeleton linhas={6}/><PainelRelatorioSkeleton linhas={5}/></div>;
  if (resumo.notaMedia === null) return (
    <section className="pc-painel"><Vazio icone={Star} titulo="Nenhuma avaliação registrada neste período">As avaliações são coletadas ao marcar um atendimento como concluído na Agenda.</Vazio></section>
  );

  const quantas = (n: number) => avaliacoes.filter(a => a.nota === n).length;
  return (
    <div className="rel-duas rel-aval">
      <section className="pc-painel" aria-label="Avaliações recentes">
        <div className="pc-topo"><h2>Avaliações recentes</h2></div>
        <ul className="rel-falas">
          {avaliacoes.slice(0, limite).map((av, i) => (
            <li key={`${av.created_at}-${i}`}>
              <Retrato nome={av.cliente?.nome ?? '—'} tam={40}/>
              <div>
                <p><b>{av.cliente?.nome ?? '—'}</b><Estrelas nota={av.nota}/></p>
                {av.comentario && <blockquote>{av.comentario}</blockquote>}
                <small>{av.profissional?.user?.nome ? `Com ${av.profissional.user.nome}, em ` : 'Em '}{rotuloDataBR(chaveDiaBRT(av.created_at))}</small>
              </div>
            </li>
          ))}
        </ul>
        {avaliacoes.length > limite && (
          <div className="pc-rodape"><span>Mostrando {limite} de {avaliacoes.length}</span><button type="button" className="pc-link" onClick={() => setLimite(l => l + PASSO)}>Ver mais</button></div>
        )}
      </section>

      <div className="rel-pilha">
        <section className="pc-painel" aria-label="Nota do estúdio">
          <div className="pc-topo"><h2>Nota média</h2></div>
          <div className="pc-corpo rel-nota">
            <p><b>{nota1(resumo.notaMedia)}</b><span><Estrelas nota={Math.round(resumo.notaMedia)} tam={20}/><small>{resumo.total} {resumo.total === 1 ? 'avaliação' : 'avaliações'}</small></span></p>
            <ul>
              {[5, 4, 3, 2, 1].map(n => (
                <li key={n}><span>{n}<Star size={12} aria-hidden/><span className="sr-only">estrelas</span></span><span className="rel-trilho" aria-hidden><i style={{ width: `${(quantas(n) / resumo.total) * 100}%` }}/></span><small>{quantas(n)}</small></li>
              ))}
            </ul>
          </div>
          <p className="pc-rodape"><span>Com nota 5</span><b>{resumo.comNota5}{resumo.pctNota5 != null && <small> ({resumo.pctNota5}% das avaliações)</small>}</b></p>
        </section>
        <section className="pc-painel" aria-label="Nota média por profissional">
          <div className="pc-topo"><h2>Nota média por profissional</h2><span className="fin-apoio">{resumo.ranking.length} {resumo.ranking.length === 1 ? 'avaliada' : 'avaliadas'}</span></div>
          <ol className="pc-lista">
            {resumo.ranking.map((p, i) => (
              <li key={`${p.nome}-${i}`}>
                <div className="pc-linha rel-nota-linha">
                  <Retrato nome={p.nome} tam={36} equipe/>
                  <span className="pc-meio"><b>{p.nome}</b><small>{p.qtd} {p.qtd === 1 ? 'nota' : 'notas'}</small></span>
                  <Estrelas nota={Math.round(p.media)}/>
                  <b>{nota1(p.media)}</b>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
