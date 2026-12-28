import { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  Alert, RefreshControl, Modal, Pressable,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Pencil, ChevronRight, X } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { useAtualizarObs, useModelosObs } from '@/components/observacoes/useObservacoes';
import { CategoriaEditorModal } from '@/components/CategoriaEditorModal';
import {
  resolverCategoriaServico, bgDaCor, ALL_CATEGORIAS,
  type CategoriaCustom, type CategoriaServico,
} from '@shared/categorias';
import type { Servico } from '@/types';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo, AbasFaixa } from '@/components/CabecalhoTela';
import { definicaoServicos } from '@shared/exportacao/servicos';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import { definirAtivoServico } from '@/components/servicos/servicos-gravacao';
import { useTema, comTemaDoUsuario, BarraDeStatus } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { casaBusca, compararNome } from '@shared/busca';
import { SkLista, SkChips } from '@/components/Esqueleto';

/** Cor/fundo/label/ícone de uma chave de categoria resolvida (built-in ou id de personalizada). */
function infoChave(chave: string, customs: CategoriaCustom[]): {
  cor: string; bg: string; label: string; iconeBuiltin?: CategoriaServico; iconeCustom?: string;
} {
  const c = customs.find((x) => x.id === chave);
  if (c) return { cor: c.cor, bg: bgDaCor(c.cor), label: c.nome, iconeCustom: c.icone };
  const r = resolverCategoriaServico(chave, null, []);
  return { cor: r.cor, bg: r.bg, label: r.label, iconeBuiltin: r.iconeBuiltin };
}

// ── Constantes ───────────────────────────────────────────────

/** As 8 categorias fixas, na mesma ordem do web. */
const CATEGORIAS_FIXAS = ALL_CATEGORIAS;

// ── Hook ─────────────────────────────────────────────────────

function useServicos() {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['servicos-gestao', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const [rServ, rCat] = await Promise.all([
        supabase.from('servicos').select('*')
          .eq('empresa_id', empresaId!).order('categoria').order('nome'),
        supabase.from('categorias_servico').select('*')
          .eq('empresa_id', empresaId!).order('nome'),
      ]);
      if (rServ.error) throw rServ.error;
      if (rCat.error) throw rCat.error;
      return {
        servicos: (rServ.data ?? []) as Servico[],
        categorias: (rCat.data ?? []) as CategoriaCustom[],
      };
    },
  });
}

// ── Linha de serviço ──────────────────────────────────────────

