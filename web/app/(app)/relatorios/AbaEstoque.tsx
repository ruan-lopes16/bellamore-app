'use client';

/** Relatórios, Estoque: o que saiu no período (vendido e consumido) e o que está parado hoje. */
import Link from 'next/link';
import { ArrowRight, Package, ShoppingBag } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { Desenho, textoSaldo } from '@/app/(app)/estoque/pecas';
import { margemVenda, resumoProdutos } from '@shared/estoque';
import type { ProdutoEstoque } from '@shared/estoque-consultas';
import type { ProdutoVendido, ResumoInsumos } from '@shared/relatorios';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ErroDaAba, Numeros, Ranking } from './pecas';
import { NumerosRelatorioSkeleton, PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export type EstoqueDoPeriodo = { insumos: ResumoInsumos; vendidos: { ranking: ProdutoVendido[]; total: number }; produtos: ProdutoEstoque[] };

const A_VISTA = 10;
const quantidade = (n: number) => String(Number(n.toFixed(2))).replace('.', ',');

export function AbaEstoque({ dados, erro, repetir, podeAbrirEstoque }: {
  dados?: EstoqueDoPeriodo;
  erro?: string;
  repetir: () => void;
  podeAbrirEstoque: boolean;
}) {
  if (erro) return <ErroDaAba oQue="o estoque" erro={erro} repetir={repetir}/>;
  if (!dados) return (
    <div className="rel-pilha">
      <NumerosRelatorioSkeleton n={5}/>
      <div className="es-duas"><PainelRelatorioSkeleton/><PainelRelatorioSkeleton/></div>
    </div>
  );

  const { insumos, vendidos, produtos } = dados;
  const hoje = resumoProdutos(produtos);
  const porId = new Map(produtos.map(p => [p.id, p]));
  const desenho = (id: string, nome: string) => <Desenho produto={porId.get(id) ?? { nome }} tam={36}/>;
  const parado = (p: ProdutoEstoque) => Math.max(p.estoque_atual, 0) * p.preco_custo;
  const parados = produtos.map(p => ({ p, valor: parado(p) })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
  const maisVendido = vendidos.ranking[0]?.valor ?? 0;

  return (
    <div className="rel-pilha">
      <Numeros itens={[
        { rotulo: 'Custo total de insumos', valor: fmtBRL(insumos.custoTotal), apoio: 'usados no período' },
        { rotulo: 'Custo médio por atendimento', valor: insumos.custoMedioPorAtendimento != null ? fmtBRL(insumos.custoMedioPorAtendimento) : '—', apoio: 'só materiais' },
        { rotulo: 'Produtos vendidos', valor: fmtBRL(vendidos.total), apoio: 'no período, com desconto' },
        { rotulo: 'Parado em estoque', valor: fmtBRL(hoje.valorTotal), apoio: 'hoje, a preço de custo' },
        { rotulo: 'Para repor', valor: String(hoje.alertas), apoio: hoje.alertas > 0 ? 'no mínimo ou abaixo' : 'nada em falta', tom: hoje.alertas > 0 ? 'ambar' : undefined },
      ]}/>

      <div className="es-duas">
        <section className="pc-painel" aria-label="Insumos consumidos">
          <div className="pc-topo rel-topo"><h2>Insumos consumidos</h2><span className="fin-apoio">materiais, sem os produtos de venda</span></div>
          {insumos.ranking.length === 0
            ? <Vazio icone={Package} titulo="Nenhum material consumido no período">Os materiais baixados nos atendimentos aparecem aqui.</Vazio>
            : <div className="pc-corpo"><Ranking itens={insumos.ranking.map(e => ({
                chave: e.produtoId, nome: e.nome, apoio: `${quantidade(e.qtd)} ${porId.get(e.produtoId)?.unidade ?? 'un.'}`,
                valor: fmtBRL(e.custo), parte: e.pct, desenho: desenho(e.produtoId, e.nome),
              }))}/></div>}
        </section>
        <section className="pc-painel" aria-label="Produtos mais vendidos">
          <div className="pc-topo"><h2>Produtos mais vendidos</h2></div>
          {vendidos.ranking.length === 0
            ? <Vazio icone={ShoppingBag} titulo="Nenhum produto vendido no período">As vendas avulsas e as da comanda aparecem aqui.</Vazio>
            : <div className="pc-corpo"><Ranking itens={vendidos.ranking.slice(0, A_VISTA).map(v => ({
                chave: v.produtoId, nome: v.nome, apoio: `${quantidade(v.qtd)} un.`, valor: fmtBRL(v.valor),
                parte: maisVendido > 0 ? (v.valor / maisVendido) * 100 : 0, desenho: desenho(v.produtoId, v.nome),
              }))}/></div>}
        </section>
      </div>

      {parados.length > 0 && (
        <section className="pc-painel" aria-label="Custo médio e margem">
          <div className="pc-topo">
            <h2>Custo médio e margem</h2>
            {podeAbrirEstoque && <Link href="/estoque" className="pc-link">Abrir Estoque<ArrowRight size={16}/></Link>}
          </div>
          <div className="rel-rolo" tabIndex={0} role="region" aria-label="Tabela de custo médio e margem">
            <table className="fin-tabela rel-tabela">
              <thead><tr><th scope="col">Produto</th><th scope="col">Em estoque</th><th scope="col">Custo médio</th><th scope="col">Venda</th><th scope="col">Margem</th><th scope="col">Parado</th></tr></thead>
              <tbody>
                {parados.slice(0, A_VISTA).map(({ p, valor }) => {
                  const margem = p.tipo === 'venda' ? margemVenda(p.preco_custo, p.preco_venda) : null;
                  return (
                    <tr key={p.id}>
                      <th scope="row">{p.nome}</th>
                      <td>{textoSaldo(p)}</td>
                      <td><Secret>{fmtBRL(p.preco_custo)}</Secret></td>
                      <td>{p.tipo === 'venda' ? <Secret>{fmtBRL(p.preco_venda)}</Secret> : <span title="Material de uso, não é vendido">—</span>}</td>
                      <td>{margem === null ? '—' : <Secret>{margem}%</Secret>}</td>
                      <td><b><Secret>{fmtBRL(valor)}</Secret></b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {parados.length > A_VISTA && <p className="pc-rodape">E mais {parados.length - A_VISTA} em Estoque.</p>}
        </section>
      )}
    </div>
  );
}
