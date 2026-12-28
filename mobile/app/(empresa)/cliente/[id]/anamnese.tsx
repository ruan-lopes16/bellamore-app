import { useState, useEffect, useRef } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Check } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { Toque } from '@/components/Toque';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { podeEditarAnamnese } from '@shared/permissoes';
import { useClienteDetalhe } from '@/hooks/useClientes';
import {
  ANAMNESE_VAZIA, normalizarAnamnese, ehRestricao, PERGUNTAS_SIM_NAO, PERGUNTAS_OPCOES,
  TEXTO_DECLARACAO, type AnamneseRespostas,
} from '@shared/anamnese';

import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { SkDetalhe, SkFormulario } from '@/components/Esqueleto';
import { Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Campo, CampoTexto, F, Opcoes } from '@/components/Pecas';

const SIM_NAO = [{ valor: 'sim', rotulo: 'Sim' }, { valor: 'nao', rotulo: 'Não' }];

// ── Tela ─────────────────────────────────────────────────────

function Anamnese() {
  const { C } = useTema();
  const { id }  = useLocalSearchParams<{ id: string }>();
  const qc      = useQueryClient();
  const { empresaAtiva } = useAuthStore();
  const { pode, permissoesCarregadas } = usePermissoes();
  const podeEditar = podeEditarAnamnese(pode);

  // Edição da ficha só com 'anamnese.editar'; sem ela, volta com aviso.
  useEffect(() => {
    if (!permissoesCarregadas || podeEditar) return;
    Alert.alert('Sem permissão', 'Você não tem permissão para editar a ficha de anamnese.');
    router.back();
  }, [podeEditar, permissoesCarregadas]);

  const { data: cliente } = useClienteDetalhe(id);
  const [respostas, setRespostas] = useState<AnamneseRespostas>(ANAMNESE_VAZIA);
  const [salvando, setSalvando]   = useState(false);
  const existeAnamnese = !!cliente?.anamnese;
  // Se a ficha existente falhou ao carregar, não deixamos salvar (sobrescreveria a ficha real).
  const erroAnamnese = cliente?.erroAnamnese;


  // Inicializa o formulário UMA vez com a ficha carregada: um refetch em segundo
  // plano não pode apagar o que a pessoa já está preenchendo.
  const iniciado = useRef(false);
  useEffect(() => {
    if (!cliente || iniciado.current) return;
    iniciado.current = true;
    setRespostas(normalizarAnamnese(cliente.anamnese?.respostas));
  }, [cliente]);

  if (!cliente) return <SkDetalhe><SkFormulario campos={6} /></SkDetalhe>;

  async function salvar() {
    if (!empresaAtiva || erroAnamnese) return;
    if (!respostas.declaracao_aceita) {
      Alert.alert('Declaração', 'A cliente precisa aceitar a declaração antes de salvar.');
      return;
    }
    setSalvando(true);
    const { data: { user } } = await supabase.auth.getUser();
    const dados: AnamneseRespostas = { ...respostas, salvo_em: new Date().toISOString() };
    const { data, error } = await supabase.from('anamnese_fichas')
      .upsert({
        empresa_id: empresaAtiva.id, cliente_id: id, respostas: dados,
        profissional_id: user?.id ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: 'empresa_id,cliente_id' })
      .select('id');
    setSalvando(false);
    if (error) { Alert.alert('Erro', error.message); return; }
    if (!data || data.length === 0) { Alert.alert('Erro', 'Sem permissão para salvar a ficha.'); return; }
    qc.invalidateQueries({ queryKey: ['cliente-detalhe', empresaAtiva.id, id] });
    Alert.alert('Ficha salva!', 'Anamnese atualizada com sucesso.', [
      { text: 'OK', onPress: () => router.back() },
    ]);
  }

  const bloqueado = !respostas.declaracao_aceita || salvando || !!erroAnamnese;

  return (
    <TelaFormulario titulo="Ficha de anamnese" rotulo={cliente.nome} voltar={() => router.back()}
      acao={{ texto: existeAnamnese ? 'Atualizar ficha' : 'Salvar ficha', onPress: salvar, disabled: bloqueado, carregando: salvando }}>
      {erroAnamnese && (
        <View accessibilityRole="alert" style={{ backgroundColor: C.redSoft, borderRadius: 14, padding: 14 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.redTexto }}>
            Não foi possível carregar a ficha de anamnese: {erroAnamnese}
          </Text>
        </View>
      )}

      <Grupo titulo="Saúde e cuidados" apoio="Respostas de risco aparecem no topo da ficha">
        {PERGUNTAS_SIM_NAO.map((p) => {
          const r = respostas[p.key];
          const restricao = r.resposta === 'sim' && ehRestricao(p.key);
          return (
            <View key={p.key} style={{ gap: 8 }}>
              <Campo titulo={p.label} depois={restricao ? <AlertTriangle size={14} color={C.rose} strokeWidth={2.2} accessibilityLabel="Pede atenção" /> : undefined}>
                <Opcoes rotulo={p.label} opcoes={SIM_NAO} marcada={(v) => r.resposta === v}
                  aoEscolher={(v) => setRespostas((s) => ({ ...s, [p.key]: { ...s[p.key], resposta: v } } as AnamneseRespostas))} />
              </Campo>
              {r.resposta === 'sim' && (
                <CampoTexto accessibilityLabel={`${p.label}: detalhe`} value={r.detalhe} multiline autoCapitalize="sentences" placeholder={p.placeholder}
                  onChangeText={(t) => setRespostas((s) => ({ ...s, [p.key]: { ...s[p.key], detalhe: t } }))} />
              )}
            </View>
          );
        })}
      </Grupo>

      <Grupo titulo="Sobre a cliente">
        {PERGUNTAS_OPCOES.map((p) => (
          <Campo key={p.key} titulo={p.label}>
            <Opcoes rotulo={p.label} opcoes={p.opcoes} marcada={(v) => respostas[p.key] === v}
              aoEscolher={(v) => setRespostas((s) => ({ ...s, [p.key]: v } as AnamneseRespostas))} />
          </Campo>
        ))}
        <Entrada titulo="Informações adicionais" value={respostas.info_adicionais} onChangeText={(t) => setRespostas((s) => ({ ...s, info_adicionais: t }))}
          placeholder="Observações relevantes" multiline autoCapitalize="sentences" />
      </Grupo>

      {/* Declaração obrigatória */}
      <Toque onPress={() => setRespostas((s) => ({ ...s, declaracao_aceita: !s.declaracao_aceita }))}
        accessibilityRole="checkbox" accessibilityState={{ checked: respostas.declaracao_aceita }}
        style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: C.primarySoft, borderRadius: 16, padding: 16 }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: respostas.declaracao_aceita ? C.primary : C.primaryTexto, backgroundColor: respostas.declaracao_aceita ? C.primary : C.surface, alignItems: 'center', justifyContent: 'center' }}>
          {respostas.declaracao_aceita && <Check size={16} color={C.sobre} strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, lineHeight: 20, color: C.text }}>
          {TEXTO_DECLARACAO}
        </Text>
      </Toque>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(Anamnese);
