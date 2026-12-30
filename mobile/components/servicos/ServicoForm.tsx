import { useState, useEffect, useCallback } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { AlertCircle, NotebookPen, Trash2 } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { CategoriaPicker } from '@/components/CategoriaPicker';
import SuccessCheck from '@/components/SuccessCheck';
import type { CategoriaCustom } from '@shared/categorias';
import { lerPrecoServico, margemServico, validarServico } from '@shared/servicos';
import { parseValorBR } from '@shared/comanda-fechamento';
import {
  sincronizarInsumos, diffInsumos, excluirServicoConferido, MSG_SERVICO_USADO,
} from '@shared/servicos-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { DuracaoSeletor } from './DuracaoSeletor';
import { InsumosEditor, custoDosInsumos } from './InsumosEditor';
import {
  carregarCategorias, carregarProdutosInsumo, carregarServicoComInsumos, definirAtivoServico,
  type InsumoItem, type ProdutoInsumo,
} from './servicos-gravacao';
import { useAtualizarObs, useModelosObs } from '@/components/observacoes/useObservacoes';
import { camposDaObservacao, servicoDaObservacao } from '@shared/observacoes';
import { useTema, BarraDeStatus } from '@/lib/tema';
import { Alternar, AvisoTela, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Atalho, Botao, Campo, Erro, F, Linha, Painel, QuadroIcone } from '@/components/Pecas';


const emReais = (n: number) => n.toFixed(2).replace('.', ',');

