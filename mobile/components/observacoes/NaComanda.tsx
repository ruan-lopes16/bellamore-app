/**
 * @file observacoes/NaComanda.tsx
 * As observações dentro da comanda do app: o lembrete no começo e, com a comanda fechada, o convite
 * para anotar o que mudou, enquanto o atendimento ainda está fresco.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ChevronRight, Pencil, Plus } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { usePermissoes } from '@/lib/permissions';
import { useTema } from '@/lib/tema';
import { linhasDaObservacao, temAnotacao } from '@shared/observacoes';
import { chaveDiaBRT, hojeBRT } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { useEditorObservacao } from './EditorObservacao';
import { LinhasDaObservacao, ObservacoesDoHorario, resumoDoHorario, type ClienteObs } from './LeituraObservacao';
import { Botao, F, Folha } from '@/components/Pecas';
import { useObservacoes } from './useObservacoes';

type Props = { cliente: ClienteObs; servicoIds: string[]; recado?: string | null };

/** O que lembrar desta cliente, em poucas linhas. O toque abre a observação inteira. */
export function LembreteDaComanda(p: Props) {
  const { C } = useTema();
  const obs = useObservacoes([p.cliente.id]);
  const [aberta, setAberta] = useState(false);
  if (!obs.disponivel || obs.carregando || obs.erro) return null;
  const linhas = resumoDoHorario(obs.de(p.cliente.id, p.servicoIds), p.recado);
  if (!linhas.length) return null;
  return (
    <>
      <Toque onPress={() => setAberta(true)} accessibilityRole="button" accessibilityHint="Abre a observação inteira"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.primarySoft }}>
        <View style={{ flex: 1, gap: 6 }}><LinhasDaObservacao linhas={linhas} /></View>
        <ChevronRight size={17} color={C.text3} />
      </Toque>
      {aberta && (
        <Folha titulo={p.cliente.nome} apoio="O que lembrar neste atendimento" aoFechar={() => setAberta(false)}>
          <ObservacoesDoHorario {...p} sobre="cartao" />
        </Folha>
      )}
    </>
  );
}

/** Um convite por procedimento feito, na tela de comanda fechada. */
export function ObservacaoAoFechar({ cliente, servicoIds, aoEditar }: {
  cliente: ClienteObs; servicoIds: string[];
  /** Avisa que a pessoa começou a anotar: a tela não pode avançar sozinha para a próxima. */
  aoEditar: () => void;
}) {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  const { editar, editor, salvo } = useEditorObservacao();
  if (!obs.disponivel || obs.carregando || obs.erro || !pode('clientes.editar')) return null;
  const itens = obs.de(cliente.id, servicoIds);
  const hoje = hojeBRT();
  return (
    <View style={{ width: '100%', gap: 10 }}>
      {itens.map(item => {
        const tem = temAnotacao(item);
        const deHoje = tem && chaveDiaBRT(item.observacao!.atualizado_em) === hoje;
        const texto = !tem ? `${primeiroNome(cliente.nome)} ainda não tem observação ${itens.length > 1 ? `em ${item.servico.nome.toLowerCase()}` : 'neste serviço'}.`
          : deHoje ? 'Observação atualizada hoje.'
          : linhasDaObservacao([item], hoje).slice(-1)[0]?.texto ?? 'Nada marcado para sair no aviso.';
        return (
          <View key={item.servico.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.text }}>{itens.length > 1 ? item.servico.nome : tem ? 'Mudou algo no atendimento?' : 'O que lembrar da próxima vez?'}</Text>
              <Text style={{ marginTop: 2, fontFamily: F.normal, fontSize: 14, lineHeight: 18, color: C.text3 }}>{texto}</Text>
            </View>
            <Botao texto={tem ? 'Atualizar' : 'Anotar'} icone={tem ? Pencil : Plus} onPress={() => { aoEditar(); editar({ cliente, item }); }} />
          </View>
        );
      })}
      {salvo}
      {editor}
    </View>
  );
}
