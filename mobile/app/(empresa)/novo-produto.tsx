/** @file novo-produto.tsx Cadastro de produto (material ou para venda). */
import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { mensagemErroBanco } from '@shared/erros';
import { montarProduto } from '@shared/estoque';
import { camposIcone, erroIconeSemColuna } from '@shared/icone-produto';
import { CamposProduto, invalidarEstoque, PRODUTO_VAZIO, useUnidadeInicial, type CamposDoProduto } from '@/components/estoque/CamposProduto';
import { TelaFormulario } from '@/components/Formulario';
import { Erro } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { comTemaDoUsuario } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

function NovoProdutoScreen() {
  const { empresaAtiva } = useAuthStore();
  const qc = useQueryClient();
  const unidadeInicial = useUnidadeInicial();
  const [campos, setCampos] = useState<CamposDoProduto>(PRODUTO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const salvandoRef = useRef(false);

  async function salvar() {
    if (!empresaAtiva || salvandoRef.current) return;
    const r = montarProduto({ ...campos, unidade: campos.unidade || unidadeInicial }, { empresaId: empresaAtiva.id, editando: false });
    if ('erro' in r) { setErro(r.erro); return; }
    salvandoRef.current = true;
    setErro(''); setSalvando(true);
    try {
      const { error } = await supabase.from('produtos').insert({ ...r.payload, ...(campos.tipo === 'venda' ? camposIcone(campos.icone) : {}) });
      if (error) { setErro(erroIconeSemColuna(error) ?? mensagemErroBanco(error, 'cadastrar produto')); return; }
      await invalidarEstoque(qc, empresaAtiva.id);
      router.back();
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  return (
    <TelaFormulario titulo="Novo produto" rotulo="Estoque" voltar={() => router.back()}
      acao={{ texto: 'Cadastrar produto', onPress: () => void salvar(), carregando: salvando, disabled: !campos.nome.trim() }}
      antesDoBotao={erro ? <Erro texto={erro} /> : undefined}>
      <CamposProduto campos={campos} mudar={p => { setErro(''); setCampos(c => ({ ...c, ...p })); }} />
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(NovoProdutoScreen);
