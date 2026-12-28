/**
 * @file clientes-ficha.ts
 * Leituras da ficha da cliente tiradas do histórico já carregado (sem consulta nova): ritmo de
 * retorno, próximo horário e a linha de apoio dos números. Usadas pelo web; servem ao app também.
 */
import { formatarMoeda } from './moeda';
import { chaveDiaBRT, diasEntre, rotuloDataBR, somarDias, somarMeses } from './periodos';
import type { ItemHistorico } from './clientes-consultas';
import type { Agregado, AtendimentoBase, ClienteBase } from './clientes-segmentos';

type Atendimento = Extract<ItemHistorico, { tipo: 'atendimento' }>;

/** Dias à frente de hoje que a linha do tempo mostra (cabe o retorno previsto da maioria). */
const FUTURO = 45;
const PASSADO_MINIMO = 90;
const PASSADO_MAXIMO = 210;
/** Fora desta faixa a média não diz nada: retoques seguidos ou visitas soltas no ano. */
const INTERVALO_MINIMO = 7;
const INTERVALO_MAXIMO = 119;

export type RitmoRetorno = {
  /** Visitas que cabem na linha, da mais antiga para a mais nova. `posicao` de 0 a 100. */
  visitas: { id: string; dia: string; servicos: string; posicao: number }[];
  meses: { chave: string; posicao: number }[];
  hoje: number;
  /** Média de dias entre visitas; `null` quando ainda não há ritmo. */
  intervalo: number | null;
  /** Quando ela costuma voltar, pela média. `posicao` nula = fora da linha. */
  retorno: { dia: string; posicao: number | null; atrasado: boolean } | null;
};

/**
 * Ritmo de retorno da cliente: as visitas concluídas numa linha do tempo e a data em que ela costuma
 * voltar (última visita + média de dias entre as visitas). `null` quando ainda não houve visita.
 * Duas visitas no mesmo dia contam como uma.
 */
export function ritmoDeRetorno(itens: ItemHistorico[], hoje: string): RitmoRetorno | null {
  const porDia = new Map<string, Atendimento>();
  for (const i of itens) {
    if (i.tipo !== 'atendimento' || i.status !== 'concluido') continue;
    const dia = chaveDiaBRT(i.data);
    if (dia <= hoje) porDia.set(dia, i);
  }
  const dias = [...porDia.keys()].sort();
  if (dias.length === 0) return null;
  const primeiro = dias[0];
  const ultimo = dias[dias.length - 1];

  const passado = Math.min(PASSADO_MAXIMO, Math.max(PASSADO_MINIMO, diasEntre(primeiro, hoje) + 10));
  const inicio = somarDias(hoje, -passado);
  const posicao = (dia: string) => Math.round((diasEntre(inicio, dia) / (passado + FUTURO)) * 1000) / 10;

  const media = dias.length > 1 ? Math.round(diasEntre(primeiro, ultimo) / (dias.length - 1)) : 0;
  const intervalo = media >= INTERVALO_MINIMO && media <= INTERVALO_MAXIMO ? media : null;
  const volta = intervalo ? somarDias(ultimo, intervalo) : null;
  const pVolta = volta ? posicao(volta) : 0;

  const meses: RitmoRetorno['meses'] = [];
  const fim = somarDias(hoje, FUTURO);
  for (let m = somarMeses(inicio.slice(0, 7), 1); `${m}-01` <= fim; m = somarMeses(m, 1)) {
    const p = posicao(`${m}-01`);
    if (p <= 94) meses.push({ chave: m, posicao: p });
  }

  return {
    visitas: dias.filter(d => d >= inicio).map(d => {
      const a = porDia.get(d)!;
      return { id: a.id, dia: d, servicos: a.servicos, posicao: posicao(d) };
    }),
    meses,
    hoje: posicao(hoje),
    intervalo,
    retorno: volta ? { dia: volta, posicao: pVolta >= 0 && pVolta <= 100 ? pVolta : null, atrasado: volta < hoje } : null,
  };
}

