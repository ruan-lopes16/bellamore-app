'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { alternarProfissional, type SelecaoProfissionais } from '@shared/agenda-grade';
import { Retrato } from '@/components/Retrato';

const caixa = 'w-4 h-4 flex-shrink-0 cursor-pointer disabled:cursor-not-allowed';
const linha = 'flex items-center gap-2.5 min-h-10 px-2.5 rounded-md text-[13.5px] cursor-pointer select-none transition-colors hover:bg-bg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent';

/**
 * Lista suspensa com checkboxes de quais profissionais ver na Agenda (Dia, Semana e Mês).
 * `selecao` nula = todas. Fica aberta enquanto se marca; fecha ao clicar fora ou com Esc.
 * A última marcada fica travada: a agenda nunca fica sem ninguém. Desmarcar "Todas as
 * profissionais" deixa só `padraoId` (a própria pessoa, ou a primeira da lista).
 */
export function SeletorProfissionais({ profissionais, selecao, padraoId, onMudar }: {
  profissionais: { id: string; nome: string; foto_url?: string | null }[];
  selecao: SelecaoProfissionais;
  padraoId: string;
  onMudar: (s: SelecaoProfissionais) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const clique = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberto(false); botao.current?.focus(); } };
    document.addEventListener('mousedown', clique);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', clique); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  const ids = profissionais.map(p => p.id);
  const todas = selecao === null;
  const marcadas = todas ? profissionais : profissionais.filter(p => selecao.includes(p.id));
  const resumo = todas ? 'Todas as profissionais'
    : marcadas.length === 0 ? 'Ver agenda de...'
    : marcadas.length <= 2 ? marcadas.map(p => (marcadas.length === 1 ? p.nome : p.nome.split(' ')[0])).join(' e ')
    : `${marcadas.length} profissionais`;

  return (
    <div ref={raiz} className="relative"
      onBlur={e => { if (e.relatedTarget && !raiz.current?.contains(e.relatedTarget as Node)) setAberto(false); }}>
      <button ref={botao} type="button" onClick={() => setAberto(a => !a)}
        aria-expanded={aberto} aria-label={`Profissionais na agenda: ${resumo}`}
        className={`w-full min-h-10 rounded-xl border bg-surface shadow-sm text-sm px-3.5 flex items-center gap-2 transition ${aberto ? 'border-accent ring-2 ring-accent/20' : 'border-border'}`}>
        <span className="pilha-retratos" aria-hidden>{marcadas.slice(0, 4).map(p => <Retrato key={p.id} nome={p.nome} src={p.foto_url} tam={24} equipe/>)}</span>
        <span className="flex-1 truncate text-left text-text font-medium">{resumo}</span>
        <ChevronDown size={14} strokeWidth={2} className={`text-text-4 flex-shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden/>
      </button>
      {aberto && (
        <div role="group" aria-label="Escolher profissionais"
          className="absolute top-full left-0 right-0 mt-1 z-[60] bg-surface border border-border rounded-[10px] p-1 max-h-72 overflow-y-auto"
          style={{ boxShadow: '0 10px 28px rgba(30,14,61,0.14), 0 2px 6px rgba(30,14,61,0.06)' }}>
          <label className={`${linha} font-medium text-text`}>
            <input type="checkbox" className={caixa} style={{ accentColor: 'var(--color-primary)' }} checked={todas}
              onChange={() => onMudar(todas ? [ids.includes(padraoId) ? padraoId : ids[0]] : null)}/>
            Todas as profissionais
          </label>
          <div className="my-1 border-t border-border-soft" aria-hidden/>
          {profissionais.map(p => {
            const marcada = todas || selecao.includes(p.id);
            const ultima = !todas && marcada && selecao.length === 1;
            return (
              <label key={p.id} className={`${linha} ${marcada ? 'text-text' : 'text-text-2'}`}
                title={ultima ? 'Marque outra profissional antes de desmarcar esta' : undefined}>
                <input type="checkbox" className={caixa} style={{ accentColor: 'var(--color-primary)' }} checked={marcada} disabled={ultima}
                  onChange={() => onMudar(alternarProfissional(selecao, p.id, ids))}/>
                <Retrato nome={p.nome} src={p.foto_url} tam={28} equipe/>
                <span className="flex-1 min-w-0 truncate">{p.nome}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
