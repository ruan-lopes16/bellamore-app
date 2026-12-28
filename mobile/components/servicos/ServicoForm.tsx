import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { ChevronLeft, EyeOff, Eye, NotebookPen, Trash2 } from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { CategoriaPicker } from '@/components/CategoriaPicker';
import SuccessCheck from '@/components/SuccessCheck';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import { validarServico, lerPrecoServico } from '@shared/servicos';
import { parseValorBR } from '@shared/comanda-fechamento';
import {
  sincronizarInsumos, diffInsumos, excluirServicoConferido, MSG_SERVICO_USADO,
} from '@shared/servicos-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { formatarDuracao } from '@shared/dominio';
import { DuracaoSeletor } from './DuracaoSeletor';
import { InsumosEditor } from './InsumosEditor';
import {
  carregarCategorias, carregarProdutosInsumo, carregarServicoComInsumos, definirAtivoServico,
  type InsumoItem, type ProdutoInsumo,
} from './servicos-gravacao';
import { useAtualizarObs, useModelosObs } from '@/components/observacoes/useObservacoes';
import { camposDaObservacao, servicoDaObservacao } from '@shared/observacoes';
import { type Paleta, useTema, BarraDeStatus } from '@/lib/tema';
import { SkDetalhe, SkFormulario } from '@/components/Esqueleto';


function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, marginBottom: 8 }}>{label}</Text>
      {children}
    </View>
  );
}

const inputStyle = (C: Paleta) => ({
  backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  borderRadius: 12, paddingHorizontal: 14, height: 48,
  fontFamily: 'PlusJakartaSans_500Medium', fontSize: 15, color: C.text,
} as const);

/**
 * Cadastro de serviço do app (criar e editar), igual ao modal do web: nome, descrição, categoria,
 * preço/custo, duração com "Personalizada", insumos e, na edição, Desativar e Excluir.
 * `servicoId` ausente = criar; `categoriaInicial`/`categoriaIdInicial` vêm do "+" de um grupo.
 */
