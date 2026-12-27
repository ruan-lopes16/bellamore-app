'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Phone, Calendar, Edit3, Trash2, ShieldCheck, MapPin, X, AlertCircle, MessageCircle, Archive, RotateCcw, Plus } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import type { Cliente } from '@/types';
import { format, addMinutes } from 'date-fns';
import { maskPhone } from '@/lib/masks';
import { avancarComEnter } from '@/lib/formNav';
import { ptBR } from 'date-fns/locale';
import { Sk } from '@/components/Skeleton';
import PerfilClienteSkeleton from './PerfilClienteSkeleton';
import { Secret, PrivacyToggle } from '@/components/privacy';
import { SearchSelect } from '@/components/SearchSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SaldoCliente } from '@/components/SaldoCliente';
import { buildTaxaReservaInsert, validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { buildCreditoSaldoInsert, validadePadrao, MSG_VALIDADE_INVALIDA } from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarValidadePadraoEmpresa, lancarCredito } from '@shared/saldo-cliente-consultas';
import { PagamentoAdiantadoCampo } from '@/components/PagamentoAdiantadoCampo';
import {
  montarAgendamento, valorDigitadoValido, instanteBRT, conflitosDeHorario, instanteNoPassado,
  msgConflito, MSG_HORARIO_PASSADO,
} from '@shared/agenda';
import { horaBRT, hojeBRT } from '@shared/periodos';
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
import { carregarCandidatosVinculo } from '@shared/pacotes-consultas';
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
import { HistoricoCliente, type AberturaDetalhe } from './HistoricoCliente';
import { COR_TAG_CLIENTE, COR_TAG_CLIENTE_PADRAO } from '../corTagCliente';

const supabase = createClient();

type Endereco = { logradouro: string; numero: string; bairro: string; complemento: string };

/** Mês/dia do aniversário como strings sem zero à esquerda ("3", "7"), para o rascunho do formulário. */
function nascPartes(data?: string | null): { nascMes: string; nascDia: string } {
  const { mes, dia } = partesAniversario(data);
  return { nascMes: mes ? String(Number(mes)) : '', nascDia: dia ? String(Number(dia)) : '' };
}

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}

