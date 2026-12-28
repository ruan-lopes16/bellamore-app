/**
 * @file editar-produto/[id].tsx
 * Edição do produto: saldo e valor parado no topo, os mesmos campos do cadastro e a exclusão (que
 * desativa quando o produto já tem histórico).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Package, Trash2 } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { mensagemErroBanco } from '@shared/erros';
import { formatarQuantidadeBR, montarProduto, rotuloCategoriaProduto, type OriginalProduto } from '@shared/estoque';
import { camposIcone, erroIconeSemColuna, type EscolhaIcone } from '@shared/icone-produto';
import { formatarMoeda } from '@shared/moeda';
import { BotaoTopo } from '@/components/CabecalhoTela';
import { CamposProduto, invalidarEstoque, PRODUTO_VAZIO, type CamposDoProduto } from '@/components/estoque/CamposProduto';
import { MedidorEstoque } from '@/components/estoque/MedidorEstoque';
import { AvisoTela, TelaFormulario } from '@/components/Formulario';
import { IconeProduto } from '@/components/IconeProduto';
import { Erro, F, Painel } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

/** Como o produto veio do banco: a edição nunca perde saldo, decimais nem categoria antiga. */
type Gravado = OriginalProduto & { nome: string; tipo: string; unidade: string; custo: number; icone: EscolhaIcone };

const dinheiro = (v: number) => (v > 0 ? v.toFixed(2).replace('.', ',') : '');

