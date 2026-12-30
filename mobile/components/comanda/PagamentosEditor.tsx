/**
 * @file PagamentosEditor.tsx
 * Bloco "Pagamento" do app, compartilhado pela Comanda (nova-comanda.tsx) e pelas Vendas avulsas
 * (vendas.tsx): chips de método (cada toque adiciona um pagamento — métodos podem se repetir),
 * valor de cada pagamento, maquininha (chips quando há 2+ ativas), bandeira, parcelas, taxa/líquido
 * da configuração de cartões e o quadro Recebido / Falta / Troco.
 *
 * Regras (as mesmas do web):
 * - taxa pela configuração (`taxaDoSplit`); combinação sem taxa → aviso, nunca taxa inventada;
 * - pagamento reaberto (comanda fechada) mantém maquininha/bandeira gravadas mesmo desativadas;
 * - falta/troco vêm de `resumoComanda` (quem chama passa o resumo pronto);
 * - o pagamento com saldo da cliente (`metodo: 'saldo'`, só na comanda) não aparece aqui: a comanda o
 *   mostra no `topo` (valor limitado e "Não usar saldo"); ele entra no Recebido normalmente;
 * - 109 (só a Comanda passa `repasse`/`troco`): repasse da taxa da maquininha por pagamento no cartão
 *   e o destino do troco (devolver ou guardar como saldo da cliente).
 */
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Banknote, Check, CreditCard, Gift, X, type LucideIcon } from 'lucide-react-native';
import { parseValorBR, taxaDoSplit, type SplitPagamento } from '@shared/comanda-fechamento';
import {
  fmtTaxa, valorLiquido, acrescimoRepasse, maquininhaPadrao, opcoesMaquininha, bandeirasAtivas, nomeBandeira, parcelasDisponiveis,
  type ConfigCartoes,
} from '@shared/taxas-cartao';
import { formatarMoeda } from '@shared/moeda';
import { TEXTO_REPASSE } from '@shared/saldo-cliente';
import { Toque } from '@/components/Toque';
import { IconePix } from '@/components/IconePix';
import { BotaoIcone, F, Filtros, Marcar, Painel, TituloPainel } from '@/components/Pecas';
import { useTema } from '@/lib/tema';

/** Métodos de pagamento do app (rótulo e ícone). O PIX usa o símbolo oficial. */
export const METODOS_PAGAMENTO = [
  { key: 'pix',      label: 'PIX',      icone: IconePix as unknown as LucideIcon },
  { key: 'dinheiro', label: 'Dinheiro', icone: Banknote },
  { key: 'credito',  label: 'Crédito',  icone: CreditCard },
  { key: 'debito',   label: 'Débito',   icone: CreditCard },
  { key: 'cortesia', label: 'Cortesia', icone: Gift },
] as const;

/**
 * Pagamento na tela (valor como texto, convertido com parseValorBR). Os campos `*Gravad*`/`criadoEm`
 * só existem num pagamento reaberto da comanda fechada.
 */
export type SplitEditavel = Omit<SplitPagamento, 'valor'> & { valor: string };

type Props<S extends SplitEditavel> = {
  splits: S[];
  setSplits: Dispatch<SetStateAction<S[]>>;
  config: ConfigCartoes;
  /** Recebido/falta/troco de resumoComanda. */
  resumo: { recebido: number; falta: number; troco: number };
  /** Mostra o chip "Cortesia" (a comanda esconde sem `comanda.desconto`; a venda mostra sempre, igual ao web). */
  permitirCortesia: boolean;
  /** Trava a edição (ex.: venda já gravada pela metade). */
  desabilitado?: boolean;
  /** Conteúdo logo abaixo do título "Pagamento" (a comanda põe aqui o saldo da cliente). */
  topo?: ReactNode;
  /** 109: repasse da taxa da maquininha (só a Comanda). Sem ele, nada de repasse. */
  repasse?: { permitido: boolean; padrao: boolean };
  /** 109: destino do troco (só a Comanda, com cliente cadastrada e a opção ligada). */
  troco?: { podeGuardar: boolean; guardar: boolean; setGuardar: (v: boolean) => void };
};

