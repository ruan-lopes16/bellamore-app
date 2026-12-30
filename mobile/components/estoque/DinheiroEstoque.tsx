/** Aba "Dinheiro" do Estoque no app (igual ao web; exige `financeiro.ver`). */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Banknote, CheckCircle2, PackageCheck } from 'lucide-react-native';
import { useTema } from '@/lib/tema';
import { useDinheiroEstoque } from '@/hooks/useEstoque';
import { Sk } from '@/components/Esqueleto';
import { Atalho, Erro, F, Linha, Numeros, Painel, QuadroIcone, TituloPainel, Vazio } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { formatarMoeda } from '@shared/moeda';
import { GRUPOS_MOTIVO } from '@shared/estoque-motivos';
import { chaveMesBRT, hojeBRT, rotuloDataBR, rotuloMesAno, somarMeses } from '@shared/periodos';

export function DinheiroEstoque({ valorParado, onFinanceiro }: {
  /** Valor do estoque a preço de custo; null enquanto carrega ou com erro. */
  valorParado: number | null;
  onFinanceiro: () => void;
}) {
  const { C } = useTema();
  const [mes, setMes] = useState(() => chaveMesBRT(new Date()));
  const { data: dados, error, refetch } = useDinheiroEstoque(mes);
  const hoje = hojeBRT();
  const erro = error ? (error instanceof Error ? error.message : 'Não foi possível carregar o dinheiro do estoque.') : '';
  const valor = (v: number | null) => (v === null ? '—' : formatarMoeda(v));
  const maior = Math.max(1, ...(dados?.motivos.map(m => m.custo) ?? []));
  const linhas = { paddingHorizontal: 16, paddingBottom: 16, gap: 10 } as const;

  return (
    <View style={{ gap: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row' }}>
        <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => setMes(m => somarMeses(m, -1))}
          onSeguinte={mes < chaveMesBRT(new Date()) ? () => setMes(m => somarMeses(m, 1)) : null} />
      </View>
      {!!erro && <Painel style={{ padding: 16 }}><Erro texto={erro} aoTentar={() => { refetch(); }} /></Painel>}
      <Numeros itens={[
        { rotulo: 'Parado em produtos', valor: valor(valorParado), sigiloso: valorParado !== null, apoio: 'Hoje, a preço de custo' },
        { rotulo: 'Compras pagas', valor: valor(dados?.pagas ?? null), sigiloso: !!dados, apoio: 'Saiu do caixa neste mês' },
        { rotulo: 'Falta pagar', valor: valor(dados?.aPagar ?? null), sigiloso: !!dados, apoio: 'Todas as contas de produtos em aberto' },
        { rotulo: 'Ganho com revenda', valor: valor(dados ? dados.vendas - dados.custoVendido : null), sigiloso: !!dados,
          apoio: dados ? <SecretText style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{`Vendeu ${formatarMoeda(dados.vendas)}, custou ${formatarMoeda(dados.custoVendido)}`}</SecretText> : undefined },
      ]} />

      {!erro && (
        <>
          <Painel>
            <TituloPainel titulo="Para onde foi, sem ser venda" apoio="A preço de custo. É só para acompanhar: o gasto já entrou no lucro quando a compra foi paga." />
            {!dados ? <View style={linhas}><Sk h={14} /><Sk h={14} w="70%" /></View> : dados.motivos.length === 0 ? <Vazio icone={PackageCheck} titulo="Nenhuma saída neste mês." /> : (
              <View style={{ ...linhas, gap: 18, paddingTop: 6 }}>
                {GRUPOS_MOTIVO.filter(g => dados.motivos.some(m => m.grupo === g.key)).map(g => {
                  const lista = dados.motivos.filter(m => m.grupo === g.key);
                  return (
                    <View key={g.key} style={{ gap: 10 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                        <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{g.rotulo}</Text>
                        <SecretText style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{formatarMoeda(lista.reduce((soma, m) => soma + m.custo, 0))}</SecretText>
                      </View>
                      {lista.map(m => (
                        <View key={m.key}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                            <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, color: C.text2 }}>{m.rotulo} ({m.saidas})</Text>
                            <SecretText style={{ fontFamily: F.semi, fontSize: 14, color: C.text2 }}>{formatarMoeda(m.custo)}</SecretText>
                          </View>
                          <View style={{ height: 7, borderRadius: 4, backgroundColor: C.trilho, marginTop: 5 }}>
                            <View style={{ height: 7, borderRadius: 4, width: `${(m.custo / maior) * 100}%`, backgroundColor: g.key === 'perda' ? C.rose : C.accent }} />
                          </View>
                        </View>
                      ))}
                    </View>
                  );
                })}
              </View>
            )}
          </Painel>

          <Painel>
            <TituloPainel titulo="Contas de produtos a pagar" acao={dados && dados.proximas.length > 0
              ? <Atalho texto={dados.proximas.length > 6 ? `Mais ${dados.proximas.length - 6} no Financeiro` : 'Abrir Financeiro'} onPress={onFinanceiro} /> : undefined} />
            {!dados ? <View style={linhas}><Sk h={14} /><Sk h={14} w="70%" /></View> : dados.proximas.length === 0 ? <Vazio icone={CheckCircle2} titulo="Nada a pagar." /> : (
              dados.proximas.slice(0, 6).map((d, i) => {
                const atrasada = !!d.vencimento && d.vencimento < hoje;
                return (
                  <Linha key={d.id} primeira={i === 0} antes={<QuadroIcone icone={Banknote} tom={atrasada ? 'rosa' : 'ambar'} />} titulo={`${d.descricao}${d.parcela ? ` (${d.parcela})` : ''}`}
                    depois={<SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(d.valor)}</SecretText>}>
                    <Text style={{ fontFamily: atrasada ? F.semi : F.normal, fontSize: 13.5, color: atrasada ? C.rose : C.text3 }}>{d.vencimento ? `${atrasada ? 'Venceu' : 'Vence'} em ${rotuloDataBR(d.vencimento)}` : 'Sem vencimento'}</Text>
                  </Linha>
                );
              })
            )}
          </Painel>
        </>
      )}
    </View>
  );
}
