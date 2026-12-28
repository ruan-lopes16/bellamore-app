/**
 * @file pacotes.tsx
 * Pacotes no app — a mesma tela do web (web/app/(app)/pacotes/page.tsx).
 *
 * ## Abas
 * - Catálogo  : pacotes (Com sessões ou Combo, ∞ por serviço, validade livre ou sem validade) e "Vender"
 * - Vendidos  : filtros Todos, Ativos, Concluídos, Expirados e A cobrar; sessões; excluir venda
 * - Relatório : utilização por pacote (calcularRelatorioUtilizacao), com exportação
 *
 * ## Regras (shared)
 * - saldo e status: saldoSessoes / statusPacoteCliente (hooks/usePacotes.ts), último dia de validade vale
 * - venda: VenderPacoteSheet → venderPacote ("Cobrar agora" ou "Cobrar na comanda", migration 096)
 * - excluir venda: excluirPacoteCliente (sem a 096: caminho antigo, com linhas conferidas)
 * - permissões: cadastrar = pacotes.gerenciar; vender e excluir venda = pacotes.vender
 */
import { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput,
  Alert, Switch, RefreshControl, Modal, } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Edit3, Trash2, X, CalendarPlus, ChevronDown } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import {
  usePacotes, usePacotesVendidos, usePacotesRelatorio,
  type PacoteCatalogo, type PacoteVendido,
} from '@/hooks/usePacotes';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo, AbasFaixa } from '@/components/CabecalhoTela';
import { VenderPacoteSheet } from '@/components/pacotes/VenderPacoteSheet';
import { definicaoPacotesCatalogo, definicaoPacotesVendidos, definicaoPacotesUtilizacao } from '@shared/exportacao/pacotes';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import {
  rotuloValidade, totalSessoes, podeExcluirPacoteVendido, resumoSaldoPacote, filtrarVendidos, rotuloStatusVendido, estaACobrar, textoExcluirVendido,
  MSG_SESSOES_USADAS, MSG_EXCLUSAO_SEM_096, TITULO_EXCLUIR_VENDIDO, type FiltroVendidos,
  TITULO_EXCLUIR_SESSAO, textoExcluirSessao, textoVendidosVazio,
} from '@shared/pacotes';
import {
  excluirPacoteCliente, excluirVendaPacotes, MSG_VENDA_VARIOS_PACOTES, ErroPacote, SemMigration096, MSG_VENDIDO_A_COBRAR, tituloSucessoVendaPacote,
} from '@shared/pacotes-venda';
import {
  desfazerVinculoPacote, erroEscritaPacoteUso, marcarComboUtilizado, pacotesDaMesmaVenda,
} from '@shared/pacotes-consultas';
import { acoesPacoteVendido, atendimentosVinculaveis } from '@shared/permissoes';
import { type Paleta, useTema, comTemaDoUsuario, BarraDeStatus } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { Sk } from '@/components/Esqueleto';
import { SkLista, SkChips, SkNumeros } from '@/components/Esqueleto';

// ── Constantes ────────────────────────────────────────────────


const vstatus = (C: Paleta): Record<string, { label: string; bg: string; color: string }> => ({
  ativo:     { label: 'Ativo',     bg: C.greenSoft,   color: C.greenTexto   },
  concluido: { label: 'Concluído', bg: C.primarySoft, color: C.text3        },
  expirado:  { label: 'Expirado',  bg: C.redSoft,     color: C.rose         },
  cancelado: { label: 'Cancelado', bg: C.bg,          color: C.text3   },
});

// ── Helpers ──────────────────────────────────────────────────

function fmtData(d: string | null) {
  if (!d) return 'Sem validade';
  try { return format(parseISO(d), 'dd/MM/yyyy'); } catch { return '—'; }
}
function mascaraData(v: string) {
  const n = v.replace(/\D/g, '').slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}
function dataParaBanco(v: string): string | null {
  const p = v.split('/');
  if (p.length !== 3 || p[2].length !== 4) return null;
  return `${p[2]}-${p[1]}-${p[0]}`;
}
function hojeMascara() {
  return format(new Date(), 'dd/MM/yyyy');
}

const inputSt = (C: Paleta) => ({
  backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10,
  paddingHorizontal: 12, height: 42, fontFamily: 'PlusJakartaSans_500Medium' as const,
  fontSize: 14, color: C.text,
});

// ── Linha de pacote do catálogo (redesign Fichário, 2026-12) ─
// Nome, sessões e validade; preço à direita. Tocar abre Vender, Editar e Ativar/Desativar.