function DisplayRow({ label, value, placeholder = '—' }: {
  label: string; value?: string; placeholder?: string;
}) {
  return (
    <div>
      <p className="text-xs font-semibold text-text-3 uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-sm ${value ? 'text-text' : 'text-text-4 italic'}`}>{value || placeholder}</p>
    </div>
  );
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
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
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
              <input type="date" value={data} onChange={e => setData(e.target.value)} required className={inputCls}/>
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
                                  ? 'bg-primary text-white border-primary'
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
            <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Observação <span className="text-text-4 normal-case font-normal">(opcional)</span></label>
            <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder="Notas sobre o atendimento..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
          </div>
          {erro && <p className="text-red text-sm text-center">{erro}</p>}
          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">Cancelar</button>
            <button type="submit" disabled={salvando || !servicoId || !profId} className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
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

const inputClass = "w-full h-10 px-3.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";
const labelClass = "block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5";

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
      <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-md max-h-[90dvh] flex flex-col">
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
  const [abaAtiva, setAbaAtiva] = useState<'info' | 'historico' | 'anamnese'>(
    searchParams.get('aba') === 'anamnese' && pode('anamnese.ver') ? 'anamnese' : 'historico'
  );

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
  const [modalRemover,    setModalRemover]    = useState(false);
  useScrollLock(modalRemover);
  const [detalheAberto,   setDetalheAberto]   = useState<AberturaDetalhe | null>(null);
  const [confirmExcluir,  setConfirmExcluir]  = useState(false);
  const [excluindo,       setExcluindo]       = useState(false);
  const [erroExcluir,     setErroExcluir]     = useState('');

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
        carregarCandidatosVinculo(supabase, empresaDaCliente, id)
          .then(rows => {
            const validade = new Map(rows.map(r => [r.id, r.data_validade]));
            setPacotesAtivos(calcularPacotesAtivosCliente(rows, hojeBRT()).map(p => ({ ...p, validade: validade.get(p.id) ?? null })));
          })
          .catch(e => { setPacotesAtivos([]); setErroPacotes(mensagemErroBanco(e as { message?: string }, 'carregar os pacotes')); });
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
  }

  function desativar() {
    setErroExcluir('');
    setModalRemover(true);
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
      setErroExcluir((e as Error).message);
    } finally {
      setArquivando(false);
    }
  }

  /** Reativa a cliente arquivada e fica no perfil (ela volta à lista e aos segmentos). */
  async function reativar() {
    if (!cliente) return;
    setReativando(true); setErroExcluir('');
    try {
      await reativarCliente(supabase, cliente.empresa_id, id);
      setCliente(prev => prev ? { ...prev, ativo: true } : prev);
    } catch (e) {
      setErroExcluir((e as Error).message);
    } finally {
      setReativando(false);
    }
  }

  /** Verifica se a cliente tem qualquer histórico vinculado (bloqueia exclusão definitiva) */
  /** Exclusão definitiva: só sem histórico (mesma regra e textos do app, em shared). */
  async function pedirExclusao() {
    setModalRemover(false);
    setErroExcluir('');
    try {
      if (await clienteTemHistorico(supabase, id)) { setErroExcluir(MSG_EXCLUSAO_COM_HISTORICO); return; }
    } catch (e) {
      setErroExcluir((e as Error).message);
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
      setErroExcluir((e as Error).message);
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

  return (
    <div className="bm-page">
      {/* Cabeçalho: migalha, nome, situação e contatos; ações à direita (Agendar por último) */}
      <div className="flex flex-col gap-3 mb-5">
        <p className="text-[12.5px] font-medium" style={{ color: 'var(--color-ink3)' }}>
          Atendimento<span style={{ color: 'var(--color-ink4)' }}> · </span>
          <Link href="/clientes" className="hover:underline">Clientes</Link>
          <span style={{ color: 'var(--color-ink4)' }}> · </span>Perfil
        </p>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-full flex items-center justify-center text-[14px] font-semibold flex-shrink-0"
              style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
              <Retrato nome={cliente.nome}>{iniciais(cliente.nome)}</Retrato>
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] lg:text-[26px] truncate" style={{ fontWeight: 700, color: 'var(--color-ink)', letterSpacing: '-0.015em', lineHeight: 1.15 }}>
                {cliente.nome}
              </h1>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                {tags.map(t => (
                  <span key={t} className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px]"
                    style={{ background: (COR_TAG_CLIENTE[t] ?? COR_TAG_CLIENTE_PADRAO).bg, color: (COR_TAG_CLIENTE[t] ?? COR_TAG_CLIENTE_PADRAO).cor }}>
                    {t}
                  </span>
                ))}
                <span className="text-[12.5px] text-text-3">
                  {[cliente.telefone, cliente.email, aniversario, idade !== null ? `${idade} anos` : null].filter(Boolean).join(' · ')
                    || `Cliente desde ${format(new Date(cliente.created_at), "MMMM 'de' yyyy", { locale: ptBR })}`}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {contatos && (
              <a href={contatos.ligar} title="Ligar"
                className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 hover:border-[var(--color-ink4)] transition">
                <Phone size={14} strokeWidth={2}/><span className="hidden sm:inline">Ligar</span>
              </a>
            )}
            {contatos && (
              <a href={contatos.whatsapp} target="_blank" rel="noopener noreferrer" title="WhatsApp"
                className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 hover:border-[var(--color-ink4)] transition">
                <MessageCircle size={14} strokeWidth={2}/><span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
            {pode('clientes.editar') && (
              <button type="button" title="Editar" onClick={() => { setAbaAtiva('info'); setEditInfo(true); }}
                className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-border bg-surface text-[13px] font-medium text-text-2 hover:border-[var(--color-ink4)] transition">
                <Edit3 size={14} strokeWidth={2}/><span className="hidden sm:inline">Editar</span>
              </button>
            )}
            {remover.algum && (
              <button type="button" onClick={desativar} title="Arquivar ou excluir"
                className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-border bg-surface text-text-3 hover:text-rose hover:border-[var(--color-ink4)] transition">
                <Trash2 size={14} strokeWidth={2}/>
              </button>
            )}
            <PrivacyToggle />
            <button type="button" onClick={() => setModalAg(true)}
              className="press inline-flex items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-white text-sm font-semibold"
              style={{ background: 'var(--color-primary)' }}>
              <Plus size={16} strokeWidth={2.4}/>Agendar
            </button>
          </div>
        </div>
      </div>

      {/* Arquivada: aviso e Reativar (mesma permissão de arquivar) */}
      {arquivada && (
        <div className="flex items-center gap-3 rounded-[10px] px-4 py-3 mb-4 border border-border" style={{ background: 'var(--color-amber-soft)' }}>
          <Archive size={15} strokeWidth={2} className="text-amber flex-shrink-0"/>
          <p className="flex-1 text-[13px] text-text-2">{AVISO_CLIENTE_ARQUIVADA}</p>
          {podeArquivarCliente(pode) && (
            <button onClick={reativar} disabled={reativando}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface border border-border text-[12.5px] font-semibold text-primary disabled:opacity-60">
              <RotateCcw size={13} strokeWidth={2.5}/>{reativando ? 'Reativando...' : 'Reativar'}
            </button>
          )}
        </div>
      )}

      {erroHist && (
        <p role="alert" className="text-[13px] text-rose mb-3">
          Não foi possível carregar o histórico. Os números aparecem como —.
        </p>
      )}

      {/* Os 4 números da cliente numa faixa — mesmo agregado da lista (shared/clientes-segmentos) */}
      <div className="rounded-[10px] border border-border bg-surface grid grid-cols-2 md:grid-cols-4 mb-5 overflow-hidden">
        {kpis.map((kpi, i) => (
          <div key={kpi.rotulo} className={`px-4 py-3.5 min-w-0 ${i % 2 === 1 ? 'border-l border-border' : ''} ${i >= 2 ? 'border-t md:border-t-0 border-border' : ''} ${i === 2 ? 'md:border-l' : ''}`}>
            <p className="text-[12px] text-text-3">{kpi.rotulo}</p>
            <p className={`mt-1 font-semibold text-text truncate ${kpi.rotulo === 'Serviço favorito' ? 'text-[15px] leading-7' : 'text-[20px]'}`} style={{ letterSpacing: '-0.01em' }}>
              {kpi.secreto ? <Secret>{kpi.valor}</Secret> : kpi.valor}
            </p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">

        {/* ── Lateral (no celular vem antes do histórico): Atenção e Pacotes ativos ── */}
        <aside className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
          <section className="rounded-[10px] border border-border bg-surface">
            <div className="px-4 pt-3.5 pb-2"><h2 className="text-[14.5px] font-semibold text-text">Atenção</h2></div>
            <div className="px-4 pb-4 flex flex-col gap-2">
              {pode('anamnese.ver') && restricoesAnamnese(anamnese).map(r => (
                <div key={r} className="flex items-start gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium"
                  style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
                  <AlertCircle size={14} strokeWidth={2} className="flex-shrink-0 mt-0.5"/>{r}
                </div>
              ))}
              {cliente.observacoes && (
                <p className="text-[13.5px] text-text-2 leading-relaxed whitespace-pre-line">{cliente.observacoes}</p>
              )}
              {pode('anamnese.ver') && (
                erroCargaAn ? (
                  <p className="text-[12.5px] text-rose">Não foi possível carregar a ficha de anamnese.</p>
                ) : anamnesePreenchida(anamnese) ? (
                  <p className="text-[12.5px] text-text-3 flex items-center gap-1.5">
                    <ShieldCheck size={13} strokeWidth={2} className="text-green"/>
                    Anamnese preenchida em {format(new Date(anamnese.salvo_em!), 'dd/MM/yyyy')}
                  </p>
                ) : (
                  <p className="text-[12.5px] text-text-3">
                    Ficha de anamnese não preenchida.
                    {podeEditarAnamnese(pode) && (
                      <button onClick={() => { setAbaAtiva('anamnese'); setRascunho({ ...anamnese }); setEditAn(true); }}
                        className="ml-1 font-semibold text-primary hover:underline">Preencher</button>
                    )}
                  </p>
                )
              )}
              {!cliente.observacoes && !(pode('anamnese.ver')) && (
                <p className="text-[12.5px] text-text-4">Nenhuma observação.</p>
              )}
            </div>
          </section>

          {/* Sem pacote, o quadro só aparece no computador (no celular empurraria o histórico para baixo). */}
          <section className={`rounded-[10px] border border-border bg-surface ${pacotesAtivos && pacotesAtivos.length === 0 && !erroPacotes ? 'hidden lg:block' : ''}`}>
            <div className="px-4 pt-3.5 pb-2"><h2 className="text-[14.5px] font-semibold text-text">Pacotes ativos</h2></div>
            {pacotesAtivos === null ? (
              <div className="px-4 pb-4"><Sk className="h-10 w-full"/></div>
            ) : erroPacotes ? (
              <p role="alert" className="px-4 pb-4 text-[12.5px] text-rose">{erroPacotes}</p>
            ) : pacotesAtivos.length === 0 ? (
              <p className="px-4 pb-4 text-[13px] text-text-4">Nenhum pacote ativo.</p>
            ) : (
              <div className="divide-y divide-[var(--color-border-soft)] border-t border-[var(--color-border-soft)]">
                {pacotesAtivos.map(p => (
                  <div key={p.id} className="px-4 py-2.5">
                    <p className="text-[13.5px] font-semibold text-text">{p.nome}</p>
                    <p className="text-[12px] text-text-3">
                      {p.saldoTexto}{p.validade ? ` · válido até ${p.validade.slice(8, 10)}/${p.validade.slice(5, 7)}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {empresaId && (
            <SaldoCliente empresaId={empresaId} clienteId={id}
              podeAjustar={permissoes.isOwner || permissoes.papel === 'gestor'}
              onMudou={() => { void carregarHistorico(empresaId); }}/>
          )}
        </aside>

        {/* ── Principal: abas ── */}
        <section className="rounded-[10px] border border-border bg-surface overflow-hidden min-w-0 lg:col-start-1 lg:row-start-1">
          <div className="flex gap-5 px-4 border-b border-border overflow-x-auto no-scrollbar">
            {([
              { key: 'historico', label: 'Histórico'        },
              { key: 'info',      label: 'Dados cadastrais' },
              { key: 'anamnese',  label: 'Anamnese'         },
            ] as const).filter(({ key }) => key !== 'anamnese' || pode('anamnese.ver')).map(({ key, label }) => (
              <button key={key} onClick={() => setAbaAtiva(key)}
                className={`relative h-11 text-[13.5px] font-medium whitespace-nowrap transition ${
                  abaAtiva === key ? 'text-text' : 'text-text-3 hover:text-text-2'
                }`}>
                {label}
                {abaAtiva === key && <span className="absolute left-0 right-0 -bottom-px h-0.5 rounded-full" style={{ background: 'var(--color-primary)' }}/>}
              </button>
            ))}
          </div>

          {/* Aba: Informações */}
          {abaAtiva === 'info' && (
            <div>
              <div className="flex items-center justify-between px-5 pt-4">
                <p className="text-[12.5px] text-text-3">Cliente desde {format(new Date(cliente.created_at), 'dd/MM/yyyy')}</p>
                {!editInfo && pode('clientes.editar') && (
                  <button onClick={() => setEditInfo(true)}
                    className="flex items-center gap-1.5 text-xs text-accent font-semibold hover:underline">
                    <Edit3 size={12}/> Editar
                  </button>
                )}
              </div>

              <div className="p-5 flex flex-col gap-5">
                {editInfo ? (
                  <>
                    <div>
                      <label className={labelClass}>Nome completo *</label>
                      <input value={rascunhoInfo.nome}
                        onChange={e => setRascunhoInfo(r => ({ ...r, nome: e.target.value }))}
                        placeholder="Nome completo" className={inputClass}/>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Telefone / WhatsApp *</label>
                        <input value={rascunhoInfo.telefone} type="tel"
                          onChange={e => setRascunhoInfo(r => ({ ...r, telefone: maskPhone(e.target.value) }))}
                          placeholder="(11) 98765-4321" maxLength={15} className={inputClass}/>
                      </div>
                      <div>
                        <label className={labelClass}>Data de nascimento</label>
                        <div className="flex gap-2">
                          <select
                            value={rascunhoInfo.nascMes}
                            onChange={e => {
                              const m = e.target.value;
                              setRascunhoInfo(r => ({ ...r, nascMes: m, nascDia: r.nascDia && Number(r.nascDia) > diasNoMes(m) ? '' : r.nascDia }));
                            }}
                            className={inputClass}>
                            <option value="">Mês</option>
                            {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
                              .map((l, i) => <option key={i + 1} value={String(i + 1)}>{l}</option>)}
                          </select>
                          <select
                            value={rascunhoInfo.nascDia}
                            onChange={e => setRascunhoInfo(r => ({ ...r, nascDia: e.target.value }))}
                            className={inputClass}>
                            <option value="">Dia</option>
                            {Array.from({ length: diasNoMes(rascunhoInfo.nascMes) }, (_, i) => String(i + 1)).map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>E-mail</label>
                      <input value={rascunhoInfo.email} type="email"
                        onChange={e => setRascunhoInfo(r => ({ ...r, email: e.target.value }))}
                        placeholder="nome@exemplo.com" className={inputClass}/>
                    </div>
                    <div>
                      <label className={labelClass}>Observações internas</label>
                      <textarea value={rascunhoInfo.obs} rows={3}
                        onChange={e => setRascunhoInfo(r => ({ ...r, obs: e.target.value }))}
                        placeholder="Ex: preferências, restrições, como nos conheceu…"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
                    </div>

                    <div className="border-t border-border pt-5">
                      <p className="text-xs font-semibold text-text-3 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                        <MapPin size={12} strokeWidth={2}/> Endereço
                      </p>
                      <div className="flex flex-col gap-3">
                        <div>
                          <label className={labelClass}>Logradouro</label>
                          <input value={rascunhoInfo.logradouro}
                            onChange={e => setRascunhoInfo(r => ({ ...r, logradouro: e.target.value }))}
                            placeholder="Rua, avenida, estrada..." className={inputClass}/>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={labelClass}>Número</label>
                            <input value={rascunhoInfo.numero}
                              onChange={e => setRascunhoInfo(r => ({ ...r, numero: e.target.value }))}
                              placeholder="Ex: 123" className={inputClass}/>
                          </div>
                          <div>
                            <label className={labelClass}>Bairro</label>
                            <input value={rascunhoInfo.bairro}
                              onChange={e => setRascunhoInfo(r => ({ ...r, bairro: e.target.value }))}
                              placeholder="Ex: Centro" className={inputClass}/>
                          </div>
                        </div>
                        <div>
                          <label className={labelClass}>
                            Complemento{' '}
                            <span className="text-text-4 normal-case font-normal">(opcional)</span>
                          </label>
                          <input value={rascunhoInfo.complemento}
                            onChange={e => setRascunhoInfo(r => ({ ...r, complemento: e.target.value }))}
                            placeholder="Ap. 12, Bloco B..." className={inputClass}/>
                        </div>
                      </div>
                    </div>

                    {erroInfo && <p className="text-red text-sm">{erroInfo}</p>}
                    <div className="flex gap-3 pt-1">
                      <button onClick={() => { resetRascunhoInfo(cliente); setErroInfo(''); setEditInfo(false); }}
                        className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
                        Cancelar
                      </button>
                      <button onClick={salvarInfo} disabled={salvandoInfo || !nomeClienteValido(rascunhoInfo.nome)}
                        className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
                        {salvandoInfo ? 'Salvando...' : 'Salvar'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <DisplayRow label="Nome completo" value={cliente.nome}/>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <DisplayRow label="Telefone" value={cliente.telefone} placeholder="Não informado"/>
                      <DisplayRow label="Data de nascimento"
                        value={cliente.data_nascimento
                          ? format(new Date(cliente.data_nascimento + 'T00:00:00'), 'dd/MM')
                          : undefined}
                        placeholder="Não informada"/>
                    </div>
                    <DisplayRow label="E-mail" value={cliente.email} placeholder="Não informado"/>
                    <DisplayRow label="Observações internas" value={cliente.observacoes} placeholder="Nenhuma"/>

                    <div className="border-t border-border pt-5">
                      <p className="text-xs font-semibold text-text-3 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                        <MapPin size={12} strokeWidth={2}/> Endereço
                      </p>
                      {temEndereco ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                          <DisplayRow label="Logradouro" value={enderecoAtual.logradouro}/>
                          <DisplayRow label="Número" value={enderecoAtual.numero} placeholder="—"/>
                          <DisplayRow label="Bairro" value={enderecoAtual.bairro}/>
                          {enderecoAtual.complemento && (
                            <DisplayRow label="Complemento" value={enderecoAtual.complemento}/>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-text-4 italic">Não informado</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Aba: Histórico — lista única (shared/clientes-consultas) */}
          {abaAtiva === 'historico' && (
            <HistoricoCliente
              embutido
              itens={itensHist}
              carregando={loadingHist}
              erro={erroHist}
              onAbrirDetalhe={d => setDetalheAberto(d)}
            />
          )}

          {/* Aba: Anamnese */}
          {abaAtiva === 'anamnese' && pode('anamnese.ver') && (
            <div>
              <div className="flex items-center justify-between px-5 pt-4">
                <div>
                  <p className="font-semibold text-text text-sm">Ficha de anamnese</p>
                  {anamnesePreenchida(anamnese) && (
                    <p className="text-xs text-text-4 mt-0.5">
                      Preenchida em {format(new Date(anamnese.salvo_em!), 'dd/MM/yyyy')}
                    </p>
                  )}
                </div>
                {!editAn && !erroCargaAn && podeEditarAnamnese(pode) && (
                  <button onClick={() => { setRascunho({ ...anamnese }); setEditAn(true); }}
                    className="flex items-center gap-1.5 text-xs text-accent font-semibold hover:underline">
                    <Edit3 size={12}/> Editar
                  </button>
                )}
              </div>

              <div className="p-5 flex flex-col gap-5">
                {erroCargaAn && (
                  <p className="text-red text-sm">Não foi possível carregar a ficha de anamnese: {erroCargaAn}</p>
                )}
                {editAn && !erroCargaAn ? (
                  <>
                    {PERGUNTAS_SIM_NAO.map(({ key, label, placeholder: ph }) => (
                      <div key={key} className="flex flex-col gap-2">
                        <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide">{label}</label>
                        <div className="flex gap-2">
                          {(['sim', 'nao'] as const).map(v => (
                            <button key={v} type="button"
                              onClick={() => setRascunho(r => ({ ...r, [key]: { ...r[key], resposta: v } }))}
                              className={`px-5 py-1.5 rounded-lg text-sm font-medium border transition ${
                                rascunho[key].resposta === v
                                  ? v === 'sim'
                                    ? (ehRestricao(key) ? 'bg-red-soft border-red/30 text-red' : 'bg-primary/10 border-primary/30 text-primary')
                                    : 'bg-green-soft border-green/30 text-green'
                                  : 'bg-bg border-border text-text-3 hover:border-accent'
                              }`}>
                              {v === 'sim' ? 'Sim' : 'Não'}
                            </button>
                          ))}
                        </div>
                        {rascunho[key].resposta === 'sim' && (
                          <textarea value={rascunho[key].detalhe}
                            onChange={e => setRascunho(r => ({ ...r, [key]: { ...r[key], detalhe: e.target.value } }))}
                            rows={2} placeholder={ph}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
                        )}
                      </div>
                    ))}

                    {PERGUNTAS_OPCOES.map(p => (
                      <div key={p.key} className="flex flex-col gap-2">
                        <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide">{p.label}</label>
                        <div className="flex flex-wrap gap-2">
                          {p.opcoes.map(o => (
                            <button key={o.valor} type="button"
                              onClick={() => setRascunho(r => ({ ...r, [p.key]: o.valor }))}
                              className={`px-4 py-1.5 rounded-lg text-sm font-medium border transition ${
                                rascunho[p.key] === o.valor ? 'bg-primary-soft border-primary/30 text-primary' : 'bg-bg border-border text-text-3 hover:border-accent'
                              }`}>
                              {o.rotulo}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}

                    <div>
                      <label className="block text-xs font-semibold text-text-2 uppercase tracking-wide mb-1.5">Informações adicionais</label>
                      <textarea value={rascunho.info_adicionais}
                        onChange={e => setRascunho(r => ({ ...r, info_adicionais: e.target.value }))}
                        rows={3} placeholder="Outras informações relevantes..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"/>
                    </div>

                    <div className="bg-primary-soft border border-primary/10 rounded-xl p-4">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input type="checkbox" checked={rascunho.declaracao_aceita}
                          onChange={e => setRascunho(r => ({ ...r, declaracao_aceita: e.target.checked }))}
                          className="mt-0.5 accent-primary flex-shrink-0 w-4 h-4"/>
                        <span className="text-xs text-text-2 leading-relaxed">
                          {TEXTO_DECLARACAO}
                        </span>
                      </label>
                    </div>

                    {erroAn && <p className="text-red text-sm">{erroAn}</p>}
                    <div className="flex gap-3">
                      <button onClick={() => { setEditAn(false); setErroAn(''); }}
                        className="flex-1 h-10 rounded-xl border border-border text-text-2 text-sm font-semibold hover:bg-bg transition">
                        Cancelar
                      </button>
                      <button disabled={salvandoAn || !empresaId || !rascunho.declaracao_aceita}
                        title={!rascunho.declaracao_aceita ? 'Cliente precisa aceitar a declaração antes de salvar' : undefined}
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
                        }}
                        className="flex-1 h-10 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition disabled:opacity-60">
                        {salvandoAn ? 'Salvando...' : 'Salvar ficha'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {PERGUNTAS_SIM_NAO.map(({ key, label }) => {
                      const item = anamnese[key];
                      return (
                        <div key={key} className="flex flex-col gap-1">
                          <p className="text-xs font-semibold text-text-3 uppercase tracking-wide">{label}</p>
                          {item.resposta === '' ? (
                            <p className="text-sm text-text-4 italic">Não respondido</p>
                          ) : (
                            <>
                              <span className={`text-sm font-semibold w-fit px-2.5 py-0.5 rounded-lg ${
                                item.resposta === 'sim'
                                  ? (ehRestricao(key) ? 'bg-red-soft text-red' : 'bg-bg text-text-2 border border-border')
                                  : 'bg-green-soft text-green'
                              }`}>
                                {item.resposta === 'sim' ? 'Sim' : 'Não'}
                              </span>
                              {item.resposta === 'sim' && item.detalhe && (
                                <p className="text-sm text-text-2 leading-relaxed mt-0.5">{item.detalhe}</p>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}

                    {PERGUNTAS_OPCOES.map(p => {
                      const rotulo = p.opcoes.find(o => o.valor === anamnese[p.key])?.rotulo;
                      return (
                        <div key={p.key} className="flex flex-col gap-1">
                          <p className="text-xs font-semibold text-text-3 uppercase tracking-wide">{p.label}</p>
                          {rotulo
                            ? <p className="text-sm text-text-2 font-semibold">{rotulo}</p>
                            : <p className="text-sm text-text-4 italic">Não respondido</p>}
                        </div>
                      );
                    })}

                    {anamnese.info_adicionais && (
                      <div>
                        <p className="text-xs font-semibold text-text-3 uppercase tracking-wide mb-1">Informações adicionais</p>
                        <p className="text-sm text-text-2 leading-relaxed">{anamnese.info_adicionais}</p>
                      </div>
                    )}

                    <div className={`flex items-start gap-3 rounded-xl p-4 border ${
                      anamnese.declaracao_aceita ? 'bg-green-soft border-green/20' : 'bg-bg border-border'
                    }`}>
                      <ShieldCheck size={16} className={`flex-shrink-0 mt-0.5 ${anamnese.declaracao_aceita ? 'text-green' : 'text-text-4'}`} strokeWidth={2}/>
                      <div>
                        <p className="text-xs leading-relaxed text-text-2">
                          {TEXTO_DECLARACAO}
                        </p>
                        <p className={`text-xs mt-1 font-semibold ${anamnese.declaracao_aceita ? 'text-green' : 'text-text-4'}`}>
                          {anamnese.declaracao_aceita ? '✓ Declaração aceita' : 'Declaração não aceita'}
                        </p>
                      </div>
                    </div>

                    {!anamnesePreenchida(anamnese) && !erroCargaAn && podeEditarAnamnese(pode) && (
                      <button onClick={() => { setRascunho({ ...anamnese }); setEditAn(true); }}
                        className="text-accent text-sm font-semibold hover:underline self-start">
                        + Preencher ficha
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

        </section>{/* fim principal */}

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

      {/* Modal de escolha: arquivar ou excluir */}
      {modalRemover && (
        <ModalTeclado aria-label="Remover cliente" aoFechar={() => setModalRemover(false)} className="bm-modal fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setModalRemover(false)} />
          <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm border border-border">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h3 className="text-[16px] font-semibold text-text">Remover cliente</h3>
              <button aria-label="Fechar" onClick={() => setModalRemover(false)}
                className="w-7 h-7 rounded-lg hover:bg-bg flex items-center justify-center text-text-4 transition">
                <X size={15}/>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3">
              <p className="text-sm text-text-3">O que você deseja fazer com "{cliente?.nome}"?</p>
              {remover.arquivar && (
              <button onClick={() => { setModalRemover(false); setConfirmArquivar(true); }}
                className="flex items-center gap-3 p-3.5 rounded-xl border border-border hover:bg-bg transition text-left">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-amber-soft)' }}>
                  <Archive size={16} style={{ color: 'var(--color-amber)' }}/>
                </div>
                <div>
                  <p className="text-sm font-semibold text-text">Arquivar</p>
                  <p className="text-xs text-text-4">Some das listas, mas o histórico é mantido</p>
                </div>
              </button>
              )}
              {remover.excluir && (
              <button onClick={pedirExclusao}
                className="flex items-center gap-3 p-3.5 rounded-xl border border-border hover:bg-rose-soft transition text-left">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-rose-soft)' }}>
                  <Trash2 size={16} style={{ color: 'var(--color-rose)' }}/>
                </div>
                <div>
                  <p className="text-sm font-semibold text-text">Excluir permanentemente</p>
                  <p className="text-xs text-text-4">Apaga para sempre — só é possível sem histórico</p>
                </div>
              </button>
              )}
            </div>
          </div>
        </ModalTeclado>
      )}

      {/* Toast de erro ao tentar excluir */}
      {erroExcluir && (
        <div className="bm-entra-aviso fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] max-w-sm bg-rose text-white text-sm px-5 py-3 rounded-2xl shadow-lg flex items-start gap-2">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5"/>
          <p className="flex-1">{erroExcluir}</p>
          <button aria-label="Fechar" onClick={() => setErroExcluir('')} className="flex-shrink-0"><X size={14}/></button>
        </div>
      )}
    </div>
  );
}
