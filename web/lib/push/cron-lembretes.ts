/**
 * @file web/lib/push/cron-lembretes.ts
 * Motor do cron de lembretes (rota /api/cron/lembretes), separado da rota para ser testado com db
 * e fetch falsos. 1 push único antes de cada atendimento agendado/confirmado, pelo web push
 * E pelo app nativo (Expo), para a profissional do atendimento e as donas/gestoras da empresa.
 * A antecedência e a observação da cliente vêm da migration 115; sem ela, 30 min e sem observação.
 *
 * Único de verdade: `lembrete_30min_em` é marcado ANTES de enviar, e só se ainda estiver vazio
 * (`.is(null)` + `.select('id')`). Se outro cron já marcou, ou a marcação falhou, nada é enviado —
 * o lembrete nunca repete. Depois de marcado, cada canal (web, app, linha em notificacoes) falha
 * sozinho, sem levar os outros junto. A marcação também confere horário, profissional e status: se o
 * atendimento mudou depois da leitura, este aviso não sai com o dado velho.
 *
 * Quem desligou `users.notif_lembrete_atendimento` (077) é pulado (nem push, nem notificação).
 * Sem a 097 o app não recebe pelo servidor: o app antigo já agenda o lembrete local, e
 * `users.push_token` faria o aviso chegar dobrado.
 */
import {
  selecionarLembrete, corpoLembrete, tituloLembrete, destinatarios,
  ALVO_MIN, FOLGA_MIN, type AgLembrete,
} from '@shared/lembretes';
import { linhasDaObservacao, observacoesDosServicos, temAnotacao } from '@shared/observacoes';
import {
  AVISO_PADRAO, carregarModelosObs, carregarObservacoes, semMigration115, type ConfigAviso,
} from '@shared/observacoes-consultas';
import { chaveDiaBRT } from '@shared/periodos';
import {
  carregarDispositivosExpo, enviarPushExpo, enviarWebPush, inscricoesPorUsuario,
  type ClienteDbCron, type EnviarWeb, type InscricaoWeb,
} from './expo';

export type DepsCron = {
  db: ClienteDbCron;
  enviarWeb: EnviarWeb;
  fetchFn?: typeof fetch;
  expoAccessToken?: string;
};

const SEL = `id, profissional_id, data_hora_inicio, lembrete_30min_em, cliente_id, servico_id, observacao,
  cliente:clientes!agendamentos_cliente_id_fkey(nome),
  servico:servicos(nome),
  agendamento_servicos(ordem, servico_id, servico:servicos(nome)),
  pacote_cliente:pacote_clientes(pacote:pacotes(nome))`;

type AgComObservacao = AgLembrete & { cliente_id: string | null; servico_ids: string[]; recado: string | null };

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapAg(r: any): AgComObservacao {
  const pacoteNome = r.pacote_cliente?.pacote?.nome as string | undefined;
  const linhas = [...(r.agendamento_servicos ?? [])].sort((a: any, b: any) => a.ordem - b.ordem);
  const multi = linhas.map((s: any) => s.servico?.nome).filter(Boolean);
  const ids = linhas.map((s: any) => s.servico_id).filter(Boolean) as string[];
  const descricao_servico = pacoteNome
    ? `Pacote ${pacoteNome}`
    : (multi.length ? multi.join(' + ') : (r.servico?.nome ?? null));
  return {
    id: r.id,
    profissional_id: r.profissional_id,
    data_hora_inicio: r.data_hora_inicio,
    cliente_nome: r.cliente?.nome ?? null,
    descricao_servico,
    lembrete_30min_em: r.lembrete_30min_em,
    cliente_id: r.cliente_id ?? null,
    servico_ids: ids.length ? ids : r.servico_id ? [r.servico_id] : [],
    recado: r.observacao ?? null,
  };
}

type EmpresaAviso = { id: string } & ConfigAviso & { com115: boolean };

/** Empresas ativas com a configuração do aviso. Sem a 115, todas ficam com o aviso de antes. */
async function lerEmpresas(db: ClienteDbCron): Promise<EmpresaAviso[]> {
  const nova = await db.from('empresas').select('id, aviso_antecedencia_min, aviso_com_observacao').eq('ativo', true);
  if (!nova.error) {
    return ((nova.data ?? []) as any[]).map(e => ({
      id: e.id, com115: true,
      antecedencia: e.aviso_antecedencia_min ?? AVISO_PADRAO.antecedencia, comObservacao: e.aviso_com_observacao !== false,
    }));
  }
  if (!semMigration115(nova.error)) {
    console.error('[lembretes] Erro ao ler empresas:', nova.error.message);
    return [];
  }
  const { data, error } = await db.from('empresas').select('id').eq('ativo', true);
  if (error) console.error('[lembretes] Erro ao ler empresas:', error.message);
  return ((data ?? []) as any[]).map(e => ({ id: e.id, com115: false, antecedencia: ALVO_MIN, comObservacao: false }));
}

/**
 * Linhas da observação de cada atendimento. Uma falha aqui não segura o aviso do horário: a pessoa
 * recebe o convite para abrir, em vez de um "sem observação" que não foi conferido.
 */
