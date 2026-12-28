/**
 * @file criar-empresa.tsx
 * Criação do primeiro estúdio em dois passos, o nome e o contato (opcional), como no web
 * (/criar-empresa). Chama a RPC `criar_empresa_completo`; o layout raiz leva para o Início quando o
 * papel aparece, depois de recarregar a sessão.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { serializarEnderecoEmpresa } from '@shared/endereco';
import { mensagemErroBanco } from '@shared/erros';
import { maskPhone } from '@shared/mascaras';
import { temVinculoAtivo } from '@shared/empresa-ativa';
import { BannerConvites } from '@/components/BannerConvites';
import { Quadro, RodapeEntrada, TituloEntrada } from '@/components/entrada/Quadro';
import { Entrada } from '@/components/Formulario';
import { Botao, Erro } from '@/components/Pecas';
import { useSairDaConta } from '@/hooks/useSairDaConta';
import { rotaInicial } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

function CriarEmpresa() {
  const { C } = useTema();
  const sairDaConta = useSairDaConta();
  const [passo, setPasso] = useState<1 | 2>(1);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    if (salvando) return;
    setErro('');
    setSalvando(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/(auth)/login'); return; }

    // Igual ao /criar-empresa do web: quem já tem empresa não cria outra por engano (a RPC não
    // confere isso). Leitura com erro não libera a criação.
    try {
      if (await temVinculoAtivo(supabase, user.id)) {
        setSalvando(false);
        await useAuthStore.getState().carregarSessao();
        const st = useAuthStore.getState();
        if (st.roleAtivo) router.replace(rotaInicial(st.isOwner ? 'owner' : st.roleAtivo) as never);
        return;
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível conferir suas empresas.');
      setSalvando(false);
      return;
    }

    const { error } = await supabase.rpc('criar_empresa_completo', {
      p_nome:     nome.trim(),
      p_telefone: telefone.trim() || null,
      // Mesmo formato de Configurações (JSON de shared); esta tela só tem o campo livre → rua.
      p_endereco: serializarEnderecoEmpresa({ rua: endereco }),
    });
    if (error) { setErro(mensagemErroBanco(error, 'criar o estúdio')); setSalvando(false); return; }

    await useAuthStore.getState().carregarSessao();
    setSalvando(false);
    // o layout raiz redireciona para o Início quando roleAtivo aparece
  }

  const continuar = () => { if (nome.trim()) setPasso(2); };

  return (
    <View style={{ flex: 1 }}>
      <Quadro key={passo}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Criar o estúdio" accessibilityValue={{ min: 1, max: 2, now: passo, text: `Passo ${passo} de 2` }}
          style={{ flexDirection: 'row', gap: 7, marginBottom: 6 }}>
          {[1, 2].map(n => <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= passo ? C.accent : C.trilho }} />)}
        </View>
        {passo === 1 ? (
          <>
            <TituloEntrada titulo="Como se chama o estúdio?" apoio="É o nome que aparece no menu e nos recibos." />
            <Entrada titulo="Nome do estúdio / salão" value={nome} onChangeText={setNome} placeholder="Ex: Studio Bella Arte" autoCapitalize="words" returnKeyType="next" onSubmitEditing={continuar} />
            <Botao cheio texto="Continuar" onPress={continuar} disabled={!nome.trim()} />
          </>
        ) : (
          <>
            <TituloEntrada titulo="Como falar com o estúdio?" apoio="Você poderá editar essas informações depois em Configurações." />
            <Entrada titulo="Telefone (opcional)" value={telefone} onChangeText={v => setTelefone(maskPhone(v))} placeholder="(11) 99999-9999" keyboardType="phone-pad" maxLength={15} />
            <Entrada titulo="Endereço (opcional)" value={endereco} onChangeText={setEndereco} placeholder="Rua, número, bairro" autoCapitalize="sentences" />
            {!!erro && <Erro texto={erro} />}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Botao flex={1} texto="Voltar" onPress={() => { setErro(''); setPasso(1); }} disabled={salvando} />
              <Botao flex={1.8} cheio texto={salvando ? 'Criando…' : 'Criar estúdio'} onPress={() => void criar()} disabled={salvando} />
            </View>
          </>
        )}
        <RodapeEntrada texto="Entrou com a conta errada?" acao="Sair" onPress={sairDaConta} />
      </Quadro>
      <BannerConvites />
    </View>
  );
}

export default comTemaDoUsuario(CriarEmpresa);
