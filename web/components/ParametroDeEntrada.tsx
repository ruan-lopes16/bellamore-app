'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import { useSearchParams } from 'next/navigation';

type Props = {
  parametro: string;
  pronto?: boolean;
  abrir: (valor: string) => void;
};

/**
 * Consome uma ação de navegação uma vez, depois de carregar os dados da tela.
 * Preserva os demais parâmetros e evita reabrir formulários ao recarregar a página.
 * Monte dentro de Suspense para manter a renderização estática do restante da página.
 */
export function ParametroDeEntrada({ parametro, pronto = true, abrir }: Props) {
  const valor = useSearchParams().get(parametro);
  const consumido = useRef<string | null>(null);
  const abrirAtual = useEffectEvent(abrir);

  useEffect(() => {
    if (!valor) { consumido.current = null; return; }
    if (!pronto || consumido.current === valor) return;
    consumido.current = valor;
    const url = new URL(window.location.href);
    if (url.searchParams.get(parametro) === valor) {
      url.searchParams.delete(parametro);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    abrirAtual(valor);
  }, [parametro, valor, pronto]);
  return null;
}
