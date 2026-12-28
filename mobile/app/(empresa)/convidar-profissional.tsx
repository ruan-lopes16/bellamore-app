import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Check, Copy, Eye, EyeOff, Info, Sparkles } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { SENHA_MINIMA, validarSenhaMinima } from '@shared/senha';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { podeAtribuirRole } from '@/lib/permissions';
import { maskPhone } from '@shared/mascaras';
import { rotuloContrato, type TipoContrato } from '@shared/equipe';
import { MENSAGEM_CONVITE_PENDENTE } from '@shared/convites-consultas';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Atalho, Botao, Campo, F, Opcoes, Painel, TituloPainel } from '@/components/Pecas';

// ── Constantes ───────────────────────────────────────────────

function gerarSenha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// ── Tela ─────────────────────────────────────────────────────

function ConvidarProfissional() {
  const { C } = useTema();
  const { empresaAtiva, isOwner } = useAuthStore();
  const qc = useQueryClient();

  const [email,      setEmail]      = useState('');
  const [nome,       setNome]       = useState('');
  const [telefone,   setTelefone]   = useState('');
  const [modoAcesso, setModoAcesso] = useState<'convite' | 'senha'>('convite');
  const [senha,      setSenha]      = useState('');
  const [verSenha,   setVerSenha]   = useState(false);
  const [enviando,   setEnviando]   = useState(false);
  const [role, setRole] = useState<'gestor' | 'profissional'>('profissional');
  const [comissao,     setComissao]     = useState('');
  const [tipoContrato, setTipoContrato] = useState<TipoContrato | ''>('');
  const [credenciais, setCredenciais] = useState<{ email: string; senha: string } | null>(null);
  const [copiado, setCopiado] = useState(false);



  const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const podeEnviar  = emailValido && nome.trim().length > 1
    && (modoAcesso === 'convite' || validarSenhaMinima(senha) === null);

  async function convidar() {
    if (!podeEnviar || !empresaAtiva) return;
    setEnviando(true);

    const { data: { session } } = await supabase.auth.getSession();
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;

    if (!session || !apiUrl) {
      setEnviando(false);
      Alert.alert('Erro', 'Não foi possível salvar. Tente novamente mais tarde.');
      return;
    }

    const usarConvite = modoAcesso === 'convite';
    let resposta: Response;
    try {
      resposta = await fetch(`${apiUrl}/api/${usarConvite ? 'convites' : 'profissionais'}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          empresaId: empresaAtiva.id,
          nome:      nome.trim(),
          telefone:  telefone.trim() || undefined,
          email:     email.toLowerCase().trim(),
          senha:     usarConvite ? undefined : senha,
          // Só vai o que foi preenchido: reenviar o convite nunca zera comissão/contrato (a API valida).
          percentual_comissao: comissao.trim() !== '' ? comissao.trim() : undefined,
          tipo_contrato:       tipoContrato || undefined,
          role,
        }),
      });
    } catch {
      setEnviando(false);
      Alert.alert('Erro', 'Falha de conexão. Verifique sua internet.');
      return;
    }

    const resultado = await resposta.json().catch(() => ({}));
    setEnviando(false);

    if (!resposta.ok) {
      // Mensagens da API chegam em português (403 "Só a dona pode alterar o convite de uma gestora.",
      // 409 convite mudou); o 503 é a migration 092 ainda não aplicada no banco.
      Alert.alert('Erro', resultado.error
        ?? (resposta.status === 503
          ? 'Atualização do banco pendente: peça para rodar a migration 092.'
          : 'Não foi possível salvar.'));
      return;
    }

    qc.invalidateQueries({ queryKey: ['equipe'] });
    qc.invalidateQueries({ queryKey: ['profissionais'] });
    qc.invalidateQueries({ queryKey: ['convites-pendentes'] });
    qc.invalidateQueries({ queryKey: ['equipe-historico'] });

    if (!usarConvite && resultado.status === 'criado') {
      setCredenciais({ email: email.toLowerCase().trim(), senha });
      return;
    }

    if (resultado.status === 'convite_pendente') {
      Alert.alert('Convite enviado!', MENSAGEM_CONVITE_PENDENTE, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } else if (resultado.status === 'adicionado') {
      Alert.alert('Profissional adicionada!', `${nome} já tinha conta e foi adicionada à sua equipe.`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } else {
      Alert.alert(
        'Convite enviado!',
        `Um e-mail foi enviado para ${email} com um link para criar a senha e acessar a equipe.`,
        [{ text: 'OK', onPress: () => router.back() }]
      );
    }
  }

  async function copiarCredenciais() {
    if (!credenciais) return;
    await Clipboard.setStringAsync(`E-mail: ${credenciais.email}\nSenha: ${credenciais.senha}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  if (credenciais) {
    return (
      <TelaFormulario titulo="Conta criada!" rotulo={empresaAtiva?.nome} voltar={() => router.back()} acao={{ texto: 'Concluir', onPress: () => router.back() }}>
        <Text style={{ fontFamily: F.normal, fontSize: 15, color: C.text2, lineHeight: 22 }}>
          Repasse esses dados para {nome.trim()} acessar o app. Eles só aparecem aqui, uma vez:
          não ficam salvos em nenhum outro lugar.
        </Text>
        <Painel>
          <TituloPainel titulo="Dados de acesso" />
          <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
            {[['E-mail', credenciais.email], ['Senha', credenciais.senha]].map(([rotulo, valor]) => (
              <View key={rotulo}>
                <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{rotulo}</Text>
                <Text selectable style={{ fontFamily: F.semi, fontSize: 16, color: C.text }}>{valor}</Text>
              </View>
            ))}
            <Botao icone={copiado ? Check : Copy} texto={copiado ? 'Copiado!' : 'Copiar e-mail e senha'} onPress={copiarCredenciais} />
          </View>
        </Painel>
      </TelaFormulario>
    );
  }

  return (
    <TelaFormulario titulo="Convidar profissional" rotulo={empresaAtiva?.nome} voltar={() => router.back()}
      acao={{ texto: modoAcesso === 'convite' ? 'Enviar convite' : 'Criar conta', onPress: convidar, disabled: !podeEnviar, carregando: enviando }}>
      <View style={{ backgroundColor: C.primarySoft, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 10 }}>
        <Info size={18} color={C.primaryTexto} strokeWidth={2} style={{ marginTop: 1 }} />
        <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, color: C.text, lineHeight: 20 }}>
          Se a profissional já tem conta no app, ela recebe um convite e só entra na equipe depois de aceitar. Se não tiver, escolha abaixo como ela vai acessar.
        </Text>
      </View>

      <Grupo titulo="Quem é">
        <Entrada titulo="E-mail" obrigatorio value={email} onChangeText={setEmail} placeholder="email@exemplo.com" keyboardType="email-address" autoCapitalize="none" />
        <Entrada titulo="Nome" obrigatorio value={nome} onChangeText={setNome} placeholder="Nome completo" autoCapitalize="words" />
        <Entrada titulo="Telefone (opcional)" value={telefone} onChangeText={(v) => setTelefone(maskPhone(v))} placeholder="(00) 00000-0000" keyboardType="phone-pad" />
      </Grupo>

      <Grupo titulo="Como dar acesso" apoio={modoAcesso === 'convite'
        ? 'Ela recebe um e-mail e cria a própria senha.'
        : 'Você define a senha agora e repassa pra ela por fora (WhatsApp, pessoalmente).'}>
        <Opcoes rotulo="Como dar acesso" opcoes={[{ valor: 'convite', rotulo: 'Enviar convite' }, { valor: 'senha', rotulo: 'Definir senha agora' }]}
          marcada={(m) => modoAcesso === m} aoEscolher={(m) => setModoAcesso(m as typeof modoAcesso)} />
        {modoAcesso === 'senha' && (
          <View>
            <Entrada titulo="Senha" obrigatorio value={senha} onChangeText={setSenha} placeholder={`mínimo ${SENHA_MINIMA} caracteres`} secureTextEntry={!verSenha} autoCapitalize="none" />
            <View style={{ flexDirection: 'row', gap: 18 }}>
              <Atalho icone={Sparkles} texto="Gerar senha" onPress={() => { setSenha(gerarSenha()); setVerSenha(true); }} />
              <Atalho icone={verSenha ? EyeOff : Eye} texto={verSenha ? 'Esconder' : 'Mostrar'} onPress={() => setVerSenha((v) => !v)} />
            </View>
          </View>
        )}
      </Grupo>

      <Grupo titulo="Trabalho">
        {podeAtribuirRole(isOwner ? 'owner' : 'gestor', 'gestor') && (
          <Campo titulo="Papel">
            <Opcoes rotulo="Papel" opcoes={[{ valor: 'profissional', rotulo: 'Profissional' }, { valor: 'gestor', rotulo: 'Gestora' }]}
              marcada={(r) => role === r} aoEscolher={(r) => setRole(r as typeof role)} />
          </Campo>
        )}
        <Entrada titulo="Comissão por atendimento (%)" value={comissao} onChangeText={setComissao} placeholder="0" keyboardType="decimal-pad" />
        <Campo titulo="Tipo de contrato">
          <Opcoes rotulo="Tipo de contrato" opcoes={[{ valor: '', rotulo: 'Sem informar' }, { valor: 'pj', rotulo: rotuloContrato('pj') }, { valor: 'clt', rotulo: rotuloContrato('clt') }]}
            marcada={(t) => tipoContrato === t} aoEscolher={(t) => setTipoContrato(t as TipoContrato | '')} />
        </Campo>
      </Grupo>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(ConvidarProfissional);
