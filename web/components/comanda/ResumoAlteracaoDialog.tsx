'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { AlertTriangle, X } from 'lucide-react';
import { useScrollLock } from '@/lib/useScrollLock';
import {
  linhasResumoAlteracao, ROTULO_CONFIRMAR_ALTERACAO, TITULO_RESUMO_ALTERACAO, type ResumoAlteracao,
} from '@shared/comanda-alteracoes';

/**
 * Resumo do que a edição da comanda fechada vai mudar (110): datas, valores, a comissão de cada
 * profissional no mês atual e o total. Os números vêm da simulação no banco.
 */
export function ResumoAlteracaoDialog({ resumo, gravando, onConfirmar, onVoltar }: {
  resumo: ResumoAlteracao | null; gravando: boolean; onConfirmar: () => void; onVoltar: () => void;
}) {
  useScrollLock(!!resumo);
  if (!resumo) return null;
  const linhas = linhasResumoAlteracao(resumo, new Date().toISOString());
  const voltar = () => { if (!gravando) onVoltar(); };
  return (
    <ModalTeclado aria-label={TITULO_RESUMO_ALTERACAO} aoFechar={voltar} className="bm-modal fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={voltar} />
      <div className="relative rounded-2xl shadow-xl w-full max-w-md"
        style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
        <div className="flex items-start gap-4 p-6 pb-4">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5"
            style={{ background: 'var(--color-amber-soft)' }}>
            <AlertTriangle size={18} style={{ color: 'var(--color-amber)' }} strokeWidth={2} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold" style={{ color: 'var(--color-ink)' }}>{TITULO_RESUMO_ALTERACAO}</h3>
            <ul className="mt-2 flex flex-col gap-1.5">
              {linhas.map(l => (
                <li key={l} className="text-sm break-words" style={{ color: 'var(--color-ink3)' }}>{l}</li>
              ))}
            </ul>
          </div>
          <button onClick={voltar} aria-label="Fechar"
            className="w-7 h-7 rounded-lg flex items-center justify-center transition flex-shrink-0"
            style={{ color: 'var(--color-ink4)' }}>
            <X size={15} />
          </button>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <button type="button" onClick={voltar} disabled={gravando}
            className="flex-1 h-10 rounded-xl text-sm font-semibold transition disabled:opacity-50"
            style={{ background: 'var(--color-bg2)', border: '1px solid var(--color-border)', color: 'var(--color-ink2)' }}>
            Voltar
          </button>
          <button type="button" onClick={onConfirmar} disabled={gravando}
            className="flex-1 h-10 rounded-xl text-sm font-bold text-on-solid transition disabled:opacity-50"
            style={{ background: 'var(--color-primary)' }}>
            {gravando ? 'Salvando...' : ROTULO_CONFIRMAR_ALTERACAO}
          </button>
        </div>
      </div>
    </ModalTeclado>
  );
}
