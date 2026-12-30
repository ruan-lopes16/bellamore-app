import { useState, useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { UserX } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { maskPhone } from '@shared/mascaras';
import { mensagemErroBanco } from '@shared/erros';
import { podeGerenciarMembro } from '@shared/permissoes';
import { rotuloContrato, normalizarComissao, type TipoContrato } from '@shared/equipe';
import { SkDetalhe, SkFormulario } from '@/components/Esqueleto';
import { AvisoTela, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Campo, F, Opcoes } from '@/components/Pecas';

// ── Constantes ───────────────────────────────────────────────

type MembroEditavel = {
  id: string; user_id: string; role: 'owner' | 'gestor' | 'profissional';
  percentual_comissao: number; tipo_contrato: TipoContrato | null;
  user: { id: string; nome: string; telefone: string | null; email: string | null };
};

const CONTRATOS: { valor: TipoContrato | ''; rotulo: string }[] = [
  { valor: '', rotulo: 'Sem informar' },
  { valor: 'pj', rotulo: rotuloContrato('pj') },
  { valor: 'clt', rotulo: rotuloContrato('clt') },
];

/**
 * Corpo do PATCH (igual ao web): empresaId/userId/membroId/nome/telefone sempre; e-mail, comissão e tipo
 * de contrato só quando mudaram em relação ao carregado (conta antiga com e-mail divergente responderia
 * 409 a qualquer edição se o e-mail fosse sempre enviado). A comissão vai como texto cru: a API valida.
 */
function camposAlterados(membro: MembroEditavel, empresaId: string, v: {
  nome: string; telefone: string | null; emailNovo: string; emailAntigo: string; comissao: string; tipoContrato: TipoContrato | '';
}) {
  const corpo: Record<string, unknown> = {
    empresaId, userId: membro.user_id, membroId: membro.id, nome: v.nome, telefone: v.telefone,
  };
  if (v.emailNovo !== v.emailAntigo) corpo.email = v.emailNovo || null;
  if (normalizarComissao(v.comissao.trim()) !== membro.percentual_comissao) corpo.percentual_comissao = v.comissao.trim();
  if ((v.tipoContrato || null) !== membro.tipo_contrato) corpo.tipo_contrato = v.tipoContrato || null;
  return corpo;
}

// ── Tela ─────────────────────────────────────────────────────

function EditarProfissional() {
  const { C } = useTema();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { empresaAtiva, user } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const { pode, isOwner, permissoesCarregadas } = usePermissoes();
  const podeEquipe = pode('equipe.gerenciar');
  const qc = useQueryClient();

  const { data: membro, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['equipe-membro', empresaId, id],
    enabled: !!empresaId && !!id && podeEquipe,
    queryFn: async (): Promise<MembroEditavel | null> => {
      const { data, error: e } = await supabase
        .from('empresa_membros')
        .select('id, user_id, role, percentual_comissao, tipo_contrato, user:users(id, nome, telefone, email)')
        .eq('id', id!)
        .eq('empresa_id', empresaId!)
        .maybeSingle();
      if (e) throw new Error(mensagemErroBanco(e, 'carregar esta pessoa'));
      if (!data) return null;
      const m = data as unknown as MembroEditavel;
      return {
        ...m,
        percentual_comissao: Number(m.percentual_comissao ?? 0),
        tipo_contrato: (m.tipo_contrato === 'pj' || m.tipo_contrato === 'clt') ? m.tipo_contrato : null,
      };
    },
  });

  const [nome,         setNome]         = useState('');
  const [telefone,     setTelefone]     = useState('');
  const [email,        setEmail]        = useState('');
  const [comissao,     setComissao]     = useState('');
  const [tipoContrato, setTipoContrato] = useState<TipoContrato | ''>('');
  const [salvando,     setSalvando]     = useState(false);
  const [erro,         setErro]         = useState('');
  const [erroEmail,    setErroEmail]    = useState(false);
  const salvandoRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  /** Mostra o erro (banner ou junto ao e-mail) e rola até o topo para ele ficar visível. */
  function mostrarErro(msg: string, doEmail = false) {
    setErro(msg);
    setErroEmail(doEmail);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }
  const preenchidoRef = useRef<string | null>(null);

  // Preenche o formulário uma vez por pessoa carregada (recarregas depois do parcial não apagam a digitação).
  useEffect(() => {
    if (!membro || preenchidoRef.current === membro.id) return;
    preenchidoRef.current = membro.id;
    setNome(membro.user.nome ?? '');
    setTelefone(maskPhone(membro.user.telefone ?? ''));
    setEmail(membro.user.email ?? '');
    setComissao(String(membro.percentual_comissao));
    setTipoContrato(membro.tipo_contrato ?? '');
  }, [membro]);



  const podeEditar = !!membro && podeGerenciarMembro(
    { isOwner, userId: user?.id ?? '' }, podeEquipe, { role: membro.role, userId: membro.user_id },
  );

  async function salvar() {
    if (salvandoRef.current || !membro || !empresaId || !nome.trim()) return;
    salvandoRef.current = true;
    setSalvando(true);
    setErro(''); setErroEmail(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const apiUrl = process.env.EXPO_PUBLIC_API_URL;
      if (!session) { mostrarErro('Sessão expirada. Entre de novo.'); return; }
      if (!apiUrl) { mostrarErro('App sem URL da API configurada.'); return; }
      const emailNovo = email.trim();
      const emailAntigo = (membro.user.email ?? '').trim();
      let res: Response;
      try {
        res = await fetch(`${apiUrl}/api/profissionais`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(camposAlterados(membro, empresaId, {
            nome: nome.trim(), telefone: telefone.trim() || null, emailNovo, emailAntigo, comissao, tipoContrato,
          })),
        });
      } catch {
        mostrarErro('Falha de conexão. Verifique sua internet.');
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg: string = json.error ?? 'Não foi possível salvar.';
        mostrarErro(msg, res.status === 409);
        // Salvamento parcial (400): nome e contato já foram gravados; a lista recarrega.
        if (res.status === 400 && /salvos?, mas/.test(msg)) {
          qc.invalidateQueries({ queryKey: ['equipe'] });
          qc.invalidateQueries({ queryKey: ['profissionais'] });
          qc.invalidateQueries({ queryKey: ['equipe-membro'] });
        }
        return;
      }
      qc.invalidateQueries({ queryKey: ['equipe'] });
      qc.invalidateQueries({ queryKey: ['profissionais'] });
      qc.invalidateQueries({ queryKey: ['equipe-membro'] });
      router.back();
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  const aviso = (texto: string, tentar?: boolean) => (
    <AvisoTela titulo="Editar profissional" nome={empresaAtiva?.nome} icone={UserX} texto={texto} voltar={() => router.back()} tentar={tentar ? () => refetch() : undefined} />
  );

  if (permissoesCarregadas && !podeEquipe) return aviso('Sem permissão para gerenciar a equipe');
  if (isLoading || !permissoesCarregadas) {
    return (
      <SkDetalhe><SkFormulario campos={5} /></SkDetalhe>
    );
  }
  if (isError) return aviso(error instanceof Error ? error.message : 'Não foi possível carregar esta pessoa.', true);
  if (!membro) return aviso('Pessoa não encontrada nesta empresa');
  if (!podeEditar) return aviso('Você só pode editar profissionais da equipe (não a dona, outra gestora ou você mesma).');

  const podeSalvar = nome.trim().length > 0 && !salvando;

  return (
    <TelaFormulario rolagem={scrollRef} titulo="Editar profissional" rotulo={empresaAtiva?.nome} voltar={() => router.back()}
      acao={{ texto: 'Salvar', onPress: salvar, disabled: !podeSalvar, carregando: salvando }}>
      {erro && !erroEmail ? (
        <View accessibilityRole="alert" style={{ backgroundColor: C.roseSoft, borderRadius: 14, padding: 14 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.rose, lineHeight: 20 }}>{erro}</Text>
        </View>
      ) : null}
      <Grupo titulo="Dados e contato">
        <Entrada titulo="Nome" obrigatorio value={nome} onChangeText={setNome} placeholder="Nome completo" autoCapitalize="words" />
        <Entrada titulo="Telefone" value={telefone} onChangeText={(v) => setTelefone(maskPhone(v))} placeholder="(11) 99999-9999" keyboardType="phone-pad" maxLength={15} />
        <Entrada titulo="E-mail" value={email} onChangeText={setEmail} placeholder="email@exemplo.com" keyboardType="email-address" autoCapitalize="none"
          apoio="Trocar o e-mail troca também o login dela no app." erro={erro && erroEmail ? erro : undefined} />
      </Grupo>
      <Grupo titulo="Trabalho">
        <Entrada titulo="Comissão por atendimento (%)" value={comissao} onChangeText={setComissao} placeholder="0" keyboardType="decimal-pad" />
        <Campo titulo="Tipo de contrato">
          <Opcoes rotulo="Tipo de contrato" opcoes={CONTRATOS} marcada={(c) => tipoContrato === c} aoEscolher={(c) => setTipoContrato(c as TipoContrato | '')} />
        </Campo>
      </Grupo>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(EditarProfissional);
