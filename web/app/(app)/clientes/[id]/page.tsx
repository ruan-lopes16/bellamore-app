'use client';

import { EntradaData } from '@/components/EntradaData';
import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Phone, Edit3, Trash2, ShieldCheck, X, AlertCircle, Archive, RotateCcw, Plus, ArrowLeft, CalendarDays, CalendarPlus, ChevronRight, Info, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import type { Cliente } from '@/types';
import { format, addMinutes } from 'date-fns';
import { maskPhone } from '@/lib/masks';
import { avancarComEnter } from '@/lib/formNav';
import { useAgora } from '@/lib/useAgora';
import { useAtalhos } from '@/lib/useAtalhos';
import { ptBR } from 'date-fns/locale';
import { Sk } from '@/components/Skeleton';
import PerfilClienteSkeleton from './PerfilClienteSkeleton';
import { Secret, PrivacyToggle } from '@/components/privacy';
import { SearchSelect } from '@/components/SearchSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SaldoCliente } from '@/components/SaldoCliente';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { IconeWhats } from '@/components/IconeWhats';
import { ObservacoesDoHorario } from '@/components/observacoes/LeituraObservacao';
import { ObservacoesDaCliente, useContagemObs } from '@/components/observacoes/ObservacoesDaCliente';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { MenuSuspenso, type ItemMenu } from '@/components/MenuSuspenso';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { VenderPacoteModal, type PacoteParaVenda } from '@/components/pacotes/VenderPacoteModal';
import { buildTaxaReservaInsert, validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { buildCreditoSaldoInsert, validadePadrao, MSG_VALIDADE_INVALIDA } from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarValidadePadraoEmpresa, lancarCredito } from '@shared/saldo-cliente-consultas';
import { PagamentoAdiantadoCampo } from '@/components/PagamentoAdiantadoCampo';
import {
  montarAgendamento, valorDigitadoValido, instanteBRT, conflitosDeHorario, instanteNoPassado,
  msgConflito, MSG_HORARIO_PASSADO,
} from '@shared/agenda';
import { chaveDiaBRT, horaBRT, hojeBRT, rotuloDiaCurto } from '@shared/periodos';
import { parseValorBR } from '@shared/comanda-fechamento';
import { valorTaxaReservaSugerida } from '@shared/taxas-atendimento';
import { mensagemErroBanco } from '@shared/erros';
import { novoUuid } from '@shared/uuid';
import { podeArquivarCliente, podeEditarAnamnese, opcoesRemoverCliente } from '@shared/permissoes';
import {
  aniversarioParaGravar, nomeClienteValido, parseEndereco, serializarEndereco,
  partesAniversario, diasNoMes, idadeCliente, erroTelefoneCliente, erroEmailCliente, contatosCliente, textoAniversarioCliente,
} from '@shared/clientes';
import { calcularPacotesAtivosCliente, type PacoteClienteOpt } from '@shared/pacotes';
import { carregarCandidatosVinculo, carregarCatalogoPacotes } from '@shared/pacotes-consultas';
import {
  ANAMNESE_VAZIA, normalizarAnamnese, anamnesePreenchida, restricoesAnamnese, ehRestricao,
  PERGUNTAS_SIM_NAO, PERGUNTAS_OPCOES, TEXTO_DECLARACAO, type AnamneseRespostas,
} from '@shared/anamnese';
import type { DetalheAtendimento } from '@shared/atendimento-detalhe';
import { carregarDetalheAtendimento } from '@shared/atendimento-detalhe-consultas';
import { ConteudoComanda } from '@/components/ConteudoComanda';
import {
  carregarHistoricoCliente, arquivarCliente, reativarCliente, clienteTemHistorico, excluirCliente,
  MSG_EXCLUSAO_COM_HISTORICO, type ItemHistorico,
} from '@shared/clientes-consultas';
import {
  kpisPerfilCliente, tagsPerfilCliente, AVISO_CLIENTE_ARQUIVADA, type Agregado,
} from '@shared/clientes-segmentos';
import { apoioKpisCliente, proximoHorario } from '@shared/clientes-ficha';
import { HistoricoCliente, type AberturaDetalhe } from './HistoricoCliente';
import { COR_TAG_CLIENTE, COR_TAG_CLIENTE_PADRAO } from '../corTagCliente';

const supabase = createClient();

type Endereco = { logradouro: string; numero: string; bairro: string; complemento: string };

/** Mês/dia do aniversário como strings sem zero à esquerda ("3", "7"), para o rascunho do formulário. */
function nascPartes(data?: string | null): { nascMes: string; nascDia: string } {
  const { mes, dia } = partesAniversario(data);
  return { nascMes: mes ? String(Number(mes)) : '', nascDia: dia ? String(Number(dia)) : '' };
}

/** Campo que abre pronto para digitar no computador. No toque não, para o teclado não cobrir a tela. */
function focarComMouse(campo: HTMLInputElement | null) {
  if (campo && window.matchMedia?.('(pointer: fine)').matches) campo.focus();
}

type ServicoOpt = { id: string; nome: string; preco: number; duracao_minutos: number };

// ── Modal: novo agendamento com cliente pré-selecionado ───────

type MetodoPagTaxa = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia';
/** Formas de pagamento da taxa de reserva quando marcada como já cobrada — mesmas 5 opções de `pagamentos.metodo` usadas no checkout da comanda. */
const METODOS_TAXA: { key: MetodoPagTaxa; label: string }[] = [
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'pix',      label: 'Pix' },
  { key: 'credito',  label: 'Crédito' },
  { key: 'debito',   label: 'Débito' },
  { key: 'cortesia', label: 'Cortesia' },
];

