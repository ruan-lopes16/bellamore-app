/**
 * @file (profissional)/comissoes.tsx
 * Minhas comissões: os números do período e as comissões uma a uma. Mesma fonte, períodos e regras
 * da gestão e do web (ComissoesProfissionalView).
 */
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { hojeBRT, datasDoPeriodo, limitesPeriodoComissao, PERIODOS_COMISSAO, rotuloPeriodoComissao, type PeriodoComissao } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';

import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { ListaComissoes, useFiltroComissoes } from '@/components/comissoes/ListaComissoes';
import { SkLista, SkNumeros } from '@/components/Esqueleto';
import { Erro, F, Numeros, Painel } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { SmoothTabs } from '@/components/SmoothTabs';
import { useComissoesProfissional, useResumoComissoes } from '@/hooks/useProfissional';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';

function Comissoes() {
  const { C } = useTema();
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const lista = useFiltroComissoes();
  // Períodos de calendário em Brasília, iguais ao web (nunca o futuro).
  const l = limitesPeriodoComissao(periodo, hojeBRT(), deslocamento);

  const { data: itens = [], isLoading, isError: erroLista, error: errLista, refetch } = useComissoesProfissional(l);
  const { data: resumo, isLoading: carregandoResumo, isError: erroResumo, error: errResumo, refetch: refetchResumo } = useResumoComissoes(l);
  const erro = erroResumo || erroLista;
  // Sem número (erro, carregando ou sem resumo): "—", nunca zeros enganosos.
  const semNumero = erro || isLoading || carregandoResumo || !resumo;
  const fmtRes = (n: number) => (semNumero ? '—' : formatarMoeda(n));

  const onRefresh = useCallback(() => { refetch(); refetchResumo(); }, [refetch, refetchResumo]);
  const apoio = { fontFamily: F.normal, fontSize: 12.5, color: C.text3 } as const;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Minha conta" titulo="Minhas comissões" apoio={datasDoPeriodo(l)}>
            {/* Período: opções e navegação (nunca o futuro) */}
            <SmoothTabs style={{ width: '100%' }} tabs={PERIODOS_COMISSAO} active={periodo} onChange={k => { setPeriodo(k as PeriodoComissao); setDeslocamento(0); }} />
            <SeletorMes rotulo={rotuloPeriodoComissao(periodo, l)}
              onAnterior={() => setDeslocamento(d => d - 1)}
              onSeguinte={deslocamento < 0 ? () => setDeslocamento(d => d + 1) : null} />
          </CabecalhoTela>
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
          {erro ? (
            <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
              <Erro texto={`Não foi possível carregar suas comissões. ${[errResumo, errLista].filter(Boolean).map(e => (e as Error).message)[0] ?? 'Falha ao buscar os dados.'}`} aoTentar={onRefresh} />
            </Painel>
          ) : semNumero ? (
            <><SkNumeros n={4} style={{ marginHorizontal: 0 }} /><SkLista linhas={4} avatar={false} style={{ marginHorizontal: 0 }} /></>
          ) : (
            <>
              <Numeros itens={[
                { rotulo: 'Bruto produzido', valor: fmtRes(resumo.faturamentoBruto), sigiloso: true, apoio: `${resumo.atendimentos} ${resumo.atendimentos === 1 ? 'atendimento' : 'atendimentos'}` },
                { rotulo: 'Total comissão', valor: fmtRes(resumo.total), sigiloso: true, apoio: <Text style={apoio}>Comissão média{'\n'}<SecretText style={apoio}>{fmtRes(resumo.ticketMedio)}</SecretText></Text> },
                { rotulo: 'Recebido', valor: fmtRes(resumo.pago), sigiloso: true, tom: resumo.pago > 0 ? 'verde' : undefined },
                { rotulo: 'A receber', valor: fmtRes(resumo.pendente), sigiloso: true, tom: resumo.pendente > 0 ? 'ambar' : undefined },
              ]} />
              <ListaComissoes itens={itens} periodo={periodo} controle={lista} />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Comissoes);
