import { router } from 'expo-router';
import { LockKeyhole } from 'lucide-react-native';
import { AvisoDeAcesso } from '@/components/AvisoDeAcesso';
import { Botao } from '@/components/Pecas';
import { useAuthStore } from '@/stores/authStore';
import { TEXTO_ACESSO_ENCERRADO } from '@shared/trava-sessao';

/**
 * Tela "Sem acesso", por cima da rota: a pessoa abriu (por menu antigo ou deep link) uma tela que a
 * permissão dela não libera — mesmo mapa do `exigirAcesso` do web (`permissaoDaRota`).
 * - `podeVoltar` (padrão): botão Voltar (tela anterior, ou o Início da empresa).
 * - `podeVoltar={false}`: papel que o app não conhece — só "Sair".
 * - `encerrado`: a trava viu que o vínculo com a empresa acabou.
 */
export function SemAcesso({ podeVoltar = true, encerrado = false }: { podeVoltar?: boolean; encerrado?: boolean }) {
  const sair = useAuthStore(s => s.sair);

  function voltar() {
    if (router.canGoBack()) router.back();
    else router.replace('/(empresa)/dashboard' as any);
  }

  return (
    <AvisoDeAcesso acima={900} icone={LockKeyhole} titulo="Sem acesso"
      texto={encerrado ? TEXTO_ACESSO_ENCERRADO : podeVoltar
        ? 'Você não tem permissão para abrir esta tela. Fale com a dona do salão se precisar.'
        : 'Seu perfil nesta empresa não tem acesso ao app. Fale com a dona do salão.'}>
      <Botao cheio texto={podeVoltar ? 'Voltar' : 'Sair'} onPress={podeVoltar ? voltar : () => { void sair(); }} />
    </AvisoDeAcesso>
  );
}
