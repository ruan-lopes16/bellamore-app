/**
 * Equipe (gestão): uma linha por pessoa, com papel, horários de hoje e faturado do mês. Tocar abre a
 * gaveta da pessoa (`PessoaGaveta`). Embaixo, convites pendentes, mudanças na equipe e últimos acessos.
 */
import { useCallback, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, SearchX, Shield, UserPlus } from 'lucide-react-native';
import { chaveMesBRT, hojeBRT, rotuloMesAno } from '@shared/periodos';
import { carregarEquipe, alterarAtivo, alterarPapel, type MembroEquipe } from '@shared/equipe-consultas';
import { numerosVisiveis, rotuloContrato, rotuloPapelEquipe, textoPercentual } from '@shared/equipe';
import { carregarHoje, ocupacaoDoDia } from '@shared/equipe-hoje';
import { pagarComissoes } from '@shared/comissoes-consultas';
import { MENSAGEM_PAGAMENTO_PARCIAL } from '@shared/comissoes';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes, podeAtribuirRole } from '@/lib/permissions';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { SecretText } from '@/components/Secret';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, FaixaTopo } from '@/components/CabecalhoTela';
import { AvisoTela } from '@/components/Formulario';
import { AvisoCurto, Botao, Erro, F, Filtros, Linha, Painel, Retrato, Selo, Vazio, type AvisoDaTela } from '@/components/Pecas';
import { PessoaGaveta } from '@/components/equipe/PessoaGaveta';
import { definicaoEquipe } from '@shared/exportacao/equipe';
import { supabase } from '@/lib/supabase';
import { configVazia, contarExcecoes, rotulosExcecoes, podeGerenciarMembro } from '@shared/permissoes';
import { carregarConfigPermissoes } from '@shared/permissoes-consultas';
import { formatarMoeda } from '@shared/moeda';
import { primeiroNome } from '@shared/saudacao';
import { ConvitesPendentesSecao, HistoricoEquipeSecao } from '@/components/EquipeConvites';
import { UltimosAcessos } from '@/components/UltimosAcessos';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { SkLista } from '@/components/Esqueleto';

// ── Hook ─────────────────────────────────────────────────────

/** Equipe do mês atual (Brasília) pela mesma função do web; a dona aparece na lista. */
function useEquipe(habilitado: boolean) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const mes = chaveMesBRT(new Date());

  return useQuery({
    queryKey: ['equipe', empresaId, mes],
    enabled: !!empresaId && habilitado,
    // Sempre refaz ao voltar à tela: pagamentos, comandas e status mudam os números em outras telas.
    staleTime: 0,
    queryFn: () => carregarEquipe(supabase, empresaId!, mes),
  });
}

// ── Linha da lista ───────────────────────────────────────────

