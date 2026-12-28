import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ArrowRight, Receipt } from 'lucide-react-native';
import { router } from 'expo-router';
import { horaBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { primeiroNome } from '@shared/saudacao';
import { Gaveta } from '@/components/Gaveta';
import { Botao, F, Retrato, iniciais } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useRelogio } from '@/hooks/useRelogio';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { useTema } from '@/lib/tema';
import { LinhasDaObservacao, ObservacoesDoHorario, resumoDoHorario, servicosDoHorario } from './observacoes/LeituraObservacao';
import { useObservacoes } from './observacoes/useObservacoes';
import { SecretText } from './Secret';
import type { Agendamento } from '@/types';

type Horario = Omit<Agendamento, 'profissional' | 'cliente' | 'servico'> & {
  cliente?: { nome: string } | null;
  profissional?: { nome: string } | null;
  servico?: { id: string; nome: string } | null;
  agendamento_servicos?: { ordem: number; servico: { id: string; nome: string } | null }[];
};

/** "em 10 min", "em 1h20". Vazio quando falta mais de 6 horas ou o horário já chegou. */
function falta(inicio: string, agora: Date): string {
  const min = Math.ceil((Date.parse(inicio) - agora.getTime()) / 60000);
  if (min <= 0 || min > 360) return '';
  return min < 60 ? `em ${min} min` : `em ${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;
}

/**
 * Próxima cliente, logo abaixo do topo. Tocar abre os detalhes; o botão vai direto ao que se faz com
 * ela (abrir a comanda ou ver o atendimento). A comanda ainda valida a profissional de cada item.
 */
export function ProximoHorario({ ag }: { ag: Horario }) {
  const { C } = useTema();
  const [aberto, abrir] = useState(false);
  const reduzir = useReducedMotion();
  const agora = useRelogio();
  const { pode } = usePermissoes();
  const { isOwner, roleAtivo, user } = useAuthStore();
  const empresa = isOwner || roleAtivo === 'gestor';
  const area = empresa ? '/(empresa)' : '/(profissional)';
  const podeCobrar = empresa && pode('comanda.fechar') && !ag.comanda_id &&
    podeMexerNoAgendamento(ag.profissional_id, user?.id ?? '', pode('agenda.gerenciar_outras'));
  const nome = ag.cliente?.nome || 'Cliente';
  const servico = ag.agendamento_servicos?.slice().sort((a,b) => a.ordem - b.ordem)
    .map(s => s.servico?.nome).filter(Boolean).join(' + ') || ag.servico?.nome || 'Atendimento';
  const obs = useObservacoes([ag.cliente_id]);
  const servicoIds = servicosDoHorario(ag);
  const lembrar = obs.disponivel ? resumoDoHorario(obs.de(ag.cliente_id, servicoIds), ag.observacao) : [];
  const detalhes = [
    ['Horário', horaBRT(ag.data_hora_inicio) + ' às ' + horaBRT(ag.data_hora_fim)],
    ['Profissional', ag.profissional?.nome || '—'],
    ['Situação', ag.status === 'confirmado' ? 'Confirmado' : 'Agendado'],
    ['Valor do serviço', formatarMoeda(Number(ag.valor))],
  ];
  function ir(destino: string) {
    abrir(false);
    router.push((area + destino) as never);
  }
  const abrirVisita = () => ir(podeCobrar ? '/nova-comanda?atendimento=' + ag.id : '/agendamento/' + ag.id);
  const espera = falta(ag.data_hora_inicio, agora);
  // Uma cor só nos dois temas: ameixa um tom acima da faixa, com o texto branco por cima.
  return (
    <View style={{ marginHorizontal: 16, marginTop: 14, borderRadius: 18, backgroundColor: C.heroi, overflow: 'hidden' }}>
      <Pressable onPress={() => abrir(true)} accessibilityRole="button" accessibilityHint="Ver detalhes do próximo atendimento"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, paddingBottom: 12, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed && !reduzir ? 0.985 : 1 }] })}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: F.forte, fontSize: 19, color: '#FFFFFF' }}>{iniciais(nome)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: '#E2D7F3' }}>Próxima às {horaBRT(ag.data_hora_inicio)}</Text>
            {!!espera && <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.18)' }}>
              <Text style={{ fontFamily: F.forte, fontSize: 12.5, color: '#FFFFFF' }}>{espera}</Text>
            </View>}
          </View>
          <Text numberOfLines={1} style={{ fontFamily: F.forte, fontSize: 20, letterSpacing: -0.4, color: '#FFFFFF' }}>{nome}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.normal, fontSize: 14, color: '#E2D7F3' }}>{servico}{empresa && ag.profissional ? ` com ${primeiroNome(ag.profissional.nome)}` : ''}</Text>
        </View>
      </Pressable>
      <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        <Toque accessibilityRole="button" onPress={abrirVisita}
          style={{ minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: C.heroiBotao }}>
          <Text style={{ fontFamily: F.forte, fontSize: 15, color: '#2C1750' }}>{podeCobrar ? 'Abrir comanda' : 'Ver atendimento'}</Text>
          <ArrowRight size={18} color="#2C1750" strokeWidth={2.2} />
        </Toque>
        {lembrar.length > 0 && <View style={{ gap: 4 }}><LinhasDaObservacao linhas={lembrar} cor="#FFFFFF" /></View>}
      </View>

      <Gaveta visivel={aberto} titulo="Atendimento de hoje" aoFechar={() => abrir(false)} corpo={{ gap: 0 }}
        pe={<View style={{ flexDirection: 'row', gap: 10 }}>
          {empresa && !!ag.cliente && <Botao texto="Ver ficha" onPress={() => ir('/cliente/' + ag.cliente_id)} />}
          <Botao flex={1} cheio icone={podeCobrar ? Receipt : undefined} texto={podeCobrar ? 'Abrir comanda' : 'Ver atendimento'} onPress={abrirVisita} />
        </View>}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 14 }}>
          <Retrato nome={nome} tamanho={46} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.forte, fontSize: 17, color: C.text }}>{nome}</Text>
            <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>{servico}</Text>
          </View>
        </View>
        {detalhes.map(([rotulo, valor]) => (
          <View key={rotulo} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopColor: C.linha, borderTopWidth: 1 }}>
            <Text style={{ color: C.text3, fontFamily: F.normal, fontSize: 14.5 }}>{rotulo}</Text>
            <Text style={{ color: C.text, fontFamily: F.semi, fontSize: 14.5, flexShrink: 1, textAlign: 'right' }}>
              {rotulo === 'Valor do serviço' ? <SecretText>{valor}</SecretText> : valor}
            </Text>
          </View>
        ))}
        {!!ag.cliente_id && <ObservacoesDoHorario sobre="cartao" cliente={{ id: ag.cliente_id, nome }} servicoIds={servicoIds} recado={ag.observacao} />}
      </Gaveta>
    </View>
  );
}
