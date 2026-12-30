'use client';

/** Uma linha por pessoa: papel, contrato, horários de hoje e faturado do mês. A linha abre a gaveta da pessoa. */
import { ChevronRight, Shield } from 'lucide-react';
import { Retrato } from '@/components/Retrato';
import { Secret } from '@/components/privacy';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { rotuloContrato, rotuloPapelEquipe } from '@shared/equipe';
import { ocupacaoDoDia } from '../agenda/visoes';
import { textoPercentual, type HojePorPessoa, type Profissional, type Visiveis } from './tipos';

export type LinhaEquipe = { prof: Profissional; visiveis: Visiveis; excecoes: number };

export function ListaEquipe({ linhas, hoje, onAbrir }: {
  linhas: LinhaEquipe[];
  /** `null` = sem os horários de hoje (carregando ou indisponível). */
  hoje: HojePorPessoa | null;
  onAbrir: (p: Profissional) => void;
}) {
  return (
    <section className="pc-painel" aria-label="Pessoas da equipe">
      <ul className="pc-lista">
        {linhas.map(l => (
          <li key={l.prof.id}><Linha {...l} hoje={hoje} onAbrir={onAbrir}/></li>
        ))}
      </ul>
    </section>
  );
}

function Linha({ prof, visiveis, excecoes, hoje, onAbrir }: LinhaEquipe & { hoje: HojePorPessoa | null; onAbrir: (p: Profissional) => void }) {
  const temPendente = visiveis.comissao && prof.comissao_pendente > 0;
  const dia = hoje?.[prof.user_id] ?? { n: 0, minutos: 0 };
  return (
    <button type="button" data-item className={`pc-linha eq-linha${prof.ativo ? '' : ' desativada'}`} onClick={() => onAbrir(prof)}
      aria-label={`Abrir perfil de ${prof.user.nome}`} aria-describedby={`eq-${prof.id}`}>
      <Retrato nome={prof.user.nome} src={prof.user.foto_url} tam={48} equipe/>
      <span className="pc-meio" id={`eq-${prof.id}`}>
        <b>
          {prof.user.nome}
          {excecoes > 0 && <span className="pc-selo marca" title="Tem exceções de permissão"><Shield size={12}/>{excecoes} {excecoes === 1 ? 'exceção' : 'exceções'}</span>}
          {!prof.ativo && <span className="pc-selo">Desativada</span>}
        </b>
        <small>
          {rotuloPapelEquipe(prof.role)}
          {(prof.role === 'profissional' || prof.percentual_comissao > 0) && <>, <Secret>{textoPercentual(prof.percentual_comissao)}%</Secret> de comissão</>}
          {prof.tipo_contrato && <span className="eq-contrato">. {rotuloContrato(prof.tipo_contrato)}</span>}
        </small>
        {temPendente && <small className="eq-pagar"><Secret>{fmtBRL(prof.comissao_pendente)}</Secret> a pagar</small>}
      </span>
      {hoje && prof.ativo && visiveis.producao && (
        <span className="eq-hoje">
          <span><small>Hoje</small><b>{dia.n === 0 ? 'Livre' : `${dia.n} ${dia.n === 1 ? 'horário' : 'horários'}`}</b></span>
          <i aria-hidden><i style={{ width: `${ocupacaoDoDia(dia.minutos, 1) * 100}%` }}/></i>
        </span>
      )}
      <span className="eq-mes">
        <b>{visiveis.producao ? <Secret>{fmtBRL(prof.total_mes)}</Secret> : '—'}</b>
        <small>{visiveis.producao ? <><Secret>{prof.atendimentos_mes}</Secret> {prof.atendimentos_mes === 1 ? 'atendimento' : 'atendimentos'}</> : 'no mês'}</small>
      </span>
      <ChevronRight size={18} className="eq-seta" aria-hidden/>
    </button>
  );
}
