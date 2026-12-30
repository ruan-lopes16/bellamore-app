/**
 * Card "Notificações no celular" (Configurações da empresa e da profissional): status do aparelho,
 * o botão "Ativar notificações" (único lugar que pede a permissão do sistema) e as duas
 * preferências por pessoa, salvas na hora (sem botão Salvar), com o resultado conferido.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import { Bell, BellOff, BellRing, type LucideIcon } from 'lucide-react-native';
import { Alternar, Grupo } from '@/components/Formulario';
import { Botao, Erro, F, Painel, QuadroIcone, type Tom } from '@/components/Pecas';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { usePermissoes } from '@/lib/permissions';
import { ConfigAvisoHorario, useConfigAviso } from '@/components/observacoes/ConfigAvisoHorario';
import { fraseDoAviso } from '@shared/observacoes-consultas';
import {
  ativarNotificacoes, statusPermissaoNotificacoes, erroRegistroPush, resultadoRegistroPush,
} from '@/lib/notifications';
import { salvarPreferenciaNotificacao, type PreferenciaNotificacao } from '@shared/configuracoes-empresa';
import type { ResultadoRegistroPush } from '@shared/lembretes-locais';

type Permissao = Awaited<ReturnType<typeof statusPermissaoNotificacoes>>;

/** O detalhe do lembrete vem de `fraseDoAviso`: a dona escolhe quanto tempo antes (115). */
const PREFERENCIAS: { campo: PreferenciaNotificacao; titulo: string; detalhe: string }[] = [
  { campo: 'notif_resumo_diario', titulo: 'Resumo do dia', detalhe: '1x por dia, às 07:00' },
  { campo: 'notif_lembrete_atendimento', titulo: 'Lembrete de atendimento', detalhe: '' },
];

export function CardNotificacoesCelular() {
  const { C } = useTema();
  const { user, empresaAtiva } = useAuthStore();
  const { pode } = usePermissoes();
  const aviso = useConfigAviso(empresaAtiva?.id);
  const [permissao, setPermissao] = useState<Permissao | null>(null);
  const [resultado, setResultado] = useState<ResultadoRegistroPush | null>(resultadoRegistroPush());
  const [erro, setErro] = useState<string | null>(erroRegistroPush());
  const [ativando, setAtivando] = useState(false);

  // Preferências: valor local (otimista) + qual está gravando + mensagem do último resultado.
  const [prefs, setPrefs] = useState<Record<PreferenciaNotificacao, boolean>>({
    notif_resumo_diario: user?.notif_resumo_diario ?? true,
    notif_lembrete_atendimento: user?.notif_lembrete_atendimento ?? true,
  });
  const [gravando, setGravando] = useState<PreferenciaNotificacao | null>(null);
  const [msgPref, setMsgPref] = useState<{ ok: boolean; texto: string } | null>(null);

  const atualizarStatus = useCallback(async () => {
    try { setPermissao(await statusPermissaoNotificacoes()); } catch { setPermissao(null); }
    setResultado(resultadoRegistroPush());
    setErro(erroRegistroPush());
  }, []);

  useEffect(() => {
    void atualizarStatus();
    // Voltando dos ajustes do aparelho: relê a permissão.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void atualizarStatus(); });
    return () => sub.remove();
  }, [atualizarStatus]);

  async function ativar() {
    if (!user || !empresaAtiva || ativando) return;
    setAtivando(true);
    try {
      await ativarNotificacoes(user.id, empresaAtiva.id);
    } catch { /* a mensagem fica em erroRegistroPush() */ }
    await atualizarStatus();
    setAtivando(false);
  }

  async function alterarPref(campo: PreferenciaNotificacao, valor: boolean) {
    if (!user || gravando) return;
    setPrefs((p) => ({ ...p, [campo]: valor }));
    setGravando(campo); setMsgPref(null);
    try {
      await salvarPreferenciaNotificacao(supabase, user.id, campo, valor);
      // A sessão guarda o perfil: sem isto a tela reabriria com o valor antigo.
      const atual = useAuthStore.getState().user;
      if (atual) useAuthStore.setState({ user: { ...atual, [campo]: valor } });
      setMsgPref({ ok: true, texto: 'Preferência salva.' });
    } catch (e) {
      setPrefs((p) => ({ ...p, [campo]: !valor }));
      setMsgPref({ ok: false, texto: e instanceof Error ? e.message : 'Não foi possível salvar a preferência.' });
    } finally {
      setGravando(null);
    }
  }

  const ativado = permissao === 'concedida' && (resultado === 'registrado' || resultado === 'sem_migration') && !erro;
  const frase = fraseDoAviso(aviso.config);

  let status: { icone: LucideIcon; tom: Tom; titulo: string; texto: string };
  if (permissao === null) status = { icone: Bell, tom: 'neutro', titulo: 'Verificando…', texto: 'Conferindo se este aparelho recebe os avisos.' };
  else if (permissao === 'sem_suporte') status = { icone: BellOff, tom: 'neutro', titulo: 'Sem notificações aqui', texto: 'Este aparelho não recebe notificações (simulador).' };
  else if (erro) status = { icone: BellOff, tom: 'rosa', titulo: 'Este aparelho não está recebendo', texto: `Não foi possível registrar este aparelho: ${erro}` };
  else if (ativado) status = { icone: BellRing, tom: 'verde', titulo: 'Ativadas neste aparelho', texto: `Você recebe o resumo do dia e um aviso ${frase}.` };
  else if (permissao === 'negada') status = { icone: BellOff, tom: 'ambar', titulo: 'Permissão negada', texto: 'Abra os ajustes do aparelho, entre em Notificações, Bellamore, e permita.' };
  else status = { icone: Bell, tom: 'marca', titulo: 'Desativadas neste aparelho', texto: `Receba o resumo do dia e um aviso ${frase}, direto na tela do celular.` };

  const botao = (rotulo: string, onPress: () => void) => <Botao cheio texto={ativando ? 'Ativando…' : rotulo} onPress={onPress} disabled={ativando} />;
  const acao = permissao === null || permissao === 'sem_suporte' ? null
    : erro ? botao('Tentar de novo', () => void ativar())
      : permissao === 'negada' ? botao('Abrir ajustes do aparelho', () => void Linking.openSettings())
        : ativado ? null : botao('Ativar notificações', () => void ativar());

  return (
    <>
      <Painel style={{ padding: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <QuadroIcone icone={status.icone} tom={status.tom} tamanho={44} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text }}>{status.titulo}</Text>
            <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>{status.texto}</Text>
          </View>
        </View>
        {acao}
      </Painel>
      <Grupo titulo="O que avisar">
        {PREFERENCIAS.map(p => (
          <Alternar key={p.campo} titulo={p.titulo} apoio={p.detalhe || frase} valor={prefs[p.campo]} disabled={!!gravando} aoMudar={v => void alterarPref(p.campo, v)} />
        ))}
        {msgPref && (
          <Text accessibilityRole={msgPref.ok ? undefined : 'alert'} accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, color: msgPref.ok ? C.greenTexto : C.redTexto }}>{msgPref.texto}</Text>
        )}
        {pode('dona') && empresaAtiva && aviso.config && (
          <ConfigAvisoHorario empresaId={empresaAtiva.id} config={aviso.config} aoMudar={aviso.setConfig} />
        )}
        {pode('dona') && !!aviso.erro && <Erro texto={aviso.erro} />}
      </Grupo>
    </>
  );
}
