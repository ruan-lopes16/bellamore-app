import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, FileText, History, Mail, Percent, Power, PowerOff, UserCheck, UserCog, UserX, X, type LucideIcon } from 'lucide-react-native';

import { BotaoTexto, Erro, F, Linha, Painel, QuadroIcone, Selo, TituloPainel } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import {
  carregarConvitesPendentes, cancelarConvite, carregarHistoricoEquipe, cursorHistoricoEquipe, podeCancelarConvite,
  type ConvitePendente,
} from '@shared/convites-consultas';
import {
  rotuloPapelEquipe, descreverHistoricoEquipe, quandoHistoricoEquipe,
  type LinhaHistoricoEquipe,
} from '@shared/equipe';

/** Um ícone por tipo de mudança, os mesmos do web. */
const ICONES: Record<string, LucideIcon> = {
  convite_enviado: Mail, convite_aceito: UserCheck, convite_recusado: UserX, convite_cancelado: UserX,
  login_trocado: AtSign, desativado: PowerOff, reativado: Power, papel_trocado: UserCog,
  comissao_trocada: Percent, contrato_trocado: FileText,
};

function ErroDaSecao({ texto, aoTentar }: { texto: string; aoTentar: () => void }) {
  const { C } = useTema();
  return <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}><Erro texto={texto} aoTentar={aoTentar} /></Painel>;
}

/**
 * Seção "Convites pendentes" da Equipe (migration 092): nome, e-mail, papel, data e Cancelar com
 * confirmação. Sem a 092 a lista vem vazia e a seção não aparece. Só para quem tem `equipe.gerenciar`
 * (a tela decide); convite de gestora só a dona cancela (botão escondido, igual ao web; o banco também recusa).
 */
export function ConvitesPendentesSecao({ empresaId, isOwner }: { empresaId: string; isOwner: boolean }) {
  const { C } = useTema();
  const qc = useQueryClient();
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);

  const { data: convites = [], isError, error, refetch } = useQuery({
    queryKey: ['convites-pendentes', empresaId],
    staleTime: 1000 * 30,
    queryFn: () => carregarConvitesPendentes(supabase, empresaId),
  });

  async function cancelar(c: ConvitePendente) {
    setCancelandoId(c.id);
    try {
      await cancelarConvite(supabase, empresaId, c.id);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível cancelar o convite.');
    } finally {
      setCancelandoId(null);
      qc.invalidateQueries({ queryKey: ['convites-pendentes'] });
      qc.invalidateQueries({ queryKey: ['equipe-historico'] });
    }
  }

  function confirmarCancelar(c: ConvitePendente) {
    if (cancelandoId) return;
    Alert.alert(
      'Cancelar convite',
      `O convite para ${c.nome || c.email} será cancelado e ela não poderá mais aceitá-lo. Você pode enviar outro depois.`,
      [
        { text: 'Manter convite', style: 'cancel' },
        { text: 'Cancelar convite', style: 'destructive', onPress: () => { void cancelar(c); } },
      ],
    );
  }

  if (isError) return <ErroDaSecao texto={error instanceof Error ? error.message : 'Não foi possível carregar os convites pendentes.'} aoTentar={() => refetch()} />;
  if (convites.length === 0) return null;

  return (
    <Painel>
      <TituloPainel titulo="Convites pendentes" acao={<Selo tom="ambar" texto={`${convites.length} aguardando aceite`} />} />
      {convites.map((c) => (
        <Linha key={c.id} antes={<QuadroIcone icone={Mail} tom="ambar" />} titulo={c.nome || c.email}
          apoio={<>
            {!!c.nome && <Text numberOfLines={1} style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{c.email}</Text>}
            <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{rotuloPapelEquipe(c.role)}, {quandoHistoricoEquipe(c.criado_em)}</Text>
          </>}
          depois={podeCancelarConvite(c.role, isOwner) ? (
            <Toque onPress={() => confirmarCancelar(c)} disabled={cancelandoId !== null} accessibilityRole="button" accessibilityLabel={`Cancelar o convite de ${c.nome || c.email}`}
              style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, opacity: cancelandoId !== null ? 0.5 : 1 }}>
              <X size={15} color={C.rose} strokeWidth={2.2} />
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.rose }}>{cancelandoId === c.id ? 'Cancelando…' : 'Cancelar'}</Text>
            </Toque>
          ) : undefined} />
      ))}
    </Painel>
  );
}

