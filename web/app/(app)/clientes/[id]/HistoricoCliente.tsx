'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Clock, CheckCircle2, XCircle, AlertCircle, ShoppingBag, Banknote, Package, Sparkles } from 'lucide-react';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { Secret } from '@/components/privacy';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { textoItensVenda, textoTaxaHistorico, type ItemHistorico } from '@shared/clientes-consultas';
import { ritmoDeRetorno, textoRitmo } from '@shared/clientes-ficha';
import { MESES_ABREV, chaveDiaBRT, hojeBRT, horaBRT, rotuloDataBR } from '@shared/periodos';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

/** O que o perfil precisa para abrir o detalhe da comanda de uma linha. */
export type AberturaDetalhe = { agendamentoId: string | null; comandaId: string | null; titulo: string };

const STATUS_CFG: Record<string, { label: string; tom: string; icon: React.ComponentType<{ size?: number }> }> = {
  agendado:   { label: 'Agendado',   tom: 'ambar', icon: Clock        },
  confirmado: { label: 'Confirmado', tom: 'marca', icon: CheckCircle2 },
  concluido:  { label: 'Concluído',  tom: 'verde', icon: CheckCircle2 },
  cancelado:  { label: 'Cancelado',  tom: 'rosa',  icon: XCircle      },
  faltou:     { label: 'Faltou',     tom: 'rosa',  icon: AlertCircle  },
};

/** Linhas mostradas de cada vez ("Mostrar mais"). */
const PASSO = 12;

/** "dd/mm/aaaa às HH:mm" sempre em Brasília (nunca no fuso do navegador). */
function dataHoraBRT(iso: string): string {
  return `${rotuloDataBR(chaveDiaBRT(iso))} às ${horaBRT(iso)}`;
}

/**
 * Histórico ÚNICO da cliente (web), na ordem de `carregarHistoricoCliente`: atendimentos, serviços
 * extras de comanda, vendas avulsas com os itens e taxas de reserva/cancelamento com a forma de
 * pagamento. Atendimentos e extras abrem o detalhe da comanda. Em cima, o ritmo de retorno. Com erro
 * de carga mostra o aviso, nunca "nenhum registro".
 */
export function HistoricoCliente({ itens, carregando, erro, marcado = false, onAbrirDetalhe, onAgendar, embutido = false }: {
  /** Dentro do painel de abas do perfil: sem borda própria e sem o título "Histórico". */
  embutido?: boolean;
  itens: ItemHistorico[];
  carregando: boolean;
  erro: string;
  /** Já tem horário marcado: o ritmo não sugere quando ela deveria voltar. */
  marcado?: boolean;
  onAbrirDetalhe: (d: AberturaDetalhe) => void;
  onAgendar?: () => void;
}) {
  const [limite, setLimite] = useState(PASSO);
  return (
    <div className={embutido ? '' : 'pc-painel'}>
      {!embutido && <div className="pc-topo"><h2>Histórico</h2></div>}
      {carregando ? (
        [1, 2, 3, 4].map(i => (
          <div key={i} className="pc-linha">
            <Sk className="w-10 h-10 rounded-xl flex-shrink-0"/>
            <div className="flex-1 flex flex-col gap-2"><Sk className="h-3.5 w-32"/><Sk className="h-3 w-20"/></div>
            <Sk className="h-5 w-20 rounded-lg"/>
          </div>
        ))
      ) : erro ? (
        <p role="alert" className="pc-nota rosa m-5"><AlertCircle size={17}/><span>Não foi possível carregar o histórico: {erro}</span></p>
      ) : itens.length === 0 ? (
        <Vazio icone={CalendarDays} titulo="Nenhum registro ainda" acao={onAgendar && (
          <button type="button" className="cmd-botao cheio" onClick={onAgendar}>Agendar o primeiro horário</button>
        )}>Depois do primeiro atendimento, o histórico aparece aqui.</Vazio>
      ) : (
        <>
          <RitmoDeRetorno itens={itens} marcado={marcado}/>
          <div onKeyDown={e => percorrerItens(e)}>
            {itens.slice(0, limite).map(item => <LinhaHistorico key={`${item.tipo}-${item.id}`} item={item} onAbrirDetalhe={onAbrirDetalhe}/>)}
          </div>
          <div className="pc-rodape">
            <span>{itens.length} {itens.length === 1 ? 'registro' : 'registros'}</span>
            {itens.length > limite && <button type="button" className="pc-link" onClick={() => setLimite(l => l + PASSO)}>Mostrar mais</button>}
          </div>
        </>
      )}
    </div>
  );
}

