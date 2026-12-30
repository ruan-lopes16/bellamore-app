'use client';

/**
 * @file agenda/useMover.tsx
 * Regras de mover um atendimento direto na grade (arrastando ou com Shift + setas).
 *
 * A tela muda na hora e o banco é avisado em seguida; se ele recusar, o cartão volta. As mesmas
 * travas do formulário valem aqui: horário ocupado ou bloqueado não aceita, horário que já passou
 * pergunta antes, e só muda quem pode editar o atendimento. Depois de gravar, dá para desfazer.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { instanteNoPassado, MSG_HORARIO_PASSADO, type Janela } from '@shared/agenda';
import { chaveDiaBRT, diasEntre, horaBRT, hojeBRT, instanteMs, somarDias } from '@shared/periodos';
import { mensagemErroBanco } from '@shared/erros';
import { duracaoDoAg, primeiroNome, quandoE, type Ag, type Bloqueio } from './atendimento';
import { passoPelaTecla, type RegrasMover } from './arrastar';
import { impedimentoParaMover, minutosNoDia, periodoNoAlvo, proximoAlvo, type AlvoMover } from './visoes';

const supabase = createClient();

export type ControleMover = RegrasMover & {
  podeMover: (ag: Ag) => boolean;
  /** Shift + setas no cartão em foco. `janela` nula = Semana (os lados trocam o dia). */
  teclar: (e: KeyboardEvent, id: string, profs: string[], janela: Janela | null) => void;
};

/** Espera depois da última seta: vários toques seguidos viram uma gravação só. */
const ESPERA_TECLADO = 650;
const JANELA_SEMANA: Janela = { ini: 6, fim: 23 };

const mesmoLugar = (a: Ag, b: Ag) => instanteMs(a.data_hora_inicio) === instanteMs(b.data_hora_inicio) && a.profissional?.id === b.profissional?.id;

export function useMover({ ags, trocar, bloqueios, profissionais, podeAlterar, podeAgendarCom, empresaId, avisar, avisarErro, recarregar }: {
  ags: Ag[];
  /** Troca o atendimento na lista da tela. */
  trocar: (ag: Ag) => void;
  bloqueios: Bloqueio[];
  profissionais: { id: string; nome: string }[];
  podeAlterar: (ag: Ag) => boolean;
  podeAgendarCom: (profId: string) => boolean;
  empresaId: string | null;
  avisar: (texto: string, desfazer?: () => void) => void;
  avisarErro: (texto: string) => void;
  recarregar: () => void;
}) {
  /** Como cada atendimento estava antes das mudanças que ainda não foram gravadas. */
  const pendentes = useRef(new Map<string, { antes: Ag; timer: number }>());
  /** Uma gravação por vez: a segunda mudança confere o horário que a primeira gravou. */
  const fila = useRef<Promise<void>>(Promise.resolve());
  const [pergunta, setPergunta] = useState<{ antes: Ag; depois: Ag } | null>(null);
  const focar = useRef<string | null>(null);

  // Ao trocar de coluna o cartão é outro elemento: devolve o foco para continuar com as setas.
  useEffect(() => {
    if (!focar.current) return;
    document.querySelector<HTMLElement>(`[data-mover="${CSS.escape(focar.current)}"]`)?.focus({ preventScroll: true });
    focar.current = null;
  }, [ags]);

  const podeMover = (ag: Ag) => (ag.status === 'agendado' || ag.status === 'confirmado') && !ag.comanda_id && !!ag.profissional && podeAlterar(ag);

  function origem(id: string) {
    const ag = ags.find(a => a.id === id);
    if (!ag || !podeMover(ag)) return null;
    const dia = chaveDiaBRT(ag.data_hora_inicio);
    return { dia, profId: ag.profissional!.id, ini: minutosNoDia(ag.data_hora_inicio, dia), duracao: duracaoDoAg(ag) };
  }

  function impedimento(id: string, alvo: AlvoMover): string | null {
    const de = origem(id);
    if (!de) return 'Não pode mover';
    if (alvo.profId !== de.profId && !podeAgendarCom(alvo.profId)) return 'Só na sua agenda';
    const i = impedimentoParaMover(id, de.duracao, alvo, ags, bloqueios);
    if (!i) return null;
    return i.tipo === 'bloqueio' ? 'Horário bloqueado' : `Já tem ${primeiroNome(i.cliente) || 'atendimento'} às ${i.hora}`;
  }

  function mover(id: string, alvo: AlvoMover, espera = 0) {
    const ag = ags.find(a => a.id === id);
    if (!ag) return;
    const { inicioIso, fimIso } = periodoNoAlvo(alvo, duracaoDoAg(ag));
    const prof = profissionais.find(p => p.id === alvo.profId);
    const depois: Ag = {
      ...ag, data_hora_inicio: inicioIso, data_hora_fim: fimIso, profissional_id: alvo.profId,
      profissional: prof ? { id: prof.id, nome: prof.nome } : ag.profissional,
    };
    const anterior = pendentes.current.get(id);
    clearTimeout(anterior?.timer);
    const antes = anterior?.antes ?? ag;
    trocar(depois);
    const gravarDepois = () => {
      pendentes.current.delete(id);
      const passo = () => concluir(antes, depois);
      fila.current = fila.current.then(passo, passo);
    };
    pendentes.current.set(id, { antes, timer: window.setTimeout(gravarDepois, espera) });
  }

  async function concluir(antes: Ag, depois: Ag, confirmado = false) {
    if (mesmoLugar(antes, depois)) return;
    if (!confirmado && instanteNoPassado(depois.data_hora_inicio, Date.now())) { setPergunta({ antes, depois }); return; }
    const falha = await gravar(antes, depois, empresaId);
    if (falha) {
      trocar(antes);
      avisarErro(falha.texto);
      if (falha.recarregar) recarregar();
      return;
    }
    const nome = primeiroNome(antes.cliente?.nome) || 'Atendimento';
    const dia = chaveDiaBRT(depois.data_hora_inicio);
    const partes = [
      `${nome} agora às ${horaBRT(depois.data_hora_inicio)}`,
      dia !== chaveDiaBRT(antes.data_hora_inicio) ? quandoE(dia) : '',
      depois.profissional?.id !== antes.profissional?.id ? `com ${primeiroNome(depois.profissional?.nome)}` : '',
    ].filter(Boolean).join(', ');
    avisar(partes, () => void desfazer(antes, depois));
  }

  async function desfazer(antes: Ag, depois: Ag) {
    trocar(antes);
    const falha = await gravar(depois, antes, empresaId);
    if (!falha) return;
    trocar(depois);
    avisarErro(falha.texto);
    if (falha.recarregar) recarregar();
  }

  function negar(id: string, alvo: AlvoMover) {
    const motivo = impedimento(id, alvo);
    if (motivo) avisar(`${motivo}. O atendimento continua onde estava.`);
  }

  function teclar(e: KeyboardEvent, id: string, profs: string[], janela: Janela | null) {
    const passo = passoPelaTecla(e);
    if (!passo) return;
    e.preventDefault();
    e.stopPropagation();
    const de = origem(id);
    if (!de) { avisar('Este atendimento não pode mudar de horário por aqui.'); return; }
    let alvo: AlvoMover | null;
    if (passo.minutos) alvo = proximoAlvo(de, passo.minutos, de.duracao, janela ?? JANELA_SEMANA, a => !impedimento(id, a));
    else {
      const vizinho = janela ? profs[profs.indexOf(de.profId) + passo.lado] : de.profId;
      if (!vizinho) return;
      const dia = janela ? de.dia : somarDias(de.dia, passo.lado);
      // Na Semana, os lados ficam dentro da semana aberta.
      if (!janela && Math.floor(diasEntre('2000-01-02', dia) / 7) !== Math.floor(diasEntre('2000-01-02', de.dia) / 7)) return;
      alvo = { dia, profId: vizinho, ini: de.ini };
      if (impedimento(id, alvo)) { negar(id, alvo); return; }
    }
    if (!alvo) { avisar('Não há horário livre nessa direção.'); return; }
    focar.current = id;
    mover(id, alvo, ESPERA_TECLADO);
  }

  const controle: ControleMover = { podeMover, origem, impedimento, soltar: mover, negar, teclar };

  const dialogo = pergunta && (
    <ConfirmDialog
      open
      variant="warning"
      title={MSG_HORARIO_PASSADO}
      message={`${pergunta.antes.cliente?.nome ?? 'Atendimento'}: ${quandoE(chaveDiaBRT(pergunta.depois.data_hora_inicio), hojeBRT())} às ${horaBRT(pergunta.depois.data_hora_inicio)}.`}
      confirmLabel="Registrar"
      cancelLabel="Voltar"
      onConfirm={() => { const p = pergunta; setPergunta(null); void concluir(p.antes, p.depois, true); }}
      onCancel={() => { trocar(pergunta.antes); setPergunta(null); }}
    />
  );

  return { mover: controle, dialogo };
}

