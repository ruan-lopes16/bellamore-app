/**
 * Visão Geral do Financeiro no app (pedido do dono, 2026-12): o total de um intervalo, por padrão do
 * primeiro registro do estúdio até hoje, com as datas ajustáveis; demonstrativo somado + mês a mês.
 * Mesma conta do web (`visaoGeralFinanceira`, shared).
 */
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { CalendarDays, ChevronRight } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useTema } from '@/lib/tema';
import { SecretText } from '@/components/Secret';
import { useInicioDosRegistros } from '@/hooks/useRelatorios';
import { formatarMoeda } from '@shared/moeda';
import { atalhosVisaoGeral, hojeBRT, limitesDias, rotuloMesAno } from '@shared/periodos';
import { linhasDemonstrativo } from '@shared/demonstrativo-financeiro';
import { getFechamentoForMonth } from '@shared/fechamentos-mensais';
import { visaoGeralFinanceira } from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros } from '@shared/kpis-financeiros-consultas';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';
import { SkNumeros, SkLista } from '@/components/Esqueleto';
import { Entrada } from '@/components/Formulario';
import { Cascata } from '@/components/financeiro/Cascata';
import { Erro, F, Filtros, Linha, Numeros, Painel, TituloPainel, Vazio } from '@/components/Pecas';

const isoParaBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function VisaoGeralFinanceiro({ onAbrirMes }: { /** Tocar num mês da lista ('yyyy-MM'). */ onAbrirMes: (chave: string) => void }) {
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
    const ini = diaDeDataBR(iniStr) ?? (iniStr ? null : inicio);
    let fim = diaDeDataBR(fimStr);
    if (!ini || !fim) return;
    if (fim > hoje) fim = hoje;
    setValido({ ini: ini > fim ? fim : ini, fim });
  }, [iniStr, fimStr, inicio, hoje]);
  const invalida = (v: string) => v.length === 10 && !diaDeDataBR(v);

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

  const atalhos = atalhosVisaoGeral(hoje, inicio);
  const escolhido = atalhos.find(a => diaDeDataBR(iniStr) === a.ini && diaDeDataBR(fimStr) === a.fim)?.key ?? '';
  const k = visao?.kpis;
  const meses = visao?.meses ?? [];
  const importado = k?.mesesComFechamento.reduce((soma, m) => soma + (getFechamentoForMonth(dadosQ.data!.fechamentos, m)?.receitaBruta ?? 0), 0) ?? 0;
  const maior = Math.max(...meses.map(m => m.bruto), 1);
  const margem = k && k.bruto > 0 ? Math.round((k.lucro / k.bruto) * 100) : null;

  return (
    <View style={{ gap: 14, paddingHorizontal: 16 }}>
      {/* Filtros prontos (mesma lista do web) e, abaixo, as datas livres */}
      <Filtros style={{ marginHorizontal: -16 }} itens={atalhos.map(a => ({ key: a.key, label: a.rotulo }))} ativo={escolhido}
        onChange={key => { const a = atalhos.find(x => x.key === key); if (a) { setIniStr(isoParaBR(a.ini)); setFimStr(isoParaBR(a.fim)); } }} />
      <Painel style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Entrada flex={1} titulo="De" value={iniStr} onChangeText={v => setIniStr(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" maxLength={10} accessibilityLabel="Data inicial" />
          <Entrada flex={1} titulo="Até" value={fimStr} onChangeText={v => setFimStr(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" maxLength={10} accessibilityLabel="Data final" />
        </View>
        {(invalida(iniStr) || invalida(fimStr)) ? (
          <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.rose }}>Data inválida. Use uma data que exista (DD/MM/AAAA).</Text>
        ) : inicio ? (
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Primeiro registro do estúdio em {isoParaBR(inicio)}.</Text>
        ) : null}
      </Painel>

      {dadosQ.isError ? (
        <Painel style={{ padding: 16 }}><Erro texto="Não foi possível carregar a visão geral." aoTentar={() => dadosQ.refetch()} /></Painel>
      ) : carregando || !k ? (
        <><SkNumeros n={4} style={{ marginHorizontal: 0 }} /><SkLista linhas={6} avatar={false} style={{ marginHorizontal: 0 }} /></>
      ) : (
        <>
          <Numeros itens={[
            { rotulo: 'Faturamento', valor: formatarMoeda(k.bruto), sigiloso: true, apoio: `${meses.length} ${meses.length === 1 ? 'mês' : 'meses'}` },
            { rotulo: 'Lucro', valor: formatarMoeda(k.lucro), sigiloso: true, tom: k.lucro < 0 ? 'rosa' : 'verde', apoio: margem === null ? undefined : <SecretText style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{`${margem}% do que entrou`}</SecretText> },
            { rotulo: 'Atendimentos', valor: String(k.atendimentos), apoio: 'concluídos' },
            { rotulo: 'Ticket médio', valor: formatarMoeda(k.ticketMedio), sigiloso: true, apoio: 'por atendimento' },
          ]} />
          <Painel>
            <TituloPainel titulo="Total do período" />
            <Cascata linhas={linhasDemonstrativo(k, { importado, resultado: 'Lucro do período' })} />
          </Painel>
          <Painel>
            <TituloPainel titulo="Mês a mês" apoio={meses.length > 0 ? 'Toque para abrir o mês' : undefined} />
            {meses.length === 0 ? <Vazio icone={CalendarDays} titulo="Nenhum registro no período" texto="Escolha outras datas." /> : meses.map((m, i) => (
              <Linha key={m.chave} primeira={i === 0} onPress={() => onAbrirMes(m.chave)} rotulo={`Abrir ${rotuloMesAno(m.chave)}`}
                titulo={
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text, textTransform: 'capitalize' }}>{m.rotuloAno}</Text>
                    <SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(m.bruto)}</SecretText>
                  </View>
                }
                depois={<ChevronRight size={17} color={C.text3} />}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: C.trilho, marginVertical: 4 }}>
                  <View style={{ height: 6, borderRadius: 3, width: `${(Math.max(0, m.bruto) / maior) * 100}%`, backgroundColor: C.accent }} />
                </View>
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                  lucro <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: m.lucro < 0 ? C.rose : C.greenTexto }}>{formatarMoeda(m.lucro)}</SecretText>
                </Text>
              </Linha>
            ))}
          </Painel>
        </>
      )}
    </View>
  );
}
