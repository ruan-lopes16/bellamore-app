/**
 * Pacote do catálogo em cartão de bilhete: o que entra, validade, preço (com o avulso ao lado, quando
 * dá para comparar) e "Vender". Tocar no cartão edita; as outras ações ficam no botão do canto.
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { MoreHorizontal, Plus } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { Botao, BotaoIcone, F, Selo, Tracejado } from '@/components/Pecas';
import { Sessoes } from '@/components/pacotes/pecas';
import { useTema } from '@/lib/tema';
import { formatarMoeda } from '@shared/moeda';
import { rotuloValidade } from '@shared/pacotes';
import { precoAvulso, textoItens } from '@shared/pacotes-cartao';
import type { PacoteCatalogo } from '@shared/pacotes-consultas';

/** Meia-lua recortada na lateral, na altura do picote. */
function Recorte({ lado }: { lado: 'left' | 'right' }) {
  const { C } = useTema();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', [lado]: -1, top: -9, width: 10, height: 19, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', [lado]: -10, width: 19, height: 19, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg }} />
    </View>
  );
}

export function CartaoPacote({ p, servicos, vendidos, podeGerenciar, podeVender, onEditar, onVender, onReativar, onAcoes }: {
  p: PacoteCatalogo;
  /** Serviços ativos com preço, para comparar com o avulso. */
  servicos: { id: string; preco: number }[];
  /** Quantas vezes foi vendido; null = não deu para carregar. */
  vendidos: number | null;
  podeGerenciar: boolean;
  podeVender: boolean;
  onEditar: () => void;
  onVender: () => void;
  onReativar: () => void;
  onAcoes: () => void;
}) {
  const { C } = useTema();
  const avulso = precoAvulso(p, servicos);
  const livre = p.controla_sessoes && p.servicos.some(s => s.quantidade == null);
  const semServicos = p.servicos.length === 0;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;
  const esmaecido = { opacity: p.ativo ? 1 : 0.6 };

  const cima: ReactNode = (
    <View style={{ gap: 5, ...esmaecido }}>
      <Text accessibilityRole="header" style={{ paddingRight: podeGerenciar ? 40 : 0, fontFamily: F.forte, fontSize: 17, letterSpacing: -0.2, color: C.text }}>{p.nome}</Text>
      <Text style={{ fontFamily: F.medio, fontSize: 14.5, lineHeight: 20, color: C.text2 }}>{textoItens(p.servicos)}</Text>
      {!semServicos && <View style={{ marginVertical: 5 }}><Sessoes total={livre ? null : p.servicos.reduce((s, i) => s + (i.quantidade ?? 1), 0)} usadas={0} /></View>}
      <Text style={apoio}>
        {!p.controla_sessoes ? 'Combo. ' : livre ? 'Sessões ilimitadas. ' : ''}{rotuloValidade(p.validade_dias)}.
        {vendidos !== null && ` ${vendidos} ${vendidos === 1 ? 'vendido' : 'vendidos'}.`}
      </Text>
    </View>
  );

  return (
    <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 18 }}>
      {podeGerenciar
        ? <Toque onPress={onEditar} accessibilityRole="button" accessibilityHint="Editar pacote" style={{ padding: 16 }}>{cima}</Toque>
        : <View style={{ padding: 16 }}>{cima}</View>}
      {podeGerenciar && (
        <View style={{ position: 'absolute', top: 6, right: 6 }}><BotaoIcone icone={MoreHorizontal} rotulo={`Mais ações de ${p.nome}`} onPress={onAcoes} /></View>
      )}
      <View>
        <Tracejado style={{ marginHorizontal: 14 }} />
        <Recorte lado="left" /><Recorte lado="right" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 }}>
        <View style={{ flex: 1, minWidth: 0, ...esmaecido }}>
          <Text style={{ fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: C.text }}>{formatarMoeda(p.preco)}</Text>
          {avulso !== null && avulso - p.preco >= 0.01 && (
            <Text style={apoio}><Text style={{ textDecorationLine: 'line-through' }}>{formatarMoeda(avulso)}</Text> avulso</Text>
          )}
        </View>
        {!p.ativo
          ? podeGerenciar ? <Botao texto="Reativar" rotulo={`Reativar ${p.nome}`} onPress={onReativar} /> : <Selo texto="Inativo" />
          : podeVender && <Botao cheio texto={semServicos ? 'Sem serviços' : 'Vender'} rotulo={semServicos ? 'Adicione serviços antes de vender' : `Vender ${p.nome}`} onPress={onVender} disabled={semServicos} />}
      </View>
    </View>
  );
}

/** Convite no fim da lista. */
export function CartaoCriar({ onPress }: { onPress: () => void }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} accessibilityRole="button" style={{ alignItems: 'center', gap: 3, paddingVertical: 24, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.text4 }}>
      <Plus size={20} color={C.accent} strokeWidth={2.2} />
      <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.primaryTexto, marginTop: 3 }}>Criar pacote</Text>
      <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3, textAlign: 'center' }}>Junte sessões ou serviços num preço só</Text>
    </Toque>
  );
}
