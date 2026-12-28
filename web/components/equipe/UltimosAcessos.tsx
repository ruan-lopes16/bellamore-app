'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Retrato } from '@/components/Retrato';
import { Sk } from '@/components/Skeleton';
import {
  carregarUltimosAcessos, descreverAcesso, APOIO_ULTIMOS_ACESSOS, TITULO_ULTIMOS_ACESSOS, VAZIO_ULTIMOS_ACESSOS,
  type AcessoRecente,
} from '@shared/ultimos-acessos';

const supabase = createClient();

/** Cartão "Últimos acessos" da Equipe (113). Quem chama confere `equipe.ver_acessos`; o banco também. */
export default function UltimosAcessos({ empresaId, fotos }: { empresaId: string; fotos?: Record<string, string | null> }) {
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
    <section aria-label={TITULO_ULTIMOS_ACESSOS} className="pc-painel">
      <div className="pc-topo"><h2>{TITULO_ULTIMOS_ACESSOS}</h2></div>
      <p className="pc-corpo text-[13px] text-text-3">{linhas?.length === 0 ? VAZIO_ULTIMOS_ACESSOS : APOIO_ULTIMOS_ACESSOS}</p>
      {erro ? (
        <div role="alert" className="cmd-aviso erro mx-5 mb-4">
          <p>{erro}</p>
          <button type="button" className="cmd-botao pequeno" onClick={() => { void carregar(); }}>Tentar de novo</button>
        </div>
      ) : linhas === undefined ? (
        <div className="px-5 pb-5 flex flex-col gap-3">{[1, 2, 3].map(i => <Sk key={i} className="h-9 w-full" />)}</div>
      ) : linhas.length > 0 && (
        <ul className="pc-lista border-t border-border-soft">
          {linhas.map(a => (
            <li key={a.id}>
              <div className="pc-linha">
                <Retrato nome={a.nome} src={fotos?.[a.user_id]} tam={36} equipe />
                <span className="pc-meio"><b>{a.nome}</b><small>{descreverAcesso(a)}</small></span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