function LinhaPessoa({ membro, primeira, visiveis, excecoes, hoje, onAbrir }: {
  membro: MembroEquipe;
  primeira: boolean;
  visiveis: { producao: boolean; comissao: boolean };
  excecoes: number;
  /** Horários de hoje; `null` = carregando ou indisponível (nunca "Livre" falso). */
  hoje: { n: number; minutos: number } | null;
  onAbrir: () => void;
}) {
  const { C } = useTema();
  const temPendente = visiveis.comissao && membro.comissao_pendente > 0;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 } as const;
  return (
    <Linha primeira={primeira} onPress={onAbrir} rotulo={`Abrir perfil de ${membro.user.nome}`} antes={<Retrato nome={membro.user.nome} tamanho={44} />}
      titulo={
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{membro.user.nome}</Text>
          <SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{visiveis.producao ? formatarMoeda(membro.total_mes) : '—'}</SecretText>
        </View>
      }
      apoio={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Text style={[apoio, { flex: 1 }]}>
            {rotuloPapelEquipe(membro.role)}
            {(membro.role === 'profissional' || membro.percentual_comissao > 0) && <>, <SecretText>{textoPercentual(membro.percentual_comissao)}%</SecretText></>}
            {membro.tipo_contrato ? `, ${rotuloContrato(membro.tipo_contrato)}` : ''}
          </Text>
          {visiveis.producao && <Text style={apoio}><SecretText>{String(membro.atendimentos_mes)}</SecretText> {membro.atendimentos_mes === 1 ? 'atendimento' : 'atendimentos'}</Text>}
        </View>
      }
      depois={<ChevronRight size={17} color={C.text4} strokeWidth={2} />}>
      {temPendente && <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: C.amberTexto }}>{`${formatarMoeda(membro.comissao_pendente)} a pagar`}</SecretText>}
      {(excecoes > 0 || !membro.ativo) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3 }}>
          {excecoes > 0 && <Selo tom="marca" icone={Shield} texto={`${excecoes} ${excecoes === 1 ? 'exceção' : 'exceções'}`} />}
          {!membro.ativo && <Selo texto="Desativada" />}
        </View>
      )}
      {hoje && membro.ativo && visiveis.producao && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 5 }}>
          <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text2 }}>{hoje.n === 0 ? 'Livre hoje' : `${hoje.n} ${hoje.n === 1 ? 'horário' : 'horários'} hoje`}</Text>
          <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: C.trilho, overflow: 'hidden' }}>
            <View style={{ width: `${ocupacaoDoDia(hoje.minutos, 1) * 100}%`, height: 5, borderRadius: 3, backgroundColor: C.accent }} />
          </View>
        </View>
      )}
    </Linha>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Equipe() {
  const { C } = useTema();
  const { empresaAtiva, isOwner, user, roleAtivo } = useAuthStore();
  const { pode, papel, permissoesCarregadas } = usePermissoes();
  // O selo leva à aba Permissões, que só dona/gestora enxergam.
  const veSeloExcecoes = isOwner || papel === 'gestor';
  const podeGerenciarEquipe = pode('equipe.gerenciar');
  const podePagar = pode('comissoes.pagar');
  const qc = useQueryClient();

  const { data: membros = [], isLoading, isFetching, isError, error, refetch } = useEquipe(podeGerenciarEquipe);
  const dia = hojeBRT();
  const { data: porPessoa } = useQuery({
    queryKey: ['equipe', empresaAtiva?.id, 'hoje', dia],
    enabled: !!empresaAtiva?.id && podeGerenciarEquipe,
    staleTime: 1000 * 60,
    queryFn: () => carregarHoje(supabase, empresaAtiva!.id),
  });
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'ativas' | 'desativadas'>('ativas');
  /** Pessoa com a gaveta aberta. Pelo id, para acompanhar a lista depois de cada recarga. */
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const pagandoRef = useRef(false);
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
  const contaAvisos = useRef(0);
  const avisar = (texto: string, extra?: Partial<AvisoDaTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });

  const { data: cfgPermissoes } = useQuery({
    queryKey: ['equipe-permissoes', empresaAtiva?.id],
    enabled: !!empresaAtiva?.id && veSeloExcecoes && podeGerenciarEquipe,
    staleTime: 1000 * 60,
    queryFn: () => carregarConfigPermissoes(supabase, empresaAtiva!.id).catch(() => configVazia()),
  });

  const onRefresh = useCallback(() => refetch(), [refetch]);

  if (permissoesCarregadas && !podeGerenciarEquipe) {
    return <AvisoTela titulo="Equipe" icone={Shield} texto="Sem permissão para gerenciar a equipe" voltar={() => router.back()} />;
  }

  const empresaId = empresaAtiva?.id;
  const meuRole = isOwner ? 'owner' : (roleAtivo ?? 'profissional');
  const ativas = membros.filter((m) => m.ativo);
  const desativadas = membros.filter((m) => !m.ativo);
  // Buscar procura em todo mundo: quem está desativada também aparece.
  const termo = busca.trim();
  const base = termo ? membros : situacao === 'desativadas' && desativadas.length > 0 ? desativadas : ativas;
  const membrosVisiveis = filtrarPorBusca(base, busca, (m) => [m.user?.nome, m.user?.email, rotuloPapelEquipe(m.role)]);
  const mesChave = chaveMesBRT(new Date());
  const mesNome  = rotuloMesAno(mesChave);
  // Sem permissões ou empresa ainda: só carregamento — nunca zeros, "Nenhuma profissional" nem o botão de adicionar.
  const carregando = !permissoesCarregadas || !empresaAtiva || isLoading;
  // Em erro sem dados: só o banner — nunca "nenhuma profissional" com zeros.
  const semDados = isError && membros.length === 0;
  // user_id → nome, para as frases do histórico (o banco só devolve nome de quem é colega).
  const nomesEquipe: Record<string, string> = {};
  for (const m of membros) if (m.user?.nome) nomesEquipe[m.user_id] = m.user.nome;
  const verConvitesEHistorico = !!empresaId && (podeGerenciarEquipe || isOwner);
  const erroCarga = isError ? (error instanceof Error ? error.message : 'Não foi possível carregar a equipe.') : '';
  const aberta = abertoId ? membros.find((m) => m.id === abertoId) : undefined;
  const excecoesDe = (m: MembroEquipe) => (veSeloExcecoes && cfgPermissoes && m.role !== 'owner' ? contarExcecoes(cfgPermissoes, m.user_id, m.role) : 0);
  const convidar = () => router.push('/(empresa)/convidar-profissional' as any);

  /** Recarrega a equipe (aguardável) e invalida profissionais e os números financeiros. */
  function invalidarTudo() {
    qc.invalidateQueries({ queryKey: ['profissionais'] });
    invalidarFinanceiro(qc);
    return qc.invalidateQueries({ queryKey: ['equipe'] });
  }

  async function gravarAtivo(m: MembroEquipe, ativo: boolean) {
    if (!empresaId) return;
    try {
      await alterarAtivo(supabase, empresaId, m.id, ativo);
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível salvar.', { erro: true });
      return;
    }
    avisar(`${primeiroNome(m.user.nome)} foi ${ativo ? 'reativada' : 'desativada'}.`);
    invalidarTudo();
  }

  function toggleAtivo(m: MembroEquipe) {
    if (!m.ativo) { gravarAtivo(m, true); return; }
    Alert.alert(
      'Desativar profissional',
      `"${m.user.nome}" não aparecerá em novos agendamentos. Esta ação pode ser desfeita reativando o perfil.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Desativar', style: 'destructive', onPress: () => { gravarAtivo(m, false); } },
      ],
    );
  }

  async function trocarPapel(m: MembroEquipe) {
    if (!empresaId || m.role === 'owner') return;
    const novoRole = m.role === 'gestor' ? 'profissional' : 'gestor';
    try {
      await alterarPapel(supabase, empresaId, m.id, novoRole);
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível trocar o papel.', { erro: true });
      return;
    }
    avisar(`${primeiroNome(m.user.nome)} agora é ${novoRole === 'gestor' ? 'gestora' : 'profissional'}.`);
    invalidarTudo();
  }

  function confirmarPapel(m: MembroEquipe) {
    const rebaixa = m.role === 'gestor';
    Alert.alert(
      rebaixa ? 'Rebaixar para profissional' : 'Promover a gestora',
      `${m.user.nome} passa a ver e fazer o que o papel ${rebaixa ? 'Profissional' : 'Gestora'} permite. Você pode ajustar em Configurações, Permissões.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: rebaixa ? 'Rebaixar' : 'Promover', onPress: () => { void trocarPapel(m); } },
      ],
    );
  }

  /** Pagar = só as pendentes do MÊS ATUAL (decisão do dono); as anteriores ficam para a tela Comissões. Sem otimismo. */
  async function pagarDoMes(m: MembroEquipe) {
    if (!empresaId || pagandoRef.current || m.ids_pendentes_mes.length === 0) return;
    pagandoRef.current = true;
    setPagandoId(m.id);
    try {
      const r = await pagarComissoes(supabase, empresaId, m.ids_pendentes_mes);
      if (r.naoConfirmados.length > 0) {
        avisar(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL, { erro: true });
      } else avisar(`Comissão de ${primeiroNome(m.user.nome)} registrada como paga.`);
      await invalidarTudo();
    } finally {
      pagandoRef.current = false;
      setPagandoId(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Equipe"
            apoio={carregando || isError ? mesNome : `${mesNome}, ${ativas.length} ${ativas.length === 1 ? 'pessoa ativa' : 'pessoas ativas'}`}
            acoesTopo={
              <BotaoExportar
                redondo
                disabled={carregando || isError}
                definicao={definicaoEquipe(mesChave)}
                getLinhas={() => membros.map((m) => {
                  const v = numerosVisiveis(user?.id, m.user_id, pode);
                  return { nome: m.user.nome, telefone: m.user.telefone ?? null, percentual: m.percentual_comissao,
                    atendimentosMes: v.producao ? m.atendimentos_mes : null, totalMes: v.producao ? m.total_mes : null, ativo: m.ativo };
                })}
              />
            }>
            <BarraBusca valor={busca} onChange={setBusca} placeholder="Nome ou papel" style={{ flex: 1 }} />
            {!carregando && <BotaoCriar rotulo="Convidar" onPress={convidar} />}
          </CabecalhoTela>
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {!!erroCarga && (
            <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}><Erro texto={erroCarga} aoTentar={() => refetch()} /></Painel>
          )}

          {!carregando && desativadas.length > 0 && !termo && (
            <Filtros style={{ marginHorizontal: -16 }} ativo={situacao} onChange={(k) => setSituacao(k as typeof situacao)}
              itens={[{ key: 'ativas', label: 'Ativas', n: ativas.length }, { key: 'desativadas', label: 'Desativadas', n: desativadas.length }]} />
          )}

          {carregando ? <View style={{ marginHorizontal: -16 }}><SkLista linhas={4} /></View> : !semDados && (
            <Painel>
              {membrosVisiveis.length > 0 ? membrosVisiveis.map((m, i) => (
                <LinhaPessoa key={m.id} membro={m} primeira={i === 0} visiveis={numerosVisiveis(user?.id, m.user_id, pode)} excecoes={excecoesDe(m)}
                  hoje={porPessoa ? (porPessoa[m.user_id] ?? { n: 0, minutos: 0 }) : null} onAbrir={() => setAbertoId(m.id)} />
              )) : termo ? (
                <Vazio icone={SearchX} titulo={`Nenhuma profissional encontrada para “${termo}”`} texto="Confira o nome ou procure pelo e-mail." />
              ) : (
                <Vazio icone={UserPlus} titulo="Nenhuma profissional na equipe ainda" texto="Cada pessoa entra com o próprio login e vê só o que o papel dela permite."
                  acao={<Botao cheio texto="Convidar a primeira profissional" onPress={convidar} />} />
              )}
            </Painel>
          )}

          {/* Convites e histórico (migration 092; somem sem ela) */}
          {verConvitesEHistorico && !carregando && !termo && <ConvitesPendentesSecao empresaId={empresaId!} isOwner={isOwner} />}
          {verConvitesEHistorico && !carregando && !termo && <HistoricoEquipeSecao empresaId={empresaId!} nomes={nomesEquipe} />}
          {/* Últimos acessos (migration 113; permissão extra) */}
          {!!empresaId && !carregando && !termo && pode('equipe.ver_acessos') && <UltimosAcessos empresaId={empresaId} />}
        </View>
      </ScrollView>

      {aberta && (
        <PessoaGaveta key={aberta.id} membro={aberta} mes={mesNome}
          visiveis={numerosVisiveis(user?.id, aberta.user_id, pode)}
          veSelo={veSeloExcecoes}
          excecoes={excecoesDe(aberta)}
          rotulosExcecoes={cfgPermissoes ? rotulosExcecoes(cfgPermissoes, aberta.user_id, aberta.role) : []}
          podeAlterarRole={podeAtribuirRole(meuRole, 'gestor') && aberta.role !== 'owner' && aberta.user_id !== user?.id}
          podeGerenciar={podeGerenciarMembro({ isOwner, userId: user?.id ?? '' }, podeGerenciarEquipe, { role: aberta.role, userId: aberta.user_id })}
          podePagar={podePagar} pagando={pagandoId === aberta.id}
          onFechar={() => setAbertoId(null)} onToggle={() => toggleAtivo(aberta)} onPagar={() => pagarDoMes(aberta)} onAlterarRole={() => confirmarPapel(aberta)} />
      )}
      <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </View>
  );
}

export default comTemaDoUsuario(Equipe);
