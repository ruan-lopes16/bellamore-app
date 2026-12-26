'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';

/** Consome o atalho uma única vez, depois da carga de identidade e da lista do dia. */
export function AtalhoAtendimento({ pronto, abrir }: {
  pronto: boolean;
  abrir: (id: string) => void;
}) {
  return <ParametroDeEntrada parametro="atendimento" pronto={pronto} abrir={abrir} />;
}

/** Só avança por escolha explícita. Ao voltar de outra aba, a pessoa tem os cinco segundos inteiros. */
export function AvancoRecibo({ empresa, usuario, avancar }: {
  empresa: string;
  usuario: string;
  avancar: () => void;
}) {
  const chave = `comanda.avanco.${empresa}.${usuario}`;
  const [ativo, definir] = useState(() => {
    try { return sessionStorage.getItem(chave) === 'sim'; } catch { return false; }
  });
  const proxima = useEffectEvent(avancar);
  useEffect(() => {
    if (!ativo) return;
    let timer: number | undefined;
    function agendar() {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => proxima(), 5000);
    }
    agendar();
    document.addEventListener('visibilitychange', agendar);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', agendar);
    };
  }, [ativo]);

  return (
    <label className="proxima-automatica">
      <input type="checkbox" checked={ativo} onChange={e => {
        const valor = e.currentTarget.checked;
        definir(valor);
        try { sessionStorage.setItem(chave, valor ? 'sim' : 'nao'); } catch { /* A escolha ainda vale neste recibo. */ }
      }} />
      Avançar automaticamente em 5 s
    </label>
  );
}
