/**
 * @file criar-empresa.tsx
 * Criação do primeiro estúdio em três passos: o nome, o contato e as categorias de serviço (opcionais),
 * como no web
 * (/criar-empresa). Chama a RPC `criar_empresa_completo`; o layout raiz leva para o Início quando o
 * papel aparece, depois de recarregar a sessão.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { CATEGORIA_LABEL, SUGESTOES_CATEGORIA, type CategoriaServico } from '@shared/categorias';
import { adicionarCategorias } from '@shared/categorias-consultas';
import { serializarEnderecoEmpresa } from '@shared/endereco';
import { mensagemErroBanco } from '@shared/erros';
import { maskPhone } from '@shared/mascaras';
import { temVinculoAtivo } from '@shared/empresa-ativa';
import { BannerConvites } from '@/components/BannerConvites';
import { Quadro, RodapeEntrada, TituloEntrada } from '@/components/entrada/Quadro';
import { Entrada } from '@/components/Formulario';
import { Botao, Erro, Opcoes } from '@/components/Pecas';
import { useSairDaConta } from '@/hooks/useSairDaConta';
import { rotaInicial } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

function CriarEmpresa() {
  const { C } = useTema();
  const sairDaConta = useSairDaConta();
  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [sugestoes, setSugestoes] = useState<CategoriaServico[]>([]);
  const [proprias, setProprias] = useState<string[]>([]);
  const [outra, setOutra] = useState('');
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

    const { data: empresaId, error } = await supabase.rpc('criar_empresa_completo', {
      p_nome:     nome.trim(),
      p_telefone: telefone.trim() || null,
      // Mesmo formato de Configurações (JSON de shared); esta tela só tem o campo livre → rua.
      p_endereco: serializarEnderecoEmpresa({ rua: endereco }),
    });
    if (error) { setErro(mensagemErroBanco(error, 'criar o estúdio')); setSalvando(false); return; }

    // O estúdio já existe: se as categorias falharem, ele abre sem elas, e as sugestões continuam em Serviços.
    const cats = escolhidas();
    if (typeof empresaId === 'string' && cats.sugestoes.length + cats.proprias.length > 0) {
      await adicionarCategorias(supabase, empresaId, cats.sugestoes, cats.proprias)
        .catch((e) => console.error('[criar-empresa] categorias:', e instanceof Error ? e.message : String(e)));
    }

    await useAuthStore.getState().carregarSessao();
    setSalvando(false);
    // o layout raiz redireciona para o Início quando roleAtivo aparece
  }

  /** As escolhas com o que ficou digitado em "Outra". Nome igual ao de uma sugestão marca a sugestão. */
  function escolhidas(): { sugestoes: CategoriaServico[]; proprias: string[] } {
    const digitado = outra.trim(), igual = (n: string) => n.toLowerCase() === digitado.toLowerCase();
    const sugestao = SUGESTOES_CATEGORIA.find((k) => igual(CATEGORIA_LABEL[k]));
    if (sugestao) return { sugestoes: sugestoes.includes(sugestao) ? sugestoes : [...sugestoes, sugestao], proprias };
    return { sugestoes, proprias: !digitado || proprias.some(igual) ? proprias : [...proprias, digitado] };
  }
  function adicionarOutra() {
    const e = escolhidas();
    setSugestoes(e.sugestoes); setProprias(e.proprias); setOutra('');
  }

  const continuar = () => { if (nome.trim()) setPasso(2); };

  return (
    <View style={{ flex: 1 }}>
      <Quadro key={passo}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Criar o estúdio" accessibilityValue={{ min: 1, max: 3, now: passo, text: `Passo ${passo} de 3` }}
          style={{ flexDirection: 'row', gap: 7, marginBottom: 6 }}>
          {[1, 2, 3].map(n => <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= passo ? C.accent : C.trilho }} />)}
        </View>
        {passo === 1 ? (
          <>
            <TituloEntrada titulo="Como se chama o estúdio?" apoio="É o nome que aparece no menu e nos recibos." />
            <Entrada titulo="Nome do estúdio / salão" value={nome} onChangeText={setNome} placeholder="Ex: Studio Bella Arte" autoCapitalize="words" returnKeyType="next" onSubmitEditing={continuar} />
            <Botao cheio texto="Continuar" onPress={continuar} disabled={!nome.trim()} />
          </>
        ) : passo === 2 ? (
          <>
            <TituloEntrada titulo="Como falar com o estúdio?" apoio="Você poderá editar essas informações depois em Configurações." />
            <Entrada titulo="Telefone (opcional)" value={telefone} onChangeText={v => setTelefone(maskPhone(v))} placeholder="(11) 99999-9999" keyboardType="phone-pad" maxLength={15} />
            <Entrada titulo="Endereço (opcional)" value={endereco} onChangeText={setEndereco} placeholder="Rua, número, bairro" autoCapitalize="sentences" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Botao flex={1} texto="Voltar" onPress={() => { setErro(''); setPasso(1); }} />
              <Botao flex={1.8} cheio texto="Continuar" onPress={() => setPasso(3)} />
            </View>
          </>
        ) : (
          <>
            <TituloEntrada titulo="O que o estúdio faz?" apoio="Escolha ou escreva as categorias dos serviços. Dá para mudar tudo depois em Serviços." />
            <Opcoes rotulo="Sugestões de categoria" disabled={salvando} marcada={o => sugestoes.some(k => k === o)}
              aoEscolher={o => setSugestoes(v => (v.some(k => k === o) ? v.filter(k => k !== o) : [...v, o as CategoriaServico]))}
              opcoes={SUGESTOES_CATEGORIA.map(k => ({ valor: k, rotulo: CATEGORIA_LABEL[k] }))} />
            {proprias.length > 0 && (
              <Opcoes rotulo="Suas categorias. Toque para tirar" disabled={salvando} marcada={() => true} opcoes={proprias}
                aoEscolher={o => setProprias(v => v.filter(n => n !== o))} />
            )}
            <Entrada titulo="Outra categoria (opcional)" value={outra} onChangeText={setOutra} placeholder="Ex: Massagem" autoCapitalize="sentences" maxLength={40} returnKeyType="done" onSubmitEditing={adicionarOutra} />
            {!!outra.trim() && <Botao texto="Adicionar" onPress={adicionarOutra} disabled={salvando} />}
            {!!erro && <Erro texto={erro} />}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Botao flex={1} texto="Voltar" onPress={() => { setErro(''); setPasso(2); }} disabled={salvando} />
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
