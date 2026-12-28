'use client';

/** Relatórios, Comissões: a conta de cada profissional no período, o detalhe uma a uma e o pagamento. */
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Percent } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import type { ComissoesDaProfissional, ResumoComissoes } from '@shared/comissoes';
import { chaveDiaBRT, rotuloDataBR } from '@shared/periodos';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { Numeros } from './pecas';
import { PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export function AbaComissoes({ carregando, profissionais, resumo, podePagar, pagandoId, onPagar }: {
  carregando: boolean;
  profissionais: ComissoesDaProfissional[];
  resumo: ResumoComissoes;
  podePagar: boolean;
  /** Profissional com o pagamento sendo gravado. */
  pagandoId: string | null;
  onPagar: (profissionalId: string) => void;
}) {
  // Estado de accordion: profissionais com detalhes expandidos
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  function toggleExpandido(id: string) {
    setExpandidos(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  if (!carregando && profissionais.length === 0) return (
    <section className="pc-painel"><Vazio icone={Percent} titulo="Nenhuma comissão gerada no período">Comissões são criadas ao concluir agendamentos.</Vazio></section>
  );

  return (
    <div className="rel-pilha">
      <Numeros carregando={carregando} itens={[
        { rotulo: 'A pagar', valor: fmtBRL(resumo.pendente), tom: resumo.pendente > 0 ? 'rosa' : undefined },
        { rotulo: 'Já pago', valor: fmtBRL(resumo.pago) },
        { rotulo: 'Comissões no período', valor: String(resumo.quantidade) },
      ]}/>
      {carregando ? <PainelRelatorioSkeleton linhas={4}/> : (
        <section className="pc-painel" aria-label="Comissões por profissional">
          <div className="pc-topo"><h2>Por profissional</h2><Link href="/comissoes" className="pc-link">Abrir Comissões<ArrowRight size={16}/></Link></div>
          <div className="rel-com-colunas" aria-hidden><span>Serviços</span><span>Bruto</span><span>Comissão</span><span>Já pago</span><span>A pagar</span></div>
          <ul className="rel-com">
            {profissionais.map(prof => {
              const aberta = expandidos.has(prof.profissionalId);
              const n = (status: 'pendente' | 'pago') => prof.itens.filter(c => c.status === status).length;
              return (
                <li key={prof.profissionalId}>
                  <div className="rel-com-linha">
                    <Retrato nome={prof.nome} tam={40} equipe/>
                    <h3>{prof.nome}</h3>
                    <dl>
                      <div><dt>Serviços</dt><dd>{prof.servicos}</dd></div>
                      <div><dt>Bruto</dt><dd><Secret>{fmtBRL(prof.bruto)}</Secret></dd></div>
                      <div><dt>Comissão</dt><dd><Secret>{fmtBRL(prof.total)}</Secret></dd></div>
                      <div><dt>Já pago</dt><dd><Secret>{fmtBRL(prof.pago)}</Secret>{n('pago') > 0 && <small>{n('pago')}×</small>}</dd></div>
                      <div className={prof.pendente > 0 ? 'falta' : undefined}><dt>A pagar</dt><dd><Secret>{fmtBRL(prof.pendente)}</Secret>{n('pendente') > 0 && <small>{n('pendente')}×</small>}</dd></div>
                    </dl>
                    <div className="rel-com-acoes">
                      {prof.pendente > 0 && podePagar && (
                        <button type="button" className="cmd-botao pequeno cheio" disabled={pagandoId !== null} onClick={() => onPagar(prof.profissionalId)}>
                          {pagandoId === prof.profissionalId ? 'Registrando…' : <span>Pagar <Secret>{fmtBRL(prof.pendente)}</Secret></span>}
                        </button>
                      )}
                      <button id={`detalhar-${prof.profissionalId}`} type="button" data-item className="cmd-botao pequeno" aria-expanded={aberta} aria-controls={`com-${prof.profissionalId}`} onClick={() => toggleExpandido(prof.profissionalId)}>
                        {aberta ? 'Ocultar' : 'Detalhar'}<ChevronDown size={15} className={`transition-transform ${aberta ? 'rotate-180' : ''}`}/>
                      </button>
                    </div>
                  </div>
                  <div id={`com-${prof.profissionalId}`} className="bm-dobra" data-aberta={aberta || undefined} inert={!aberta}>
                    <div>{aberta && <Detalhe prof={prof}/>}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Detalhe({ prof }: { prof: ComissoesDaProfissional }) {
  return (
    <div className="rel-rolo rel-detalhe" tabIndex={0} role="region" aria-label={`Comissões de ${prof.nome}`}>
      <table className="fin-tabela rel-tabela">
        <thead>
          <tr>
            <th scope="col">Data</th><th scope="col" className="texto">Cliente</th><th scope="col" className="texto">Serviço</th>
            <th scope="col">Valor</th><th scope="col">%</th><th scope="col">Comissão</th><th scope="col">Situação</th>
          </tr>
        </thead>
        <tbody>
          {prof.itens.map(c => (
            <tr key={c.id}>
              <td>{rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm))}</td>
              <td className="texto">{c.clienteNome}</td>
              <td className="texto">{c.servicoNome}</td>
              <td>{c.valorAtendimento != null ? <Secret>{fmtBRL(c.valorAtendimento)}</Secret> : '—'}</td>
              <td>{c.percentual}%</td>
              <td><b><Secret>{fmtBRL(c.valorComissao)}</Secret></b></td>
              <td><span className={`pc-selo ${c.status === 'pago' ? 'verde' : 'ambar'}`}>{c.status === 'pago' ? 'Pago' : 'Pendente'}</span></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={5}>Total de {prof.itens.length} {prof.itens.length === 1 ? 'comissão' : 'comissões'}</td><td><b><Secret>{fmtBRL(prof.total)}</Secret></b></td><td/></tr>
        </tfoot>
      </table>
    </div>
  );
}
