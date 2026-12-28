import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { Check, CircleAlert, NotebookPen } from 'lucide-react';
import type { CategoriaCustom } from '@shared/categorias';
import { horaBRT } from '@shared/periodos';
import { pontoNoTema } from '@/lib/cores';
import { Retrato } from '@/components/Retrato';
import { categoriasDoAg, infoCategoria, nomesServicosDoAg, STATUS, type Ag } from './atendimento';

/**
 * Atendimento na grade do Dia. O cartão todo tem a cor da categoria do serviço (pedido do dono,
 * 2026-12); com a comanda fechada, a mesma cor fica acinzentada e mais clara. O círculo âmbar diz
 * que falta confirmar, e a próxima cliente fica em roxo cheio.
 */
export function CartaoDia({ ag, categorias, top, altura, faixa, faixas, aberto, vez = false, apagado = false, movivel = false, desdeOntem, obs, onAbrir, onEditar, onKeyDown }: {
  ag: Ag;
  categorias: CategoriaCustom[];
  top: number;
  altura: number;
  /** Posição entre os atendimentos do mesmo horário. */
  faixa: number;
  faixas: number;
  aberto: boolean;
  vez?: boolean;
  /** Fora da busca atual. */
  apagado?: boolean;
  movivel?: boolean;
  /** Continuação da véspera: "desde ontem 23:00". */
  desdeOntem?: string;
  /** Há observação da cliente para este atendimento (em âmbar quando algo está em andamento). */
  obs?: { texto: string; andamento: boolean } | null;
  onAbrir: (e: MouseEvent<HTMLButtonElement>) => void;
  onEditar?: () => void;
  onKeyDown?: (e: KeyboardEvent) => void;
}) {
  const cats = categoriasDoAg(ag, categorias);
  const cor = infoCategoria(cats[0] ?? 'outros', categorias).cor;
  const falta = ag.status === 'faltou' || ag.status === 'cancelado';
  const fechado = ag.status === 'concluido' && !!ag.comanda_id;
  const inicio = horaBRT(ag.data_hora_inicio);
  const fim = horaBRT(ag.data_hora_fim);
  const servicos = nomesServicosDoAg(ag);
  const forma = altura < 46 ? 'baixo' : altura < 74 ? 'medio' : 'alto';
  const nome = ag.cliente?.nome ?? '—';
  const classes = ['bm-ag-bloco cartao-dia', forma, falta && 'falta', fechado && 'feito', vez && 'vez', apagado && 'apagado', aberto && 'aberto'];

  return (
    <button type="button" data-cartao aria-expanded={aberto} data-mover={movivel ? ag.id : undefined}
      aria-label={`${desdeOntem ?? `${inicio} a ${fim}`}, ${nome}, ${servicos}, ${STATUS[ag.status]?.label ?? ag.status}${obs ? `, ${obs.texto}` : ''}`}
      aria-keyshortcuts={movivel ? 'Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight' : undefined}
      onClick={onAbrir} onKeyDown={onKeyDown}
      onDoubleClick={e => { e.stopPropagation(); onEditar?.(); }}
      className={classes.filter(Boolean).join(' ')}
      style={{
        top, height: altura, '--lane': faixa, '--lanes': faixas, zIndex: aberto ? 15 : faixa + 1,
        '--cor': pontoNoTema(fechado ? `color-mix(in srgb, ${cor} 65%, #9A96A3)` : cor),
      } as CSSProperties}>
      <span className="cartao-nome">
        {forma !== 'baixo' && <Retrato nome={nome} tam={forma === 'alto' ? 28 : 20} />}
        <b>{nome}</b>
        {obs && <i className={`cartao-obs${obs.andamento ? ' andamento' : ''}`} title={obs.texto}>{obs.andamento ? <CircleAlert size={15} /> : <NotebookPen size={15} />}</i>}
        {ag.status === 'concluido' && <Check size={15} strokeWidth={2.6} />}
        {ag.status === 'agendado' && !desdeOntem && <i className="confirmar" title="Falta confirmar" />}
      </span>
      <span className="cartao-servico">
        {forma === 'alto' ? <span>{desdeOntem ? `${desdeOntem}, até ${fim}` : `${inicio} a ${fim}`}</span> : `${desdeOntem ?? inicio}, `}
        {forma === 'alto' ? <span>{servicos}</span> : servicos}
      </span>
      {(cats.length > 1 || vez) && forma !== 'baixo' && (
        <span className="cartao-cores" aria-hidden>
          {cats.slice(vez ? 0 : 1, 4).map(c => <i key={c} style={{ background: pontoNoTema(infoCategoria(c, categorias).cor) }} />)}
        </span>
      )}
    </button>
  );
}
