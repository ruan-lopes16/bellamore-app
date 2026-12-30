'use client';

/** Aba "Dinheiro" do Estoque (exige `financeiro.ver`): quanto está parado, quanto foi pago, o que falta e para onde foi. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CircleCheck, PackageSearch } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { Vazio } from '@/components/Vazio';
import { formatarMoeda } from '@shared/moeda';
import { GRUPOS_MOTIVO } from '@shared/estoque-motivos';
import { carregarDinheiroEstoque, type DinheiroEstoque as Dados, type ProdutoEstoque } from '@shared/estoque-consultas';
import { hojeBRT, rotuloDataBR } from '@shared/periodos';
import { Desenho, ErroDeCarga, LinhasCarregando, textoSaldo } from './pecas';

const supabase = createClient();
const A_VISTA = 6;

export function DinheiroEstoque({ empresaId, mes, produtos, valorParado, versao }: {
  empresaId: string;
  /** 'AAAA-MM' escolhido no cabeçalho. */
  mes: string;
  produtos: ProdutoEstoque[];
  /** Valor do estoque a preço de custo; null enquanto carrega ou com erro. */
  valorParado: number | null;
  /** Muda a cada gravação do Estoque: refaz a consulta. */
  versao: number;
}) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const req = useRef(0);

  useEffect(() => {
    const n = ++req.current;
    setDados(null); setErro('');
    carregarDinheiroEstoque(supabase, empresaId, mes)
      .then(d => { if (n === req.current) setDados(d); })
      .catch(e => { if (n === req.current) setErro(e instanceof Error ? e.message : 'Não foi possível carregar o dinheiro do estoque.'); });
  }, [empresaId, mes, versao, tentativa]);

  const hoje = hojeBRT();
  const lucro = dados ? dados.vendas - dados.custoVendido : 0;
  const cartoes: { rotulo: string; valor: number | null; apoio: string; cor?: string }[] = [
    { rotulo: 'Parado em produtos', valor: valorParado, apoio: 'O que tem hoje, a preço de custo' },
    { rotulo: 'Compras pagas', valor: dados?.pagas ?? null, apoio: 'Saiu do caixa neste mês' },
    { rotulo: 'Falta pagar', valor: dados?.aPagar ?? null, apoio: 'Todas as contas de produtos em aberto', cor: dados?.aPagar ? 'ambar' : '' },
    { rotulo: 'Ganho com revenda', valor: dados ? lucro : null, apoio: dados ? `Vendeu ${formatarMoeda(dados.vendas)}, custou ${formatarMoeda(dados.custoVendido)}` : '', cor: lucro > 0 ? 'verde' : '' },
  ];
  const maior = Math.max(1, ...(dados?.motivos.map(m => m.custo) ?? []));
  const parados = produtos.map(p => ({ p, valor: Math.max(p.estoque_atual, 0) * p.preco_custo }))
    .filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);

  return (
    <>
      {erro && <ErroDeCarga tentar={() => setTentativa(t => t + 1)}>{erro}</ErroDeCarga>}
      <div className="pc-numeros">
        {cartoes.map(c => (
          <div key={c.rotulo} className={c.cor}>
            <span>{c.rotulo}</span>
            {c.valor === null ? (erro ? <b>—</b> : <Sk className="my-1 h-6 w-28"/>) : <b><Secret>{formatarMoeda(c.valor)}</Secret></b>}
            <small><Secret>{c.apoio}</Secret></small>
          </div>
        ))}
      </div>

      {!erro && (
        <div className="es-duas">
          <section className="pc-painel" aria-label="Contas de produtos">
            <div className="pc-topo">
              <h2>Contas de produtos a pagar</h2>
              <Link href="/financeiro" className="pc-link">Abrir Financeiro<ArrowRight size={16}/></Link>
            </div>
            {!dados ? <LinhasCarregando n={3}/>
              : dados.proximas.length === 0 ? <Vazio icone={CircleCheck} titulo="Nada a pagar">As compras a prazo aparecem aqui.</Vazio>
              : (
                <ul className="pc-lista">
                  {dados.proximas.slice(0, A_VISTA).map(d => {
                    const atrasada = !!d.vencimento && d.vencimento < hoje;
                    return (
                      <li key={d.id} className="pc-linha">
                        <span className="pc-meio">
                          <b>{d.descricao}{d.parcela && ` (${d.parcela})`}</b>
                          <small className={atrasada ? 'rosa' : ''}>{d.vencimento ? `${atrasada ? 'Venceu' : 'Vence'} em ${rotuloDataBR(d.vencimento)}` : 'Sem vencimento'}</small>
                        </span>
                        <span className="pc-valor"><Secret>{formatarMoeda(d.valor)}</Secret></span>
                      </li>
                    );
                  })}
                </ul>
              )}
            {dados && dados.proximas.length > A_VISTA && <div className="pc-rodape">E mais {dados.proximas.length - A_VISTA} no Financeiro.</div>}
          </section>

          <section className="pc-painel" aria-label="Para onde foi">
            <div className="pc-topo"><h2>Para onde foi, sem ser venda</h2></div>
            {!dados ? <LinhasCarregando n={3}/>
              : dados.motivos.length === 0 ? <Vazio icone={PackageSearch} titulo="Nenhuma saída neste mês">O que for usado, vencer ou sumir aparece aqui.</Vazio>
              : (
                <div className="pc-corpo es-motivo">
                  {GRUPOS_MOTIVO.filter(g => dados.motivos.some(m => m.grupo === g.key)).map(g => {
                    const lista = dados.motivos.filter(m => m.grupo === g.key);
                    return (
                      <section key={g.key} aria-label={g.rotulo}>
                        <h3><span>{g.rotulo}</span><Secret>{formatarMoeda(lista.reduce((s, m) => s + m.custo, 0))}</Secret></h3>
                        <ul className="es-ranking">
                          {lista.map(m => (
                            <li key={m.key}>
                              <span><span>{m.rotulo} <small>({m.saidas})</small></span><Secret>{formatarMoeda(m.custo)}</Secret></span>
                              <i aria-hidden className={g.key === 'perda' ? 'rosa' : ''} style={{ '--parte': `${(m.custo / maior) * 100}%` } as React.CSSProperties}/>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                  <p>A preço de custo. É só para acompanhar: o gasto já entrou no lucro quando a compra foi paga.</p>
                </div>
              )}
          </section>
        </div>
      )}

      {parados.length > 0 && (
        <section className="pc-painel mt-4" aria-label="Onde o dinheiro está parado">
          <div className="pc-topo"><h2>Onde o dinheiro está parado</h2></div>
          <ul className="pc-corpo es-ranking com-desenho">
            {parados.slice(0, A_VISTA).map(({ p, valor }) => (
              <li key={p.id}>
                <Desenho produto={p} tam={36}/>
                <span><span>{p.nome} <small>{textoSaldo(p)}</small></span><Secret>{formatarMoeda(valor)}</Secret></span>
                <i aria-hidden style={{ '--parte': `${(valor / parados[0].valor) * 100}%` } as React.CSSProperties}/>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
