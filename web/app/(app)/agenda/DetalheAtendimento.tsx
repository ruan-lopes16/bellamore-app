'use client';

/**
 * @file agenda/DetalheAtendimento.tsx
 * Partes do detalhe do atendimento na Agenda (web), separadas de `page.tsx`:
 * - `useDetalheComanda`  — busca a comanda do atendimento só quando o detalhe abre
 *                          (`carregarDetalheAtendimento`, a mesma consulta do perfil da cliente);
 * - `DetalheAtendimento` — botões Ligar / WhatsApp / Perfil e o bloco da comanda com os pagamentos;
 * - `ClientesAgendadasFaixa` — clientes agendadas no dia / semana / mês (`@shared/clientes-agendadas`).
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, Check, CheckCheck, Clock3, Pencil, Phone, Plus, Receipt, RotateCcw, Star, Tag, UserRound, UserX, Wallet, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { ConteudoComanda } from '@/components/ConteudoComanda';
import { contatosCliente, rotuloAgendadoEm, rotuloComandaFechadaEm, statusPermitidos, MSG_CONCLUIDO_COM_COMANDA, type StatusAg } from '@shared/agenda';
import { chaveDiaBRT, horaBRT, instanteMs } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { carregarDetalheAtendimento } from '@shared/atendimento-detalhe-consultas';
import type { DetalheAtendimento as DetalheComanda } from '@shared/atendimento-detalhe';
import { carregarAvaliacao, salvarAvaliacao } from '@shared/agenda-consultas';
import { IconeWhats } from '@/components/IconeWhats';
import type { ResumoAgendadas } from '@shared/clientes-agendadas';
import { Retrato } from '@/components/Retrato';
import { Secret } from '@/components/privacy';
import { ObservacoesDoHorario } from '@/components/observacoes/LeituraObservacao';
import { usePermissoes } from '@/components/PermissoesProvider';
import { duracaoDoAg, linhasDoAg, mensagemLembrete, nomesServicosDoAg, primeiroNome, quandoE, STATUS, type Ag } from './atendimento';
import { rotuloDuracao } from './visoes';

const supabase = createClient();

/** O mínimo do atendimento que o detalhe usa. */
export type AgDoDetalhe = {
  id: string;
  comanda_id?: string | null;
  status?: string | null;
  /** Quando o atendimento foi agendado (agendamentos.created_at). */
  created_at?: string | null;
  cliente: { id: string; nome: string; telefone?: string | null } | null;
};

export type EstadoComanda = { detalhe: DetalheComanda | null; carregando: boolean; erro: string | null };

/**
 * Comanda do atendimento aberto no detalhe. Sem `comanda_id` não consulta nada. Troca rápida de
 * atendimento nunca mostra a comanda do anterior (resposta antiga é descartada). `null` = fechado.
 */
export function useDetalheComanda(ag: AgDoDetalhe | null): EstadoComanda {
  const agId = ag?.id ?? null;
  const comandaId = ag?.comanda_id ?? null;
  const [estado, setEstado] = useState<EstadoComanda>({ detalhe: null, carregando: false, erro: null });

  useEffect(() => {
    if (!agId || !comandaId) { setEstado({ detalhe: null, carregando: false, erro: null }); return; }
    let vivo = true;
    setEstado({ detalhe: null, carregando: true, erro: null });
    carregarDetalheAtendimento(supabase, agId, comandaId)
      .then(detalhe => { if (vivo) setEstado({ detalhe, carregando: false, erro: null }); })
      .catch(e => { if (vivo) setEstado({ detalhe: null, carregando: false, erro: (e as Error).message }); });
    return () => { vivo = false; };
  }, [agId, comandaId]);

  return estado;
}

/** Cada mudança de situação com o nome da ação, não do estado. */
const ACOES: Record<StatusAg, { rotulo: string; icone: typeof Check; tom?: string }> = {
  agendado: { rotulo: 'Voltar para agendado', icone: RotateCcw },
  confirmado: { rotulo: 'Confirmar', icone: Check },
  concluido: { rotulo: 'Concluir', icone: CheckCheck },
  faltou: { rotulo: 'Não veio', icone: UserX },
  cancelado: { rotulo: 'Cancelar', icone: X, tom: 'nao' },
};