function EditarProdutoScreen() {
  const { C } = useTema();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const qc = useQueryClient();
  const [campos, setCampos] = useState<CamposDoProduto>(PRODUTO_VAZIO);
  const [gravado, setGravado] = useState<Gravado | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [podeTentar, setPodeTentar] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');
  const salvandoRef = useRef(false);
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    if (!id || !empresaId) return;
    const este = ++pedido.current;
    setCarregando(true); setErroCarga(null);
    const { data, error } = await supabase.from('produtos').select('*').eq('id', id).eq('empresa_id', empresaId).maybeSingle();
    if (este !== pedido.current) return;
    if (error || !data) {
      setPodeTentar(!!error);
      setErroCarga(error ? mensagemErroBanco(error, 'carregar o produto') : 'Produto não encontrado.');
    } else {
      const g: Gravado = {
        estoque_atual: Number(data.estoque_atual) || 0, estoque_minimo: Number(data.estoque_minimo) || 0,
        qtd_por_unidade: Number(data.qtd_por_unidade) || 1, categoria: data.categoria ?? '', preco_venda: Number(data.preco_venda) || 0,
        nome: data.nome ?? '', tipo: data.tipo, unidade: data.unidade ?? 'un', custo: Number(data.preco_custo) || 0,
        icone: { icone: data.icone ?? null, icone_cor: data.icone_cor ?? null },
      };
      setGravado(g);
      setCampos({
        nome: g.nome, tipo: data.tipo === 'venda' ? 'venda' : 'material', categoria: data.categoria ?? 'outros', unidade: g.unidade,
        qtdPorUnidade: g.qtd_por_unidade > 1 ? formatarQuantidadeBR(g.qtd_por_unidade) : '',
        estoqueAtual: formatarQuantidadeBR(g.estoque_atual), estoqueMinimo: formatarQuantidadeBR(g.estoque_minimo),
        precoCusto: dinheiro(g.custo), precoVenda: dinheiro(g.preco_venda), icone: g.icone,
      });
    }
    setCarregando(false);
  }, [id, empresaId]);
  useEffect(() => { void carregar(); return () => { pedido.current += 1; }; }, [carregar]);

  const voltar = () => router.back();

  if (erroCarga) {
    return <AvisoTela titulo="Produto" nome="Estoque" icone={Package} texto={erroCarga} voltar={voltar} tentar={podeTentar ? () => void carregar() : undefined} />;
  }

  async function salvar() {
    if (!empresaId || !id || !gravado || salvandoRef.current) return;
    const r = montarProduto(campos, { empresaId, editando: true, original: gravado });
    if ('erro' in r) { setErro(r.erro); return; }
    salvandoRef.current = true;
    setErro(''); setSalvando(true);
    try {
      const { data, error } = await supabase.from('produtos')
        .update({ ...r.payload, ...(campos.tipo === 'venda' ? camposIcone(campos.icone, gravado.icone) : {}) }).eq('id', id).eq('empresa_id', empresaId).select('id');
      // Zero linhas = o banco recusou em silêncio (sem permissão de estoque).
      if (error || !data || data.length === 0) {
        setErro((error && erroIconeSemColuna(error)) ?? mensagemErroBanco(error ?? { code: '42501' }, 'salvar este produto'));
        return;
      }
      await invalidarEstoque(qc, empresaId);
      router.back();
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  function confirmarExcluir() {
    if (excluindo || salvandoRef.current) return;
    Alert.alert('Excluir produto', `"${gravado?.nome}" será removido do estoque. Essa ação não pode ser desfeita.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void excluir() },
    ]);
  }

  async function excluir() {
    if (!id || !empresaId) return;
    setErro(''); setExcluindo(true);
    try {
      const { data: apagados, error } = await supabase.from('produtos')
        .delete().eq('id', id).eq('empresa_id', empresaId).select('id');
      // Erro = produto tem movimentações/vendas/comandas vinculadas (FK). 0 linhas sem erro = só a
      // dona apaga (RLS). Nos dois casos desativa em vez de excluir.
      if (error || !apagados || apagados.length === 0) {
        const { data: desativados, error: errDesativar } = await supabase.from('produtos')
          .update({ ativo: false }).eq('id', id).eq('empresa_id', empresaId).select('id');
        if (errDesativar || !desativados || desativados.length === 0) {
          setErro(mensagemErroBanco(errDesativar ?? { code: '42501' }, 'desativar este produto'));
          return;
        }
      }
      await invalidarEstoque(qc, empresaId);
      router.back();
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <TelaFormulario titulo={gravado?.nome || 'Editar produto'} rotulo="Estoque" voltar={voltar} carregando={carregando}
      apoio={gravado ? `${rotuloCategoriaProduto(gravado.categoria)}, ${gravado.tipo === 'venda' ? 'para vender' : 'uso em atendimento'}` : undefined}
      acoesTopo={gravado ? <BotaoTopo icone={Trash2} rotulo="Excluir produto" onPress={confirmarExcluir} /> : undefined}
      acao={{ texto: 'Salvar alterações', onPress: () => void salvar(), carregando: salvando, disabled: excluindo || !campos.nome.trim() }}
      antesDoBotao={erro ? <Erro texto={erro} /> : undefined}>
      {gravado && (
        <>
          <Painel style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 }}>
            <IconeProduto produto={campos.tipo === 'venda' ? { nome: campos.nome, ...campos.icone } : { nome: campos.nome }} largura={64} altura={64} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: C.text }}>{formatarQuantidadeBR(gravado.estoque_atual)} {gravado.unidade}</Text>
                {gravado.custo > 0 && <SecretText style={{ fontFamily: F.semi, fontSize: 14, color: C.text2 }}>{formatarMoeda(Math.max(gravado.estoque_atual, 0) * gravado.custo)}</SecretText>}
              </View>
              <MedidorEstoque atual={gravado.estoque_atual} minimo={gravado.estoque_minimo} />
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>
                {gravado.estoque_minimo > 0 ? `Mínimo ${formatarQuantidadeBR(gravado.estoque_minimo)} ${gravado.unidade}` : 'Sem quantidade mínima'}
              </Text>
            </View>
          </Painel>
          <CamposProduto campos={campos} original={gravado} mudar={p => { setErro(''); setCampos(c => ({ ...c, ...p })); }} />
        </>
      )}
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(EditarProdutoScreen);