/** Linha da lista: categoria, nome, duração e preço; tocar edita, segurar ativa/desativa. */
function LinhaServico({ servico, cor, categoria, primeira, podeGerenciar, onToggle, onEdit }: {
  servico: Servico;
  cor: string;
  categoria: string;
  primeira: boolean;
  podeGerenciar: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { C } = useTema();
  const inativo = !servico.ativo;

  function opcoes() {
    Alert.alert(servico.nome, undefined, [
      { text: 'Editar', onPress: onEdit },
      { text: inativo ? 'Ativar' : 'Desativar', style: inativo ? 'default' : 'destructive', onPress: onToggle },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }

  return (
    <TouchableOpacity
      onPress={podeGerenciar ? onEdit : undefined}
      onLongPress={podeGerenciar ? opcoes : undefined}
      disabled={!podeGerenciar}
      activeOpacity={0.7}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12,
        borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg, opacity: inativo ? 0.6 : 1,
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cor }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
          {servico.nome}
        </Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 1 }}>
          {categoria} · {formatarDuracao(servico.duracao_minutos)}{inativo ? ' · Inativo' : ''}
        </Text>
      </View>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
        {formatarMoeda(servico.preco)}
      </Text>
      {podeGerenciar && <ChevronRight size={15} color={C.text4} />}
    </TouchableOpacity>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Servicos() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const { pode } = usePermissoes();
  const qc = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useServicos();
  const servicos = data?.servicos ?? [];
  const categorias = data?.categorias ?? [];
  const [categoriaEditor, setCategoriaEditor] = useState<{ categoria: CategoriaCustom | null } | null>(null);
  const [verCategorias, setVerCategorias] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtroCat, setFiltroCat] = useState('todos');
  const podeGerenciar = pode('servicos.gerenciar');
  const { disponivel: temObs } = useModelosObs();
  const atualizarObs = useAtualizarObs();
  const { servico } = useLocalSearchParams<{ servico?: string }>();
  // O destino recebe só o ID. O nome vem do catálogo da empresa ativa.
  useEffect(() => {
    if (!servico || !data) return;
    const encontrado = data.servicos.find(s => s.id === servico);
    if (encontrado) {
      setFiltroCat('todos');
      setBusca(encontrado.nome);
    } else {
      Alert.alert('Serviço indisponível', 'Atualize o catálogo e tente novamente.');
    }
    router.setParams({ servico: '' });
  }, [servico, data]);

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => refetch(), [refetch]);

  if (!fontsLoaded) return null;

  // Categorias na ordem do web: 8 fixas e depois as da empresa por nome.
  const grupos = [
    ...CATEGORIAS_FIXAS.map((k) => ({ chave: k as string, categoriaId: undefined as string | undefined })),
    ...categorias.map((c) => ({ chave: c.id, categoriaId: c.id as string | undefined })),
  ].map((g) => ({ ...g, ...infoChave(g.chave, categorias) }));
  const ordem = new Map(grupos.map((g, i) => [g.chave, i]));
  const comCategoria = servicos.map((s) => ({ s, cat: resolverCategoriaServico(s.categoria, s.categoria_id, categorias) }));
  const contagem: Record<string, number> = {};
  for (const { cat } of comCategoria) contagem[cat.chave] = (contagem[cat.chave] ?? 0) + 1;
  const chips = grupos.filter((g) => (contagem[g.chave] ?? 0) > 0 || g.chave === filtroCat);

  // Busca por nome do serviço ou da categoria; agrupado pela ordem das categorias e A → Z (igual ao web).
  const visiveis = comCategoria
    .filter(({ cat }) => filtroCat === 'todos' || cat.chave === filtroCat)
    .filter(({ s, cat }) => casaBusca(busca, s.nome, cat.label))
    .sort((a, b) => ((ordem.get(a.cat.chave) ?? 99) - (ordem.get(b.cat.chave) ?? 99)) || compararNome(a.s.nome, b.s.nome));

  const total  = servicos.length;
  const ativos = servicos.filter((s) => s.ativo).length;
  // Carregando ou com erro: "—", nunca zeros.
  const totalTexto = isError || isLoading ? '—' : total;

  async function toggleServico(s: Servico) {
    // Mesma gravação do cadastro: linhas conferidas e erro traduzido (mensagemErroBanco).
    const err = await definirAtivoServico(s.id, !s.ativo);
    if (err) { Alert.alert('Não foi possível alterar o serviço', err); return; }
    void atualizarObs.modelos();
    qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
    qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
  }

  /** "Novo serviço" já com a categoria do filtro escolhido. */
  function novoServico() {
    if (filtroCat === 'todos') { router.push('/(empresa)/novo-servico' as any); return; }
    const g = grupos.find((x) => x.chave === filtroCat);
    router.push({
      pathname: '/(empresa)/novo-servico',
      params: g?.categoriaId ? { categoriaId: filtroCat } : { categoria: filtroCat },
    } as any);
  }

  const chip = (chave: string, label: string, n: number | string) => {
    const on = filtroCat === chave;
    return (
      <TouchableOpacity key={chave} onPress={() => setFiltroCat(chave)} accessibilityState={{ selected: on }}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16,
          backgroundColor: on ? C.primary : C.surface, borderWidth: 1, borderColor: on ? C.primary : C.border,
        }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{label}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: on ? 'rgba(255,255,255,0.75)' : C.text4 }}>{n}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Header padrão ── */}
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Serviços e pacotes"
            apoio={isError || isLoading ? undefined : `${ativos} ${ativos === 1 ? 'serviço ativo' : 'serviços ativos'}${total - ativos > 0 ? ` · ${total - ativos} ${total - ativos === 1 ? 'inativo' : 'inativos'}` : ''}`}
            marginBottom={12}>
            <Espacador />
            <BotaoExportar
              redondo
              disabled={isLoading || isError}
              definicao={definicaoServicos()}
              getLinhas={() => servicos.map((s) => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
              cor={C.text2}
            />
            {podeGerenciar && !isLoading && !isError && (
              <TouchableOpacity onPress={() => setVerCategorias(true)}
                style={{ height: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Categorias</Text>
              </TouchableOpacity>
            )}
            {podeGerenciar && (
              <BotaoCriar rotulo="Serviço" onPress={novoServico} />
            )}
          </CabecalhoTela>
          {/* Serviços e pacotes numa tela só (redesign Fichário, 2026-12): as abas de pacotes ficam na tela de pacotes. */}
          <AbasFaixa
            tabs={[
              { key: 'servicos', label: 'Serviços' },
              { key: 'catalogo', label: 'Pacotes' },
              { key: 'vendidos', label: 'Pacotes vendidos' },
              ...(podeGerenciar && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active="servicos"
            onChange={(k) => {
              if (k === 'servicos') return;
              router.replace((k === 'catalogo' ? '/(empresa)/pacotes' : k === 'observacoes' ? '/(empresa)/observacoes-servicos' : `/(empresa)/pacotes?aba=${k}`) as any);
            }}
          />
        </FaixaTopo>

        {isError && (
          <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: C.redSoft, borderRadius: 10, padding: 14, alignItems: 'center', gap: 10 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto, textAlign: 'center' }}>
              {mensagemErroBanco(error as { code?: string; message?: string }, 'carregar os serviços')}
            </Text>
            <TouchableOpacity onPress={() => refetch()} style={{ backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: '#fff' }}>Tentar de novo</Text>
            </TouchableOpacity>
          </View>
        )}

        {isLoading && (
          <View style={{ gap: 10 }}><SkChips /><SkLista linhas={6} /></View>
        )}

        {servicos.length > 0 && (
          <>
            <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço ou categoria"
              style={{ marginHorizontal: 16, marginBottom: 10 }} />

            {/* Categorias viram filtros; a edição fica no botão "Categorias" */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingHorizontal: 16, marginBottom: 12 }}>
              {chip('todos', 'Todos', totalTexto)}
              {chips.map((g) => chip(g.chave, g.label, contagem[g.chave] ?? 0))}
            </ScrollView>

            {visiveis.length === 0 ? (
              <Text style={{ textAlign: 'center', marginTop: 24, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
                {busca.trim() ? `Nenhum serviço encontrado para “${busca.trim()}”.` : 'Nenhum serviço nesta categoria.'}
              </Text>
            ) : (
              <View style={{ marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
                {visiveis.map(({ s, cat }, i) => (
                  <LinhaServico
                    key={s.id}
                    servico={s}
                    cor={cat.cor}
                    categoria={cat.label}
                    primeira={i === 0}
                    podeGerenciar={podeGerenciar}
                    onToggle={() => toggleServico(s)}
                    onEdit={() => router.push(`/(empresa)/editar-servico/${s.id}` as any)}
                  />
                ))}
              </View>
            )}
            {podeGerenciar && (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, textAlign: 'center', marginTop: 10 }}>
                Toque para editar · segure para ativar ou desativar
              </Text>
            )}
          </>
        )}

        {servicos.length === 0 && !isLoading && !isError && (
          <View style={{ marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 28, alignItems: 'center', gap: 12 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>
              Nenhum serviço cadastrado ainda.
            </Text>
            {podeGerenciar && (
              <TouchableOpacity
                onPress={() => router.push('/(empresa)/novo-servico' as any)}
                style={{ backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 }}
              >
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: '#fff' }}>
                  Cadastrar primeiro serviço
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* Lista de categorias: as fixas só informam; as da empresa abrem o editor. */}
      <Modal visible={verCategorias} transparent animationType="fade" onRequestClose={() => setVerCategorias(false)}>
        <Pressable onPress={() => setVerCategorias(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: insets.bottom + 16, maxHeight: '80%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: C.text }}>Categorias</Text>
              <TouchableOpacity onPress={() => setVerCategorias(false)} accessibilityLabel="Fechar" hitSlop={10}>
                <X size={18} color={C.text3} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {grupos.map((g, i) => (
                <View key={g.chave} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.bg }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: g.cor }} />
                  <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>{g.label}</Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
                    {contagem[g.chave] ?? 0} {(contagem[g.chave] ?? 0) === 1 ? 'serviço' : 'serviços'}
                  </Text>
                  {g.categoriaId ? (
                    <TouchableOpacity
                      onPress={() => { setVerCategorias(false); setCategoriaEditor({ categoria: categorias.find((c) => c.id === g.categoriaId) ?? null }); }}
                      accessibilityLabel={`Editar categoria ${g.label}`}
                      style={{ width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                      <Pencil size={14} color={C.text3} strokeWidth={2} />
                    </TouchableOpacity>
                  ) : (
                    <Text style={{ width: 30, textAlign: 'center', fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>Fixa</Text>
                  )}
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              onPress={() => { setVerCategorias(false); setCategoriaEditor({ categoria: null }); }}
              style={{ marginHorizontal: 16, marginTop: 12, height: 44, borderRadius: 10, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Plus size={15} color="#fff" strokeWidth={2.4} />
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}>Nova categoria</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {categoriaEditor && empresaId && (
        <CategoriaEditorModal
          empresaId={empresaId}
          categoria={categoriaEditor.categoria}
          customs={categorias}
          usos={categoriaEditor.categoria ? servicos.filter((s) => s.categoria_id === categoriaEditor.categoria!.id).length : 0}
          onClose={() => setCategoriaEditor(null)}
          onSalva={() => {
            setCategoriaEditor(null);
            void atualizarObs.modelos();
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
          }}
          onExcluida={() => {
            setCategoriaEditor(null);
            void atualizarObs.modelos();
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
            qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
          }}
        />
      )}
    </View>
  );
}

export default comTemaDoUsuario(Servicos);
