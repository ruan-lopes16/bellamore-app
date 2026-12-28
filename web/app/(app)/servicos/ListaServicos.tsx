'use client';

/**
 * Lista dos serviços, uma faixa por categoria. A linha abre a edição; o interruptor deixa o serviço
 * disponível (ou não) para agendar sem abrir nada. Sem `servicos.gerenciar`, a lista só informa.
 */
import { Fragment } from 'react';
import { Interruptor } from '@/components/Campos';
import { pontoNoTema } from '@/lib/cores';
import type { CategoriaResolvida } from '@shared/categorias';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { margemServico, type Servico } from './tipos';

export type LinhaDeServico = { s: Servico; cat: CategoriaResolvida };

export function ListaServicos({ linhas, podeGerenciar, onAbrir, onAlternar }: {
  /** Já filtradas e na ordem das categorias. */
  linhas: LinhaDeServico[];
  podeGerenciar: boolean;
  onAbrir: (s: Servico) => void;
  onAlternar: (s: Servico) => void;
}) {
  const grupos: { cat: CategoriaResolvida; servicos: Servico[] }[] = [];
  for (const { s, cat } of linhas) {
    const atual = grupos.at(-1);
    if (atual?.cat.chave === cat.chave) atual.servicos.push(s);
    else grupos.push({ cat, servicos: [s] });
  }
  return (
    <section className="pc-painel cat-lista">
      {grupos.map(({ cat, servicos }) => (
        <Fragment key={cat.chave}>
          <h2 className="cat-grupo">
            <i style={{ background: pontoNoTema(cat.cor) }} aria-hidden/>{cat.label}
            <span className="sr-only">, {servicos.length} {servicos.length === 1 ? 'serviço' : 'serviços'}</span>
          </h2>
          <ul>
            {servicos.map(s => <Linha key={s.id} servico={s} podeGerenciar={podeGerenciar} onAbrir={onAbrir} onAlternar={onAlternar}/>)}
          </ul>
        </Fragment>
      ))}
    </section>
  );
}

function Linha({ servico: s, podeGerenciar, onAbrir, onAlternar }: {
  servico: Servico;
  podeGerenciar: boolean;
  onAbrir: (s: Servico) => void;
  onAlternar: (s: Servico) => void;
}) {
  const margem = margemServico(s);
  return (
    <li className={`cat-linha${podeGerenciar ? ' abre' : ''}${s.ativo ? '' : ' inativo'}`}>
      <span className="cat-nome">
        {podeGerenciar
          ? <button type="button" data-item title="Editar serviço" onClick={() => onAbrir(s)}><span className="sr-only">Editar serviço </span>{s.nome}</button>
          : <b>{s.nome}</b>}
        {s.descricao && <small>{s.descricao}</small>}
      </span>
      <span className="cat-duracao">{formatarDuracao(s.duracao_minutos)}</span>
      <span className="cat-margem" title={margem === null ? 'Informe o custo do serviço para ver a margem' : `Custo de insumos: ${fmtBRL(s.custo)}`}>
        {margem === null ? <small>sem custo informado</small> : <>
          <span aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, margem))}%` }}/></span>
          <small>margem {margem}%<em>custo {fmtBRL(s.custo)}</em></small>
        </>}
      </span>
      <b className="cat-preco">{fmtBRL(s.preco)}</b>
      {podeGerenciar
        ? <Interruptor ligado={s.ativo} onChange={() => onAlternar(s)} rotulo={`${s.nome} disponível para agendar`} dica={s.ativo ? 'Desativar' : 'Ativar'}/>
        : !s.ativo && <span className="pc-selo">Inativo</span>}
    </li>
  );
}
