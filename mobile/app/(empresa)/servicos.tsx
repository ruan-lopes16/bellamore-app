import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  Alert, Switch, RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { Plus, Clock, Edit3, Pencil } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useFonts,
  Fraunces_600SemiBold,
} from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { CategoriaEditorModal } from '@/components/CategoriaEditorModal';
import {
  resolverCategoriaServico, bgDaCor,
  type CategoriaCustom, type CategoriaServico,
} from '@shared/categorias';
import type { Servico } from '@/types';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador } from '@/components/CabecalhoTela';
import { definicaoServicos } from '@shared/exportacao/servicos';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import { definirAtivoServico } from '@/components/servicos/servicos-gravacao';
import { useTema, comTemaDoUsuario, BarraDeStatus } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { casaBusca, compararNome } from '@shared/busca';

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

// ── Card de serviço ───────────────────────────────────────────

function ServicoCard({ servico, podeGerenciar, onToggle, onEdit }: {
  servico: Servico;
  podeGerenciar: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { C } = useTema();
  return (
    <MotiView
      from={{ opacity: 0, translateY: 4 }}
      animate={{ opacity: servico.ativo ? 1 : 0.55, translateY: 0 }}
      transition={{ type: 'timing', duration: 280 }}
      style={{
        backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
        borderRadius: 14, padding: 14, marginBottom: 8,
        shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
      }}
    >
      {/* Linha superior */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text, marginBottom: 2 }}>
            {servico.nome}
          </Text>
          {servico.descricao ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, lineHeight: 15 }} numberOfLines={2}>
              {servico.descricao}
            </Text>
          ) : null}
        </View>
        {podeGerenciar && (
          <Switch
            value={servico.ativo}
            onValueChange={onToggle}
            trackColor={{ false: C.border, true: C.green }}
            thumbColor="#fff"
            style={{ transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }] }}
          />
        )}
      </View>

      {/* Linha inferior */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Clock size={11} color={C.text4} strokeWidth={2} />
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>
              {formatarDuracao(servico.duracao_minutos)}
            </Text>
          </View>
          {servico.custo > 0 && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
              Custo {formatarMoeda(servico.custo)}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: servico.ativo ? C.primaryTexto : C.text3, letterSpacing: -0.5 }}>
            {formatarMoeda(servico.preco)}
          </Text>
          {podeGerenciar && (
            <TouchableOpacity
              onPress={onEdit}
              style={{
                width: 30, height: 30, borderRadius: 8,
                backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Edit3 size={13} color={C.text3} strokeWidth={2} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </MotiView>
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
  const [busca, setBusca] = useState('');
  const podeGerenciar = pode('servicos.gerenciar');

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => refetch(), [refetch]);

  if (!fontsLoaded) return null;

  // Agrupa por chave de categoria resolvida (built-in, id de personalizada, ou 'outros').
  // Busca por nome do serviço ou da categoria; dentro de cada categoria, sempre A → Z (igual ao web).
  const porCategoria = [...servicos].sort((a, b) => compararNome(a.nome, b.nome)).reduce<Record<string, Servico[]>>((acc, s) => {
    const cat = resolverCategoriaServico(s.categoria, s.categoria_id, categorias);
    if (!casaBusca(busca, s.nome, cat.label)) return acc;
    (acc[cat.chave] ??= []).push(s);
    return acc;
  }, {});
  const buscandoSemResultado = busca.trim().length > 0 && Object.keys(porCategoria).length === 0;

  const total  = servicos.length;
  const ativos = servicos.filter((s) => s.ativo).length;

  async function toggleServico(s: Servico) {
    // Mesma gravação do cadastro: linhas conferidas e erro traduzido (mensagemErroBanco).
    const err = await definirAtivoServico(s.id, !s.ativo);
    if (err) { Alert.alert('Não foi possível alterar o serviço', err); return; }
    qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
    qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        {/* ── Header padrão ── */}
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 24 }}>
          <CabecalhoTela rotulo="Catálogo" titulo="Serviços" apoio={empresaAtiva?.nome} marginBottom={4}>
            <Espacador />
            <BotaoExportar
              redondo
              disabled={isLoading || isError}
              definicao={definicaoServicos()}
              getLinhas={() => servicos.map((s) => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
              cor={C.text2}
            />
            {podeGerenciar && (
              <BotaoCriar rotulo="Novo serviço" onPress={() => router.push('/(empresa)/novo-servico' as any)} />
            )}
          </CabecalhoTela>
        </View>

        {/* ── Stats ── */}
        <MotiView
          from={{ opacity: 0, translateY: 6 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 350, delay: 60 }}
          style={{ flexDirection: 'row', gap: 8, marginHorizontal: 24, marginTop: 16, marginBottom: 20 }}
        >
          {[
            // Carregando ou com erro: "—", nunca zeros.
            { value: isError || isLoading ? '—' : total,          label: 'Total',    color: C.primaryTexto },
            { value: isError || isLoading ? '—' : ativos,         label: 'Ativos',   color: C.greenTexto },
            { value: isError || isLoading ? '—' : total - ativos, label: 'Inativos', color: C.text3 },
          ].map((s) => (
            <View key={s.label} style={{
              flex: 1, backgroundColor: C.surface,
              borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12,
              shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
              alignItems: 'center',
            }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: s.color, letterSpacing: -0.5, lineHeight: 24, marginBottom: 3 }}>
                {s.value}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                {s.label}
              </Text>
            </View>
          ))}
        </MotiView>

        {servicos.length > 0 && (
          <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço ou categoria"
            style={{ marginHorizontal: 24, marginBottom: 16 }} />
        )}
        {buscandoSemResultado && (
          <Text style={{ textAlign: 'center', marginTop: 24, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
            Nenhum serviço encontrado para “{busca.trim()}”.
          </Text>
        )}

        {/* ── Seções por categoria ── */}
        {Object.entries(porCategoria).map(([chave, items], gi) => {
          const info = infoChave(chave, categorias);
          const cor  = info.cor;
          const bg   = info.bg;

          return (
            <MotiView
              key={chave}
              from={{ opacity: 0, translateY: 8 }}
              animate={{ opacity: 1, translateY: 0 }}
              transition={{ type: 'timing', duration: 320, delay: 80 + gi * 50 }}
              style={{ marginHorizontal: 24, marginBottom: 20 }}
            >
              {/* Header da categoria */}
              <View style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10,
                backgroundColor: bg, borderWidth: 1, borderColor: `${cor}30`,
                borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8,
              }}>
                <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: cor, alignItems: 'center', justifyContent: 'center' }}>
                  {info.iconeCustom
                    ? <CategoriaIconCustom name={info.iconeCustom} size={16} color="#fff" />
                    : <CategoriaIcon categoria={info.iconeBuiltin ?? 'outros'} size={16} color="#fff" />}
                </View>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: cor }}>
                  {info.label}
                </Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text3, marginLeft: 'auto' as any }}>
                  {items.length} {items.length === 1 ? 'serviço' : 'serviços'}
                </Text>
                {podeGerenciar && categorias.some((c) => c.id === chave) && (
                  <TouchableOpacity
                    onPress={() => setCategoriaEditor({ categoria: categorias.find((c) => c.id === chave) ?? null })}
                    accessibilityLabel={`Editar categoria ${info.label}`}
                    style={{ width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Pencil size={14} color={cor} strokeWidth={2.2} />
                  </TouchableOpacity>
                )}
                {podeGerenciar && (
                  <TouchableOpacity
                    onPress={() => router.push({
                      pathname: '/(empresa)/novo-servico',
                      params: categorias.some((c) => c.id === chave) ? { categoriaId: chave } : { categoria: chave },
                    } as any)}
                    accessibilityLabel={`Novo serviço em ${info.label}`}
                    style={{
                      width: 28, height: 28, borderRadius: 8, backgroundColor: C.surface,
                      borderWidth: 1, borderColor: `${cor}40`, alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Plus size={14} color={cor} strokeWidth={2.5} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Cards */}
              {items.map((s) => (
                <ServicoCard
                  key={s.id}
                  servico={s}
                  podeGerenciar={podeGerenciar}
                  onToggle={() => toggleServico(s)}
                  onEdit={() => router.push(`/(empresa)/editar-servico/${s.id}` as any)}
                />
              ))}
            </MotiView>
          );
        })}
        {podeGerenciar && !busca.trim() && !isLoading && !isError && (
          <TouchableOpacity
            onPress={() => setCategoriaEditor({ categoria: null })}
            style={{ marginHorizontal: 24, marginBottom: 20, height: 48, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.text4, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.text2 }}>+ Nova categoria</Text>
          </TouchableOpacity>
        )}

        {isError && (
          <View style={{ marginHorizontal: 24, marginBottom: 16, backgroundColor: C.redSoft, borderWidth: 1, borderColor: `${C.redTexto}40`, borderRadius: 16, padding: 16, alignItems: 'center', gap: 10 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto, textAlign: 'center' }}>
              {mensagemErroBanco(error as { code?: string; message?: string }, 'carregar os serviços')}
            </Text>
            <TouchableOpacity onPress={() => refetch()} style={{ backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: '#fff' }}>Tentar de novo</Text>
            </TouchableOpacity>
          </View>
        )}

        {servicos.length === 0 && !isLoading && !isError && (
          <View style={{ marginHorizontal: 24, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 32, alignItems: 'center', gap: 12 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>
              Nenhum serviço cadastrado ainda.
            </Text>
            {podeGerenciar && (
              <TouchableOpacity
                onPress={() => router.push('/(empresa)/novo-servico' as any)}
                style={{ backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10 }}
              >
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: '#fff' }}>
                  Adicionar primeiro serviço
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {categoriaEditor && empresaId && (
        <CategoriaEditorModal
          empresaId={empresaId}
          categoria={categoriaEditor.categoria}
          customs={categorias}
          usos={categoriaEditor.categoria ? servicos.filter((s) => s.categoria_id === categoriaEditor.categoria!.id).length : 0}
          onClose={() => setCategoriaEditor(null)}
          onSalva={() => {
            setCategoriaEditor(null);
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
          }}
          onExcluida={() => {
            setCategoriaEditor(null);
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
            qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
          }}
        />
      )}
    </View>
  );
}

export default comTemaDoUsuario(Servicos);
