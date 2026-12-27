'use client';

import { Fragment } from 'react';
import { Ban, Check, Pencil } from 'lucide-react';
import { bloqueiosDaProfissional, colunasComExtras, TODAS, type FiltroProfissional } from '@shared/agenda-grade';
import { motivoBloqueioLabel } from '@shared/bloqueios';
import { chaveDiaBRT, chaveDiaExibido, hojeBRT, horaBRT } from '@shared/periodos';
import { Sk } from '@/components/Skeleton';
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
const mistura = (cor: string, pct: number) => `color-mix(in srgb, ${cor} ${pct}%, transparent)`;
/** Rosa puxado para o tom do texto: legível sobre o fundo rosado nos dois temas. */
const ROSA_TEXTO = 'color-mix(in srgb, var(--color-rose) 65%, var(--color-ink))';
const contar = (n: number) => `${n} ${n === 1 ? 'atendimento' : 'atendimentos'}`;
const iniciais = (nome: string) => nome.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

/**
 * Semana da Agenda: um dia por coluna e uma faixa por profissional, com os cartões empilhados por
 * horário (a cor é a da categoria do serviço; quem atende é dito pela faixa). No celular mostra só
 * o dia escolhido na faixa da semana, com uma coluna por profissional.
 */
export function SemanaView<A extends AgSemana, B extends BloqSemana>({
  ags, bloqueios, dias, diaSel, profissionais, filtro, loading, buscando, corDe, servicosDe, podeEditar,
  onAbrir, onEditarBloqueio, onAbrirDia, onAgendar,
}: {
  ags: A[];
  /** Já filtrados por permissão e pelas profissionais marcadas. */
  bloqueios: B[];
  dias: Date[];
  diaSel: string;
  profissionais: { id: string; nome: string }[];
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
}) {
  if (loading) return <SkSemana/>;

  const faixas = colunasComExtras(ags, profissionais, filtro, a => a.profissional);
  if (faixas.length === 0 && filtro !== TODAS) faixas.push({ profissional: { id: filtro, nome: 'Minha agenda' }, itens: [] });
  if (faixas.length === 0) return <p className="py-4 px-1 text-sm text-text-3">Nenhum profissional cadastrado ainda.</p>;

  const varias = faixas.length > 1;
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
        <span className="block text-[12px] font-semibold tabular-nums whitespace-nowrap">{faixaDoBloqueioNoDia(b, chave)}</span>
        <span className="block text-[13.5px] font-semibold leading-tight break-words">{titulo}</span>
        <span className="flex items-center gap-1 text-[12px] leading-tight">
          <Ban size={12} strokeWidth={2.25} className="flex-shrink-0" aria-hidden/>
          <span className={cheio ? '' : 'flex-1'}>{sub}</span>
          {editavel && <Pencil size={12} strokeWidth={2.25} className="flex-shrink-0" aria-hidden/>}
        </span>
      </>
    );
    const classe = `w-full rounded-[7px] px-2.5 py-2 flex flex-col gap-0.5 min-w-0 ${cheio ? 'h-full items-center justify-center text-center' : 'text-left'}`;
    const estilo = {
      color: ROSA_TEXTO,
      background: pendente ? 'transparent' : 'var(--color-rose-soft)',
      border: `1px ${pendente ? 'dashed' : 'solid'} ${mistura('var(--color-rose)', pendente ? 60 : 30)}`,
    };
    return editavel
      ? <button type="button" onClick={() => onEditarBloqueio(b)} title="Editar bloqueio"
          aria-label={`Editar bloqueio: ${titulo}, ${faixaDoBloqueioNoDia(b, chave)}`}
          className={`${classe} press hover:brightness-[0.97] transition`} style={estilo}>{conteudo}</button>
      : <div className={classe} style={estilo}>{conteudo}</div>;
  };

  const cartaoAtendimento = (a: A) => {
    const cor = corDe(a);
    const faltou = a.status === 'faltou';
    const concluido = a.status === 'concluido';
    return (
      <button type="button" onClick={() => onAbrir(a)}
        className="press w-full rounded-[7px] px-2.5 py-2 flex flex-col gap-0.5 min-w-0 text-left hover:brightness-[0.97] transition"
        style={{ background: faltou ? 'var(--color-bg2)' : mistura(cor, concluido ? 7 : 13), borderLeft: `3px solid ${faltou ? 'var(--color-ink4)' : cor}` }}>
        <span className="block text-[12px] font-semibold tabular-nums text-text-2 whitespace-nowrap">{horaBRT(a.data_hora_inicio)}–{horaBRT(a.data_hora_fim)}</span>
        <span className={`block text-[13.5px] font-semibold leading-tight break-words ${faltou ? 'line-through text-text-3' : 'text-text'}`}>{a.cliente?.nome ?? '—'}</span>
        <span className="flex items-center gap-1 text-[12px] leading-tight text-text-2">
          <span className="flex-1 min-w-0 break-words">{faltou && <b className="font-semibold">Faltou · </b>}{servicosDe(a)}</span>
          {concluido && <Check size={12} strokeWidth={3} className="flex-shrink-0" aria-label="Concluído" style={{ color: 'var(--color-green)' }}/>}
        </span>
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
              className="w-full text-left rounded-md px-2.5 py-1 text-[12px] text-text-3 hover:bg-bg hover:text-text transition-colors">
              {rotuloDuracao(i.fim - i.ini)} livre
            </button>
          )}
      </Fragment>
    ));

  return (
    <>
      {/* ── Computador: 7 dias × faixas ── */}
      <div role="group" aria-label="Agenda da semana. Use as setas para percorrer dias e horários."
        onKeyDown={navegarSemana} style={{ scrollPaddingInlineStart: varias ? 118 : 0 }}
        className="hidden md:block overflow-x-auto rounded-[10px] border border-border bg-surface">
        <div className="grid" style={{ minWidth: varias ? 960 : 840, gridTemplateColumns: `${varias ? '116px ' : ''}repeat(7, minmax(0, 1fr))` }}>
          {varias && <div className="sticky left-0 z-20 bg-surface border-b border-r border-border" style={{ gridColumn: 1, gridRow: 1 }}/>}
          {dias.map((d, i) => {
            const eHoje = chaves[i] === hoje;
            const n = ags.filter(a => chaveDiaBRT(a.data_hora_inicio) === chaves[i]).length;
            return (
              <button key={chaves[i]} type="button" data-dia-semana={i} aria-current={eHoje ? 'date' : undefined}
                onClick={() => onAbrirDia(d)} title="Abrir o dia"
                aria-label={`Abrir ${DIAS[d.getDay()]} ${d.getDate()}, ${contar(n)}`}
                className={`flex items-baseline gap-1.5 px-3 h-12 border-b border-border hover:bg-bg transition-colors ${i < 6 ? 'border-r border-r-border-soft' : ''}`}
                style={{ gridColumn: i + desl, gridRow: 1, alignItems: 'center', background: eHoje ? 'var(--color-accent-soft)' : undefined }}>
                <span className="text-[12.5px] text-text-3">{DIAS[d.getDay()]}</span>
                <span className="text-[17px] font-semibold text-text tabular-nums">{d.getDate()}</span>
                <span className="ml-auto text-[12px] font-semibold text-text-2 tabular-nums">{eHoje ? `Hoje${n ? ` · ${n}` : ''}` : n || ''}</span>
              </button>
            );
          })}
          {faixas.map(({ profissional: p, itens }, f) => (
            <Fragment key={p.id}>
              {varias && (
                <div className={`sticky left-0 z-20 bg-surface2 border-r border-border px-3 py-3 flex flex-col gap-1.5 ${f ? 'border-t-2 border-t-border' : ''}`}
                  style={{ gridColumn: 1, gridRow: f + 2 }}>
                  <span aria-hidden className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[12.5px] font-semibold" style={{ background: 'var(--color-rail)' }}>{iniciais(p.nome)}</span>
                  <span className="text-[14px] font-semibold leading-tight text-text break-words">{p.nome}</span>
                  <span className="text-[12px] text-text-3 leading-tight">{contar(itens.length)}</span>
                </div>
              )}
              {chaves.map((chave, i) => (
                <div key={chave} data-dia-semana={i} role="group" aria-label={`${p.nome}, ${DIAS[dias[i].getDay()]} ${dias[i].getDate()}`}
                  className={`p-1.5 min-w-0 min-h-[112px] flex flex-col gap-1.5 ${i < 6 ? 'border-r border-r-border-soft' : ''} ${f ? 'border-t-2 border-t-border' : ''}`}
                  style={{ gridColumn: i + desl, gridRow: f + 2, background: chave === hoje ? mistura('var(--color-accent)', 5) : undefined }}>
                  {!atravessa[i] && cartoes(p, itens, chave)}
                </div>
              ))}
            </Fragment>
          ))}
          {atravessa.map((b, i) => b && (
            <div key={b.id + chaves[i]} data-dia-semana={i} className="p-1.5 z-10" style={{ gridColumn: i + desl, gridRow: `2 / span ${faixas.length}` }}>
              <div className="h-full rounded-[7px] bg-surface">{cartaoBloqueio(b, chaves[i], true)}</div>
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
              <section key={p.id} className="min-w-0 min-h-[240px] rounded-[10px] border border-border bg-surface p-2 flex flex-col gap-1.5">
                <div className="px-1 pb-1">
                  <h2 className="text-[14px] font-semibold leading-tight text-text break-words">{p.nome}</h2>
                  <p className="text-[12px] text-text-3">{n ? contar(n) : 'Sem atendimentos'}</p>
                </div>
                {cartoes(p, itens, diaSel)}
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
