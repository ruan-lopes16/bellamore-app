'use client';

/**
 * Catálogo de pacotes em cartões de bilhete: o que entra, validade, preço (com o avulso ao lado,
 * quando dá para comparar) e "Vender". Editar, desativar e excluir ficam no menu do cartão.
 */
import { MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { Sessoes } from '@/components/Campos';
import { MenuSuspenso } from '@/components/MenuSuspenso';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { rotuloValidade } from '@shared/pacotes';
import type { PacoteCatalogo } from '@shared/pacotes-consultas';
import { precoAvulso, textoItens, type Servico } from './tipos';

export function Catalogo({ pacotes, servicos, vendas, podeGerenciar, podeVender, onEditar, onVender, onAlternar, onExcluir, onCriar }: {
  pacotes: PacoteCatalogo[];
  servicos: Servico[];
  /** Quantas vezes cada pacote foi vendido; null = não deu para carregar. */
  vendas: Map<string, number> | null;
  podeGerenciar: boolean;
  podeVender: boolean;
  onEditar: (p: PacoteCatalogo) => void;
  onVender: (p: PacoteCatalogo) => void;
  onAlternar: (p: PacoteCatalogo) => void;
  onExcluir: (p: PacoteCatalogo) => void;
  /** Cartão tracejado no fim da lista. */
  onCriar?: () => void;
}) {
  return (
    <ul className="pac-grade">
      {pacotes.map(p => {
        const avulso = precoAvulso(p, servicos);
        const vendidos = vendas?.get(p.id) ?? 0;
        const livre = p.controla_sessoes && p.servicos.some(s => s.quantidade == null);
        const semServicos = p.servicos.length === 0;
        return (
          <li key={p.id} className={`pac-cartao${p.ativo ? '' : ' fora'}`}>
            <div className="pac-cima">
              <h2>{podeGerenciar
                ? <button type="button" data-item title="Editar pacote" onClick={() => onEditar(p)}>{p.nome}</button>
                : p.nome}</h2>
              {podeGerenciar && (
                <MenuSuspenso rotulo={`Ações de ${p.nome}`} aria-label={`Mais ações de ${p.nome}`} className="cmd-icone" itens={[
                  { chave: 'editar', rotulo: 'Editar', icone: Pencil, aoEscolher: () => onEditar(p) },
                  { chave: 'ativo', rotulo: p.ativo ? 'Desativar' : 'Reativar', detalhe: p.ativo ? 'Sai da venda; os vendidos continuam valendo' : 'Volta para a venda', icone: Power, aoEscolher: () => onAlternar(p) },
                  { chave: 'excluir', rotulo: 'Excluir', icone: Trash2, perigo: true, aoEscolher: () => onExcluir(p) },
                ]}><MoreHorizontal size={19}/></MenuSuspenso>
              )}
              <p>{textoItens(p.servicos)}</p>
              {!semServicos && <Sessoes total={livre ? null : p.servicos.reduce((s, i) => s + (i.quantidade ?? 1), 0)} usadas={0}/>}
              <small>
                {!p.controla_sessoes ? 'Combo. ' : livre ? 'Sessões ilimitadas. ' : ''}{rotuloValidade(p.validade_dias)}.
                {vendas && ` ${vendidos} ${vendidos === 1 ? 'vendido' : 'vendidos'}.`}
              </small>
            </div>
            <div className="pac-baixo">
              <span>
                <b>{fmtBRL(p.preco)}</b>
                {avulso !== null && avulso - p.preco >= 0.01 && <small><s>{fmtBRL(avulso)}</s> avulso</small>}
              </span>
              {!p.ativo ? (podeGerenciar
                ? <button type="button" className="cmd-botao" onClick={() => onAlternar(p)}>Reativar</button>
                : <span className="pc-selo">Inativo</span>
              ) : podeVender && (
                <button type="button" className="cmd-botao cheio" onClick={() => onVender(p)} disabled={semServicos}
                  title={semServicos ? 'Adicione serviços antes de vender' : undefined} aria-label={semServicos ? undefined : `Vender ${p.nome}`}>
                  {semServicos ? 'Sem serviços' : 'Vender'}
                </button>
              )}
            </div>
          </li>
        );
      })}
      {onCriar && (
        <li className="pac-criar">
          <button type="button" onClick={onCriar}><Plus size={20}/><b>Criar pacote</b><small>Junte sessões ou serviços num preço só</small></button>
        </li>
      )}
    </ul>
  );
}
