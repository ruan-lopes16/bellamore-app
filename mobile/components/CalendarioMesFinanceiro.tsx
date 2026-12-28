/**
 * @file CalendarioMesFinanceiro.tsx
 * Calendário do Financeiro (igual ao web): o que entrou, o que saiu e o que vence em cada dia, na MESMA grade
 * (@shared/periodos). Tocar no dia mostra de onde veio.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Banknote, Info, Scissors, ShieldCheck, ShoppingBag, SlidersHorizontal, Wallet, type LucideIcon } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { SecretText } from '@/components/Secret';
import { usePrivacyStore } from '@/stores/privacyStore';
import { F, Linha, Numeros, Painel, QuadroIcone, Retrato, Selo, TituloPainel } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import type { DespesaItem } from '@/hooks/useFinanceiro';
import {
  calcularKpisFinanceiros, recortarDados, retiradasDoPeriodo, valorAtendimentoReceita, valorSaldoReceita,
  valorServicoExtra, valorTaxaReservaReceita, type DadosFinanceiros,
} from '@shared/kpis-financeiros';
import { formatarMoeda } from '@shared/moeda';
import {
  DIAS_SEMANA_ABREV, gradeCalendarioMes, hojeBRT, horaBRT, limitesDias, rotuloDiaExtenso, rotuloIntervaloMes, rotuloMesAno,
} from '@shared/periodos';
import type { RetiradaSociaDevolucaoRow, RetiradaSociaRow } from '@shared/retiradas-socia';
import { valorCurto } from '@shared/valor-curto';

export function CalendarioMesFinanceiro({ chave, dados, importado, despesas, retiradas, devolucoes, onDespesa }: {
  /** Mês exibido, 'yyyy-MM'. */
  chave: string;
  dados: DadosFinanceiros;
  /** Mês com fechamento importado: só o que foi registrado dia a dia aparece aqui. */
  importado: boolean;
  despesas: DespesaItem[];
  /** Retiradas da dona (vazio para quem não é a dona). */
  retiradas: RetiradaSociaRow[];
  devolucoes: RetiradaSociaDevolucaoRow[];
  /** Tocar numa despesa do dia (sem permissão, a linha é só leitura). */
  onDespesa?: (d: DespesaItem) => void;
}) {
  const { C } = useTema();
  const hidden = usePrivacyStore(e => e.hidden);
  const hoje = hojeBRT();
  const [dia, setDia] = useState<string | null>(hoje.startsWith(chave) ? hoje : null);

  // Só as semanas que têm algum dia do mês.
  const grade = useMemo(() => {
    const dias = gradeCalendarioMes(chave, hoje);
    return dias.filter((_, i) => dias.slice(i - (i % 7), i - (i % 7) + 7).some(d => !d.foraDoMes));
  }, [chave, hoje]);
  const resumo = useMemo(() => new Map(grade.filter(d => !d.foraDoMes).map(d => {
    const l = limitesDias(d.dia, d.dia);
    const kpis = calcularKpisFinanceiros(dados, l);
    return [d.dia, {
      kpis,
      entrou: kpis.bruto,
      saiu: kpis.despesas + retiradasDoPeriodo(retiradas, devolucoes, l),
      vencem: despesas.filter(x => x.status === 'pendente' && x.data_vencimento === d.dia).length,
    }] as const;
  })), [grade, dados, despesas, retiradas, devolucoes]);
  const doDia = dia && dia.startsWith(chave) ? resumo.get(dia) : undefined;

  const marca = (texto: string, cor: string) => <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 10.5, lineHeight: 13, color: cor }}>{texto}</Text>;
  return (
    <View style={{ gap: 14 }}>
      {importado && (
        <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 13, backgroundColor: C.primarySoft }}>
          <Info size={17} color={C.primaryTexto} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text }}>
            {rotuloMesAno(chave)} é um fechamento importado. O calendário mostra só o que foi registrado dia a dia, então a soma pode ser menor que o total do mês.
          </Text>
        </View>
      )}
      <Painel style={{ paddingBottom: 12 }}>
        <TituloPainel titulo={rotuloMesAno(chave)} apoio={rotuloIntervaloMes(chave)} />
        <View style={{ flexDirection: 'row', paddingHorizontal: 6 }}>
          {DIAS_SEMANA_ABREV.map(d => (
            <Text key={d} style={{ width: `${100 / 7}%`, textAlign: 'center', fontFamily: F.medio, fontSize: 12.5, color: C.text3, paddingVertical: 6 }}>{d}</Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6 }}>
          {grade.map(c => {
            const r = resumo.get(c.dia);
            const on = dia === c.dia && !c.foraDoMes;
            const partes = r && !hidden ? [r.entrou ? `entrou ${formatarMoeda(r.entrou)}` : '', r.saiu ? `saiu ${formatarMoeda(r.saiu)}` : '', r.vencem ? `${r.vencem} a vencer` : ''].filter(Boolean) : [];
            return (
              <View key={c.dia} style={{ width: `${100 / 7}%`, padding: 1.5 }}>
                <Toque onPress={() => setDia(d => (d === c.dia ? null : c.dia))} disabled={c.foraDoMes} accessibilityRole="button" accessibilityState={{ selected: on }}
                  accessibilityLabel={`${rotuloDiaExtenso(c.dia)}${partes.length ? `: ${partes.join(', ')}` : ''}`}
                  style={{ minHeight: 60, alignItems: 'center', paddingTop: 5, borderRadius: 10, borderWidth: 1, borderColor: on ? C.accent : 'transparent', backgroundColor: on ? C.primarySoft : c.foraDoMes ? 'transparent' : C.bg, opacity: c.foraDoMes ? 0.4 : 1 }}>
                  <View style={{ minWidth: 24, height: 22, paddingHorizontal: 4, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: c.destacado ? C.primary : 'transparent' }}>
                    <Text style={{ fontFamily: c.destacado ? F.forte : F.semi, fontSize: 13.5, color: c.destacado ? C.sobre : C.text }}>{c.numero}</Text>
                  </View>
                  {!hidden && !!r?.entrou && marca(valorCurto(r.entrou), C.greenTexto)}
                  {!hidden && !!r?.saiu && marca(`−${valorCurto(r.saiu)}`, C.rose)}
                  {!!r?.vencem && <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 2, backgroundColor: C.amber }} />}
                </Toque>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 16, paddingTop: 10 }}>
          {([['Entrou', C.green], ['Saiu', C.rose], ['A vencer', C.amber]] as const).map(([t, cor]) => (
            <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: cor }} />
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{t}</Text>
            </View>
          ))}
        </View>
      </Painel>

      {dia && doDia && (
        <>
          <Numeros destaquePrimeiro itens={[
            { rotulo: rotuloDiaExtenso(dia), valor: formatarMoeda(doDia.entrou), sigiloso: true, tom: 'verde', apoio: `entrou, com ${doDia.kpis.atendimentos} ${doDia.kpis.atendimentos === 1 ? 'atendimento' : 'atendimentos'}` },
            { rotulo: 'Saiu', valor: formatarMoeda(doDia.saiu), sigiloso: true, apoio: 'contas e retiradas' },
            { rotulo: 'Comissões', valor: formatarMoeda(doDia.kpis.comissoes), sigiloso: true, apoio: 'geradas no dia' },
          ]} />
          <Movimentos dia={dia} dados={dados} despesas={despesas} retiradas={retiradas} onDespesa={onDespesa} />
        </>
      )}
    </View>
  );
}

