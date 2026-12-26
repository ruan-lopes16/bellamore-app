'use client';

/** Aba "Dinheiro" do Estoque (exige `financeiro.ver`): quanto está parado, quanto foi pago, o que falta e para onde foi. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { SeletorMes } from '@/components/SeletorMes';
import { formatarMoeda } from '@shared/moeda';
import { GRUPOS_MOTIVO } from '@shared/estoque-motivos';
import { carregarDinheiroEstoque, type DinheiroEstoque as Dados } from '@shared/estoque-consultas';
import { chaveMesBRT, hojeBRT, rotuloDataBR, rotuloMesAno, somarMeses } from '@shared/periodos';

const supabase = createClient();
const PAINEL = 'rounded-[10px] border border-border bg-surface';

export function DinheiroEstoque({ empresaId, valorParado, versao }: {
  empresaId: string;
  /** Valor do estoque a preço de custo; null enquanto carrega ou com erro. */
  valorParado: number | null;
  /** Muda a cada gravação do Estoque: refaz a consulta. */
  versao: number;
}) {
  const [mes, setMes] = useState(() => chaveMesBRT(new Date()));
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
  const cartoes: { rotulo: string; valor: number | null; apoio: string }[] = [
    { rotulo: 'Parado em produtos', valor: valorParado, apoio: 'O que tem hoje, a preço de custo' },
    { rotulo: 'Compras pagas', valor: dados?.pagas ?? null, apoio: 'Saiu do caixa neste mês' },
    { rotulo: 'Falta pagar', valor: dados?.aPagar ?? null, apoio: 'Todas as contas de produtos em aberto' },
    { rotulo: 'Ganho com revenda', valor: dados ? lucro : null, apoio: dados ? `Vendeu ${formatarMoeda(dados.vendas)}, custou ${formatarMoeda(dados.custoVendido)}` : '' },
  ];
  const maior = Math.max(1, ...(dados?.motivos.map(m => m.custo) ?? []));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex">
      <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => setMes(m => somarMeses(m, -1))}
        onSeguinte={mes >= chaveMesBRT(new Date()) ? null : () => setMes(m => somarMeses(m, 1))}/>
      </div>
      {erro && (
        <div role="alert" className="flex items-center gap-3 rounded-[10px] px-4 py-3" style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
          <p className="flex-1 text-[13.5px] font-medium">{erro}</p>
          <button onClick={() => setTentativa(t => t + 1)} className="text-[13px] font-semibold hover:underline whitespace-nowrap">Tentar de novo</button>
        </div>
      )}
      <div className={`${PAINEL} grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`}>
        {cartoes.map(c => (
          <div key={c.rotulo} className="p-4">
            <p className="text-[12.5px] text-text-3">{c.rotulo}</p>
            {c.valor === null
              ? (erro ? <p className="text-[20px] font-semibold text-text-4">—</p> : <Sk className="h-6 w-28 my-1"/>)
              : <p className="text-[20px] font-semibold text-text tabular-nums"><Secret>{formatarMoeda(c.valor)}</Secret></p>}
            <p className="text-[12px] text-text-3"><Secret>{c.apoio}</Secret></p>
          </div>
        ))}
      </div>

      {!erro && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <section aria-label="Para onde foi">
            <h2 className="text-[15px] font-semibold text-text mb-1">Para onde foi, sem ser venda</h2>
            <p className="text-[12.5px] text-text-3 mb-2.5">A preço de custo. É só para acompanhar: o gasto já entrou no lucro quando a compra foi paga.</p>
            {!dados ? <div className={`${PAINEL} p-4 flex flex-col gap-3`}>{[1, 2, 3].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
              : dados.motivos.length === 0 ? <p className={`${PAINEL} px-4 py-5 text-[13.5px] text-text-3`}>Nenhuma saída neste mês.</p>
              : (
                <div className={`${PAINEL} p-4 flex flex-col gap-4`}>
                  {GRUPOS_MOTIVO.filter(g => dados.motivos.some(m => m.grupo === g.key)).map(g => {
                    const lista = dados.motivos.filter(m => m.grupo === g.key);
                    return (
                      <div key={g.key} className="flex flex-col gap-2.5">
                        <p className="flex justify-between text-[13px] font-semibold text-text">
                          <span>{g.rotulo}</span><span className="tabular-nums"><Secret>{formatarMoeda(lista.reduce((s, m) => s + m.custo, 0))}</Secret></span>
                        </p>
                        {lista.map(m => (
                          <div key={m.key}>
                            <p className="flex justify-between gap-3 text-[13px] text-text-2">
                              <span>{m.rotulo} <span className="text-text-3">({m.saidas})</span></span>
                              <span className="tabular-nums"><Secret>{formatarMoeda(m.custo)}</Secret></span>
                            </p>
                            <div className="h-1.5 rounded-full bg-bg mt-1" aria-hidden>
                              <div className="h-full rounded-full" style={{ width: `${(m.custo / maior) * 100}%`, background: g.key === 'perda' ? 'var(--color-rose)' : 'var(--color-primary)' }}/>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
          </section>

          <section aria-label="Contas de produtos">
            <div className="flex items-center justify-between gap-3 mb-2.5">
              <h2 className="text-[15px] font-semibold text-text">Contas de produtos a pagar</h2>
              <Link href="/financeiro" className="text-[13px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>Abrir Financeiro</Link>
            </div>
            {!dados ? <div className={`${PAINEL} p-4 flex flex-col gap-3`}>{[1, 2, 3].map(i => <Sk key={i} className="h-4 w-full"/>)}</div>
              : dados.proximas.length === 0 ? <p className={`${PAINEL} px-4 py-5 text-[13.5px] text-text-3`}>Nada a pagar.</p>
              : (
                <ul className={`${PAINEL} divide-y divide-[var(--color-border-soft)]`}>
                  {dados.proximas.slice(0, 6).map(d => {
                    const atrasada = !!d.vencimento && d.vencimento < hoje;
                    return (
                      <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13.5px] font-medium text-text break-words">{d.descricao}{d.parcela && ` (${d.parcela})`}</span>
                          <span className="block text-[12px]" style={{ color: atrasada ? 'var(--color-rose)' : 'var(--color-ink3)' }}>
                            {d.vencimento ? `${atrasada ? 'Venceu' : 'Vence'} em ${rotuloDataBR(d.vencimento)}` : 'Sem vencimento'}
                          </span>
                        </span>
                        <span className="text-[13.5px] font-semibold tabular-nums whitespace-nowrap"><Secret>{formatarMoeda(d.valor)}</Secret></span>
                      </li>
                    );
                  })}
                  {dados.proximas.length > 6 && <li className="px-4 py-3 text-[12.5px] text-text-3">E mais {dados.proximas.length - 6} no Financeiro.</li>}
                </ul>
              )}
          </section>
        </div>
      )}
    </div>
  );
}
