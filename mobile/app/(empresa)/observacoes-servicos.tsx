/**
 * Serviços e pacotes > Observações: os campos que a equipe anota em cada serviço (migration 115).
 * Rota própria, com as mesmas abas de Serviços e de Pacotes. Aceita `?servico=ID`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AbasFaixa, CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { ModelosObservacao, type CategoriaDosModelos, type EscolhaDoModelo } from '@/components/observacoes/ModelosObservacao';
import { AvisoCurto, F, type AvisoDaTela } from '@/components/observacoes/Pecas';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { usePermissoes } from '@/lib/permissions';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { compararNome } from '@shared/busca';
import { ALL_CATEGORIAS, resolverCategoriaServico } from '@shared/categorias';
import { categoriaDoServico } from '@shared/observacoes';

function ObservacoesServicos() {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const { empresaId, servicos, disponivel, carregando, erro } = useModelosObs();
  const { servico } = useLocalSearchParams<{ servico?: string }>();
  const [escolha, setEscolha] = useState<EscolhaDoModelo>(null);
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
  const rolagem = useRef<ScrollView>(null);

  // As 8 fixas, na ordem de sempre, e depois as da empresa, que vêm junto dos serviços.
  const categorias = useMemo((): CategoriaDosModelos[] => {
    const daEmpresa = new Map<string, CategoriaDosModelos>();
    for (const s of servicos) {
      if (s.categoria_id && s.personalizada) daEmpresa.set(s.categoria_id, { chave: s.categoria_id, label: s.personalizada.nome, cor: s.personalizada.cor, categoriaId: s.categoria_id });
    }
    return [
      ...ALL_CATEGORIAS.map(k => { const { label, cor } = resolverCategoriaServico(k, null, []); return { chave: k as string, label, cor }; }),
      ...[...daEmpresa.values()].sort((a, b) => compararNome(a.label, b.label)),
    ];
  }, [servicos]);

  // O serviço que veio no endereço abre direto; depois a escolha é da pessoa.
  useEffect(() => {
    const s = servico && servicos.find(x => x.id === servico);
    if (!s) return;
    setEscolha({ categoria: categoriaDoServico(s), servico: s.id });
    router.setParams({ servico: '' });
  }, [servico, servicos]);
  // Outra empresa: o que estava aberto não existe nela.
  useEffect(() => { setEscolha(null); setAviso(null); }, [empresaId]);
  useEffect(() => { rolagem.current?.scrollTo({ y: 0, animated: false }); }, [escolha?.categoria, escolha?.servico]);
  // Voltar do Android fecha primeiro o serviço aberto.
  useFocusEffect(useCallback(() => {
    if (!escolha) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setEscolha(null); return true; });
    return () => sub.remove();
  }, [escolha]));

  const semTela = !pode('servicos.gerenciar') ? 'Você não tem permissão para mudar os campos das observações.'
    : !carregando && !erro && !disponivel ? 'As observações por serviço ainda não estão ativas neste estúdio.' : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <FaixaTopo>
        <CabecalhoTela rotulo="Gestão" titulo="Serviços e pacotes" apoio="O que a equipe anota em cada serviço" marginBottom={12} />
        <AbasFaixa active="observacoes"
          tabs={[
            { key: 'servicos', label: 'Serviços' }, { key: 'catalogo', label: 'Pacotes' }, { key: 'vendidos', label: 'Pacotes vendidos' },
            { key: 'observacoes', label: 'Observações' }, { key: 'relatorio', label: 'Relatório' },
          ]}
          onChange={k => {
            if (k === 'observacoes') return;
            router.replace((k === 'servicos' ? '/(empresa)/servicos' : k === 'catalogo' ? '/(empresa)/pacotes' : `/(empresa)/pacotes?aba=${k}`) as never);
          }} />
      </FaixaTopo>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView ref={rolagem} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 }}>
          {semTela
            ? <Text style={{ marginTop: 24, textAlign: 'center', fontFamily: F.medio, fontSize: 14, lineHeight: 20, color: C.text3 }}>{semTela}</Text>
            : <ModelosObservacao categorias={categorias} escolha={escolha} aoEscolher={setEscolha} avisar={setAviso} />}
        </ScrollView>
      </KeyboardAvoidingView>
      <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </View>
  );
}

export default comTemaDoUsuario(ObservacoesServicos);
