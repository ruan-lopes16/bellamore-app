'use client';

/**
 * Janela "Comprei": vários produtos numa compra só. Grava pela `registrar_compra_estoque` (migration
 * 112), tudo ou nada: entrada no estoque, custo médio e a despesa em "Produtos / Insumos".
 */
import { ModalTeclado } from '@/components/ModalTeclado';
import { useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { SearchSelect } from '@/components/SearchSelect';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, rotuloDataBR, somarDias } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { parseValorBR } from '@shared/comanda-fechamento';
import { CATEGORIAS_PRODUTO, parseQuantidadeBR, rotuloUnidade, unidadesParaSeletor } from '@shared/estoque';
import {
  PAGAMENTOS_COMPRA, custoMedioDepois, montarCompra, novoItemCompra, parcelasCompra, totalCompra,
  type FormCompra, type ItemCompraForm, type PagamentoCompra,
} from '@shared/estoque-compra';
import { registrarCompra, type ProdutoEstoque } from '@shared/estoque-consultas';

const supabase = createClient();
const inputClass = 'w-full h-10 px-3 rounded-lg border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition';
const labelClass = 'block text-[12.5px] font-medium text-text-2 mb-1.5';

export function CompraModal({ empresaId, produtos, visiveis, iniciais = [], podeLancarDespesa, onClose, onSalvo }: {
  empresaId: string;
  produtos: ProdutoEstoque[];
  /** Unidades visíveis da empresa (null = padrão). */
  visiveis: string[] | null;
  /** Produtos que já entram na lista (ex.: os que precisam de reposição). */
  iniciais?: ProdutoEstoque[];
  /** Sem `despesas.gerenciar` a compra só atualiza o estoque. */
  podeLancarDespesa: boolean;
  onClose: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  useScrollLock();
  const hoje = hojeBRT();
  const unidadePadrao = unidadesParaSeletor(visiveis)[0];
  const seq = useRef(iniciais.length);
  const [form, setForm] = useState<FormCompra>(() => ({
    // O id nasce com a janela: repetir o envio depois de uma queda de rede não duplica a compra.
    id: novoUuid(), empresaId, data: hoje, fornecedor: '', vencimento: '', parcelas: '2',
    pagamento: podeLancarDespesa ? 'pago' : 'registrada',
    itens: iniciais.length > 0
      ? iniciais.map((p, i) => novoItemCompra(String(i), p.id, p.unidade))
      : [novoItemCompra('inicio', '', unidadePadrao)],
  }));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const gravando = useRef(false);

  const mudar = (d: Partial<FormCompra>) => { setErro(''); setForm(f => ({ ...f, ...d })); };
  const mudarItem = (chave: string, d: Partial<ItemCompraForm>) =>
    mudar({ itens: form.itens.map(i => (i.chave === chave ? { ...i, ...d } : i)) });
  const fechar = () => { if (!salvando) onClose(); };

  const total = totalCompra(form.itens);
  const parcelas = form.pagamento === 'parcelado' ? parcelasCompra(total, Number(form.parcelas), form.vencimento) : [];

  function escolherPagamento(pagamento: PagamentoCompra) {
    const aPrazo = pagamento === 'depois' || pagamento === 'parcelado';
    mudar({ pagamento, vencimento: aPrazo && !form.vencimento ? somarDias(form.data || hoje, 30) : form.vencimento });
  }

  async function salvar() {
    if (gravando.current) return;
    const r = montarCompra(form, hoje);
    if (r.erro !== null) { setErro(r.erro); return; }
    gravando.current = true; setSalvando(true); setErro('');
    try {
      const { repetida, valorTotal } = await registrarCompra(supabase, r.payload);
      onSalvo(repetida
        ? `Esta compra já estava registrada (${formatarMoeda(valorTotal)}). Confira em Movimentações.`
        : `Compra registrada: ${formatarMoeda(valorTotal)}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a compra.');
      gravando.current = false; setSalvando(false);
    }
  }

  return (
    <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={fechar}/>
      <ModalTeclado aoFechar={fechar} role="dialog" aria-modal="true" aria-label="Registrar compra"
        className="relative bg-surface rounded-[12px] shadow-xl w-full max-w-xl max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-[17px] font-semibold text-text">O que você comprou?</h2>
            <p className="text-xs text-text-3 mt-0.5">Atualiza o estoque, o custo e o Financeiro de uma vez.</p>
          </div>
          <button onClick={fechar} aria-label="Fechar"
            className="w-8 h-8 rounded-lg hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>

        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          {form.itens.map((i, n) => {
            const p = produtos.find(x => x.id === i.produtoId);
            const depois = p && !i.novo && i.valor.trim() ? custoMedioDepois(p, parseQuantidadeBR(i.quantidade), parseValorBR(i.valor)) : null;
            return (
              <div key={i.chave} className="flex-shrink-0 rounded-[10px] border border-border p-3 flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    {i.novo ? (
                      <input value={i.nome} onChange={e => mudarItem(i.chave, { nome: e.target.value })} autoFocus
                        aria-label={`Nome do produto novo ${n + 1}`} placeholder="Nome do produto novo" className={inputClass}/>
                    ) : (
                      <SearchSelect value={i.produtoId} placeholder="Qual produto?"
                        onChange={v => mudarItem(i.chave, { produtoId: v })}
                        options={produtos.map(x => ({ value: x.id, label: x.nome, sub: x.unidade }))}/>
                    )}
                    <button type="button" onClick={() => mudarItem(i.chave, { novo: !i.novo, produtoId: '' })}
                      className="mt-1.5 text-[12.5px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
                      {i.novo ? 'Escolher um produto já cadastrado' : 'É um produto novo'}
                    </button>
                  </div>
                  {form.itens.length > 1 && (
                    <button type="button" onClick={() => mudar({ itens: form.itens.filter(x => x.chave !== i.chave) })}
                      aria-label={`Tirar produto ${n + 1} da compra`}
                      className="w-10 h-10 flex-shrink-0 rounded-lg border border-border flex items-center justify-center text-text-3 hover:bg-bg transition">
                      <Trash2 size={14}/>
                    </button>
                  )}
                </div>
                {i.novo && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div><label className={labelClass}>Unidade</label>
                      <SearchSelect value={i.unidade} onChange={v => mudarItem(i.chave, { unidade: v })}
                        options={unidadesParaSeletor(visiveis, i.unidade).map(u => ({ value: u, label: rotuloUnidade(u) }))}/></div>
                    <div><label className={labelClass}>Categoria</label>
                      <SearchSelect value={i.categoria} onChange={v => mudarItem(i.chave, { categoria: v })}
                        options={CATEGORIAS_PRODUTO.map(c => ({ value: c.key, label: c.label }))}/></div>
                    <div><label className={labelClass}>Para quê</label>
                      <SearchSelect value={i.tipo} onChange={v => mudarItem(i.chave, { tipo: v as 'material' | 'venda' })}
                        options={[{ value: 'material', label: 'Usar no salão' }, { value: 'venda', label: 'Vender' }]}/></div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <label><span className={labelClass}>Quantidade ({i.novo ? i.unidade : p?.unidade ?? 'un'})</span>
                    <input value={i.quantidade} onChange={e => mudarItem(i.chave, { quantidade: e.target.value })}
                      inputMode="decimal" placeholder="0" className={inputClass}/></label>
                  <label><span className={labelClass}>Quanto pagou no total</span>
                    <input value={i.valor} onChange={e => mudarItem(i.chave, { valor: e.target.value })}
                      inputMode="decimal" placeholder="R$ 0,00" className={inputClass}/></label>
                </div>
                {p && depois !== null && (
                  <p className="text-[12.5px] text-text-3">
                    {p.preco_custo > 0 && p.preco_custo !== depois
                      ? <>Custo de cada {p.unidade}: {formatarMoeda(p.preco_custo)} → <b className="text-text">{formatarMoeda(depois)}</b>{p.estoque_atual > 0 && ' (média)'}</>
                      : <>Custo de cada {p.unidade}: <b className="text-text">{formatarMoeda(depois)}</b></>}
                  </p>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => mudar({ itens: [...form.itens, novoItemCompra(`n${seq.current++}`, '', unidadePadrao)] })}
            className="h-10 flex-shrink-0 rounded-lg border border-dashed border-border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-bg transition"
            style={{ color: 'var(--color-primary)' }}>
            <Plus size={14} strokeWidth={2.4}/> Mais um produto
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label><span className={labelClass}>Data da compra</span>
              <input type="date" value={form.data} max={hoje} onChange={e => mudar({ data: e.target.value })} className={inputClass}/></label>
            <label><span className={labelClass}>Onde comprou (opcional)</span>
              <input value={form.fornecedor} onChange={e => mudar({ fornecedor: e.target.value })} maxLength={80} placeholder="Loja ou fornecedor" className={inputClass}/></label>
          </div>

          {podeLancarDespesa ? (
            <fieldset>
              <legend className={labelClass}>Pagamento</legend>
              <div className="grid grid-cols-2 gap-2">
                {PAGAMENTOS_COMPRA.map(o => {
                  const on = form.pagamento === o.key;
                  return (
                    <button key={o.key} type="button" aria-pressed={on} onClick={() => escolherPagamento(o.key)}
                      className={`min-h-10 px-3 py-2 rounded-lg border text-[13px] font-medium transition ${on ? 'text-white border-transparent' : 'border-border text-text-2 hover:bg-bg'}`}
                      style={on ? { background: 'var(--color-primary)' } : undefined}>{o.rotulo}</button>
                  );
                })}
              </div>
              <p className="text-[12.5px] text-text-3 mt-2">{PAGAMENTOS_COMPRA.find(o => o.key === form.pagamento)?.ajuda}</p>
            </fieldset>
          ) : (
            <p className="text-[12.5px] text-text-3">Seu acesso não lança despesas: a compra atualiza só o estoque e o custo. Avise quem cuida do Financeiro.</p>
          )}
          {(form.pagamento === 'depois' || form.pagamento === 'parcelado') && (
            <div className="grid grid-cols-2 gap-3">
              {form.pagamento === 'parcelado' && (
                <label><span className={labelClass}>Quantas vezes</span>
                  <input value={form.parcelas} onChange={e => mudar({ parcelas: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={inputClass}/></label>
              )}
              <label><span className={labelClass}>{form.pagamento === 'parcelado' ? '1ª parcela em' : 'Pagar em'}</span>
                <input type="date" value={form.vencimento} min={form.data} onChange={e => mudar({ vencimento: e.target.value })} className={inputClass}/></label>
            </div>
          )}
          {parcelas.length > 0 && (
            <p className="text-[12.5px] text-text-3">
              {parcelas.length}x de {formatarMoeda(parcelas[0].valor)}
              {parcelas[parcelas.length - 1].valor !== parcelas[0].valor && ` (última de ${formatarMoeda(parcelas[parcelas.length - 1].valor)})`}
              , até {rotuloDataBR(parcelas[parcelas.length - 1].vencimento)}
            </p>
          )}
        </div>

        <div className="px-5 py-4 border-t border-border">
          {erro && <p role="alert" className="text-red text-sm mb-3">{erro}</p>}
          <div className="flex items-center gap-3">
            <p className="flex-1 text-[13px] text-text-3">Total <b className="block text-[17px] text-text tabular-nums">{formatarMoeda(total)}</b></p>
            <button onClick={salvar} disabled={salvando}
              className="h-11 px-5 rounded-xl text-white text-sm font-bold transition disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
              {salvando ? 'Salvando...' : 'Registrar compra'}
            </button>
          </div>
        </div>
      </ModalTeclado>
    </div>
  );
}