export function ServicoForm({ servicoId, categoriaInicial, categoriaIdInicial }: {
  servicoId?: string;
  categoriaInicial?: string | null;
  categoriaIdInicial?: string | null;
}) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const qc = useQueryClient();
  const modelosObs = useModelosObs();
  const atualizarObs = useAtualizarObs();

  // Depois de criar, a tela passa a editar o mesmo serviço (nova tentativa não duplica).
  const [idAtual, setIdAtual] = useState<string | undefined>(servicoId);
  const editando = !!servicoId;

  const [nome,        setNome]        = useState('');
  const [descricao,   setDescricao]   = useState('');
  const [categoria,   setCategoria]   = useState<string | null>(categoriaIdInicial ? null : (categoriaInicial ?? 'outros'));
  const [categoriaId, setCategoriaId] = useState<string | null>(categoriaIdInicial ?? null);
  const [customs,     setCustoms]     = useState<CategoriaCustom[]>([]);
  const [preco,       setPreco]       = useState('');
  const [custo,       setCusto]       = useState('');
  const [duracao,     setDuracao]     = useState(60);
  const [ativo,       setAtivo]       = useState(true);
  const [insumos,     setInsumos]     = useState<InsumoItem[]>([]);
  // Receita gravada (ids de produto): a gravação é por diferença contra ela (igual ao web).
  // O form inteiro só aparece depois da carga (if (carregando)), então salvar nunca roda antes.
  const [insumosOriginais, setInsumosOriginais] = useState<string[]>([]);
  const [produtos,    setProdutos]    = useState<ProdutoInsumo[]>([]);

  const [carregando,   setCarregando]   = useState(true);
  const [erroCarga,    setErroCarga]    = useState<string | null>(null);
  const [erroCat,      setErroCatTela]  = useState<string | null>(null);
  const [erroProdutos, setErroProdutos] = useState<string | null>(null);
  const [erro,         setErro]         = useState('');
  const [salvando,     setSalvando]     = useState(false);
  const [ocupado,      setOcupado]      = useState(false);
  const [sucesso,      setSucesso]      = useState(false);

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
  });

  const carregar = useCallback(async () => {
    if (!empresaId) return;
    setCarregando(true); setErroCarga(null);
    const [rCat, rProd, rServ] = await Promise.all([
      carregarCategorias(empresaId),
      carregarProdutosInsumo(empresaId),
      servicoId ? carregarServicoComInsumos(empresaId, servicoId) : Promise.resolve(null),
    ]);
    setErroCatTela(rCat.erro);
    if (rCat.dados) setCustoms(rCat.dados);
    setErroProdutos(rProd.erro);
    if (rProd.dados) setProdutos(rProd.dados);
    if (rServ) {
      if (rServ.erro !== null) { setErroCarga(rServ.erro); setCarregando(false); return; }
      const { servico: s, insumos: ins } = rServ.dados;
      setNome(s.nome ?? '');
      setDescricao(s.descricao ?? '');
      setCategoriaId(s.categoria_id ?? null);
      setCategoria(s.categoria_id ? null : (s.categoria ?? 'outros'));
      setPreco(String(s.preco ?? ''));
      setCusto(s.custo ? String(s.custo) : '');
      setDuracao(s.duracao_minutos ?? 60);
      setAtivo(s.ativo);
      setInsumos(ins);
      setInsumosOriginais(ins.map((i) => i.produto_id));
    }
    setCarregando(false);
  }, [empresaId, servicoId]);

  useEffect(() => { carregar(); }, [carregar]);

  const donoObs = servicoId ? modelosObs.servicos.find((s) => s.id === servicoDaObservacao(modelosObs.modelos, servicoId)) : undefined;
  const camposObs = donoObs ? camposDaObservacao(modelosObs.modelos, donoObs).map((c) => c.nome).join(', ') : '';

  function invalidar() {
    qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
    qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
    void atualizarObs.modelos();
  }

  async function salvar() {
    if (!empresaId || salvando || carregando) return;
    const precoNum = lerPrecoServico(preco);
    const msg = validarServico({ nome, preco: precoNum, duracao });
    if (msg) { setErro(msg); return; }
    setErro(''); setSalvando(true);

    const payload = {
      empresa_id:      empresaId,
      nome:            nome.trim(),
      descricao:       descricao.trim() || null,
      categoria:       categoriaId ? null : categoria,
      categoria_id:    categoriaId,
      preco:           precoNum,
      custo:           parseValorBR(custo),
      duracao_minutos: duracao,
    };

    let id = idAtual;
    if (id) {
      const { data: salvos, error } = await supabase.from('servicos').update(payload)
        .eq('id', id).eq('empresa_id', empresaId).select('id');
      if (error || !salvos || salvos.length === 0) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o serviço'));
        return;
      }
    } else {
      const { data: criado, error } = await supabase.from('servicos')
        .insert({ ...payload, ativo: true }).select('id').single();
      if (error || !criado) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'criar o serviço'));
        return;
      }
      id = (criado as { id: string }).id;
      setIdAtual(id);
    }

    const errIns = await sincronizarInsumos(supabase, id, insumosOriginais, insumos);
    setSalvando(false);
    invalidar();
    if (errIns) {
      setErro(`${editando ? 'Serviço salvo' : 'Serviço criado'}, mas os insumos não: ${errIns}`);
      return;
    }
    setInsumosOriginais(diffInsumos(insumosOriginais, insumos).gravar.map((g) => g.produto_id));
    setSucesso(true);
    setTimeout(() => router.back(), 1300);
  }

  async function alternarAtivo(novo: boolean) {
    if (!idAtual) return;
    setOcupado(true);
    const err = await definirAtivoServico(idAtual, novo);
    setOcupado(false);
    if (err) { Alert.alert('Erro', err); return; }
    invalidar();
    if (!novo) router.back(); else setAtivo(true);
  }

  function confirmarDesativar() {
    Alert.alert(
      'Desativar serviço',
      `"${nome}" não aparecerá em novos agendamentos, mas o histórico fica intacto.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Desativar', style: 'destructive', onPress: () => alternarAtivo(false) },
      ],
    );
  }

  function confirmarExcluir() {
    if (!empresaId || !idAtual) return;
    Alert.alert(
      'Excluir serviço',
      `Excluir "${nome}" para sempre? Só é possível se o serviço nunca foi usado.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir', style: 'destructive',
          onPress: async () => {
            setOcupado(true);
            let err: string | null = null;
            try {
              await excluirServicoConferido(supabase, empresaId, idAtual);
            } catch (e) {
              err = e instanceof Error ? e.message : 'Não foi possível excluir o serviço.';
            }
            setOcupado(false);
            if (err === MSG_SERVICO_USADO && ativo) {
              Alert.alert('Não foi possível excluir', err, [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Desativar', style: 'destructive', onPress: () => alternarAtivo(false) },
              ]);
              return;
            }
            if (err) { Alert.alert('Não foi possível excluir', err); return; }
            invalidar();
            router.back();
          },
        },
      ],
    );
  }

  if (!fontsLoaded) return null;

  if (carregando) {
    return (
      <SkDetalhe><SkFormulario campos={6} /></SkDetalhe>
    );
  }

  if (erroCarga) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.redTexto, textAlign: 'center' }}>{erroCarga}</Text>
        <TouchableOpacity onPress={carregar} style={{ backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: '#fff' }}>Tentar de novo</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (sucesso) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: insets.top }}>
        <BarraDeStatus />
        <SuccessCheck size={72} />
        <MotiView from={{ translateY: 8, opacity: 0 }} animate={{ translateY: 0, opacity: 1 }}
          transition={entrada(150)}
          style={{ alignItems: 'center', marginTop: 16 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 19, color: C.text, textAlign: 'center' }}>
            {editando ? 'Serviço atualizado' : 'Serviço criado'}
          </Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text3, textAlign: 'center', marginTop: 6 }}>
            {nome}
          </Text>
        </MotiView>
      </View>
    );
  }

  const catRes = resolverCategoriaServico(categoria, categoriaId, customs);
  const precoPreview = lerPrecoServico(preco);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled">

        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 4 }}>
          <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Voltar" style={{ width: 34, height: 34, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
            <ChevronLeft size={16} color={C.text2} strokeWidth={2.5} />
          </TouchableOpacity>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text3, marginBottom: 2 }}>
            {editando ? 'Editar serviço' : 'Serviços'}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, color: C.text, letterSpacing: -0.4 }}>
            {editando ? (nome || 'Serviço') : 'Novo serviço'}
          </Text>
        </View>

        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(60)} style={{ padding: 24 }}>

          <Campo label="Nome do serviço *">
            <TextInput value={nome} onChangeText={setNome} placeholder="Ex: Design de Sobrancelha" placeholderTextColor={C.text4} style={inputStyle(C)} />
          </Campo>

          <Campo label="Descrição (opcional)">
            <TextInput value={descricao} onChangeText={setDescricao} placeholder="Detalhes do serviço..." placeholderTextColor={C.text4} multiline numberOfLines={3} style={[inputStyle(C), { height: 80, paddingTop: 12, textAlignVertical: 'top' }]} />
          </Campo>

          <Campo label="Categoria">
            {erroCat ? (
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.redTexto, marginBottom: 8 }}>{erroCat}</Text>
            ) : null}
            <CategoriaPicker
              empresaId={empresaId ?? ''}
              customs={customs}
              categoria={categoria}
              categoriaId={categoriaId}
              onSelect={(c, cid) => { setCategoria(c); setCategoriaId(cid); }}
              onCustomCriada={(c) => setCustoms((prev) => [...prev, c])}
            />
          </Campo>

          <View style={{ flexDirection: 'row', gap: 12, marginBottom: 20 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, marginBottom: 8 }}>Preço cobrado *</Text>
              <View style={{ ...inputStyle(C), flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text3 }}>R$</Text>
                <TextInput value={preco} onChangeText={setPreco} placeholder="0,00" placeholderTextColor={C.text4} keyboardType="decimal-pad" style={{ flex: 1, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: C.text }} />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, marginBottom: 8 }}>Custo (opcional)</Text>
              <View style={{ ...inputStyle(C), flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text3 }}>R$</Text>
                <TextInput value={custo} onChangeText={setCusto} placeholder="0,00" placeholderTextColor={C.text4} keyboardType="decimal-pad" style={{ flex: 1, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: C.text }} />
              </View>
            </View>
          </View>

          <Campo label="Duração">
            <DuracaoSeletor duracao={duracao} onChange={setDuracao} />
          </Campo>

          {/* Preview do card */}
          <View style={{ backgroundColor: catRes.bg, borderWidth: 1, borderColor: `${catRes.cor}30`, borderRadius: 14, padding: 14, marginBottom: 24, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {catRes.iconeCustom
              ? <CategoriaIconCustom name={catRes.iconeCustom} size={36} color={catRes.cor} />
              : <CategoriaIcon categoria={catRes.iconeBuiltin ?? 'outros'} size={36} color={catRes.cor} />}
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>
                {nome || 'Nome do serviço'}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                {formatarDuracao(duracao)} · {Number.isFinite(precoPreview) ? formatarMoeda(precoPreview) : 'Preço não definido'}
              </Text>
            </View>
          </View>

          {/* Observação do atendimento: os campos ficam em Serviços > Observações (115) */}
          {editando && servicoId && modelosObs.disponivel && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginBottom: 20, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
              <NotebookPen size={18} color={C.primaryTexto} strokeWidth={2} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>Observação do atendimento</Text>
                <Text numberOfLines={2} style={{ marginTop: 2, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, lineHeight: 17, color: C.text3 }}>{camposObs || 'Sem campos ainda'}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mudar os campos da observação" hitSlop={8}
                onPress={() => router.push(`/(empresa)/observacoes-servicos?servico=${servicoId}` as any)}
                style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.primarySoft }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Mudar</Text>
              </TouchableOpacity>
            </View>
          )}

          <InsumosEditor produtos={produtos} insumos={insumos} onChange={setInsumos} erroProdutos={erroProdutos} />

          {erro ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto, marginBottom: 12 }}>{erro}</Text>
          ) : null}

          <TouchableOpacity onPress={salvar} disabled={salvando || ocupado} style={{ backgroundColor: C.primary, borderRadius: 14, height: 54, alignItems: 'center', justifyContent: 'center', opacity: salvando ? 0.7 : 1 }}>
            {salvando
              ? <ActivityIndicator color="#fff" />
              : <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: '#fff' }}>
                  {editando ? 'Salvar alterações' : 'Criar serviço'}
                </Text>}
          </TouchableOpacity>

          {editando && (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                onPress={() => (ativo ? confirmarDesativar() : alternarAtivo(true))}
                disabled={ocupado || salvando}
                style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: ocupado ? 0.6 : 1 }}
              >
                {ativo ? <EyeOff size={14} color={C.text3} strokeWidth={2} /> : <Eye size={14} color={C.text3} strokeWidth={2} />}
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>
                  {ativo ? 'Desativar' : 'Ativar'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmarExcluir}
                disabled={ocupado || salvando}
                accessibilityLabel="Excluir serviço"
                style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: `${C.redTexto}40`, backgroundColor: C.redSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: ocupado ? 0.6 : 1 }}
              >
                <Trash2 size={14} color={C.redTexto} strokeWidth={2} />
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.redTexto }}>Excluir serviço</Text>
              </TouchableOpacity>
            </View>
          )}

        </MotiView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
