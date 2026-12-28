'use client';

import { Fragment, type CSSProperties, type KeyboardEvent } from 'react';
import { Ban, Check, Pencil, Plus } from 'lucide-react';
import { bloqueiosDaProfissional, colunasComExtras, TODAS, type FiltroProfissional } from '@shared/agenda-grade';
import { motivoBloqueioLabel } from '@shared/bloqueios';
import { chaveDiaBRT, chaveDiaExibido, hojeBRT, horaBRT } from '@shared/periodos';
import { Sk } from '@/components/Skeleton';
import { Retrato } from '@/components/Retrato';
import { useArrastar, type RegrasMover } from './arrastar';
import { primeiroNome } from './atendimento';
import { navegarSemana } from './teclado';
import {
  bloqueioQueAtravessa, faixaDoBloqueioNoDia, horaDosMinutos, itensDoDiaNaSemana, rotuloDuracao,
} from './visoes';

type AgSemana = {
  id: string; data_hora_inicio: string; data_hora_fim: string; status: string;
  cliente: { nome: string } | null;
  profissional: { id: string; nome: string } | null;
};
type BloqSemana = {
  id: string; profissional_id: string | null; escopo: 'profissional' | 'geral'; titulo: string; motivo: string | null;
  data_inicio: string; data_fim: string; situacao: 'aprovado' | 'pendente'; criado_por: string | null;
};

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const contar = (n: number) => `${n} ${n === 1 ? 'atendimento' : 'atendimentos'}`;
/** Primeiro horário oferecido pelo "+" de um dia sem atendimentos. */
const ABERTURA = 9 * 60;

/**
 * Semana da Agenda: um dia por coluna e uma faixa por profissional, com os cartões empilhados por
 * horário (a cor é a da categoria do serviço; quem atende é dito pela faixa). Arrastar um cartão troca
 * o dia ou a profissional e mantém a hora. No celular mostra só o dia escolhido na faixa da semana,
 * com uma coluna por profissional.
 */