/** Cada visita é um ponto no tempo; o anel mostra quando ela costuma voltar. */
function RitmoDeRetorno({ itens, marcado }: { itens: ItemHistorico[]; marcado: boolean }) {
  const ritmo = useMemo(() => ritmoDeRetorno(itens, hojeBRT()), [itens]);
  if (!ritmo) return null;
  const { retorno } = ritmo;
  const data = (dia: string) => rotuloDataBR(dia).slice(0, 5);
  const frase = !retorno || marcado ? '' : retorno.atrasado
    ? `Pelo ritmo, era para ter voltado em ${data(retorno.dia)}.`
    : `Pelo ritmo, volta por volta de ${data(retorno.dia)}.`;
  return (
    <div className="rit">
      <p><b>Ritmo de retorno</b><span>{textoRitmo(ritmo)}</span></p>
      <div className="rit-linha" role="img" aria-label={`Linha do tempo com ${ritmo.visitas.length} ${ritmo.visitas.length === 1 ? 'visita' : 'visitas'}. ${textoRitmo(ritmo)}. ${frase}`}>
        {ritmo.meses.map(m => <span key={m.chave} className="rit-mes" style={{ left: `${m.posicao}%` }}>{MESES_ABREV[Number(m.chave.slice(5)) - 1]}</span>)}
        <span className="rit-hoje" style={{ left: `${ritmo.hoje}%` }}/>
        {ritmo.visitas.map(v => <span key={v.id} className="rit-visita" title={`${rotuloDataBR(v.dia)}: ${v.servicos || 'Atendimento'}`} style={{ left: `${v.posicao}%` }}/>)}
        {retorno && retorno.posicao !== null && <span className="rit-retorno" title={`Retorno esperado: ${rotuloDataBR(retorno.dia)}`} style={{ left: `${retorno.posicao}%` }}/>}
      </div>
      {frase && <small>{frase}</small>}
    </div>
  );
}

function LinhaHistorico({ item, onAbrirDetalhe }: { item: ItemHistorico; onAbrirDetalhe: (d: AberturaDetalhe) => void }) {
  const quando = dataHoraBRT(item.data);

  if (item.tipo === 'atendimento') {
    const cfg = STATUS_CFG[item.status] ?? STATUS_CFG.agendado;
    const Icon = cfg.icon;
    const titulo = item.servicos || 'Atendimento';
    return (
      <button type="button" className="pc-linha" data-item
        onClick={() => onAbrirDetalhe({ agendamentoId: item.id, comandaId: item.comandaId, titulo })}>
        <span className={`pc-icone ${cfg.tom}`}><Icon size={18}/></span>
        <span className="pc-meio">
          <b>{titulo}</b>
          <small>{quando}{item.profissional ? `, com ${item.profissional.split(' ')[0]}` : ''}</small>
        </span>
        <span className="flex flex-col items-end gap-1 flex-shrink-0">
          {item.pacote
            ? <span className="text-[13px] font-semibold text-green flex items-center gap-1"><Package size={14}/>Sessão de pacote</span>
            : <span className="pc-valor"><Secret>{fmtBRL(item.valor)}</Secret></span>}
          {/* Concluído é o normal: só os outros estados ganham etiqueta. O ícone diz o resto. */}
          {item.status === 'concluido' ? <span className="sr-only">{cfg.label}</span> : <span className={`pc-selo ${cfg.tom}`}>{cfg.label}</span>}
        </span>
      </button>
    );
  }

  if (item.tipo === 'extra') {
    return (
      <button type="button" className="pc-linha" data-item
        onClick={() => onAbrirDetalhe({ agendamentoId: null, comandaId: item.comandaId, titulo: item.descricao })}>
        <span className="pc-icone"><Sparkles size={18}/></span>
        <span className="pc-meio"><b>{item.descricao}</b><small>{quando}, serviço extra da comanda</small></span>
        <span className="pc-valor"><Secret>{fmtBRL(item.valor)}</Secret></span>
      </button>
    );
  }

  if (item.tipo === 'venda') {
    // Sem tela de detalhe de venda (nem no app): os itens ficam visíveis na própria linha.
    const itensDesc = textoItensVenda(item.itens);
    return (
      <div className="pc-linha">
        <span className="pc-icone neutro"><ShoppingBag size={18}/></span>
        <span className="pc-meio"><b>Venda avulsa</b><small>{quando}</small><small>{itensDesc}</small></span>
        <span className="pc-valor"><Secret>{fmtBRL(item.valor)}</Secret></span>
      </div>
    );
  }

  const taxa = textoTaxaHistorico(item.tipo, item.status, item.metodo);
  const reserva = item.tipo === 'taxa_reserva';
  return (
    <div className="pc-linha">
      <span className={`pc-icone ${reserva ? 'neutro' : 'rosa'}`}>{reserva ? <Banknote size={18}/> : <XCircle size={18}/>}</span>
      <span className="pc-meio"><b>{taxa.titulo}</b><small>{quando}, {taxa.detalhe}</small></span>
      <span className="pc-valor"><Secret>{fmtBRL(item.valor)}</Secret></span>
    </div>
  );
}
