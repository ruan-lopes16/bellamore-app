/**
 * "Comprei" no app (mesma janela do web, `estoque/CompraModal.tsx`): vários produtos numa compra só,
 * gravada tudo ou nada pela migration 112. Regras em `@shared/estoque-compra`.
 */
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';
import { Gaveta } from '@/components/Gaveta';
import { Entrada } from '@/components/Formulario';
import { Atalho, Botao, BotaoIcone, Campo, Erro, F, Opcoes, Painel } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import { EscolherProduto } from './EscolherProduto';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, rotuloDataBR, somarDias } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { parseValorBR } from '@shared/comanda-fechamento';
import { CATEGORIAS_PRODUTO, parseQuantidadeBR, unidadesParaSeletor } from '@shared/estoque';
import {
  PAGAMENTOS_COMPRA, custoMedioDepois, dataBRParaIso, montarCompra, novoItemCompra, parcelasCompra, totalCompra,
  type FormCompra, type ItemCompraForm, type PagamentoCompra, type PayloadCompra,
} from '@shared/estoque-compra';
import type { ProdutoEstoque } from '@shared/estoque-consultas';
import { mascararDataBR } from '@shared/comanda-alteracoes';

export function CompraEstoqueModal({ empresaId, produtos, visiveis, iniciais, podeLancarDespesa, onClose, onGravar, onSalvo }: {
  empresaId: string;
  produtos: ProdutoEstoque[];
  visiveis: string[] | null;
  iniciais: ProdutoEstoque[];
  /** Sem `despesas.gerenciar` a compra só atualiza o estoque. */
  podeLancarDespesa: boolean;
  onClose: () => void;
  /** Grava; lança `Error` com a mensagem da tela. */
  onGravar: (payload: PayloadCompra) => Promise<{ repetida: boolean; valorTotal: number }>;
  onSalvo: (mensagem: string) => void;
}) {
  const { C } = useTema();
  const hoje = hojeBRT();
  const unidades = unidadesParaSeletor(visiveis);
  const seq = useRef(0);
  // `data` e `vencimento` ficam como digitados (DD/MM/AAAA) e viram ISO no envio.
  const [form, setForm] = useState<FormCompra>(() => ({
    // O id nasce com a janela: repetir o envio depois de uma queda de rede não duplica a compra.
    id: novoUuid(), empresaId, data: rotuloDataBR(hoje), fornecedor: '', vencimento: '', parcelas: '2',
    pagamento: podeLancarDespesa ? 'pago' : 'registrada',
    itens: iniciais.length > 0 ? iniciais.map((p, i) => novoItemCompra(String(i), p.id, p.unidade)) : [novoItemCompra('inicio', '', unidades[0])],
  }));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const gravandoRef = useRef(false);

  const mudar = (d: Partial<FormCompra>) => { setErro(''); setForm(f => ({ ...f, ...d })); };
  const mudarItem = (chave: string, d: Partial<ItemCompraForm>) => mudar({ itens: form.itens.map(i => (i.chave === chave ? { ...i, ...d } : i)) });
  const fechar = () => { if (!gravandoRef.current) onClose(); };

  const total = totalCompra(form.itens);
  const vencimentoIso = dataBRParaIso(form.vencimento);
  const parcelas = form.pagamento === 'parcelado' ? parcelasCompra(total, Number(form.parcelas), vencimentoIso) : [];
  const aPrazo = form.pagamento === 'depois' || form.pagamento === 'parcelado';

  function escolherPagamento(pagamento: PagamentoCompra) {
    const prazo = pagamento === 'depois' || pagamento === 'parcelado';
    mudar({ pagamento, vencimento: prazo && !form.vencimento ? rotuloDataBR(somarDias(dataBRParaIso(form.data) || hoje, 30)) : form.vencimento });
  }

  async function salvar() {
    if (gravandoRef.current) return;
    const r = montarCompra({ ...form, data: dataBRParaIso(form.data), vencimento: vencimentoIso }, hoje);
    if (r.erro !== null) { setErro(r.erro); return; }
    gravandoRef.current = true; setSalvando(true); setErro('');
    try {
      const { repetida, valorTotal } = await onGravar(r.payload);
      onSalvo(repetida
        ? `Esta compra já estava registrada (${formatarMoeda(valorTotal)}). Confira em Movimentações.`
        : `Compra registrada: ${formatarMoeda(valorTotal)}`);
    } catch (e) {
      gravandoRef.current = false; setSalvando(false);
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a compra.');
    }
  }

  const nota = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;
  return (
    <Gaveta titulo="O que você comprou?" apoio="Atualiza o estoque, o custo e o Financeiro de uma vez." aoFechar={fechar} corpo={{ padding: 16, gap: 16 }}
      pe={
        <>
          {!!erro && <Erro texto={erro} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View>
              <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text3 }}>Total</Text>
              <Text style={{ fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: C.text }}>{formatarMoeda(total)}</Text>
            </View>
            <Botao cheio flex={1} texto={salvando ? 'Registrando…' : 'Registrar compra'} onPress={salvar} disabled={salvando} />
          </View>
        </>
      }>
      {form.itens.map((i, n) => {
        const p = produtos.find(x => x.id === i.produtoId);
        const depois = p && !i.novo && i.valor.trim() ? custoMedioDepois(p, parseQuantidadeBR(i.quantidade), parseValorBR(i.valor)) : null;
        return (
          <Painel key={i.chave} style={{ padding: 14, gap: 14 }}>
            {i.novo
              ? <Entrada titulo="Produto novo" value={i.nome} onChangeText={v => mudarItem(i.chave, { nome: v })} placeholder="Nome do produto novo" />
              : <EscolherProduto produtos={produtos} valor={i.produtoId} desligado={salvando} onEscolher={v => mudarItem(i.chave, { produtoId: v })} />}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: -8 }}>
              <Atalho texto={i.novo ? 'Escolher um já cadastrado' : 'É um produto novo'} onPress={() => mudarItem(i.chave, { novo: !i.novo, produtoId: '' })} />
              {form.itens.length > 1 && (
                <BotaoIcone icone={Trash2} rotulo={`Tirar produto ${n + 1} da compra`} onPress={() => mudar({ itens: form.itens.filter(x => x.chave !== i.chave) })} />
              )}
            </View>
            {i.novo && (
              <>
                <Campo titulo="Para quê">
                  <Opcoes rotulo="Para quê" disabled={salvando} opcoes={[{ valor: 'material', rotulo: 'Usar no salão' }, { valor: 'venda', rotulo: 'Vender' }]}
                    marcada={t => i.tipo === t} aoEscolher={t => mudarItem(i.chave, { tipo: t as ItemCompraForm['tipo'] })} />
                </Campo>
                <Campo titulo="Unidade">
                  <Opcoes rotulo="Unidade" disabled={salvando} opcoes={unidadesParaSeletor(visiveis, i.unidade)} marcada={u => i.unidade === u} aoEscolher={u => mudarItem(i.chave, { unidade: u })} />
                </Campo>
                <Campo titulo="Categoria">
                  <Opcoes rotulo="Categoria" disabled={salvando} opcoes={CATEGORIAS_PRODUTO.map(c => ({ valor: c.key, rotulo: c.label }))} marcada={c => i.categoria === c} aoEscolher={c => mudarItem(i.chave, { categoria: c })} />
                </Campo>
              </>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Entrada flex={1} titulo={`Quantidade (${i.novo ? i.unidade : p?.unidade ?? 'un'})`} value={i.quantidade} onChangeText={v => mudarItem(i.chave, { quantidade: v })} keyboardType="decimal-pad" placeholder="0" />
              <Entrada flex={1} titulo="Pagou no total" value={i.valor} onChangeText={v => mudarItem(i.chave, { valor: v })} keyboardType="decimal-pad" placeholder="R$ 0,00" />
            </View>
            {p && depois !== null && (
              <Text style={nota}>
                Custo de cada {p.unidade}: {p.preco_custo > 0 && p.preco_custo !== depois ? `${formatarMoeda(p.preco_custo)} → ${formatarMoeda(depois)}${p.estoque_atual > 0 ? ' (média)' : ''}` : formatarMoeda(depois)}
              </Text>
            )}
          </Painel>
        );
      })}
      <Botao icone={Plus} texto="Mais um produto" disabled={salvando} onPress={() => mudar({ itens: [...form.itens, novoItemCompra(`n${seq.current++}`, '', unidades[0])] })} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Entrada flex={1} titulo="Data da compra" value={form.data} onChangeText={v => mudar({ data: mascararDataBR(v) })} keyboardType="number-pad" placeholder="DD/MM/AAAA" />
        <Entrada flex={1} titulo="Onde (opcional)" value={form.fornecedor} onChangeText={v => mudar({ fornecedor: v })} maxLength={80} placeholder="Loja" />
      </View>

      {podeLancarDespesa ? (
        <Campo titulo="Pagamento">
          <Opcoes rotulo="Pagamento" disabled={salvando} opcoes={PAGAMENTOS_COMPRA.map(o => ({ valor: o.key, rotulo: o.rotulo }))} marcada={o => form.pagamento === o} aoEscolher={o => escolherPagamento(o as PagamentoCompra)} />
          <Text style={nota}>{PAGAMENTOS_COMPRA.find(o => o.key === form.pagamento)?.ajuda}</Text>
        </Campo>
      ) : (
        <Text style={nota}>
          Seu acesso não lança despesas: a compra atualiza só o estoque e o custo. Avise quem cuida do Financeiro.
        </Text>
      )}
      {aPrazo && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {form.pagamento === 'parcelado' && (
            <Entrada flex={1} titulo="Quantas vezes" value={form.parcelas} onChangeText={v => mudar({ parcelas: v.replace(/\D/g, '') })} keyboardType="number-pad" />
          )}
          <Entrada flex={1} titulo={form.pagamento === 'parcelado' ? '1ª parcela em' : 'Pagar em'} value={form.vencimento} onChangeText={v => mudar({ vencimento: mascararDataBR(v) })} keyboardType="number-pad" placeholder="DD/MM/AAAA" />
        </View>
      )}
      {parcelas.length > 0 && (
        <Text style={nota}>
          {parcelas.length}x de {formatarMoeda(parcelas[0].valor)}
          {parcelas[parcelas.length - 1].valor !== parcelas[0].valor ? ` (última de ${formatarMoeda(parcelas[parcelas.length - 1].valor)})` : ''}
          , até {rotuloDataBR(parcelas[parcelas.length - 1].vencimento)}
        </Text>
      )}
    </Gaveta>
  );
}
