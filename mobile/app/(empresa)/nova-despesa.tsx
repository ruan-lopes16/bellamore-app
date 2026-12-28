import { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { calcularRecorrenciaAtePorParcelas, clampParcelaAtual, dividirValorCompra } from '@shared/despesas';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';
import { comTemaDoUsuario } from '@/lib/tema';
import { Alternar, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Campo, Opcoes } from '@/components/Pecas';

// ── Constantes ───────────────────────────────────────────────

const CATEGORIAS = [
  'Aluguel', 'Energia', 'Água', 'Internet', 'Produtos / Insumos',
  'Manutenção', 'Marketing', 'Contabilidade', 'Outros',
];

const PERIODICIDADES = [
  { key: 'semanal', label: 'Semanal' },
  { key: 'mensal', label: 'Mensal' },
  { key: 'trimestral', label: 'Trimestral' },
  { key: 'semestral', label: 'Semestral' },
  { key: 'anual', label: 'Anual' },
];

// ── Tela ─────────────────────────────────────────────────────

function NovaDespesa() {
  const { empresaAtiva } = useAuthStore();
  const qc = useQueryClient();

  const [descricao, setDescricao]       = useState('');
  const [valor, setValor]               = useState('');
  const [categoria, setCategoria]       = useState('');
  const [recorrente, setRecorrente]     = useState(false);
  const [periodicidade, setPeriodicidade] = useState<'mensal' | 'semanal' | 'trimestral' | 'semestral' | 'anual'>('mensal');
  const [vencimento, setVencimento]     = useState('');
  const [recorrenciaAte, setRecorrenciaAte] = useState('');
  const [modoRepeticao, setModoRepeticao] = useState<'data' | 'parcelas'>('data');
  const [quantidadeParcelas, setQuantidadeParcelas] = useState('');
  const [contratoEmAndamento, setContratoEmAndamento] = useState(false);
  const [parcelaAtualInput, setParcelaAtualInput] = useState('');
  const [modoValor, setModoValor] = useState<'parcela' | 'total'>('parcela');
  const [valorTotalCompra, setValorTotalCompra] = useState('');
  const [salvando, setSalvando]         = useState(false);

  const totalParcelasPreview = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
  const valorTotalCompraPreviewNum = parseFloat(valorTotalCompra.replace(',', '.'));
  const valorCalculadoPreview = recorrente && periodicidade === 'mensal' && modoValor === 'total' && totalParcelasPreview > 0 && !isNaN(valorTotalCompraPreviewNum) && valorTotalCompraPreviewNum > 0
    ? dividirValorCompra(valorTotalCompraPreviewNum, totalParcelasPreview).valorParcelaAtual
    : null;

  const podeSalvar = descricao.trim().length > 1 && (valorCalculadoPreview !== null || parseFloat(valor.replace(',', '.')) > 0);

  async function salvar() {
    if (!podeSalvar || !empresaAtiva) return;
    if (vencimento && !diaDeDataBR(vencimento)) { Alert.alert('Data inválida', 'Confira a data de vencimento. Use DD/MM/AAAA.'); return; }
    setSalvando(true);

    const vencimentoBanco = diaDeDataBR(vencimento);
    const totalParcelasNum = modoRepeticao === 'parcelas' ? (parseInt(quantidadeParcelas, 10) || 0) : 0;
    const parcelaAtualNumRaw = contratoEmAndamento ? (parseInt(parcelaAtualInput, 10) || 1) : 1;
    const parcelaAtualNum = totalParcelasNum > 0 ? clampParcelaAtual(parcelaAtualNumRaw, totalParcelasNum) : parcelaAtualNumRaw;
    const usaValorDividido = recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas' && modoValor === 'total';
    if (recorrente && periodicidade === 'mensal' && modoRepeticao === 'parcelas') {
      if (totalParcelasNum < 1) {
        setSalvando(false);
        Alert.alert('Quantidade inválida', 'Informe a quantidade de parcelas.');
        return;
      }
      if (!vencimentoBanco) {
        setSalvando(false);
        Alert.alert('Vencimento obrigatório', 'Informe a data de vencimento para calcular o término das parcelas.');
        return;
      }
    }
    let valorFinal: number;
    let valorTotalCompraNum: number | null = null;
    if (usaValorDividido) {
      valorTotalCompraNum = parseFloat(valorTotalCompra.replace(',', '.'));
      if (isNaN(valorTotalCompraNum) || valorTotalCompraNum <= 0) {
        setSalvando(false);
        Alert.alert('Valor inválido', 'Informe o valor total da compra.');
        return;
      }
      valorFinal = dividirValorCompra(valorTotalCompraNum, totalParcelasNum || 1).valorParcelaAtual;
    } else {
      valorFinal = parseFloat(valor.replace(',', '.'));
      if (isNaN(valorFinal) || valorFinal <= 0) {
        setSalvando(false);
        Alert.alert('Valor inválido', 'Informe um valor maior que zero.');
        return;
      }
    }
    const usaParcelas = periodicidade === 'mensal' && modoRepeticao === 'parcelas' && totalParcelasNum > 0 && !!vencimentoBanco;
    if (recorrente && !usaParcelas && recorrenciaAte && !diaDeDataBR(recorrenciaAte)) {
      setSalvando(false);
      Alert.alert('Data inválida', 'Confira até quando a despesa se repete. Use DD/MM/AAAA.');
      return;
    }
    const recorrenciaAteFinal = usaParcelas
      ? calcularRecorrenciaAtePorParcelas(vencimentoBanco!, totalParcelasNum, parcelaAtualNum)
      : diaDeDataBR(recorrenciaAte);

    const { error } = await supabase.from('despesas').insert({
      empresa_id:      empresaAtiva.id,
      descricao:       descricao.trim(),
      categoria:       categoria || null,
      valor:           valorFinal,
      recorrente,
      periodicidade:   recorrente ? periodicidade : null,
      data_vencimento: vencimentoBanco,
      recorrencia_ate: recorrente ? recorrenciaAteFinal : null,
      parcela_atual:   recorrente && usaParcelas ? parcelaAtualNum : null,
      total_parcelas:  recorrente && usaParcelas ? totalParcelasNum : null,
      valor_total_compra: usaValorDividido ? valorTotalCompraNum : null,
      status:          'pendente',
    });

    setSalvando(false);
    if (error) { Alert.alert('Erro', error.message); return; }

    invalidarFinanceiro(qc);
    Alert.alert('Despesa registrada!', descricao, [
      { text: 'OK', onPress: () => router.back() },
    ]);
  }

  return (
    <TelaFormulario titulo="Nova despesa" rotulo={empresaAtiva?.nome} voltar={() => router.back()}
      acao={{ texto: 'Registrar despesa', onPress: salvar, disabled: !podeSalvar, carregando: salvando }}>
      <Grupo titulo="Despesa">
        <Entrada titulo="Descrição" obrigatorio value={descricao} onChangeText={setDescricao} placeholder="Ex.: aluguel do espaço" autoCapitalize="sentences" />
        <Entrada titulo="Valor" obrigatorio keyboardType="numeric" placeholder="0,00" onChangeText={setValor}
          value={valorCalculadoPreview !== null ? valorCalculadoPreview.toFixed(2).replace('.', ',') : valor}
          editable={valorCalculadoPreview === null} apoio={valorCalculadoPreview !== null ? 'Calculado pelo valor total da compra.' : undefined} />
        <Entrada titulo="Data de vencimento" value={vencimento} onChangeText={(v) => setVencimento(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" />
        <Campo titulo="Categoria">
          <Opcoes rotulo="Categoria" opcoes={CATEGORIAS} marcada={(c) => categoria === c} aoEscolher={(c) => setCategoria(c === categoria ? '' : c)} />
        </Campo>
      </Grupo>

      <Grupo>
        <Alternar titulo="Despesa recorrente" apoio="Repete sozinha no período escolhido" valor={recorrente} aoMudar={setRecorrente} />
        {recorrente && (
          <>
            <Campo titulo="Repete">
              <Opcoes rotulo="Repete" opcoes={PERIODICIDADES.map((p) => ({ valor: p.key, rotulo: p.label }))} marcada={(p) => periodicidade === p} aoEscolher={(p) => setPeriodicidade(p as typeof periodicidade)} />
            </Campo>
            {periodicidade === 'mensal' && (
              <Campo titulo="Repetir até (opcional)">
                <Opcoes rotulo="Repetir até" opcoes={[{ valor: 'data', rotulo: 'Por data' }, { valor: 'parcelas', rotulo: 'Por quantidade de parcelas' }]}
                  marcada={(m) => modoRepeticao === m} aoEscolher={(m) => setModoRepeticao(m as typeof modoRepeticao)} />
              </Campo>
            )}
            {periodicidade === 'mensal' && modoRepeticao === 'parcelas' ? (
              <>
                <Entrada titulo="Quantidade de parcelas" value={quantidadeParcelas} onChangeText={setQuantidadeParcelas} keyboardType="numeric" placeholder="Ex.: 12" />
                <Campo titulo="Contrato">
                  <Opcoes rotulo="Contrato" opcoes={[{ valor: 'novo', rotulo: 'Novo' }, { valor: 'andamento', rotulo: 'Já em andamento' }]}
                    marcada={(v) => (v === 'andamento') === contratoEmAndamento} aoEscolher={(v) => setContratoEmAndamento(v === 'andamento')} />
                </Campo>
                {contratoEmAndamento && (
                  <Entrada titulo="Parcela atual" value={parcelaAtualInput} onChangeText={setParcelaAtualInput} keyboardType="numeric" placeholder="Ex.: 4" />
                )}
                <Campo titulo="Informar">
                  <Opcoes rotulo="Informar" opcoes={[{ valor: 'parcela', rotulo: 'Valor da parcela' }, { valor: 'total', rotulo: 'Valor total da compra' }]}
                    marcada={(m) => modoValor === m} aoEscolher={(m) => setModoValor(m as typeof modoValor)} />
                </Campo>
                {modoValor === 'total' && (
                  <Entrada titulo="Valor total da compra" value={valorTotalCompra} onChangeText={setValorTotalCompra} keyboardType="numeric" placeholder="0,00" />
                )}
              </>
            ) : (
              <Entrada titulo={periodicidade === 'mensal' ? 'Última data' : 'Repetir até (opcional)'} value={recorrenciaAte} onChangeText={(v) => setRecorrenciaAte(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" />
            )}
          </>
        )}
      </Grupo>
    </TelaFormulario>
  );
}

export default comTemaDoUsuario(NovaDespesa);
