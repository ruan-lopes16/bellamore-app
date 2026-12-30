import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { Stack, router, SplashScreen } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import * as Crypto from 'expo-crypto';
import { registrarGeradorUuid } from '@shared/uuid';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { rotaInicial } from '@/lib/permissions';
import { decidirDestinoSessao } from '@shared/destino-sessao';
import { deveRenovarDispositivo } from '@shared/push-dispositivos';
import { sincronizarPushDispositivo, cancelarLembretesLocais, rotaParaNotificacao } from '@/lib/notifications';
import { ErroPermissoes } from '@/components/ErroPermissoes';
import { SemAcesso } from '@/components/SemAcesso';
import { AvisoTrava } from '@/components/AvisoTrava';
import { INTERVALO_TRAVA_MS } from '@shared/trava-sessao';
import { TemaProvider } from '@/lib/tema';
import { useFonteDoApp } from '@/lib/fontes';

SplashScreen.preventAutoHideAsync();

// Ids gerados no app (vendas, comandas, agendamentos) com UUID criptográfico: o Hermes não
// tem crypto.randomUUID e, sem isto, shared/uuid.ts cairia em Math.random.
registrarGeradorUuid(() => Crypto.randomUUID());

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 2 }, // 2 min cache
  },
});

/** A fonte é lida uma vez, aqui. A tela de abertura do sistema cobre a espera (SplashScreen). */
export default function RootLayout() {
  return useFonteDoApp() ? <AppComSessao /> : null;
}

function AppComSessao() {
  const { carregarSessao, roleAtivo, isOwner, user, semEmpresa, erroEmpresas, permissoesErro, empresaAtiva, acessoEncerrado, travaIndisponivel } = useAuthStore();
  /** Quando o aparelho foi registrado pela última vez (renovação ao voltar ao primeiro plano). */
  const ultimoRegistroPushRef = useRef<number | null>(null);
  const notifListener = useRef<Notifications.Subscription>();
  const responseListener = useRef<Notifications.Subscription>();

  useEffect(() => {
    // Escuta mudanças de sessão (login / logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!session) {
          // Sessão expirada/encerrada: zera o estado local, senão o efeito de
          // redirecionamento (user/roleAtivo antigos) joga de volta para a home.
          useAuthStore.getState().limparSessao();
          // Dados já carregados não podem aparecer para a próxima pessoa que entrar neste aparelho.
          queryClient.clear();
          // Sem sessão não dá para tirar o aparelho do servidor; os lembretes locais saem já.
          void cancelarLembretesLocais();
          router.replace('/(auth)/login');
        } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
          // TOKEN_REFRESHED (a cada ~1h) e USER_UPDATED (trocar senha) NÃO
          // recarregam: recarregar recriava `user`, disparava o redirect para a
          // rota inicial e desfazia a troca de empresa.
          await carregarSessao({ manterEmpresaId: useAuthStore.getState().empresaAtiva?.id });
        }
        SplashScreen.hideAsync();
      }
    );
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // Ao voltar ao app, relê as permissões (a dona pode ter mudado algo enquanto estava fechado).
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void useAuthStore.getState().recarregarPermissoes();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Trava de sessão: ao abrir, ao voltar ao app e a cada minuto com ele na tela.
    if (!user?.id || !empresaAtiva?.id) return;
    const conferir = () => { if (AppState.currentState === 'active') void useAuthStore.getState().conferirAcesso(); };
    conferir();
    const timer = setInterval(conferir, INTERVALO_TRAVA_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') conferir(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [user?.id, empresaAtiva?.id]);

  useEffect(() => {
    // Redireciona quando identidade/papel mudam (depende de user?.id, não do objeto
    // `user`: um SIGNED_IN repetido não deve mandar o usuário de volta à home).
    // Erro ao ler as empresas NUNCA leva a Criar empresa nem ao login: o ErroPermissoes cobre a tela.
    const destino = user ? decidirDestinoSessao({ temSessao: true, erroVinculos: erroEmpresas, temVinculo: !semEmpresa }) : 'login';
    if (destino === 'erro-vinculos') return;
    if (user && destino === 'criar-empresa' && semEmpresa) { router.replace('/criar-empresa' as any); return; }
    if (user && roleAtivo) {
      const rota = rotaInicial(isOwner ? 'owner' : roleAtivo);
      // Papel desconhecido logado: tela "Sem acesso" (abaixo), nunca o login.
      if (rota !== '/(auth)/login') router.replace(rota as any);
    }
  }, [user?.id, roleAtivo, isOwner, semEmpresa, erroEmpresas]);

  useEffect(() => {
    // Registra (idempotente) o aparelho na empresa ativa, na abertura e na troca de empresa.
    // Nunca pede permissão aqui: o pedido só sai de "Ativar notificações" (Configurações).
    // Sem permissão concedida: nem push nem lembrete local.
    if (!user || !empresaAtiva) return;
    const userId = user.id;
    const empresaId = empresaAtiva.id;
    const registrar = () => {
      ultimoRegistroPushRef.current = Date.now();
      sincronizarPushDispositivo({ userId, empresaId, pedirPermissao: false })
        // Push é acessório: a falha não trava o app. Fica guardada (`erroRegistroPush`, mostrada em
        // Configurações) e no log, só a mensagem — nunca o token.
        .catch((e: unknown) => { console.warn('[push] registro do aparelho falhou:', e instanceof Error ? e.message : String(e)); });
    };
    registrar();
    // App que fica aberto em segundo plano por semanas não remonta: ao voltar ao primeiro plano,
    // renova o registro (visto_em) no máximo 1x por dia, para nunca passar dos 30 dias sem sinal.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && deveRenovarDispositivo(ultimoRegistroPushRef.current, Date.now())) registrar();
    });
    return () => sub.remove();
  }, [user?.id, empresaAtiva?.id]);

  useEffect(() => {
    if (!user) return;

    // Notificação recebida com app em primeiro plano
    notifListener.current = Notifications.addNotificationReceivedListener(() => {
      queryClient.invalidateQueries({ queryKey: ['notificacoes'] });
    });

    // Usuário tocou em uma notificação
    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const dados = response.notification.request.content.data;
        const tipo = dados?.tipo as string | undefined;
        // Área lida na hora do toque (a pessoa pode ter trocado de empresa depois do listener).
        const s = useAuthStore.getState();
        const area = !s.isOwner && s.roleAtivo === 'profissional' ? 'profissional' : 'empresa';
        const rota = rotaParaNotificacao(tipo, area, dados?.agendamentoId as string | undefined);
        router.push(rota as any);
      }
    );

    return () => {
      notifListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [user?.id]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Modo escuro: escolha da pessoa (AsyncStorage). Só as telas migradas a aplicam (lib/tema). */}
      <TemaProvider>
        <Stack screenOptions={{ headerShown: false }} />
      {/* Permissões não carregaram: nada liberado, erro com "Tentar de novo" por cima da tela. */}
      {user && permissoesErro && <ErroPermissoes />}
      {/* Logado com papel que o app não conhece: "Sem acesso", não o login. */}
      {user && roleAtivo && !isOwner && rotaInicial(roleAtivo) === '/(auth)/login' && <SemAcesso podeVoltar={false} />}
      {/* Vínculo encerrado com o app aberto: cobre tudo, só dá para sair. */}
      {user && acessoEncerrado && <SemAcesso podeVoltar={false} encerrado />}
      {user && travaIndisponivel && !acessoEncerrado && <AvisoTrava />}
      </TemaProvider>
    </QueryClientProvider>
  );
}