function NovoAgModal({ empresaId, clienteId, clienteNome, onClose, onSalvo }: {
  empresaId: string; clienteId: string; clienteNome: string;
  onClose: () => void; onSalvo: () => void;
}) {
  useScrollLock();
  const { pode } = usePermissoes();
  const podeOutras = pode('agenda.gerenciar_outras');
  const [profissionais, setProfissionais] = useState<{ id: string; nome: string }[]>([]);
  const [servicos,      setServicos]      = useState<ServicoOpt[]>([]);
  const [servicoId,  setServicoId]  = useState('');
  const [profId,     setProfId]     = useState('');
  const [data,       setData]       = useState(format(new Date(), 'yyyy-MM-dd'));
  const [hora,       setHora]       = useState('09:00');
  const [duracao,    setDuracao]    = useState(60);
  const [valor,      setValor]      = useState('');
  const [obs,        setObs]        = useState('');
  /** Com a 115, a observação do serviço aparece no formulário e este texto vira o recado só do horário. */
  const { disponivel: temObsPorServico } = useModelosObs();
  const [salvando,   setSalvando]   = useState(false);
  const [erro,       setErro]       = useState('');

  // Taxa de reserva (configurada pela empresa, pré-preenchida ao escolher o serviço).
  // `aplicarTaxaReserva` é o switch "Cobrar taxa de reserva neste atendimento": nasce ligado
  // (a chave geral da empresa é o padrão) e, desligado, nenhuma linha de `taxas_reserva` é criada.
  const [taxaReservaCfg, setTaxaReservaCfg] = useState<{ ativa: boolean; modo: 'percentual' | 'fixo'; valor: number }>({ ativa: false, modo: 'percentual', valor: 0 });
  const [aplicarTaxaReserva, setAplicarTaxaReserva] = useState(true);
  const [taxaReserva,        setTaxaReserva]        = useState('0');
  const [taxaEditadaManual, setTaxaEditadaManual] = useState(false);
  const [taxaReservaCobrada, setTaxaReservaCobrada] = useState(false);
  const [taxaReservaMetodo,  setTaxaReservaMetodo]  = useState<MetodoPagTaxa | null>(null);
  // "Cliente pagou adiantado?" (mesma regra da Agenda): nasce com o total, até a pessoa digitar.
  const [pagouAdiantado,   setPagouAdiantado]   = useState(false);
  const [valorAdiantado,   setValorAdiantado]   = useState('');
  const [adiantadoEditado, setAdiantadoEditado] = useState(false);
  const [metodoAdiantado,  setMetodoAdiantado]  = useState<MetodoPagTaxa | null>(null);
  // Validade do crédito do adiantado (dias; null = não expira) e saldo que a cliente já tem.
  const [validadeAdiantado, setValidadeAdiantado] = useState<number | null>(null);
  // Padrão da empresa (undefined = configuração ainda não chegou) e se a pessoa já mexeu na validade.
  const [diasPadraoSaldo, setDiasPadraoSaldo] = useState<number | null | undefined>(undefined);
  const validadeEditadaRef = useRef(false);
  const [saldoCliente,      setSaldoCliente]      = useState(0);
  const [meuUserId,         setMeuUserId]         = useState('');

  const inputCls = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";

  useEffect(() => {
    Promise.all([
      supabase.from('empresa_membros').select('user_id, user:users(id, nome)')
        .eq('empresa_id', empresaId).in('role', ['owner', 'gestor', 'profissional']).eq('ativo', true),
      supabase.from('servicos').select('id, nome, preco, duracao_minutos')
        .eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
      supabase.auth.getUser(),
    ]).then(([p, s, u]) => {
      const todos = (p.data ?? []).map((m: any) => ({ id: m.user.id, nome: m.user.nome }));
      // Sem 'agenda.gerenciar_outras' (RLS 082/083) só dá para agendar para si mesma.
      const meuId = u.data.user?.id;
      setMeuUserId(meuId ?? '');
      const lista = podeOutras ? todos : todos.filter((m: { id: string }) => m.id === meuId);
      setProfissionais(lista);
      if (!podeOutras && meuId) setProfId(meuId);
      setServicos((s.data ?? []) as ServicoOpt[]);
    });
  }, [empresaId, podeOutras]);

  // Configuração de taxa de reserva da empresa
  useEffect(() => {
    supabase.from('empresas')
      .select('taxa_reserva_ativa, taxa_reserva_modo, taxa_reserva_valor, saldo_expira_ativo, saldo_validade_dias')
      .eq('id', empresaId).single()
      .then(({ data }: { data: any }) => {
        if (data) {
          setTaxaReservaCfg({
            ativa: data.taxa_reserva_ativa,
            modo: data.taxa_reserva_modo as 'percentual' | 'fixo',
            valor: Number(data.taxa_reserva_valor),
          });
          const padrao = validadePadrao({ saldo_expira_ativo: !!data.saldo_expira_ativo, saldo_validade_dias: data.saldo_validade_dias ?? null });
          setDiasPadraoSaldo(padrao);
          if (!validadeEditadaRef.current) setValidadeAdiantado(padrao);
        }
      });
  }, [empresaId]);

  // Saldo que a cliente já tem. Erro → 0, sem quebrar.
  useEffect(() => {
    let vivo = true;
    carregarSaldoDisponivel(supabase, clienteId)
      .then(v => { if (vivo) setSaldoCliente(v); })
      .catch(() => { if (vivo) setSaldoCliente(0); });
    return () => { vivo = false; };
  }, [clienteId]);

  function onServicoChange(id: string) {
    setServicoId(id);
    const s = servicos.find(sv => sv.id === id);
    if (s) { setDuracao(s.duracao_minutos); setValor(s.preco.toFixed(2).replace('.', ',')); }
  }

  // Valor pela regra única (vazio = preço do serviço, "0" = cortesia). A taxa sugerida é sobre esse
  // total e recalcula quando ele muda, até a pessoa digitar a taxa.
  const precoServico = servicos.find(sv => sv.id === servicoId)?.preco ?? 0;
  const valorOk = valorDigitadoValido(valor);
  const montado = montarAgendamento({
    linhas: servicoId ? [{ servico_id: servicoId, profissional_id: profId, valor, duracao_min: duracao, preco: precoServico }] : [],
    inicioIso: new Date().toISOString(),
  });
  const { valorTotal } = montado;
  useEffect(() => {
    if (!taxaReservaCfg.ativa || taxaEditadaManual) return;
    setTaxaReserva(String(valorTaxaReservaSugerida(taxaReservaCfg, valorTotal)).replace('.', ','));
  }, [taxaReservaCfg, taxaEditadaManual, valorTotal]);
  useEffect(() => {
    if (!pagouAdiantado || adiantadoEditado) return;
    setValorAdiantado(valorTotal.toFixed(2).replace('.', ','));
  }, [pagouAdiantado, adiantadoEditado, valorTotal]);

  // Pergunta pendente antes de gravar (conflito de horário, depois horário passado) — mesmas regras
  // e textos da agenda (shared/agenda).
  const [pergunta, setPergunta] = useState<{ mensagem: string; titulo: string; seguir: () => void } | null>(null);
  // Agendamento já gravado cuja linha de serviço falhou: a nova tentativa só regrava a linha
  // (nunca cria um segundo agendamento nem uma segunda taxa).
  const [idCriado, setIdCriado] = useState<string | null>(null);

  async function gravarLinha(agId: string): Promise<boolean> {
    const { error: errLinhas } = await supabase.from('agendamento_servicos').insert(
      montado.linhas.map((l, i) => ({
        agendamento_id: agId, servico_id: l.servico_id, valor: l.valor,
        duracao_minutos: l.duracao_min, ordem: i, empresa_id: empresaId,
      })),
    );
    if (errLinhas) {
      setIdCriado(agId);
      setErro(`O agendamento foi salvo, mas os serviços não: ${mensagemErroBanco(errLinhas, 'salvar os serviços do agendamento')}`);
      return false;
    }
    return true;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (idCriado) {
      setSalvando(true);
      const ok = await gravarLinha(idCriado);
      setSalvando(false);
      if (ok) onSalvo();
      return;
    }
    if (!valorOk) { setErro('Corrija o valor do serviço (use 0 para cortesia).'); return; }
    if (pagouAdiantado) {
      const msg = validarPagamentoAdiantado(parseValorBR(valorAdiantado), valorTotal);
      if (msg) { setErro(msg); return; }
      if (validadeAdiantado === 0) { setErro(MSG_VALIDADE_INVALIDA); return; }
    } else if (aplicarTaxaReserva && taxaReservaCfg.ativa && !valorDigitadoValido(taxaReserva)) { setErro('Corrija o valor da taxa de reserva.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) { setErro('Informe a data e o horário.'); return; }
    // Dia e hora em Brasília, nunca no fuso do navegador.
    const inicio = new Date(instanteBRT(data, hora));
    const fim    = addMinutes(inicio, duracao);

    setSalvando(true);
    const { data: conf, error: errConf } = await supabase
      .from('agendamentos')
      .select('id, profissional_id, data_hora_inicio, data_hora_fim, status')
      .eq('empresa_id', empresaId).eq('profissional_id', profId)
      .lt('data_hora_inicio', fim.toISOString()).gt('data_hora_fim', inicio.toISOString());
    setSalvando(false);
    if (errConf) { setErro(mensagemErroBanco(errConf, 'conferir a agenda')); return; }
    const conflitos = conflitosDeHorario(
      { profissional_id: profId, inicioIso: inicio.toISOString(), fimIso: fim.toISOString() },
      ((conf ?? []) as { id: string; profissional_id: string; data_hora_inicio: string; data_hora_fim: string; status: string }[])
        .map(a => ({ id: a.id, profissional_id: a.profissional_id, inicio: a.data_hora_inicio, fim: a.data_hora_fim, status: a.status })),
    );
    const nomeProf = profissionais.find(p => p.id === profId)?.nome ?? 'Profissional';
    const depoisDoConflito = () => {
      if (instanteNoPassado(inicio.toISOString(), Date.now())) {
        setPergunta({ titulo: 'Horário passado', mensagem: MSG_HORARIO_PASSADO, seguir: () => void gravar(inicio, fim) });
        return;
      }
      void gravar(inicio, fim);
    };
    if (conflitos.length > 0) {
      setPergunta({ titulo: 'Conflito de horário', mensagem: msgConflito(nomeProf, horaBRT(conflitos[0].inicio)), seguir: depoisDoConflito });
      return;
    }
    depoisDoConflito();
  }

  async function gravar(inicio: Date, fim: Date) {
    setSalvando(true);
    // Id gerado aqui e SEM RETURNING: com "agenda.gerenciar_outras" e sem "agenda.ver_equipe" a
    // pessoa cria na agenda de outra profissional, mas não lê a linha nova — o RETURNING recusava.
    const ag = { id: novoUuid() };
    const { error } = await supabase.from('agendamentos').insert({
      id: ag.id,
      empresa_id: empresaId, cliente_id: clienteId, profissional_id: profId,
      servico_id: servicoId, data_hora_inicio: inicio.toISOString(),
      data_hora_fim: fim.toISOString(), status: 'agendado',
      valor: valorTotal, observacao: obs.trim() || null,
    });
    if (error) { setSalvando(false); setErro(mensagemErroBanco(error, 'criar agendamento')); return; }

    // Pagou adiantado: uma linha já paga com o valor informado (no lugar da taxa de reserva).
    // Falha só aqui: o agendamento segue salvo e a pessoa é avisada (sem nova tentativa que duplique).
    let avisoAdiantado = '';
    if (pagouAdiantado) {
      // Configuração ainda não chegou e a pessoa não mexeu na validade: lê o padrão agora.
      let validadeFinal = validadeAdiantado;
      let validadeOk = true;
      if (!validadeEditadaRef.current && diasPadraoSaldo === undefined) {
        try { validadeFinal = await carregarValidadePadraoEmpresa(supabase, empresaId); }
        catch { validadeOk = false; avisoAdiantado = 'Agendamento criado, mas o pagamento adiantado não entrou no saldo. Adicione o valor na ficha da cliente.'; }
      }
      const credito = !validadeOk ? null : buildCreditoSaldoInsert({
        empresaId, clienteId, valor: parseValorBR(valorAdiantado),
        metodo: metodoAdiantado === 'cortesia' ? null : metodoAdiantado,
        validadeDias: validadeFinal, agendamentoOrigemId: ag.id, userId: meuUserId,
      }, new Date().toISOString());
      if (credito) {
        try { await lancarCredito(supabase, credito); }
        catch (e) {
          avisoAdiantado = `Agendamento criado, mas o pagamento adiantado não entrou no saldo (${mensagemErroBanco(e as { message?: string }, 'registrar o pagamento adiantado')}). Adicione o valor na ficha da cliente.`;
        }
      }
    // Só cria a linha com o switch "Cobrar taxa de reserva neste atendimento" ligado.
    } else if (aplicarTaxaReserva) {
      const taxaReservaValorNum = parseValorBR(taxaReserva);
      const taxaReservaPayload = buildTaxaReservaInsert({
        empresaId, agendamentoId: ag.id, clienteId, valor: taxaReservaValorNum,
        jaCobrada: taxaReservaCobrada, metodo: taxaReservaMetodo, cobrar: aplicarTaxaReserva,
      }, new Date().toISOString());
      if (taxaReservaPayload) {
        const { error: erroReserva } = await supabase.from('taxas_reserva').insert(taxaReservaPayload);
        if (erroReserva) {
          console.error('Erro ao registrar taxa de reserva:', erroReserva.message);
        }
      }
    }

    const ok = await gravarLinha(ag.id);
    setSalvando(false);
    if (avisoAdiantado) window.alert(avisoAdiantado);
    if (ok) onSalvo();
  }

  return (
    <ModalTeclado aria-label="Novo agendamento" aoFechar={onClose} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[min(90dvh,calc(100dvh-32px-var(--bm-topo-seguro)))] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="font-serif text-xl text-text">Novo agendamento</h2>
            <p className="text-xs text-text-3 mt-0.5">Cliente: <span className="font-semibold text-text-2">{clienteNome}</span></p>
          </div>
          <button aria-label="Fechar" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition"><X size={16}/></button>
        </div>
        <form onSubmit={salvar} onKeyDown={avancarComEnter} className="p-5 flex flex-col gap-4">
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Serviço</label>
            <SearchSelect
              options={servicos.map(s => ({ value: s.id, label: s.nome }))}
              value={servicoId}
              onChange={onServicoChange}
              placeholder="Buscar serviço..."
              required
            />
          </div>
          {servicoId && <ObservacoesDoHorario soAviso cliente={{ id: clienteId, nome: clienteNome }} servicoIds={[servicoId]} />}
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Profissional</label>
            <SearchSelect
              options={profissionais.map(p => ({ value: p.id, label: p.nome }))}
              value={profId}
              onChange={setProfId}
              placeholder="Selecionar profissional..."
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Data</label>
              <EntradaData value={data} onChange={e => setData(e.target.value)} required className={inputCls}/>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Horário</label>
              <input type="time" value={hora} onChange={e => setHora(e.target.value)} required className={inputCls}/>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Duração (min)</label>
              <input type="number" value={duracao} onChange={e => setDuracao(Number(e.target.value))} min={15} step={15} required className={inputCls}/>
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Valor (R$)</label>
              <input type="text" inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)}
                placeholder={precoServico.toFixed(2).replace('.', ',')} aria-invalid={!valorOk}
                className={`${inputCls} ${valorOk ? '' : 'border-red'}`}/>
              {!valorOk && <p className="text-[10px] text-red mt-0.5">Valor inválido (use 0 para cortesia)</p>}
            </div>
          </div>
          <PagamentoAdiantadoCampo
            ligado={pagouAdiantado}
            onLigado={v => { setPagouAdiantado(v); if (!v) { setAdiantadoEditado(false); setMetodoAdiantado(null); } }}
            valor={valorAdiantado}
            onValor={v => { setValorAdiantado(v); setAdiantadoEditado(true); }}
            metodo={metodoAdiantado} onMetodo={setMetodoAdiantado}
            total={valorTotal} inputClass={inputCls}
            validadeDias={validadeAdiantado} onValidadeDias={d => { validadeEditadaRef.current = true; setValidadeAdiantado(d); }}
            diasPadrao={diasPadraoSaldo ?? null}
            saldoDisponivel={saldoCliente}
          />
          {taxaReservaCfg.ativa && !pagouAdiantado && (
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aplicarTaxaReserva}
                  onChange={e => setAplicarTaxaReserva(e.target.checked)}
                  className="w-4 h-4 rounded border-border accent-primary"
                />
                <span className="text-xs font-semibold text-text-2 uppercase tracking-wide">Cobrar taxa de reserva neste atendimento</span>
              </label>
              {aplicarTaxaReserva && (
                <div className="mt-2">
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3 text-sm font-bold">R$</span>
                    <input
                      value={taxaReserva}
                      onChange={e => { setTaxaReserva(e.target.value); setTaxaEditadaManual(true); }}
                      inputMode="decimal" placeholder="0,00"
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  {parseValorBR(taxaReserva) > 0 && (
                    <>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxaReservaCobrada}
                          onChange={e => { setTaxaReservaCobrada(e.target.checked); if (!e.target.checked) setTaxaReservaMetodo(null); }}
                          className="w-4 h-4 rounded border-border accent-primary"
                        />
                        <span className="text-xs text-text-2">Já foi cobrada?</span>
                      </label>
                      {taxaReservaCobrada && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {METODOS_TAXA.map(m => (
                            <button key={m.key} type="button"
                              onClick={() => setTaxaReservaMetodo(prev => prev === m.key ? null : m.key)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                                taxaReservaMetodo === m.key
                                  ? 'bg-primary text-on-solid border-primary'
                                  : 'bg-bg text-text-2 border-border hover:border-primary/40'
                              }`}>
                              {m.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">{temObsPorServico ? 'Só para este horário' : 'Observação'} <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder={temObsPorServico ? 'Exemplo: vai a um casamento, quer mais marcado' : 'Notas sobre o atendimento...'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
          </div>
          {erro && <p className="text-red text-sm text-center">{erro}</p>}
          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
            <button type="submit" disabled={salvando || !servicoId || !profId} className="flex-1 h-10 rounded-xl bg-primary text-on-solid text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
              {salvando ? 'Salvando...' : idCriado ? 'Salvar serviços' : 'Agendar'}
            </button>
          </div>
        </form>
      </div>
      <ConfirmDialog
        open={!!pergunta}
        title={pergunta?.titulo ?? ''}
        message={pergunta?.mensagem ?? ''}
        confirmLabel={pergunta?.titulo === 'Horário passado' ? 'Registrar' : 'Agendar mesmo assim'}
        variant="warning"
        onConfirm={() => { const p = pergunta; setPergunta(null); p?.seguir(); }}
        onCancel={() => setPergunta(null)}
      />
    </ModalTeclado>
  );
}

// ── Tela ─────────────────────────────────────────────────────

/**
 * Detalhe de um atendimento do historico: o que foi feito, como fechou e como
 * foi pago. Busca sob demanda — nada disso e carregado junto com a lista.
 *
 * Recebe `agendamentoId` quando a linha veio de um agendamento, ou apenas
 * `comandaId` quando veio de um servico lancado direto na comanda.
 */
function DetalheAtendimentoModal({ agendamentoId, comandaId, tituloLinha, onClose }: {
  agendamentoId: string | null;
  comandaId: string | null;
  tituloLinha: string;
  onClose: () => void;
}) {
  useScrollLock();
  const [carregando, setCarregando] = useState(true);
  const [detalhe, setDetalhe] = useState<DetalheAtendimento | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarDetalheAtendimento(supabase, agendamentoId, comandaId)
      .then(d => { if (vivo) setDetalhe(d); })
      .catch(e => { if (vivo) setErro((e as Error).message); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [agendamentoId, comandaId]);


  return (
    <ModalTeclado aria-label="Detalhe do atendimento" aoFechar={onClose} className="bm-modal fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-md max-h-[min(90dvh,calc(100dvh-32px-var(--bm-topo-seguro)))] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-3 uppercase tracking-widest">Detalhe</p>
            <h2 className="font-serif text-lg text-text truncate">{tituloLinha}</h2>
          </div>
          <button aria-label="Fechar" onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-bg flex items-center justify-center text-text-3 transition">
            <X size={16}/>
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 flex flex-col gap-5">
          <ConteudoComanda detalhe={detalhe} carregando={carregando} erro={erro}/>
        </div>
      </div>
    </ModalTeclado>
  );
}

export default function ClientePerfilPage() {
  const empresaAtiva = useEmpresaAtiva();
  const router       = useRouter();
  const { id }       = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const permissoes = usePermissoes();
  const { pode } = permissoes;

  const [cliente,  setCliente]  = useState<Cliente | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  // Histórico abre primeiro (redesign Fichário); ?aba=anamnese continua levando direto à ficha.
  const [abaAtiva, setAbaAtiva] = useState<'info' | 'historico' | 'observacoes' | 'anamnese'>(
    searchParams.get('aba') === 'anamnese' && pode('anamnese.ver') ? 'anamnese' : 'historico'
  );
  /** Observações por procedimento (115). `null` = o banco ainda não tem: a aba não aparece. */
  const totalObs = useContagemObs(cliente?.id);

  // ── Info edit ──────────────────────────────────────────────
  type InfoRascunho = { nome: string; telefone: string; email: string; nascMes: string; nascDia: string; obs: string } & Endereco;
  const [editInfo,      setEditInfo]      = useState(false);
  const [rascunhoInfo,  setRascunhoInfo]  = useState<InfoRascunho>({
    nome: '', telefone: '', email: '', nascMes: '', nascDia: '', obs: '',
    logradouro: '', numero: '', bairro: '', complemento: '',
  });
  const [salvandoInfo, setSalvandoInfo] = useState(false);
  const [erroInfo,      setErroInfo]      = useState('');

  // ── Anamnese ────────────────────────────────────────────────
  const [anamnese,   setAnamnese]   = useState<AnamneseRespostas>(ANAMNESE_VAZIA);
  const [editAn,     setEditAn]     = useState(searchParams.get('editar') === '1' && searchParams.get('aba') === 'anamnese' && podeEditarAnamnese(pode));
  const [rascunho,   setRascunho]   = useState<AnamneseRespostas>(ANAMNESE_VAZIA);
  const [erroAn,     setErroAn]     = useState('');
  const [erroCargaAn, setErroCargaAn] = useState('');
  const [salvandoAn, setSalvandoAn] = useState(false);

  // ── Histórico + KPIs (fonte única: carregarHistoricoCliente) ─
  // Carregado junto com o perfil: os 4 KPIs saem do mesmo `agregado` da lista de Clientes.
  const [itensHist,   setItensHist]   = useState<ItemHistorico[]>([]);
  const [agregado,    setAgregado]    = useState<Agregado | null>(null);
  const [loadingHist, setLoadingHist] = useState(true);
  const [erroHist,    setErroHist]    = useState('');

  // Pacotes ativos da cliente (quadro ao lado do histórico). null = carregando.
  const [pacotesAtivos,   setPacotesAtivos]   = useState<(PacoteClienteOpt & { validade: string | null })[] | null>(null);
  const [erroPacotes,     setErroPacotes]     = useState('');

  const [empresaId,       setEmpresaId]       = useState<string | null>(null);
  const [modalAg,         setModalAg]         = useState(false);
  const [confirmArquivar, setConfirmArquivar] = useState(false);
  const [arquivando,      setArquivando]      = useState(false);
  const [reativando,      setReativando]      = useState(false);
  const [detalheAberto,   setDetalheAberto]   = useState<AberturaDetalhe | null>(null);
  const [confirmExcluir,  setConfirmExcluir]  = useState(false);
  const [excluindo,       setExcluindo]       = useState(false);
  const [aviso,           setAviso]           = useState<AvisoDeTela | null>(null);
  const [catalogo,        setCatalogo]        = useState<'pronto' | 'carregando'>('pronto');
  const [vendaPacote,     setVendaPacote]     = useState<PacoteParaVenda[] | null>(null);
  const principal = useRef<HTMLElement>(null);
  const agora = useAgora();

  const avisar = (texto: string, erro = false) => setAviso({ chave: Date.now(), texto, erro });

  /** No celular a aba fica abaixo dos avisos: leva a pessoa até o formulário que acabou de abrir. */
  function mostrarAba() {
    if (window.matchMedia?.('(max-width: 1023px)').matches) requestAnimationFrame(() => principal.current?.scrollIntoView({ block: 'start' }));
  }
  function editarCadastro() { setAbaAtiva('info'); setEditInfo(true); mostrarAba(); }
  function editarAnamnese() { setAbaAtiva('anamnese'); setRascunho({ ...anamnese }); setEditAn(true); mostrarAba(); }

  const pronta = !!cliente && !loading;
  useAtalhos({
    n: pronta && (() => setModalAg(true)),
    e: pronta && !editInfo && pode('clientes.editar') && editarCadastro,
    Escape: !editInfo && !editAn && (() => router.push('/clientes')),
  });

  function carregarPacotes(empresaDaCliente: string) {
    setErroPacotes('');
    carregarCandidatosVinculo(supabase, empresaDaCliente, id)
      .then(rows => {
        const validade = new Map(rows.map(r => [r.id, r.data_validade]));
        setPacotesAtivos(calcularPacotesAtivosCliente(rows, hojeBRT()).map(p => ({ ...p, validade: validade.get(p.id) ?? null })));
      })
      .catch(e => { setPacotesAtivos([]); setErroPacotes(mensagemErroBanco(e as { message?: string }, 'carregar os pacotes')); });
  }

  /** O catálogo só é lido quando alguém vai vender. */
  async function abrirVendaPacote() {
    if (!empresaId) return;
    setCatalogo('carregando');
    try {
      const pacotes = (await carregarCatalogoPacotes(supabase, empresaId)).filter(p => p.ativo);
      if (pacotes.length) setVendaPacote(pacotes);
      else avisar('Nenhum pacote no catálogo. Cadastre em Serviços e pacotes.', true);
    } catch (e) {
      avisar(mensagemErroBanco(e as { message?: string }, 'carregar os pacotes'), true);
    } finally {
      setCatalogo('pronto');
    }
  }

  /** (Re)carrega histórico e KPIs. Erro vira aviso e KPIs "—", nunca zeros nem lista vazia. */
  async function carregarHistorico(empresa: string) {
    setLoadingHist(true); setErroHist('');
    try {
      const { itens, agregado: ag } = await carregarHistoricoCliente(supabase, empresa, id);
      setItensHist(itens); setAgregado(ag);
    } catch (e) {
      setItensHist([]); setAgregado(null);
      setErroHist((e as Error).message || 'erro desconhecido');
    } finally {
      setLoadingHist(false);
    }
  }

  useEffect(() => {
    (async () => {
      const [{ data: clienteData, error: erroCliente }, rFicha, { data: { user } }] = await Promise.all([
        supabase.from('clientes').select('*').eq('id', id).maybeSingle(),
        supabase.from('anamnese_fichas').select('respostas').eq('cliente_id', id).maybeSingle(),
        supabase.auth.getUser(),
      ]);

      // Falha ao ler a cliente não é "não encontrada" (igual ao app).
      setErroCarga(erroCliente ? mensagemErroBanco(erroCliente, 'carregar a cliente') : '');
      setCliente(clienteData as Cliente);
      // Falha ao carregar não pode virar "ficha vazia": o usuário sobrescreveria uma ficha real.
      setErroCargaAn(rFicha.error ? rFicha.error.message : '');
      const ficha = normalizarAnamnese(rFicha.data?.respostas);
      setAnamnese(ficha); setRascunho(ficha);
      setLoading(false);

      // A empresa do histórico é a da própria cliente (nunca a 1ª empresa do usuário).
      if (clienteData) {
        const empresaDaCliente = (clienteData as Cliente).empresa_id;
        void carregarHistorico(empresaDaCliente);
        carregarPacotes(empresaDaCliente);
      } else setLoadingHist(false);

      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      if (membro) setEmpresaId(membro.empresa_id);
    })();
  }, [id]);

  useEffect(() => {
    if (!cliente) return;
    // rascunho de info
    const end = parseEndereco(cliente.endereco);
    setRascunhoInfo({
      nome: cliente.nome, telefone: cliente.telefone ?? '',
      email: cliente.email ?? '', ...nascPartes(cliente.data_nascimento), obs: cliente.observacoes ?? '',
      logradouro: end.logradouro, numero: end.numero,
      bairro: end.bairro, complemento: end.complemento,
    });
  }, [cliente]);

  function resetRascunhoInfo(c: Cliente) {
    const end = parseEndereco(c.endereco);
    setRascunhoInfo({
      nome: c.nome, telefone: c.telefone ?? '',
      email: c.email ?? '', ...nascPartes(c.data_nascimento), obs: c.observacoes ?? '',
      logradouro: end.logradouro, numero: end.numero,
      bairro: end.bairro, complemento: end.complemento,
    });
  }

  async function salvarInfo() {
    if (!nomeClienteValido(rascunhoInfo.nome)) return;
    const erroTel = erroTelefoneCliente(rascunhoInfo.telefone);
    if (erroTel) { setErroInfo(erroTel); return; }
    const erroMail = erroEmailCliente(rascunhoInfo.email);
    if (erroMail) { setErroInfo(erroMail); return; }
    const { nascMes, nascDia } = rascunhoInfo;
    if (!!nascMes !== !!nascDia) { setErroInfo('Escolha o mês e o dia do aniversário, ou deixe os dois em branco.'); return; }
    setErroInfo('');
    // Mês/dia inalterados: mantém a data original (preserva um ano real, se houver).
    const data_nascimento = aniversarioParaGravar(cliente?.data_nascimento, nascMes, nascDia);
    const enderecoJson = serializarEndereco({
      logradouro: rascunhoInfo.logradouro, numero: rascunhoInfo.numero,
      bairro: rascunhoInfo.bairro, complemento: rascunhoInfo.complemento,
    });
    const observacoes = rascunhoInfo.obs.trim() || null;
    setSalvandoInfo(true);
    const { data: atualizadas, error } = await supabase.from('clientes').update({
      nome: rascunhoInfo.nome.trim(),
      telefone: rascunhoInfo.telefone.trim() || null,
      email: rascunhoInfo.email.trim() || null,
      data_nascimento,
      endereco: enderecoJson,
      observacoes,
    }).eq('id', id).select('id');
    setSalvandoInfo(false);
    if (error) { setErroInfo(mensagemErroBanco(error, 'editar cliente')); return; }
    if (!atualizadas || atualizadas.length === 0) { setErroInfo('Sem permissão para editar esta cliente.'); return; }
    setCliente(prev => prev ? {
      ...prev,
      nome: rascunhoInfo.nome.trim(),
      telefone: rascunhoInfo.telefone.trim() || undefined,
      email: rascunhoInfo.email.trim() || undefined,
      data_nascimento: data_nascimento ?? undefined,
      endereco: enderecoJson ?? undefined,
      observacoes: observacoes ?? undefined,
    } : prev);
    setEditInfo(false);
    avisar('Cadastro atualizado.');
  }

  async function confirmarArquivar() {
    if (!cliente) return;
    setArquivando(true);
    try {
      await arquivarCliente(supabase, cliente.empresa_id, id);
      setConfirmArquivar(false);
      router.push('/clientes');
    } catch (e) {
      setConfirmArquivar(false);
      avisar((e as Error).message, true);
    } finally {
      setArquivando(false);
    }
  }

  /** Reativa a cliente arquivada e fica no perfil (ela volta à lista e aos segmentos). */
  async function reativar() {
    if (!cliente) return;
    setReativando(true);
    try {
      await reativarCliente(supabase, cliente.empresa_id, id);
      setCliente(prev => prev ? { ...prev, ativo: true } : prev);
      avisar('Cliente reativada. Ela voltou para a lista.');
    } catch (e) {
      avisar((e as Error).message, true);
    } finally {
      setReativando(false);
    }
  }

  /** Exclusão definitiva: só sem histórico (mesma regra e textos do app, em shared). */
  async function pedirExclusao() {
    try {
      if (await clienteTemHistorico(supabase, id)) { avisar(MSG_EXCLUSAO_COM_HISTORICO, true); return; }
    } catch (e) {
      avisar((e as Error).message, true);
      return;
    }
    setConfirmExcluir(true);
  }

  async function confirmarExcluir() {
    if (!cliente) return;
    setExcluindo(true);
    try {
      // .select('id') + conferência de linhas: RLS que recusa devolve sucesso com 0 linhas.
      await excluirCliente(supabase, cliente.empresa_id, id);
    } catch (e) {
      setExcluindo(false);
      setConfirmExcluir(false);
      avisar((e as Error).message, true);
      return;
    }
    setExcluindo(false);
    setConfirmExcluir(false);
    router.push('/clientes');
  }

  if (loading) return <PerfilClienteSkeleton />;
  if (!cliente) return (
    <div className="text-center py-16 text-text-3">
      {erroCarga
        ? <p role="alert">Não foi possível carregar a cliente. {erroCarga}</p>
        : <p>Cliente não encontrada.</p>}
      <button onClick={() => router.push('/clientes')} className="mt-4 text-sm font-semibold text-primary">Voltar</button>
    </div>
  );

  const idade = idadeCliente(cliente.data_nascimento);
  const aniversario = textoAniversarioCliente(cliente.data_nascimento, hojeBRT());

  const enderecoAtual = parseEndereco(cliente.endereco);
  const temEndereco   = Object.values(enderecoAtual).some(Boolean);
  const contatos      = contatosCliente(cliente.telefone);
  const arquivada     = cliente.ativo === false;
  const remover       = opcoesRemoverCliente(arquivada, pode);
  // Erro ou carregamento: sem agregado → "—" nos KPIs (nunca zero) e nenhuma tag de segmento.
  const agregadoPronto = !loadingHist && !erroHist ? agregado : null;
  // Tags e KPIs: os mesmos textos do app (shared/clientes-segmentos).
  const tags = tagsPerfilCliente({
    id: cliente.id, nome: cliente.nome, telefone: cliente.telefone ?? null, email: cliente.email ?? null,
    data_nascimento: cliente.data_nascimento ?? null, ativo: cliente.ativo, created_at: cliente.created_at,
  }, agregadoPronto, hojeBRT());
  const kpis = kpisPerfilCliente(agregadoPronto, hojeBRT());

  const proximo = proximoHorario(itensHist, new Date(agora).getTime());
  const apoios = apoioKpisCliente(agregadoPronto, itensHist);
  const restricoes = pode('anamnese.ver') ? restricoesAnamnese(anamnese) : [];
  const linhaContato = [cliente.telefone, cliente.email, aniversario, idade !== null ? `${idade} anos` : null].filter(Boolean).join(', ')
    || `Cliente desde ${format(new Date(cliente.created_at), "MMMM 'de' yyyy", { locale: ptBR })}`;
  const linhaEndereco = [[enderecoAtual.logradouro, enderecoAtual.numero, enderecoAtual.complemento].filter(Boolean).join(', '), enderecoAtual.bairro].filter(Boolean).join('. ');
  const podeAnamnese = podeEditarAnamnese(pode) && !erroCargaAn;

  const temMaisAcoes = pode('clientes.editar') || podeAnamnese || remover.arquivar || remover.excluir;
  const maisAcoes: ItemMenu[] = [
    ...(pode('clientes.editar') ? [{ chave: 'editar', rotulo: 'Editar cadastro', icone: Edit3, aoEscolher: editarCadastro }] : []),
    ...(podeAnamnese ? [{ chave: 'anamnese', rotulo: anamnesePreenchida(anamnese) ? 'Editar anamnese' : 'Preencher anamnese', icone: ShieldCheck, aoEscolher: editarAnamnese }] : []),
    ...(remover.arquivar ? [{ chave: 'arquivar', rotulo: 'Arquivar', detalhe: 'Some das listas, mas o histórico é mantido', icone: Archive, aoEscolher: () => setConfirmArquivar(true) }] : []),
    ...(remover.excluir ? [{ chave: 'excluir', rotulo: 'Excluir permanentemente', detalhe: 'Apaga para sempre — só é possível sem histórico', icone: Trash2, perigo: true, aoEscolher: () => { void pedirExclusao(); } }] : []),
  ];

  return (
    <div className="bm-page">
      <ParametroDeEntrada parametro="agendar" pronto={!!empresaId} abrir={() => setModalAg(true)}/>

      <Link href="/clientes" className="pc-link fic-voltar"><ArrowLeft size={17}/>Clientes</Link>

      {/* Cabeçalho: quem é, situação e contatos; ações à direita */}
      <header className="fic pc-painel">
        <Retrato nome={cliente.nome} tam={92}/>
        <div className="fic-quem">
          <h1>{cliente.nome}</h1>
          <p>{linhaContato}</p>
          {tags.length > 0 && (
            <div>
              {tags.map(t => {
                const { cor, bg } = COR_TAG_CLIENTE[t] ?? COR_TAG_CLIENTE_PADRAO;
                return <span key={t} className="pc-selo" style={{ color: cor, background: bg }}>{t}</span>;
              })}
            </div>
          )}
        </div>
        <div className="fic-acoes">
          <button type="button" className="cmd-botao cheio press" aria-keyshortcuts="N" title="Agendar (N)" onClick={() => setModalAg(true)}>
            <CalendarPlus size={18}/>Agendar
          </button>
          {contatos && (
            <a href={contatos.whatsapp} target="_blank" rel="noopener noreferrer" title="WhatsApp" className="cmd-botao"><IconeWhats tam={18}/>WhatsApp</a>
          )}
          {contatos && <a href={contatos.ligar} title="Ligar" aria-label="Ligar" className="cmd-botao so-icone"><Phone size={17}/></a>}
          <PrivacyToggle/>
          {temMaisAcoes && (
            <MenuSuspenso rotulo="Mais ações" aria-label="Mais ações" title="Mais ações" className="cmd-botao so-icone" itens={maisAcoes}>
              <MoreHorizontal size={19}/>
            </MenuSuspenso>
          )}
        </div>
      </header>

      {/* Arquivada: aviso e Reativar (mesma permissão de arquivar) */}
      {arquivada && (
        <div className="cmd-aviso">
          <Archive size={18}/>
          <p>{AVISO_CLIENTE_ARQUIVADA}</p>
          {podeArquivarCliente(pode) && (
            <button type="button" onClick={reativar} disabled={reativando} className="cmd-botao">
              <RotateCcw size={15}/>{reativando ? 'Reativando...' : 'Reativar'}
            </button>
          )}
        </div>
      )}

      {erroHist && (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/>
          <p>Não foi possível carregar o histórico. Os números aparecem como —.</p>
          {empresaId && <button type="button" className="cmd-botao" onClick={() => { void carregarHistorico(cliente.empresa_id); }}>Tentar de novo</button>}
        </div>
      )}

      {/* Os 4 números da cliente numa faixa: mesmo agregado da lista (shared/clientes-segmentos) */}
      <dl className="pc-numeros fic-numeros">
        {kpis.map((kpi, i) => {
          const apoio = apoios[i];
          return (
            <div key={kpi.rotulo}>
              <dt>{kpi.rotulo}</dt>
              <dd>
                <b className={kpi.rotulo === 'Serviço favorito' ? 'nome' : undefined}>{kpi.secreto ? <Secret>{kpi.valor}</Secret> : kpi.valor}</b>
                {apoio && <small>{apoio.secreto ? <Secret>{apoio.texto}</Secret> : apoio.texto}</small>}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="fic-grade">

        {/* ── Antes de atender (no celular vem antes do histórico) ── */}
        <aside className="fic-lado">
          {proximo && (
            <section className="pc-painel">
              <div className="pc-topo"><h2>Próximo horário</h2></div>
              <button type="button" className="pc-linha"
                onClick={() => setDetalheAberto({ agendamentoId: proximo.id, comandaId: proximo.comandaId, titulo: proximo.servicos || 'Atendimento' })}>
                <span className="pc-icone"><CalendarDays size={19}/></span>
                <span className="pc-meio">
                  <b>{chaveDiaBRT(proximo.data) === hojeBRT() ? 'Hoje' : rotuloDiaCurto(chaveDiaBRT(proximo.data))} às {horaBRT(proximo.data)}</b>
                  <small>{[proximo.servicos, proximo.profissional && `com ${proximo.profissional.split(' ')[0]}`].filter(Boolean).join(', ')}</small>
                </span>
                <ChevronRight size={17} className="text-text-3"/>
              </button>
            </section>
          )}
          <section className="pc-painel">
            <div className="pc-topo"><h2>Atenção no atendimento</h2></div>
            <div className="pc-corpo flex flex-col gap-2.5">
              {restricoes.map(r => <p key={r} className="pc-nota rosa"><AlertCircle size={17}/><span>{r}</span></p>)}
              {cliente.observacoes && <p className="pc-nota"><Info size={17}/><span className="whitespace-pre-line">{cliente.observacoes}</span></p>}
              {pode('anamnese.ver') && (
                erroCargaAn ? (
                  <p className="text-[13.5px] text-rose">Não foi possível carregar a ficha de anamnese.</p>
                ) : anamnesePreenchida(anamnese) ? (
                  <p className="text-[13.5px] text-text-3 flex items-center gap-1.5">
                    <ShieldCheck size={16} strokeWidth={2} className="text-green flex-shrink-0"/>
                    Anamnese preenchida em {format(new Date(anamnese.salvo_em!), 'dd/MM/yyyy')}
                  </p>
                ) : (
                  <p className="text-[13.5px] text-text-3">
                    Ficha de anamnese não preenchida.
                    {podeEditarAnamnese(pode) && (
                      <button type="button" onClick={editarAnamnese} className="ml-1 font-semibold text-accent hover:underline">Preencher</button>
                    )}
                  </p>
                )
              )}
              {!cliente.observacoes && !(pode('anamnese.ver')) && <p className="text-[13.5px] text-text-3">Nenhuma observação.</p>}
            </div>
          </section>
        </aside>

        {/* ── Principal: abas ── */}
        <section ref={principal} className="pc-painel fic-principal">
          <div className="fic-abas" role="tablist" aria-label="Partes da ficha">
            {([
              { key: 'historico', label: 'Histórico'        },
              { key: 'observacoes', label: 'Observações'    },
              { key: 'info',      label: 'Dados cadastrais' },
              { key: 'anamnese',  label: 'Anamnese'         },
            ] as const).filter(({ key }) => key === 'anamnese' ? pode('anamnese.ver') : key !== 'observacoes' || totalObs !== null).map(({ key, label }) => (
              <button key={key} type="button" role="tab" aria-selected={abaAtiva === key} tabIndex={abaAtiva === key ? 0 : -1} onClick={() => setAbaAtiva(key)}>
                {label}{key === 'observacoes' && !!totalObs && <span className="obs-conta">{totalObs}</span>}
              </button>
            ))}
          </div>

          {abaAtiva === 'observacoes' && (
            <ObservacoesDaCliente cliente={{ id: cliente.id, nome: cliente.nome }} proximo={proximo?.servicos.split(' + ')}
              feitos={itensHist.flatMap(i => (i.tipo === 'atendimento' ? i.servicos.split(' + ') : []))} />
          )}

          {/* Aba: Dados cadastrais */}
          {abaAtiva === 'info' && (
            <div className="fic-aba">
              <div className="fic-aba-topo">
                <span>Cliente desde {format(new Date(cliente.created_at), 'dd/MM/yyyy')}</span>
                {!editInfo && pode('clientes.editar') && (
                  <button type="button" onClick={() => setEditInfo(true)} className="cmd-botao pequeno"><Edit3 size={15}/>Editar</button>
                )}
              </div>

              {editInfo ? (
                <form className="fic-form" onSubmit={e => { e.preventDefault(); void salvarInfo(); }} onKeyDown={avancarComEnter}>
                  <label className="pc-campo">Nome completo
                    <input ref={focarComMouse} value={rascunhoInfo.nome} onChange={e => setRascunhoInfo(r => ({ ...r, nome: e.target.value }))} placeholder="Nome completo"/>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[15px]">
                    <label className="pc-campo">Telefone com WhatsApp
                      <input value={rascunhoInfo.telefone} type="tel"
                        onChange={e => setRascunhoInfo(r => ({ ...r, telefone: maskPhone(e.target.value) }))}
                        placeholder="(11) 98765-4321" maxLength={15}/>
                    </label>
                    <div className="pc-campo" role="group" aria-label="Aniversário">Aniversário
                      <div className="pc-dupla">
                        <select aria-label="Mês do aniversário" className="pc-entrada" value={rascunhoInfo.nascMes}
                          onChange={e => {
                            const m = e.target.value;
                            setRascunhoInfo(r => ({ ...r, nascMes: m, nascDia: r.nascDia && Number(r.nascDia) > diasNoMes(m) ? '' : r.nascDia }));
                          }}>
                          <option value="">Mês</option>
                          {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
                            .map((l, i) => <option key={i + 1} value={String(i + 1)}>{l}</option>)}
                        </select>
                        <select aria-label="Dia do aniversário" className="pc-entrada" value={rascunhoInfo.nascDia}
                          onChange={e => setRascunhoInfo(r => ({ ...r, nascDia: e.target.value }))}>
                          <option value="">Dia</option>
                          {Array.from({ length: diasNoMes(rascunhoInfo.nascMes) }, (_, i) => String(i + 1)).map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  <label className="pc-campo">E-mail
                    <input value={rascunhoInfo.email} type="email" onChange={e => setRascunhoInfo(r => ({ ...r, email: e.target.value }))} placeholder="nome@exemplo.com"/>
                  </label>
                  <label className="pc-campo">Observações internas
                    <textarea value={rascunhoInfo.obs} rows={3} onChange={e => setRascunhoInfo(r => ({ ...r, obs: e.target.value }))} placeholder="Preferências, restrições, como nos conheceu"/>
                    <small>Aparecem na ficha e no atendimento da Agenda.</small>
                  </label>

                  <h3>Endereço</h3>
                  <label className="pc-campo">Logradouro
                    <input value={rascunhoInfo.logradouro} onChange={e => setRascunhoInfo(r => ({ ...r, logradouro: e.target.value }))} placeholder="Rua, avenida, estrada"/>
                  </label>
                  <div className="pc-dupla">
                    <label className="pc-campo">Número
                      <input value={rascunhoInfo.numero} onChange={e => setRascunhoInfo(r => ({ ...r, numero: e.target.value }))} placeholder="123"/>
                    </label>
                    <label className="pc-campo">Bairro
                      <input value={rascunhoInfo.bairro} onChange={e => setRascunhoInfo(r => ({ ...r, bairro: e.target.value }))} placeholder="Centro"/>
                    </label>
                  </div>
                  <label className="pc-campo"><span>Complemento <i>(opcional)</i></span>
                    <input value={rascunhoInfo.complemento} onChange={e => setRascunhoInfo(r => ({ ...r, complemento: e.target.value }))} placeholder="Ap. 12, bloco B"/>
                  </label>

                  {erroInfo && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erroInfo}</span></p>}
                  <div className="fic-form-pe">
                    <button type="button" className="cmd-botao" onClick={() => { resetRascunhoInfo(cliente); setErroInfo(''); setEditInfo(false); }}>Cancelar</button>
                    <button type="submit" className="cmd-botao cheio" disabled={salvandoInfo || !nomeClienteValido(rascunhoInfo.nome)}>{salvandoInfo ? 'Salvando...' : 'Salvar'}</button>
                  </div>
                </form>
              ) : (
                <dl className="fic-dados">
                  {([
                    ['Nome completo', cliente.nome, ''],
                    ['Telefone', cliente.telefone, 'Não informado'],
                    ['Aniversário', cliente.data_nascimento ? format(new Date(cliente.data_nascimento + 'T00:00:00'), 'dd/MM') : '', 'Não informado'],
                    ['E-mail', cliente.email, 'Não informado'],
                    ['Endereço', temEndereco ? linhaEndereco : '', 'Não informado'],
                    ['Observações internas', cliente.observacoes, 'Nenhuma'],
                  ] as const).map(([rotulo, valor, falta]) => (
                    <div key={rotulo}><dt>{rotulo}</dt><dd className={valor ? undefined : 'falta'}>{valor || falta}</dd></div>
                  ))}
                </dl>
              )}
            </div>
          )}

          {/* Aba: Histórico, com o ritmo de retorno em cima (shared/clientes-consultas e clientes-ficha) */}
          {abaAtiva === 'historico' && (
            <HistoricoCliente
              embutido
              itens={itensHist}
              carregando={loadingHist}
              erro={erroHist}
              marcado={!!proximo}
              onAbrirDetalhe={d => setDetalheAberto(d)}
              onAgendar={() => setModalAg(true)}
            />
          )}

          {/* Aba: Anamnese */}
          {abaAtiva === 'anamnese' && pode('anamnese.ver') && (
            <div className="fic-aba">
              <div className="fic-aba-topo">
                <span>{anamnesePreenchida(anamnese) ? `Preenchida em ${format(new Date(anamnese.salvo_em!), 'dd/MM/yyyy')}` : 'Ficha ainda não preenchida'}</span>
                {!editAn && !erroCargaAn && podeEditarAnamnese(pode) && (
                  <button type="button" onClick={editarAnamnese} className={`cmd-botao pequeno${anamnesePreenchida(anamnese) ? '' : ' cheio'}`}>
                    <Edit3 size={15}/>{anamnesePreenchida(anamnese) ? 'Editar' : 'Preencher ficha'}
                  </button>
                )}
              </div>

              {erroCargaAn && (
                <p className="pc-nota rosa"><AlertCircle size={17}/><span>Não foi possível carregar a ficha de anamnese: {erroCargaAn}</span></p>
              )}
              {editAn && !erroCargaAn ? (
                <div className="fic-form">
                  <div>
                    {PERGUNTAS_SIM_NAO.map(({ key, label, placeholder: ph }) => (
                      <div key={key} className="anm-pergunta">
                        <div>
                          <span id={`anm-${key}`}>{label}</span>
                          <div className="ag-visao" role="group" aria-labelledby={`anm-${key}`}>
                            {(['sim', 'nao'] as const).map(v => (
                              <button key={v} type="button" aria-pressed={rascunho[key].resposta === v}
                                className={v === 'sim' && ehRestricao(key) ? 'sim-alerta' : undefined}
                                onClick={() => setRascunho(r => ({ ...r, [key]: { ...r[key], resposta: v } }))}>
                                {v === 'sim' ? 'Sim' : 'Não'}
                              </button>
                            ))}
                          </div>
                        </div>
                        {rascunho[key].resposta === 'sim' && (
                          <textarea value={rascunho[key].detalhe} rows={2} placeholder={ph} aria-label={`Detalhe: ${label}`} className="pc-entrada !py-2.5"
                            onChange={e => setRascunho(r => ({ ...r, [key]: { ...r[key], detalhe: e.target.value } }))}/>
                        )}
                      </div>
                    ))}

                    {PERGUNTAS_OPCOES.map(p => (
                      <div key={p.key} className="anm-pergunta">
                        <span id={`anm-${p.key}`} className="text-[14.5px]">{p.label}</span>
                        <div className="pc-filtros" role="group" aria-labelledby={`anm-${p.key}`}>
                          {p.opcoes.map(o => (
                            <button key={o.valor} type="button" aria-pressed={rascunho[p.key] === o.valor} onClick={() => setRascunho(r => ({ ...r, [p.key]: o.valor }))}>
                              {o.rotulo}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <label className="pc-campo">Informações adicionais
                    <textarea value={rascunho.info_adicionais} onChange={e => setRascunho(r => ({ ...r, info_adicionais: e.target.value }))} rows={3} placeholder="Outras informações relevantes"/>
                  </label>

                  <label className="anm-declara cursor-pointer">
                    <input type="checkbox" checked={rascunho.declaracao_aceita} onChange={e => setRascunho(r => ({ ...r, declaracao_aceita: e.target.checked }))}/>
                    <span>{TEXTO_DECLARACAO}</span>
                  </label>

                  {erroAn && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erroAn}</span></p>}
                  {!rascunho.declaracao_aceita && <p className="text-[13.5px] text-text-3 text-right">Para salvar, a cliente precisa aceitar a declaração.</p>}
                  <div className="fic-form-pe">
                    <button type="button" onClick={() => { setEditAn(false); setErroAn(''); }} className="cmd-botao">Cancelar</button>
                    <button type="button" className="cmd-botao cheio" disabled={salvandoAn || !empresaId || !rascunho.declaracao_aceita}
                      onClick={async () => {
                        if (!empresaId) return;
                        setSalvandoAn(true); setErroAn('');
                        const { data: { user } } = await supabase.auth.getUser();
                        const dados: AnamneseRespostas = { ...rascunho, salvo_em: new Date().toISOString() };
                        const { data, error } = await supabase.from('anamnese_fichas')
                          .upsert({
                            empresa_id: empresaId, cliente_id: id, respostas: dados,
                            profissional_id: user?.id ?? null, updated_at: new Date().toISOString(),
                          }, { onConflict: 'empresa_id,cliente_id' })
                          .select('id');
                        setSalvandoAn(false);
                        if (error) { setErroAn(error.message); return; }
                        if (!data || data.length === 0) { setErroAn('Sem permissão para salvar a ficha.'); return; }
                        setAnamnese(dados);
                        setEditAn(false);
                        avisar('Anamnese salva.');
                      }}>
                      {salvandoAn ? 'Salvando...' : 'Salvar ficha'}
                    </button>
                  </div>
                </div>
              ) : !erroCargaAn && (
                <>
                  <dl className="anm">
                    {PERGUNTAS_SIM_NAO.map(({ key, label }) => {
                      const item = anamnese[key];
                      return (
                        <div key={key}>
                          <dt>{label}
                            <span className={`pc-selo${item.resposta === 'sim' ? (ehRestricao(key) ? ' rosa' : ' marca') : item.resposta === 'nao' ? ' verde' : ''}`}>
                              {item.resposta === 'sim' ? 'Sim' : item.resposta === 'nao' ? 'Não' : 'Não respondido'}
                            </span>
                          </dt>
                          {item.resposta === 'sim' && item.detalhe && <dd>{item.detalhe}</dd>}
                        </div>
                      );
                    })}
                    {PERGUNTAS_OPCOES.map(p => {
                      const rotulo = p.opcoes.find(o => o.valor === anamnese[p.key])?.rotulo;
                      return (
                        <div key={p.key}><dt>{p.label}<span className={`pc-selo${rotulo ? ' marca' : ''}`}>{rotulo ?? 'Não respondido'}</span></dt></div>
                      );
                    })}
                    {anamnese.info_adicionais && <div><dt>Informações adicionais</dt><dd>{anamnese.info_adicionais}</dd></div>}
                  </dl>
                  <div className="anm-declara mt-2">
                    <ShieldCheck size={18} className={anamnese.declaracao_aceita ? 'text-green' : 'text-text-3'} strokeWidth={2}/>
                    <span>{TEXTO_DECLARACAO}
                      <b className={anamnese.declaracao_aceita ? 'text-green' : 'text-text-3'}>{anamnese.declaracao_aceita ? 'Declaração aceita' : 'Declaração não aceita'}</b>
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

        </section>{/* fim principal */}

        {/* ── Saldo e pacotes ── */}
        <aside className="fic-lado fic-carteira">
          {empresaId && (
            <SaldoCliente empresaId={empresaId} clienteId={id}
              podeAjustar={permissoes.isOwner || permissoes.papel === 'gestor'}
              onMudou={() => { void carregarHistorico(empresaId); }}/>
          )}

          <section className="pc-painel">
            <div className="pc-topo">
              <h2>Pacotes ativos</h2>
              {pode('pacotes.vender') && empresaId && !arquivada && (
                <button type="button" className="cmd-botao pequeno" disabled={catalogo === 'carregando'} onClick={abrirVendaPacote}><Plus size={15}/>Vender</button>
              )}
            </div>
            {pacotesAtivos === null ? (
              <div className="pc-corpo"><Sk className="h-10 w-full"/></div>
            ) : erroPacotes ? (
              <p role="alert" className="pc-corpo text-[13.5px] text-rose">{erroPacotes}</p>
            ) : pacotesAtivos.length === 0 ? (
              <p className="pc-corpo text-[14px] text-text-3">Nenhum pacote ativo.</p>
            ) : pacotesAtivos.map(p => (
              <div key={p.id} className="fic-pacote">
                <p>{p.nome}</p>
                {p.total !== null && p.total <= 20 && (
                  <span className="pc-sessoes" aria-hidden>{Array.from({ length: p.total }, (_, i) => <i key={i} className={i < p.usadas ? 'feita' : undefined}/>)}</span>
                )}
                <small>{p.saldoTexto}{p.validade ? `, válido até ${p.validade.slice(8, 10)}/${p.validade.slice(5, 7)}` : ''}</small>
              </div>
            ))}
          </section>
        </aside>

      </div>

      {/* Modal novo agendamento */}
      {modalAg && empresaId && cliente && (
        <NovoAgModal
          empresaId={empresaId}
          clienteId={cliente.id}
          clienteNome={cliente.nome}
          onClose={() => setModalAg(false)}
          onSalvo={() => {
            setModalAg(false);
            // Recarrega histórico e KPIs (o agendamento novo entra na lista)
            void carregarHistorico(cliente.empresa_id);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmArquivar}
        title="Arquivar cliente"
        message={`"${cliente?.nome}" será arquivada e não aparecerá nas listas. O histórico é mantido.`}
        confirmLabel="Arquivar"
        variant="danger"
        loading={arquivando}
        onConfirm={confirmarArquivar}
        onCancel={() => setConfirmArquivar(false)}
      />

      <ConfirmDialog
        open={confirmExcluir}
        title="Excluir permanentemente"
        message={`"${cliente?.nome}" será excluída para sempre — essa ação não pode ser desfeita.`}
        confirmLabel="Excluir para sempre"
        variant="danger"
        loading={excluindo}
        onConfirm={confirmarExcluir}
        onCancel={() => setConfirmExcluir(false)}
      />

      {detalheAberto && (
        <DetalheAtendimentoModal
          agendamentoId={detalheAberto.agendamentoId}
          comandaId={detalheAberto.comandaId}
          tituloLinha={detalheAberto.titulo}
          onClose={() => setDetalheAberto(null)}
        />
      )}

      {vendaPacote && empresaId && (
        <VenderPacoteModal
          empresaId={empresaId}
          pacotes={vendaPacote}
          padraoCobranca="agora"
          clienteInicial={{ id: cliente.id, nome: cliente.nome }}
          travarCliente
          onClose={() => setVendaPacote(null)}
          onVendido={r => {
            setVendaPacote(null);
            carregarPacotes(cliente.empresa_id);
            void carregarHistorico(cliente.empresa_id);
            if (r.aviso) avisar(r.aviso, true);
          }}
        />
      )}

      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
