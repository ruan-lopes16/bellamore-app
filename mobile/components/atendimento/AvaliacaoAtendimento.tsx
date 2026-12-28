import { useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { supabase } from '@/lib/supabase';
import { salvarAvaliacao, carregarAvaliacao } from '@shared/agenda-consultas';
import { mensagemErroBanco } from '@shared/erros';

import { useTema } from '@/lib/tema';
import { Sk } from '@/components/Esqueleto';
import { Botao, Painel, TituloPainel } from '@/components/Pecas';

type AvaliacaoExistente = { nota: number; comentario: string | null } | null;

/**
 * Avaliação do atendimento concluído (app): 1 a 5 estrelas e comentário opcional, uma por
 * atendimento e editável. Carrega a existente por `agendamento_id` e grava com `salvarAvaliacao`
 * (shared), que nunca manda a profissional — o trigger da 094 preenche. A tela só renderiza
 * este bloco em concluído e para quem pode mexer no atendimento.
 */
export function AvaliacaoAtendimento({ empresaId, agendamentoId, clienteId }: {
  empresaId: string; agendamentoId: string; clienteId: string;
}) {
  const { C } = useTema();
  const qc = useQueryClient();
  const { data: existente, isLoading, error: erroCarga } = useQuery({
    queryKey: ['avaliacao-atendimento', agendamentoId],
    staleTime: 1000 * 30,
    queryFn: (): Promise<AvaliacaoExistente> =>
      carregarAvaliacao(supabase as unknown as Parameters<typeof carregarAvaliacao>[0], agendamentoId),
  });

  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  // Preenche com a avaliação já gravada quando ela chega (ou muda de atendimento).
  useEffect(() => {
    setNota(existente?.nota ?? 0);
    setComentario(existente?.comentario ?? '');
  }, [existente, agendamentoId]);
  useEffect(() => { setMsg(null); }, [agendamentoId]);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      await salvarAvaliacao(supabase as unknown as Parameters<typeof salvarAvaliacao>[0], {
        empresaId, agendamentoId, clienteId, nota, comentario,
      });
      setMsg({ tipo: 'ok', texto: 'Avaliação salva.' });
      qc.invalidateQueries({ queryKey: ['avaliacao-atendimento', agendamentoId] });
    } catch (e) {
      setMsg({ tipo: 'erro', texto: (e as Error).message || 'Não foi possível salvar a avaliação.' });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Painel style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <TituloPainel titulo="Avaliação do atendimento" />
      <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        {isLoading ? (
          <View style={{ gap: 10 }}><Sk w="40%" h={12} /><Sk w={180} h={28} r={8} /></View>
        ) : erroCarga ? (
          <Text style={{ fontFamily: 'Schibsted_500Medium', fontSize: 13, color: C.redTexto }}>
            {(erroCarga as Error).message}
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Toque
                  key={n}
                  onPress={() => setNota(n)}
                  disabled={salvando}
                  accessibilityLabel={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
                  hitSlop={6}
                >
                  <Star
                    size={30}
                    color={n <= nota ? C.amberTexto : C.border}
                    fill={n <= nota ? C.amberTexto : 'transparent'}
                    strokeWidth={1.8}
                  />
                </Toque>
              ))}
            </View>

            <TextInput
              value={comentario}
              onChangeText={setComentario}
              placeholder="Comentário (opcional)"
              placeholderTextColor={C.text4}
              multiline
              editable={!salvando}
              style={{
                minHeight: 72, textAlignVertical: 'top',
                backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 12,
                padding: 12, fontFamily: 'Schibsted_400Regular', fontSize: 14, color: C.text,
              }}
            />

            {msg && (
              <Text style={{ fontFamily: 'Schibsted_500Medium', fontSize: 13, color: msg.tipo === 'ok' ? C.greenTexto : C.redTexto }}>
                {msg.texto}
              </Text>
            )}

            <Botao cheio texto={salvando ? 'Salvando...' : existente ? 'Atualizar avaliação' : 'Salvar avaliação'} onPress={salvar} disabled={salvando || nota < 1} />
          </>
        )}
      </View>
    </Painel>
  );
}
