/** Aba "Dinheiro" do Estoque no app (igual ao web; exige `financeiro.ver`). */
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTema } from '@/lib/tema';
import { useDinheiroEstoque } from '@/hooks/useEstoque';
import { SkLista } from '@/components/Esqueleto';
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
  const texto = (size: number, cor: string, forte = false) =>
    ({ fontFamily: forte ? 'PlusJakartaSans_600SemiBold' : 'PlusJakartaSans_400Regular', fontSize: size, color: cor }) as const;
  const painel = { marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };
  const cartoes: { rotulo: string; valor: number | null; apoio: string }[] = [
    { rotulo: 'Parado em produtos', valor: valorParado, apoio: 'O que tem hoje, a preço de custo' },
    { rotulo: 'Compras pagas', valor: dados?.pagas ?? null, apoio: 'Saiu do caixa neste mês' },
    { rotulo: 'Falta pagar', valor: dados?.aPagar ?? null, apoio: 'Todas as contas de produtos em aberto' },
    { rotulo: 'Ganho com revenda', valor: dados ? dados.vendas - dados.custoVendido : null, apoio: dados ? `Vendeu ${formatarMoeda(dados.vendas)}, custou ${formatarMoeda(dados.custoVendido)}` : '' },
  ];
  const maior = Math.max(1, ...(dados?.motivos.map(m => m.custo) ?? []));
  const titulo = { ...texto(15, C.text, true), marginHorizontal: 16, marginTop: 22, marginBottom: 6 };

  return (
    <View>
      <View style={{ marginHorizontal: 16, marginBottom: 12, flexDirection: 'row' }}>
        <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => setMes(m => somarMeses(m, -1))}
          onSeguinte={mes < chaveMesBRT(new Date()) ? () => setMes(m => somarMeses(m, 1)) : null} />
      </View>
      {!!erro && (
        <View style={{ ...painel, padding: 14, gap: 8, marginBottom: 12 }}>
          <Text accessibilityRole="alert" style={texto(13, C.redTexto)}>{erro}</Text>
          <TouchableOpacity onPress={() => { refetch(); }}><Text style={texto(13, C.primaryTexto, true)}>Tentar de novo</Text></TouchableOpacity>
        </View>
      )}
      <View style={painel}>
        {cartoes.map((c, i) => (
          <View key={c.rotulo} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.bg }}>
            <View style={{ flex: 1 }}>
              <Text style={texto(13.5, C.text, true)}>{c.rotulo}</Text>
              {!!c.apoio && <SecretText style={{ ...texto(12, C.text3), marginTop: 2 }}>{c.apoio}</SecretText>}
            </View>
            {c.valor === null ? <Text style={texto(17, C.text4, true)}>—</Text> : <SecretText style={texto(17, C.text, true)}>{formatarMoeda(c.valor)}</SecretText>}
          </View>
        ))}
      </View>

      {!erro && (
        <>
          <Text style={titulo}>Para onde foi, sem ser venda</Text>
          <Text style={{ ...texto(12.5, C.text3), marginHorizontal: 16, marginBottom: 10 }}>
            A preço de custo. É só para acompanhar: o gasto já entrou no lucro quando a compra foi paga.
          </Text>
          {!dados ? <SkLista linhas={3} /> : dados.motivos.length === 0 ? <Text style={{ ...texto(13.5, C.text3), marginHorizontal: 16 }}>Nenhuma saída neste mês.</Text> : (
            <View style={{ ...painel, padding: 14, gap: 16 }}>
              {GRUPOS_MOTIVO.filter(g => dados.motivos.some(m => m.grupo === g.key)).map(g => {
                const lista = dados.motivos.filter(m => m.grupo === g.key);
                return (
                  <View key={g.key} style={{ gap: 10 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={texto(13.5, C.text, true)}>{g.rotulo}</Text>
                      <SecretText style={texto(13.5, C.text, true)}>{formatarMoeda(lista.reduce((s, m) => s + m.custo, 0))}</SecretText>
                    </View>
                    {lista.map(m => (
                      <View key={m.key}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                          <Text style={{ ...texto(13, C.text2), flex: 1 }}>{m.rotulo} ({m.saidas})</Text>
                          <SecretText style={texto(13, C.text2)}>{formatarMoeda(m.custo)}</SecretText>
                        </View>
                        <View style={{ height: 6, borderRadius: 3, backgroundColor: C.bg, marginTop: 4 }}>
                          <View style={{ height: 6, borderRadius: 3, width: `${(m.custo / maior) * 100}%`, backgroundColor: g.key === 'perda' ? C.rose : C.primary }} />
                        </View>
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>
          )}

          <Text style={{ ...titulo, marginBottom: 10 }}>Contas de produtos a pagar</Text>
          {!dados ? <SkLista linhas={3} /> : dados.proximas.length === 0 ? <Text style={{ ...texto(13.5, C.text3), marginHorizontal: 16 }}>Nada a pagar.</Text> : (
            <View style={painel}>
              {dados.proximas.slice(0, 6).map((d, i) => {
                const atrasada = !!d.vencimento && d.vencimento < hoje;
                return (
                  <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.bg }}>
                    <View style={{ flex: 1 }}>
                      <Text style={texto(13.5, C.text)}>{d.descricao}{d.parcela ? ` (${d.parcela})` : ''}</Text>
                      <Text style={{ ...texto(12, atrasada ? C.rose : C.text3), marginTop: 2 }}>{d.vencimento ? `${atrasada ? 'Venceu' : 'Vence'} em ${rotuloDataBR(d.vencimento)}` : 'Sem vencimento'}</Text>
                    </View>
                    <SecretText style={texto(13.5, C.text, true)}>{formatarMoeda(d.valor)}</SecretText>
                  </View>
                );
              })}
              <TouchableOpacity onPress={onFinanceiro} style={{ minHeight: 46, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: C.bg }}>
                <Text style={texto(13, C.primaryTexto, true)}>{dados.proximas.length > 6 ? `Ver mais ${dados.proximas.length - 6} no Financeiro` : 'Abrir Financeiro'}</Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}
    </View>
  );
}