/**
 * O atendimento aberto na Agenda: quem é, quando, com quem, quanto, o que dá para fazer agora e a
 * comanda. O mesmo conteúdo no painel ao lado da grade (Dia), na gaveta (Semana e Mês) e no celular.
 * Os botões de telefone somem sem telefone, "Perfil" some sem cliente, e a comanda fechada aparece
 * inteira quando existe. Sem `podeAlterar`, só mostra.
 */
export function DetalheAtendimento({ ag, comanda, empresaId, podeAlterar = false, foto, onStatus, onEditar, onRepetir }: {
  ag: Ag; comanda: EstadoComanda; empresaId?: string | null; podeAlterar?: boolean;
  /** Foto da profissional, quando houver. */
  foto?: string | null;
  onStatus?: (id: string, s: string) => void;
  onEditar?: (ag: Ag) => void;
  /** Abre um novo agendamento com a mesma cliente, serviços e profissional. */
  onRepetir?: (ag: Ag) => void;
}) {
  const { pode } = usePermissoes();
  const contatos = contatosCliente(ag.cliente?.telefone);
  const temComanda = !!ag.comanda_id;
  const agendadoEm = rotuloAgendadoEm(ag.created_at);
  const fechadaEm = temComanda ? rotuloComandaFechadaEm(comanda.detalhe?.fechadaAt) : null;
  const aberto = ag.status === 'agendado' || ag.status === 'confirmado';
  const [agora] = useState(() => Date.now());
  const vem = aberto && instanteMs(ag.data_hora_inicio) > agora;
  const linhas = linhasDoAg(ag);
  const opcoes = podeAlterar && onStatus ? statusPermitidos(ag.status as StatusAg, temComanda) ?? [] : [];
  const irComanda = `/comanda?atendimento=${encodeURIComponent(ag.id)}`;
  const abreComanda = podeAlterar && (aberto || (ag.status === 'concluido' && !temComanda)) && pode('comanda.fechar');

  return (
    <div className="atd">
      <div className="atd-quem">
        <Retrato nome={ag.cliente?.nome ?? '?'} tam={52} />
        <div>
          <h3>{ag.cliente?.nome ?? 'Sem cliente'}</h3>
          <p>{nomesServicosDoAg(ag)}</p>
        </div>
        <span className={`situacao ${ag.status}`}>{STATUS[ag.status]?.label ?? ag.status}</span>
      </div>

      {(contatos || ag.cliente) && (
        <div className="atd-contatos">
          {contatos && (
            <>
              <a href={vem ? `${contatos.whatsapp}?text=${encodeURIComponent(mensagemLembrete(ag))}` : contatos.whatsapp}
                target="_blank" rel="noopener noreferrer" className="atd-botao" title={vem ? 'Abre o WhatsApp com o lembrete pronto para enviar' : undefined}>
                <IconeWhats />{vem ? 'Lembrar' : 'WhatsApp'}
              </a>
              <a href={contatos.ligar} className="atd-botao"><Phone size={16} />Ligar</a>
            </>
          )}
          {ag.cliente && <Link href={`/clientes/${ag.cliente.id}`} className="atd-botao"><UserRound size={16} />Perfil</Link>}
        </div>
      )}

      {ag.cliente && ag.status !== 'faltou' && ag.status !== 'cancelado'
        ? <ObservacoesDoHorario cliente={ag.cliente} servicoIds={linhas.map(l => l.id)} recado={ag.observacao} />
        : ag.observacao && <p className="atd-nota">{ag.observacao}</p>}

      <dl className="atd-dados">
        <div>
          <dt><Clock3 size={17} />Horário</dt>
          <dd>
            <span className="capitalizada">{quandoE(chaveDiaBRT(ag.data_hora_inicio))}</span>, {horaBRT(ag.data_hora_inicio)} às {horaBRT(ag.data_hora_fim)}
            <small>{rotuloDuracao(duracaoDoAg(ag))}</small>
          </dd>
        </div>
        {ag.profissional && (
          <div><dt><UserRound size={17} />Profissional</dt><dd className="com-foto"><Retrato nome={ag.profissional.nome} src={foto} tam={24} equipe />{ag.profissional.nome}</dd></div>
        )}
        {linhas.map((l, i) => (
          <div key={`${l.id}-${i}`}>
            <dt>{i ? <Plus size={17} /> : <Tag size={17} />}<span>{l.nome}{linhas.length > 1 && <small>{rotuloDuracao(l.minutos)}</small>}</span></dt>
            <dd>{ag.pacote_cliente_id ? 'No pacote' : <Secret>{formatarMoeda(l.valor)}</Secret>}</dd>
          </div>
        ))}
        {linhas.length > 1 && !ag.pacote_cliente_id && <div><dt><Wallet size={17} />Total</dt><dd><Secret>{formatarMoeda(Number(ag.valor))}</Secret></dd></div>}
      </dl>

      {opcoes.length > 0 ? (
        <div className="atd-acoes" role="group" aria-label="Mudar situação do atendimento">
          {aberto && (
            <div className="atd-seg">
              {(['agendado', 'confirmado'] as const).map(s => (
                <button key={s} type="button" aria-pressed={ag.status === s} onClick={() => { if (ag.status !== s) onStatus!(ag.id, s); }}>{STATUS[s].label}</button>
              ))}
            </div>
          )}
          {onEditar && <button type="button" className="atd-botao" onClick={() => onEditar(ag)}><Pencil size={16} />Editar</button>}
          {opcoes.filter(s => !aberto || (s !== 'agendado' && s !== 'confirmado')).map(s => {
            const { rotulo, icone: Icone, tom } = ACOES[s];
            return (
              <button key={s} type="button" className={`atd-botao${tom ? ` ${tom}` : ''}`} onClick={() => onStatus!(ag.id, s)}>
                <Icone size={16} />{s === 'cancelado' ? 'Cancelar' : rotulo}
              </button>
            );
          })}
        </div>
      ) : podeAlterar && temComanda && ag.status === 'concluido' && <p className="atd-aviso">{MSG_CONCLUIDO_COM_COMANDA}</p>}

      {podeAlterar && ag.status === 'concluido' && ag.cliente && empresaId && (
        <AvaliacaoDetalhe key={ag.id} agendamentoId={ag.id} empresaId={empresaId} clienteId={ag.cliente.id}/>
      )}

      {temComanda && (
        <section className="atd-bloco">
          <h4>Comanda</h4>
          <ConteudoComanda detalhe={comanda.detalhe} carregando={comanda.carregando} erro={comanda.erro}/>
        </section>
      )}

      {(agendadoEm || fechadaEm) && <p className="atd-registro">{[agendadoEm, fechadaEm].filter(Boolean).join('. ')}</p>}

      {(abreComanda || (temComanda && podeAlterar && pode('comanda.editar_fechada')) || (onRepetir && ag.cliente)) && (
        <div className="atd-pe">
          {abreComanda && <Link href={irComanda} className="atd-comanda"><Receipt size={18} />Abrir comanda</Link>}
          {temComanda && podeAlterar && pode('comanda.editar_fechada') && <Link href={irComanda} className="atd-botao"><Receipt size={16} />Editar comanda</Link>}
          {onRepetir && ag.cliente && (
            <button type="button" className="atd-botao" onClick={() => onRepetir(ag)}>
              <CalendarPlus size={16} />{aberto ? 'Agendar outro igual' : `Agendar retorno de ${primeiroNome(ag.cliente.nome)}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Seção "Avaliação" do atendimento concluído: lê a nota já dada (`carregarAvaliacao`) e permite
 * dar ou corrigir (`salvarAvaliacao` faz upsert). Erro de leitura mostra "Tentar de novo" e nunca
 * deixa salvar às cegas por cima de uma nota que não foi lida. Também aparece na comanda fechada,
 * onde `compacta` só mostra o comentário depois que a nota é escolhida.
 */
export function AvaliacaoDetalhe({ agendamentoId, empresaId, clienteId, titulo = 'Avaliação', compacta = false }: {
  agendamentoId: string; empresaId: string; clienteId: string;
  titulo?: string; compacta?: boolean;
}) {
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [recarga, setRecarga] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    let vivo = true;
    setCarregando(true); setErroCarga('');
    carregarAvaliacao(supabase as unknown as Parameters<typeof carregarAvaliacao>[0], agendamentoId)
      .then(a => {
        if (!vivo) return;
        setNota(a?.nota ?? 0); setComentario(a?.comentario ?? ''); setCarregando(false);
      })
      .catch(e => {
        if (!vivo) return;
        setErroCarga((e as Error).message || 'Não foi possível carregar a avaliação.'); setCarregando(false);
      });
    return () => { vivo = false; };
  }, [agendamentoId, recarga]);

  async function salvar() {
    if (nota === 0 || salvando) return;
    setSalvando(true); setErro(''); setSalvo(false);
    try {
      await salvarAvaliacao(supabase as unknown as Parameters<typeof salvarAvaliacao>[0], {
        empresaId, agendamentoId, clienteId, nota, comentario,
      });
      setSalvo(true);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="atd-bloco flex flex-col gap-2.5">
      <h4>{titulo}</h4>
      {carregando ? (
        <p className="text-xs text-text-3">Carregando…</p>
      ) : erroCarga ? (
        <div>
          <p className="text-xs font-semibold text-red">{erroCarga}</p>
          <button type="button" onClick={() => setRecarga(n => n + 1)} className="mt-1 text-xs font-bold text-primary underline">
            Tentar de novo
          </button>
        </div>
      ) : (
        <>
          <div className="atd-estrelas">
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} type="button" aria-label={`${i} estrela${i > 1 ? 's' : ''}`}
                aria-pressed={i <= nota} onClick={() => { setNota(i); setSalvo(false); }}>
                <Star size={25} strokeWidth={1.6}
                  fill={i <= nota ? 'var(--color-amber)' : 'none'}
                  style={i <= nota ? { color: 'var(--color-amber)' } : undefined}/>
              </button>
            ))}
          </div>
          {(!compacta || nota > 0) && <textarea
            value={comentario}
            onChange={e => { setComentario(e.target.value); setSalvo(false); }}
            placeholder="Comentário"
            aria-label="Comentário"
            rows={2}
            className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text text-sm placeholder:text-text-4 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition resize-none"
          />}
          {erro && <p className="text-xs font-semibold text-red">{erro}</p>}
          {salvo && <p className="text-xs font-semibold text-green">Avaliação salva</p>}
          {(!compacta || nota > 0) && <button type="button" onClick={salvar} disabled={nota === 0 || salvando}
            className="h-9 rounded-lg text-[13px] font-semibold border border-border bg-surface text-text transition hover:bg-bg disabled:opacity-40">
            {salvando ? 'Salvando...' : 'Salvar avaliação'}
          </button>}
        </>
      )}
    </section>
  );
}

/**
 * Clientes agendadas no dia, na semana (domingo a sábado) e no mês do dia escolhido — regra única
 * de `@shared/clientes-agendadas` (pessoas diferentes, sem cancelados). Vale para dias futuros.
 * Carregando mostra esqueleto; com erro mostra "—" (nunca zero).
 */
export function ClientesAgendadasFaixa({ resumo, carregando, erro, rotuloSemana, rotuloMes }: {
  resumo: ResumoAgendadas | null;
  carregando: boolean;
  erro: boolean;
  rotuloSemana: string;
  rotuloMes: string;
}) {
  // Faixa compacta (padrão do dono, 2026-12): sem os 4 cards do dia, só as clientes agendadas.
  const itens: { valor: number | undefined; texto: string }[] = [
    { valor: resumo?.dia.clientes, texto: 'no dia' },
    { valor: resumo?.semana.clientes, texto: rotuloSemana },
    { valor: resumo?.mes.clientes, texto: rotuloMes },
  ];
  // Redesign Fichário (2026-12): uma linha de texto, sem painel nem rótulo em caixa alta.
  return (
    <div className="mb-3 px-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text-3">
      <span className="font-medium text-text-2">Clientes agendadas</span>
      {itens.map(i => (
        <span key={i.texto} className="inline-flex items-baseline gap-1 whitespace-nowrap">
          {carregando ? <Sk className="h-3.5 w-6 inline-block"/> : (
            <b className="font-semibold tabular-nums text-text">{erro || i.valor === undefined ? '—' : i.valor}</b>
          )}
          <span>{i.texto}</span>
        </span>
      ))}
    </div>
  );
}