async function linhasDeObservacao(db: ClienteDbCron, empId: string, ags: AgComObservacao[], agora: Date): Promise<Map<string, string[]>> {
  try {
    const { disponivel, servicos, modelos } = await carregarModelosObs(db, empId);
    const observacoes = disponivel ? await carregarObservacoes(db, empId, ags.map(a => a.cliente_id ?? '')) : [];
    return new Map(ags.map(a => {
      const obs = observacoesDosServicos({ clienteId: a.cliente_id, servicoIds: a.servico_ids, todos: servicos, modelos, observacoes });
      const recado = a.recado?.trim() ? `Só hoje: ${a.recado.trim()}` : null;
      const linhas = linhasDaObservacao(obs, chaveDiaBRT(agora), recado).map(l => l.texto);
      const vazio = obs.some(temAnotacao) ? 'Tem observação. Abra para ver.' : 'Sem observação neste serviço ainda.';
      return [a.id, linhas.length ? linhas : [vazio]];
    }));
  } catch (e) {
    console.error('[lembretes] Erro ao ler observações; avisa só o horário:', e instanceof Error ? e.message : String(e));
    return new Map(ags.map(a => [a.id, ['Abra para ver a observação.']]));
  }
}

/** Roda uma passada do cron. @returns quantos pushes (web + app) foram aceitos. */
export async function executarCronLembretes(deps: DepsCron & { agora: Date }): Promise<{ enviados: number }> {
  const { db, agora } = deps;
  const opcoesExpo = { fetchFn: deps.fetchFn, accessToken: deps.expoAccessToken };
  const empresas = await lerEmpresas(db);

  let enviados = 0;

  for (const empresa of empresas) {
    const empId = empresa.id;
    const limiteSup = new Date(agora.getTime() + (empresa.antecedencia + FOLGA_MIN) * 60_000).toISOString();

    const [{ data: membros, error: errMembros }, { data: subs, error: errSubs }, { data: agsRaw }] = await Promise.all([
      db.from('empresa_membros').select('user_id, role, usuario:users(notif_lembrete_atendimento)').eq('empresa_id', empId).eq('ativo', true),
      db.from('web_push_subscriptions').select('user_id, endpoint, p256dh, auth').eq('empresa_id', empId),
      db.from('agendamentos').select(SEL)
        .eq('empresa_id', empId)
        .in('status', ['agendado', 'confirmado'])
        .gte('data_hora_inicio', agora.toISOString())
        .lte('data_hora_inicio', limiteSup),
    ]);

    const elegiveis = selecionarLembrete(((agsRaw ?? []) as any[]).map(mapAg), agora, empresa.antecedencia);
    if (!elegiveis.length) continue;

    // Leitura falhou: NÃO marca nada (marcar sem conseguir enviar perderia todos os lembretes da
    // empresa nesta passada). Quem não foi marcado continua na janela do próximo cron.
    if (errMembros || errSubs) {
      console.error('[lembretes] Erro ao ler membros/inscrições; tenta no próximo cron:', (errMembros ?? errSubs).message);
      continue;
    }

    const subsPorUser = inscricoesPorUsuario(subs as InscricaoWeb[] | null);
    const querLembrete = new Set(
      ((membros ?? []) as any[])
        .filter(m => m.usuario?.notif_lembrete_atendimento !== false)
        .map(m => m.user_id as string),
    );
    const disp = await carregarDispositivosExpo(db, empId, [...querLembrete], { legado: false });
    if (disp.erro) continue; // mesmo motivo: sem marcar, o próximo cron tenta de novo
    const observacoes = empresa.comObservacao ? await linhasDeObservacao(db, empId, elegiveis, agora) : null;

    for (const ag of elegiveis) {
      // Marca primeiro: só quem conseguir marcar (ainda vazio) envia.
      const marcado = await db.from('agendamentos')
        .update({ lembrete_30min_em: agora.toISOString() })
        .eq('id', ag.id)
        .eq('data_hora_inicio', ag.data_hora_inicio)
        .eq('profissional_id', ag.profissional_id)
        .in('status', ['agendado', 'confirmado'])
        .is('lembrete_30min_em', null)
        .select('id');
      if (marcado.error) {
        console.error('[lembretes] Erro ao marcar lembrete enviado:', marcado.error.message);
        continue;
      }
      if (!(marcado.data ?? []).length) continue;

      const titulo = tituloLembrete(ag);
      const body = corpoLembrete(ag, agora, observacoes?.get(ag.id));
      const url = `/agenda?atendimento=${ag.id}`;
      const destino = destinatarios(ag.profissional_id, (membros ?? []) as { user_id: string; role: string }[])
        .filter(uid => querLembrete.has(uid));

      // Web push
      const vistos = new Set<string>();
      const inscricoes: InscricaoWeb[] = [];
      for (const uid of destino) {
        for (const s of subsPorUser.get(uid) ?? []) {
          if (vistos.has(s.endpoint)) continue;
          vistos.add(s.endpoint);
          inscricoes.push(s);
        }
      }
      const tag = `atendimento-${ag.id}-${ag.data_hora_inicio}`;
      enviados += await enviarWebPush(db, inscricoes, JSON.stringify({ title: titulo, body, url, tag }), deps.enviarWeb, { repetirTransitoria: true });

      // App nativo
      enviados += await enviarPushExpo(
        db, disp,
        destino.map(userId => ({ userId, titulo, corpo: body, dados: { tipo: 'agendamento', url, agendamentoId: ag.id } })),
        opcoesExpo,
      );

      // Notificação no sino (só da profissional do atendimento, como antes)
      if (querLembrete.has(ag.profissional_id)) {
        try {
          const { error } = await db.from('notificacoes').insert({
            user_id: ag.profissional_id, empresa_id: empId,
            tipo: 'agendamento', titulo, mensagem: body, ...(empresa.com115 ? { agendamento_id: ag.id } : {}),
          });
          if (error) console.error('[lembretes] Erro ao gravar notificação:', error.message);
        } catch (e) {
          console.error('[lembretes] Falha ao gravar notificação:', e instanceof Error ? e.message : String(e));
        }
      }
    }
  }

  return { enviados };
}