/** Frase do ritmo, igual para quem vê a linha do tempo e para quem usa leitor de tela. */
export function textoRitmo(r: RitmoRetorno): string {
  if (!r.intervalo) return 'Ainda sem ritmo definido';
  return `Volta a cada ${r.intervalo} dias, em média`;
}

/** Atendimento marcado mais próximo (agendado ou confirmado, a partir de agora). */
export function proximoHorario(itens: ItemHistorico[], agora: number): Atendimento | null {
  let melhor: Atendimento | null = null;
  for (const i of itens) {
    if (i.tipo !== 'atendimento' || (i.status !== 'agendado' && i.status !== 'confirmado')) continue;
    const quando = new Date(i.data).getTime();
    if (quando < agora || (melhor && quando >= new Date(melhor.data).getTime())) continue;
    melhor = i;
  }
  return melhor;
}

export type ApoioKpi = { texto: string; secreto: boolean } | null;

/**
 * Linha de apoio de cada número da ficha, na ordem de `kpisPerfilCliente`: desde quando vem, média
 * por visita, data da última visita e quantas vezes fez o serviço favorito.
 */
export function apoioKpisCliente(agregado: Agregado | null, itens: ItemHistorico[]): ApoioKpi[] {
  if (!agregado || agregado.atendimentos === 0) return [null, null, null, null];
  const feitos = itens.filter((i): i is Atendimento => i.tipo === 'atendimento' && i.status === 'concluido');
  const primeira = feitos.reduce<string | null>((m, a) => (!m || a.data < m ? a.data : m), null);
  const favorito = agregado.servicoFavorito?.nome;
  const vezes = favorito ? feitos.filter(a => a.servicos.split(' + ').includes(favorito)).length : 0;
  return [
    primeira ? { texto: `desde ${rotuloDataBR(chaveDiaBRT(primeira))}`, secreto: false } : null,
    { texto: `${formatarMoeda(agregado.totalGasto / agregado.atendimentos)} por visita`, secreto: true },
    agregado.ultimaVisita ? { texto: rotuloDataBR(chaveDiaBRT(agregado.ultimaVisita)), secreto: false } : null,
    vezes > 0 ? { texto: vezes === 1 ? 'uma vez' : `${vezes} vezes`, secreto: false } : null,
  ];
}

export type OrdemClientes = 'recente' | 'nome';

/** Ordem da lista: última visita (quem nunca veio fica no fim) ou nome. Não muda a lista recebida. */
export function ordenarClientes(clientes: ClienteBase[], ag: Map<string, Agregado>, ordem: OrdemClientes): ClienteBase[] {
  const visita = (c: ClienteBase) => ag.get(c.id)?.ultimaVisita ?? '';
  const porNome = (a: ClienteBase, b: ClienteBase) => a.nome.localeCompare(b.nome, 'pt-BR');
  return [...clientes].sort((a, b) => (ordem === 'nome' ? 0 : visita(b).localeCompare(visita(a))) || porNome(a, b));
}

/** Serviço feito na última visita de cada cliente (a lista mostra embaixo da data). */
export function servicosDaUltimaVisita(atend: AtendimentoBase[]): Map<string, string> {
  const ultima = new Map<string, { data: string; nome: string }>();
  for (const a of atend) {
    if (!a.cliente_id || !a.servico_nome) continue;
    const atual = ultima.get(a.cliente_id);
    if (!atual || a.data_hora_inicio > atual.data) ultima.set(a.cliente_id, { data: a.data_hora_inicio, nome: a.servico_nome });
  }
  return new Map([...ultima].map(([id, u]) => [id, u.nome]));
}

/** Outra cliente já cadastrada com o mesmo telefone completo (aviso no cadastro, nunca bloqueio). */
export function clienteComMesmoTelefone(clientes: ClienteBase[], telefone: string): ClienteBase | null {
  const digitos = telefone.replace(/\D/g, '');
  if (digitos.length < 10) return null;
  return clientes.find(c => (c.telefone ?? '').replace(/\D/g, '') === digitos) ?? null;
}
