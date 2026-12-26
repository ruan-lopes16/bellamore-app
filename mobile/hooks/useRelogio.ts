import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

/** Sincroniza a virada do minuto somente quando a tela está em primeiro plano. */
export function useRelogio() {
  const [agora, atualizar] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout>;
    function sincronizar() {
      clearTimeout(timer);
      if (AppState.currentState === 'background') return;
      atualizar(new Date());
      timer = setTimeout(sincronizar, 60000 - Date.now() % 60000);
    }
    sincronizar();
    const escuta = AppState.addEventListener('change', sincronizar);
    return () => {
      escuta.remove();
      clearTimeout(timer);
    };
  }, []));
  return agora;
}
