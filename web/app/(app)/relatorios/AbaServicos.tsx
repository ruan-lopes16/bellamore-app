'use client';

/** Relatórios, Serviços: o ranking por valor ou por quantidade e a parte de cada categoria. */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Secret } from '@/components/privacy';
import { Sk } from '@/components/Skeleton';
import { pontoNoTema } from '@/lib/cores';
import { resolverCategoriaServico, type CategoriaCustom, type CategoriaResolvida } from '@shared/categorias';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ErroDaAba, Ranking } from './pecas';
import { PainelRelatorioSkeleton } from './RelatoriosSkeleton';

export type ServicoDoPeriodo = { id: string; nome: string; valor: number; qtd: number };
export type CadastroServicos = { servicos: { id: string; categoria: string | null; categoria_id: string | null }[]; customs: CategoriaCustom[] };

export function AbaServicos({ carregando, servicos, bruto, cadastro, notaFechamento }: {
  carregando: boolean;
  servicos: ServicoDoPeriodo[];
  /** Faturamento do período inteiro (com vendas e taxas). */
  bruto: number;
  cadastro: { dados?: CadastroServicos; erro?: string; repetir: () => void };
  notaFechamento: ReactNode;
}) {
  const [ordem, setOrdem] = useState<'valor' | 'qtd'>('valor');
  const total = servicos.reduce((s, x) => s + Math.round(x.valor * 100), 0) / 100;
  const quantos = servicos.reduce((s, x) => s + x.qtd, 0);

  const categoriaDe = useMemo(() => {
    if (!cadastro.dados) return null;
    const { servicos: lista, customs } = cadastro.dados;
    const mapa = new Map(lista.map(s => [s.id, resolverCategoriaServico(s.categoria, s.categoria_id, customs)]));
    const outros = resolverCategoriaServico(null, null, customs);
    return (id: string) => mapa.get(id) ?? outros;
  }, [cadastro.dados]);

  const categorias = useMemo(() => {
    if (!categoriaDe) return [];
    const soma = new Map<string, { c: CategoriaResolvida; valor: number; qtd: number }>();
    for (const s of servicos) {
      const c = categoriaDe(s.id);
      const x = soma.get(c.chave) ?? { c, valor: 0, qtd: 0 };
      x.valor += s.valor; x.qtd += s.qtd;
      soma.set(c.chave, x);
    }
    return [...soma.values()].sort((a, b) => b.valor - a.valor || b.qtd - a.qtd);
  }, [categoriaDe, servicos]);

  if (carregando) return <div className="rel-duas"><PainelRelatorioSkeleton linhas={7}/><PainelRelatorioSkeleton linhas={4}/></div>;
  if (servicos.length === 0) return <section className="pc-painel"><p className="rel-nada">Sem atendimentos concluídos no período</p></section>;

  const porQtd = ordem === 'qtd';
  const lista = porQtd ? [...servicos].sort((a, b) => b.qtd - a.qtd || b.valor - a.valor) : servicos;
  const maior = Math.max(...lista.map(s => (porQtd ? s.qtd : s.valor)), 1);

  return (
    <div className="rel-duas">
      <section className="pc-painel" aria-label="Serviços do período">
        <div className="pc-topo rel-topo">
          <h2>{servicos.length} {servicos.length === 1 ? 'serviço' : 'serviços'}</h2>
          <div className="ag-visao rel-passo" role="group" aria-label="Ordenar">
            <button type="button" aria-pressed={!porQtd} onClick={() => setOrdem('valor')}>Por valor</button>
            <button type="button" aria-pressed={porQtd} onClick={() => setOrdem('qtd')}>Por quantidade</button>
          </div>
        </div>
        <div className="pc-corpo">
          <Ranking key={ordem} numerado itens={lista.map(s => ({
            chave: s.id, nome: s.nome, cor: categoriaDe ? pontoNoTema(categoriaDe(s.id).cor) : undefined,
            parte: ((porQtd ? s.qtd : s.valor) / maior) * 100,
            valor: porQtd ? `${s.qtd} atend.` : fmtBRL(s.valor),
            // Sem atendimento = entrou só como serviço extra da comanda.
            apoio: porQtd ? fmtBRL(s.valor) : s.qtd > 0 ? `${s.qtd} atend., ticket ${fmtBRL(s.valor / s.qtd)}` : 'só como serviço extra',
          }))}/>
        </div>
        <div className="pc-rodape rel-total">
          <span>Total dos serviços<small><Secret>de {fmtBRL(bruto)} faturados no período</Secret></small></span>
          <b><Secret>{fmtBRL(total)}</Secret></b>
        </div>
        {notaFechamento && <div className="pc-corpo">{notaFechamento}</div>}
      </section>

      <section className="pc-painel" aria-label="Por categoria">
        <div className="pc-topo"><h2>Por categoria</h2></div>
        <div className="pc-corpo">
          {cadastro.erro ? <ErroDaAba oQue="as categorias" erro={cadastro.erro} repetir={cadastro.repetir}/>
            : !cadastro.dados ? <Sk className="h-40 w-full rounded-xl"/>
            : <>
              <div className="rel-partes" aria-hidden>
                {categorias.filter(x => x.valor > 0).map(x => <i key={x.c.chave} style={{ flexGrow: x.valor, background: pontoNoTema(x.c.cor) } as CSSProperties}/>)}
              </div>
              <ul className="rel-categorias">
                {categorias.map(x => (
                  <li key={x.c.chave}>
                    <i aria-hidden style={{ background: pontoNoTema(x.c.cor) }}/>
                    <span>{x.c.label}<small>{x.qtd > 0 ? `${x.qtd} de ${quantos} atend.` : 'só como serviço extra'}</small></span>
                    <b><Secret>{fmtBRL(x.valor)}</Secret></b>
                    <small>{total > 0 ? Math.round((x.valor / total) * 100) : 0}%</small>
                  </li>
                ))}
              </ul>
            </>}
        </div>
      </section>
    </div>
  );
}
