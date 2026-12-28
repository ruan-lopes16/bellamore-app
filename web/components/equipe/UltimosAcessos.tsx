'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import {
  carregarUltimosAcessos, descreverAcesso, APOIO_ULTIMOS_ACESSOS, TITULO_ULTIMOS_ACESSOS, VAZIO_ULTIMOS_ACESSOS,
  type AcessoRecente,
} from '@shared/ultimos-acessos';

const supabase = createClient();

/** Cartão "Últimos acessos" da Equipe (113). Quem chama confere `equipe.ver_acessos`; o banco também. */
export default function UltimosAcessos({ empresaId }: { empresaId: string }) {
  /** `undefined` = carregando; `null` = banco sem a 113 (o cartão some). */
  const [linhas, setLinhas] = useState<AcessoRecente[] | null | undefined>(undefined);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try { setLinhas(await carregarUltimosAcessos(supabase, empresaId)); setErro(''); }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível carregar os últimos acessos.'); }
  }, [empresaId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- o estado só muda depois da resposta do banco
  useEffect(() => { void carregar(); }, [carregar]);

  if (linhas === null) return null;
  return (
    <section aria-label={TITULO_ULTIMOS_ACESSOS} className="mt-5 rounded-xl border border-border bg-surface overflow-hidden">
      <div className="px-4 pt-3.5 pb-3">
        <h2 className="text-[14.5px] font-semibold text-text">{TITULO_ULTIMOS_ACESSOS}</h2>
        <p className="text-[12.5px] text-text-3">{APOIO_ULTIMOS_ACESSOS}</p>
      </div>
      {erro ? (
        <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]" style={{ background: 'var(--color-rose-soft)', color: 'var(--color-rose)' }}>
          <span>{erro}</span>
          <button type="button" onClick={() => { void carregar(); }} className="font-semibold underline shrink-0">Tentar de novo</button>
        </div>
      ) : linhas === undefined ? (
        <div className="px-4 pb-4 flex flex-col gap-2.5">{[1, 2, 3].map(i => <Sk key={i} className="h-5 w-full" />)}</div>
      ) : linhas.length === 0 ? (
        <p className="px-4 pb-4 text-[13px] text-text-3">{VAZIO_ULTIMOS_ACESSOS}</p>
      ) : (
        <ul className="border-t border-border divide-y divide-[var(--color-border-soft)]">
          {linhas.map(a => (
            <li key={a.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <span className="text-[13.5px] font-medium text-text break-words min-w-0">{a.nome}</span>
              <span className="text-[12.5px] text-text-3">{descreverAcesso(a)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
