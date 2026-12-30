import { useState } from 'react';
import { RotateCcw, WifiOff } from 'lucide-react-native';
import { AvisoDeAcesso } from '@/components/AvisoDeAcesso';
import { Botao } from '@/components/Pecas';
import { useAuthStore } from '@/stores/authStore';
import { TITULO_ERRO_VINCULOS } from '@shared/destino-sessao';

/**
 * Cobre a tela quando as permissões não carregaram (`permissoesErro`): nada fica liberado e as
 * telas esperam por baixo. "Tentar de novo" relê as permissões da empresa ativa.
 * Com `erroEmpresas` (a leitura dos vínculos falhou) o título é "Não foi possível carregar suas
 * empresas" e há também "Sair": nunca vai para o login nem para Criar empresa por causa do erro.
 * Renderizado pelo _layout raiz, igual ao erro do AppLayout no web.
 */
export function ErroPermissoes() {
  const recarregar = useAuthStore(s => s.recarregarPermissoes);
  const erroEmpresas = useAuthStore(s => s.erroEmpresas);
  const sair = useAuthStore(s => s.sair);
  const [tentando, setTentando] = useState(false);

  async function tentar() {
    if (tentando) return;
    setTentando(true);
    try { await recarregar(); } finally { setTentando(false); }
  }

  return (
    <AvisoDeAcesso acima={1000} icone={WifiOff} tom="ambar" texto="Confira a conexão e tente de novo."
      titulo={erroEmpresas ? TITULO_ERRO_VINCULOS : 'Não foi possível carregar suas permissões.'}>
      <Botao cheio icone={RotateCcw} texto={tentando ? 'Tentando...' : 'Tentar de novo'} disabled={tentando} onPress={tentar} />
      {erroEmpresas && <Botao texto="Sair" onPress={() => { void sair(); }} />}
    </AvisoDeAcesso>
  );
}
