/**
 * @file CartoesDaGrade.tsx
 * O que ocupa uma hora da agenda: o atendimento, o horário livre e o bloqueio. Os mesmos cartões na
 * agenda da gestão e na da profissional.
 */
import { Text, View } from 'react-native';
import { MotiView } from 'moti';
import { Check, Plus, X } from 'lucide-react-native';
import { motivoBloqueioLabel } from '@shared/bloqueios';
import { formatarMoeda } from '@shared/moeda';
import { horaBRT } from '@shared/periodos';
import { coresCartaoAgendamento, fundoCategoriaNoTema } from '@shared/tema';
import { IconeDaMarca, type MarcaDoCartao } from '@/components/observacoes/LeituraObservacao';
import { corDoTom, F, SeloSituacao, SITUACAO } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { Toque } from '@/components/Toque';
import { CATEGORIA_CONFIG, type AgendamentoCompleto, type BloqueioAgenda } from '@/hooks/useAgenda';
import { entrada } from '@/lib/movimento';
import { useTema, type Paleta } from '@/lib/tema';

/** Cor do texto da situação do atendimento, no tema aplicado. */
export const corDaSituacao = (C: Paleta, status: string) => corDoTom(C, (SITUACAO[status] ?? SITUACAO.agendado).tom).texto;

/** Nomes de todos os serviços do agendamento, unidos por " + " (na falta deles, o serviço único). */
export function nomesServicos(ag: AgendamentoCompleto): string {
  const multi = ag.agendamento_servicos ?? [];
  if (multi.length > 0) {
    return [...multi].sort((a, b) => a.ordem - b.ordem).map(s => s.servico?.nome).filter(Boolean).join(' + ') || '—';
  }
  return ag.servico?.nome ?? '—';
}

export function CartaoAgendamento({ ag, index, marca, comProfissional = false, onPress }: {
  ag: AgendamentoCompleto; index: number; marca: MarcaDoCartao;
  /** Na busca da gestão não há coluna dizendo de quem é: o cartão leva o nome da profissional. */
  comProfissional?: boolean;
  onPress: () => void;
}) {
  const { C, escuro } = useTema();
  const base = CATEGORIA_CONFIG[ag.categoria];
  // Pedido do dono (2026-12): em aberto, o cartão todo pintado na cor da categoria; concluído com a
  // comanda fechada, a mesma cor um pouco acinzentada e mais clara (igual ao web).
  const cores = coresCartaoAgendamento(ag.categoriaResolvida?.cor ?? base.border, ag.status === 'concluido' && !!ag.comanda_id, escuro);
  // Escuro: o pastel claro com o texto claro do tema ficaria ilegível, então usa a cor translúcida.
  const fundo = cores.fundo ?? fundoCategoriaNoTema(cores.borda, ag.categoriaResolvida?.bg ?? base.bg, escuro) ?? C.surface;

  return (
    <MotiView from={{ opacity: 0, translateX: -6 }} animate={{ opacity: 1, translateX: 0 }} transition={entrada(index * 50)}>
      <Toque onPress={onPress} activeOpacity={0.85} accessibilityRole="button"
        style={{ backgroundColor: fundo, borderRadius: 13, borderWidth: 1, borderColor: cores.contorno, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 6, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 15, color: C.text }} numberOfLines={1}>{ag.cliente?.nome}</Text>
          {marca && <IconeDaMarca marca={marca} />}
          {ag.status === 'concluido' && <Check size={16} color={C.greenTexto} strokeWidth={2.4} />}
        </View>
        <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.text2 }}>{horaBRT(ag.data_hora_inicio)} às {horaBRT(ag.data_hora_fim)}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text2 }} numberOfLines={2}>{nomesServicos(ag)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 }}>
          <SecretText style={{ fontFamily: F.forte, fontSize: 13.5, color: C.text }}>{formatarMoeda(ag.valor)}</SecretText>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.medio, fontSize: 13, color: C.text2 }}>{comProfissional && ag.profissional ? `com ${ag.profissional.nome.split(' ')[0]}` : ''}</Text>
          {ag.status !== 'concluido' && <SeloSituacao status={ag.status} />}
        </View>
      </Toque>
    </MotiView>
  );
}

/** Horário vazio da grade. Quem chama só o desenha sem bloqueio da profissional nem geral na hora. */
export function HorarioLivre({ hora, onPress }: { hora: number; onPress: () => void }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} accessibilityRole="button" accessibilityLabel={`Agendar neste horário, ${String(hora).padStart(2, '0')}:00`}
      style={{ height: 46, borderRadius: 13, marginBottom: 6, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6, borderWidth: 1, borderColor: C.linha }}>
      <Plus size={15} color={C.text4} strokeWidth={2} />
      <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text4 }}>Livre</Text>
    </Toque>
  );
}

/** Pedido pendente: só o contorno. Aprovado: pintado. */
export function CartaoBloqueio({ b, podeEditar, podeRemover, removendo, aoEditar, aoRemover }: {
  b: BloqueioAgenda; podeEditar: boolean; podeRemover: boolean; removendo: boolean; aoEditar: () => void; aoRemover: () => void;
}) {
  const { C } = useTema();
  const nome = b.titulo || motivoBloqueioLabel(b.motivo);
  const pendente = b.situacao === 'pendente';
  return (
    <View style={{
      borderRadius: 13, borderWidth: 1, borderColor: pendente ? C.rose : 'transparent', backgroundColor: pendente ? C.surface : C.roseSoft,
      padding: 12, marginBottom: 6, flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    }}>
      <Toque style={{ flex: 1, gap: 1 }} onPress={aoEditar} disabled={!podeEditar} accessibilityRole="button" accessibilityLabel={`Editar bloqueio ${nome}`}>
        <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.rose }}>{nome}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>
          {horaBRT(b.data_inicio)} às {horaBRT(b.data_fim)}{pendente ? ', aguardando aprovação' : ''}
        </Text>
        {podeEditar && <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.text2 }}>Toque para editar</Text>}
      </Toque>
      {podeRemover && (
        <Toque onPress={aoRemover} disabled={removendo} accessibilityRole="button" accessibilityLabel={`Remover bloqueio ${nome}`}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ padding: 2, opacity: removendo ? 0.4 : 1 }}>
          <X size={18} color={C.rose} strokeWidth={2.2} />
        </Toque>
      )}
    </View>
  );
}

/** Uma linha da grade: a hora na margem e o que acontece nela. A hora de agora ganha cor. */
export function LinhaDaHora({ hora, atual, children }: { hora: number; atual: boolean; children: React.ReactNode }) {
  const { C } = useTema();
  return (
    <>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>
        <Text style={{ fontFamily: atual ? F.forte : F.medio, fontSize: 13, color: atual ? C.rose : C.text3, marginTop: -6 }}>{String(hora).padStart(2, '0')}:00</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ height: atual ? 2 : 1, backgroundColor: atual ? C.rose : C.border, marginBottom: 6 }} />
        {children}
      </View>
    </>
  );
}
