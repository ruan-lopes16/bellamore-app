/**
 * @file observacoes/ConfigAvisoHorario.tsx
 * Ajustes > Notificações no app: quanto tempo antes o aviso sai e se leva a observação. Vale para
 * todo o estúdio, por isso só a dona muda. Sem a 115 nada aparece.
 */
import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { ANTECEDENCIAS, carregarConfigAviso, rotuloAntecedencia, salvarConfigAviso, type ConfigAviso } from '@shared/observacoes-consultas';
import { Campo, F, Opcoes } from './Pecas';
import { PreviaDoAviso } from './PreviaDoAviso';

/** Configuração do aviso da empresa. `null` = sem a 115 (o aviso segue 30 min antes). */
export function useConfigAviso(empresaId: string | undefined) {
  const [config, setConfig] = useState<ConfigAviso | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (!empresaId) return;
    let vivo = true;
    setErro('');
    carregarConfigAviso(supabase, empresaId)
      .then(c => { if (vivo) setConfig(c); })
      .catch(e => { if (vivo) setErro((e as Error).message); });
    return () => { vivo = false; };
  }, [empresaId]);
  return { config, setConfig, erro };
}

export function ConfigAvisoHorario({ empresaId, config, aoMudar }: { empresaId: string; config: ConfigAviso; aoMudar: (c: ConfigAviso) => void }) {
  const { C } = useTema();
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function mudar(parte: Partial<ConfigAviso>) {
    if (salvando) return;
    const nova = { ...config, ...parte };
    aoMudar(nova); setSalvando(true); setMsg(null);
    try {
      await salvarConfigAviso(supabase, empresaId, nova);
      setMsg({ ok: true, texto: 'Aviso salvo para todo o estúdio.' });
    } catch (e) {
      aoMudar(config);
      setMsg({ ok: false, texto: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  const apoio = { fontFamily: F.normal, fontSize: 12, lineHeight: 17, color: C.text3 } as const;
  return (
    <View style={{ gap: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.border }}>
      <Campo titulo="Quanto tempo antes do horário">
        <Opcoes rotulo="Quanto tempo antes do horário" disabled={salvando} opcoes={ANTECEDENCIAS.map(a => ({ valor: String(a.valor), rotulo: a.rotulo }))}
          marcada={v => config.antecedencia === Number(v)} aoEscolher={v => { if (config.antecedencia !== Number(v)) void mudar({ antecedencia: Number(v) }); }} />
        <Text style={apoio}>Vale para todo o estúdio.</Text>
      </Campo>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={config.comObservacao} disabled={salvando} onValueChange={v => void mudar({ comObservacao: v })} accessibilityLabel="Mostrar a observação no aviso"
          trackColor={{ false: C.border, true: C.primary }} thumbColor="#fff" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.text }}>Mostrar a observação no aviso</Text>
          <Text style={apoio}>Também aparece com o celular bloqueado. Desligado, vão só nome, serviço e hora.</Text>
        </View>
      </View>
      <PreviaDoAviso titulo="Marina Alves às 11:30" apoio={`Design com tintura, em ${rotuloAntecedencia(config.antecedencia)}`}
        linhas={config.comObservacao ? [
          { tipo: 'andamento', texto: 'Deixando crescer: cauda, lado esquerdo. Não tirar nenhum fio desse lado' },
          { tipo: 'campos', texto: 'Tintura 3 Castanho médio + 1 Mel, tempo de ação 12 min' },
        ] : []} />
      {msg && <Text accessibilityRole={msg.ok ? undefined : 'alert'} style={{ fontFamily: F.semi, fontSize: 12, color: msg.ok ? C.greenTexto : C.redTexto }}>{msg.texto}</Text>}
    </View>
  );
}
