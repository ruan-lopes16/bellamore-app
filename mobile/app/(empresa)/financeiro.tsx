import { useState, useCallback, useEffect, type ReactNode } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { format } from 'date-fns';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban, Banknote, CalendarDays, CheckCircle2, ChevronDown, CreditCard, Landmark, Pencil, PieChart, Plus, Receipt, Repeat, Search,
  ShieldCheck, Trash2, Undo2, Wallet,
} from 'lucide-react-native';

import { useFinanceiro, type DespesaItem } from '@/hooks/useFinanceiro';
import { supabase } from '@/lib/supabase';
import { usePermissoes } from '@/lib/permissions';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';
import type { PagamentoMetodo, TaxaCancelamento, TaxaReserva } from '@/types';
import { BarraBusca } from '@/components/BarraBusca';
import { BotaoExportar } from '@/components/BotaoExportar';
import { AbasFaixa, BotaoCriar, CabecalhoTela, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { CalendarioMesFinanceiro } from '@/components/CalendarioMesFinanceiro';
import { SkLista, SkNumeros } from '@/components/Esqueleto';
import { Alternar, Entrada } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import {
  AcaoDaLinha, AcoesDaLinha, Atalho, Botao, Campo, Erro, F, Linha, Numeros, Opcoes, Painel, QuadroIcone, Selo, TituloPainel, Vazio, type Tom,
} from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { Toque } from '@/components/Toque';
import { VisaoGeralFinanceiro } from '@/components/VisaoGeralFinanceiro';
import { Cascata } from '@/components/financeiro/Cascata';
import { FormasPagamento, infoMetodo } from '@/components/financeiro/FormasPagamento';
import { SeisMeses } from '@/components/financeiro/SeisMeses';
import { METODOS_PAGAMENTO } from '@/components/comanda/PagamentosEditor';
import { filtrarPorBusca } from '@shared/busca';
import { linhasDemonstrativo } from '@shared/demonstrativo-financeiro';
import {
  buildDespesaPagamentoUpdate, calcularParcelaDerivada, calcularRecorrenciaAtePorParcelas, chaveDespesa, clampParcelaAtual,
  diasParaVencimento, dividirValorCompra, formatValorMonetarioInput, parseValorMonetario, planejarExclusaoRecorrencia,
  progressoVencimento, textoLancamentoRecorrentes, textoRecorrentesPendentes, type OcorrenciaHistorico,
} from '@shared/despesas';
import { carregarSerieRecorrente, excluirRecorrencia } from '@shared/despesas-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { definicaoDespesas } from '@shared/exportacao/financeiro';
import { variacaoPercentual } from '@shared/kpis-financeiros';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, rotuloMesAno, somarMeses } from '@shared/periodos';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import {
  montarDevolucaoInsert, saldoEmprestimo, somaDevolucoesPorRetirada, statusParcela, type MetodoPagamentoRetirada, type RetiradaSociaRow,
} from '@shared/retiradas-socia';
import { carregarSaldoEmAberto } from '@shared/saldo-cliente-consultas';
import { colunaCobrarTaxaExiste } from '@shared/taxas-atendimento';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';

// ── Constantes ───────────────────────────────────────────────

const CATEGORIAS_MOBILE = [
  'Aluguel', 'Energia', 'Água', 'Internet',
  'Produtos / Insumos', 'Manutenção', 'Marketing', 'Contabilidade', 'Outros',
];

const PERIODICIDADES_MOBILE = [
  { key: 'semanal', label: 'Semanal' },
  { key: 'mensal', label: 'Mensal' },
  { key: 'trimestral', label: 'Trimestral' },
  { key: 'semestral', label: 'Semestral' },
  { key: 'anual', label: 'Anual' },
];

type ComCliente<T> = T & { cliente: { nome: string } | null };

const OPCOES_METODO = METODOS_PAGAMENTO.map(m => ({ valor: m.key as string, rotulo: m.label as string }));

const diaMes = (iso: string) => format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso), 'dd/MM');

/** Valor à direita de uma linha, com o botão da ação embaixo quando há uma. */
function ValorLinha({ valor, children }: { valor: number; children?: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ alignItems: 'flex-end', gap: 6 }}>
      <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(valor)}</SecretText>
      {children}
    </View>
  );
}

// ── Despesa ──────────────────────────────────────────────────

