import { formatarMoeda } from '../moeda';
import { horaBRT, rotuloDiaExtenso, chaveDiaBRT, rotuloDataBR } from '../periodos';
import type { DefinicaoExportacao } from './tipos';

/** Linha de atendimento da agenda do dia; `status` já vem com o rótulo da plataforma. */
export type LinhaAgenda = { inicio: string; cliente: string | null; servico: string | null; profissional: string | null; valor: number; status: string };

/** Exportação da agenda de um dia ('yyyy-MM-dd') ou, com `ate`, de um período (ganha a coluna Data). */
export function definicaoAgenda(dia: string, ate?: string): DefinicaoExportacao<LinhaAgenda> {
  return {
    arquivo: ate ? `agenda-${dia}-a-${ate}` : `agenda-${dia}`,
    titulo: ate ? `Agenda — ${rotuloDataBR(dia)} a ${rotuloDataBR(ate)}` : `Agenda — ${rotuloDiaExtenso(dia)}`,
    colunas: [
      ...(ate ? [{ cabecalho: 'Data', valor: (l: LinhaAgenda) => rotuloDataBR(chaveDiaBRT(l.inicio)), largura: 12 }] : []),
      { cabecalho: 'Horário', valor: l => horaBRT(l.inicio), largura: 10 },
      { cabecalho: 'Cliente', valor: l => l.cliente ?? '—', largura: 26 },
      { cabecalho: 'Serviço', valor: l => l.servico ?? '—', largura: 26 },
      { cabecalho: 'Profissional', valor: l => l.profissional ?? '—', largura: 20 },
      { cabecalho: 'Valor', valor: l => formatarMoeda(l.valor), largura: 14 },
      { cabecalho: 'Status', valor: l => l.status, largura: 12 },
    ],
  };
}
