'use client';

import { alternarProfissional, type SelecaoProfissionais } from '@shared/agenda-grade';

const chip = 'press inline-flex items-center gap-2 h-10 px-3 rounded-lg border text-[13px] font-semibold cursor-pointer select-none transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent';
const estilo = (marcada: boolean) => marcada
  ? { background: 'var(--color-primary-soft)', borderColor: 'color-mix(in srgb, var(--color-primary) 35%, transparent)', color: 'var(--color-primary)' }
  : { background: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-ink3)' };
const caixa = 'w-4 h-4 flex-shrink-0 cursor-pointer disabled:cursor-not-allowed';

/**
 * Checkboxes de quais profissionais ver na Agenda (Dia, Semana e Mês). `selecao` nula = todas.
 * A última marcada fica travada: a agenda nunca fica sem ninguém. Desmarcar "Todas as
 * profissionais" deixa só `padraoId` (a própria pessoa, ou a primeira da lista).
 */
export function SeletorProfissionais({ profissionais, selecao, padraoId, onMudar }: {
  profissionais: { id: string; nome: string }[];
  selecao: SelecaoProfissionais;
  padraoId: string;
  onMudar: (s: SelecaoProfissionais) => void;
}) {
  const ids = profissionais.map(p => p.id);
  const todas = selecao === null;
  return (
    <div role="group" aria-label="Profissionais na agenda" className="flex flex-wrap gap-1.5">
      <label className={chip} style={estilo(todas)}>
        <input type="checkbox" className={caixa} style={{ accentColor: 'var(--color-primary)' }} checked={todas}
          onChange={() => onMudar(todas ? [ids.includes(padraoId) ? padraoId : ids[0]] : null)}/>
        Todas as profissionais
      </label>
      {profissionais.map(p => {
        const marcada = todas || selecao.includes(p.id);
        const ultima = !todas && marcada && selecao.length === 1;
        return (
          <label key={p.id} className={chip} style={estilo(marcada)} title={ultima ? 'Marque outra profissional antes de desmarcar esta' : undefined}>
            <input type="checkbox" className={caixa} style={{ accentColor: 'var(--color-primary)' }} checked={marcada} disabled={ultima}
              onChange={() => onMudar(alternarProfissional(selecao, p.id, ids))}/>
            {p.nome}
          </label>
        );
      })}
    </div>
  );
}
