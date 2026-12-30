import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { formatValorMonetarioInput, parseValorMonetario, dividirValorCompra } from '@shared/despesas';
import {
  montarRetiradaSociaInsert,
  type RetiradaSociaTipo, type MetodoPagamentoRetirada,
} from '@shared/retiradas-socia';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';
import { comTemaDoUsuario } from '@/lib/tema';
import { Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Campo, Opcoes } from '@/components/Pecas';

const METODOS: { key: MetodoPagamentoRetirada; label: string }[] = [
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'pix', label: 'PIX / Transf.' },
  { key: 'credito', label: 'Crédito' },
  { key: 'debito', label: 'Débito' },
  { key: 'cortesia', label: 'Cortesia' },
];

function bancoParaData(iso: string | null | undefined): string {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function NovaRetirada() {
  const { empresaAtiva, user } = useAuthStore();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editando = !!id;

  const [tipo, setTipo] = useState<RetiradaSociaTipo>('emprestimo');
  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [descricao, setDescricao] = useState('');
  const [metodo, setMetodo] = useState<MetodoPagamentoRetirada | null>(null);
  const [parcelado, setParcelado] = useState(false);
  const [totalParcelas, setTotalParcelas] = useState('');
  const [valorParcela, setValorParcela] = useState('');
  const [primeiraParcela, setPrimeiraParcela] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(editando);

  useEffect(() => {
    if (!editando) return;
    (async () => {
      const { data: r } = await supabase.from('retiradas_socia').select('*').eq('id', id).single();
      if (r) {
        setTipo(r.tipo);
        setValor(formatValorMonetarioInput(Number(r.valor)));
        setData(bancoParaData(r.data));
        setDescricao(r.descricao ?? '');
        setMetodo(r.metodo ?? null);
        setParcelado(!!r.parcelado);
        setTotalParcelas(r.total_parcelas ? String(r.total_parcelas) : '');
        setValorParcela(r.valor_parcela ? formatValorMonetarioInput(Number(r.valor_parcela)) : '');
        setPrimeiraParcela(bancoParaData(r.primeira_parcela_em));
      }
      setCarregando(false);
    })();
  }, [id]);

  const valorNum = parseValorMonetario(valor);
  const nParc = parseInt(totalParcelas, 10) || 0;
  const sugestaoParcela = valorNum && nParc >= 2 ? formatValorMonetarioInput(dividirValorCompra(valorNum, nParc).valorBase) : '';

  async function salvar() {
    if (!empresaAtiva) return;
    const built = montarRetiradaSociaInsert({
      empresaId: empresaAtiva.id, tipo, valorInput: valor,
      data: diaDeDataBR(data) ?? '', descricao, metodo,
      parcelado: tipo === 'emprestimo' && parcelado,
      totalParcelasInput: totalParcelas,
      valorParcelaInput: valorParcela || sugestaoParcela,
      primeiraParcelaEm: diaDeDataBR(primeiraParcela) ?? '',
    }, user?.id ?? null);
    if (!built.ok) { Alert.alert('Não foi possível salvar', built.erro); return; }

    setSalvando(true);
    const p = built.payload;
    let error;
    if (editando) {
      ({ error } = await supabase.from('retiradas_socia').update({
        valor: p.valor, data: p.data, descricao: p.descricao, metodo: p.metodo,
        parcelado: p.parcelado, total_parcelas: p.total_parcelas,
        valor_parcela: p.valor_parcela, primeira_parcela_em: p.primeira_parcela_em,
      }).eq('id', id).select('id'));
    } else {
      ({ error } = await supabase.from('retiradas_socia').insert(p).select('id'));
    }
    setSalvando(false);
    if (error) { Alert.alert('Erro', 'Não foi possível salvar. Verifique se você é a dona da conta.'); return; }
    qc.invalidateQueries({ queryKey: ['fin-retiradas'] });
    router.back();
  }

  return (
    <TelaFormulario titulo={editando ? 'Editar lançamento' : 'Nova retirada'} rotulo={empresaAtiva?.nome} voltar={() => router.back()} carregando={carregando}
      acao={{ texto: 'Salvar', onPress: salvar, carregando: salvando }}>
      <Grupo titulo="O que saiu do caixa" apoio={editando ? 'O tipo não pode ser alterado. Para mudar, exclua e recrie.' : undefined}>
        <Campo titulo="Tipo">
          <Opcoes rotulo="Tipo" disabled={editando} marcada={(v) => tipo === v} aoEscolher={(v) => setTipo(v as RetiradaSociaTipo)}
            opcoes={[{ valor: 'emprestimo', rotulo: 'Empréstimo, devolve depois' }, { valor: 'retirada', rotulo: 'Retirada, não devolve' }]} />
        </Campo>
        <Entrada titulo="Valor" obrigatorio value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="0,00" />
        <Entrada titulo="Data" obrigatorio value={data} onChangeText={(v) => setData(mascararDataBR(v))} keyboardType="numeric" placeholder="DD/MM/AAAA" />
        <Entrada titulo="Descrição" value={descricao} onChangeText={setDescricao} placeholder="Ex.: uso pessoal" />
        <Campo titulo="De onde saiu (opcional)">
          <Opcoes rotulo="De onde saiu" opcoes={METODOS.map((m) => ({ valor: m.key, rotulo: m.label }))} marcada={(v) => metodo === v}
            aoEscolher={(v) => setMetodo(metodo === v ? null : v as MetodoPagamentoRetirada)} />
        </Campo>
      </Grupo>

      {tipo === 'emprestimo' && (
        <Grupo titulo="Devolução">
          <Campo titulo="Como volta">
            <Opcoes rotulo="Como volta" opcoes={[{ valor: 'avulsa', rotulo: 'Avulsa' }, { valor: 'parcelas', rotulo: 'Em parcelas' }]}
              marcada={(v) => (v === 'parcelas') === parcelado} aoEscolher={(v) => setParcelado(v === 'parcelas')} />
          </Campo>
          {parcelado && (
            <>
              <Entrada titulo="Nº de parcelas" obrigatorio value={totalParcelas} onChangeText={(v) => setTotalParcelas(v.replace(/\D/g, ''))} keyboardType="numeric" placeholder="Ex.: 3" />
              <Entrada titulo="Valor da parcela" value={valorParcela} onChangeText={setValorParcela} keyboardType="decimal-pad" placeholder={sugestaoParcela || '0,00'}
                apoio="Em branco, divide o valor pelas parcelas." />
              <Entrada titulo="1ª parcela em" obrigatorio value={primeiraParcela} onChangeText={(v) => setPrimeiraParcela(mascararDataBR(v))} keyboardType="numeric" placeholder="DD/MM/AAAA" />
            </>
          )}
        </Grupo>
      )}
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(NovaRetirada);