type Falha = { texto: string; recarregar: boolean };

/** Confere de novo no banco (outra pessoa pode ter marcado nesse meio-tempo) e grava horário e profissional. */
async function gravar(antes: Ag, depois: Ag, empresaId: string | null): Promise<Falha | null> {
  const { data: ocupado, error: erroConferir } = await supabase
    .from('agendamentos')
    .select('id, cliente:clientes!agendamentos_cliente_id_fkey(nome)')
    .eq('empresa_id', empresaId ?? '')
    .eq('profissional_id', depois.profissional?.id ?? '')
    .not('status', 'in', '("cancelado","faltou")')
    .lt('data_hora_inicio', depois.data_hora_fim)
    .gt('data_hora_fim', depois.data_hora_inicio)
    .neq('id', antes.id);
  if (erroConferir) return { texto: mensagemErroBanco(erroConferir, 'conferir a agenda'), recarregar: false };
  if (ocupado?.length) {
    const { cliente } = ocupado[0] as unknown as { cliente: { nome: string } | null };
    return { texto: `Nesse horário já tem ${cliente?.nome ?? 'outro atendimento'}. A agenda foi atualizada.`, recarregar: true };
  }
  // Só grava se o atendimento continua aberto e no horário que a tela mostrava.
  const { data: linhas, error } = await supabase
    .from('agendamentos')
    .update({ data_hora_inicio: depois.data_hora_inicio, data_hora_fim: depois.data_hora_fim, profissional_id: depois.profissional?.id })
    .eq('id', antes.id)
    .eq('data_hora_inicio', antes.data_hora_inicio)
    .in('status', ['agendado', 'confirmado'])
    .select('id');
  if (error) return { texto: mensagemErroBanco(error, 'mover este atendimento'), recarregar: false };
  if (!linhas?.length) return { texto: 'Este atendimento mudou em outra tela, ou você não pode mover. A agenda foi atualizada.', recarregar: true };
  return null;
}
