/**
 * @file configuracoes/tipos.ts
 * O formulário da empresa como um objeto só (`CamposEmpresa`) e as contas puras em volta dele:
 * linha do banco → campos, campos → colunas do UPDATE, horários e meta por dia aberto.
 * Web e app gravam as mesmas colunas (ver `@shared/configuracoes-empresa`).
 */
import type { createClient } from '@/lib/supabase/client';
import { formatMoeda, maskCNPJ, maskPhone, parseMoeda } from '@/lib/masks';
import { parseValorBR } from '@shared/comanda-fechamento';
import { SEGMENTOS_EMPRESA, temAlteracoes } from '@shared/configuracoes-empresa';
import { lerEnderecoEmpresa, serializarEnderecoEmpresa } from '@shared/endereco';
import { diaDaSemana, somarDias, ultimoDiaDoMes } from '@shared/periodos';
import { REGRAS_SALDO_SEM_109, regrasSaldoDaLinha, type LinhaRegrasSaldo, type RegrasSaldo } from '@shared/saldo-cliente';

type Banco = ReturnType<typeof createClient>;

/** Linha da empresa ativa (carga inicial e releitura ao voltar à tela). */
export function buscarEmpresa(db: Banco, empresaId: string) {
  return db.from('empresas').select('*').eq('id', empresaId).single();
}
export type EmpresaRow = NonNullable<Awaited<ReturnType<typeof buscarEmpresa>>['data']>;

/** Assuntos do índice. Cada um abre sozinho (sem rolar uma página longa). */
export type Secao = 'dados' | 'horarios' | 'meta' | 'cartoes' | 'reserva' | 'saldo' | 'permissoes' | 'perfil' | 'notificacoes' | 'aparencia';

export type DiaSemana = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
export type HorarioDia = { aberto: boolean; inicio: string; fim: string };
export type Horarios = Record<DiaSemana, HorarioDia>;