export function SemanaView<A extends AgSemana, B extends BloqSemana>({
  ags, bloqueios, dias, diaSel, profissionais, filtro, loading, buscando, corDe, servicosDe, podeEditar,
  onAbrir, onEditarBloqueio, onAbrirDia, onAgendar, mover, podeMover, onTecla,
}: {
  ags: A[];
  /** Já filtrados por permissão e pelas profissionais marcadas. */
  bloqueios: B[];
  dias: Date[];
  diaSel: string;
  profissionais: { id: string; nome: string; foto_url?: string | null }[];
  filtro: FiltroProfissional;
  loading: boolean;
  /** Com busca ativa a lista está cortada: não dá para afirmar horário livre. */
  buscando: boolean;
  corDe: (a: A) => string;
  servicosDe: (a: A) => string;
  podeEditar: (b: B) => boolean;
  onAbrir: (a: A) => void;
  onEditarBloqueio: (b: B) => void;
  onAbrirDia: (d: Date) => void;
  onAgendar: (p: { dia: string; hora: string; profId: string }) => void;
  /** Regras de arrastar; sem elas os cartões ficam parados. */
  mover?: RegrasMover;
  podeMover?: (a: A) => boolean;
  /** Teclas no cartão (Shift + setas movem). */
  onTecla?: (e: KeyboardEvent, a: A) => void;
}) {
  const ligarArrastar = useArrastar(mover, null);
  if (loading) return <SkSemana/>;

  const faixas = colunasComExtras(ags, profissionais, filtro, a => a.profissional);
  if (faixas.length === 0 && filtro !== TODAS) faixas.push({ profissional: { id: filtro, nome: 'Minha agenda' }, itens: [] });
  if (faixas.length === 0) return <p className="py-4 px-1 text-sm text-text-3">Nenhum profissional cadastrado ainda.</p>;

  const varias = faixas.length > 1;
  const fotos = new Map(profissionais.map(p => [p.id, p.foto_url]));
  const hoje = hojeBRT();
  const chaves = dias.map(chaveDiaExibido);
  const atravessa = chaves.map(k => (varias ? bloqueioQueAtravessa(ags, bloqueios, k) : null));
  const desl = varias ? 2 : 1;

  const cartaoBloqueio = (b: B, chave: string, cheio = false) => {
    const pendente = b.situacao === 'pendente';
    const motivo = b.motivo ? motivoBloqueioLabel(b.motivo) : '';
    const titulo = b.titulo || motivo || 'Bloqueio';
    const geral = b.profissional_id === null;
    const sub = pendente ? 'Aguardando aprovação' : geral ? 'Toda a agenda' : motivo && motivo !== titulo ? motivo : 'Bloqueio';
    const editavel = podeEditar(b);
    const conteudo = (
      <>
        <span className="hora">{faixaDoBloqueioNoDia(b, chave)}</span>
        <b>{titulo}</b>
        <span className="sub">
          <Ban size={12} strokeWidth={2.25} aria-hidden/>
          <span>{sub}</span>
          {editavel && <Pencil size={12} strokeWidth={2.25} aria-hidden/>}
        </span>
      </>
    );
    const classe = `cartao-semana bloqueio${pendente ? ' pendente' : ''}${cheio ? ' cheio' : ''}`;
    return editavel
      ? <button type="button" onClick={() => onEditarBloqueio(b)} title="Editar bloqueio"
          aria-label={`Editar bloqueio: ${titulo}, ${faixaDoBloqueioNoDia(b, chave)}`}
          className={classe}>{conteudo}</button>
      : <div className={classe}>{conteudo}</div>;
  };

  const cartaoAtendimento = (a: A) => {
    const faltou = a.status === 'faltou';
    const concluido = a.status === 'concluido';
    const movivel = podeMover?.(a) ?? false;
    return (
      <button type="button" onClick={() => onAbrir(a)} onKeyDown={onTecla && (e => onTecla(e, a))}
        data-mover={movivel ? a.id : undefined}
        aria-keyshortcuts={movivel ? 'Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight' : undefined}
        className={`cartao-semana${faltou ? ' falta' : ''}${concluido ? ' feito' : ''}`} style={{ '--cor': corDe(a) } as CSSProperties}>
        <span className="hora">
          {horaBRT(a.data_hora_inicio)} a {horaBRT(a.data_hora_fim)}
          {concluido && <Check size={13} strokeWidth={3} aria-label="Concluído"/>}
          {a.status === 'agendado' && <i className="confirmar" role="img" aria-label="Falta confirmar" title="Falta confirmar"/>}
        </span>
        <b>{a.cliente?.nome ?? '—'}</b>
        <span className="sub">{faltou && 'Faltou, '}{servicosDe(a)}</span>
      </button>
    );
  };

  /** Cartões de um dia de uma faixa. */
  const cartoes = (prof: { id: string; nome: string }, itens: A[], chave: string) =>
    itensDoDiaNaSemana(itens, bloqueiosDaProfissional(bloqueios, prof.id), chave, !buscando).map(i => (
      <Fragment key={i.tipo === 'ag' ? i.ag.id : i.tipo === 'bloqueio' ? i.bloqueio.id : `livre-${i.ini}`}>
        {i.tipo === 'ag' ? cartaoAtendimento(i.ag)
          : i.tipo === 'bloqueio' ? cartaoBloqueio(i.bloqueio, chave)
          : (
            <button type="button" onClick={() => onAgendar({ dia: chave, hora: horaDosMinutos(i.ini), profId: prof.id })}
              title={`Agendar às ${horaDosMinutos(i.ini)}`} aria-label={`${rotuloDuracao(i.fim - i.ini)} livre, agendar às ${horaDosMinutos(i.ini)} com ${prof.nome}, dia ${chave.slice(8)}`}
              className="livre-semana">
              {rotuloDuracao(i.fim - i.ini)} livre
            </button>
          )}
      </Fragment>
    ));

  /** "+" no pé do dia: agenda logo depois do último horário marcado (dias que já passaram não têm). */
  const botaoMais = (prof: { id: string; nome: string }, itens: A[], chave: string) => {
    if (chave < hoje) return null;
    const doDia = itensDoDiaNaSemana(itens, bloqueiosDaProfissional(bloqueios, prof.id), chave, false);
    const fim = Math.max(ABERTURA, ...doDia.map(i => i.fim));
    const hora = horaDosMinutos(fim >= 21 * 60 ? ABERTURA : fim);
    return (
      <button type="button" className="mais-semana" title={`Agendar às ${hora}`}
        aria-label={`Agendar com ${prof.nome}, dia ${chave.slice(8)}, às ${hora}`} onClick={() => onAgendar({ dia: chave, hora, profId: prof.id })}>
        <Plus size={16} aria-hidden/>
      </button>
    );
  };

  return (
    <>
      {/* ── Computador: 7 dias × faixas ── */}
      <div ref={ligarArrastar} role="group" aria-label="Agenda da semana. Use as setas para percorrer dias e horários. Em um atendimento, Shift com as setas muda o dia ou o horário."
        onKeyDown={navegarSemana} style={{ scrollPaddingInlineStart: varias ? 118 : 0 }}
        className="semana-grade hidden md:block overflow-x-auto">
        <div className="grid" style={{ minWidth: varias ? 960 : 840, gridTemplateColumns: `${varias ? '116px ' : ''}repeat(7, minmax(0, 1fr))` }}>
          {varias && <div className="semana-canto" style={{ gridColumn: 1, gridRow: 1 }}/>}
          {dias.map((d, i) => {
            const eHoje = chaves[i] === hoje;
            const n = ags.filter(a => chaveDiaBRT(a.data_hora_inicio) === chaves[i]).length;
            return (
              <button key={chaves[i]} type="button" data-dia-semana={i} aria-current={eHoje ? 'date' : undefined}
                onClick={() => onAbrirDia(d)} title="Abrir o dia"
                aria-label={`Abrir ${DIAS[d.getDay()]} ${d.getDate()}, ${contar(n)}`}
                className="semana-dia" style={{ gridColumn: i + desl, gridRow: 1 }}>
                <span>{DIAS[d.getDay()]}</span>
                <b>{d.getDate()}</b>
                <small>{n || ''}</small>
              </button>
            );
          })}
          {faixas.map(({ profissional: p, itens }, f) => (
            <Fragment key={p.id}>
              {varias && (
                <div className="semana-prof" title={p.nome} style={{ gridColumn: 1, gridRow: f + 2 }}>
                  <Retrato nome={p.nome} src={fotos.get(p.id)} tam={34} equipe/>
                  <b>{primeiroNome(p.nome)}</b>
                  <small>{itens.length} na semana</small>
                </div>
              )}
              {chaves.map((chave, i) => (
                <div key={chave} data-dia-semana={i} data-coluna-prof={p.id} data-coluna-dia={chave} role="group" aria-label={`${p.nome}, ${DIAS[dias[i].getDay()]} ${dias[i].getDate()}`}
                  className={`semana-celula${chave === hoje ? ' hoje' : ''}`} style={{ gridColumn: i + desl, gridRow: f + 2 }}>
                  {!atravessa[i] && cartoes(p, itens, chave)}
                  {!atravessa[i] && botaoMais(p, itens, chave)}
                </div>
              ))}
            </Fragment>
          ))}
          {atravessa.map((b, i) => b && (
            <div key={b.id + chaves[i]} data-dia-semana={i} className="p-1.5 z-10" style={{ gridColumn: i + desl, gridRow: `2 / span ${faixas.length}` }}>
              {cartaoBloqueio(b, chaves[i], true)}
            </div>
          ))}
        </div>
      </div>

      {/* ── Celular: o dia escolhido, uma coluna por profissional ── */}
      <div className="md:hidden overflow-x-auto">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${faixas.length}, minmax(156px, 1fr))` }}>
          {faixas.map(({ profissional: p, itens }) => {
            const n = itens.filter(a => chaveDiaBRT(a.data_hora_inicio) === diaSel).length;
            return (
              <section key={p.id} className="semana-coluna">
                <div className="flex items-center gap-2 px-1 pb-1">
                  <Retrato nome={p.nome} src={fotos.get(p.id)} tam={30} equipe/>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold leading-tight text-text break-words">{p.nome}</h2>
                    <p className="text-[12px] text-text-3">{n ? contar(n) : 'Sem atendimentos'}</p>
                  </div>
                </div>
                {cartoes(p, itens, diaSel)}
                {botaoMais(p, itens, diaSel)}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}

function SkSemana() {
  return (
    <div className="rounded-[10px] border border-border bg-surface p-2 grid grid-cols-2 md:grid-cols-7 gap-2" aria-busy="true" aria-label="Carregando a semana">
      {[0, 1, 2, 3, 4, 5, 6].map(i => (
        <div key={i} className={`flex-col gap-2 ${i < 2 ? 'flex' : 'hidden md:flex'}`}>
          <Sk className="h-8 rounded-md"/>
          {[0, 1, 2].slice(0, 1 + (i % 3)).map(j => <Sk key={j} className="h-16 rounded-md"/>)}
        </div>
      ))}
    </div>
  );
}
