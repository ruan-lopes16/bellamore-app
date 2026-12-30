import { useState, useEffect } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import { useClienteDetalhe } from '@/hooks/useClientes';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import AniversarioChips from '@/components/AniversarioChips';
import { maskPhone } from '@shared/mascaras';
import { aniversarioParaGravar, nomeClienteValido, erroTelefoneCliente, erroEmailCliente, partesAniversario, parseEndereco, serializarEndereco, type EnderecoCliente } from '@shared/clientes';
import { mensagemErroBanco } from '@shared/erros';

import { comTemaDoUsuario } from '@/lib/tema';
import { SkDetalhe, SkFormulario } from '@/components/Esqueleto';
import { Entrada, Grupo, TelaFormulario } from '@/components/Formulario';

function EditarCliente() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc      = useQueryClient();
  const { empresaAtiva } = useAuthStore();
  const { pode, permissoesCarregadas } = usePermissoes();
  const podeEditar = pode('clientes.editar');

  // Sem permissão (ex.: deep link), volta com aviso em vez de abrir o formulário.
  useEffect(() => {
    if (!permissoesCarregadas || podeEditar) return;
    Alert.alert('Sem permissão', 'Você não tem permissão para editar cliente.');
    router.back();
  }, [podeEditar, permissoesCarregadas]);

  const { data: cliente } = useClienteDetalhe(id);

  const [nome, setNome]         = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail]       = useState('');
  const [nascMes, setNascMes]   = useState('');
  const [nascDia, setNascDia]   = useState('');
  const [endereco, setEndereco] = useState<EnderecoCliente>({ logradouro: '', numero: '', bairro: '', complemento: '' });
  const [obs, setObs]           = useState('');
  const [salvando, setSalvando] = useState(false);


  useEffect(() => {
    if (cliente) {
      setNome(cliente.nome ?? '');
      setTelefone(maskPhone(cliente.telefone ?? ''));
      setEmail(cliente.email ?? '');
      setEndereco(parseEndereco(cliente.endereco));
      const { mes, dia } = partesAniversario(cliente.data_nascimento);
      setNascMes(mes ? String(Number(mes)) : '');
      setNascDia(dia ? String(Number(dia)) : '');
      setObs(cliente.observacoes ?? '');
    }
  }, [cliente]);

  if (!cliente) return <SkDetalhe><SkFormulario campos={6} /></SkDetalhe>;

  async function salvar() {
    if (!nomeClienteValido(nome)) { Alert.alert('Atenção', 'O nome é obrigatório.'); return; }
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

    const { data, error } = await supabase.from('clientes').update({
      nome: nome.trim(), telefone: telefone.trim(), email: email.trim() || null,
      data_nascimento: aniversarioParaGravar(cliente?.data_nascimento, nascMes, nascDia),
      endereco: serializarEndereco(endereco), observacoes: obs.trim() || null,
    }).eq('id', id).eq('empresa_id', empresaAtiva.id).select('id');
    setSalvando(false);
    if (error) { Alert.alert('Erro', mensagemErroBanco(error, 'editar cliente')); return; }
    if (!data || data.length === 0) { Alert.alert('Erro', 'Sem permissão para editar esta cliente.'); return; }
    qc.invalidateQueries({ queryKey: ['cliente-detalhe', empresaAtiva.id, id] });
    qc.invalidateQueries({ queryKey: ['clientes'] });
    router.back();
  }

  return (
    <TelaFormulario titulo="Editar cliente" rotulo={cliente.nome} voltar={() => router.back()}
      acao={{ texto: 'Salvar alterações', onPress: salvar, carregando: salvando }}>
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
        <Entrada titulo="Observação" value={obs} onChangeText={setObs} placeholder="Ex.: preferências, como nos conheceu…" autoCapitalize="sentences" multiline />
      </Grupo>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(EditarCliente);
