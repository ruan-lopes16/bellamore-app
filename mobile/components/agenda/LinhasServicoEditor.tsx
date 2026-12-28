/**
 * Linhas de serviço do agendamento (criar e editar), igual ao modal do web: cada linha tem serviço,
 * valor e duração; dá para trocar, adicionar e remover.
 * Valor vazio = preço do serviço; "0" = cortesia (regra de `montarAgendamento`).
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { parseValorBR } from '@shared/comanda-fechamento';
import { valorDigitadoValido } from '@shared/agenda';
import { EscolherServico, type ServicoOpcao } from '@/components/agenda/PassosAgendar';
import { Entrada } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { Atalho, BotaoIcone, BotaoTexto, F } from '@/components/Pecas';
import { useTema } from '@/lib/tema';

/** Uma linha do formulário. `valor` e `duracao` ficam como texto digitado. */
export type LinhaServicoForm = {
  uid: string;
  servico_id: string;
  nome: string;
  /** Preço do serviço (usado quando o valor fica vazio). */
  preco: number;
  valor: string;
  duracao: string;
};

let seq = 0;
/** Chave local da linha (só para a lista; nunca vai ao banco). */
export function novaChaveLinha(): string {
  seq += 1;
  return `l${Date.now().toString(36)}${seq}`;
}

export function linhaVazia(): LinhaServicoForm {
  return { uid: novaChaveLinha(), servico_id: '', nome: '', preco: 0, valor: '', duracao: '' };
}

/** Linha já com o preço e a duração do serviço escolhido. */
export function linhaDoServico(s: ServicoOpcao, uid = novaChaveLinha()): LinhaServicoForm {
  return { uid, servico_id: s.id, nome: s.nome, preco: s.preco, valor: valorParaCampo(s.preco), duracao: String(s.duracao_minutos) };
}

/** Valor em reais no formato do campo ("150,00"). */
export function valorParaCampo(n: number): string {
  return n.toFixed(2).replace('.', ',');
}

/** Duração digitada em minutos inteiros positivos, ou null. */
export function duracaoDigitada(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

type Props = {
  linhas: LinhaServicoForm[];
  servicos: ServicoOpcao[];
  onChange: (linhas: LinhaServicoForm[]) => void;
  desabilitado?: boolean;
};

export default function LinhasServicoEditor({ linhas, servicos, onChange, desabilitado = false }: Props) {
  const { C } = useTema();
  /** Linha que vai trocar de serviço; '' = nova linha; null = lista fechada. */
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  const preenchidas = linhas.filter(l => l.servico_id);

  function atualizar(uid: string, parcial: Partial<LinhaServicoForm>) {
    onChange(linhas.map(l => (l.uid === uid ? { ...l, ...parcial } : l)));
  }
  function escolherServico(s: ServicoOpcao) {
    if (escolhendo === '') onChange([...preenchidas, linhaDoServico(s)]);
    else onChange(linhas.map(l => (l.uid === escolhendo ? linhaDoServico(s, l.uid) : l)));
    setEscolhendo(null);
  }

  return (
    <View style={{ gap: 14 }}>
      {preenchidas.map((l, i) => {
        const valorOk = valorDigitadoValido(l.valor);
        const cortesia = valorOk && l.valor.trim() !== '' && parseValorBR(l.valor) === 0;
        return (
          <View key={l.uid} style={{ gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha, paddingTop: i ? 12 : 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}>
              <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{l.nome}</Text>
              {!desabilitado && <Atalho texto="Trocar" onPress={() => setEscolhendo(l.uid)} />}
              {!desabilitado && preenchidas.length > 1 && <BotaoIcone icone={X} rotulo={`Remover ${l.nome}`} onPress={() => onChange(linhas.filter(x => x.uid !== l.uid))} />}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Entrada flex={1} titulo="Valor (R$)" accessibilityLabel={`Valor de ${l.nome}`} editable={!desabilitado} value={l.valor} onChangeText={v => atualizar(l.uid, { valor: v })}
                placeholder={valorParaCampo(l.preco)} keyboardType="decimal-pad" apoio={cortesia ? 'Cortesia' : undefined} erro={valorOk ? undefined : 'Use, por exemplo, 150,00 (ou 0 para cortesia).'} />
              <Entrada flex={1} titulo="Duração (min)" accessibilityLabel={`Duração de ${l.nome}`} editable={!desabilitado} value={l.duracao} onChangeText={v => atualizar(l.uid, { duracao: v.replace(/\D/g, '') })}
                placeholder="60" keyboardType="number-pad" maxLength={4} erro={duracaoDigitada(l.duracao) != null ? undefined : 'Informe os minutos.'} />
            </View>
          </View>
        );
      })}
      {!desabilitado && <BotaoTexto icone={Plus} texto="Outro serviço no mesmo horário" onPress={() => setEscolhendo('')} />}

      <Gaveta visivel={escolhendo !== null} titulo={escolhendo === '' ? 'Outro serviço' : 'Trocar serviço'} aoFechar={() => setEscolhendo(null)}>
        <EscolherServico servicos={servicos} aoEscolher={escolherServico} />
      </Gaveta>
    </View>
  );
}
