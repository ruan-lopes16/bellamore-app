'use client';

/** O que vem depois da lista: convites que ainda não foram aceitos e as mudanças na equipe. */
import { AtSign, FileText, History, Mail, Percent, Power, PowerOff, UserCheck, UserCog, UserX, X, type LucideIcon } from 'lucide-react';
import { Sk } from '@/components/Skeleton';
import type { ConvitePendente } from '@shared/convites-consultas';
import { descreverHistoricoEquipe, quandoHistoricoEquipe, rotuloPapelEquipe, type LinhaHistoricoEquipe } from '@shared/equipe';
import type { Profissional } from './tipos';

/** Convites pendentes: convidadas que ainda não aceitaram (conta existente, sem vínculo). */
export function ConvitesPendentesSecao({ convites, podeCancelar, onCancelar }: {
  convites: ConvitePendente[];
  /** Convite de gestora só a dona cancela. */
  podeCancelar: (c: ConvitePendente) => boolean;
  onCancelar: (c: ConvitePendente) => void;
}) {
  return (
    <section className="pc-painel" aria-label="Convites pendentes">
      <div className="pc-topo"><h2>Convites pendentes</h2><span className="pc-selo ambar">{convites.length} aguardando aceite</span></div>
      <ul className="pc-lista">
        {convites.map(c => (
          <li key={c.id}>
            <div className="pc-linha">
              <span className="pc-icone ambar"><Mail size={18}/></span>
              <span className="pc-meio">
                <b>{c.nome || c.email}</b>
                <small>{c.nome ? `${c.email}, ` : ''}{rotuloPapelEquipe(c.role)}, {quandoHistoricoEquipe(c.criado_em)}</small>
              </span>
              {podeCancelar(c) && (
                <button type="button" className="cmd-botao pequeno" onClick={() => onCancelar(c)} aria-label={`Cancelar o convite de ${c.nome || c.email}`}>
                  <X size={15}/> Cancelar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ICONES: Record<string, LucideIcon> = {
  convite_enviado: Mail, convite_aceito: UserCheck, convite_recusado: UserX, convite_cancelado: UserX,
  login_trocado: AtSign, desativado: PowerOff, reativado: Power, papel_trocado: UserCog,
  comissao_trocada: Percent, contrato_trocado: FileText,
};

/** Histórico: convites, desativações e mudanças de papel, comissão e contrato, em partes. */
export function HistoricoEquipePainel({ linhas, mostrar, profs, carregando, erro, temMais, onMais, onTentar }: {
  linhas: LinhaHistoricoEquipe[];
  /** Quantas das linhas carregadas aparecem. */
  mostrar: number;
  profs: Profissional[];
  carregando: boolean;
  erro: string;
  temMais: boolean;
  onMais: () => void;
  onTentar: () => void;
}) {
  const nomes: Record<string, string> = {};
  for (const p of profs) if (p.user.nome) nomes[p.user_id] = p.user.nome;
  return (
    <section className="pc-painel" aria-label="Histórico da equipe">
      <div className="pc-topo"><h2>Mudanças na equipe</h2></div>
      {erro && (
        <div role="alert" className="cmd-aviso erro mx-5 mb-4">
          <p>{erro}</p>
          <button type="button" className="cmd-botao pequeno" onClick={onTentar}>Tentar de novo</button>
        </div>
      )}
      {carregando && linhas.length === 0 ? (
        <div className="pc-corpo flex flex-col gap-3">{[1, 2, 3].map(i => <Sk key={i} className="h-10 w-full"/>)}</div>
      ) : linhas.length === 0 && !erro ? (
        <p className="pc-corpo text-sm text-text-3">Nada no histórico ainda.</p>
      ) : (
        <ul className="pc-lista">
          {linhas.slice(0, mostrar).map(l => {
            const Icone = ICONES[l.acao] ?? History;
            return (
              <li key={l.id}>
                <div className="pc-linha">
                  <span className="pc-icone"><Icone size={18}/></span>
                  <span className="pc-meio">
                    <span className="eq-mudanca">{descreverHistoricoEquipe(l, nomes)}</span>
                    <small>{quandoHistoricoEquipe(l.criado_em)}</small>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(temMais || linhas.length > mostrar) && (
        <div className="pc-rodape">
          <button type="button" className="pc-link" disabled={carregando} onClick={onMais}>{carregando ? 'Carregando...' : 'Mostrar mais'}</button>
        </div>
      )}
    </section>
  );
}
