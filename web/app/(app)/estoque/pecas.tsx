'use client';

/** Peças que as abas e as gavetas do Estoque dividem: desenho, barra de nível e linha de movimento. */
import type { CSSProperties, ReactNode } from 'react';
import { IconeProduto } from '@/components/IconeProduto';
import { Secret } from '@/components/privacy';
import { formatarMoeda } from '@shared/moeda';
import { formatarQuantidadeBR, nivelEstoque, statusEstoque, unidadePedeQtdPorUnidade } from '@shared/estoque';
import { horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
import type { ProdutoComIcone } from '@shared/icone-produto';
import type { MovimentoEstoque, ProdutoEstoque } from '@shared/estoque-consultas';

/** Miniatura do produto (a mesma de Vendas), no tamanho pedido. */
export function Desenho({ produto, tam = 44 }: { produto: ProdutoComIcone; tam?: number }) {
  return <IconeProduto produto={produto} className="embalagem" style={{ '--desenho': `${tam}px` } as CSSProperties}/>;
}

/** Barra do saldo com a marca do mínimo a um terço. Decorativa: o número está sempre escrito ao lado. */
export function Nivel({ atual, minimo }: { atual: number; minimo: number }) {
  const nivel = nivelEstoque(atual, minimo);
  if (nivel === null) return null;
  return (
    <span aria-hidden className={`es-nivel ${statusEstoque(atual, minimo)}`}>
      <i style={{ width: `${Math.max(nivel, atual > 0 ? 3 : 0)}%` }}/>
    </span>
  );
}

/** '12 un', com o total de dentro quando é pacote ou caixa: '3 pct (36 un)'. */
export function textoSaldo(p: Pick<ProdutoEstoque, 'estoque_atual' | 'unidade' | 'qtd_por_unidade'>): string {
  const dentro = unidadePedeQtdPorUnidade(p.unidade) && p.qtd_por_unidade > 1
    ? ` (${Math.round(p.estoque_atual * p.qtd_por_unidade)} un)` : '';
  return `${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}${dentro}`;
}

/** Entrada, saída ou ajuste: desenho, de onde veio e quanto mexeu. */
export function LinhaMovimento({ m, produto, soHora = false, comCusto = false }: {
  m: MovimentoEstoque;
  /** Do cadastro, para usar o ícone escolhido; excluído ou inativo cai no desenho pelo nome. */
  produto?: ProdutoEstoque;
  /** A lista já está separada por dia. */
  soHora?: boolean;
  comCusto?: boolean;
}) {
  const [sinal, classe, nome] = m.tipo === 'entrada' ? ['+', 'entrou', 'Entrada'] : m.tipo === 'ajuste' ? ['=', '', 'Ajuste'] : ['−', 'saiu', 'Saída'];
  const custo = comCusto && m.valor_custo ? m.valor_custo : 0;
  return (
    <li className="pc-linha es-mov">
      <Desenho produto={produto ?? { nome: m.produto?.nome ?? '' }} tam={40}/>
      <span className="pc-meio">
        <b>{m.produto?.nome ?? '—'}</b>
        <small>
          {m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}, {soHora ? horaBRT(m.created_at) : rotuloDataHoraBRT(m.created_at)}
        </small>
      </span>
      {custo > 0 && <small className="es-custo">custo <Secret>{formatarMoeda(custo)}</Secret></small>}
      <span className={`pc-valor ${classe}`}><span className="sr-only">{nome}: </span>{sinal}{formatarQuantidadeBR(m.quantidade)} {m.produto?.unidade ?? ''}</span>
    </li>
  );
}

/** Linhas cinza enquanto a lista carrega. */
export function LinhasCarregando({ n = 4 }: { n?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="pc-linha">
          <span className="sk h-10 w-10 flex-none rounded-xl"/>
          <span className="pc-meio"><span className="sk h-3.5" style={{ width: `${40 + (i * 17) % 32}%` }}/><span className="sk mt-1.5 h-3 w-1/3"/></span>
          <span className="sk h-4 w-14"/>
        </div>
      ))}
    </div>
  );
}

/** Erro de carga com a saída ao lado. */
export function ErroDeCarga({ children, tentar }: { children: ReactNode; tentar: () => void }) {
  return (
    <div role="alert" className="cmd-aviso erro">
      <p className="min-w-0 flex-1">{children}</p>
      <button type="button" className="cmd-botao" onClick={tentar}>Tentar de novo</button>
    </div>
  );
}
