/**
 * Subtítulo da comanda aberta (web e app): "10:00 · Alongamento em gel · Lu".
 *
 * Mostra o horário (Brasília) e os serviços do primeiro atendimento do dia,
 * o primeiro nome de cada profissional e, quando a cliente tem mais de um
 * atendimento na mesma comanda, "+N atendimento(s)".
 */
import { horaBRT } from './periodos';

export type AtendimentoCabecalho = {
  data_hora_inicio: string;
  profissional: { nome: string } | null;
  servico: { nome: string } | null;
  agendamento_servicos?: { ordem: number; servico: { nome: string } | null }[] | null;
};

export const TEXTO_COMANDA_SO_EXTRAS = 'Só produtos/serviços extras';

/** Nomes dos serviços de um atendimento, na ordem do agendamento ("A + B"). */
export function nomesServicosAtendimento(ag: AtendimentoCabecalho): string {
  const linhas = [...(ag.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
  const nomes = linhas.map(s => s.servico?.nome).filter((n): n is string => !!n);
  if (nomes.length > 0) return nomes.join(' + ');
  return ag.servico?.nome ?? '—';
}

/** Texto do subtítulo; sem atendimentos = comanda só com extras. */
export function resumoCabecalhoComanda(ags: AtendimentoCabecalho[]): string {
  if (ags.length === 0) return TEXTO_COMANDA_SO_EXTRAS;
  const ordenados = [...ags].sort((a, b) => a.data_hora_inicio.localeCompare(b.data_hora_inicio));
  const primeiro = ordenados[0];
  const profissionais = [...new Set(
    ordenados.map(a => a.profissional?.nome?.trim().split(/\s+/)[0]).filter((n): n is string => !!n),
  )];
  const partes = [horaBRT(primeiro.data_hora_inicio), nomesServicosAtendimento(primeiro)];
  if (profissionais.length > 0) partes.push(profissionais.join(', '));
  const outros = ordenados.length - 1;
  const extra = outros > 0 ? ` · +${outros} atendimento${outros > 1 ? 's' : ''}` : '';
  return partes.join(' · ') + extra;
}
