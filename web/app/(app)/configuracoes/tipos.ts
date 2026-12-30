/**
 * @file configuracoes/tipos.ts
 * O formulário da empresa como um objeto só (`CamposEmpresa`) e as contas puras em volta dele:
 * linha do banco → campos, campos → colunas do UPDATE, horários e meta por dia aberto.
 * Web e app gravam as mesmas colunas (ver `@shared/configuracoes-empresa`).
 */
import type { createClient } from '@/lib/supabase/client';
import { formatMoeda, maskCNPJ, maskPhone, parseMoeda } from '@/lib/masks';
import { metasAlteradas, type MetasDoMes } from '@shared/metas-mensais';
import { parseValorBR } from '@shared/comanda-fechamento';
import { SEGMENTOS_EMPRESA, diasValidos, temAlteracoes } from '@shared/configuracoes-empresa';
import { lerEnderecoEmpresa, serializarEnderecoEmpresa } from '@shared/endereco';
import { HORARIO_DEFAULT, type Horarios } from '@shared/horario-estudio';
import { REGRAS_SALDO_SEM_109, regrasSaldoDaLinha, type LinhaRegrasSaldo, type RegrasSaldo } from '@shared/saldo-cliente';

export { diasValidos, listarNomes } from '@shared/configuracoes-empresa';
export {
  DIAS, HORARIO_DEFAULT, diaComHorarioInvalido, diasAbertosNoMes, faixaDaSemana, horasPorSemana, minutosDoDia, repetirSegunda,
  type DiaSemana, type HorarioDia, type Horarios,
} from '@shared/horario-estudio';

type Banco = ReturnType<typeof createClient>;

/** Linha da empresa ativa (carga inicial e releitura ao voltar à tela). */
export function buscarEmpresa(db: Banco, empresaId: string) {
  return db.from('empresas').select('*').eq('id', empresaId).single();
}
export type EmpresaRow = NonNullable<Awaited<ReturnType<typeof buscarEmpresa>>['data']>;

/** Assuntos do índice. Cada um abre sozinho (sem rolar uma página longa). */
export type Secao = 'dados' | 'horarios' | 'meta' | 'cartoes' | 'reserva' | 'saldo' | 'permissoes' | 'perfil' | 'notificacoes' | 'aparencia';

export type ModoTaxa = 'percentual' | 'fixo';

/** Tudo o que a dona (ou quem tem `config.taxas`) edita da empresa, como texto de campo. */
export type CamposEmpresa = {
  nome: string; segmento: string; cnpj: string; telefone: string;
  cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
  logoUrl: string;
  horarios: Horarios;
  /** Meta geral: vale nos meses sem meta própria. */
  metaMensal: string;
  /** 116: meta própria de cada mês ('yyyy-MM'). `null` = banco sem a 116, a tela esconde. */
  metasMes: MetasDoMes | null;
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
  logoUrl: '', horarios: HORARIO_DEFAULT, metaMensal: '', metasMes: null,
  taxaAtiva: false, taxaModo: 'percentual', taxaValor: '0', taxaAplicaCancelado: true, taxaAplicaFaltou: true,
  reservaAtiva: false, reservaModo: 'percentual', reservaValor: '0',
  saldoExpiraAtivo: false, saldoValidadeDias: '90', regrasSaldo: REGRAS_SALDO_SEM_109,
};

/** Linha do banco → campos (carga inicial e ao voltar à tela). */
export function camposDaEmpresa(empresa: EmpresaRow, metasMes: MetasDoMes | null = null): CamposEmpresa {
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
    metasMes,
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
  horarios: 'horarios', metaMensal: 'meta', metasMes: 'meta', taxaAtiva: 'reserva', taxaModo: 'reserva', taxaValor: 'reserva',
  taxaAplicaCancelado: 'reserva', taxaAplicaFaltou: 'reserva', reservaAtiva: 'reserva', reservaModo: 'reserva', reservaValor: 'reserva',
  saldoExpiraAtivo: 'saldo', saldoValidadeDias: 'saldo',
};

/** Assuntos com mudança ainda não salva, na ordem do índice. */
export function assuntosAlterados(carregado: CamposEmpresa, atual: CamposEmpresa): Secao[] {
  const mudou = new Set<Secao>();
  for (const k of Object.keys(atual) as (keyof CamposEmpresa)[]) {
    if (k === 'metasMes' ? Object.keys(metasAlteradas(carregado.metasMes, atual.metasMes)).length === 0 : !temAlteracoes(carregado[k], atual[k])) continue;
    if (k !== 'regrasSaldo') { mudou.add(ASSUNTO[k] ?? 'dados'); continue; }
    const { repassePermitido: rp, repassePadrao: rd, ...saldo } = atual.regrasSaldo;
    const { repassePermitido: rp0, repassePadrao: rd0, ...saldo0 } = carregado.regrasSaldo;
    if (rp !== rp0 || rd !== rd0) mudou.add('cartoes');
    if (temAlteracoes(saldo0, saldo)) mudou.add('saldo');
  }
  return (['dados', 'horarios', 'meta', 'cartoes', 'reserva', 'saldo'] as Secao[]).filter(s => mudou.has(s));
}