function LinhaPacote({ pacote, primeira, aberto, podeGerenciar, podeVender, onAbrir, onToggle, onEdit, onVender }: {
  pacote: PacoteCatalogo;
  primeira: boolean;
  aberto: boolean;
  podeGerenciar: boolean;
  podeVender: boolean;
  onAbrir: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onVender: () => void;
}) {
  const { C } = useTema();
  const combo = !pacote.controla_sessoes;
  const total = totalSessoes(pacote.servicos);
  const sessoes = combo
    ? `Combo · ${pacote.servicos.length} ${pacote.servicos.length === 1 ? 'serviço' : 'serviços'}`
    : total == null ? 'Sessões ilimitadas' : `${total} ${total === 1 ? 'sessão' : 'sessões'}`;
  const botao = (rotulo: string, onPress: () => void, cor: string, cheio = false) => (
    <TouchableOpacity onPress={onPress} accessibilityLabel={`${rotulo} ${pacote.nome}`}
      style={{ flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
        borderColor: cheio ? C.primary : C.border, backgroundColor: cheio ? C.primary : C.surface }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: cheio ? '#fff' : cor }}>{rotulo}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={{ borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg }}>
      <TouchableOpacity onPress={onAbrir} activeOpacity={0.7} accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, opacity: pacote.ativo ? 1 : 0.55 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
            {pacote.nome}{pacote.ativo ? '' : ' · Inativo'}
          </Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
            {sessoes} · {rotuloValidade(pacote.validade_dias)}
          </Text>
        </View>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{formatarMoeda(pacote.preco)}</Text>
        <ChevronDown size={15} color={C.text4} strokeWidth={2} style={{ transform: [{ rotate: aberto ? '180deg' : '0deg' }] }} />
      </TouchableOpacity>
      {aberto && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 8 }}>
          {pacote.servicos.length > 0 && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
              {pacote.servicos.map((s) => `${s.nome} ${s.quantidade ?? '∞'}×`).join(' · ')}
            </Text>
          )}
          {podeVender && pacote.ativo && pacote.servicos.length > 0 && (
            <View style={{ flexDirection: 'row' }}>{botao('Vender', onVender, '#fff', true)}</View>
          )}
          {podeGerenciar && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {botao('Editar pacote', onEdit, C.text2)}
              {botao(pacote.ativo ? 'Desativar' : 'Ativar', onToggle, C.text2)}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

// ── Linha de pacote vendido ──────────────────────────────────
// Cliente, pacote e validade; sessões e situação à direita. Tocar abre valor e ações.

function LinhaVendido({ v, primeira, aberto, podeExcluir, podeMarcarCombo, onAbrir, onGerenciar, onExcluir, onMarcarUtilizado }: {
  v: PacoteVendido;
  primeira: boolean;
  aberto: boolean;
  podeExcluir: boolean;
  podeMarcarCombo: boolean;
  onAbrir: () => void;
  onGerenciar: () => void;
  onExcluir: () => void;
  onMarcarUtilizado: () => void;
}) {
  const { C } = useTema();
  const VSTATUS = vstatus(C);
  const st = VSTATUS[v.statusExibido] ?? VSTATUS.cancelado;
  const aCobrar = estaACobrar(v);
  const sessoes = !v.pacote.controla_sessoes ? 'Combo' : `${v.usadas}/${v.total_sessoes === null ? '∞' : v.total_sessoes}`;
  const botao = (rotulo: string, onPress: () => void, cor: string) => (
    <TouchableOpacity onPress={onPress} accessibilityLabel={`${rotulo} — ${v.cliente.nome}`}
      style={{ flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: cor }}>{rotulo}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={{ borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg }}>
      <TouchableOpacity onPress={onAbrir} activeOpacity={0.7} accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{v.cliente.nome}</Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
            {v.pacote.nome} · até {fmtData(v.data_validade)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{sessoes}</Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: aCobrar ? C.rose : st.color }}>{aCobrar ? 'A cobrar' : st.label}</Text>
        </View>
        <ChevronDown size={15} color={C.text4} strokeWidth={2} style={{ transform: [{ rotate: aberto ? '180deg' : '0deg' }] }} />
      </TouchableOpacity>
      {aberto && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 8 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
            {aCobrar ? 'Valor a cobrar' : 'Valor pago'}: <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', color: C.text }}>{v.valor_pago != null ? formatarMoeda(v.valor_pago) : '—'}</Text>
            {v.pacote.controla_sessoes && v.statusExibido === 'ativo' ? ` · ${resumoSaldoPacote(v.pacote.servicos, v.usadas).texto}` : ''}
          </Text>
          {v.observacao ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, fontStyle: 'italic' }}>"{v.observacao}"</Text>
          ) : null}
          {v.pacote.controla_sessoes ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text4 }}>Sessões entram sozinhas ao concluir agendamentos.</Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {v.pacote.controla_sessoes
              ? botao('Gerenciar sessões', onGerenciar, C.text2)
              : v.statusExibido === 'ativo' && podeMarcarCombo ? botao('Marcar como utilizado', onMarcarUtilizado, C.greenTexto) : null}
            {podeExcluir && botao('Excluir', onExcluir, C.rose)}
          </View>
        </View>
      )}
    </View>
  );
}

// ── Modal: gerenciar sessões de um pacote vendido ───────────

type UsoRow = {
  id: string;
  servico_id: string | null;
  agendamento_id: string | null;
  observacao: string | null;
  created_at: string;
  servico?: { nome: string } | null;
};
type AgConcluido = {
  id: string;
  data_hora_inicio: string;
  servico_id: string | null;
  profissional_id: string | null;
  /** Pacote a que o atendimento já estava ligado (ex.: combo); o desfazer volta a ele. */
  pacote_cliente_id: string | null;
  servico?: { nome: string } | null;
};

