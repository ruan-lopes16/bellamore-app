/**
 * Visão Geral do Financeiro no app (pedido do dono, 2026-12): o total de um intervalo, por padrão do
 * primeiro registro do estúdio até hoje, com as datas ajustáveis; demonstrativo somado + mês a mês.
 * Mesma conta do web (`visaoGeralFinanceira`, shared).
 */
import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useTema } from '@/lib/tema';
import { SecretText } from '@/components/Secret';
import { useInicioDosRegistros } from '@/hooks/useRelatorios';
import { formatarMoeda } from '@shared/moeda';
import { atalhosVisaoGeral, hojeBRT, limitesDias } from '@shared/periodos';
import { visaoGeralFinanceira } from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros } from '@shared/kpis-financeiros-consultas';
import { SkNumeros, SkLista } from '@/components/Esqueleto';

const isoParaBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function mascaraData(v: string) {
  const n = v.replace(/\D/g, '').slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}

/** 'DD/MM/AAAA' → 'yyyy-MM-dd'; null se incompleta ou inexistente (31/02). */
function paraIsoBR(v: string): string | null {
  const p = v.split('/');
  if (p.length !== 3 || p[0].length !== 2 || p[1].length !== 2 || p[2].length !== 4) return null;
  const iso = `${p[2]}-${p[1]}-${p[0]}`;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() !== Number(p[2]) || d.getMonth() + 1 !== Number(p[1]) || d.getDate() !== Number(p[0])) return null;
  return iso;
}