export const DIAS: { key: DiaSemana; label: string }[] = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira' },
  { key: 'qua', label: 'Quarta-feira' },
  { key: 'qui', label: 'Quinta-feira' },
  { key: 'sex', label: 'Sexta-feira' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' },
];
/** Ordem de `Date.getDay()`: domingo é 0. */
const POR_NUMERO: DiaSemana[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

export const HORARIO_DEFAULT: Horarios = {
  seg: { aberto: true, inicio: '08:00', fim: '18:00' },
  ter: { aberto: true, inicio: '08:00', fim: '18:00' },
  qua: { aberto: true, inicio: '08:00', fim: '18:00' },
  qui: { aberto: true, inicio: '08:00', fim: '18:00' },
  sex: { aberto: true, inicio: '08:00', fim: '18:00' },
  sab: { aberto: true, inicio: '08:00', fim: '13:00' },
  dom: { aberto: false, inicio: '08:00', fim: '12:00' },
};

export type ModoTaxa = 'percentual' | 'fixo';

/** Tudo o que a dona (ou quem tem `config.taxas`) edita da empresa, como texto de campo. */
export type CamposEmpresa = {
  nome: string; segmento: string; cnpj: string; telefone: string;
  cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
  logoUrl: string;
  horarios: Horarios;
  metaMensal: string;
  taxaAtiva: boolean; taxaModo: ModoTaxa; taxaValor: string; taxaAplicaCancelado: boolean; taxaAplicaFaltou: boolean;
  reservaAtiva: boolean; reservaModo: ModoTaxa; reservaValor: string;
  saldoExpiraAtivo: boolean; saldoValidadeDias: string;
  /** 109: o que o saldo paga, troco como saldo e repasse da taxa (sem a 109: escondido e não enviado). */
  regrasSaldo: RegrasSaldo;
};
export type MudarCampos = (parte: Partial<CamposEmpresa>) => void;

export const CAMPOS_VAZIOS: CamposEmpresa = {
  nome: '', segmento: 'Estúdio', cnpj: '', telefone: '',
  cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '',
  logoUrl: '', horarios: HORARIO_DEFAULT, metaMensal: '',
  taxaAtiva: false, taxaModo: 'percentual', taxaValor: '0', taxaAplicaCancelado: true, taxaAplicaFaltou: true,
  reservaAtiva: false, reservaModo: 'percentual', reservaValor: '0',
  saldoExpiraAtivo: false, saldoValidadeDias: '90', regrasSaldo: REGRAS_SALDO_SEM_109,
};

/** Linha do banco → campos (carga inicial e ao voltar à tela). */
export function camposDaEmpresa(empresa: EmpresaRow): CamposEmpresa {
  // Endereço da empresa pela regra única de shared (JSON; lê também o formato antigo por vírgula).
  const end = lerEnderecoEmpresa(empresa.endereco);
  return {
    nome: empresa.nome ?? '',
    segmento: empresa.segmento ?? 'Estúdio',
    cnpj: maskCNPJ(empresa.cnpj ?? ''),
    telefone: maskPhone(empresa.telefone ?? ''),
    cep: end.cep, rua: end.rua, numero: end.numero, complemento: end.complemento,
    bairro: end.bairro, cidade: end.cidade, uf: end.uf,
    logoUrl: empresa.logo_url ?? '',
    horarios: { ...HORARIO_DEFAULT, ...(empresa.horario_funcionamento as Horarios | null) },
    metaMensal: empresa.meta_mensal ? formatMoeda(Number(empresa.meta_mensal)) : '',
    taxaAtiva: empresa.taxa_cancelamento_ativa ?? false,
    taxaModo: (empresa.taxa_cancelamento_modo as ModoTaxa) ?? 'percentual',
    taxaValor: String(empresa.taxa_cancelamento_valor ?? 0).replace('.', ','),
    taxaAplicaCancelado: empresa.taxa_cancelamento_aplica_cancelado ?? true,
    taxaAplicaFaltou: empresa.taxa_cancelamento_aplica_faltou ?? true,
    reservaAtiva: empresa.taxa_reserva_ativa ?? false,
    reservaModo: (empresa.taxa_reserva_modo as ModoTaxa) ?? 'percentual',
    reservaValor: String(empresa.taxa_reserva_valor ?? 0).replace('.', ','),
    saldoExpiraAtivo: empresa.saldo_expira_ativo ?? false,
    saldoValidadeDias: String(empresa.saldo_validade_dias != null ? empresa.saldo_validade_dias : 90),
    regrasSaldo: regrasSaldoDaLinha(empresa as LinhaRegrasSaldo),
  };
}

/** Dias de validade do saldo: inteiro maior que zero, ou null. */
export function diasValidos(v: string): number | null {
  const n = Number(v.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Colunas que só a dona grava. */
export function dadosDoFormulario(c: CamposEmpresa) {
  const { cep, rua, numero, complemento, bairro, cidade, uf } = c;
  return {
    nome:                  c.nome.trim(),
    segmento:              c.segmento        || SEGMENTOS_EMPRESA[0],
    cnpj:                  c.cnpj.trim()     || null,
    telefone:              c.telefone.trim() || null,
    endereco:              serializarEnderecoEmpresa({ cep, rua, numero, complemento, bairro, cidade, uf }),
    logo_url:              c.logoUrl         || null,
    horario_funcionamento: c.horarios,
    meta_mensal:           parseMoeda(c.metaMensal),
  };
}

/** Colunas liberadas por `config.taxas` (a dona sempre tem). */
export function taxasDoFormulario(c: CamposEmpresa) {
  const { taxaValor, reservaValor, regrasSaldo } = c;
  return {
    taxa_cancelamento_ativa:             c.taxaAtiva,
    taxa_cancelamento_modo:              c.taxaModo,
    taxa_cancelamento_valor:             parseValorBR(taxaValor),
    taxa_cancelamento_aplica_cancelado:  c.taxaAplicaCancelado,
    taxa_cancelamento_aplica_faltou:     c.taxaAplicaFaltou,
    taxa_reserva_ativa: c.reservaAtiva,
    taxa_reserva_modo:  c.reservaModo,
    taxa_reserva_valor: parseValorBR(reservaValor),
    saldo_expira_ativo:  c.saldoExpiraAtivo,
    saldo_validade_dias: c.saldoExpiraAtivo ? diasValidos(c.saldoValidadeDias) : null,
    ...(regrasSaldo.disponivel ? {
      saldo_paga_servicos:    regrasSaldo.pagaServicos,
      saldo_paga_extras:      regrasSaldo.pagaExtras,
      saldo_paga_produtos:    regrasSaldo.pagaProdutos,
      saldo_paga_pacotes:     regrasSaldo.pagaPacotes,
      saldo_aceita_troco:     regrasSaldo.aceitaTroco,
      taxa_repasse_permitido: regrasSaldo.repassePermitido,
      taxa_repasse_padrao:    regrasSaldo.repassePermitido && regrasSaldo.repassePadrao,
    } : {}),
  };
}

export type FormEmpresa = { dados: ReturnType<typeof dadosDoFormulario>; taxas: ReturnType<typeof taxasDoFormulario> };
export function formDaEmpresa(c: CamposEmpresa): FormEmpresa {
  return { dados: dadosDoFormulario(c), taxas: taxasDoFormulario(c) };
}

/** Em que assunto fica cada campo, para dizer o que falta salvar. */
const ASSUNTO: Partial<Record<keyof CamposEmpresa, Secao>> = {
  horarios: 'horarios', metaMensal: 'meta', taxaAtiva: 'reserva', taxaModo: 'reserva', taxaValor: 'reserva',
  taxaAplicaCancelado: 'reserva', taxaAplicaFaltou: 'reserva', reservaAtiva: 'reserva', reservaModo: 'reserva', reservaValor: 'reserva',
  saldoExpiraAtivo: 'saldo', saldoValidadeDias: 'saldo',
};

/** Assuntos com mudança ainda não salva, na ordem do índice. */
export function assuntosAlterados(carregado: CamposEmpresa, atual: CamposEmpresa): Secao[] {
  const mudou = new Set<Secao>();
  for (const k of Object.keys(atual) as (keyof CamposEmpresa)[]) {
    if (!temAlteracoes(carregado[k], atual[k])) continue;
    if (k !== 'regrasSaldo') { mudou.add(ASSUNTO[k] ?? 'dados'); continue; }
    const { repassePermitido: rp, repassePadrao: rd, ...saldo } = atual.regrasSaldo;
    const { repassePermitido: rp0, repassePadrao: rd0, ...saldo0 } = carregado.regrasSaldo;
    if (rp !== rp0 || rd !== rd0) mudou.add('cartoes');
    if (temAlteracoes(saldo0, saldo)) mudou.add('saldo');
  }
  return (['dados', 'horarios', 'meta', 'cartoes', 'reserva', 'saldo'] as Secao[]).filter(s => mudou.has(s));
}

/** "Dados do estúdio, Horários e Meta do mês" */
export function listarNomes(nomes: string[]): string {
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes.join('');
}

/* ── Horários ── */

/** "09:30" → 570. Campo vazio ou incompleto → null. */
export function minutosDoDia(hora: string): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(hora);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutos abertos no dia; fechado ou com horário incompleto conta zero. */
function minutosAbertos(h: HorarioDia): number {
  const de = minutosDoDia(h.inicio), ate = minutosDoDia(h.fim);
  return h.aberto && de !== null && ate !== null ? Math.max(0, ate - de) : 0;
}

/** "52 horas", "52 horas e 30 minutos". */
export function horasPorSemana(h: Horarios): string {
  const total = DIAS.reduce((t, d) => t + minutosAbertos(h[d.key]), 0);
  const horas = Math.floor(total / 60), min = total % 60;
  return `${horas} ${horas === 1 ? 'hora' : 'horas'}${min ? ` e ${min} minutos` : ''}`;
}

/** Primeiro dia aberto cujo fim não vem depois do início. */
export function diaComHorarioInvalido(h: Horarios): string | null {
  return DIAS.find(d => h[d.key].aberto && minutosAbertos(h[d.key]) === 0)?.label ?? null;
}

/** Quantos dias o estúdio abre no mês de `hoje` ("2026-12-27"). */
export function diasAbertosNoMes(h: Horarios, hoje: string): number {
  const mes = hoje.slice(0, 7), fim = ultimoDiaDoMes(mes);
  let n = 0;
  for (let dia = `${mes}-01`; dia <= fim; dia = somarDias(dia, 1)) if (h[POR_NUMERO[diaDaSemana(dia)]].aberto) n++;
  return n;
}