function DespesaRow({ item, primeira, hojeIso, historico, onMarcarPago, onEditar, podeGerenciar }: {
  /** 'despesas.gerenciar': sem ela a linha é só leitura (sem pagar nem editar). */
  podeGerenciar: boolean;
  item: DespesaItem;
  primeira: boolean;
  hojeIso: string;
  historico: OcorrenciaHistorico[];
  onMarcarPago: (item: DespesaItem) => void;
  onEditar: (item: DespesaItem) => void;
}) {
  const { C } = useTema();
  const pago = item.status === 'pago';
  const vencimento = !pago ? item.data_vencimento : undefined;
  const dias = vencimento ? diasParaVencimento(vencimento, hojeIso) : null;
  const progresso = vencimento ? progressoVencimento(item.created_at ?? hojeIso, vencimento, hojeIso) : null;
  const prazo = dias === null ? '' :
    dias < 0 ? `atrasada há ${Math.abs(dias)} dia${dias === -1 ? '' : 's'}` :
    dias === 0 ? 'vence hoje' :
    dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`;
  const tom: Tom = pago ? 'verde' : dias !== null && dias < 0 ? 'rosa' : dias !== null && dias <= 3 ? 'ambar' : 'neutro';
  const corPrazo = tom === 'rosa' ? C.rose : tom === 'ambar' ? C.amberTexto : C.text3;

  let parcela = item.total_parcelas ? `${item.parcela_atual ?? 1}/${item.total_parcelas}` : '';
  if (!parcela && item.recorrente && item.periodicidade === 'mensal' && item.recorrencia_ate && item.data_vencimento) {
    const derivada = calcularParcelaDerivada(item.descricao, item.categoria, item.data_vencimento, item.recorrencia_ate, historico);
    if (derivada) parcela = `${derivada.atual}/${derivada.total}`;
  }
  const partes = [
    item.categoria && item.categoria !== item.descricao ? item.categoria : '',
    item.recorrente ? 'recorrente' : '',
    parcela && `parcela ${parcela}`,
    pago ? `paga ${item.data_pagamento ? `em ${diaMes(item.data_pagamento)}` : ''}`.trim() : item.data_vencimento ? `vence ${diaMes(item.data_vencimento)}` : 'sem vencimento',
  ].filter(Boolean).join(', ');

  return (
    <View>
      <Linha primeira={primeira} antes={<QuadroIcone icone={pago ? CheckCircle2 : Banknote} tom={tom} />} titulo={item.descricao}
        rotulo={podeGerenciar ? `Editar ${item.descricao}` : undefined} onPress={podeGerenciar ? () => onEditar(item) : undefined}
        depois={
          <ValorLinha valor={Number(item.valor)}>
            {!pago && podeGerenciar && <Botao texto="Pagar" rotulo={`Pagar ${item.descricao}`} onPress={() => onMarcarPago(item)} />}
          </ValorLinha>
        }>
        <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 }}>
          {partes.charAt(0).toUpperCase() + partes.slice(1)}{prazo ? ', ' : ''}
          {!!prazo && <Text style={{ fontFamily: tom === 'neutro' ? F.normal : F.semi, color: corPrazo }}>{prazo}</Text>}
        </Text>
      </Linha>
      {progresso !== null && (
        <View style={{ position: 'absolute', left: 70, right: 16, bottom: 0, height: 2, borderRadius: 1, backgroundColor: C.linha }}>
          <View style={{ width: `${progresso * 100}%`, height: 2, borderRadius: 1, backgroundColor: tom === 'neutro' ? C.text4 : corPrazo }} />
        </View>
      )}
    </View>
  );
}

// ── Taxa de reserva ou de cancelamento ───────────────────────

function TaxaRow({ item, primeira, onMarcarPago, podeMarcar, onDispensar }: {
  /** 'taxas.marcar_pagas': sem ela a linha é só leitura. */
  podeMarcar: boolean;
  item: ComCliente<Pick<TaxaReserva, 'id' | 'valor' | 'status' | 'created_at' | 'paga_em' | 'metodo'>> | ComCliente<TaxaCancelamento>;
  primeira: boolean;
  onMarcarPago: () => void;
  /** Dispensar a taxa pendente (só cancelamento, com 'taxas.marcar_pagas' e a migration 091). */
  onDispensar?: () => void;
}) {
  const pago = item.status === 'pago';
  const retida = (item.status as string) === 'retida';
  const pendente = item.status === 'pendente';
  const apoio = item.paga_em
    ? `Paga em ${diaMes(item.paga_em)}${item.metodo ? `, ${infoMetodo(item.metodo).label}` : ''}`
    : retida ? 'Retida sem pagamento prévio' : `Gerada em ${diaMes(item.created_at)}`;
  return (
    <View>
      <Linha primeira={primeira} antes={<QuadroIcone icone={pago ? CheckCircle2 : retida ? Ban : ShieldCheck} tom={pago ? 'verde' : retida ? 'neutro' : 'ambar'} />}
        titulo={item.cliente?.nome ?? 'Cliente'} apoio={apoio}
        depois={<ValorLinha valor={Number(item.valor)}><View><Selo texto={pago ? 'Paga' : retida ? 'Retida' : 'Pendente'} tom={pago ? 'verde' : retida ? 'neutro' : 'ambar'} /></View></ValorLinha>} />
      {pendente && podeMarcar && (
        <AcoesDaLinha>
          <AcaoDaLinha icone={CheckCircle2} texto="Recebi" rotulo={`Recebi a taxa de ${item.cliente?.nome ?? 'cliente'}`} onPress={onMarcarPago} />
          {onDispensar && <AcaoDaLinha icone={Ban} texto="Dispensar" rotulo={`Dispensar a taxa de ${item.cliente?.nome ?? 'cliente'}`} onPress={onDispensar} />}
        </AcoesDaLinha>
      )}
    </View>
  );
}

// ── Modal marcar como paga ───────────────────────────────────

function ModalMarcarPago({
  item, onClose, onSalvo,
}: {
  item: DespesaItem | null;
  onClose: () => void;
  onSalvo: () => void;
}) {
  const hoje = format(new Date(), 'dd/MM/yyyy');
  const [dataPgto, setDataPgto] = useState(hoje);
  const [valorDespesa, setValorDespesa] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!item) return;
    setDataPgto(hoje);
    setValorDespesa(formatValorMonetarioInput(Number(item.valor)));
  }, [item, hoje]);

  async function confirmar() {
    if (!item) return;
    const dataBanco = diaDeDataBR(dataPgto);
    if (!dataBanco) {
      Alert.alert('Data inválida', 'Use o formato DD/MM/AAAA');
      return;
    }
    const payload = buildDespesaPagamentoUpdate(dataBanco, valorDespesa);
    if (!payload) {
      Alert.alert('Valor inválido', 'Informe um valor maior que zero.');
      return;
    }
    setSalvando(true);
    // .select('id'): RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const { data: pagas, error } = await supabase
      .from('despesas')
      .update(payload)
      .eq('id', item.id)
      .select('id');
    setSalvando(false);
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!pagas || pagas.length === 0) { Alert.alert('Sem permissão', 'Você não tem permissão para lançar ou editar despesas.'); return; }
    onSalvo();
    onClose();
  }

  return (
    <Gaveta visivel={!!item} titulo="Pagar despesa" apoio={item?.descricao} aoFechar={onClose}
      pe={<Botao cheio icone={salvando ? undefined : CheckCircle2} texto={salvando ? 'Salvando…' : 'Confirmar pagamento'} onPress={confirmar} disabled={salvando} />}>
      <Entrada titulo="Valor deste mês" obrigatorio value={valorDespesa} onChangeText={setValorDespesa} placeholder="0,00" keyboardType="decimal-pad" apoio="Mude aqui se a conta veio com outro valor." />
      <Entrada titulo="Data do pagamento" obrigatorio value={dataPgto} onChangeText={(v) => setDataPgto(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" />
    </Gaveta>
  );
}

// ── Modal confirmar pagamento de taxa (reserva ou cancelamento) ─────
// Forma de pagamento é opcional ("quando houver", pedido do usuário): quem
// não sabe ou não quer informar pode confirmar sem escolher nenhum método.

function ModalConfirmarTaxa({
  item, titulo, onClose, onConfirmar,
}: {
  item: { id: string; valor: number; cliente: { nome: string } | null } | null;
  titulo: string;
  onClose: () => void;
  onConfirmar: (metodo: PagamentoMetodo | null) => void;
}) {
  const [metodo, setMetodo] = useState<PagamentoMetodo | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { setMetodo(null); }, [item]);

  async function confirmar() {
    setSalvando(true);
    await onConfirmar(metodo);
    setSalvando(false);
  }

  return (
    <Gaveta visivel={!!item} titulo={titulo} apoio={item?.cliente?.nome ?? 'Cliente'} aoFechar={onClose}
      pe={<Botao cheio icone={salvando ? undefined : CheckCircle2} texto={salvando ? 'Salvando…' : 'Confirmar pagamento'} onPress={confirmar} disabled={salvando} />}>
      <ValorDaGaveta rotulo="Valor da taxa" valor={item?.valor ?? 0} />
      <Campo titulo="Forma de pagamento (opcional)">
        <Opcoes rotulo="Forma de pagamento" opcoes={OPCOES_METODO} marcada={m => metodo === m} aoEscolher={m => setMetodo(metodo === m ? null : m as PagamentoMetodo)} />
      </Campo>
    </Gaveta>
  );
}

/** O valor de que a gaveta trata, em destaque. */
function ValorDaGaveta({ rotulo, valor }: { rotulo: string; valor: number }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 13, backgroundColor: C.primarySoft }}>
      <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{rotulo}</Text>
      <SecretText style={{ fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: C.text }}>{formatarMoeda(valor)}</SecretText>
    </View>
  );
}

// ── Modais de retirada da dona (devolução / converter / excluir) ──

function ModalDevolucaoRetirada({ retirada, saldo, onClose, onSalvo }: {
  retirada: RetiradaSociaRow | null; saldo: number; onClose: () => void; onSalvo: () => void;
}) {
  const { C } = useTema();
  const sugestao = retirada?.valor_parcela && saldo > 0 ? Math.min(Number(retirada.valor_parcela), saldo) : saldo;
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState<PagamentoMetodo | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setValor(sugestao > 0 ? formatValorMonetarioInput(sugestao) : ''); setMetodo(null); }, [retirada]);

  const valorNum = parseValorMonetario(valor);
  const sobra = valorNum && valorNum > saldo ? valorNum - saldo : 0;

  async function confirmar() {
    if (!retirada) return;
    const built = montarDevolucaoInsert(retirada.id, retirada.empresa_id, valor, format(new Date(), 'yyyy-MM-dd'), metodo as MetodoPagamentoRetirada | null);
    if (!built.ok) { Alert.alert('Valor inválido', built.erro); return; }
    setSalvando(true);
    const { error } = await supabase.from('retiradas_socia_devolucoes').insert(built.payload).select('id');
    setSalvando(false);
    if (error) { Alert.alert('Erro', 'Não foi possível salvar. Verifique se você é a dona da conta.'); return; }
    onSalvo();
  }

  return (
    <Gaveta visivel={!!retirada} titulo="Registrar devolução" apoio={retirada?.descricao || 'Empréstimo da dona'} aoFechar={onClose}
      pe={<Botao cheio icone={salvando ? undefined : CheckCircle2} texto={salvando ? 'Salvando…' : 'Confirmar'} onPress={confirmar} disabled={salvando} />}>
      <ValorDaGaveta rotulo="Saldo devedor" valor={saldo} />
      <View>
        <Entrada titulo="Valor devolvido" obrigatorio value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="0,00" />
        {sobra > 0 && <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13, color: C.amberTexto, marginTop: 6 }}>Isso quita o empréstimo e sobra {formatarMoeda(sobra)}.</Text>}
      </View>
      <Campo titulo="Forma de pagamento (opcional)">
        <Opcoes rotulo="Forma de pagamento" opcoes={OPCOES_METODO} marcada={m => metodo === m} aoEscolher={m => setMetodo(metodo === m ? null : m as PagamentoMetodo)} />
      </Campo>
    </Gaveta>
  );
}

function ModalConfirmacaoRetirada({ visivel, titulo, texto, perigo = false, textoBotao, onClose, onConfirmar }: {
  visivel: boolean; titulo: string; texto: string; perigo?: boolean; textoBotao: string;
  onClose: () => void; onConfirmar: () => Promise<void>;
}) {
  const { C } = useTema();
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setSalvando(false); }, [visivel]);
  async function go() { setSalvando(true); await onConfirmar(); setSalvando(false); }
  return (
    <Gaveta visivel={visivel} titulo={titulo} aoFechar={onClose}
      pe={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Botao flex={1} texto="Cancelar" onPress={onClose} />
          <Botao cheio flex={1} perigo={perigo} texto={salvando ? 'Aguarde…' : textoBotao} onPress={go} disabled={salvando} />
        </View>
      }>
      <Text style={{ fontFamily: F.normal, fontSize: 15, lineHeight: 22, color: C.text2 }}>{texto}</Text>
    </Gaveta>
  );
}

// ── Modal editar despesa ─────────────────────────────────────

function ModalEditarDespesa({
  item, onClose, onSalvo,
}: {
  item: DespesaItem | null;
  onClose: () => void;
  onSalvo: () => void;
}) {
  const { C } = useTema();
  // Excluir despesa é só da dona (policy 'despesas: owner pode deletar'), igual ao web.
  const { pode } = usePermissoes();
  const podeExcluir = pode('dona');
  const [descricao,     setDescricao]     = useState('');
  const [valor,         setValor]         = useState('');
  const [categoria,     setCategoria]     = useState('');
  const [recorrente,    setRecorrente]    = useState(false);
  const [periodicidade, setPeriodicidade] = useState('mensal');
  const [vencimento,    setVencimento]    = useState('');
  const [recorrenciaAte, setRecorrenciaAte] = useState('');
  const [modoRepeticao, setModoRepeticao] = useState<'data' | 'parcelas'>('data');
  const [quantidadeParcelas, setQuantidadeParcelas] = useState('');
  const [contratoEmAndamento, setContratoEmAndamento] = useState(false);
  const [parcelaAtualInput, setParcelaAtualInput] = useState('');
  const [modoValor, setModoValor] = useState<'parcela' | 'total'>('parcela');
  const [valorTotalCompra, setValorTotalCompra] = useState('');
  const [salvando,      setSalvando]      = useState(false);
  const [excluindo,     setExcluindo]     = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!item) return;
    setDescricao(item.descricao);
    setValor(formatValorMonetarioInput(Number(item.valor)));
    setCategoria(item.categoria ?? '');
    setRecorrente(item.recorrente);
    setPeriodicidade(item.periodicidade ?? 'mensal');
    if (item.data_vencimento) {
      const [y, m, d] = item.data_vencimento.split('-');
      setVencimento(`${d}/${m}/${y}`);
    } else {
      setVencimento('');
    }
    if (item.recorrencia_ate) {
      const [y, m, d] = item.recorrencia_ate.split('-');
      setRecorrenciaAte(`${d}/${m}/${y}`);
    } else {
      setRecorrenciaAte('');
    }
    setModoRepeticao(item.total_parcelas ? 'parcelas' : 'data');
    setQuantidadeParcelas(item.total_parcelas ? String(item.total_parcelas) : '');
    setContratoEmAndamento((item.parcela_atual ?? 1) > 1);
    setParcelaAtualInput(item.parcela_atual ? String(item.parcela_atual) : '');
    setModoValor(item.valor_total_compra ? 'total' : 'parcela');
    setValorTotalCompra(item.valor_total_compra ? formatValorMonetarioInput(Number(item.valor_total_compra)) : '');
    setConfirmDelete(false);
  }, [item]);

  const totalParcelasPreview = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
  const valorTotalCompraPreviewNum = parseFloat(valorTotalCompra.replace(',', '.'));
  const valorCalculadoPreview = recorrente && periodicidade === 'mensal' && modoValor === 'total' && totalParcelasPreview > 0 && !isNaN(valorTotalCompraPreviewNum) && valorTotalCompraPreviewNum > 0
    ? dividirValorCompra(valorTotalCompraPreviewNum, totalParcelasPreview).valorParcelaAtual
    : null;

  async function salvar() {
    if (!item) return;
    if (vencimento && !diaDeDataBR(vencimento)) { Alert.alert('Data inválida', 'Confira a data de vencimento. Use DD/MM/AAAA.'); return; }
    setSalvando(true);
    const vencimentoBanco = diaDeDataBR(vencimento);
    const totalParcelasNum = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
    const parcelaAtualNumRaw = contratoEmAndamento ? (parseInt(parcelaAtualInput, 10) || 1) : 1;
    const parcelaAtualNum = totalParcelasNum > 0 ? clampParcelaAtual(parcelaAtualNumRaw, totalParcelasNum) : parcelaAtualNumRaw;
    const usaValorDividido = recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas' && modoValor === 'total';
    if (recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas') {
      if (totalParcelasNum < 1) {
        setSalvando(false);
        Alert.alert('Quantidade inválida', 'Informe a quantidade de parcelas.');
        return;
      }
      if (!vencimentoBanco) {
        setSalvando(false);
        Alert.alert('Vencimento obrigatório', 'Informe a data de vencimento para calcular o término das parcelas.');
        return;
      }
    }
    let valorFinal: number;
    let valorTotalCompraNum: number | null = null;
    if (usaValorDividido) {
      valorTotalCompraNum = parseFloat(valorTotalCompra.replace(',', '.'));
      if (isNaN(valorTotalCompraNum) || valorTotalCompraNum <= 0) {
        setSalvando(false);
        Alert.alert('Valor inválido', 'Informe o valor total da compra.');
        return;
      }
      valorFinal = dividirValorCompra(valorTotalCompraNum, totalParcelasNum || 1).valorParcelaAtual;
    } else {
      valorFinal = parseFloat(valor.replace(',', '.'));
      if (isNaN(valorFinal) || valorFinal <= 0) {
        setSalvando(false);
        Alert.alert('Valor inválido', 'Informe um valor maior que zero.');
        return;
      }
    }
    const usaParcelas = periodicidade === 'mensal' && modoRepeticao === 'parcelas' && totalParcelasNum > 0 && !!vencimentoBanco;
    if (recorrente && !usaParcelas && recorrenciaAte && !diaDeDataBR(recorrenciaAte)) {
      setSalvando(false);
      Alert.alert('Data inválida', 'Confira até quando a despesa se repete. Use DD/MM/AAAA.');
      return;
    }
    const recorrenciaAteFinal = usaParcelas
      ? calcularRecorrenciaAtePorParcelas(vencimentoBanco!, totalParcelasNum, parcelaAtualNum)
      : diaDeDataBR(recorrenciaAte);
    const { data: salvas, error } = await supabase.from('despesas').update({
      descricao:       descricao.trim(),
      categoria:       categoria || null,
      valor:           valorFinal,
      recorrente,
      periodicidade:   recorrente ? periodicidade : null,
      data_vencimento: vencimentoBanco,
      recorrencia_ate: recorrente ? recorrenciaAteFinal : null,
      parcela_atual:   recorrente && usaParcelas ? parcelaAtualNum : null,
      total_parcelas:  recorrente && usaParcelas ? totalParcelasNum : null,
      valor_total_compra: usaValorDividido ? valorTotalCompraNum : null,
    }).eq('id', item.id).select('id');
    setSalvando(false);
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!salvas || salvas.length === 0) { Alert.alert('Sem permissão', 'Você não tem permissão para lançar ou editar despesas.'); return; }
    onSalvo();
    onClose();
  }

  /** Recorrente: escolhe o escopo, mostra o que será apagado e impede a série de voltar no banner. */
  async function excluirRecorrente() {
    if (!item || !item.empresa_id) return;
    setExcluindo(true);
    try {
      const serie = await carregarSerieRecorrente(supabase, item.empresa_id, item);
      const executar = async (escopo: 'uma' | 'serie', incluirPagos: boolean) => {
        const plano = planejarExclusaoRecorrencia(serie, escopo, item.id, incluirPagos);
        if (plano.apagar.length === 0) { Alert.alert('Nada a apagar', 'Os lançamentos pagos são mantidos. Escolha "Série + pagos" para removê-los.'); return; }
        const restantes = serie.filter(l => !plano.apagar.includes(l.id) && l.data_vencimento)
          .sort((a, b) => (b.data_vencimento ?? '').localeCompare(a.data_vencimento ?? ''));
        setExcluindo(true);
        try {
          await excluirRecorrencia(supabase, item.empresa_id!, {
            chave: chaveDespesa(item), escopo, apagar: plano.apagar,
            // Sem vencimento: o mês de hoje em Brasília (igual ao web).
            mesPulado: item.data_vencimento ?? hojeBRT(),
            modeloRestante: restantes[0] ? { id: restantes[0].id, data_vencimento: restantes[0].data_vencimento! } : undefined,
          });
          onSalvo(); onClose();
        } catch (e) { Alert.alert('Erro', (e as Error).message); }
        setExcluindo(false);
      };
      const pagas = serie.filter(l => l.status === 'pago').length;
      Alert.alert(
        'Excluir recorrência',
        `${serie.length} lançamento${serie.length !== 1 ? 's' : ''} na série (${pagas} pago${pagas !== 1 ? 's' : ''}). Em qualquer opção a série não volta a ser sugerida.`,
        [
          { text: 'Só este (pula o mês)', onPress: () => { executar('uma', true); } },
          { text: 'Série (mantém pagos)', onPress: () => { executar('serie', false); } },
          { text: 'Série + pagos', style: 'destructive', onPress: () => {
            Alert.alert('Apagar também os pagos?', 'Lucro e relatórios dos meses passados vão mudar.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Apagar tudo', style: 'destructive', onPress: () => { executar('serie', true); } },
            ]);
          } },
        ],
      );
    } catch (e) { Alert.alert('Erro', (e as Error).message); }
    setExcluindo(false);
  }

  async function excluir() {
    if (!item) return;
    if (item.recorrente) { await excluirRecorrente(); return; }
    setExcluindo(true);
    const { data, error } = await supabase.from('despesas').delete().eq('id', item.id).select('id');
    setExcluindo(false);
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!data || data.length === 0) { Alert.alert('Sem permissão', 'Só a dona pode excluir despesas.'); return; }
    onSalvo();
    onClose();
  }

  return (
    <Gaveta visivel={!!item} titulo="Editar despesa" apoio={item?.status === 'pago' ? 'Já está paga' : undefined} aoFechar={onClose}
      pe={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Botao flex={1} texto="Cancelar" onPress={onClose} />
          <Botao cheio flex={2} texto={salvando ? 'Salvando…' : 'Salvar alterações'} onPress={salvar} disabled={salvando || !descricao.trim() || !valor} />
        </View>
      }>
      <Entrada titulo="Descrição" obrigatorio value={descricao} onChangeText={setDescricao} placeholder="Ex.: Aluguel do espaço" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Entrada flex={1} titulo="Valor" obrigatorio value={valorCalculadoPreview !== null ? valorCalculadoPreview.toFixed(2).replace('.', ',') : valor}
          onChangeText={setValor} editable={valorCalculadoPreview === null} placeholder="0,00" keyboardType="decimal-pad" />
        <Entrada flex={1} titulo="Vencimento" value={vencimento} onChangeText={v => setVencimento(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" />
      </View>
      <Campo titulo="Categoria">
        <Opcoes rotulo="Categoria" opcoes={CATEGORIAS_MOBILE} marcada={c => categoria === c} aoEscolher={c => setCategoria(c === categoria ? '' : c)} />
      </Campo>

      <Alternar titulo="Despesa recorrente" apoio="Repete sozinha no período escolhido" valor={recorrente} aoMudar={setRecorrente} />
      {recorrente && (
        <>
          <Campo titulo="Repete">
            <Opcoes rotulo="Repete" opcoes={PERIODICIDADES_MOBILE.map(p => ({ valor: p.key, rotulo: p.label }))} marcada={p => periodicidade === p} aoEscolher={setPeriodicidade} />
          </Campo>
          {periodicidade === 'mensal' && (
            <Campo titulo="Repetir até (opcional)">
              <Opcoes rotulo="Repetir até" opcoes={[{ valor: 'data', rotulo: 'Por data' }, { valor: 'parcelas', rotulo: 'Por quantidade de parcelas' }]}
                marcada={m => modoRepeticao === m} aoEscolher={m => setModoRepeticao(m as typeof modoRepeticao)} />
            </Campo>
          )}
          {periodicidade === 'mensal' && modoRepeticao === 'parcelas' ? (
            <>
              <Entrada titulo="Quantidade de parcelas" value={quantidadeParcelas} onChangeText={setQuantidadeParcelas} keyboardType="numeric" placeholder="Ex.: 12" />
              <Campo titulo="Contrato">
                <Opcoes rotulo="Contrato" opcoes={[{ valor: 'novo', rotulo: 'Novo' }, { valor: 'andamento', rotulo: 'Já em andamento' }]}
                  marcada={v => (v === 'andamento') === contratoEmAndamento} aoEscolher={v => setContratoEmAndamento(v === 'andamento')} />
              </Campo>
              {contratoEmAndamento && (
                <Entrada titulo="Parcela atual" value={parcelaAtualInput} onChangeText={setParcelaAtualInput} keyboardType="numeric" placeholder="Ex.: 4" />
              )}
              <Campo titulo="Informar">
                <Opcoes rotulo="Informar" opcoes={[{ valor: 'parcela', rotulo: 'Valor da parcela' }, { valor: 'total', rotulo: 'Valor total da compra' }]}
                  marcada={m => modoValor === m} aoEscolher={m => setModoValor(m as typeof modoValor)} />
              </Campo>
              {modoValor === 'total' && (
                <Entrada titulo="Valor total da compra" value={valorTotalCompra} onChangeText={setValorTotalCompra} keyboardType="numeric" placeholder="0,00" />
              )}
            </>
          ) : (
            <Entrada titulo={periodicidade === 'mensal' ? 'Última data' : 'Repetir até (opcional)'} value={recorrenciaAte} onChangeText={v => setRecorrenciaAte(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" />
          )}
        </>
      )}

      {/* Excluir (só a dona) */}
      {podeExcluir && <View style={{ borderTopWidth: 1, borderTopColor: C.linha, paddingTop: 16 }}>
        {confirmDelete ? (
          <View style={{ gap: 10 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.redTexto }}>Confirmar exclusão?</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Botao flex={1} texto="Voltar" onPress={() => setConfirmDelete(false)} />
              <Botao flex={1} cheio perigo texto={excluindo ? 'Excluindo…' : 'Excluir'} onPress={excluir} disabled={excluindo} />
            </View>
          </View>
        ) : (
          <Botao perigo icone={Trash2} texto="Excluir despesa" onPress={() => setConfirmDelete(true)} />
        )}
      </View>}
    </Gaveta>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Financeiro() {
  const { C } = useTema();
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const podeDespesas = pode('despesas.gerenciar');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = permissoes.permissoesCarregadas ? avisoExtrasSoProprias(permissoes) : null;
  const podeMarcarTaxas = pode('taxas.marcar_pagas');
  const ehDona = pode('dona');
  const [mesRef, setMesRef] = useState(new Date());
  const chave = format(mesRef, 'yyyy-MM');
  const abrirMes = (m: string) => { setMesRef(new Date(`${m}-15T12:00:00`)); setAba('resumo'); };
  const [aba, setAba] = useState<'resumo' | 'calendario' | 'despesas' | 'retiradas' | 'taxas' | 'geral'>('resumo');
  const [despesaSelecionada, setDespesaSelecionada] = useState<DespesaItem | null>(null);
  const [despesaParaEditar,  setDespesaParaEditar]  = useState<DespesaItem | null>(null);
  const [confirmarTaxaCanc,    setConfirmarTaxaCanc]    = useState<ComCliente<TaxaCancelamento> | null>(null);
  const [confirmarTaxaReserva, setConfirmarTaxaReserva] = useState<ComCliente<TaxaReserva> | null>(null);
  const [devolucaoDe,  setDevolucaoDe]  = useState<RetiradaSociaRow | null>(null);
  const [converterDe,  setConverterDe]  = useState<RetiradaSociaRow | null>(null);
  const [excluirDe,    setExcluirDe]    = useState<RetiradaSociaRow | null>(null);
  /** Retirada aberta com as ações (devolver, não volta, editar, excluir). */
  const [retiradaAberta, setRetiradaAberta] = useState<string | null>(null);

  const qc = useQueryClient();
  const { empresaAtiva } = useAuthStore();
  // Saldo de clientes em aberto (hoje, não depende do mês): já recebido, ainda falta atender. Erro = some.
  const saldoEmAbertoQ = useQuery({
    queryKey: ['saldo-em-aberto', empresaAtiva?.id],
    enabled: !!empresaAtiva?.id,
    queryFn: () => carregarSaldoEmAberto(supabase as any, empresaAtiva!.id),
  });
  const saldoEmAberto = saldoEmAbertoQ.data ?? 0;
  // "Dispensar" só existe com a migration 091 (coluna agendamentos.cobrar_taxa_cancelamento).
  const [temColunaCobrar, setTemColunaCobrar] = useState(false);
  useEffect(() => { colunaCobrarTaxaExiste(supabase).then(setTemColunaCobrar).catch(() => setTemColunaCobrar(false)); }, []);
  const {
    resumo, kpis, dados, importado, formas, despesas, despesasHistorico, taxasCancelamento, taxasReserva, evolucao, isLoading, isError, erroKpis, refetch,
    recorrentesParaLancar, lancarRecorrentes, lancandoRecorrentes, descartarRecorrente, descartandoRecorrente,
    retiradas, todasRetiradas, retiradasDevs, aDonaDeve, retiradasPeriodo,
  } = useFinanceiro(mesRef);
  const devPorRetirada = somaDevolucoesPorRetirada(retiradasDevs);
  // Busca nas despesas do mês (descrição ou categoria), igual ao web.
  const [buscaDespesa, setBuscaDespesa] = useState('');
  const despesasVisiveis = filtrarPorBusca(despesas, buscaDespesa, (d) => [d.descricao, d.categoria]);
  const despesasPendentes = despesas.filter(d => d.status === 'pendente');
  const totalPendente     = despesasPendentes.reduce((soma, d) => soma + Number(d.valor), 0);
  const hojeIso            = format(new Date(), 'yyyy-MM-dd');

  function aposMarcarPago() {
    invalidarFinanceiro(qc);
  }

  async function marcarTaxaPaga(item: TaxaCancelamento, metodo: PagamentoMetodo | null) {
    // `.select()` não é decoração: o RLS de UPDATE de taxas_cancelamento só
    // libera gestor/owner. Sem ele, um toque de profissional não atualiza
    // nada e o Postgres devolve sucesso com zero linhas — a lista recarregava,
    // a taxa continuava pendente e nenhum aviso aparecia. Mesmo bug já
    // corrigido em marcarReservaPaga.
    const { data, error } = await supabase
      .from('taxas_cancelamento')
      .update({ status: 'pago', paga_em: new Date().toISOString(), metodo })
      .eq('id', item.id)
      .select('id');
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!data || data.length === 0) {
      Alert.alert('Sem permissão', 'Só gestores podem marcar taxas como pagas.');
      return;
    }
    setConfirmarTaxaCanc(null);
    invalidarFinanceiro(qc);   // receita/KPIs mudam ao pagar a taxa
  }

  /** Dispensa a taxa de cancelamento pendente: o trigger (091) encerra a taxa como 'cancelada'. */
  async function dispensarTaxaCancelamento(item: TaxaCancelamento) {
    Alert.alert('Dispensar taxa', `Dispensar a taxa de cancelamento de ${formatarMoeda(item.valor)}?`, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Dispensar',
        style: 'destructive',
        onPress: async () => {
          // .select('id') + conferência: RLS recusando o UPDATE devolve sucesso com 0 linhas.
          const { data, error } = await supabase
            .from('agendamentos')
            .update({ cobrar_taxa_cancelamento: false })
            .eq('id', item.agendamento_id)
            .eq('empresa_id', empresaAtiva?.id ?? '')
            .select('id');
          if (error) { Alert.alert('Erro', mensagemErroBanco(error, 'dispensar a taxa')); return; }
          if (!data || data.length === 0) {
            Alert.alert('Sem permissão', 'Você não tem permissão para dispensar esta taxa.');
            return;
          }
          invalidarFinanceiro(qc);   // a taxa sai da lista e dos KPIs
        },
      },
    ]);
  }

  async function marcarReservaPaga(item: TaxaReserva, metodo: PagamentoMetodo | null) {
    // `.select()` não é decoração: o RLS de UPDATE de taxas_reserva só libera
    // gestor/owner. Sem ele, um toque de profissional não atualiza nada e o
    // Postgres devolve sucesso com zero linhas — a lista recarregava, a taxa
    // continuava pendente e nenhum aviso aparecia.
    const { data, error } = await supabase
      .from('taxas_reserva')
      .update({ status: 'pago', paga_em: new Date().toISOString(), metodo })
      .eq('id', item.id)
      .select('id');
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!data || data.length === 0) {
      Alert.alert('Sem permissão', 'Só gestores podem marcar taxas de reserva como pagas.');
      return;
    }
    setConfirmarTaxaReserva(null);
    invalidarFinanceiro(qc);   // receita/KPIs mudam ao pagar a taxa
  }

  const onRefresh = useCallback(() => refetch(), [refetch]);

  const nomeDoMes = rotuloMesAno(chave).split(' ')[0].toLowerCase();
  const ehMesAtual = chave === hojeBRT().slice(0, 7);
  const deltaReceita = resumo ? variacaoPercentual(resumo.receita, resumo.receitaAnterior) : null;
  const margem = resumo && resumo.receita > 0 ? Math.round((resumo.lucro / resumo.receita) * 100) : null;
  const mesImportado = !!resumo && resumo.mesesComFechamento.length > 0;
  const contas = (n: number) => `${n} conta${n === 1 ? '' : 's'}`;
  const vencimentos = [...despesasPendentes].sort((a, b) => (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999'));
  const taxasPendentes = [...taxasCancelamento, ...taxasReserva].filter(t => t.status === 'pendente').length;
  const notas = resumo ? [resumo.notaFechamento, avisoExtras].filter((n): n is string => !!n) : [];
  const apoioNumero = { fontFamily: F.normal, fontSize: 12.5, lineHeight: 17, color: C.text3 } as const;
  const linhaDespesa = (d: DespesaItem, primeira: boolean) => (
    <DespesaRow key={d.id} item={d} primeira={primeira} hojeIso={hojeIso} historico={despesasHistorico}
      onMarcarPago={setDespesaSelecionada} onEditar={setDespesaParaEditar} podeGerenciar={podeDespesas} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Caixa" titulo="Financeiro" voltar={() => router.back()}
            apoio={aba === 'geral' ? 'O dinheiro do estúdio no período que você escolher' : `O dinheiro de ${nomeDoMes}${ehMesAtual ? ', até hoje' : ''}`}
            acoesTopo={aba === 'geral' ? undefined : (
              <BotaoExportar
                redondo
                definicao={isLoading || isError ? null : definicaoDespesas(chave)}
                getLinhas={() => despesas.map((d) => ({ descricao: d.descricao, categoria: d.categoria ?? null, valor: d.valor, vencimento: d.data_vencimento ?? null, pagamento: d.data_pagamento ?? null, pago: d.status === 'pago', recorrente: !!d.recorrente }))}
              />
            )}>
            {aba !== 'geral' && (
              <>
                <SeletorMes rotulo={rotuloMesAno(chave)} ocupado={isLoading}
                  onAnterior={() => setMesRef(new Date(`${somarMeses(chave, -1)}-15T12:00:00`))} onSeguinte={() => setMesRef(new Date(`${somarMeses(chave, 1)}-15T12:00:00`))} />
                <Espacador />
                {podeDespesas && <BotaoCriar rotulo="Despesa" onPress={() => router.push('/(empresa)/nova-despesa' as any)} />}
              </>
            )}
          </CabecalhoTela>
          {/* Abas (mesmas do web) */}
          <AbasFaixa active={aba} onChange={k => setAba(k as typeof aba)}
            tabs={[
              { key: 'resumo', label: 'Resumo', icone: PieChart },
              { key: 'calendario', label: 'Calendário', icone: CalendarDays },
              { key: 'despesas', label: 'Despesas', icone: Receipt, n: despesasPendentes.length },
              ...(ehDona ? [{ key: 'retiradas', label: 'Retiradas', icone: Wallet }] : []),
              { key: 'taxas', label: 'Taxas', icone: ShieldCheck, n: taxasPendentes },
              { key: 'geral', label: 'Geral', icone: Landmark },
            ]} />
        </FaixaTopo>

        {aba === 'geral' ? <VisaoGeralFinanceiro onAbrirMes={abrirMes} /> : (
          <View style={{ gap: 14, paddingHorizontal: 16 }}>
            {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
            {isError && (
              <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
                <Erro texto={`Não foi possível carregar o financeiro. ${(erroKpis as Error | null)?.message ?? 'Falha ao buscar alguns dados.'}`} aoTentar={() => refetch()} />
              </Painel>
            )}

            {/* Recorrentes do mês anterior não lançadas (mesma regra do web) */}
            {!isError && podeDespesas && recorrentesParaLancar.length > 0 && (aba === 'resumo' || aba === 'despesas') && (
              <Painel>
                <TituloPainel titulo="Costuma se repetir" apoio={textoRecorrentesPendentes(recorrentesParaLancar.length)} />
                {recorrentesParaLancar.map((t, i) => (
                  <View key={`${t.descricao}-${i}`} style={{ paddingHorizontal: 16, paddingVertical: 6, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.linha }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Repeat size={16} color={C.amberTexto} strokeWidth={2} />
                      <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{t.descricao}</Text>
                      <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(Number(t.valor))}</SecretText>
                    </View>
                    <View pointerEvents={descartandoRecorrente ? 'none' : 'auto'} style={{ flexDirection: 'row', gap: 20, paddingLeft: 26, opacity: descartandoRecorrente ? 0.5 : 1 }}>
                      <Atalho texto="Pular mês" onPress={() => { descartarRecorrente(t as typeof t & { id?: string }, 'pular').catch(e => Alert.alert('Erro', (e as Error).message)); }} />
                      <Atalho texto="Encerrar" onPress={() => Alert.alert('Encerrar série', `"${t.descricao}" não será mais sugerida nos meses seguintes (lançamentos já feitos continuam).`, [
                        { text: 'Cancelar', style: 'cancel' },
                        { text: 'Encerrar', style: 'destructive', onPress: () => { descartarRecorrente(t as typeof t & { id?: string }, 'encerrar').catch(e => Alert.alert('Erro', (e as Error).message)); } },
                      ])} />
                    </View>
                  </View>
                ))}
                <View style={{ padding: 16, paddingTop: 8 }}>
                  <Botao cheio icone={lancandoRecorrentes ? undefined : Plus} texto={lancandoRecorrentes ? 'Lançando…' : 'Lançar agora'}
                    disabled={lancandoRecorrentes}
                    onPress={async () => {
                      try {
                        const { inseridas, jaExistiam } = await lancarRecorrentes();
                        Alert.alert('Despesas recorrentes', textoLancamentoRecorrentes({ inseridas, jaExistiam }));
                      } catch (e) { Alert.alert('Erro ao lançar as despesas recorrentes', (e as Error).message); }
                    }} />
                </View>
              </Painel>
            )}

            {/* ══ RESUMO ══ */}
            {aba === 'resumo' && (!resumo || !kpis ? (!isError && (
              <><SkNumeros n={4} style={{ marginHorizontal: 0 }} /><SkLista linhas={7} avatar={false} style={{ marginHorizontal: 0 }} /></>
            )) : (
              <>
                <Numeros itens={[
                  { rotulo: 'Faturamento', valor: formatarMoeda(resumo.receita), sigiloso: true, apoio: (
                    <Text style={apoioNumero}>
                      {kpis.atendimentos} {kpis.atendimentos === 1 ? 'atendimento' : 'atendimentos'}
                      {deltaReceita !== null && <>{'\n'}<SecretText style={{ ...apoioNumero, fontFamily: F.semi, color: deltaReceita >= 0 ? C.greenTexto : C.rose }}>{`${deltaReceita >= 0 ? '+' : '−'}${Math.abs(deltaReceita)}%`}</SecretText> em relação a {rotuloMesAno(somarMeses(chave, -1)).split(' ')[0].toLowerCase()}</>}
                    </Text>
                  ) },
                  { rotulo: 'Líquido após taxas', valor: formatarMoeda(resumo.liquidoAposTaxas), sigiloso: true, apoio: <Text style={apoioNumero}><SecretText style={apoioNumero}>{formatarMoeda(resumo.taxasCartao)}</SecretText> de cartão</Text> },
                  { rotulo: 'Lucro', valor: formatarMoeda(resumo.lucro), sigiloso: true, tom: resumo.lucro < 0 ? 'rosa' : 'verde', apoio: margem === null ? undefined : <Text style={apoioNumero}><SecretText style={apoioNumero}>{`${margem}%`}</SecretText> do que entrou</Text> },
                  { rotulo: 'A pagar', valor: formatarMoeda(totalPendente), sigiloso: true, apoio: despesasPendentes.length > 0 ? `${contas(despesasPendentes.length)} em aberto` : 'Tudo em dia', onPress: () => setAba('despesas') },
                ]} />

                <Painel>
                  <TituloPainel titulo="De onde veio e para onde foi" />
                  <Cascata linhas={linhasDemonstrativo(kpis, { importado: mesImportado ? importado : 0, retiradas: ehDona ? retiradasPeriodo : 0, resultado: 'Lucro do mês' })}
                    destinos={{
                      despesas: () => setAba('despesas'), taxas: () => setAba('taxas'), ...(ehDona && { retiradas: () => setAba('retiradas') }),
                      ...(pode('vendas.acessar') && { vendas: () => router.push('/(empresa)/vendas') }),
                      ...(pode('comissoes.ver_todas') && { comissoes: () => router.push('/(empresa)/comissoes' as any) }),
                    }} />
                  {notas.length > 0 && (
                    <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 6 }}>
                      {notas.map(n => <Text key={n} style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3 }}>{n}</Text>)}
                    </View>
                  )}
                </Painel>

                <Painel>
                  <TituloPainel titulo="Próximos vencimentos" acao={<Atalho texto="Ver despesas" onPress={() => setAba('despesas')} />} />
                  {vencimentos.length === 0
                    ? <Vazio icone={CheckCircle2} titulo="Nada a pagar" texto="Nenhuma despesa pendente neste mês." />
                    : vencimentos.slice(0, 4).map((d, i) => linhaDespesa(d, i === 0))}
                </Painel>

                {/* Fora da conta do mês: saldo de hoje que as clientes já pagaram e ainda não usaram. */}
                {!!saldoEmAberto && (
                  <Painel style={{ padding: 16, gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                      <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 16, letterSpacing: -0.2, color: C.text }}>Saldo de clientes em aberto</Text>
                      <SecretText style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>{formatarMoeda(saldoEmAberto)}</SecretText>
                    </View>
                    <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>Já recebido, falta atender. É o total de hoje e não muda com o mês.</Text>
                  </Painel>
                )}

                <Painel>
                  <TituloPainel titulo="Últimos seis meses" apoio="Toque para abrir o mês" />
                  <SeisMeses pontos={evolucao} atual={chave} onMes={abrirMes} />
                </Painel>

                <Painel>
                  <TituloPainel titulo="Formas de pagamento" />
                  <FormasPagamento formas={formas} />
                </Painel>
              </>
            ))}

            {/* ══ CALENDÁRIO ══ */}
            {aba === 'calendario' && (!kpis ? (!isError && <SkLista linhas={6} avatar={false} style={{ marginHorizontal: 0 }} />) : (
              <CalendarioMesFinanceiro key={chave} chave={chave} dados={dados} importado={mesImportado} despesas={despesas}
                retiradas={ehDona ? todasRetiradas : []} devolucoes={ehDona ? retiradasDevs : []} onDespesa={podeDespesas ? setDespesaParaEditar : undefined} />
            ))}

            {/* ══ DESPESAS ══ */}
            {aba === 'despesas' && (
              isLoading ? <SkLista linhas={5} style={{ marginHorizontal: 0 }} /> : despesas.length === 0 ? (
                <Painel>
                  <Vazio icone={Receipt} titulo="Nenhuma despesa registrada"
                    acao={podeDespesas ? <Botao cheio icone={Plus} texto="Nova despesa" onPress={() => router.push('/(empresa)/nova-despesa' as any)} /> : undefined} />
                </Painel>
              ) : (
                <>
                  <Numeros itens={[
                    { rotulo: 'A pagar', valor: formatarMoeda(totalPendente), sigiloso: true, apoio: despesasPendentes.length > 0 ? `${contas(despesasPendentes.length)} em aberto` : 'Tudo em dia' },
                    { rotulo: 'Já pago', valor: formatarMoeda(despesas.filter(d => d.status === 'pago').reduce((soma, d) => soma + Number(d.valor), 0)), sigiloso: true, apoio: contas(despesas.length - despesasPendentes.length) },
                  ]} />
                  <BarraBusca valor={buscaDespesa} onChange={setBuscaDespesa} placeholder="Buscar despesa ou categoria" />
                  {despesasVisiveis.length === 0 ? (
                    <Painel><Vazio icone={Search} titulo={`Nenhuma despesa encontrada para “${buscaDespesa.trim()}”.`} /></Painel>
                  ) : ([['A pagar', 'pendente'], ['Pagas', 'pago']] as const).map(([titulo, status]) => {
                    const lista = despesasVisiveis.filter(d => d.status === status);
                    return lista.length > 0 && (
                      <Painel key={status}>
                        <TituloPainel titulo={titulo} acao={<Selo texto={String(lista.length)} />} />
                        {lista.map((d, i) => linhaDespesa(d, i === 0))}
                      </Painel>
                    );
                  })}
                </>
              )
            )}

            {/* ══ TAXAS ══ */}
            {aba === 'taxas' && taxasCancelamento.length === 0 && taxasReserva.length === 0 && (
              <Painel><Vazio icone={ShieldCheck} titulo="Nenhuma taxa neste mês" texto="Taxas de reserva e de cancelamento aparecem aqui." /></Painel>
            )}
            {aba === 'taxas' && taxasReserva.length > 0 && (
              <Painel>
                <TituloPainel titulo="Taxas de reserva" />
                {taxasReserva.map((item, i) => (
                  <TaxaRow key={item.id} item={item} primeira={i === 0} onMarcarPago={() => setConfirmarTaxaReserva(item)} podeMarcar={podeMarcarTaxas} />
                ))}
              </Painel>
            )}
            {aba === 'taxas' && taxasCancelamento.length > 0 && (
              <Painel>
                <TituloPainel titulo="Taxas de cancelamento" />
                {taxasCancelamento.map((item, i) => (
                  <TaxaRow key={item.id} item={item} primeira={i === 0} onMarcarPago={() => setConfirmarTaxaCanc(item)} podeMarcar={podeMarcarTaxas}
                    onDispensar={temColunaCobrar ? () => dispensarTaxaCancelamento(item) : undefined} />
                ))}
              </Painel>
            )}

            {/* ══ RETIRADAS DA DONA (só ela vê) ══ */}
            {aba === 'retiradas' && ehDona && (
              <>
                <Numeros itens={[
                  { rotulo: 'Retirado no mês', valor: formatarMoeda(retiradasPeriodo), sigiloso: true, apoio: 'não conta como despesa' },
                  { rotulo: 'A dona deve', valor: formatarMoeda(aDonaDeve), sigiloso: true, tom: aDonaDeve > 0 ? 'ambar' : undefined, apoio: aDonaDeve > 0 ? 'empréstimos em aberto' : 'Nenhum empréstimo em aberto' },
                ]} />
                <Painel>
                  <TituloPainel titulo="Retiradas da dona" acao={<Atalho icone={Plus} texto="Registrar" onPress={() => router.push('/(empresa)/nova-retirada' as any)} />} />
                  {retiradas.length === 0 ? <Vazio icone={Wallet} titulo="Nenhuma retirada ou empréstimo neste mês." /> : retiradas.map((r, i) => {
                    const devolvido = devPorRetirada[r.id] ?? 0;
                    const saldo = saldoEmprestimo(Number(r.valor), devolvido);
                    const emprestimo = r.tipo === 'emprestimo';
                    const parc = (emprestimo && r.parcelado && r.valor_parcela && r.primeira_parcela_em)
                      ? statusParcela(Number(r.valor_parcela), r.primeira_parcela_em, r.total_parcelas ?? 0, devolvido, hojeIso)
                      : null;
                    const quitado = emprestimo && (!!r.convertido_em || saldo <= 0);
                    const aberta = retiradaAberta === r.id;
                    return (
                      <View key={r.id} style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.linha, backgroundColor: aberta ? C.surface2 : undefined }}>
                        <Toque onPress={() => setRetiradaAberta(aberta ? null : r.id)} accessibilityRole="button" accessibilityState={{ expanded: aberta }}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
                          <QuadroIcone icone={emprestimo ? CreditCard : Wallet} tom={emprestimo && !quitado ? 'ambar' : 'marca'} />
                          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                            <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{r.descricao || (emprestimo ? 'Empréstimo' : 'Retirada')}</Text>
                            <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 }}>
                              {emprestimo ? 'Empréstimo' : 'Retirada'} em {r.data.split('-').reverse().join('/')}{r.metodo ? `, ${infoMetodo(r.metodo).label}` : ''}
                            </Text>
                            {emprestimo && !r.convertido_em && (
                              <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 }}>
                                Devolvido <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{formatarMoeda(devolvido)}</SecretText>, saldo <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{formatarMoeda(saldo)}</SecretText>
                                {parc ? `, parcela ${Math.min(parc.parcelasQuitadas + (parc.proximaParcelaEm ? 1 : 0), r.total_parcelas ?? 0)}/${r.total_parcelas}` : ''}
                              </Text>
                            )}
                            {!!r.convertido_em && <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Convertido em retirada em {r.convertido_em.split('-').reverse().join('/')}</Text>}
                            {parc?.atrasada ? <Selo texto="Atrasada" tom="rosa" /> : quitado ? <Selo texto="Quitado" tom="verde" /> : null}
                          </View>
                          <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(Number(r.valor))}</SecretText>
                          <View style={{ transform: [{ rotate: aberta ? '180deg' : '0deg' }] }}><ChevronDown size={17} color={C.text3} /></View>
                        </Toque>
                        {aberta && (
                          <AcoesDaLinha>
                            {emprestimo && !quitado && (
                              <>
                                <AcaoDaLinha icone={Undo2} texto="Devolvi" rotulo="Registrar devolução" cor={C.greenTexto} onPress={() => setDevolucaoDe(r)} />
                                <AcaoDaLinha icone={Ban} texto="Não vou devolver" rotulo="Converter o saldo em retirada" onPress={() => setConverterDe(r)} />
                              </>
                            )}
                            <AcaoDaLinha icone={Pencil} texto="Editar" onPress={() => router.push({ pathname: '/(empresa)/nova-retirada' as any, params: { id: r.id } })} />
                            <AcaoDaLinha icone={Trash2} texto="Excluir" cor={C.redTexto} onPress={() => setExcluirDe(r)} />
                          </AcoesDaLinha>
                        )}
                      </View>
                    );
                  })}
                </Painel>
              </>
            )}
          </View>
        )}
      </ScrollView>

      {/* Modal marcar como paga */}
      <ModalMarcarPago
        item={despesaSelecionada}
        onClose={() => setDespesaSelecionada(null)}
        onSalvo={aposMarcarPago}
      />

      {/* Modal editar despesa */}
      <ModalEditarDespesa
        item={despesaParaEditar}
        onClose={() => setDespesaParaEditar(null)}
        onSalvo={aposMarcarPago}
      />

      {/* Modal confirmar taxa de cancelamento */}
      <ModalConfirmarTaxa
        item={confirmarTaxaCanc}
        titulo="Confirmar taxa de cancelamento"
        onClose={() => setConfirmarTaxaCanc(null)}
        onConfirmar={metodo => confirmarTaxaCanc && marcarTaxaPaga(confirmarTaxaCanc, metodo)}
      />

      {/* Modal confirmar taxa de reserva */}
      <ModalConfirmarTaxa
        item={confirmarTaxaReserva}
        titulo="Confirmar taxa de reserva"
        onClose={() => setConfirmarTaxaReserva(null)}
        onConfirmar={metodo => confirmarTaxaReserva && marcarReservaPaga(confirmarTaxaReserva, metodo)}
      />

      {/* Retiradas da dona: devolução / converter / excluir */}
      <ModalDevolucaoRetirada
        retirada={devolucaoDe}
        saldo={devolucaoDe ? saldoEmprestimo(Number(devolucaoDe.valor), devPorRetirada[devolucaoDe.id] ?? 0) : 0}
        onClose={() => setDevolucaoDe(null)}
        onSalvo={() => { setDevolucaoDe(null); qc.invalidateQueries({ queryKey: ['fin-retiradas'] }); }}
      />
      <ModalConfirmacaoRetirada
        visivel={!!converterDe}
        titulo={`${converterDe ? formatarMoeda(saldoEmprestimo(Number(converterDe.valor), devPorRetirada[converterDe.id] ?? 0)) : ''} não serão devolvidos`}
        texto="O saldo em aberto vira uma retirada definitiva na data de hoje. Sai do 'a dona deve' e passa a contar em 'Retiradas da dona' no mês atual."
        textoBotao="Converter"
        onClose={() => setConverterDe(null)}
        onConfirmar={async () => {
          if (!converterDe) return;
          const { error } = await supabase.from('retiradas_socia')
            .update({ convertido_em: format(new Date(), 'yyyy-MM-dd') }).eq('id', converterDe.id).select('id');
          if (error) { Alert.alert('Erro', 'Não foi possível converter. Verifique se você é a dona da conta.'); return; }
          setConverterDe(null);
          qc.invalidateQueries({ queryKey: ['fin-retiradas'] });
        }}
      />
      <ModalConfirmacaoRetirada
        visivel={!!excluirDe}
        titulo={excluirDe ? `${excluirDe.tipo === 'emprestimo' ? 'Empréstimo' : 'Retirada'} de ${formatarMoeda(Number(excluirDe.valor))}` : ''}
        texto="Isso apaga o lançamento e todas as devoluções ligadas a ele. Não dá pra desfazer."
        perigo
        textoBotao="Excluir"
        onClose={() => setExcluirDe(null)}
        onConfirmar={async () => {
          if (!excluirDe) return;
          const { error } = await supabase.from('retiradas_socia').delete().eq('id', excluirDe.id).select('id');
          if (error) { Alert.alert('Erro', 'Não foi possível excluir. Verifique se você é a dona da conta.'); return; }
          setExcluirDe(null);
          qc.invalidateQueries({ queryKey: ['fin-retiradas'] });
        }}
      />
    </View>
  );
}

export default comTemaDoUsuario(Financeiro);
