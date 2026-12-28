/**
 * Aba Relatório de Pacotes: uso das sessões e receita pela regra única de `calcularRelatorioUtilizacao`
 * (shared/pacotes-consultas.ts), a mesma do web. Receita só dos pacotes pagos.
 */
import { Text, View } from 'react-native';
import { Gift } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { F, Nota, Numeros, Painel, TituloPainel, Vazio } from '@/components/Pecas';
import { Trilho } from '@/components/relatorios/pecas';
import { SecretText } from '@/components/Secret';
import { useTema } from '@/lib/tema';
import { formatarMoeda } from '@shared/moeda';
import type { FiltroVendidos } from '@shared/pacotes';
import type { RelatorioUtilizacao } from '@shared/pacotes-consultas';

/** Fatia da barra de situação: quantos vendidos estão assim. Tocar abre a lista filtrada. */
export type SituacaoVendidos = { filtro: FiltroVendidos; label: string; tom: 'verde' | 'marca' | 'rosa'; n: number };

export function RelatorioPacotes({ relatorio, sessoesRestantes, situacao, onVer }: {
  relatorio: RelatorioUtilizacao;
  /** Sessões que sobram nos pacotes ativos; null = os vendidos não carregaram. */
  sessoesRestantes: number | null;
  situacao: SituacaoVendidos[] | null;
  onVer: (filtro: FiltroVendidos) => void;
}) {
  const { C } = useTema();
  if (relatorio.vendas === 0) {
    return <Painel><Vazio icone={Gift} titulo="Nenhuma venda registrada ainda" texto="O uso das sessões e a receita aparecem depois da primeira venda." /></Painel>;
  }
  const pagos = relatorio.vendas - relatorio.aCobrar;
  const comNumero = (situacao ?? []).filter(s => s.n > 0);
  const cor = { verde: C.green, marca: C.accent, rosa: C.rose };
  const apoio = { fontFamily: F.normal, fontSize: 13.5, color: C.text3 } as const;
  const pontas = (a: string, b: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ ...apoio, flexShrink: 1 }}>{a}</Text><Text style={apoio}>{b}</Text>
    </View>
  );
  return (
    <View style={{ gap: 14 }}>
      <Numeros itens={[
        { rotulo: 'Receita com pacotes', valor: formatarMoeda(relatorio.receitaTotal), sigiloso: true, apoio: `${pagos} ${pagos !== 1 ? 'pagas' : 'paga'}${relatorio.aCobrar > 0 ? `, ${relatorio.aCobrar} a cobrar` : ''}` },
        { rotulo: 'Sessões usadas', valor: String(relatorio.sessoesUsadas), apoio: `${relatorio.aproveitamento}% de aproveitamento` },
        { rotulo: 'Total de sessões', valor: String(relatorio.totalSessoes), apoio: 'combo e ilimitado não somam' },
        { rotulo: 'Sessões restantes', valor: sessoesRestantes == null ? '—' : String(sessoesRestantes), apoio: 'em pacotes ativos' },
      ]} />
      {relatorio.foraDoFaturamento.quantidade > 0 && (
        <Nota tom="neutro" texto={`${relatorio.foraDoFaturamento.quantidade} pacotes vendidos antes do registro de venda — ${formatarMoeda(relatorio.foraDoFaturamento.valor)} fora do faturamento`} />
      )}

      <Painel>
        <TituloPainel titulo="Aproveitamento geral" acao={<Text style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>{relatorio.aproveitamento}%</Text>} />
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: 4, gap: 9 }}>
          <Trilho parte={relatorio.aproveitamento} />
          {pontas(`${relatorio.sessoesUsadas} realizadas`, `${Math.max(0, relatorio.totalSessoes - relatorio.sessoesUsadas)} restantes`)}
        </View>
      </Painel>

      {comNumero.length > 0 && (
        <Painel>
          <TituloPainel titulo="Situação dos vendidos" />
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 10, marginHorizontal: 16, marginTop: 4 }}>
            {comNumero.map(s => <View key={s.filtro} style={{ flexGrow: s.n, borderRadius: 4, backgroundColor: cor[s.tom] }} />)}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 }}>
            {comNumero.map(s => (
              <Toque key={s.filtro} onPress={() => onVer(s.filtro)} accessibilityRole="button" accessibilityLabel={`${s.label}: ${s.n}. Ver a lista`} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: cor[s.tom] }} />
                <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{s.label}</Text>
                <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.text }}>{s.n}</Text>
              </Toque>
            ))}
          </View>
        </Painel>
      )}

      <Painel>
        <TituloPainel titulo="Utilização por pacote" />
        {relatorio.porPacote.map((p, i) => {
          const pct = p.totalSessoes > 0 ? Math.round((p.sessoesUsadas / p.totalSessoes) * 100) : 0;
          return (
            <View key={p.pacote_id || p.nome} style={{ gap: 7, paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{p.nome}</Text>
                <SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(p.receita)}</SecretText>
              </View>
              {!p.combo && <Trilho parte={pct} />}
              {pontas(p.combo ? 'Combo, sem controle de sessões' : `${p.sessoesUsadas} de ${p.totalSessoes} sessões, ${pct}%`,
                `${p.vendas} ${p.vendas === 1 ? 'venda' : 'vendas'}${p.aCobrar > 0 ? `, ${p.aCobrar} a cobrar` : ''}`)}
            </View>
          );
        })}
      </Painel>
    </View>
  );
}
