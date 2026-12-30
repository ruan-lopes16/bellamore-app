import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { UserX } from 'lucide-react-native';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { podeEditarAnamnese } from '@shared/permissoes';
import { supabase } from '@/lib/supabase';
import AniversarioChips from '@/components/AniversarioChips';
import { maskPhone } from '@shared/mascaras';
import { montarAniversario, nomeClienteValido, serializarEndereco, erroTelefoneCliente, erroEmailCliente, type EnderecoCliente } from '@shared/clientes';
import { mensagemErroBanco } from '@shared/erros';

import { comTemaDoUsuario } from '@/lib/tema';
import { SkDetalhe, SkFormulario } from '@/components/Esqueleto';
import { AvisoTela, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';

// ── Tela ─────────────────────────────────────────────────────

function NovoCliente() {
  const { empresaAtiva } = useAuthStore();
  const { pode, permissoesCarregadas } = usePermissoes();
  const qc = useQueryClient();

  const [nome, setNome]           = useState('');
  const [telefone, setTelefone]   = useState('');
  const [email, setEmail]         = useState('');
  const [nascMes, setNascMes]   = useState('');
  const [nascDia, setNascDia]   = useState('');
  const [endereco, setEndereco] = useState<EnderecoCliente>({ logradouro: '', numero: '', bairro: '', complemento: '' });
  const [obs, setObs]             = useState('');
  const [salvando, setSalvando]   = useState(false);



  if (!permissoesCarregadas) {
    return (
      <SkDetalhe><SkFormulario campos={6} /></SkDetalhe>
    );
  }

  if (!pode('clientes.cadastrar')) {
    return (
      <AvisoTela titulo="Nova cliente" icone={UserX} texto="Você não tem permissão para cadastrar cliente." voltar={() => router.back()} />
    );
  }

  async function salvar() {
    if (!nomeClienteValido(nome)) {
      Alert.alert('Atenção', 'O nome é obrigatório.');
      return;
    }
    if (!empresaAtiva) return;
    const erroTel = erroTelefoneCliente(telefone);
    if (erroTel) { Alert.alert('Telefone', erroTel); return; }
    const erroMail = erroEmailCliente(email);
    if (erroMail) { Alert.alert('E-mail', erroMail); return; }
    if (!!nascMes !== !!nascDia) {
      Alert.alert('Aniversário', 'Escolha o mês e o dia do aniversário, ou deixe os dois em branco.');
      return;
    }

    setSalvando(true);
    const { data, error } = await supabase.from('clientes').insert({
      empresa_id:      empresaAtiva.id,
      nome:            nome.trim(),
      telefone:        telefone.trim(),
      email:           email.trim() || null,
      data_nascimento: montarAniversario(nascMes, nascDia),
      endereco:        serializarEndereco(endereco),
      observacoes:     obs.trim() || null,
    }).select('id, nome').single();
    setSalvando(false);
    if (error || !data) { Alert.alert('Erro', mensagemErroBanco(error, 'cadastrar cliente')); return; }
    qc.invalidateQueries({ queryKey: ['clientes'] });
    qc.invalidateQueries({ queryKey: ['clientes-stats'] });
    // Sem permissão de anamnese, vai direto para o perfil da cliente recém-cadastrada.
    router.replace((podeEditarAnamnese(pode) ? `/(empresa)/cliente/${data.id}/anamnese` : `/(empresa)/cliente/${data.id}`) as any);
  }

  const podeSalvar = nomeClienteValido(nome);

  return (
    <TelaFormulario titulo="Nova cliente" rotulo={empresaAtiva?.nome} voltar={() => router.back()}
      acao={{ texto: 'Cadastrar cliente', onPress: salvar, disabled: !podeSalvar, carregando: salvando }}>
      <Grupo titulo="Dados pessoais">
        <Entrada titulo="Nome completo" obrigatorio value={nome} onChangeText={setNome} placeholder="Nome da cliente" autoCapitalize="words" />
        <Entrada titulo="Telefone / WhatsApp" obrigatorio value={telefone} onChangeText={(v) => setTelefone(maskPhone(v))} maxLength={15} placeholder="(11) 98765-4321" keyboardType="phone-pad" />
        <Entrada titulo="E-mail" value={email} onChangeText={setEmail} placeholder="email@exemplo.com" keyboardType="email-address" autoCapitalize="none" />
        <AniversarioChips mes={nascMes} dia={nascDia} onMes={setNascMes} onDia={setNascDia} />
      </Grupo>
      <Grupo titulo="Endereço" apoio="Opcional">
        <Entrada titulo="Logradouro" value={endereco.logradouro} onChangeText={(v) => setEndereco((e) => ({ ...e, logradouro: v }))} placeholder="Rua, avenida…" autoCapitalize="words" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Entrada flex={1} titulo="Número" value={endereco.numero} onChangeText={(v) => setEndereco((e) => ({ ...e, numero: v }))} placeholder="Nº" keyboardType="numbers-and-punctuation" />
          <Entrada flex={2} titulo="Bairro" value={endereco.bairro} onChangeText={(v) => setEndereco((e) => ({ ...e, bairro: v }))} placeholder="Bairro" autoCapitalize="words" />
        </View>
        <Entrada titulo="Complemento" value={endereco.complemento} onChangeText={(v) => setEndereco((e) => ({ ...e, complemento: v }))} placeholder="Apto, sala…" autoCapitalize="words" />
      </Grupo>
      <Grupo titulo="Observações internas">
        <Entrada titulo="Observação" value={obs} onChangeText={setObs} placeholder="Ex.: preferências, restrições, como nos conheceu…" autoCapitalize="sentences" multiline
          apoio={podeEditarAnamnese(pode) ? 'Depois de cadastrar, você segue direto para a ficha de anamnese.' : undefined} />
      </Grupo>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(NovoCliente);
