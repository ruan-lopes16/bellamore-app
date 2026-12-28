'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarPlus, X } from 'lucide-react';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';
import { horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
import { nomeBandeira, type ConfigCartoes } from '@shared/taxas-cartao';
import { IconeWhats } from '@/components/IconeWhats';
import { Retrato } from '@/components/Retrato';
import { SucessoCheck } from '@/components/SucessoCheck';
import { Secret } from '@/components/privacy';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { useEditorObservacao } from '@/components/observacoes/EditorObservacao';
import { ObservacaoAoFechar } from '@/components/observacoes/NaComanda';
import { AvancoRecibo } from './FluxoAtendimento';
import { infoMetodo, servicosDoCartao, type ClienteComanda, type Split, type SucessoRecibo } from './tipos';

/** "PIX", "Crédito Visa 3x": a forma como aparece no recibo e na conclusão. */
export function nomeDoPagamento(s: Split, config: ConfigCartoes): string {
  return infoMetodo(s.metodo).label + (s.bandeira ? ` ${nomeBandeira(config, s.bandeira)}` : '')
    + (s.metodo === 'credito' && (s.parcelas ?? 1) > 1 ? ` ${s.parcelas}x` : '');
}

function titulo(s: SucessoRecibo): ReactNode {
  if (s.correcao) return 'Comanda corrigida';
  if (s.valor > 0) return <><Secret>{formatarMoeda(s.valor)}</Secret> recebidos</>;
  return s.usouPacote ? 'Sessão do pacote usada' : 'Atendimento de cortesia';
}

/** Fim do atendimento: diz o que entrou e já oferece o próximo passo. */
export function ComandaConcluida({ sucesso, config, proximo, empresaId, usuario, avaliacao, aoAbrir, aoVoltar, aoEnviar }: {
  sucesso: SucessoRecibo;
  config: ConfigCartoes;
  /** Próxima comanda da fila que a pessoa pode fechar. */
  proximo: ClienteComanda | null | undefined;
  empresaId: string | null;
  usuario: string;
  avaliacao?: ReactNode;
  aoAbrir: (c: ClienteComanda) => void;
  aoVoltar: () => void;
  aoEnviar: () => void;
}) {
  const quando = sucesso.data.toISOString();
  const { editar, editor, aberto: anotando } = useEditorObservacao();
  const feitos = sucesso.itens.map(i => i.servico_id).filter((id): id is string => !!id);
  return (
    <section className="recibo cmd-painel cmd-pronto" role="region" aria-labelledby="titulo-recibo"
      onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); aoVoltar(); } }}>
      <button type="button" autoFocus className="fechar-recibo" aria-label="Voltar à lista de comandas" onClick={aoVoltar}><X size={20} /></button>
      <SucessoCheck tamanho={92} icone={46} cor="var(--color-on-solid)" fundo="var(--color-green)" />
      <h2 id="titulo-recibo">{titulo(sucesso)}</h2>
      <p className="cmd-pronto-sub" title={`Fechada em ${rotuloDataHoraBRT(quando)}`}>
        {sucesso.correcao ? `Comanda de ${sucesso.nome} salva às ${horaBRT(quando)}.` : `Comanda de ${sucesso.nome} fechada às ${horaBRT(quando)}.`}
        {sucesso.trocoGuardado && ' O troco ficou como saldo da cliente.'}
      </p>
      <ul className="cmd-pronto-formas" aria-label="Pagamento">
        {sucesso.splits.map((s, i) => {
          const m = infoMetodo(s.metodo);
          return (
            <li key={i} style={{ background: fundoNoTema(m.cor, m.bg), color: tintaNoTema(m.cor) }}>
              <m.icon size={16} />{nomeDoPagamento(s, config)}<b><Secret>{formatarMoeda(parseValorBR(s.valor))}</Secret></b>
            </li>
          );
        })}
      </ul>

      <div className="cmd-pronto-acoes">
        {avaliacao}
        {sucesso.clienteId && <ObservacaoAoFechar cliente={{ id: sucesso.clienteId, nome: sucesso.nome }} servicoIds={feitos} aoEditar={editar} />}
        {proximo && (
          <button type="button" className="cmd-proxima press" onClick={() => aoAbrir(proximo)}>
            <Retrato nome={proximo.nome} tam={46} />
            <span>
              <small>Próxima{proximo.agendamentos[0] ? `, ${horaBRT(proximo.agendamentos[0].data_hora_inicio)}` : ''}</small>
              <b>{proximo.nome}</b>
              <small>{servicosDoCartao(proximo)}</small>
            </span>
            <ArrowRight size={20} aria-hidden />
          </button>
        )}
        {proximo && empresaId && (
          // Com a observação aberta não avança; ao fechar, os cinco segundos recomeçam.
          <AvancoRecibo key={`${proximo.chave}|${anotando}`} empresa={empresaId} usuario={usuario} avancar={() => { if (!anotando) aoAbrir(proximo); }} />
        )}
        <div className="cmd-pronto-botoes">
          {sucesso.telefone && (
            <button type="button" className="cmd-botao" onClick={aoEnviar}><IconeWhats />Enviar recibo</button>
          )}
          {sucesso.atendimentoId && sucesso.clienteId && (
            <Link className="cmd-botao" href={`/agenda?repetir=${encodeURIComponent(sucesso.atendimentoId)}`}><CalendarPlus size={17} />Agendar retorno</Link>
          )}
          <button type="button" className="cmd-botao" onClick={aoVoltar}>Voltar à lista</button>
        </div>
      </div>
      {editor}
    </section>
  );
}
