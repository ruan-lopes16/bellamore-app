'use client';

import { useEffect, useEffectEvent, useState } from 'react';

/**
 * Carga de uma aba: só busca enquanto `ativa`, uma vez por `chave` (empresa + período). Resposta de
 * chave antiga, ou que chega depois de sair da aba, é descartada. Erro fica à vista com `repetir`.
 */
export function useSobDemanda<T>(ativa: boolean, chave: string, buscar: () => Promise<T>) {
  const [resposta, setResposta] = useState<{ chave: string; dados?: T; erro?: string } | null>(null);
  const atual = resposta?.chave === chave ? resposta : null;
  const pronta = !!atual;
  const buscarAtual = useEffectEvent(buscar);

  useEffect(() => {
    if (!ativa || !chave || pronta) return;
    let ativo = true;
    buscarAtual().then(
      dados => { if (ativo) setResposta({ chave, dados }); },
      e => { if (ativo) setResposta({ chave, erro: (e as Error)?.message || 'erro desconhecido' }); },
    );
    return () => { ativo = false; };
  }, [ativa, chave, pronta]);

  return { dados: atual?.dados, erro: atual?.erro, carregando: ativa && !pronta, repetir: () => setResposta(null) };
}