function SessoesModal({ pc, empresaId, podeLancarAvulsa, vincularDeOutras, onClose, onChanged }: {
  pc: PacoteVendido;
  empresaId: string;
  /** Sessão sem atendimento só com "pacotes.vender" (acoesPacoteVendido, igual à RLS da 093). */
  podeLancarAvulsa: boolean;
  /** Sem "agenda.gerenciar_outras" só os atendimentos da própria pessoa podem ser vinculados. */
  vincularDeOutras: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore(s => s.user?.id ?? null);
  const servicosPac = pc.pacote.servicos;
  const servUnicoId = servicosPac.length === 1 ? servicosPac[0].servico_id : '';
  const multi = servicosPac.length > 1;

  const [sessoes, setSessoes] = useState<UsoRow[]>([]);
  const [candidatos, setCandidatos] = useState<AgConcluido[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);

  // adicionar avulsa
  const [addOpen, setAddOpen] = useState(false);
  const [novoServ, setNovoServ] = useState(servUnicoId);
  const [novaData, setNovaData] = useState(hojeMascara());
  const [novaObs, setNovaObs] = useState('');

  // vincular atendimento
  const [vincOpen, setVincOpen] = useState(false);
  const [vincAg, setVincAg] = useState('');

  // edição de sessão
  const [editId, setEditId] = useState<string | null>(null);
  const [edServ, setEdServ] = useState('');
  const [edData, setEdData] = useState('');
  const [edObs, setEdObs] = useState('');

  async function carregar() {
    setLoading(true); setErro('');
    const [rUso, rAg] = await Promise.all([
      supabase.from('pacote_uso')
        .select('id, servico_id, agendamento_id, observacao, created_at, servico:servicos(nome)')
        .eq('pacote_cliente_id', pc.id).order('created_at', { ascending: false }),
      supabase.from('agendamentos')
        // pacote_cliente_id: o desfazer do vínculo volta ao valor anterior (atendimento de combo segue no combo).
        .select('id, data_hora_inicio, servico_id, pacote_cliente_id, profissional_id, servico:servicos(nome)')
        .eq('empresa_id', empresaId).eq('cliente_id', pc.cliente.id).eq('status', 'concluido')
        .order('data_hora_inicio', { ascending: false }).limit(100),
    ]);
    if (rUso.error || rAg.error) {
      setErro(mensagemErroBanco(rUso.error ?? rAg.error, 'carregar as sessões'));
      setLoading(false);
      return;
    }
    const ags = (rAg.data ?? []) as unknown as AgConcluido[];
    // Só os candidatos deste cliente: atendimento que já lançou sessão em qualquer pacote fica de fora.
    const rLink = ags.length > 0
      ? await supabase.from('pacote_uso').select('agendamento_id')
        .eq('empresa_id', empresaId).in('agendamento_id', ags.map((a) => a.id))
      : { data: [], error: null };
    if (rLink.error) { setErro(mensagemErroBanco(rLink.error, 'carregar os atendimentos')); setLoading(false); return; }
    setSessoes((rUso.data ?? []) as unknown as UsoRow[]);
    const linkados = new Set(((rLink.data ?? []) as { agendamento_id: string }[]).map((x) => x.agendamento_id));
    setCandidatos(atendimentosVinculaveis(ags.filter((a) => !linkados.has(a.id)), userId, vincularDeOutras));
    setLoading(false);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, []);

  const refresh = async () => { await carregar(); onChanged(); };

  async function addAvulsa() {
    if (multi && !novoServ) { setErro('Escolha o serviço da sessão.'); return; }
    const iso = dataParaBanco(novaData);
    if (!iso) { setErro('Data inválida. Use DD/MM/AAAA.'); return; }
    setBusy(true); setErro('');
    const rAvulsa = await supabase.from('pacote_uso').insert({
      empresa_id: empresaId,
      pacote_cliente_id: pc.id,
      servico_id: novoServ || servUnicoId || null,
      observacao: novaObs.trim() || null,
      created_at: `${iso}T12:00:00`,
    }).select('id');
    setBusy(false);
    const falhaAvulsa = erroEscritaPacoteUso(rAvulsa, 'lançar a sessão');
    if (falhaAvulsa) { setErro(falhaAvulsa); return; }
    setAddOpen(false); setNovaObs(''); setNovoServ(servUnicoId); setNovaData(hojeMascara());
    refresh();
  }

  async function vincularAtendimento() {
    if (!vincAg) { setErro('Escolha o atendimento.'); return; }
    const ag = candidatos.find((a) => a.id === vincAg);
    if (!ag) return;
    setBusy(true); setErro('');
    // 1º o vínculo no atendimento, com .select: a policy de UPDATE de agendamentos só deixa a
    // própria agenda (ou a de outra com "agenda.gerenciar_outras"). Antes o UPDATE vinha depois
    // e sem conferência: a sessão era lançada e o atendimento seguia contando como faturamento.
    const { data: vinculados, error: e0 } = await supabase.from('agendamentos')
      .update({ pacote_cliente_id: pc.id }).eq('id', ag.id).eq('empresa_id', empresaId).select('id');
    if (e0) { setBusy(false); setErro(mensagemErroBanco(e0, 'alterar o atendimento')); return; }
    if (!vinculados || vinculados.length === 0) { setBusy(false); setErro('Você não tem permissão para alterar este atendimento.'); return; }
    const rSessao = await supabase.from('pacote_uso').insert({
      empresa_id:        empresaId,
      pacote_cliente_id: pc.id,
      servico_id:        ag.servico_id,
      agendamento_id:    ag.id,
      created_at:        ag.data_hora_inicio,
    }).select('id');
    const falhaSessao = erroEscritaPacoteUso(rSessao, 'lançar a sessão');
    if (falhaSessao) {
      // Desfaz o vínculo voltando ao pacote ANTERIOR (null tiraria um atendimento de combo do combo e o
      // faria contar como faturamento); se nem o desfazer passar, avisa para conferir o atendimento.
      const falhaDesfazer = await desfazerVinculoPacote(supabase, empresaId, ag.id, ag.pacote_cliente_id ?? null);
      setBusy(false); setErro(falhaDesfazer ?? falhaSessao);
      return;
    }
    setBusy(false); setVincOpen(false); setVincAg('');
    refresh();
  }

  function abrirEdicao(s: UsoRow) {
    setErro('');
    setEditId(s.id);
    setEdServ(s.servico_id ?? '');
    setEdData(format(parseISO(s.created_at), 'dd/MM/yyyy'));
    setEdObs(s.observacao ?? '');
  }
  async function salvarEdicao() {
    if (!editId) return;
    const iso = dataParaBanco(edData);
    if (!iso) { setErro('Data inválida. Use DD/MM/AAAA.'); return; }
    setBusy(true); setErro('');
    const rEdicao = await supabase.from('pacote_uso').update({
      servico_id: edServ || null,
      observacao: edObs.trim() || null,
      created_at: `${iso}T12:00:00`,
    }).eq('id', editId).select('id');
    setBusy(false);
    const falhaEdicao = erroEscritaPacoteUso(rEdicao, 'editar a sessão');
    if (falhaEdicao) { setErro(falhaEdicao); return; }
    setEditId(null);
    refresh();
  }
  function excluirSessao(id: string, vinculadaAAtendimento: boolean) {
    Alert.alert(
      TITULO_EXCLUIR_SESSAO,
      textoExcluirSessao(!!vinculadaAAtendimento),
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir', style: 'destructive', onPress: async () => {
            setBusy(true); setErro('');
            const rExclusao = await supabase.from('pacote_uso').delete().eq('id', id).select('id');
            setBusy(false);
            const falhaExclusao = erroEscritaPacoteUso(rExclusao, 'excluir a sessão');
            if (falhaExclusao) { setErro(falhaExclusao); return; }
            refresh();
          },
        },
      ],
    );
  }

  const total = pc.total_sessoes;
  const usadas = sessoes.length;
  const esgotado = total != null && usadas >= total;

  function ServChips({ value, onChange }: { value: string; onChange: (id: string) => void }) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {servicosPac.map((s) => {
          const ativo = value === s.servico_id;
          return (
            <TouchableOpacity
              key={s.servico_id}
              onPress={() => onChange(s.servico_id)}
              style={{
                paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1,
                borderColor: ativo ? C.primaryTexto : C.border, backgroundColor: ativo ? C.primary : C.surface,
              }}
            >
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: ativo ? '#fff' : C.text2 }}>
                {s.nome}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <View style={{
          backgroundColor: C.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16,
          maxHeight: '92%', paddingBottom: insets.bottom + 8,
        }}>
          {/* Header */}
          <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            padding: 18, borderBottomWidth: 1, borderBottomColor: C.border,
          }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: C.text }}>Sessões</Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3, marginTop: 2 }}>
                {pc.cliente.nome} · {pc.pacote.nome}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
              <X size={20} color={C.text3} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
            {/* Resumo */}
            <View style={{
              backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border,
              padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Usadas</Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 17, color: C.text }}>
                {usadas}{total != null ? ` / ${total}` : ' (ilimitado)'}
              </Text>
            </View>

            {/* Lista de sessões */}
            {loading ? (
              <View style={{ gap: 6, marginVertical: 8 }}>{[1, 2, 3].map(i => <Sk key={i} h={40} r={8} />)}</View>
            ) : sessoes.length === 0 ? (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text4, textAlign: 'center', paddingVertical: 4 }}>
                Nenhuma sessão registrada.
              </Text>
            ) : (
              sessoes.map((s) => editId === s.id ? (
                <View key={s.id} style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.primaryTexto, padding: 12, gap: 8 }}>
                  {multi && <ServChips value={edServ} onChange={setEdServ} />}
                  <TextInput value={edData} onChangeText={(v) => setEdData(mascaraData(v))} keyboardType="numeric" placeholder="DD/MM/AAAA" placeholderTextColor={C.text4} style={inputSt(C)} />
                  <TextInput value={edObs} onChangeText={setEdObs} placeholder="Observação" placeholderTextColor={C.text4} style={inputSt(C)} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => setEditId(null)} style={{ flex: 1, height: 36, borderRadius: 9, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text2 }}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={salvarEdicao} disabled={busy} style={{ flex: 1, height: 36, borderRadius: 9, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: '#fff' }}>Salvar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View key={s.id} style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>
                      {s.servico?.nome ?? 'Sem serviço'}
                    </Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text4, marginTop: 1 }}>
                      {format(parseISO(s.created_at), 'dd/MM/yyyy')}
                      {' · '}{s.agendamento_id ? 'via agendamento' : 'avulsa'}
                      {s.observacao ? ` · ${s.observacao}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => abrirEdicao(s)} style={{ width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                    <Edit3 size={14} color={C.text3} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => excluirSessao(s.id, !!s.agendamento_id)} disabled={busy} style={{ width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                    <Trash2 size={14} color={C.text3} />
                  </TouchableOpacity>
                </View>
              ))
            )}

            {erro ? <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.redTexto }}>{erro}</Text> : null}

            {/* Adicionar avulsa */}
            {addOpen ? (
              <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 12, gap: 8 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text2 }}>Nova sessão avulsa</Text>
                {multi && <ServChips value={novoServ} onChange={setNovoServ} />}
                <TextInput value={novaData} onChangeText={(v) => setNovaData(mascaraData(v))} keyboardType="numeric" placeholder="DD/MM/AAAA" placeholderTextColor={C.text4} style={inputSt(C)} />
                <TextInput value={novaObs} onChangeText={setNovaObs} placeholder="Observação (opcional)" placeholderTextColor={C.text4} style={inputSt(C)} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity onPress={() => setAddOpen(false)} style={{ flex: 1, height: 36, borderRadius: 9, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text2 }}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={addAvulsa} disabled={busy} style={{ flex: 1, height: 36, borderRadius: 9, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: '#fff' }}>Adicionar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : podeLancarAvulsa && (
              <TouchableOpacity
                onPress={() => { setErro(''); setAddOpen(true); setVincOpen(false); setEditId(null); }}
                style={{ height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
              >
                <Plus size={14} color={C.text3} />
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text3 }}>
                  Sessão avulsa{esgotado ? ' (pacote já esgotado)' : ''}
                </Text>
              </TouchableOpacity>
            )}

            {/* Vincular atendimento já realizado */}
            {vincOpen ? (
              <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 12, gap: 8 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text2 }}>Vincular atendimento concluído</Text>
                {candidatos.length === 0 ? (
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
                    Nenhum atendimento concluído do cliente sem vínculo.
                  </Text>
                ) : (
                  <View style={{ gap: 6, maxHeight: 220 }}>
                    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 220 }}>
                      {candidatos.map((a) => {
                        const ativo = vincAg === a.id;
                        return (
                          <TouchableOpacity
                            key={a.id}
                            onPress={() => setVincAg(ativo ? '' : a.id)}
                            style={{
                              padding: 10, borderRadius: 9, borderWidth: 1, marginBottom: 6,
                              borderColor: ativo ? C.primaryTexto : C.border,
                              backgroundColor: ativo ? C.primarySoft : C.bg,
                            }}
                          >
                            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text }}>
                              {a.servico?.nome ?? 'Serviço'}
                            </Text>
                            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text4, marginTop: 1 }}>
                              {format(parseISO(a.data_hora_inicio), 'dd/MM/yyyy')}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity onPress={() => { setVincOpen(false); setVincAg(''); }} style={{ flex: 1, height: 36, borderRadius: 9, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text2 }}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={vincularAtendimento}
                    disabled={busy || candidatos.length === 0 || !vincAg}
                    style={{ flex: 1, height: 36, borderRadius: 9, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: (busy || candidatos.length === 0 || !vincAg) ? 0.5 : 1 }}
                  >
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: '#fff' }}>Vincular</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => { setErro(''); setVincOpen(true); setAddOpen(false); setEditId(null); }}
                style={{ height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
              >
                <CalendarPlus size={14} color={C.text3} />
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text3 }}>Vincular atendimento já realizado</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Tela principal ────────────────────────────────────────────

function Pacotes() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva } = useAuthStore();
  const { pode, isOwner, papel } = usePermissoes();
  const { disponivel: temObs } = useModelosObs();
  const empresaId = empresaAtiva?.id;
  const podeGerenciarCatalogo = pode('pacotes.gerenciar');
  const podeVender = pode('pacotes.vender');
  // Pacote vendido (excluir, combo, sessões): regra única de shared, igual à RLS (093/096).
  // B11: "Excluir" também para gestora/dona (o banco aceita `pacotes.vender` OU gestora/dona, 100).
  const acoesVendido = { ...acoesPacoteVendido(pode), excluir: podeExcluirPacoteVendido(podeVender, isOwner ? 'owner' : papel) };
  const qc = useQueryClient();

  // Aba pedida pela tela de Serviços (?aba=vendidos|relatorio): Serviços e pacotes são uma tela só.
  const { aba: abaPedida } = useLocalSearchParams<{ aba?: string }>();
  const [aba, setAba] = useState<'catalogo' | 'vendidos' | 'relatorio'>(
    abaPedida === 'vendidos' || abaPedida === 'relatorio' ? abaPedida : 'catalogo');
  const [filtro, setFiltro] = useState<FiltroVendidos>('todos');
  const [busca, setBusca] = useState('');
  // Linha aberta (pacote do catálogo ou vendido) com as ações.
  const [abertoId, setAbertoId] = useState<string | null>(null);
  // Catálogo: Todos, só pacotes (controlam sessões) ou só combos.
  const [tipoCat, setTipoCat] = useState<'todos' | 'pacote' | 'combo'>('todos');
  const [modalSessao, setModalSessao] = useState<PacoteVendido | null>(null);
  const [vendendo, setVendendo] = useState<PacoteCatalogo | null>(null);

  const catalogo = usePacotes();
  const vend = usePacotesVendidos();
  // Relatório: carga própria (sabe se a 096 existe), só com a aba aberta.
  const rel = usePacotesRelatorio(aba === 'relatorio');
  const pacotes = catalogo.data ?? [];
  const vendidos = vend.data ?? [];
  const onRefresh = useCallback(() => { catalogo.refetch(); vend.refetch(); if (aba === 'relatorio') rel.refetch(); }, [catalogo, vend, rel, aba]);

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) return null;

  // Busca (Catálogo: pacote ou serviço · Vendidos: cliente ou pacote), igual ao web.
  const doTipo = (p: PacoteCatalogo, t: 'todos' | 'pacote' | 'combo') =>
    t === 'todos' || (t === 'combo' ? !p.controla_sessoes : p.controla_sessoes);
  const pacotesBusca = filtrarPorBusca(pacotes.filter((p) => doTipo(p, tipoCat)), busca, (p) => [p.nome, ...p.servicos.map((s) => s.nome)]);
  const ativos   = pacotesBusca.filter((p) => p.ativo);
  const inativos = pacotesBusca.filter((p) => !p.ativo);
  const conta = (f: FiltroVendidos) => filtrarVendidos(vendidos, f).length;
  const vendidosFiltrados = filtrarPorBusca(filtrarVendidos(vendidos, filtro), busca, (v) => [v.cliente.nome, v.pacote.nome]);
  const buscando = busca.trim().length > 0;
  const relatorio = rel.data;
  // Número só com a carga certa: carregando ou com erro mostra '—', nunca zero.
  const num = (ok: boolean, n: number) => (ok ? String(n) : '—');
  const invalidarVendidos = () => qc.invalidateQueries({ queryKey: ['pacotes-vendidos'] });

  async function togglePacote(p: PacoteCatalogo) {
    if (!empresaId) return;
    const { data: alterados, error } = await supabase
      .from('pacotes')
      .update({ ativo: !p.ativo })
      .eq('id', p.id).eq('empresa_id', empresaId)
      .select('id');
    if (error || !alterados || alterados.length === 0) {
      Alert.alert('Não foi possível alterar', mensagemErroBanco(error ?? { code: '42501' }, 'alterar o pacote'));
      return;
    }
    qc.invalidateQueries({ queryKey: ['pacotes'] });
  }

  function excluirVenda(v: PacoteVendido) {
    if (!empresaId) return;
    if (v.usadas > 0) { Alert.alert('Não foi possível excluir', MSG_SESSOES_USADAS); return; }
    // Venda com vários pacotes (mesmo venda_id) só sai inteira: a confirmação explica e exclui a venda toda.
    const naVenda = pacotesDaMesmaVenda(vendidos, v);
    // Com comanda_id segue o fluxo de um pacote (o banco recusa com a mensagem de comanda).
    const vendaInteira = naVenda > 1 && !!v.venda_id && !v.comanda_id;
    Alert.alert(
      TITULO_EXCLUIR_VENDIDO,
      vendaInteira
        ? MSG_VENDA_VARIOS_PACOTES(naVenda)
        : textoExcluirVendido({ pacote: v.pacote.nome, cliente: v.cliente.nome, aCobrar: estaACobrar(v) }),
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: vendaInteira ? 'Excluir a venda inteira' : 'Excluir', style: 'destructive', onPress: async () => {
            let falha: string | null = null;
            try {
              if (vendaInteira) await excluirVendaPacotes(supabase, empresaId, v.venda_id!);
              else await excluirPacoteCliente(supabase, empresaId, v.id);
            } catch (e) {
              // Sem a 096 a exclusão fica indisponível: o caminho antigo deixava a venda no faturamento.
              if (e instanceof SemMigration096) falha = MSG_EXCLUSAO_SEM_096;
              else falha = e instanceof ErroPacote ? e.message : mensagemErroBanco(null, 'excluir o pacote vendido');
            }
            invalidarVendidos();
            invalidarFinanceiro(qc);
            if (falha) Alert.alert('Não foi possível excluir', falha);
          },
        },
      ],
    );
  }

  async function marcarCombo(pcId: string) {
    if (!empresaId) return;
    const falha = await marcarComboUtilizado(supabase, empresaId, pcId);
    if (falha) { Alert.alert('Não foi possível marcar', falha); return; }
    invalidarVendidos();
  }

  function Aviso({ texto, onTentar }: { texto: string; onTentar: () => void }) {
    return (
      <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: C.redSoft, borderRadius: 10, padding: 14, gap: 8 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>{texto}</Text>
        <TouchableOpacity onPress={onTentar} style={{ alignSelf: 'flex-start', backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: '#fff' }}>Tentar de novo</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const erroCatalogo = catalogo.isError ? mensagemErroBanco(catalogo.error as { code?: string; message?: string }, 'carregar o catálogo de pacotes') : null;
  const erroRelatorio = rel.isError ? mensagemErroBanco(rel.error as { code?: string; message?: string }, 'carregar o relatório de pacotes') : null;
  const erroVendidos = vend.isError ? mensagemErroBanco(vend.error as { code?: string; message?: string }, 'carregar os pacotes vendidos') : null;

  const painel = { marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };
  const chip = (key: FiltroVendidos, label: string) => {
    const on = filtro === key;
    return (
      <TouchableOpacity key={key} onPress={() => setFiltro(key)} accessibilityState={{ selected: on }}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16,
          backgroundColor: on ? C.primary : C.surface, borderWidth: 1, borderColor: on ? C.primary : C.border,
        }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{label}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: on ? 'rgba(255,255,255,0.75)' : C.text4 }}>{num(vend.isSuccess, conta(key))}</Text>
      </TouchableOpacity>
    );
  };
  const listaCatalogo = [...ativos, ...inativos];
  const chipTipo = (key: 'todos' | 'pacote' | 'combo', label: string) => {
    const on = tipoCat === key;
    return (
      <TouchableOpacity key={key} onPress={() => { setTipoCat(key); setAbertoId(null); }} accessibilityState={{ selected: on }}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16,
          backgroundColor: on ? C.primary : C.surface, borderWidth: 1, borderColor: on ? C.primary : C.border,
        }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{label}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: on ? 'rgba(255,255,255,0.75)' : C.text4 }}>{num(catalogo.isSuccess, pacotes.filter((p) => doTipo(p, key)).length)}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={catalogo.isFetching || vend.isFetching} onRefresh={onRefresh} tintColor={C.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Serviços e pacotes"
            apoio={catalogo.isSuccess && vend.isSuccess
              ? `${pacotes.filter((p) => p.ativo).length} no catálogo · ${conta('ativo')} em andamento${conta('a_cobrar') > 0 ? ` · ${conta('a_cobrar')} a cobrar` : ''}`
              : undefined}
            marginBottom={12}>
            <Espacador />
            {aba === 'catalogo' && catalogo.isSuccess ? (
              <BotaoExportar
                disabled={catalogo.isFetching || catalogo.isError}
                definicao={definicaoPacotesCatalogo()}
                getLinhas={() => pacotes.map((p) => ({ nome: p.nome, preco: p.preco, validadeDias: p.validade_dias, servicos: p.servicos.map((s) => ({ nome: s.nome, quantidade: s.quantidade })), ativo: p.ativo }))}
                redondo
                cor={C.text2}
              />
            ) : aba === 'vendidos' && vend.isSuccess ? (
              <BotaoExportar
                disabled={vend.isFetching || vend.isError}
                definicao={definicaoPacotesVendidos()}
                getLinhas={() => vendidosFiltrados.map((v) => ({ cliente: v.cliente.nome, pacote: v.pacote.nome, usadas: v.usadas, totalSessoes: v.total_sessoes, valorPago: v.valor_pago, inicio: v.data_inicio, validade: v.data_validade, status: rotuloStatusVendido(v) }))}
                redondo
                cor={C.text2}
              />
            ) : aba === 'relatorio' && rel.isSuccess && relatorio ? (
              <BotaoExportar
                disabled={rel.isFetching || rel.isError}
                definicao={definicaoPacotesUtilizacao()}
                getLinhas={() => relatorio.porPacote.map((l) => ({ nome: l.nome, vendas: l.vendas, totalSessoes: l.totalSessoes, sessoesUsadas: l.sessoesUsadas, receita: l.receita }))}
                redondo
                cor={C.text2}
              />
            ) : null}
            {podeGerenciarCatalogo && (
              <BotaoCriar rotulo="Pacote" onPress={() => router.push('/(empresa)/novo-pacote' as any)} />
            )}
          </CabecalhoTela>
          {/* Serviços e pacotes numa tela só (redesign Fichário, 2026-12): "Serviços" volta para a tela de serviços. */}
          <AbasFaixa
            tabs={[
              { key: 'servicos', label: 'Serviços' },
              { key: 'catalogo', label: 'Pacotes' },
              { key: 'vendidos', label: 'Pacotes vendidos' },
              ...(pode('servicos.gerenciar') && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active={aba}
            onChange={(k) => {
              if (k === 'servicos') { router.replace('/(empresa)/servicos' as any); return; }
              if (k === 'observacoes') { router.replace('/(empresa)/observacoes-servicos' as any); return; }
              setAba(k as typeof aba); setAbertoId(null);
            }}
          />
        </FaixaTopo>

        {aba !== 'relatorio' && (
          <BarraBusca valor={busca} onChange={setBusca}
            placeholder={aba === 'catalogo' ? 'Buscar pacote ou serviço' : 'Buscar por cliente ou pacote'}
            style={{ marginHorizontal: 16, marginBottom: 10 }} />
        )}

        {/* ══ CATÁLOGO ══ */}
        {aba === 'catalogo' && (
          erroCatalogo ? <Aviso texto={erroCatalogo} onTentar={() => catalogo.refetch()} /> : catalogo.isPending ? (
            <View style={{ gap: 10 }}><SkChips /><SkLista linhas={5} avatar={false} /></View>
          ) : (
            <>
              {pacotes.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingHorizontal: 16, marginBottom: 12 }}>
                  {([['todos', 'Todos'], ['pacote', 'Pacotes'], ['combo', 'Combos']] as const).map(([k, l]) => chipTipo(k, l))}
                </ScrollView>
              )}
              {!buscando && pacotes.length > 0 && listaCatalogo.length === 0 && (
                <Text style={{ textAlign: 'center', marginTop: 8, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
                  {tipoCat === 'combo' ? 'Nenhum combo cadastrado.' : 'Nenhum pacote com sessões cadastrado.'}
                </Text>
              )}
              {listaCatalogo.length > 0 && (
                <View style={painel}>
                  {listaCatalogo.map((p, i) => (
                    <LinhaPacote
                      key={p.id}
                      pacote={p}
                      primeira={i === 0}
                      aberto={abertoId === p.id}
                      podeGerenciar={podeGerenciarCatalogo}
                      podeVender={podeVender}
                      onAbrir={() => setAbertoId(abertoId === p.id ? null : p.id)}
                      onToggle={() => togglePacote(p)}
                      onEdit={() => router.push(`/(empresa)/editar-pacote/${p.id}` as any)}
                      onVender={() => setVendendo(p)}
                    />
                  ))}
                </View>
              )}
              {buscando && pacotes.length > 0 && pacotesBusca.length === 0 && (
                <Text style={{ textAlign: 'center', marginTop: 8, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
                  Nenhum pacote encontrado para “{busca.trim()}”.
                </Text>
              )}
              {pacotes.length === 0 && (
                <View style={{ alignItems: 'center', marginTop: 32, paddingHorizontal: 24, gap: 10 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>Nenhum pacote cadastrado ainda.</Text>
                  {podeGerenciarCatalogo && (
                    <TouchableOpacity onPress={() => router.push('/(empresa)/novo-pacote' as any)}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>+ Criar primeiro pacote</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </>
          )
        )}

        {/* ══ VENDIDOS ══ */}
        {aba === 'vendidos' && (
          erroVendidos ? <Aviso texto={erroVendidos} onTentar={() => vend.refetch()} /> : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingHorizontal: 16, marginBottom: 12 }}>
                {([
                  { key: 'todos', label: 'Todos' },
                  { key: 'ativo', label: 'Ativos' },
                  { key: 'concluido', label: 'Concluídos' },
                  { key: 'expirado', label: 'Expirados' },
                  { key: 'a_cobrar', label: 'A cobrar' },
                ] as { key: FiltroVendidos; label: string }[]).map((f) => chip(f.key, f.label))}
              </ScrollView>

              {vend.isPending ? (
                <SkLista linhas={5} />
              ) : vendidosFiltrados.length === 0 ? (
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3, textAlign: 'center', marginTop: 24, marginHorizontal: 24 }}>
                  {buscando ? `Nenhum pacote vendido encontrado para “${busca.trim()}”.` : textoVendidosVazio(filtro)}
                </Text>
              ) : (
                <View style={painel}>
                  {vendidosFiltrados.map((v, i) => (
                    <LinhaVendido
                      key={v.id}
                      v={v}
                      primeira={i === 0}
                      aberto={abertoId === v.id}
                      podeExcluir={acoesVendido.excluir}
                      podeMarcarCombo={acoesVendido.marcarCombo}
                      onAbrir={() => setAbertoId(abertoId === v.id ? null : v.id)}
                      onGerenciar={() => setModalSessao(v)}
                      onExcluir={() => excluirVenda(v)}
                      onMarcarUtilizado={() => marcarCombo(v.id)}
                    />
                  ))}
                </View>
              )}
            </>
          )
        )}

        {/* ══ RELATÓRIO ══ */}
        {aba === 'relatorio' && (
          erroRelatorio ? <Aviso texto={erroRelatorio} onTentar={() => rel.refetch()} /> : (rel.isPending || !relatorio) ? (
            <View style={{ gap: 12 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
          ) : (
            <View style={{ marginHorizontal: 16, gap: 10 }}>
              <View style={{ flexDirection: 'row', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
                {[
                  { label: 'Receita', value: formatarMoeda(relatorio.receitaTotal) },
                  { label: 'Sessões usadas', value: `${relatorio.sessoesUsadas}/${relatorio.totalSessoes}` },
                  { label: 'Aproveitamento', value: `${relatorio.aproveitamento}%` },
                ].map((k, i) => (
                  <View key={k.label} style={{ flex: 1, padding: 12, borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: C.bg }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3 }}>{k.label}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: C.text, marginTop: 2 }}>{k.value}</Text>
                  </View>
                ))}
              </View>
              {relatorio.foraDoFaturamento.quantidade > 0 && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>
                  {`${relatorio.foraDoFaturamento.quantidade} pacotes vendidos antes do registro de venda — ${formatarMoeda(relatorio.foraDoFaturamento.valor)} fora do faturamento`}
                </Text>
              )}
              {relatorio.aCobrar > 0 && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.amberTexto }}>
                  {relatorio.aCobrar} {relatorio.aCobrar === 1 ? 'pacote a cobrar ainda não entrou' : 'pacotes a cobrar ainda não entraram'} na receita.
                </Text>
              )}
              {relatorio.porPacote.length === 0 ? (
                <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 28, alignItems: 'center' }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>Nenhuma venda registrada ainda.</Text>
                </View>
              ) : relatorio.porPacote.map((p) => {
                const pct = p.totalSessoes > 0 ? Math.round((p.sessoesUsadas / p.totalSessoes) * 100) : 0;
                return (
                  <View key={p.pacote_id || p.nome} style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>{p.nome}</Text>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{formatarMoeda(p.receita)}</Text>
                    </View>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>
                      {p.vendas} {p.vendas === 1 ? 'venda' : 'vendas'}{p.aCobrar > 0 ? ` · ${p.aCobrar} a cobrar` : ''} · {p.combo ? 'Combo · sem controle de sessões' : `${p.sessoesUsadas}/${p.totalSessoes} sessões · ${pct}% aproveitamento`}
                    </Text>
                    {!p.combo && (
                      <View style={{ height: 6, borderRadius: 999, backgroundColor: C.bg, overflow: 'hidden' }}>
                        <View style={{ height: 6, width: `${Math.min(pct, 100)}%`, backgroundColor: C.primary }} />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )
        )}
      </ScrollView>


      {modalSessao && empresaId && (
        <SessoesModal
          pc={modalSessao}
          empresaId={empresaId}
          podeLancarAvulsa={acoesVendido.lancarAvulsa}
          vincularDeOutras={acoesVendido.vincularDeOutras}
          onClose={() => setModalSessao(null)}
          onChanged={invalidarVendidos}
        />
      )}

      {empresaId && (
        <VenderPacoteSheet
          visible={!!vendendo}
          empresaId={empresaId}
          pacotes={pacotes}
          pacoteId={vendendo?.id ?? null}
          padraoCobranca="agora"
          onClose={() => setVendendo(null)}
          onVendido={(r) => {
            setVendendo(null);
            setAba('vendidos');
            setFiltro(r.cobranca === 'comanda' ? 'a_cobrar' : 'todos');
            Alert.alert(tituloSucessoVendaPacote(r.cobranca), r.cobranca === 'comanda' ? MSG_VENDIDO_A_COBRAR : 'Venda registrada.');
          }}
        />
      )}
    </View>
  );
}

export default comTemaDoUsuario(Pacotes);