/**
 * Seção "Histórico" da Equipe (migration 092), paginada com "Mostrar mais" (mais recentes primeiro).
 * Frases de `descreverHistoricoEquipe`; e-mails já vêm mascarados do banco para quem não é a dona.
 * Sem a 092 (`disponivel: false`) a seção some. `nomes` = user_id → nome, montado pela tela.
 */
export function HistoricoEquipeSecao({ empresaId, nomes }: { empresaId: string; nomes: Record<string, string> }) {
  const { C } = useTema();
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroMais, setErroMais] = useState('');
  // Páginas além da primeira; a primeira vem do useQuery e se renova ao invalidar (aí as extras zeram).
  const [extras, setExtras] = useState<{ linhas: LinhaHistoricoEquipe[]; temMais: boolean; paginas: number }>({ linhas: [], temMais: false, paginas: 0 });

  const { data, isError, error, refetch } = useQuery({
    queryKey: ['equipe-historico', empresaId],
    staleTime: 1000 * 30,
    queryFn: async () => {
      const primeira = await carregarHistoricoEquipe(supabase, empresaId);
      setExtras({ linhas: [], temMais: false, paginas: 0 });
      setErroMais('');
      return primeira;
    },
  });

  async function mostrarMais() {
    if (carregandoMais) return;
    setCarregandoMais(true);
    setErroMais('');
    try {
      const prox = extras.paginas + 1;
      const r = await carregarHistoricoEquipe(supabase, empresaId, cursorHistoricoEquipe([...(data?.linhas ?? []), ...extras.linhas]));
      setExtras((a) => ({ linhas: [...a.linhas, ...r.linhas], temMais: r.temMais, paginas: prox }));
    } catch (e) {
      setErroMais(e instanceof Error ? e.message : 'Não foi possível carregar mais.');
    } finally {
      setCarregandoMais(false);
    }
  }

  if (isError) return <ErroDaSecao texto={error instanceof Error ? error.message : 'Não foi possível carregar o histórico da equipe.'} aoTentar={() => refetch()} />;
  if (!data || !data.disponivel) return null;

  const linhas = [...data.linhas, ...extras.linhas];
  const temMais = extras.paginas === 0 ? data.temMais : extras.temMais;

  return (
    <Painel>
      <TituloPainel titulo="Mudanças na equipe" />
      {linhas.length === 0 && <Text style={{ paddingHorizontal: 16, paddingBottom: 16, fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Nada no histórico ainda.</Text>}
      {linhas.map((h) => (
        <Linha key={h.id} antes={<QuadroIcone icone={ICONES[h.acao] ?? History} />}
          titulo={<Text style={{ fontFamily: F.medio, fontSize: 14.5, lineHeight: 20, color: C.text }}>{descreverHistoricoEquipe(h, nomes)}</Text>}
          apoio={quandoHistoricoEquipe(h.criado_em)} />
      ))}
      {(temMais || !!erroMais) && (
        <View style={{ borderTopWidth: 1, borderTopColor: C.linha, paddingHorizontal: 16, paddingVertical: 4 }}>
          {!!erroMais && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.redTexto, paddingTop: 8 }}>{erroMais}</Text>}
          {temMais && <BotaoTexto texto={carregandoMais ? 'Carregando…' : 'Mostrar mais'} onPress={mostrarMais} disabled={carregandoMais} />}
        </View>
      )}
    </Painel>
  );
}