export function VisaoGeralFinanceiro() {
  const { C } = useTema();
  const empresaId = useAuthStore(s => s.empresaAtiva?.id);
  const hoje = hojeBRT();
  const inicioQ = useInicioDosRegistros(true);
  const inicio = inicioQ.data ?? (inicioQ.isError ? `${hoje.slice(0, 4)}-01-01` : null);
  const [iniStr, setIniStr] = useState('');
  const [fimStr, setFimStr] = useState(() => isoParaBR(hoje));
  useEffect(() => { if (inicio && !iniStr) setIniStr(isoParaBR(inicio)); }, [inicio, iniStr]);

  // Data incompleta ou impossível: mantém o último intervalo válido.
  const [valido, setValido] = useState<{ ini: string; fim: string } | null>(null);
  useEffect(() => {
    const ini = paraIsoBR(iniStr) ?? (iniStr ? null : inicio);
    let fim = paraIsoBR(fimStr);
    if (!ini || !fim) return;
    if (fim > hoje) fim = hoje;
    setValido({ ini: ini > fim ? fim : ini, fim });
  }, [iniStr, fimStr, inicio, hoje]);
  const invalida = (v: string) => v.length === 10 && !paraIsoBR(v);

  const limites = useMemo(() => (valido ? limitesDias(valido.ini, valido.fim) : null), [valido]);
  const dadosQ = useQuery({
    queryKey: ['fin-geral', empresaId, valido?.ini, valido?.fim],
    enabled: !!empresaId && !!limites,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarDadosFinanceiros(supabase, empresaId!, limites!),
  });
  const visao = useMemo(
    () => (dadosQ.data && limites ? visaoGeralFinanceira(dadosQ.data, limites) : null),
    [dadosQ.data, limites],
  );
  const carregando = !visao && !dadosQ.isError;

  const campo = { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, height: 38, justifyContent: 'center' as const };
  const txtCampo = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, width: 82 };
  const cartao = { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };
  const titulo = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 };

  const atalhos = atalhosVisaoGeral(hoje, inicio);
  const k = visao?.kpis;
  const linhas = k ? [
    { rotulo: 'Faturamento bruto',  valor: k.bruto,            forte: false },
    { rotulo: 'Taxas de cartão',    valor: -k.taxasCartao,     forte: false },
    { rotulo: 'Líquido após taxas', valor: k.liquidoAposTaxas, forte: true },
    { rotulo: 'Comissões',          valor: -k.comissoes,       forte: false },
    { rotulo: 'Despesas pagas',     valor: -k.despesas,        forte: false },
    { rotulo: 'Lucro do período',   valor: k.lucro,            forte: true },
  ] : [];

  return (
    <View style={{ marginHorizontal: 24, gap: 14 }}>
      {/* Filtros prontos (mesma lista do web) e, abaixo, as datas livres */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ marginHorizontal: -24 }}>
        <View style={{ width: 18 }} />
        {atalhos.map(a => {
          const on = paraIsoBR(iniStr) === a.ini && paraIsoBR(fimStr) === a.fim;
          return (
            <TouchableOpacity key={a.key} onPress={() => { setIniStr(isoParaBR(a.ini)); setFimStr(isoParaBR(a.fim)); }}
              accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ height: 34, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primary : C.surface }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: on ? '#fff' : C.text2 }}>{a.rotulo}</Text>
            </TouchableOpacity>
          );
        })}
        <View style={{ width: 18 }} />
      </ScrollView>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <View style={campo}>
            <TextInput value={iniStr} onChangeText={v => setIniStr(mascaraData(v))} placeholder="DD/MM/AAAA"
              placeholderTextColor={C.text4} keyboardType="numeric" maxLength={10} style={txtCampo} accessibilityLabel="Data inicial" />
          </View>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>até</Text>
          <View style={campo}>
            <TextInput value={fimStr} onChangeText={v => setFimStr(mascaraData(v))} placeholder="DD/MM/AAAA"
              placeholderTextColor={C.text4} keyboardType="numeric" maxLength={10} style={txtCampo} accessibilityLabel="Data final" />
          </View>
        </View>
        {(invalida(iniStr) || invalida(fimStr)) ? (
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.rose, marginTop: 6 }}>
            Data inválida. Use uma data que exista (DD/MM/AAAA).
          </Text>
        ) : inicio ? (
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3, marginTop: 6 }}>
            Primeiro registro do estúdio em {isoParaBR(inicio)}.
          </Text>
        ) : null}
      </View>

      {dadosQ.isError ? (
        <TouchableOpacity onPress={() => dadosQ.refetch()} activeOpacity={0.8}
          style={{ backgroundColor: C.redSoft, borderRadius: 12, padding: 14 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>
            Não foi possível carregar a visão geral. Toque para tentar de novo.
          </Text>
        </TouchableOpacity>
      ) : carregando ? (
        <View style={{ gap: 12, paddingVertical: 8 }}><SkNumeros n={2} style={{ marginHorizontal: 0 }} /><SkLista linhas={6} avatar={false} style={{ marginHorizontal: 0 }} /></View>
      ) : (
        <>
          {/* Demonstrativo do período */}
          <View style={cartao}>
            <Text style={titulo}>Total do período</Text>
            {linhas.map((l, i) => (
              <View key={l.rotulo} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border }}>
                <Text style={{ flexShrink: 1, fontFamily: l.forte ? 'PlusJakartaSans_600SemiBold' : 'PlusJakartaSans_400Regular', fontSize: 13.5, color: l.forte ? C.text : C.text2 }}>{l.rotulo}</Text>
                <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: l.rotulo === 'Lucro do período' ? 16 : 13.5, color: l.rotulo === 'Lucro do período' && l.valor < 0 ? C.rose : C.text }}>
                  {formatarMoeda(l.valor)}
                </SecretText>
              </View>
            ))}
            {k && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.border }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{`${k.atendimentos} atendimentos concluídos · ticket médio `}</Text>
                <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{formatarMoeda(k.ticketMedio)}</SecretText>
              </View>
            )}
          </View>

          {/* Mês a mês, mais recente primeiro */}
          <View style={cartao}>
            <Text style={titulo}>Mês a mês</Text>
            {visao!.meses.length === 0 ? (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3, textAlign: 'center', padding: 18 }}>Nenhum registro no período.</Text>
            ) : (
              <>
                <View style={{ flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.border }}>
                  <Text style={{ width: 64, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3 }}>Mês</Text>
                  <Text style={{ flex: 1, textAlign: 'right', fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3 }}>Faturamento</Text>
                  <Text style={{ flex: 1, textAlign: 'right', fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3 }}>Lucro</Text>
                </View>
                {visao!.meses.map((m, i) => (
                  <View key={m.chave} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border }}>
                    <Text style={{ width: 64, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text, textTransform: 'capitalize' }}>{m.rotuloAno}</Text>
                    <SecretText style={{ flex: 1, textAlign: 'right', fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}>{formatarMoeda(m.bruto)}</SecretText>
                    <SecretText style={{ flex: 1, textAlign: 'right', fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: m.lucro < 0 ? C.rose : C.text }}>{formatarMoeda(m.lucro)}</SecretText>
                  </View>
                ))}
              </>
            )}
          </View>
        </>
      )}
    </View>
  );
}