/** O que formou os números do dia, atendimento por atendimento. */
function Movimentos({ dia, dados, despesas, retiradas, onDespesa }: {
  dia: string; dados: DadosFinanceiros; despesas: DespesaItem[]; retiradas: RetiradaSociaRow[]; onDespesa?: (d: DespesaItem) => void;
}) {
  const { C } = useTema();
  const d = recortarDados(dados, limitesDias(dia, dia));
  const linhas: ReactNode[] = [];
  const quantia = (v: number) => (
    <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: v < 0 ? C.rose : C.greenTexto }}>{v < 0 ? `− ${formatarMoeda(-v)}` : formatarMoeda(v)}</SecretText>
  );
  const simples = (chave: string, icone: LucideIcon, titulo: string, apoio: string, valor: number, onPress?: () => void) => linhas.push(
    <Linha key={chave} primeira={linhas.length === 0} antes={<QuadroIcone icone={icone} tom="neutro" />} titulo={titulo} apoio={apoio} depois={quantia(valor)} onPress={onPress} />,
  );
  for (const a of d.agendamentos.filter(x => x.status === 'concluido').sort((x, y) => x.data_hora_inicio.localeCompare(y.data_hora_inicio))) {
    const nome = a.cliente?.nome ?? 'Sem cadastro';
    linhas.push(
      <Linha key={a.id} primeira={linhas.length === 0} antes={<Retrato nome={nome} />} titulo={nome}
        apoio={`${a.servico?.nome ?? 'Atendimento'}, ${horaBRT(a.data_hora_inicio)}${a.profissional?.nome ? `, com ${a.profissional.nome.split(' ')[0]}` : ''}`}
        depois={a.pacote_cliente_id ? <Selo texto="Pacote" tom="marca" /> : quantia(valorAtendimentoReceita(a))}
        onPress={() => router.push(`/(empresa)/agendamento/${a.id}` as never)} />,
    );
  }
  for (const x of d.servicosExtras) simples(x.id, Scissors, x.servico?.nome ?? x.descricao ?? 'Serviço extra', `Serviço extra${x.cliente?.nome ? `, ${x.cliente.nome}` : ''}`, valorServicoExtra(x));
  for (const v of d.vendas) simples(v.id, ShoppingBag, 'Venda', `Registrada às ${horaBRT(v.created_at)}`, Number(v.valor_final ?? 0));
  for (const t of d.taxasReserva) if (valorTaxaReservaReceita(t) > 0) simples(t.id, ShieldCheck, 'Taxa de reserva', 'Paga fora da comanda', valorTaxaReservaReceita(t));
  for (const t of d.taxasCancelamento) simples(t.id, ShieldCheck, 'Taxa de cancelamento', 'Recebida', Number(t.valor ?? 0));
  for (const m of d.saldoMovimentos) simples(m.id, Wallet, 'Saldo de cliente', m.tipo === 'credito' ? 'Pago adiantado' : m.tipo === 'uso' ? 'Usado numa comanda' : 'Devolvido ou corrigido', valorSaldoReceita(m));
  for (const x of d.receitaAjustes ?? []) simples(x.id, SlidersHorizontal, 'Ajuste de comanda', 'Comanda reaberta', Number(x.valor ?? 0));
  for (const x of despesas.filter(y => (y.status === 'pago' ? y.data_pagamento : y.data_vencimento) === dia)) {
    simples(x.id, Banknote, x.descricao, x.status === 'pago' ? 'Conta paga' : 'Conta a vencer', -Number(x.valor), onDespesa && (() => onDespesa(x)));
  }
  for (const r of retiradas.filter(y => y.data === dia || y.convertido_em === dia)) simples(r.id, Wallet, r.tipo === 'emprestimo' ? 'Empréstimo da dona' : 'Retirada da dona', r.descricao || 'Sem descrição', -Number(r.valor));

  return (
    <Painel>
      {linhas.length > 0 ? linhas : <Text style={{ padding: 18, textAlign: 'center', fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Nada registrado neste dia.</Text>}
    </Painel>
  );
}
