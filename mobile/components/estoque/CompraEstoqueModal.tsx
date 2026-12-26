/**
 * "Comprei" no app (mesma janela do web, `estoque/CompraModal.tsx`): vários produtos numa compra só,
 * gravada tudo ou nada pela migration 112. Regras em `@shared/estoque-compra`.
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Plus, Trash2, X } from 'lucide-react-native';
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

const mascaraData = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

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

  const rotulo = { fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text2, marginBottom: 6 } as const;
  const campo = {
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, height: 46,
    fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text,
  } as const;
  const link = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto } as const;
  const chip = (key: string, texto: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={key} onPress={onPress} disabled={salvando} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 19, borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primary : C.surface }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{texto}</Text>
    </TouchableOpacity>
  );
  const linhaChips = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={fechar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <TouchableOpacity activeOpacity={1} onPress={fechar} accessibilityLabel="Fechar" style={{ flex: 1, minHeight: 40, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '90%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 20, paddingBottom: 12 }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: C.text }}>O que você comprou?</Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>Atualiza o estoque, o custo e o Financeiro de uma vez.</Text>
            </View>
            <TouchableOpacity onPress={fechar} disabled={salvando} accessibilityLabel="Fechar" style={{ padding: 6 }}><X size={20} color={C.text3} /></TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 16 }}>
            {form.itens.map((i, n) => {
              const p = produtos.find(x => x.id === i.produtoId);
              const depois = p && !i.novo && i.valor.trim() ? custoMedioDepois(p, parseQuantidadeBR(i.quantidade), parseValorBR(i.valor)) : null;
              return (
                <View key={i.chave} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, gap: 12 }}>
                  {i.novo
                    ? <TextInput value={i.nome} onChangeText={v => mudarItem(i.chave, { nome: v })} placeholder="Nome do produto novo" placeholderTextColor={C.text4} style={campo} />
                    : <EscolherProduto produtos={produtos} valor={i.produtoId} desligado={salvando} onEscolher={v => mudarItem(i.chave, { produtoId: v })} />}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <TouchableOpacity onPress={() => mudarItem(i.chave, { novo: !i.novo, produtoId: '' })} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Text style={link}>{i.novo ? 'Escolher um já cadastrado' : 'É um produto novo'}</Text>
                    </TouchableOpacity>
                    {form.itens.length > 1 && (
                      <TouchableOpacity onPress={() => mudar({ itens: form.itens.filter(x => x.chave !== i.chave) })} accessibilityLabel={`Tirar produto ${n + 1} da compra`} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                        <Trash2 size={16} color={C.text3} />
                      </TouchableOpacity>
                    )}
                  </View>
                  {i.novo && (
                    <>
                      <View><Text style={rotulo}>Para quê</Text>
                        <View style={linhaChips}>
                          {chip('material', 'Usar no salão', i.tipo === 'material', () => mudarItem(i.chave, { tipo: 'material' }))}
                          {chip('venda', 'Vender', i.tipo === 'venda', () => mudarItem(i.chave, { tipo: 'venda' }))}
                        </View></View>
                      <View><Text style={rotulo}>Unidade</Text>
                        <View style={linhaChips}>{unidadesParaSeletor(visiveis, i.unidade).map(u => chip(u, u, i.unidade === u, () => mudarItem(i.chave, { unidade: u })))}</View></View>
                      <View><Text style={rotulo}>Categoria</Text>
                        <View style={linhaChips}>{CATEGORIAS_PRODUTO.map(c => chip(c.key, c.label, i.categoria === c.key, () => mudarItem(i.chave, { categoria: c.key })))}</View></View>
                    </>
                  )}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Text style={rotulo}>Quantidade ({i.novo ? i.unidade : p?.unidade ?? 'un'})</Text>
                      <TextInput value={i.quantidade} onChangeText={v => mudarItem(i.chave, { quantidade: v })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={C.text4} accessibilityLabel="Quantidade" style={campo} /></View>
                    <View style={{ flex: 1 }}><Text style={rotulo}>Pagou no total</Text>
                      <TextInput value={i.valor} onChangeText={v => mudarItem(i.chave, { valor: v })} keyboardType="decimal-pad" placeholder="R$ 0,00" placeholderTextColor={C.text4} accessibilityLabel="Quanto pagou no total" style={campo} /></View>
                  </View>
                  {p && depois !== null && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                      Custo de cada {p.unidade}: {p.preco_custo > 0 && p.preco_custo !== depois ? `${formatarMoeda(p.preco_custo)} → ${formatarMoeda(depois)}${p.estoque_atual > 0 ? ' (média)' : ''}` : formatarMoeda(depois)}
                    </Text>
                  )}
                </View>
              );
            })}
            <TouchableOpacity onPress={() => mudar({ itens: [...form.itens, novoItemCompra(`n${seq.current++}`, '', unidades[0])] })} disabled={salvando}
              style={{ flexDirection: 'row', gap: 6, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: C.border, borderRadius: 12 }}>
              <Plus size={15} color={C.primaryTexto} strokeWidth={2.4} /><Text style={link}>Mais um produto</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Text style={rotulo}>Data da compra</Text>
                <TextInput value={form.data} onChangeText={v => mudar({ data: mascaraData(v) })} keyboardType="number-pad" placeholder="DD/MM/AAAA" placeholderTextColor={C.text4} style={campo} /></View>
              <View style={{ flex: 1 }}><Text style={rotulo}>Onde (opcional)</Text>
                <TextInput value={form.fornecedor} onChangeText={v => mudar({ fornecedor: v })} maxLength={80} placeholder="Loja" placeholderTextColor={C.text4} style={campo} /></View>
            </View>

            {podeLancarDespesa ? (
              <View>
                <Text style={rotulo}>Pagamento</Text>
                <View style={linhaChips}>{PAGAMENTOS_COMPRA.map(o => chip(o.key, o.rotulo, form.pagamento === o.key, () => escolherPagamento(o.key)))}</View>
                <Text style={{ marginTop: 8, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>{PAGAMENTOS_COMPRA.find(o => o.key === form.pagamento)?.ajuda}</Text>
              </View>
            ) : (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                Seu acesso não lança despesas: a compra atualiza só o estoque e o custo. Avise quem cuida do Financeiro.
              </Text>
            )}
            {aPrazo && (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {form.pagamento === 'parcelado' && (
                  <View style={{ flex: 1 }}><Text style={rotulo}>Quantas vezes</Text>
                    <TextInput value={form.parcelas} onChangeText={v => mudar({ parcelas: v.replace(/\D/g, '') })} keyboardType="number-pad" style={campo} /></View>
                )}
                <View style={{ flex: 1 }}><Text style={rotulo}>{form.pagamento === 'parcelado' ? '1ª parcela em' : 'Pagar em'}</Text>
                  <TextInput value={form.vencimento} onChangeText={v => mudar({ vencimento: mascaraData(v) })} keyboardType="number-pad" placeholder="DD/MM/AAAA" placeholderTextColor={C.text4} style={campo} /></View>
              </View>
            )}
            {parcelas.length > 0 && (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                {parcelas.length}x de {formatarMoeda(parcelas[0].valor)}
                {parcelas[parcelas.length - 1].valor !== parcelas[0].valor ? ` (última de ${formatarMoeda(parcelas[parcelas.length - 1].valor)})` : ''}
                , até {rotuloDataBR(parcelas[parcelas.length - 1].vencimento)}
              </Text>
            )}
          </ScrollView>

          <View style={{ borderTopWidth: 1, borderTopColor: C.border, padding: 20, paddingBottom: 32, gap: 10 }}>
            {!!erro && <Text accessibilityRole="alert" style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>{erro}</Text>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>Total</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 17, color: C.text }}>{formatarMoeda(total)}</Text>
              </View>
              <TouchableOpacity onPress={salvar} disabled={salvando} style={{ flex: 1, height: 50, borderRadius: 14, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: salvando ? 0.5 : 1 }}>
                {salvando ? <ActivityIndicator color="#fff" /> : <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>Registrar compra</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