/**
 * Cadastro de serviço do app (criar e editar), igual ao modal do web: nome, descrição, categoria,
 * preço, custo e margem, duração com "Personalizada", insumos e, na edição, disponível ou não e Excluir.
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
      setPreco(s.preco ? emReais(Number(s.preco)) : '');
      setCusto(s.custo ? emReais(Number(s.custo)) : '');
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
      ativo,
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
        .insert(payload).select('id').single();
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

  /** Serviço já usado não sai do cadastro: o aviso da exclusão oferece desativar. */
  async function desativar() {
    if (!idAtual) return;
    setOcupado(true);
    const err = await definirAtivoServico(idAtual, false);
    setOcupado(false);
    if (err) { Alert.alert('Não foi possível desativar o serviço', err); return; }
    invalidar();
    router.back();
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
                { text: 'Desativar', style: 'destructive', onPress: desativar },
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


  const titulo = editando ? 'Editar serviço' : 'Novo serviço';
  const voltar = () => router.back();
  if (carregando) {
    return <TelaFormulario rotulo="Serviços" titulo={titulo} voltar={voltar} carregando />;
  }

  if (erroCarga) return <AvisoTela titulo={titulo} icone={AlertCircle} texto={erroCarga} voltar={voltar} tentar={carregar} />;

  if (sucesso) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: insets.top }}>
        <BarraDeStatus />
        <SuccessCheck size={72} />
        <MotiView from={{ translateY: 8, opacity: 0 }} animate={{ translateY: 0, opacity: 1 }}
          transition={entrada(150)}
          style={{ alignItems: 'center', marginTop: 16 }}>
          <Text style={{ fontFamily: F.forte, fontSize: 20, color: C.text, textAlign: 'center' }}>
            {editando ? 'Serviço atualizado' : 'Serviço criado'}
          </Text>
          <Text style={{ fontFamily: F.medio, fontSize: 15, color: C.text3, textAlign: 'center', marginTop: 6 }}>
            {nome}
          </Text>
        </MotiView>
      </View>
    );
  }

  const precoNum = lerPrecoServico(preco);
  const custoNum = parseValorBR(custo);
  const margem = margemServico({ preco: precoNum, custo: custoNum });
  const custoInsumos = custoDosInsumos(insumos, produtos);
  const nota = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;

  return (
    <TelaFormulario rotulo="Serviços" titulo={titulo} apoio={editando ? nome : undefined} voltar={voltar}
      antesDoBotao={erro ? <Erro texto={erro} /> : undefined}
      acao={{ texto: editando ? 'Salvar alterações' : 'Criar serviço', onPress: salvar, carregando: salvando, disabled: ocupado }}>
      <Grupo>
        <Entrada titulo="Nome do serviço" obrigatorio value={nome} onChangeText={setNome} placeholder="Ex.: Design de sobrancelha" autoCapitalize="sentences" />
        <Campo titulo="Categoria">
          {erroCat ? <Erro texto={erroCat} /> : null}
          <CategoriaPicker
            empresaId={empresaId ?? ''}
            customs={customs}
            categoria={categoria}
            categoriaId={categoriaId}
            onSelect={(c, cid) => { setCategoria(c); setCategoriaId(cid); }}
            onCustomCriada={(c) => setCustoms((prev) => [...prev, c])}
          />
        </Campo>
        <Entrada titulo="Descrição" value={descricao} onChangeText={setDescricao} multiline placeholder="O que está incluído, cuidados, detalhes" autoCapitalize="sentences" />
      </Grupo>

      <Grupo titulo="Duração">
        <DuracaoSeletor duracao={duracao} onChange={setDuracao} />
      </Grupo>

      <Grupo titulo="Preço">
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Entrada flex={1} titulo="Preço cobrado (R$)" obrigatorio value={preco} onChangeText={setPreco} placeholder="0,00" keyboardType="decimal-pad" />
          <Entrada flex={1} titulo="Custo (R$)" value={custo} onChangeText={setCusto} placeholder="Opcional" keyboardType="decimal-pad" />
        </View>
        {custoInsumos > 0 && Math.abs(custoInsumos - custoNum) >= 0.01 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 }}>
            <Text style={nota}>Os insumos somam {formatarMoeda(custoInsumos)}.</Text>
            <Atalho texto="Usar como custo" onPress={() => setCusto(emReais(custoInsumos))} />
          </View>
        )}
        {margem !== null && (margem <= 0
          ? <Text style={{ ...nota, fontFamily: F.semi, color: C.amberTexto }}>O custo é igual ou maior que o preço: este serviço não deixa ganho.</Text>
          : (
            <View style={{ gap: 8 }}>
              <Text style={{ ...nota, fontSize: 14.5, color: C.text2 }}>De cada {formatarMoeda(precoNum)}, sobram <Text style={{ fontFamily: F.forte, color: C.text }}>{formatarMoeda(precoNum - custoNum)}</Text></Text>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 8 }}>
                <View style={{ flexGrow: margem, borderRadius: 4, backgroundColor: C.green }} />
                <View style={{ flexGrow: 100 - margem, borderRadius: 4, backgroundColor: C.trilho }} />
              </View>
              <Text style={nota}>Margem de {margem}%, antes da comissão e da taxa do cartão.</Text>
            </View>
          ))}
      </Grupo>

      <InsumosEditor produtos={produtos} insumos={insumos} onChange={setInsumos} erroProdutos={erroProdutos} />

      {/* Observação do atendimento: os campos ficam em Serviços > Observações (115) */}
      {editando && servicoId && modelosObs.disponivel && (
        <Painel>
          <Linha primeira antes={<QuadroIcone icone={NotebookPen} />} titulo="Observação do atendimento" apoio={camposObs || 'Sem campos ainda'}
            depois={<Botao texto="Mudar" rotulo="Mudar os campos da observação" onPress={() => router.push(`/(empresa)/observacoes-servicos?servico=${servicoId}` as any)} />} />
        </Painel>
      )}

      <Grupo>
        <Alternar titulo="Disponível para agendar" valor={ativo} aoMudar={setAtivo} disabled={ocupado}
          apoio={ativo ? 'Aparece na agenda, na comanda e nos pacotes.' : 'Inativo: some das escolhas, e o histórico continua.'} />
      </Grupo>

      {editando && <Botao perigo icone={Trash2} texto="Excluir serviço" onPress={confirmarExcluir} disabled={ocupado || salvando} />}
    </TelaFormulario>
  );
}
