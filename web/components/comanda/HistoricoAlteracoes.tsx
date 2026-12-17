'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { linhasMudanca, TITULO_HISTORICO, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';

/** Histórico de alterações da comanda fechada (110), recolhido. Sem alterações não aparece. */
export function HistoricoAlteracoes({ alteracoes }: { alteracoes: AlteracaoComanda[] }) {
  const [aberto, setAberto] = useState(false);
  if (alteracoes.length === 0) return null;
  return (
    <div className="mt-3 rounded-[10px] border border-border bg-surface">
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
        className="w-full flex items-center justify-between px-4 py-2.5 text-[13px] font-semibold text-text">
        <span>{TITULO_HISTORICO} · {alteracoes.length}</span>
        <ChevronRight size={16} className={`text-text-3 transition-transform ${aberto ? 'rotate-90' : ''}`} />
      </button>
      {aberto && (
        <ul className="px-4 pb-3 flex flex-col gap-3">
          {alteracoes.map(a => (
            <li key={a.id} className="text-[12.5px]">
              <p className="font-semibold text-text-2">{rotuloDataHoraBRT(a.feitaEm)} · {a.autor}</p>
              {a.mudancas.map(m => <p key={`${m.tipo}-${m.id}`} className="text-text-3 break-words">{linhasMudanca(m)}</p>)}
              {a.totalAntes !== a.totalDepois && (
                <p className="text-text-3">Total: {formatarMoeda(a.totalAntes)} → {formatarMoeda(a.totalDepois)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