export default function PagamentosEditor<S extends SplitEditavel>({
  splits, setSplits, config, resumo, permitirCortesia, desabilitado = false, topo, repasse, troco: destinoTroco,
}: Props<S>) {
  const { C } = useTema();
  const { recebido, falta, troco } = resumo;

  function adicionarSplit(metodo: string) {
    const cartao = metodo === 'credito' || metodo === 'debito';
    setSplits(prev => [...prev, {
      metodo,
      valor: falta > 0 ? falta.toFixed(2).replace('.', ',') : '',
      ...(cartao ? { maquininhaId: maquininhaPadrao(config)?.id ?? null,
        ...(repasse?.permitido && repasse.padrao ? { repassarTaxa: true } : {}),
      } : {}),
    } as S]);
  }
  function atualizarSplitRepasse(idx: number, repassarTaxa: boolean) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, repassarTaxa } : s));
  }
  function removerSplit(idx: number) { setSplits(prev => prev.filter((_, i) => i !== idx)); }
  function atualizarSplitBandeira(idx: number, bandeira: string) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, bandeira } : s));
  }
  function atualizarSplitParcelas(idx: number, parcelas: number) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, parcelas } : s));
  }
  /** Troca a maquininha; se ela aceita menos parcelas que as escolhidas, ajusta para o máximo dela. */
  function atualizarSplitMaquininha(idx: number, maquininhaId: string) {
    const maq = config.maquininhas.find(m => m.id === maquininhaId);
    setSplits(prev => prev.map((s, i) => {
      if (i !== idx) return s;
      const parcelas = maq && (s.parcelas ?? 1) > maq.maxParcelas ? maq.maxParcelas : s.parcelas;
      return { ...s, maquininhaId, parcelas };
    }));
  }

  return (
    <View pointerEvents={desabilitado ? 'none' : 'auto'} style={{ opacity: desabilitado ? 0.5 : 1 }}>
      <Painel>
      <TituloPainel titulo="Como foi pago" apoio={splits.length === 0 ? 'Dá para dividir em mais de uma forma.' : undefined} />
      {topo}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 16 }}>
        {METODOS_PAGAMENTO.filter(m => permitirCortesia || m.key !== 'cortesia').map(m => (
          <Toque key={m.key} onPress={() => adicionarSplit(m.key)} disabled={desabilitado}
            accessibilityRole="button" accessibilityLabel={`Pagar com ${m.label}`}
            style={{ flexGrow: 1, flexBasis: '30%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.primarySoft }}>
            <m.icone size={17} color={C.primaryTexto} strokeWidth={2} />
            <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.primaryTexto }}>{m.label}</Text>
          </Toque>
        ))}
      </View>

      {splits.some(s => s.metodo !== 'saldo') && (
        <View>
          {splits.map((s, i) => {
            // Saldo da cliente: mostrado pela comanda no `topo` (índices dos outros continuam os mesmos)
            if (s.metodo === 'saldo') return null;
            const m = METODOS_PAGAMENTO.find(x => x.key === s.metodo) ?? METODOS_PAGAMENTO[1];
            const isCard = s.metodo === 'credito' || s.metodo === 'debito';
            const valorN = parseValorBR(s.valor);
            // Pagamento reaberto e não alterado mostra a taxa gravada (a mesma que será salva)
            const taxa = taxaDoSplit(s, config);
            // Maquininha efetiva: a escolhida (ou gravada no reaberto) ou a padrão
            const maq = config.maquininhas.find(x => x.id === s.maquininhaId) ?? maquininhaPadrao(config);
            // Maquininha gravada que foi desativada continua visível, marcada "(desativada)", no pagamento reaberto
            const maqs = opcoesMaquininha(config, maq?.id);
            const opcoesParcelas = maq ? parcelasDisponiveis(maq) : [1];
            if (!opcoesParcelas.includes(s.parcelas ?? 1)) opcoesParcelas.push(s.parcelas ?? 1);
            const ativasB = bandeirasAtivas(config);
            const bandeiras = s.bandeira && !ativasB.some(b => b.chave === s.bandeira)
              ? [...ativasB, { chave: s.bandeira, nome: nomeBandeira(config, s.bandeira) }] : ativasB;
            const repassando = isCard && taxa !== null && taxa > 0 && !!repasse?.permitido && !!s.repassarTaxa;
            return (
              <View key={i} style={{ borderTopWidth: 1, borderTopColor: C.linha, paddingVertical: 12, gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8 }}>
                  <m.icone size={20} color={C.primaryTexto} strokeWidth={2} />
                  <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{m.label}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 44, paddingHorizontal: 11, borderWidth: 1, borderColor: C.border, borderRadius: 11, backgroundColor: C.bg }}>
                    <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text3 }}>R$</Text>
                    <TextInput
                      value={s.valor}
                      onChangeText={v => setSplits(prev => prev.map((x, j) => j === i ? { ...x, valor: v } : x))}
                      keyboardType="decimal-pad" placeholder="0,00" accessibilityLabel={`Valor em ${m.label}`}
                      placeholderTextColor={C.text4} editable={!desabilitado}
                      style={{ width: 78, paddingVertical: 0, fontFamily: F.semi, fontSize: 15, color: C.text, textAlign: 'right' }}
                    />
                  </View>
                  <BotaoIcone icone={X} rotulo={`Tirar pagamento em ${m.label}`} onPress={() => removerSplit(i)} />
                </View>
                {isCard && maqs.textoUnica && <Text style={{ paddingHorizontal: 16, fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{maqs.textoUnica}</Text>}
                {isCard && maqs.mostrarSeletor && (
                  <Escolha titulo="Maquininha" ativo={maq?.id ?? ''} itens={maqs.opcoes.map(mq => ({ key: mq.id, label: mq.rotulo }))} onChange={id => atualizarSplitMaquininha(i, id)} />
                )}
                {isCard && (
                  <Escolha titulo="Bandeira" ativo={s.bandeira ?? ''} itens={bandeiras.map(b => ({ key: b.chave, label: b.nome }))} onChange={b => atualizarSplitBandeira(i, b)} />
                )}
                {s.metodo === 'credito' && (
                  <Escolha titulo="Parcelas" ativo={String(s.parcelas ?? 1)} itens={opcoesParcelas.map(n => ({ key: String(n), label: n === 1 ? 'À vista' : `${n}x` }))} onChange={n => atualizarSplitParcelas(i, Number(n))} />
                )}
                {isCard && taxa === null && (
                  <Text style={{ paddingHorizontal: 16, fontFamily: F.semi, fontSize: 13.5, color: C.amberTexto }}>
                    Taxa não cadastrada para esta combinação
                  </Text>
                )}
                {/* 109: repasse da taxa à cliente (cartão com taxa > 0 e a opção ligada) */}
                {isCard && taxa !== null && taxa > 0 && repasse?.permitido && (
                  <View style={{ paddingHorizontal: 16 }}>
                    <Marcar texto="Repassar taxa da maquininha à cliente" marcado={!!s.repassarTaxa} aoMudar={v => atualizarSplitRepasse(i, v)} />
                  </View>
                )}
                {repassando && valorN > 0 && (() => {
                  const acrescimo = acrescimoRepasse(valorN, taxa!);
                  return (
                    <View style={{ marginHorizontal: 16, backgroundColor: C.amberSoft, borderRadius: 12, padding: 12, gap: 4 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>Taxa {fmtTaxa(taxa!)}</Text>
                        <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>+ {formatarMoeda(acrescimo)}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.amberTexto }}>Passar na maquininha</Text>
                        <Text style={{ fontFamily: F.forte, fontSize: 16, color: C.amberTexto }}>{formatarMoeda(valorN + acrescimo)}</Text>
                      </View>
                      <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text2 }}>
                        O salão recebe {formatarMoeda(valorN)} líquidos. {TEXTO_REPASSE}
                      </Text>
                    </View>
                  );
                })()}
                {isCard && taxa !== null && valorN > 0 && !repassando && (
                  <Text style={{ paddingHorizontal: 16, fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                    Taxa {fmtTaxa(taxa)}, líquido {formatarMoeda(valorLiquido(valorN, taxa))}
                  </Text>
                )}
              </View>
            );
          })}

          {/* Status pagamento — falta/troco vêm de resumoComanda (regra única) */}
          <View accessibilityLiveRegion="polite" style={{
            paddingHorizontal: 16, paddingVertical: 14, gap: 6,
            backgroundColor: falta <= 0.01 && troco <= 0.01 ? C.greenSoft : falta > 0.01 ? C.amberSoft : C.primarySoft,
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontFamily: F.normal, fontSize: 14.5, color: C.text2 }}>Recebido</Text>
              <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(recebido)}</Text>
            </View>
            {falta > 0.01 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.amberTexto }}>Falta</Text>
                <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.amberTexto }}>{formatarMoeda(falta)}</Text>
              </View>
            )}
            {troco > 0.01 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.primaryTexto }}>Troco</Text>
                <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.primaryTexto }}>{formatarMoeda(troco)}</Text>
              </View>
            )}
            {/* 109: o troco pode ficar como saldo da cliente */}
            {destinoTroco?.podeGuardar && troco > 0.01 && (
              <View style={{ marginTop: 10, gap: 6 }}>
                <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 13.5, color: C.text2 }}>O que fazer com o troco?</Text>
                {([
                  [false, 'Devolver em dinheiro', `A cliente leva ${formatarMoeda(troco)} agora.`],
                  [true, 'Guardar como saldo da cliente', 'Fica no saldo para a próxima visita.'],
                ] as const).map(([valor, titulo, desc]) => {
                  const ativo = destinoTroco.guardar === valor;
                  return (
                    <Toque key={String(valor)} onPress={() => destinoTroco.setGuardar(valor)}
                      accessibilityRole="radio" accessibilityState={{ selected: ativo }}
                      style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: 10, borderWidth: 1, borderColor: ativo ? C.primary : C.border, backgroundColor: C.surface, padding: 10 }}>
                      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: ativo ? C.primary : C.text4, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                        {ativo && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.primary }} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 14, color: C.text }}>{titulo}</Text>
                        <Text style={{ fontFamily: 'Schibsted_400Regular', fontSize: 13, color: C.text3 }}>{desc}</Text>
                      </View>
                    </Toque>
                  );
                })}
              </View>
            )}
            {falta <= 0.01 && troco <= 0.01 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Check size={16} color={C.greenTexto} strokeWidth={2.6} />
                <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.greenTexto }}>Valor quitado</Text>
              </View>
            )}
          </View>
        </View>
      )}
      </Painel>
    </View>
  );
}

/** Uma escolha do cartão (maquininha, bandeira, parcelas), em pílulas que rolam para o lado. */
function Escolha({ titulo, itens, ativo, onChange }: { titulo: string; itens: { key: string; label: string }[]; ativo: string; onChange: (k: string) => void }) {
  const { C } = useTema();
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ paddingHorizontal: 16, fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{titulo}</Text>
      <Filtros itens={itens} ativo={ativo} onChange={onChange} />
    </View>
  );
}
