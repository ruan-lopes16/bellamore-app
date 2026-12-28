'use client';

/**
 * @file financeiro/page.tsx
 * Módulo financeiro: KPIs do mês, evolução de 6 meses, top serviços, formas de
 * pagamento, despesas, taxas e retiradas da dona.
 *
 * Todos os números vêm de @shared/kpis-financeiros (as mesmas funções do app
 * mobile, do Dashboard e dos Relatórios), sobre as linhas trazidas por
 * @shared/kpis-financeiros-consultas. Regras: ver o cabeçalho de
 * shared/kpis-financeiros.ts. Datas do mês em Brasília (@shared/periodos).
 */

import { ModalTeclado } from '@/components/ModalTeclado';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useRef, useMemo } from 'react';
import { BarraBusca } from '@/components/BarraBusca';
import { IconePix } from '@/components/IconePix';
import { filtrarPorBusca } from '@shared/busca';
import {
  Plus,
  CheckCircle2, AlertTriangle, Ban, X, Banknote, CreditCard, Gift,
  RefreshCw, Check, Pencil, Trash2,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { VisaoGeralFinanceiro } from '@/components/financeiro/VisaoGeralFinanceiro';
import { SmoothTabs } from '@/components/SmoothTabs';
import { definicaoDespesas } from '@shared/exportacao/financeiro';
import { FinanceMonthCalendar } from '@/components/FinanceMonthCalendar';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { avancarComEnter } from '@/lib/formNav';
import { KpisFinanceiroSkeleton, GraficosDespesasSkeleton } from './FinanceiroSkeleton';
import { format, addMonths, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { buildDespesaPagamentoUpdate, formatValorMonetarioInput, parseValorMonetario, diasParaVencimento, progressoVencimento, calcularRecorrenciaAtePorParcelas, clampParcelaAtual, calcularParcelaDerivada, dividirValorCompra, recorrentesParaLancarNoMes, planejarExclusaoRecorrencia, fimDoMesAnterior, chaveDespesa, montarLancamentosRecorrentes, textoRecorrentesPendentes, textoLancamentoRecorrentes, type DespesaRecorrenteTemplate } from '@shared/despesas';
import { carregarHistoricoRecorrentesMensais, lancarRecorrentesMensais, carregarChavesPuladas, pularMesRecorrente, encerrarSerieRecorrente, carregarSerieRecorrente, excluirRecorrencia } from '@shared/despesas-consultas';
import {
  somaDevolucoesPorRetirada, saldoEmprestimo, saldoDevedorTotal,
  statusParcela, montarRetiradaSociaInsert, montarDevolucaoInsert,
} from '@shared/retiradas-socia';
import {
  limitesMes, somarMeses, uniaoLimites, chaveDoMesExibido, getMonthQueryBounds, hojeBRT,
} from '@shared/periodos';
import {
  calcularKpisFinanceiros, recortarDados, evolucaoMensal, rankingAtendimentos,
  resumoMetodosPagamento, variacaoPercentual, resultadoAposRetiradas, retiradasDoPeriodo,
  listarRetiradasDoPeriodo, KPIS_ZERADOS, cartoesReceitasAvulsas, notaAvulsasNoFechamento, type KpisFinanceiros,
} from '@shared/kpis-financeiros';
import {
  carregarDadosFinanceiros, carregarRetiradas, filtroDespesasDoMes,
} from '@shared/kpis-financeiros-consultas';
import type { RetiradaSociaRow, RetiradaSociaDevolucaoRow } from '@shared/retiradas-socia';
import type {
  TaxaCancelamento, TaxaReserva, RetiradaSocia, RetiradaSociaDevolucao,
  RetiradaSociaTipo, MetodoPagamentoRetirada,
} from '@/types';
import { Secret } from '@/components/privacy';
import { usePermissoes } from '@/components/PermissoesProvider';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { colunaCobrarTaxaExiste } from '@shared/taxas-atendimento';
import { mensagemErroBanco } from '@shared/erros';

import { carregarSaldoEmAberto } from '@shared/saldo-cliente-consultas';
const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type Despesa = {
  id: string; empresa_id?: string; descricao: string; categoria?: string;
  valor: number; recorrente: boolean; periodicidade?: string;
  data_vencimento?: string; data_pagamento?: string; recorrencia_ate?: string;
  parcela_atual?: number; total_parcelas?: number; valor_total_compra?: number;
  created_at?: string;
  status: 'pendente' | 'pago';
};
type TopServico = { nome: string; quantidade: number; receita: number; percentual: number };
type MetodoPag  = { metodo: string; valor: number; quantidade: number; percentual: number };
type RecorrenteTemplate = DespesaRecorrenteTemplate;

// ── Helpers ───────────────────────────────────────────────────

const CATEGORIAS_DESP = [
  'Aluguel', 'Energia', 'Água', 'Internet',
  'Produtos / Insumos', 'Manutenção', 'Marketing', 'Contabilidade', 'Outros',
];
const PERIODICIDADES = [
  { key: 'semanal', label: 'Semanal' },
  { key: 'mensal', label: 'Mensal' },
  { key: 'trimestral', label: 'Trimestral' },
  { key: 'semestral', label: 'Semestral' },
  { key: 'anual', label: 'Anual' },
] as const;

const METODO_CFG: Record<string, { label: string; icon: React.ElementType; bg: string; cor: string }> = {
  pix:      { label: 'PIX / Transferência', icon: IconePix,     bg: '#EEF2FF', cor: '#4F46E5' },
  dinheiro: { label: 'Dinheiro',            icon: Banknote,   bg: '#F0FDF4', cor: '#16A34A' },
  credito:  { label: 'Crédito',             icon: CreditCard, bg: '#FEF3C7', cor: '#D97706' },
  debito:   { label: 'Débito',              icon: CreditCard, bg: '#FDF2F8', cor: '#9D174D' },
  cortesia: { label: 'Cortesia',            icon: Gift,       bg: '#F9FAFB', cor: '#6B7280' },
};

const inputClass = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass = "block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5";

// ── Modal Nova Despesa ────────────────────────────────────────

function NovaDespesaModal({ empresaId, onClose, onSalvo }: {
  empresaId: string; onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const [descricao,     setDescricao]     = useState('');
  const [valor,         setValor]         = useState('');
  const [categoria,     setCategoria]     = useState('');
  const [recorrente,    setRecorrente]    = useState(false);
  const [periodicidade, setPeriodicidade] = useState<'mensal' | 'semanal' | 'trimestral' | 'semestral' | 'anual'>('mensal');
  const [vencimento,    setVencimento]    = useState('');
  const [recorrenciaAte, setRecorrenciaAte] = useState('');
  const [modoRepeticao, setModoRepeticao] = useState<'data' | 'parcelas'>('data');
  const [quantidadeParcelas, setQuantidadeParcelas] = useState('');
  const [contratoEmAndamento, setContratoEmAndamento] = useState(false);
  const [parcelaAtualInput, setParcelaAtualInput] = useState('');
  const [modoValor, setModoValor] = useState<'parcela' | 'total'>('parcela');
  const [valorTotalCompra, setValorTotalCompra] = useState('');
  const [salvando,      setSalvando]      = useState(false);
  const [erro,          setErro]          = useState('');

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setSalvando(true);
    const totalParcelasNum = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
    const parcelaAtualNumRaw = contratoEmAndamento ? (parseInt(parcelaAtualInput, 10) || 1) : 1;
    const parcelaAtualNum = totalParcelasNum > 0 ? clampParcelaAtual(parcelaAtualNumRaw, totalParcelasNum) : parcelaAtualNumRaw;
    const usaValorDividido = recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas' && modoValor === 'total';
    let valorN: number;
    let valorTotalCompraNum: number | null = null;
    if (usaValorDividido) {
      valorTotalCompraNum = parseFloat(valorTotalCompra.replace(',', '.'));
      if (isNaN(valorTotalCompraNum) || valorTotalCompraNum <= 0) {
        setErro('Informe o valor total da compra.'); setSalvando(false); return;
      }
      valorN = dividirValorCompra(valorTotalCompraNum, totalParcelasNum || 1).valorParcelaAtual;
    } else {
      valorN = parseFloat(valor.replace(',', '.'));
      if (isNaN(valorN) || valorN <= 0) {
        setErro('Informe um valor maior que zero.'); setSalvando(false); return;
      }
    }
    if (recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas') {
      if (totalParcelasNum < 1) {
        setErro('Informe a quantidade de parcelas.'); setSalvando(false); return;
      }
      if (!vencimento) {
        setErro('Informe a data de vencimento para calcular o término das parcelas.'); setSalvando(false); return;
      }
    }
    const usaParcelas = periodicidade === 'mensal' && modoRepeticao === 'parcelas' && totalParcelasNum > 0 && !!vencimento;
    const recorrenciaAteFinal = usaParcelas
      ? calcularRecorrenciaAtePorParcelas(vencimento, totalParcelasNum, parcelaAtualNum)
      : recorrenciaAte;
    const { error } = await supabase.from('despesas').insert({
      empresa_id:      empresaId,
      descricao:       descricao.trim(),
      categoria:       categoria || null,
      valor:           valorN,
      recorrente,
      periodicidade:   recorrente ? periodicidade : null,
      data_vencimento: vencimento || null,
      recorrencia_ate: recorrente ? (recorrenciaAteFinal || null) : null,
      parcela_atual:   recorrente && usaParcelas ? parcelaAtualNum : null,
      total_parcelas:  recorrente && usaParcelas ? totalParcelasNum : null,
      valor_total_compra: usaValorDividido ? valorTotalCompraNum : null,
      status:          'pendente',
    });
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    onSalvo();
  }

  const totalParcelasPreview = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
  const valorTotalCompraPreviewNum = parseFloat(valorTotalCompra.replace(',', '.'));
  const valorCalculadoPreview = recorrente && periodicidade === 'mensal' && modoValor === 'total' && totalParcelasPreview > 0 && !isNaN(valorTotalCompraPreviewNum) && valorTotalCompraPreviewNum > 0
    ? dividirValorCompra(valorTotalCompraPreviewNum, totalParcelasPreview).valorParcelaAtual
    : null;

  return (
    <ModalTeclado aria-label="Nova despesa" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <h2 className="font-serif text-xl text-text">Nova despesa</h2>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="overflow-y-auto flex-1 p-5 flex flex-col gap-4">
          <div>
            <label className={labelClass}>Descrição *</label>
            <input value={descricao} onChange={e => setDescricao(e.target.value)}
              placeholder="Ex: Aluguel do espaço" required className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>Valor *</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
              <input value={valorCalculadoPreview !== null ? formatValorMonetarioInput(valorCalculadoPreview) : valor}
                onChange={e => setValor(e.target.value)}
                readOnly={valorCalculadoPreview !== null}
                inputMode="decimal" placeholder="0,00" required
                className={`${inputClass} pl-9 ${valorCalculadoPreview !== null ? 'bg-bg text-text-3' : ''}`}/>
            </div>
          </div>
          <div>
            <label className={labelClass}>Categoria</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS_DESP.map(c => (
                <button key={c} type="button" onClick={() => setCategoria(c === categoria ? '' : c)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    categoria === c
                      ? 'bg-primary text-on-solid border-primary'
                      : 'bg-bg border-border text-text-3 hover:border-accent'
                  }`}>{c}</button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelClass}>Data de vencimento</label>
            <input value={vencimento} onChange={e => setVencimento(e.target.value)}
              type="date" className={inputClass}/>
          </div>
          <div className="border-t border-border pt-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" className="sr-only peer" checked={recorrente} onChange={e => setRecorrente(e.target.checked)} />
              <span aria-hidden="true"
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${
                  recorrente ? 'bg-primary border-primary' : 'border-border bg-bg'
                }`}>
                {recorrente && <Check size={12} strokeWidth={3} className="text-on-solid"/>}
              </span>
              <span className="flex items-center gap-2 text-sm font-semibold text-text-2">
                <RefreshCw size={14} strokeWidth={2} className={recorrente ? 'text-primary' : 'text-text-4'}/>
                Despesa recorrente
              </span>
            </label>
            {recorrente && (
              <div className="flex flex-wrap gap-2 mt-3">
                {PERIODICIDADES.map(p => (
                  <button key={p.key} type="button" onClick={() => setPeriodicidade(p.key)}
                    className={`flex-1 min-w-[90px] py-2 rounded-xl text-xs font-semibold border transition ${
                      periodicidade === p.key
                        ? 'bg-amber-soft border-amber/30 text-amber'
                        : 'bg-bg border-border text-text-3'
                    }`}>{p.label}</button>
                ))}
                <div className="w-full mt-1">
                  <label className={labelClass}>Repetir até (opcional)</label>
                  {periodicidade === 'mensal' && (
                    <div className="flex gap-2 mb-2">
                      <button type="button" onClick={() => setModoRepeticao('data')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          modoRepeticao === 'data' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                        }`}>Por data</button>
                      <button type="button" onClick={() => setModoRepeticao('parcelas')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          modoRepeticao === 'parcelas' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                        }`}>Por quantidade de parcelas</button>
                    </div>
                  )}
                  {periodicidade === 'mensal' && modoRepeticao === 'parcelas' ? (
                    <div className="flex flex-col gap-2">
                      <input value={quantidadeParcelas} onChange={e => setQuantidadeParcelas(e.target.value)}
                        inputMode="numeric" placeholder="Quantidade de parcelas" className={inputClass}/>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setContratoEmAndamento(false)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            !contratoEmAndamento ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Novo</button>
                        <button type="button" onClick={() => setContratoEmAndamento(true)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            contratoEmAndamento ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Já em andamento</button>
                      </div>
                      {contratoEmAndamento && (
                        <input value={parcelaAtualInput} onChange={e => setParcelaAtualInput(e.target.value)}
                          inputMode="numeric" placeholder="Parcela atual" className={inputClass}/>
                      )}
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setModoValor('parcela')}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            modoValor === 'parcela' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Valor da parcela</button>
                        <button type="button" onClick={() => setModoValor('total')}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            modoValor === 'total' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Valor total da compra</button>
                      </div>
                      {modoValor === 'total' && (
                        <input value={valorTotalCompra} onChange={e => setValorTotalCompra(e.target.value)}
                          inputMode="decimal" placeholder="Valor total da compra" className={inputClass}/>
                      )}
                    </div>
                  ) : (
                    <input value={recorrenciaAte} onChange={e => setRecorrenciaAte(e.target.value)}
                      type="date" className={inputClass}/>
                  )}
                </div>
              </div>
            )}
          </div>
          {erro && <p className="text-red text-sm">{erro}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando || !descricao.trim() || (valorCalculadoPreview === null && !valor)}
              className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:bg-primary-dark transition disabled:opacity-50">
              {salvando ? 'Salvando...' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Registrar / Editar retirada da dona ────────────────

const METODOS_RETIRADA: MetodoPagamentoRetirada[] = ['dinheiro', 'pix', 'credito', 'debito', 'cortesia'];

function RetiradaModal({ empresaId, editando, onClose, onSalvo }: {
  empresaId: string;
  editando: RetiradaSocia | null;
  onClose: () => void;
  onSalvo: () => void;
}) {
  useScrollLock();
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const [tipo, setTipo] = useState<RetiradaSociaTipo>(editando?.tipo ?? 'emprestimo');
  const [valor, setValor] = useState(editando ? formatValorMonetarioInput(Number(editando.valor)) : '');
  const [data, setData] = useState(editando?.data ?? hoje);
  const [descricao, setDescricao] = useState(editando?.descricao ?? '');
  const [metodo, setMetodo] = useState<string>(editando?.metodo ?? '');
  const [parcelado, setParcelado] = useState(editando?.parcelado ?? false);
  const [totalParcelas, setTotalParcelas] = useState(editando?.total_parcelas ? String(editando.total_parcelas) : '');
  const [valorParcela, setValorParcela] = useState(editando?.valor_parcela ? formatValorMonetarioInput(Number(editando.valor_parcela)) : '');
  const [primeiraParcela, setPrimeiraParcela] = useState(editando?.primeira_parcela_em ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const valorNum = parseValorMonetario(valor);
  const nParc = parseInt(totalParcelas, 10) || 0;
  const sugestaoParcela = (valorNum && nParc >= 2)
    ? formatValorMonetarioInput(dividirValorCompra(valorNum, nParc).valorBase) : '';

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    const criadoPor = (await supabase.auth.getUser()).data.user?.id ?? null;
    const built = montarRetiradaSociaInsert({
      empresaId, tipo, valorInput: valor, data, descricao,
      metodo: (metodo || null) as MetodoPagamentoRetirada | null,
      parcelado: tipo === 'emprestimo' && parcelado,
      totalParcelasInput: totalParcelas,
      valorParcelaInput: valorParcela || sugestaoParcela,
      primeiraParcelaEm: primeiraParcela,
    }, criadoPor);
    if (!built.ok) { setErro(built.erro); return; }

    setSalvando(true);
    const p = built.payload;
    if (editando) {
      const { error } = await supabase.from('retiradas_socia').update({
        valor: p.valor, data: p.data, descricao: p.descricao, metodo: p.metodo,
        parcelado: p.parcelado, total_parcelas: p.total_parcelas,
        valor_parcela: p.valor_parcela, primeira_parcela_em: p.primeira_parcela_em,
      }).eq('id', editando.id).select('id');
      if (error) { setErro('Não foi possível salvar. Verifique se você é a dona da conta.'); setSalvando(false); return; }
    } else {
      const { error } = await supabase.from('retiradas_socia').insert(p).select('id');
      if (error) { setErro('Não foi possível salvar. Verifique se você é a dona da conta.'); setSalvando(false); return; }
    }
    setSalvando(false);
    onSalvo();
  }

  const chipBase = 'flex-1 px-3 py-2 rounded-xl text-xs font-bold border transition';
  return (
    <ModalTeclado aria-label="Lançamento de retirada" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <h2 className="font-serif text-xl text-text">{editando ? 'Editar lançamento' : 'Registrar retirada'}</h2>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="overflow-y-auto flex-1 p-5 flex flex-col gap-4">
          <div>
            <label className={labelClass}>Tipo</label>
            <div className="flex gap-2">
              <button type="button" disabled={!!editando} onClick={() => setTipo('emprestimo')}
                className={`${chipBase} ${tipo === 'emprestimo' ? 'bg-primary text-on-solid border-primary' : 'bg-bg border-border text-text-3'} disabled:opacity-60`}>
                Empréstimo<span className="block font-normal opacity-80">ela devolve</span>
              </button>
              <button type="button" disabled={!!editando} onClick={() => setTipo('retirada')}
                className={`${chipBase} ${tipo === 'retirada' ? 'bg-primary text-on-solid border-primary' : 'bg-bg border-border text-text-3'} disabled:opacity-60`}>
                Retirada<span className="block font-normal opacity-80">não devolve</span>
              </button>
            </div>
            {editando && <p className="text-[10px] text-text-4 mt-1">O tipo não pode ser alterado. Para mudar, exclua e recrie.</p>}
          </div>

          <div>
            <label className={labelClass}>Valor *</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
              <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" required
                className={`${inputClass} pl-9`}/>
            </div>
          </div>

          <div>
            <label className={labelClass}>Data *</label>
            <input value={data} onChange={e => setData(e.target.value)} type="date" required className={inputClass}/>
          </div>

          <div>
            <label className={labelClass}>Descrição</label>
            <input value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Ex: uso pessoal" className={inputClass}/>
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-2">De onde saiu <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <div className="flex flex-wrap gap-1.5">
              {METODOS_RETIRADA.map(k => (
                <button key={k} type="button" onClick={() => setMetodo(prev => prev === k ? '' : k)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    metodo === k ? 'text-white border-transparent' : 'bg-bg text-text-2 border-border hover:border-primary/40'
                  }`}
                  style={metodo === k ? { backgroundColor: METODO_CFG[k]?.cor } : undefined}>
                  {METODO_CFG[k]?.label ?? k}
                </button>
              ))}
            </div>
          </div>

          {tipo === 'emprestimo' && (
            <div className="border-t border-border pt-4 flex flex-col gap-3">
              <div className="flex gap-2">
                <button type="button" onClick={() => setParcelado(false)}
                  className={`${chipBase} ${!parcelado ? 'bg-primary text-on-solid border-primary' : 'bg-bg border-border text-text-3'}`}>
                  Devolução avulsa
                </button>
                <button type="button" onClick={() => setParcelado(true)}
                  className={`${chipBase} ${parcelado ? 'bg-primary text-on-solid border-primary' : 'bg-bg border-border text-text-3'}`}>
                  Em parcelas
                </button>
              </div>
              {parcelado && (
                <>
                  <div>
                    <label className={labelClass}>Nº de parcelas *</label>
                    <input value={totalParcelas} onChange={e => setTotalParcelas(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric" placeholder="Ex: 3" className={inputClass}/>
                  </div>
                  <div>
                    <label className={labelClass}>Valor da parcela</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                      <input value={valorParcela} onChange={e => setValorParcela(e.target.value)} inputMode="decimal"
                        placeholder={sugestaoParcela || '0,00'} className={`${inputClass} pl-9`}/>
                    </div>
                    <p className="text-[10px] text-text-4 mt-1">Em branco = divide o valor pelas parcelas.</p>
                  </div>
                  <div>
                    <label className={labelClass}>1ª parcela em *</label>
                    <input value={primeiraParcela} onChange={e => setPrimeiraParcela(e.target.value)} type="date" className={inputClass}/>
                  </div>
                </>
              )}
            </div>
          )}

          {erro && <p className="text-red text-sm">{erro}</p>}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando}
              className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Registrar devolução de empréstimo ──────────────────

function DevolucaoModal({ retirada, saldo, empresaId, onClose, onSalvo }: {
  retirada: RetiradaSocia; saldo: number; empresaId: string;
  onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const sugestao = retirada.valor_parcela && saldo > 0
    ? Math.min(Number(retirada.valor_parcela), saldo)
    : saldo;
  const [valor, setValor] = useState(formatValorMonetarioInput(sugestao));
  const [data, setData] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [metodo, setMetodo] = useState<string>('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const valorNum = parseValorMonetario(valor);
  const sobra = valorNum && valorNum > saldo ? valorNum - saldo : 0;

  async function confirmar() {
    setErro('');
    const built = montarDevolucaoInsert(retirada.id, empresaId, valor, data, (metodo || null) as MetodoPagamentoRetirada | null);
    if (!built.ok) { setErro(built.erro); return; }
    setSalvando(true);
    const { error } = await supabase.from('retiradas_socia_devolucoes').insert(built.payload).select('id');
    setSalvando(false);
    if (error) { setErro('Não foi possível salvar. Verifique se você é a dona da conta.'); return; }
    onSalvo();
  }

  return (
    <ModalTeclado aria-label="Registrar devolução" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-xs p-6 max-h-[90dvh] overflow-y-auto">
        <p className="text-xs text-text-4 uppercase tracking-wide font-semibold mb-1">Registrar devolução</p>
        <p className="font-serif text-xl text-text mb-1">Saldo devedor {fmtBRL(saldo)}</p>
        <div className="mt-4 mb-4">
          <label className={labelClass}>Valor devolvido</label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
            <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" className={`${inputClass} pl-9`}/>
          </div>
          {sobra > 0 && <p className="text-[11px] text-amber mt-1">Isso quita o empréstimo e sobra {fmtBRL(sobra)}.</p>}
        </div>
        <div className="mb-4">
          <label className={labelClass}>Data</label>
          <input value={data} onChange={e => setData(e.target.value)} type="date" className={inputClass}/>
        </div>
        <div className="mb-5">
          <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-2">Forma de pagamento <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
          <div className="flex flex-wrap gap-1.5">
            {METODOS_RETIRADA.map(k => (
              <button key={k} type="button" onClick={() => setMetodo(prev => prev === k ? '' : k)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  metodo === k ? 'text-white border-transparent' : 'bg-bg text-text-2 border-border hover:border-primary/40'
                }`}
                style={metodo === k ? { backgroundColor: METODO_CFG[k]?.cor } : undefined}>
                {METODO_CFG[k]?.label ?? k}
              </button>
            ))}
          </div>
        </div>
        {erro && <p className="text-red text-sm mb-2">{erro}</p>}
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
          <button onClick={confirmar} disabled={salvando} className="flex-1 h-10 rounded-xl bg-green text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
            {salvando ? 'Salvando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Converter empréstimo em retirada ───────────────────

function ConverterModal({ retirada, saldo, onClose, onSalvo }: {
  retirada: RetiradaSocia; saldo: number; onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  async function confirmar() {
    setErro(''); setSalvando(true);
    const { error } = await supabase.from('retiradas_socia')
      .update({ convertido_em: format(new Date(), 'yyyy-MM-dd') })
      .eq('id', retirada.id).select('id');
    setSalvando(false);
    if (error) { setErro('Não foi possível converter. Verifique se você é a dona da conta.'); return; }
    onSalvo();
  }

  return (
    <ModalTeclado aria-label="Converter em retirada" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-xs p-6 max-h-[90dvh] overflow-y-auto">
        <p className="text-xs text-text-4 uppercase tracking-wide font-semibold mb-1">Converter em retirada</p>
        <p className="font-serif text-xl text-text mb-3">{fmtBRL(saldo)} não serão devolvidos</p>
        <p className="text-sm text-text-3 mb-5">
          O saldo em aberto vira uma retirada definitiva na data de hoje. Sai do
          &quot;a dona deve&quot; e passa a contar em &quot;Retiradas da dona&quot; no mês atual.
        </p>
        {erro && <p className="text-red text-sm mb-2">{erro}</p>}
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
          <button onClick={confirmar} disabled={salvando} className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
            {salvando ? 'Convertendo...' : 'Converter'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Excluir retirada / empréstimo ──────────────────────

function ExcluirRetiradaModal({ retirada, onClose, onSalvo }: {
  retirada: RetiradaSocia; onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  async function confirmar() {
    setErro(''); setSalvando(true);
    const { error } = await supabase.from('retiradas_socia').delete().eq('id', retirada.id).select('id');
    setSalvando(false);
    if (error) { setErro('Não foi possível excluir. Verifique se você é a dona da conta.'); return; }
    onSalvo();
  }

  return (
    <ModalTeclado aria-label="Excluir retirada" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-xs p-6 max-h-[90dvh] overflow-y-auto">
        <p className="text-xs text-text-4 uppercase tracking-wide font-semibold mb-1">Excluir lançamento</p>
        <p className="font-serif text-xl text-text mb-3">
          {retirada.tipo === 'emprestimo' ? 'Empréstimo' : 'Retirada'} de {fmtBRL(Number(retirada.valor))}
        </p>
        <p className="text-sm text-text-3 mb-5">Isso apaga o lançamento e todas as devoluções ligadas a ele. Não dá pra desfazer.</p>
        {erro && <p className="text-red text-sm mb-2">{erro}</p>}
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
          <button onClick={confirmar} disabled={salvando} className="flex-1 h-10 rounded-xl bg-red text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
            {salvando ? 'Excluindo...' : 'Excluir'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Marcar como pago ────────────────────────────────────

function MarcarPagoModal({ despesa, onClose, onSalvo }: {
  despesa: Despesa; onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const [data,    setData]    = useState(format(new Date(), 'yyyy-MM-dd'));
  const [valor,   setValor]   = useState(formatValorMonetarioInput(Number(despesa.valor)));
  const [salvando,setSalvando]= useState(false);
  const [erro,    setErro]    = useState('');

  async function confirmar() {
    setSalvando(true); setErro('');
    const payload = buildDespesaPagamentoUpdate(data, valor);
    if (!payload) {
      setErro('Informe um valor maior que zero.');
      setSalvando(false);
      return;
    }
    // .select('id'): RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const { data: pagas, error } = await supabase.from('despesas').update(payload).eq('id', despesa.id).select('id');
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    if (!pagas || pagas.length === 0) { setErro('Não foi possível salvar: você não tem permissão para lançar ou editar despesas.'); return; }
    onSalvo();
  }

  return (
    <ModalTeclado aria-label="Marcar despesa como paga" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-xs p-6 max-h-[90dvh] overflow-y-auto">
        <p className="text-xs text-text-4 uppercase tracking-wide font-semibold mb-1">Confirmar pagamento</p>
        <p className="font-serif text-xl text-text mb-4">{despesa.descricao}</p>
        <div className="bg-red-soft rounded-xl p-4 mb-4">
          <label className="block text-xs text-red mb-2 text-center">Valor deste mês</label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-red text-sm font-bold">R$</span>
            <input value={valor} onChange={e => setValor(e.target.value)}
              inputMode="decimal" className={`${inputClass} pl-9 text-center text-2xl font-bold text-red bg-white/70 border-red/20`}/>
          </div>
        </div>
        <div className="mb-5">
          <label className={labelClass}>Data do pagamento</label>
          <input value={data} onChange={e => setData(e.target.value)}
            type="date" className={inputClass}/>
        </div>
        {erro && <p className="text-red text-sm mb-2">{erro}</p>}
        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
            Cancelar
          </button>
          <button onClick={confirmar} disabled={salvando}
            className="flex-1 h-10 rounded-xl bg-green text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
            {salvando ? 'Salvando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Confirmar pagamento de taxa (reserva ou cancelamento) ────────────
// Forma de pagamento é opcional ("quando houver", pedido do usuário): quem
// não sabe ou não quer informar pode confirmar sem escolher nenhum método.

function ConfirmarPagamentoTaxaModal({ titulo, clienteNome, valor, onClose, onConfirmar }: {
  titulo: string; clienteNome: string; valor: number;
  onClose: () => void; onConfirmar: (metodo: string | null) => Promise<void>;
}) {
  useScrollLock();
  const [metodo,   setMetodo]   = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    setSalvando(true);
    await onConfirmar(metodo);
    setSalvando(false);
  }

  return (
    <ModalTeclado aria-label="Confirmar pagamento de taxa" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-xs p-6 max-h-[90dvh] overflow-y-auto">
        <p className="text-xs text-text-4 uppercase tracking-wide font-semibold mb-1">{titulo}</p>
        <p className="font-serif text-xl text-text mb-1">{clienteNome}</p>
        <p className="text-2xl font-bold text-green mb-4">{fmtBRL(valor)}</p>
        <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-2">Forma de pagamento <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
        <div className="flex flex-wrap gap-1.5 mb-5">
          {Object.entries(METODO_CFG).map(([key, cfg]) => (
            <button key={key} type="button"
              onClick={() => setMetodo(prev => prev === key ? null : key)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                metodo === key
                  ? 'text-white border-transparent'
                  : 'bg-bg text-text-2 border-border hover:border-primary/40'
              }`}
              style={metodo === key ? { backgroundColor: cfg.cor } : undefined}>
              {cfg.label}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
            Cancelar
          </button>
          <button onClick={confirmar} disabled={salvando}
            className="flex-1 h-10 rounded-xl bg-green text-on-solid text-sm font-bold hover:opacity-90 transition disabled:opacity-60">
            {salvando ? 'Salvando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}

// ── Modal Editar Despesa ──────────────────────────────────────

function EditarDespesaModal({ despesa, onClose, onSalvo }: {
  despesa: Despesa; onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const { pode } = usePermissoes();
  const podeExcluir = pode('dona');
  const [descricao,     setDescricao]     = useState(despesa.descricao);
  const [valor,         setValor]         = useState(formatValorMonetarioInput(Number(despesa.valor)));
  const [categoria,     setCategoria]     = useState(despesa.categoria ?? '');
  const [recorrente,    setRecorrente]    = useState(despesa.recorrente);
  const [periodicidade, setPeriodicidade] = useState<'mensal' | 'semanal' | 'trimestral' | 'semestral' | 'anual'>(
    (despesa.periodicidade ?? 'mensal') as 'mensal' | 'semanal' | 'trimestral' | 'semestral' | 'anual'
  );
  const [vencimento,    setVencimento]    = useState(despesa.data_vencimento ?? '');
  const [recorrenciaAte, setRecorrenciaAte] = useState(despesa.recorrencia_ate ?? '');
  const [modoRepeticao, setModoRepeticao] = useState<'data' | 'parcelas'>(despesa.total_parcelas ? 'parcelas' : 'data');
  const [quantidadeParcelas, setQuantidadeParcelas] = useState(despesa.total_parcelas ? String(despesa.total_parcelas) : '');
  const [contratoEmAndamento, setContratoEmAndamento] = useState((despesa.parcela_atual ?? 1) > 1);
  const [parcelaAtualInput, setParcelaAtualInput] = useState(despesa.parcela_atual ? String(despesa.parcela_atual) : '');
  const [modoValor, setModoValor] = useState<'parcela' | 'total'>(despesa.valor_total_compra ? 'total' : 'parcela');
  const [valorTotalCompra, setValorTotalCompra] = useState(despesa.valor_total_compra ? formatValorMonetarioInput(Number(despesa.valor_total_compra)) : '');
  const [salvando,      setSalvando]      = useState(false);
  const [excluindo,     setExcluindo]     = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [escopoExc,     setEscopoExc]     = useState<'uma' | 'serie'>('uma');
  const [incluirPagos,  setIncluirPagos]  = useState(false);
  const [serieExc,      setSerieExc]      = useState<{ id: string; status: string; data_vencimento: string | null }[] | null>(null);
  const [erro,          setErro]          = useState('');

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setSalvando(true);
    const totalParcelasNum = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
    const parcelaAtualNumRaw = contratoEmAndamento ? (parseInt(parcelaAtualInput, 10) || 1) : 1;
    const parcelaAtualNum = totalParcelasNum > 0 ? clampParcelaAtual(parcelaAtualNumRaw, totalParcelasNum) : parcelaAtualNumRaw;
    const usaValorDividido = recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas' && modoValor === 'total';
    let valorN: number;
    let valorTotalCompraNum: number | null = null;
    if (usaValorDividido) {
      valorTotalCompraNum = parseFloat(valorTotalCompra.replace(',', '.'));
      if (isNaN(valorTotalCompraNum) || valorTotalCompraNum <= 0) {
        setErro('Informe o valor total da compra.'); setSalvando(false); return;
      }
      valorN = dividirValorCompra(valorTotalCompraNum, totalParcelasNum || 1).valorParcelaAtual;
    } else {
      valorN = parseFloat(valor.replace(',', '.'));
      if (isNaN(valorN) || valorN <= 0) {
        setErro('Informe um valor maior que zero.'); setSalvando(false); return;
      }
    }
    if (recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas') {
      if (totalParcelasNum < 1) {
        setErro('Informe a quantidade de parcelas.'); setSalvando(false); return;
      }
      if (!vencimento) {
        setErro('Informe a data de vencimento para calcular o término das parcelas.'); setSalvando(false); return;
      }
    }
    const usaParcelas = periodicidade === 'mensal' && modoRepeticao === 'parcelas' && totalParcelasNum > 0 && !!vencimento;
    const recorrenciaAteFinal = usaParcelas
      ? calcularRecorrenciaAtePorParcelas(vencimento, totalParcelasNum, parcelaAtualNum)
      : recorrenciaAte;
    const { data: salvas, error } = await supabase.from('despesas').update({
      descricao:       descricao.trim(),
      categoria:       categoria || null,
      valor:           valorN,
      recorrente,
      periodicidade:   recorrente ? periodicidade : null,
      data_vencimento: vencimento || null,
      recorrencia_ate: recorrente ? (recorrenciaAteFinal || null) : null,
      parcela_atual:   recorrente && usaParcelas ? parcelaAtualNum : null,
      total_parcelas:  recorrente && usaParcelas ? totalParcelasNum : null,
      valor_total_compra: usaValorDividido ? valorTotalCompraNum : null,
    }).eq('id', despesa.id).select('id');
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    if (!salvas || salvas.length === 0) { setErro('Não foi possível salvar: você não tem permissão para lançar ou editar despesas.'); return; }
    onSalvo();
  }

  // Excluir despesa é só da dona (policy 'despesas: owner pode deletar'): o botão só aparece
  // para ela, e o .select('id') transforma uma recusa da RLS em mensagem (antes: sucesso falso).
  // Recorrente: mostra o que será apagado (série) e, ao excluir, impede que ela volte no banner.
  useEffect(() => {
    if (!confirmDelete || !despesa.recorrente || !despesa.empresa_id) return;
    let vivo = true;
    carregarSerieRecorrente(supabase, despesa.empresa_id, despesa)
      .then(r => { if (vivo) setSerieExc(r); })
      .catch(e => { if (vivo) setErro((e as Error).message); });
    return () => { vivo = false; };
  }, [confirmDelete]);   // eslint-disable-line react-hooks/exhaustive-deps

  const planoExc = serieExc ? planejarExclusaoRecorrencia(serieExc, escopoExc, despesa.id, incluirPagos) : null;

  async function excluirRecorrente() {
    if (!despesa.empresa_id || !serieExc || !planoExc) return;
    if (planoExc.apagar.length === 0) { setErro('Nada a apagar: os lançamentos pagos são mantidos. Marque "apagar também os pagos" se quiser removê-los.'); return; }
    setExcluindo(true); setErro('');
    try {
      const restantes = serieExc.filter(l => !planoExc.apagar.includes(l.id) && l.data_vencimento)
        .sort((a, b) => (b.data_vencimento ?? '').localeCompare(a.data_vencimento ?? ''));
      await excluirRecorrencia(supabase, despesa.empresa_id, {
        chave: chaveDespesa(despesa), escopo: escopoExc, apagar: planoExc.apagar,
        // Sem vencimento: o mês de hoje em Brasília (em UTC, a noite do último dia caía no mês seguinte).
        mesPulado: despesa.data_vencimento ?? hojeBRT(),
        modeloRestante: restantes[0] ? { id: restantes[0].id, data_vencimento: restantes[0].data_vencimento! } : undefined,
      });
      onSalvo();
    } catch (e) { setErro((e as Error).message); }
    setExcluindo(false);
  }

  async function excluir() {
    if (despesa.recorrente) { await excluirRecorrente(); return; }
    setExcluindo(true); setErro('');
    const { data: apagadas, error } = await supabase.from('despesas').delete().eq('id', despesa.id).select('id');
    setExcluindo(false);
    if (error) { setErro(error.message); return; }
    if (!apagadas || apagadas.length === 0) { setErro('Só a dona pode excluir despesas.'); return; }
    onSalvo();
  }

  const totalParcelasPreview = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
  const valorTotalCompraPreviewNum = parseFloat(valorTotalCompra.replace(',', '.'));
  const valorCalculadoPreview = recorrente && periodicidade === 'mensal' && modoValor === 'total' && totalParcelasPreview > 0 && !isNaN(valorTotalCompraPreviewNum) && valorTotalCompraPreviewNum > 0
    ? dividirValorCompra(valorTotalCompraPreviewNum, totalParcelasPreview).valorParcelaAtual
    : null;

  return (
    <ModalTeclado aria-label="Editar despesa" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <h2 className="font-serif text-xl text-text">Editar despesa</h2>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="overflow-y-auto flex-1 p-5 flex flex-col gap-4">
          <div>
            <label className={labelClass}>Descrição *</label>
            <input value={descricao} onChange={e => setDescricao(e.target.value)}
              placeholder="Ex: Aluguel do espaço" required className={inputClass}/>
          </div>
          <div>
            <label className={labelClass}>Valor *</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
              <input value={valorCalculadoPreview !== null ? formatValorMonetarioInput(valorCalculadoPreview) : valor}
                onChange={e => setValor(e.target.value)}
                readOnly={valorCalculadoPreview !== null}
                inputMode="decimal" placeholder="0,00" required
                className={`${inputClass} pl-9 ${valorCalculadoPreview !== null ? 'bg-bg text-text-3' : ''}`}/>
            </div>
          </div>
          <div>
            <label className={labelClass}>Categoria</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS_DESP.map(c => (
                <button key={c} type="button" onClick={() => setCategoria(c === categoria ? '' : c)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    categoria === c
                      ? 'bg-primary text-on-solid border-primary'
                      : 'bg-bg border-border text-text-3 hover:border-accent'
                  }`}>{c}</button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelClass}>Data de vencimento</label>
            <input value={vencimento} onChange={e => setVencimento(e.target.value)}
              type="date" className={inputClass}/>
          </div>
          <div className="border-t border-border pt-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" className="sr-only peer" checked={recorrente} onChange={e => setRecorrente(e.target.checked)} />
              <span aria-hidden="true"
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${
                  recorrente ? 'bg-primary border-primary' : 'border-border bg-bg'
                }`}>
                {recorrente && <Check size={12} strokeWidth={3} className="text-on-solid"/>}
              </span>
              <span className="flex items-center gap-2 text-sm font-semibold text-text-2">
                <RefreshCw size={14} strokeWidth={2} className={recorrente ? 'text-primary' : 'text-text-4'}/>
                Despesa recorrente
              </span>
            </label>
            {recorrente && (
              <div className="flex flex-wrap gap-2 mt-3">
                {PERIODICIDADES.map(p => (
                  <button key={p.key} type="button" onClick={() => setPeriodicidade(p.key)}
                    className={`flex-1 min-w-[90px] py-2 rounded-xl text-xs font-semibold border transition ${
                      periodicidade === p.key
                        ? 'bg-amber-soft border-amber/30 text-amber'
                        : 'bg-bg border-border text-text-3'
                    }`}>{p.label}</button>
                ))}
                <div className="w-full mt-1">
                  <label className={labelClass}>Repetir até (opcional)</label>
                  {periodicidade === 'mensal' && (
                    <div className="flex gap-2 mb-2">
                      <button type="button" onClick={() => setModoRepeticao('data')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          modoRepeticao === 'data' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                        }`}>Por data</button>
                      <button type="button" onClick={() => setModoRepeticao('parcelas')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          modoRepeticao === 'parcelas' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                        }`}>Por quantidade de parcelas</button>
                    </div>
                  )}
                  {periodicidade === 'mensal' && modoRepeticao === 'parcelas' ? (
                    <div className="flex flex-col gap-2">
                      <input value={quantidadeParcelas} onChange={e => setQuantidadeParcelas(e.target.value)}
                        inputMode="numeric" placeholder="Quantidade de parcelas" className={inputClass}/>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setContratoEmAndamento(false)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            !contratoEmAndamento ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Novo</button>
                        <button type="button" onClick={() => setContratoEmAndamento(true)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            contratoEmAndamento ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Já em andamento</button>
                      </div>
                      {contratoEmAndamento && (
                        <input value={parcelaAtualInput} onChange={e => setParcelaAtualInput(e.target.value)}
                          inputMode="numeric" placeholder="Parcela atual" className={inputClass}/>
                      )}
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setModoValor('parcela')}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            modoValor === 'parcela' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Valor da parcela</button>
                        <button type="button" onClick={() => setModoValor('total')}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            modoValor === 'total' ? 'bg-amber-soft border-amber/30 text-amber' : 'bg-bg border-border text-text-3'
                          }`}>Valor total da compra</button>
                      </div>
                      {modoValor === 'total' && (
                        <input value={valorTotalCompra} onChange={e => setValorTotalCompra(e.target.value)}
                          inputMode="decimal" placeholder="Valor total da compra" className={inputClass}/>
                      )}
                    </div>
                  ) : (
                    <input value={recorrenciaAte} onChange={e => setRecorrenciaAte(e.target.value)}
                      type="date" className={inputClass}/>
                  )}
                </div>
              </div>
            )}
          </div>
          {erro && <p className="text-red text-sm">{erro}</p>}
          {podeExcluir && <div className="border-t border-border pt-3">
            {confirmDelete ? (
              <div className="flex flex-col gap-2">
              {despesa.recorrente && (
                <div className="flex flex-col gap-1.5 text-xs text-text-2">
                  <label className="flex items-center gap-2"><input type="radio" className="accent-primary" checked={escopoExc === 'uma'} onChange={() => setEscopoExc('uma')}/> Só este lançamento (não volta neste mês)</label>
                  <label className="flex items-center gap-2"><input type="radio" className="accent-primary" checked={escopoExc === 'serie'} onChange={() => setEscopoExc('serie')}/> A série inteira (nunca mais é sugerida)</label>
                  {!serieExc && <p className="text-text-4">Carregando lançamentos...</p>}
                  {planoExc && <p className="text-text-3">{planoExc.apagar.length} serão apagados{planoExc.mantidas > 0 ? `, ${planoExc.mantidas} pago${planoExc.mantidas !== 1 ? 's' : ''} mantido${planoExc.mantidas !== 1 ? 's' : ''}` : ''}.</p>}
                  {planoExc && planoExc.pagas > 0 && (
                    <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={incluirPagos} onChange={e => setIncluirPagos(e.target.checked)}/> Apagar também os {planoExc.pagas} pago{planoExc.pagas !== 1 ? 's' : ''}</label>
                  )}
                  {incluirPagos && planoExc && planoExc.pagas > 0 && <p className="text-red">Atenção: lucro e relatórios dos meses passados vão mudar.</p>}
                </div>
              )}
              <div className="flex items-center gap-2">
                <p className="text-xs text-red flex-1">Confirmar exclusão?</p>
                <button type="button" onClick={() => setConfirmDelete(false)}
                  className="px-3 h-8 rounded-lg border border-border text-xs text-text-2 hover:bg-bg transition">Cancelar</button>
                <button type="button" onClick={excluir} disabled={excluindo || (despesa.recorrente && !serieExc)}
                  className="px-3 h-8 rounded-lg bg-red text-on-solid text-xs font-bold hover:opacity-90 transition disabled:opacity-50">
                  {excluindo ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 text-xs text-red font-semibold hover:underline">
                <Trash2 size={12} strokeWidth={2}/> Excluir despesa
              </button>
            )}
          </div>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
              Cancelar
            </button>
            <button type="submit" disabled={salvando || !descricao.trim() || (valorCalculadoPreview === null && !valor)}
              className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:bg-primary-dark transition disabled:opacity-50">
              {salvando ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </ModalTeclado>
  );
}

/** Mês (navegação mês a mês) ou Geral (total de um intervalo, do primeiro registro até hoje). */
/** No celular o seletor vira abas dentro da faixa roxa (mesmo padrão de Serviços e pacotes). */
function AbasVisao({ visao, onChange }: { visao: 'mes' | 'geral'; onChange: (v: 'mes' | 'geral') => void }) {
  return (
    <SmoothTabs variant="underline" className="lg:hidden"
      tabs={[{ key: 'mes', label: 'Mês' }, { key: 'geral', label: 'Geral' }]}
      active={visao} onChange={k => onChange(k as 'mes' | 'geral')} />
  );
}

function SeletorVisao({ visao, onChange }: { visao: 'mes' | 'geral'; onChange: (v: 'mes' | 'geral') => void }) {
  return (
    <div className="hidden lg:inline-flex h-10 p-1 mb-3 rounded-lg border border-border bg-surface" role="group" aria-label="Visão do financeiro">
      {([['mes', 'Mês'], ['geral', 'Geral']] as const).map(([k, rotulo]) => (
        <button key={k} type="button" aria-pressed={visao === k} onClick={() => onChange(k)}
          className={`px-4 rounded-md text-[13px] font-medium whitespace-nowrap transition ${visao === k ? 'text-on-solid' : 'text-text-3 hover:text-text'}`}
          style={visao === k ? { background: 'var(--color-primary)' } : undefined}>
          {rotulo}
        </button>
      ))}
    </div>
  );
}

// ── Tela principal ────────────────────────────────────────────

export default function FinanceiroPage() {
  const empresaAtiva = useEmpresaAtiva();
  const [mesRef,   setMesRef]   = useState(new Date());
  const [visao,    setVisao]    = useState<'mes' | 'geral'>('mes');
  const [empresaId,setEmpresaId]= useState<string | null>(null);
  // Saldo de clientes em aberto (hoje, não depende do mês): já recebido, ainda falta atender. null = sem dado.
  const [saldoEmAberto, setSaldoEmAberto] = useState<number | null>(null);
  useEffect(() => {
    if (!empresaId) return;
    let vivo = true;
    carregarSaldoEmAberto(supabase, empresaId).then(v => { if (vivo) setSaldoEmAberto(v); }).catch(() => { if (vivo) setSaldoEmAberto(null); });
    return () => { vivo = false; };
  }, [empresaId]);
  // As permissões já vêm resolvidas do servidor (contexto), então a 1ª carga não precisa esperar.
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const isOwner = pode('dona');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = avisoExtrasSoProprias(permissoes);
  const podeDespesas = pode('despesas.gerenciar');
  const podeMarcarTaxas = pode('taxas.marcar_pagas');
  // "Dispensar" só existe com a migration 091 (coluna agendamentos.cobrar_taxa_cancelamento), igual ao app.
  const [temColunaCobrar, setTemColunaCobrar] = useState(false);
  useEffect(() => { colunaCobrarTaxaExiste(supabase).then(setTemColunaCobrar).catch(() => setTemColunaCobrar(false)); }, []);
  // Contador de requisições: respostas de cargas antigas (mês trocado rápido) são descartadas.
  const reqRef = useRef(0);
  const [loading,  setLoading]  = useState(true);

  // Dados
  const [kpis,    setKpis]    = useState<KpisFinanceiros>(KPIS_ZERADOS);
  const [kpisAnt, setKpisAnt] = useState<KpisFinanceiros>(KPIS_ZERADOS);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  // Ranking de serviços: calculado na carga (mesma regra do app), exibido em Relatórios.
  const [,              setTopServicos]   = useState<TopServico[]>([]);
  const [metodos,       setMetodos]       = useState<MetodoPag[]>([]);
  const [despesas,      setDespesas]      = useState<Despesa[]>([]);
  const [buscaDespesa,  setBuscaDespesa]  = useState('');
  const [aba, setAba] = useState<'resumo' | 'despesas' | 'retiradas' | 'taxas'>('resumo');
  const despesasVisiveis = useMemo(
    () => filtrarPorBusca(despesas, buscaDespesa, d => [d.descricao, d.categoria]),
    [despesas, buscaDespesa],
  );
  const [taxasCancelamento,      setTaxasCancelamento]      = useState<TaxaCancelamento[]>([]);
  const [taxasReserva,      setTaxasReserva]      = useState<TaxaReserva[]>([]);
  const [evolucao,      setEvolucao]      = useState<{ mes: string; receita: number; comissoes: number; gastos: number }[]>([]);
  const [retiradasTodas, setRetiradasTodas] = useState<RetiradaSocia[]>([]);
  const [retiradasDevs, setRetiradasDevs] = useState<RetiradaSociaDevolucao[]>([]);

  // Modais
  const [modalDespesa, setModalDespesa] = useState(false);
  const [modalRetirada,       setModalRetirada]       = useState(false);
  const [editarRetirada,      setEditarRetirada]      = useState<RetiradaSocia | null>(null);
  const [devolucaoDe,         setDevolucaoDe]         = useState<RetiradaSocia | null>(null);
  const [converterEmRetirada, setConverterEmRetirada] = useState<RetiradaSocia | null>(null);
  const [excluirRetirada,     setExcluirRetirada]     = useState<RetiradaSocia | null>(null);
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const [marcarPago,            setMarcarPago]            = useState<Despesa | null>(null);
  const [confirmarTaxaCanc,     setConfirmarTaxaCanc]     = useState<TaxaCancelamento | null>(null);
  const [confirmarTaxaReserva,  setConfirmarTaxaReserva]  = useState<TaxaReserva | null>(null);
  const [recorrentesParaLancar, setRecorrentesParaLancar] = useState<RecorrenteTemplate[]>([]);
  const [historicoMensal, setHistoricoMensal] = useState<RecorrenteTemplate[]>([]);
  const [lancandoRec,           setLancandoRec]           = useState(false);
  const [editarDespesa,         setEditarDespesa]         = useState<Despesa | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (ativo && user) setEmpresaId(empresaAtiva.empresaId);
    })();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId]);

  // Uma gravação atualiza o mês que continua visível, inclusive se a pessoa já mudou de mês.
  const [revisao, setRevisao] = useState(0);
  function recarregar() {
    setLoading(true);
    setErroCarga(null);
    setRevisao(n => n + 1);
  }

  function trocarMes(passo: number) {
    setLoading(true);
    setErroCarga(null);
    setMesRef(m => addMonths(m, passo));
  }

  useEffect(() => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    async function carregar(empId: string, mes: Date) {
      const chave   = chaveDoMesExibido(mes);
      const periodo = limitesMes(chave);
      const chaves6 = Array.from({ length: 6 }, (_, i) => somarMeses(chave, i - 5));
      const ini = periodo.startIso;
      const fim = periodo.endIso;

      try {
        const [dados, despLista, recMesAnt, taxasLista, reservaLista, retiradasDados, chavesPuladas] = await Promise.all([
          // KPIs do mês, do mês anterior e dos 6 meses do gráfico — uma busca só.
          carregarDadosFinanceiros(supabase, empId, uniaoLimites(limitesMes(chaves6[0]), periodo)),
          // Lista de despesas do mês (pendentes + pagas)
          supabase.from('despesas').select('*')
            .eq('empresa_id', empId)
            .or(filtroDespesasDoMes(periodo))
            .order('status').order('data_vencimento'),
          // Histórico das recorrentes mensais (paginado, regra única de shared)
          carregarHistoricoRecorrentesMensais(supabase, empId, periodo.startDate),
          // Lista de taxas de cancelamento do mês (pendentes + pagas)
          supabase.from('taxas_cancelamento')
            .select('*, cliente:clientes(nome)')
            .eq('empresa_id', empId)
            .neq('status', 'cancelada')
            .gte('created_at', ini).lte('created_at', fim)
            .order('status').order('created_at'),
          // Lista de taxas de reserva do mês. 'cancelada' fica de fora: é o estado
          // terminal das taxas encerradas pelo trigger quando o atendimento acontece
          // (migration 061) — não é cobrança nem dívida.
          supabase.from('taxas_reserva')
            .select('*, cliente:clientes(nome)')
            .eq('empresa_id', empId)
            .neq('status', 'cancelada')
            .gte('created_at', ini).lte('created_at', fim)
            .order('status').order('created_at'),
          // Retiradas/empréstimos da dona — só o owner enxerga (RLS + guarda de UI).
          isOwner
            ? carregarRetiradas(supabase, empId)
            : Promise.resolve({ rows: [] as RetiradaSociaRow[], devs: [] as RetiradaSociaDevolucaoRow[] }),
          // Séries marcadas "pular" neste mês (erro de carga aborta: sem isso o banner sugeriria de novo).
          carregarChavesPuladas(supabase, empId, periodo.startDate),
        ]);

        if (req !== reqRef.current) return;   // resposta velha: outra carga já começou

        // Erro em qualquer consulta direta aborta a carga: sem isso, despesas do mês
        // viram [] e o auto-lançamento proporia duplicar todas as recorrentes.
        for (const r of [despLista, taxasLista, reservaLista]) {
          if (r.error) throw r.error;
        }

        const doMes = recortarDados(dados, periodo);
        setKpis(calcularKpisFinanceiros(dados, periodo));
        setKpisAnt(calcularKpisFinanceiros(dados, limitesMes(somarMeses(chave, -1))));
        setTopServicos(rankingAtendimentos(doMes.agendamentos, 'servico', doMes.servicosExtras).slice(0, 5)
          .map(s => ({ nome: s.nome, quantidade: s.quantidade, receita: s.receita, percentual: Math.round(s.percentual) })));
        setMetodos(resumoMetodosPagamento(doMes.pagamentos));
        setEvolucao(evolucaoMensal(dados, chaves6)
          .map(p => ({ mes: p.rotulo, receita: p.bruto, comissoes: p.comissoes, gastos: p.despesas })));
        setTaxasCancelamento((taxasLista.data ?? []) as TaxaCancelamento[]);
        setTaxasReserva((reservaLista.data ?? []) as TaxaReserva[]);
        setDespesas((despLista.data ?? []) as Despesa[]);

        // Auto-lançamento: regra única (shared/despesas). Só chega aqui se a lista
        // de despesas do mês veio sem erro — com erro, nada é proposto.
        const todasMensais = recMesAnt;
        setRecorrentesParaLancar(recorrentesParaLancarNoMes(todasMensais, (despLista.data ?? []) as Despesa[], periodo.startDate, chavesPuladas));
        setHistoricoMensal(todasMensais);

        setRetiradasTodas(retiradasDados.rows as RetiradaSocia[]);
        setRetiradasDevs(retiradasDados.devs as RetiradaSociaDevolucao[]);
      } catch (e) {
        if (req !== reqRef.current) return;
        // Não deixa números do mês anterior na tela: zera tudo que depende do mês.
        setKpis(KPIS_ZERADOS); setKpisAnt(KPIS_ZERADOS);
        setTopServicos([]); setMetodos([]); setEvolucao([]);
        setDespesas([]); setTaxasCancelamento([]); setTaxasReserva([]);
        setRecorrentesParaLancar([]); setHistoricoMensal([]);
        setRetiradasTodas([]); setRetiradasDevs([]);
        setErroCarga((e as Error).message || 'erro desconhecido');
      }
      if (req === reqRef.current) setLoading(false);
    }

    void carregar(empresaId, mesRef);
    return () => { reqRef.current += 1; };
  }, [empresaId, mesRef, isOwner, revisao]);

  /**
   * "Pagar" direto (padrão do dono, 2026-12): marca a despesa como paga hoje (Brasília) com o valor
   * cadastrado, sem modal, e mostra "Desfazer" por alguns segundos. Valor ou data diferentes: lápis.
   */
  const [pagandoId,    setPagandoId]    = useState<string | null>(null);
  const [desfazerPago, setDesfazerPago] = useState<{ despesa: Despesa } | null>(null);
  const [erroPagar,    setErroPagar]    = useState('');
  useEffect(() => {
    if (!desfazerPago) return;
    const t = setTimeout(() => setDesfazerPago(null), 7000);
    return () => clearTimeout(t);
  }, [desfazerPago]);

  async function pagarDireto(d: Despesa) {
    if (pagandoId) return;
    setPagandoId(d.id); setErroPagar('');
    const payload = buildDespesaPagamentoUpdate(hojeBRT(), formatValorMonetarioInput(Number(d.valor)));
    if (!payload) { setPagandoId(null); setMarcarPago(d); return; }
    // .select('id'): RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const { data: pagas, error } = await supabase.from('despesas').update(payload)
      .eq('id', d.id).eq('status', 'pendente').select('id');
    setPagandoId(null);
    if (error) { setErroPagar(error.message); return; }
    if (!pagas || pagas.length === 0) { setErroPagar('Não foi possível pagar: a despesa mudou ou você não tem permissão.'); recarregar(); return; }
    setDesfazerPago({ despesa: d });
    recarregar();
  }

  async function desfazerPagamento() {
    const alvo = desfazerPago?.despesa;
    if (!alvo) return;
    setDesfazerPago(null);
    const { data: voltou, error } = await supabase.from('despesas')
      .update({ status: 'pendente', data_pagamento: null, valor: alvo.valor })
      .eq('id', alvo.id).eq('status', 'pago').select('id');
    if (error || !voltou || voltou.length === 0) setErroPagar(error?.message ?? 'Não foi possível desfazer o pagamento.');
    recarregar();
  }

  async function lancarRecorrentes() {
    if (!empresaId || erroCarga || loading || lancandoRec || recorrentesParaLancar.length === 0) return;
    setLancandoRec(true);
    const chaveMes = chaveDoMesExibido(mesRef);
    const linhas = montarLancamentosRecorrentes(recorrentesParaLancar, empresaId, chaveMes);
    try {
      // Reconsulta o mês antes de inserir e descarta as que já existem (toque duplo / app em paralelo).
      const { inseridas, jaExistiam } = await lancarRecorrentesMensais(supabase, empresaId, chaveMes, linhas);
      alert(textoLancamentoRecorrentes({ inseridas, jaExistiam }));
    } catch (e) {
      alert(`Erro ao lançar as despesas recorrentes: ${(e as Error).message}`);
    }
    setLancandoRec(false);
    setRecorrentesParaLancar([]);
    recarregar();
  }

  /** Pular este mês / encerrar série de um item do banner. Recarrega ao fim. */
  async function descartarRecorrente(t: RecorrenteTemplate & { id?: string }, acao: 'pular' | 'encerrar') {
    if (!empresaId || erroCarga || loading || lancandoRec) return;
    if (acao === 'encerrar' && !confirm(`Encerrar "${t.descricao}"? Ela não será mais sugerida nos meses seguintes (lançamentos já feitos continuam).`)) return;
    setLancandoRec(true);
    const inicioMes = limitesMes(chaveDoMesExibido(mesRef)).startDate;
    try {
      if (acao === 'pular') await pularMesRecorrente(supabase, empresaId, chaveDespesa(t), inicioMes);
      else if (t.id) await encerrarSerieRecorrente(supabase, empresaId, t.id, fimDoMesAnterior(inicioMes));
    } catch (e) {
      alert(`Erro: ${(e as Error).message}`);
    }
    setLancandoRec(false);
    recarregar();
  }

  async function marcarTaxaPaga(taxa: TaxaCancelamento, metodo: string | null) {
    // `.select()` não é decoração: o RLS de UPDATE de taxas_cancelamento só
    // libera gestor/owner. Sem ele, um clique de profissional não atualiza
    // nada e o Postgres devolve sucesso com zero linhas — a tela recarregava,
    // a taxa continuava pendente e nenhuma mensagem aparecia. Mesmo bug já
    // corrigido em marcarReservaPaga.
    const { data, error } = await supabase.from('taxas_cancelamento')
      .update({ status: 'pago', paga_em: new Date().toISOString(), metodo })
      .eq('id', taxa.id)
      .select('id');
    if (error) { alert(`Erro ao marcar taxa como paga: ${error.message}`); return; }
    if (!data || data.length === 0) {
      alert('Você não tem permissão para marcar taxas como pagas. Peça a um gestor.');
      return;
    }
    setConfirmarTaxaCanc(null);
    recarregar();
  }

  /**
   * "Dispensar" uma taxa de cancelamento pendente: desliga `cobrar_taxa_cancelamento` no atendimento e o
   * trigger (migration 091) encerra a taxa. `.select('id')` + conferência de linhas: o RLS de UPDATE em
   * `agendamentos` recusa sem erro (0 linhas), e sem a 091 a coluna não existe (erro do banco).
   */
  async function dispensarTaxaCancelamento(taxa: TaxaCancelamento) {
    if (!empresaId) return;
    if (!confirm(`Dispensar a taxa de cancelamento de ${fmtBRL(Number(taxa.valor))}?`)) return;
    const { data, error } = await supabase.from('agendamentos')
      .update({ cobrar_taxa_cancelamento: false })
      .eq('id', taxa.agendamento_id)
      .eq('empresa_id', empresaId)
      .select('id');
    if (error) { alert(mensagemErroBanco(error, 'dispensar a taxa')); return; }
    if (!data || data.length === 0) {
      alert('Você não tem permissão para dispensar esta taxa. Peça a um gestor.');
      return;
    }
    recarregar();
  }

  async function marcarReservaPaga(taxa: TaxaReserva, metodo: string | null) {
    // `.select()` não é decoração: o RLS de UPDATE de taxas_reserva só libera
    // gestor/owner. Sem ele, um clique de profissional não atualiza nada e o
    // Postgres devolve sucesso com zero linhas — a tela recarregava, a taxa
    // continuava pendente e nenhuma mensagem aparecia.
    const { data, error } = await supabase.from('taxas_reserva')
      .update({ status: 'pago', paga_em: new Date().toISOString(), metodo })
      .eq('id', taxa.id)
      .select('id');
    if (error) { alert(`Erro ao marcar taxa de reserva como paga: ${error.message}`); return; }
    if (!data || data.length === 0) {
      alert('Você não tem permissão para marcar taxas de reserva como pagas. Peça a um gestor.');
      return;
    }
    setConfirmarTaxaReserva(null);
    recarregar();
  }

  // Números do mês — todos de calcularKpisFinanceiros (mesmos do mobile/Dashboard/Relatórios).
  const receita                = kpis.bruto;
  const taxasCartao            = kpis.taxasCartao;
  const liquidoAposTaxas       = kpis.liquidoAposTaxas;
  const comissoes              = kpis.comissoes;
  const gastos                 = kpis.despesas;
  const lucro                  = kpis.lucro;
  // Extras e taxas avulsas: só dos meses ao vivo (mês importado inteiro → incluídos no fechamento).
  const receitasAvulsas        = cartoesReceitasAvulsas(kpis);
  const notaFechamento         = notaAvulsasNoFechamento(kpis);
  const dReceita   = variacaoPercentual(kpis.bruto,     kpisAnt.bruto);
  const hojeIso           = format(new Date(), 'yyyy-MM-dd');
  const despesasPendentes = despesas.filter(d => d.status === 'pendente');
  const totalPendente     = despesasPendentes.reduce((soma, d) => soma + Number(d.valor), 0);
  const maxEvolucao = Math.max(...evolucao.flatMap(e => [e.receita, e.gastos, e.comissoes ?? 0]), 1);

  // Retiradas/empréstimos da dona. "A dona deve" é saldo HISTÓRICO (todas as
  // retiradas); a lista e o total do mês são recortes do mês exibido.
  const retiradaBounds = getMonthQueryBounds(mesRef);
  const retiradas      = listarRetiradasDoPeriodo(retiradasTodas, retiradaBounds);
  const devPorRetirada = somaDevolucoesPorRetirada(retiradasDevs);
  const aDonaDeve      = saldoDevedorTotal(retiradasTodas, devPorRetirada);
  const retiradasMes   = retiradasDoPeriodo(retiradasTodas, retiradasDevs, retiradaBounds);
  const aposRetiradas  = resultadoAposRetiradas(lucro, retiradasMes);

  if (visao === 'geral') {
    return (
      <div className="bm-page">
        <CabecalhoTela titulo="Financeiro" className="!mb-3" abas={<AbasVisao visao={visao} onChange={setVisao} />} />
        <SeletorVisao visao={visao} onChange={setVisao} />
        {empresaId && <VisaoGeralFinanceiro empresaId={empresaId} />}
      </div>
    );
  }

  return (
    <div className="bm-page">
      {/* Header (padrão do dono, 2026-12): olho no canto; mês em pílula + Exportar na linha de baixo. */}
      <CabecalhoTela titulo="Financeiro" className="!mb-3" abas={<AbasVisao visao={visao} onChange={setVisao} />} />
      <SeletorVisao visao={visao} onChange={setVisao} />
      <FinanceMonthCalendar
        month={mesRef}
        isOpen={calendarioAberto}
        isNextDisabled={false}
        onToggle={() => setCalendarioAberto(open => !open)}
        onPreviousMonth={() => trocarMes(-1)}
        onNextMonth={() => trocarMes(1)}
        acoes={
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoDespesas(format(mesRef, 'yyyy-MM'))}
            getLinhas={() => despesas.map(d => ({ descricao: d.descricao, categoria: d.categoria ?? null, valor: d.valor, vencimento: d.data_vencimento ?? null, pagamento: d.data_pagamento ?? null, pago: d.status === 'pago', recorrente: !!d.recorrente }))}
          />
        }
      />

      {erroCarga && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-xl border border-red/30 bg-red/5 text-sm text-red">
          Não foi possível carregar o financeiro deste mês: {erroCarga}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
          <KpisFinanceiroSkeleton />
          <GraficosDespesasSkeleton />
        </div>
      ) : (() => {
        // Demonstrativo do mês, de cima para baixo (mesmos números do app/Dashboard/Relatórios).
        const kpisFinanceiro = [
          { rotulo: 'Faturamento bruto',  valor: receita,          tipo: 'linha' as const },
          ...receitasAvulsas.map(c => ({ rotulo: `inclui ${c.rotulo.toLowerCase()}`, valor: c.valor, tipo: 'detalhe' as const })),
          { rotulo: 'Taxas de cartão',    valor: -taxasCartao,     tipo: 'linha' as const },
          { rotulo: 'Líquido após taxas', valor: liquidoAposTaxas, tipo: 'subtotal' as const },
          { rotulo: 'Comissões',          valor: -comissoes,       tipo: 'linha' as const },
          { rotulo: 'Despesas pagas',     valor: -gastos,          tipo: 'linha' as const },
          { rotulo: 'Lucro do mês',       valor: lucro,            tipo: 'total' as const },
          ...(isOwner && retiradasMes > 0 ? [
            { rotulo: 'Retiradas da dona', valor: -retiradasMes,  tipo: 'linha' as const },
            { rotulo: 'Após retiradas',    valor: aposRetiradas,  tipo: 'subtotal' as const },
          ] : []),
          // Fora da conta do mês: saldo de hoje que as clientes já pagaram e ainda não usaram.
          ...(saldoEmAberto ? [
            { rotulo: 'Saldo de clientes em aberto hoje (já recebido, falta atender)', valor: saldoEmAberto, tipo: 'detalhe' as const },
          ] : []),
        ];
        const mesAnteriorNome = format(subMonths(mesRef, 1), 'MMMM', { locale: ptBR });
        const vencimentos = [...despesasPendentes]
          .sort((a, b) => (a.data_vencimento ?? '9999').localeCompare(b.data_vencimento ?? '9999'))
          .slice(0, 5);
        const nTaxasPendentes = taxasCancelamento.filter(t => t.status === 'pendente').length + taxasReserva.filter(t => t.status === 'pendente').length;
        const abas = [
          { key: 'resumo', label: 'Resumo' },
          { key: 'despesas', label: despesasPendentes.length > 0 ? <>Despesas <span className="ml-1 text-[11px] text-text-3 tabular-nums">{despesasPendentes.length}</span></> : 'Despesas' },
          ...(isOwner ? [{ key: 'retiradas', label: 'Retiradas da dona' }] : []),
          { key: 'taxas', label: nTaxasPendentes > 0 ? <>Taxas de reserva e cancelamento <span className="ml-1 text-[11px] text-text-3 tabular-nums">{nTaxasPendentes}</span></> : 'Taxas de reserva e cancelamento' },
        ];
        return (
        <>
        <div className="mb-4 overflow-x-auto">
          <SmoothTabs variant="underline" tabs={abas} active={aba} onChange={k => setAba(k as typeof aba)} />
        </div>

        {aba === 'resumo' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
          <section className="bg-surface border border-border rounded-[10px] overflow-hidden">
            <div className="px-5 pt-4 pb-2">
              <h3 className="text-[14.5px] font-semibold text-text">De onde veio e para onde foi</h3>
            </div>
            <div className="px-5 pb-2">
              {kpisFinanceiro.map(l => (
                <div key={l.rotulo}
                  className={`flex items-baseline justify-between gap-3 ${
                    l.tipo === 'detalhe' ? 'py-1 pl-3 text-[12.5px] text-text-3'
                    : l.tipo === 'total' ? 'py-3 mt-1 border-t border-border text-[15px] font-semibold text-text'
                    : l.tipo === 'subtotal' ? 'py-2.5 border-t border-[var(--color-border-soft)] text-[13.5px] font-semibold text-text'
                    : 'py-2 text-[13.5px] text-text-2'}`}>
                  <span className="min-w-0 truncate">{l.rotulo}</span>
                  <span className={`whitespace-nowrap ${l.tipo === 'total' ? 'text-[19px] font-bold' : 'tabular-nums'} ${l.tipo === 'total' && l.valor < 0 ? 'text-red' : ''}`}>
                    <Secret>{l.valor < 0 && l.tipo === 'linha' ? `− ${fmtBRL(-l.valor)}` : fmtBRL(l.valor)}</Secret>
                  </span>
                </div>
              ))}
            </div>
            {(dReceita !== null || notaFechamento || avisoExtras) && (
              <div className="px-5 py-3 border-t border-border text-[12.5px] text-text-3 flex flex-col gap-1" style={{ background: 'var(--color-surface2)' }}>
                {dReceita !== null && (
                  <p>
                    Bruto{' '}
                    <span className={`font-semibold ${dReceita >= 0 ? 'text-green' : 'text-red'}`}><Secret>{dReceita >= 0 ? '+' : ''}{dReceita}%</Secret></span>
                    {' '}em relação a {mesAnteriorNome}.
                  </p>
                )}
                {notaFechamento && <p>{notaFechamento}</p>}
                {avisoExtras && <p>{avisoExtras}</p>}
              </div>
            )}
          </section>

          <div className="flex flex-col gap-4 min-w-0">
        {/* Receita, comissões e despesas dos últimos meses */}
        <section className="bg-surface border border-border rounded-[10px] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mb-4">
            <h3 className="text-[14.5px] font-semibold text-text flex-1">Últimos meses</h3>
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-text-3">
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: 'var(--color-primary)' }}/>Bruto</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: 'var(--color-amber)' }}/>Comissões</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: 'var(--color-ink4)' }}/>Despesas</span>
            </div>
          </div>
          <div className="flex items-end gap-3 h-36">
            {evolucao.map((e, i) => {
              const rH = maxEvolucao > 0 ? (e.receita          / maxEvolucao) * 100 : 0;
              const cH = maxEvolucao > 0 ? ((e.comissoes ?? 0) / maxEvolucao) * 100 : 0;
              const gH = maxEvolucao > 0 ? (e.gastos           / maxEvolucao) * 100 : 0;
              const isAtual = i === evolucao.length - 1;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1.5" title={`${e.mes}: bruto ${fmtBRL(e.receita)} · comissões ${fmtBRL(e.comissoes ?? 0)} · despesas ${fmtBRL(e.gastos)}`}>
                  <div className="w-full flex items-end justify-center gap-[3px] h-28">
                    <div className="w-3 rounded-t-[3px]" style={{ height: `${rH}%`, background: 'var(--color-primary)', opacity: isAtual ? 1 : 0.55 }}/>
                    <div className="w-3 rounded-t-[3px]" style={{ height: `${cH}%`, background: 'var(--color-amber)', opacity: isAtual ? 0.9 : 0.5 }}/>
                    <div className="w-3 rounded-t-[3px]" style={{ height: `${gH}%`, background: 'var(--color-ink4)', opacity: isAtual ? 0.9 : 0.6 }}/>
                  </div>
                  <p className={`text-[11.5px] capitalize ${isAtual ? 'text-text font-semibold' : 'text-text-3'}`}>{e.mes}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Próximos vencimentos */}
        <section className="bg-surface border border-border rounded-[10px] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <h3 className="text-[14.5px] font-semibold text-text">Próximos vencimentos</h3>
            <button type="button" onClick={() => setAba('despesas')} className="text-[12.5px] font-medium text-text-3 hover:text-text">Ver despesas</button>
          </div>
          {vencimentos.length === 0 ? (
            <p className="px-5 py-5 text-[13px] text-text-3">Nenhuma despesa pendente neste mês.</p>
          ) : vencimentos.map(d => {
            const dias = d.data_vencimento ? diasParaVencimento(d.data_vencimento, hojeIso) : null;
            return (
              <div key={d.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-[var(--color-border-soft)] last:border-b-0">
                <p className="flex-1 min-w-0 text-[13.5px] font-medium text-text truncate">{d.descricao}</p>
                {dias !== null && dias < 0 ? (
                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] bg-red-soft text-red whitespace-nowrap">Atrasada</span>
                ) : dias !== null && dias <= 3 ? (
                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] bg-amber-soft text-amber whitespace-nowrap">{dias === 0 ? 'Vence hoje' : `Vence em ${dias} dia${dias === 1 ? '' : 's'}`}</span>
                ) : (
                  <span className="text-[12px] text-text-3 whitespace-nowrap">{d.data_vencimento ? format(new Date(d.data_vencimento + 'T12:00'), 'EEE, dd/MM', { locale: ptBR }) : 'sem data'}</span>
                )}
                <span className="text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap w-24 text-right"><Secret>{fmtBRL(d.valor)}</Secret></span>
                {podeDespesas && (
                  <button type="button" onClick={() => pagarDireto(d)} disabled={!!pagandoId}
                    className="h-8 px-3 rounded-lg border border-border bg-surface text-[12.5px] font-semibold text-text hover:bg-bg disabled:opacity-60 transition flex-shrink-0">
                    {pagandoId === d.id ? '...' : 'Pagar'}
                  </button>
                )}
              </div>
            );
          })}
        </section>

        {/* Formas de pagamento */}
        {metodos.length > 0 && (
          <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
            <h3 className="text-[14.5px] font-semibold text-text px-5 pt-5 pb-4">Formas de pagamento</h3>
            {metodos.map((m, i) => {
              const cfg = METODO_CFG[m.metodo] ?? METODO_CFG.cortesia;
              const Icon = cfg.icon;
              return (
                <div key={m.metodo}
                  className={`flex items-center gap-3 px-5 py-3 ${i < metodos.length - 1 ? 'border-b border-border' : ''}`}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: cfg.bg }}>
                    <Icon size={14} strokeWidth={2} style={{ color: cfg.cor }}/>
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-semibold text-text">{cfg.label}</p>
                    <p className="text-[10px] text-text-4">{m.quantidade} {m.quantidade === 1 ? 'transação' : 'transações'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-text"><Secret>{fmtBRL(m.valor)}</Secret></p>
                    <p className="text-[10px] text-text-4">{m.percentual}%</p>
                  </div>
                </div>
              );
            })}
            <div className="flex h-1.5 mx-4 mb-3 mt-2 rounded-full overflow-hidden">
              {metodos.map(m => {
                const cfg = METODO_CFG[m.metodo];
                return <div key={m.metodo} style={{ flex: m.percentual, backgroundColor: cfg?.cor ?? '#9CA3AF', opacity: 0.6 }}/>;
              })}
            </div>
          </div>
        )}

          </div>
        </div>
        )}

        {aba === 'despesas' && (<>
        {/* Despesas */}
        <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <div>
              <h3 className="text-[14.5px] font-semibold text-text">Despesas</h3>
              {despesasPendentes.length > 0 && (
                <p className="text-[10px] text-text-4 mt-0.5">
                  <Secret>{fmtBRL(totalPendente)}</Secret> pendente · <Secret>{despesasPendentes.length}</Secret> despesa{despesasPendentes.length !== 1 ? 's' : ''}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3">
              {podeDespesas && (
                <button onClick={() => setModalDespesa(true)}
                  className="press flex items-center gap-1.5 px-3 h-8 rounded-lg text-on-solid text-[12.5px] font-semibold"
                  style={{ background: 'var(--color-primary)' }}>
                  <Plus size={13} strokeWidth={2.5}/> Nova
                </button>
              )}
            </div>
          </div>

          {/* Banner: despesas recorrentes não lançadas */}
          {!loading && !erroCarga && recorrentesParaLancar.length > 0 && (
            <div className="flex flex-col gap-2 px-5 py-3 bg-amber-soft border-b border-amber/20">
              {podeDespesas && recorrentesParaLancar.map((t, i) => (
                <div key={chaveDespesa(t) + i} className="flex items-center gap-2 text-xs text-amber">
                  <span className="flex-1 truncate font-semibold">{t.descricao}</span>
                  <button onClick={() => descartarRecorrente(t as RecorrenteTemplate & { id?: string }, 'pular')} disabled={lancandoRec}
                    className="font-bold hover:underline disabled:opacity-50">Pular este mês</button>
                  <button onClick={() => descartarRecorrente(t as RecorrenteTemplate & { id?: string }, 'encerrar')} disabled={lancandoRec}
                    className="font-bold hover:underline disabled:opacity-50">Encerrar série</button>
                </div>
              ))}
            <div className="flex items-center gap-3">
              <RefreshCw size={14} className="text-amber flex-shrink-0" strokeWidth={2.5}/>
              <p className="text-xs text-amber font-semibold flex-1">
                {textoRecorrentesPendentes(recorrentesParaLancar.length)}
              </p>
              {podeDespesas && (
                <button onClick={lancarRecorrentes} disabled={lancandoRec}
                  className="flex-shrink-0 text-xs font-bold text-amber hover:underline disabled:opacity-50">
                  {lancandoRec ? 'Lançando...' : 'Lançar agora'}
                </button>
              )}
            </div>
            </div>
          )}

          {loading ? (
            <div className="p-5 flex flex-col gap-2">{[1,2,3].map(i => <div key={i} className="h-12 bg-bg rounded-lg animate-pulse"/>)}</div>
          ) : despesas.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-text-4 italic mb-2">Nenhuma despesa neste mês.</p>
              {podeDespesas && (
                <button onClick={() => setModalDespesa(true)} className="text-accent text-sm font-semibold hover:underline">
                  + Registrar despesa
                </button>
              )}
            </div>
          ) : (<>
            <div className="px-4 pt-3 pb-1">
              <BarraBusca valor={buscaDespesa} onChange={setBuscaDespesa} placeholder="Buscar despesa ou categoria"/>
            </div>
            {despesasVisiveis.length === 0 && (
              <p className="p-6 text-center text-sm text-text-4">Nenhuma despesa encontrada para “{buscaDespesa.trim()}”.</p>
            )}
            {despesasVisiveis.map((d, i) => {
              const vencimentoPendente = d.status === 'pendente' ? d.data_vencimento : undefined;
              const dias = vencimentoPendente
                ? diasParaVencimento(vencimentoPendente, hojeIso)
                : null;
              const progresso = vencimentoPendente
                ? progressoVencimento(d.created_at ?? hojeIso, vencimentoPendente, hojeIso)
                : null;
              const labelDias = dias === null ? '' :
                dias < 0 ? `atrasada há ${Math.abs(dias)} dia${Math.abs(dias) === 1 ? '' : 's'}` :
                dias === 0 ? 'vence hoje' :
                `faltam ${dias} dia${dias === 1 ? '' : 's'}`;

              return (
                <div key={d.id}
                  className={`relative flex items-center gap-2 px-4 py-3 ${i < despesasVisiveis.length - 1 ? 'border-b border-border' : ''}`}>
                  {/* Sem ícone de alerta (padrão do dono, 2026-12): "Pagar" direto e lápis para editar. */}
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-text truncate">{d.descricao}</p>
                    <p className="text-[11px] text-text-3 mt-0.5">
                      {d.status === 'pago'
                        ? `Pago ${d.data_pagamento ? format(new Date(d.data_pagamento + 'T12:00'), 'dd/MM') : ''}`
                        : `Vence ${d.data_vencimento ? format(new Date(d.data_vencimento + 'T12:00'), 'dd/MM') : 'sem data'}`
                      }
                      {d.recorrente && <> · <span className="font-semibold text-text-2">Recorrente</span></>}
                      {(() => {
                        let parcela = '';
                        if (d.total_parcelas) parcela = `(${d.parcela_atual ?? 1}/${d.total_parcelas})`;
                        else if (d.recorrente && d.periodicidade === 'mensal' && d.recorrencia_ate && d.data_vencimento) {
                          const derivada = calcularParcelaDerivada(d.descricao, d.categoria, d.data_vencimento, d.recorrencia_ate, historicoMensal);
                          if (derivada) parcela = `(${derivada.atual}/${derivada.total})`;
                        }
                        return parcela ? <> · <span className="font-semibold text-text-2">{parcela}</span></> : null;
                      })()}
                      {labelDias && <span className={dias !== null && dias < 0 ? 'text-red font-semibold' : ''}>{` · ${labelDias}`}</span>}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[13.5px] font-semibold text-text tabular-nums whitespace-nowrap"><Secret>{fmtBRL(d.valor)}</Secret></p>
                    {d.status === 'pago' && (
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] bg-green-soft text-green">Pago</span>
                    )}
                  </div>
                  {podeDespesas && (
                    <button
                      type="button"
                      onClick={() => setEditarDespesa(d)}
                      aria-label={`Editar despesa ${d.descricao}`}
                      title="Editar despesa"
                      className="w-9 h-9 rounded-[10px] border border-border bg-surface flex items-center justify-center text-text-2 hover:bg-bg transition flex-shrink-0">
                      <Pencil size={15} strokeWidth={2}/>
                    </button>
                  )}
                  {podeDespesas && d.status === 'pendente' && (
                    <button
                      type="button"
                      onClick={() => pagarDireto(d)}
                      disabled={!!pagandoId}
                      className="h-9 px-3.5 rounded-lg border border-border bg-surface text-text text-[12.5px] font-semibold hover:bg-bg flex-shrink-0 disabled:opacity-60 transition">
                      {pagandoId === d.id ? '...' : 'Pagar'}
                    </button>
                  )}
                  {progresso !== null && (
                    <div className="absolute left-4 right-4 bottom-0 h-0.5 rounded-full overflow-hidden bg-border">
                      <div className={`h-full ${dias !== null && dias < 0 ? 'bg-red' : 'bg-amber'}`} style={{ width: `${progresso * 100}%` }}/>
                    </div>
                  )}
                </div>
              );
            })}
          </>)}
        </div>

        </>)}

        {aba === 'retiradas' && isOwner && (<>
        {/* Retiradas e empréstimos da dona — só o owner */}
        {isOwner && (
          <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border gap-3">
              <div className="min-w-0">
                <h3 className="text-[14.5px] font-semibold text-text">Retiradas da dona</h3>
                <p className="text-[11px] text-text-4 mt-0.5">
                  {aDonaDeve > 0 ? <>A dona deve ao estúdio: <Secret>{fmtBRL(aDonaDeve)}</Secret></> : 'Nenhum empréstimo em aberto'}
                  {retiradasMes > 0 && <> · Retiradas no mês: <Secret>{fmtBRL(retiradasMes)}</Secret></>}
                </p>
              </div>
              <button
                onClick={() => setModalRetirada(true)}
                className="press flex items-center gap-1.5 px-3 h-8 rounded-lg text-on-solid text-[12.5px] font-semibold flex-shrink-0"
                style={{ background: 'var(--color-primary)' }}>
                <Plus size={12}/> Registrar
              </button>
            </div>

            {retiradas.length === 0 ? (
              <p className="px-5 py-6 text-sm text-text-4">Nenhuma retirada ou empréstimo neste mês.</p>
            ) : retiradas.map((r, i) => {
              const devolvido = devPorRetirada[r.id] ?? 0;
              const saldo = saldoEmprestimo(r.valor, devolvido);
              const parc = (r.tipo === 'emprestimo' && r.parcelado && r.valor_parcela && r.primeira_parcela_em)
                ? statusParcela(r.valor_parcela, r.primeira_parcela_em, r.total_parcelas ?? 0, devolvido, hojeIso)
                : null;
              const quitado = r.tipo === 'emprestimo' && (!!r.convertido_em || saldo <= 0);
              const podeAgir = r.tipo === 'emprestimo' && !quitado;
              const parcelaLabel = parc
                ? Math.min(parc.parcelasQuitadas + (parc.proximaParcelaEm ? 1 : 0), r.total_parcelas ?? 0)
                : 0;
              return (
                <div key={r.id}
                  className={`flex items-start gap-2 px-4 py-3 ${i < retiradas.length - 1 ? 'border-b border-border' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] ${
                        r.tipo === 'emprestimo' ? 'bg-amber-soft text-amber' : 'bg-green-soft text-green'
                      }`}>
                        {r.tipo === 'emprestimo' ? 'Empréstimo' : 'Retirada'}
                      </span>
                      <span className="text-sm font-bold text-text"><Secret>{fmtBRL(r.valor)}</Secret></span>
                      <span className="text-[10px] text-text-4">
                        {format(new Date(r.data + 'T12:00'), 'dd/MM/yyyy')}
                        {r.metodo && ` · ${METODO_CFG[r.metodo]?.label ?? r.metodo}`}
                      </span>
                    </div>
                    {r.descricao && <p className="text-xs text-text-3 truncate mt-0.5">{r.descricao}</p>}
                    {r.tipo === 'emprestimo' && !r.convertido_em && (
                      <p className="text-[11px] text-text-4 mt-0.5">
                        Devolvido <Secret>{fmtBRL(devolvido)}</Secret> de <Secret>{fmtBRL(r.valor)}</Secret> · saldo <Secret>{fmtBRL(saldo)}</Secret>
                        {parc && <> · Parcela <Secret>{parcelaLabel}/{r.total_parcelas}</Secret></>}
                        {parc?.atrasada && <span className="text-red font-bold"> · atrasada</span>}
                        {quitado && <span className="text-green font-bold"> · quitado</span>}
                      </p>
                    )}
                    {r.convertido_em && (
                      <p className="text-[11px] text-text-4 mt-0.5">
                        Convertido em retirada em {format(new Date(r.convertido_em + 'T12:00'), 'dd/MM/yyyy')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 flex-shrink-0">
                    {podeAgir && (
                      <>
                        <button onClick={() => setDevolucaoDe(r)} title="Registrar devolução"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:bg-bg hover:text-text-2 transition">
                          <RefreshCw size={12} strokeWidth={2}/>
                        </button>
                        <button onClick={() => setConverterEmRetirada(r)} title="Converter saldo em retirada"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:bg-bg hover:text-text-2 transition">
                          <Ban size={12} strokeWidth={2}/>
                        </button>
                      </>
                    )}
                    <button onClick={() => setEditarRetirada(r)} title="Editar"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:bg-bg hover:text-text-2 transition">
                      <Pencil size={12} strokeWidth={2}/>
                    </button>
                    <button onClick={() => setExcluirRetirada(r)} title="Excluir"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:bg-bg hover:text-red transition">
                      <Trash2 size={12} strokeWidth={2}/>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>)}

        {aba === 'taxas' && (
          <div className="flex flex-col gap-4">
            {taxasCancelamento.length === 0 && taxasReserva.length === 0 && (
              <p className="bg-surface border border-border rounded-[10px] px-5 py-6 text-[13px] text-text-3">Nenhuma taxa de reserva ou cancelamento neste mês.</p>
            )}
        {/* Taxas de cancelamento */}
        {taxasCancelamento.length > 0 && (
          <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="text-[14.5px] font-semibold text-text">Taxas de cancelamento</h3>
              <span className="text-xs text-text-4">{taxasCancelamento.length} lançamento(s)</span>
            </div>
            {taxasCancelamento.map((t, i) => (
              <div key={t.id}
                className={`flex items-center gap-2 px-4 py-3 ${i < taxasCancelamento.length - 1 ? 'border-b border-border' : ''}`}>
                <button type="button" disabled={t.status !== 'pendente' || !podeMarcarTaxas}
                  className={`flex text-left items-center gap-3 flex-1 min-w-0 rounded-lg ${t.status === 'pendente' && podeMarcarTaxas ? 'cursor-pointer hover:bg-bg transition' : ''}`}
                  onClick={() => t.status === 'pendente' && podeMarcarTaxas && setConfirmarTaxaCanc(t)}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${t.status === 'pago' ? 'bg-green-soft' : 'bg-amber-soft'}`}>
                    {t.status === 'pago'
                      ? <CheckCircle2 size={14} strokeWidth={2} className="text-green"/>
                      : <AlertTriangle size={14} strokeWidth={2} className="text-amber"/>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-text truncate">{t.cliente?.nome ?? 'Cliente'}</p>
                    <p className="text-[10px] text-text-4 mt-0.5">
                      {t.status === 'pago'
                        ? `Pago ${t.paga_em ? format(new Date(t.paga_em), 'dd/MM') : ''}${t.metodo ? ` · ${METODO_CFG[t.metodo]?.label ?? t.metodo}` : ''}`
                        : `Gerada ${format(new Date(t.created_at), 'dd/MM')}`
                      }
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[13.5px] font-semibold text-text tabular-nums"><Secret>{fmtBRL(t.valor)}</Secret></p>
                    <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] ${
                      t.status === 'pago' ? 'bg-green-soft text-green' : 'bg-amber-soft text-amber'
                    }`}>
                      {t.status === 'pago' ? 'Paga' : 'Pendente'}
                    </span>
                  </div>
                </button>
                {t.status === 'pendente' && podeMarcarTaxas && temColunaCobrar && (
                  <button type="button" onClick={() => dispensarTaxaCancelamento(t)}
                    className="flex-shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-border bg-bg text-text-2 hover:border-primary/40 transition">
                    Dispensar
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Taxas de reserva */}
        {taxasReserva.length > 0 && (
          <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="text-[14.5px] font-semibold text-text">Taxas de reserva</h3>
              <span className="text-xs text-text-4">{taxasReserva.length} lançamento(s)</span>
            </div>
            {taxasReserva.map((t, i) => (
              <div key={t.id}
                className={`flex items-center gap-2 px-4 py-3 ${i < taxasReserva.length - 1 ? 'border-b border-border' : ''}`}>
                <button type="button" disabled={t.status !== 'pendente' || !podeMarcarTaxas}
                  className={`flex text-left items-center gap-3 flex-1 min-w-0 rounded-lg ${t.status === 'pendente' && podeMarcarTaxas ? 'cursor-pointer hover:bg-bg transition' : ''}`}
                  onClick={() => t.status === 'pendente' && podeMarcarTaxas && setConfirmarTaxaReserva(t)}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    t.status === 'pago' ? 'bg-green-soft' : t.status === 'retida' ? 'bg-border' : 'bg-amber-soft'
                  }`}>
                    {t.status === 'pago'
                      ? <CheckCircle2 size={14} strokeWidth={2} className="text-green"/>
                      : t.status === 'retida'
                        ? <Ban size={14} strokeWidth={2} className="text-text-3"/>
                        : <AlertTriangle size={14} strokeWidth={2} className="text-amber"/>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-text truncate">{t.cliente?.nome ?? 'Cliente'}</p>
                    <p className="text-[10px] text-text-4 mt-0.5">
                      {t.paga_em
                        ? `Pago ${format(new Date(t.paga_em), 'dd/MM')}${t.metodo ? ` · ${METODO_CFG[t.metodo]?.label ?? t.metodo}` : ''}`
                        : t.status === 'retida' ? 'Retida sem pagamento prévio' : `Gerada ${format(new Date(t.created_at), 'dd/MM')}`
                      }
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[13.5px] font-semibold text-text tabular-nums"><Secret>{fmtBRL(t.valor)}</Secret></p>
                    <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded-[5px] ${
                      t.status === 'pago' ? 'bg-green-soft text-green' : t.status === 'retida' ? 'bg-border text-text-3' : 'bg-amber-soft text-amber'
                    }`}>
                      {t.status === 'pago' ? 'Paga' : t.status === 'retida' ? 'Retida' : 'Pendente'}
                    </span>
                  </div>
                </button>
              </div>
            ))}
          </div>
        )}

          </div>
        )}
        </>
        );
      })()}

      {modalDespesa && empresaId && (
        <NovaDespesaModal empresaId={empresaId} onClose={() => setModalDespesa(false)} onSalvo={() => { setModalDespesa(false); recarregar(); }}/>
      )}
      {(desfazerPago || erroPagar) && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl text-sm font-semibold"
          style={{ bottom: 'calc(var(--bm-mobile-nav-space, 0px) + 16px)', background: erroPagar ? 'var(--color-rose)' : 'var(--color-ink)', color: '#fff', maxWidth: 'calc(100vw - 32px)' }}>
          {erroPagar ? (
            <>
              <span>{erroPagar}</span>
              <button type="button" onClick={() => setErroPagar('')} className="underline font-bold">Ok</button>
            </>
          ) : (
            <>
              <span className="truncate">Paga: {desfazerPago?.despesa.descricao}</span>
              <button type="button" onClick={desfazerPagamento} className="font-bold" style={{ color: '#C9B3FF' }}>Desfazer</button>
            </>
          )}
        </div>
      )}

      {marcarPago && (
        <MarcarPagoModal despesa={marcarPago} onClose={() => setMarcarPago(null)} onSalvo={() => { setMarcarPago(null); recarregar(); }}/>
      )}
      {editarDespesa && (
        <EditarDespesaModal despesa={editarDespesa} onClose={() => setEditarDespesa(null)} onSalvo={() => { setEditarDespesa(null); recarregar(); }}/>
      )}
      {(modalRetirada || editarRetirada) && empresaId && (
        <RetiradaModal
          empresaId={empresaId}
          editando={editarRetirada}
          onClose={() => { setModalRetirada(false); setEditarRetirada(null); }}
          onSalvo={() => { setModalRetirada(false); setEditarRetirada(null); recarregar(); }}
        />
      )}
      {devolucaoDe && empresaId && (
        <DevolucaoModal
          retirada={devolucaoDe} empresaId={empresaId}
          saldo={saldoEmprestimo(Number(devolucaoDe.valor), devPorRetirada[devolucaoDe.id] ?? 0)}
          onClose={() => setDevolucaoDe(null)}
          onSalvo={() => { setDevolucaoDe(null); recarregar(); }}
        />
      )}
      {converterEmRetirada && (
        <ConverterModal
          retirada={converterEmRetirada}
          saldo={saldoEmprestimo(Number(converterEmRetirada.valor), devPorRetirada[converterEmRetirada.id] ?? 0)}
          onClose={() => setConverterEmRetirada(null)}
          onSalvo={() => { setConverterEmRetirada(null); recarregar(); }}
        />
      )}
      {excluirRetirada && (
        <ExcluirRetiradaModal
          retirada={excluirRetirada}
          onClose={() => setExcluirRetirada(null)}
          onSalvo={() => { setExcluirRetirada(null); recarregar(); }}
        />
      )}
      {confirmarTaxaCanc && (
        <ConfirmarPagamentoTaxaModal
          titulo="Confirmar taxa de cancelamento"
          clienteNome={confirmarTaxaCanc.cliente?.nome ?? 'Cliente'}
          valor={confirmarTaxaCanc.valor}
          onClose={() => setConfirmarTaxaCanc(null)}
          onConfirmar={metodo => marcarTaxaPaga(confirmarTaxaCanc, metodo)}
        />
      )}
      {confirmarTaxaReserva && (
        <ConfirmarPagamentoTaxaModal
          titulo="Confirmar taxa de reserva"
          clienteNome={confirmarTaxaReserva.cliente?.nome ?? 'Cliente'}
          valor={confirmarTaxaReserva.valor}
          onClose={() => setConfirmarTaxaReserva(null)}
          onConfirmar={metodo => marcarReservaPaga(confirmarTaxaReserva, metodo)}
        />
      )}
    </div>
  );
}
