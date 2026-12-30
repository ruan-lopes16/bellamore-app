'use client';

/**
 * Gaveta "Comprei": vários produtos numa compra só. Grava pela `registrar_compra_estoque` (migration
 * 112), tudo ou nada: entrada no estoque, custo médio e a despesa em "Produtos / Insumos".
 */
import { useRef, useState } from 'react';
import { AlertCircle, Info, Plus, Trash2 } from 'lucide-react';
import { EntradaData } from '@/components/EntradaData';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Gaveta } from '@/components/Gaveta';
import { SearchSelect } from '@/components/SearchSelect';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, rotuloDataBR, somarDias } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { parseValorBR } from '@shared/comanda-fechamento';
import { CATEGORIAS_PRODUTO, formatarQuantidadeBR, parseQuantidadeBR, rotuloUnidade, unidadesParaSeletor } from '@shared/estoque';
import {
  PAGAMENTOS_COMPRA, custoMedioDepois, montarCompra, novoItemCompra, parcelasCompra, totalCompra,
  type FormCompra, type ItemCompraForm, type PagamentoCompra,
} from '@shared/estoque-compra';
import { registrarCompra, type ProdutoEstoque } from '@shared/estoque-consultas';
import { Desenho, textoSaldo } from './pecas';

const supabase = createClient();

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
    <Gaveta titulo="O que você comprou?" apoio="Atualiza o estoque, o custo e o Financeiro de uma vez." rotulo="Registrar compra" aoFechar={fechar} className="es-gaveta">
      <div className="gaveta-form">
        <div className="gaveta-corpo">
          <ul className="es-compra">
            {form.itens.map((i, n) => {
              const p = produtos.find(x => x.id === i.produtoId);
              const entra = parseQuantidadeBR(i.quantidade);
              const depois = p && !i.novo && i.valor.trim() ? custoMedioDepois(p, entra, parseValorBR(i.valor)) : null;
              return (
                <li key={i.chave}>
                  <div className="es-compra-produto">
                    <Desenho produto={i.novo ? { nome: i.nome } : p ?? { nome: '' }} tam={42}/>
                    <div className="min-w-0 flex-1">
                      {i.novo ? (
                        <input value={i.nome} onChange={e => mudarItem(i.chave, { nome: e.target.value })} autoFocus className="pc-entrada"
                          aria-label={`Nome do produto novo ${n + 1}`} placeholder="Nome do produto novo" autoComplete="off"/>
                      ) : (
                        <SearchSelect value={i.produtoId} placeholder="Qual produto?"
                          onChange={v => mudarItem(i.chave, { produtoId: v })}
                          options={produtos.map(x => ({ value: x.id, label: x.nome, sub: textoSaldo(x) }))}/>
                      )}
                    </div>
                    {form.itens.length > 1 && (
                      <button type="button" className="cmd-icone tirar" onClick={() => mudar({ itens: form.itens.filter(x => x.chave !== i.chave) })}
                        aria-label={`Tirar produto ${n + 1} da compra`}><Trash2 size={17}/></button>
                    )}
                  </div>
                  <button type="button" className="pc-link" onClick={() => mudarItem(i.chave, { novo: !i.novo, produtoId: '' })}>
                    {i.novo ? 'Escolher um produto já cadastrado' : 'É um produto novo'}
                  </button>
                  {i.novo && (
                    <div className="es-tripla">
                      <div className="pc-campo">Unidade
                        <SearchSelect value={i.unidade} aria-label="Unidade" onChange={v => mudarItem(i.chave, { unidade: v })}
                          options={unidadesParaSeletor(visiveis, i.unidade).map(u => ({ value: u, label: rotuloUnidade(u) }))}/></div>
                      <div className="pc-campo">Categoria
                        <SearchSelect value={i.categoria} aria-label="Categoria" onChange={v => mudarItem(i.chave, { categoria: v })}
                          options={CATEGORIAS_PRODUTO.map(c => ({ value: c.key, label: c.label }))}/></div>
                      <div className="pc-campo">Para quê
                        <SearchSelect value={i.tipo} aria-label="Para quê" onChange={v => mudarItem(i.chave, { tipo: v as 'material' | 'venda' })}
                          options={[{ value: 'material', label: 'Usar no salão' }, { value: 'venda', label: 'Vender' }]}/></div>
                    </div>
                  )}
                  <div className="pc-dupla">
                    <label className="pc-campo">Quantidade ({i.novo ? i.unidade : p?.unidade ?? 'un'})
                      <input value={i.quantidade} onChange={e => mudarItem(i.chave, { quantidade: e.target.value })}
                        data-foco-inicial={n === 0 && i.produtoId ? true : undefined} inputMode="decimal" placeholder="0" autoComplete="off"/></label>
                    <label className="pc-campo">Quanto pagou no total
                      <input value={i.valor} onChange={e => mudarItem(i.chave, { valor: e.target.value })}
                        inputMode="decimal" placeholder="R$ 0,00" autoComplete="off"/></label>
                  </div>
                  {p && entra > 0 && (
                    <p className="es-efeito" aria-live="polite">
                      <span>Estoque: {formatarQuantidadeBR(p.estoque_atual)} → <b>{formatarQuantidadeBR(p.estoque_atual + entra)} {p.unidade}</b></span>
                      {depois !== null && (
                        <span>Custo de cada {p.unidade}: {p.preco_custo > 0 && p.preco_custo !== depois && `${formatarMoeda(p.preco_custo)} → `}<b>{formatarMoeda(depois)}</b>
                          {p.preco_custo > 0 && p.preco_custo !== depois && p.estoque_atual > 0 && ' (média)'}</span>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" className="cmd-botao" onClick={() => mudar({ itens: [...form.itens, novoItemCompra(`n${seq.current++}`, '', unidadePadrao)] })}>
            <Plus size={17}/>Mais um produto
          </button>

          <div className="pc-dupla">
            <label className="pc-campo">Data da compra
              <EntradaData value={form.data} max={hoje} onChange={e => mudar({ data: e.target.value })}/></label>
            <label className="pc-campo"><span>Onde comprou <i>(opcional)</i></span>
              <input value={form.fornecedor} onChange={e => mudar({ fornecedor: e.target.value })} maxLength={80} placeholder="Loja ou fornecedor"/></label>
          </div>

          {podeLancarDespesa ? (
            <fieldset className="es-campo-grupo">
              <legend>Pagamento</legend>
              <div className="es-opcoes">
                {PAGAMENTOS_COMPRA.map(o => (
                  <button key={o.key} type="button" aria-pressed={form.pagamento === o.key} onClick={() => escolherPagamento(o.key)}>{o.rotulo}</button>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="pc-nota"><Info size={17}/><span>Seu acesso não lança despesas: a compra atualiza só o estoque e o custo. Avise quem cuida do Financeiro.</span></p>
          )}
          {(form.pagamento === 'depois' || form.pagamento === 'parcelado') && (
            <div className="pc-dupla">
              {form.pagamento === 'parcelado' && (
                <label className="pc-campo">Quantas vezes
                  <input value={form.parcelas} onChange={e => mudar({ parcelas: e.target.value.replace(/\D/g, '') })} inputMode="numeric"/></label>
              )}
              <label className="pc-campo">{form.pagamento === 'parcelado' ? '1ª parcela em' : 'Pagar em'}
                <EntradaData value={form.vencimento} min={form.data} onChange={e => mudar({ vencimento: e.target.value })}/></label>
            </div>
          )}
          {podeLancarDespesa && (
            <p className="pc-nota marca"><Info size={17}/><span>
              {PAGAMENTOS_COMPRA.find(o => o.key === form.pagamento)?.ajuda}
              {parcelas.length > 0 && (
                <> São {parcelas.length}x de {formatarMoeda(parcelas[0].valor)}
                  {parcelas[parcelas.length - 1].valor !== parcelas[0].valor && ` (última de ${formatarMoeda(parcelas[parcelas.length - 1].valor)})`}
                  , até {rotuloDataBR(parcelas[parcelas.length - 1].vencimento)}.</>
              )}
            </span></p>
          )}
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>

        <div className="gaveta-pe es-pe">
          <p>Total <b>{formatarMoeda(total)}</b></p>
          <button type="button" className="cmd-botao cheio" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando...' : 'Registrar compra'}</button>
        </div>
      </div>
    </Gaveta>
  );
}
