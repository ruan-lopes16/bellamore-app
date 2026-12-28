'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { PermissoesUsuario } from '@shared/permissoes';
import {
  conferirSessao, mesmoAcesso, INTERVALO_TRAVA_MS,
  TEXTO_ACESSO_ENCERRADO, TEXTO_TRAVA_INDISPONIVEL, TITULO_ACESSO_ENCERRADO,
} from '@shared/trava-sessao';

const supabase = createClient();

/**
 * Trava de sessão da área logada: ao abrir, ao voltar para a aba e a cada minuto confere login,
 * vínculo e permissões. Sem login ou sem vínculo, tira a página da tela (os dados somem). Permissão
 * mudou: `router.refresh()` relê tudo no servidor e o layout da rota expulsa quem perdeu o acesso.
 * Sem internet: só avisa, ninguém é deslogado.
 */
export default function TravaSessao({ userId, empresaId, permissoes, children }: {
  userId: string; empresaId: string; permissoes: PermissoesUsuario | null; children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [estado, setEstado] = useState<'ok' | 'sem-login' | 'sem-vinculo' | 'indisponivel'>('ok');
  const atual = useRef({ permissoes, pathname });
  useEffect(() => { atual.current = { permissoes, pathname }; }, [permissoes, pathname]);
  const ocupado = useRef(false);
  const encerrado = useRef(false);

  /** Carga completa (não `router.push`): nada do que estava na memória da aba sobrevive. */
  const irParaLogin = useCallback((voltar: boolean) => {
    if (encerrado.current) return;
    encerrado.current = true;
    setEstado('sem-login');
    const next = voltar ? `?next=${encodeURIComponent(atual.current.pathname + window.location.search)}` : '';
    window.location.replace(`/login${next}`);
  }, []);

  useEffect(() => {
    let vivo = true;
    async function conferir() {
      if (ocupado.current || encerrado.current || document.visibilityState === 'hidden') return;
      ocupado.current = true;
      const r = await conferirSessao(supabase, { userId, empresaId });
      ocupado.current = false;
      if (!vivo || encerrado.current) return;
      if (r.estado === 'sem-login') { irParaLogin(true); return; }
      setEstado(r.estado);
      const antes = atual.current.permissoes;
      if (r.estado === 'ok' && antes && !mesmoAcesso(antes, r.permissoes)) router.refresh();
    }
    // Voltar pelo histórico depois de sair: o navegador pode devolver a página pronta da memória.
    const aoMostrar = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };

    void conferir();
    const timer = setInterval(conferir, INTERVALO_TRAVA_MS);
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('online', conferir);
    window.addEventListener('pageshow', aoMostrar);
    // Saiu nesta aba ou em outra: não espera o próximo minuto.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento: string) => {
      // Sessão que acabou durante a conferência volta para a mesma tela; quem clicou em Sair, não.
      if (evento === 'SIGNED_OUT') irParaLogin(ocupado.current);
    });
    return () => {
      vivo = false;
      ocupado.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('online', conferir);
      window.removeEventListener('pageshow', aoMostrar);
      subscription.unsubscribe();
    };
  }, [userId, empresaId, router, irParaLogin]);

  if (estado === 'sem-login') {
    return <div role="status" className="min-h-screen flex items-center justify-center text-[13.5px] text-text-3" style={{ background: 'var(--color-bg)' }}>Entre de novo para continuar.</div>;
  }
  if (estado === 'sem-vinculo') {
    return (
      <main className="min-h-screen flex items-center justify-center px-4" style={{ background: 'var(--color-bg)' }}>
        <div role="alert" className="w-full max-w-[420px] rounded-2xl border border-border bg-surface p-8 text-center">
          <p className="text-[16px] font-semibold text-text">{TITULO_ACESSO_ENCERRADO}</p>
          <p className="mt-1.5 mb-5 text-[13.5px] text-text-3">{TEXTO_ACESSO_ENCERRADO}</p>
          <button type="button" onClick={() => { void supabase.auth.signOut(); }}
            className="h-10 px-5 rounded-lg text-[13.5px] font-semibold" style={{ background: 'var(--color-primary)', color: 'var(--color-on-solid)' }}>
            Sair
          </button>
        </div>
      </main>
    );
  }
  return (
    <>
      {estado === 'indisponivel' && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 z-40 rounded-lg border border-border bg-surface px-4 py-2 text-[13px] text-text-2 shadow-lg w-max max-w-[calc(100vw-32px)] bottom-[calc(var(--bm-mobile-content-bottom)+8px)] lg:bottom-6">
          {TEXTO_TRAVA_INDISPONIVEL}
        </div>
      )}
      {children}
    </>
  );
}
