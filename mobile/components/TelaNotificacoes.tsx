import { useState, type ReactNode } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  Ban, Bell, CalendarDays, Check, CheckCheck, ChevronRight, ClipboardList, DollarSign, Gift, KeyRound, Package, Receipt, SlidersHorizontal, Wallet, X, type LucideIcon,
} from 'lucide-react-native';

import { CabecalhoTela, BotaoTopo, FaixaTopo } from '@/components/CabecalhoTela';
import { BotaoIcone, BotaoTexto, Erro, F, Filtros, Linha, Painel, QuadroIcone, Selo, TituloPainel, Vazio, type Tom } from '@/components/Pecas';
import { useAlertas, useAvisos, useAvisosNaoLidos, useMarcarLidas, type AvisoRow, type Alerta } from '@/hooks/useNotificacoes';
import {
  alertaTemRota, avisoTemRota, resumoAgendamentosHoje, rotaDoAviso, rotaDoDestino, rotuloNaoLidas, separarAlertas,
  TEXTOS_NOTIFICACOES as T, TIPOS_NOTIFICACAO, VISUAL_ALERTA, tipoNotificacao, type AreaApp, type CorAviso,
} from '@shared/notificacoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { useTema } from '@/lib/tema';
import { Sk } from '@/components/Esqueleto';

/** Cor do aviso (token de shared) → tom do quadro de ícone, igual ao web. */
const TOM: Record<CorAviso, Tom> = { primary: 'marca', amber: 'ambar', green: 'verde', red: 'rosa', rose: 'rosa' };

/** Ícones pelo nome lucide de shared (iguais em lucide-react e lucide-react-native). */
const ICONES: Record<string, LucideIcon> = {
  CalendarDays, ClipboardList, Package, Ban, Check, X, DollarSign, Wallet, Receipt, Gift, KeyRound,
};

const Quadro = ({ nome, cor }: { nome: string; cor: CorAviso }) => <QuadroIcone icone={ICONES[nome] ?? Bell} tom={TOM[cor]} />;

/** Erro de carga com "Tentar de novo" (igual ao web: nunca lista vazia por falha). */
function ErroCarga({ texto, onTentar }: { texto: string; onTentar: () => void }) {
  const { C } = useTema();
  return <View style={{ padding: 16, backgroundColor: C.redSoft }}><Erro texto={texto} aoTentar={onTentar} /></View>;
}

const Carregando = () => <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 16 }}>{[1, 2, 3].map(i => <Sk key={i} h={48} r={12} />)}</View>;

function LinhaAlerta({ alerta, onPress, dentro = false }: { alerta: Alerta; onPress: (() => void) | null; /** Dentro do resumo de hoje: sem ícone, recuada. */ dentro?: boolean }) {
  const { C } = useTema();
  const v = VISUAL_ALERTA[alerta.grupo];
  return (
    <Linha onPress={onPress ?? undefined} antes={dentro ? <View style={{ width: 40 }} /> : <Quadro nome={v.icone} cor={v.cor} />} titulo={alerta.titulo} apoio={alerta.descricao}
      depois={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {alerta.urgente && !dentro && <Selo tom="rosa" texto="Urgente" />}
          {!!onPress && <ChevronRight size={17} color={C.text4} strokeWidth={2} />}
        </View>
      } />
  );
}

function LinhaAviso({ aviso, onPress, onMarcar }: { aviso: AvisoRow; onPress: () => void; onMarcar: () => void }) {
  const { C } = useTema();
  const t = tipoNotificacao(aviso.tipo);
  const v = t ? TIPOS_NOTIFICACAO[t] : null;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;
  let titulo: ReactNode = <Text style={{ fontFamily: F.medio, fontSize: 15, color: C.text2 }}>{aviso.titulo}</Text>;
  if (!aviso.lida) titulo = (
    <View accessible accessibilityLabel={`${aviso.titulo}, não lido`} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} />
      <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 15, color: C.text }}>{aviso.titulo}</Text>
    </View>
  );
  return (
    <Linha onPress={onPress} antes={v ? <Quadro nome={v.icone} cor={v.cor} /> : <QuadroIcone icone={Bell} tom="neutro" />} titulo={titulo}
      apoio={aviso.mensagem ? <Text style={apoio}>{aviso.mensagem}</Text> : undefined}
      depois={aviso.lida ? undefined : (
        <BotaoIcone icone={Check} rotulo={T.marcarUma} onPress={onMarcar} />
      )}>
      <Text style={[apoio, { fontSize: 13 }]}>{v ? `${v.rotulo}, ` : ''}{rotuloDataHoraBRT(aviso.created_at)}</Text>
    </Linha>
  );
}

/**
 * Tela de Notificações do app, igual à do web (textos e regras de @shared/notificacoes):
 * - **Alertas** (calculados na hora, pela permissão de quem vê): os agendamentos de hoje viram
 *   uma linha-resumo expansível; tocar abre a tela do alerta. Na área da profissional, o alerta
 *   sem tela própria (aniversário, estoque...) não navega (`alertaTemRota`).
 * - **Avisos** (gravados): filtro Todas/Não lidas, contador de não lidas, marcar um (botão) ou
 *   todos; tocar marca como lido e abre a tela do aviso, quando ela existe na área.
 * Uma tela só para as duas áreas.
 */
export function TelaNotificacoes({ area }: { area: AreaApp }) {
  const { C } = useTema();
  const [filtro, setFiltro] = useState<'todas' | 'nao-lidas'>('todas');
  const [agsExpandido, setAgsExpandido] = useState(false);

  const alertasQ = useAlertas();
  const avisosQ = useAvisos(filtro === 'nao-lidas');
  const { naoLidas } = useAvisosNaoLidos();
  const { marcarUma, marcarTodas, marcandoTodas } = useMarcarLidas();

  const recarregando = alertasQ.isLoading || avisosQ.isLoading;
  const recarregar = () => { void alertasQ.refetch(); void avisosQ.refetch(); };

  /** Marca um aviso: avisa quando o banco não confirmou (apagado ou de outra pessoa). */
  async function marcar(id: string) {
    try {
      const { confirmados } = await marcarUma(id);
      if (confirmados.length === 0) Alert.alert(T.erroMarcar, T.avisoNaoMarcado);
    } catch (e) {
      Alert.alert(T.erroMarcar, e instanceof Error ? e.message : T.tentarDeNovo);
    }
  }

  async function abrirAviso(a: AvisoRow) {
    if (!a.lida) await marcar(a.id);
    if (avisoTemRota(a.tipo, 'app', area)) router.push(rotaDoAviso(a.tipo, 'app', area, a.agendamento_id) as any);
  }

  async function marcarTodasComoLidas() {
    try {
      await marcarTodas();
    } catch (e) {
      Alert.alert(T.erroMarcarTodas, e instanceof Error ? e.message : T.tentarDeNovo);
    }
  }

  const abrirAlerta = (a: Alerta) => (alertaTemRota(a.destino, 'app', area)
    ? () => router.push(rotaDoDestino(a.destino, 'app', area) as any)
    : null);

  const alertas = alertasQ.alertas;
  const { agendamentos: ags, outros } = separarAlertas(alertas ?? []);
  const resumoAg = resumoAgendamentosHoje(ags);
  const urgentes = (alertas ?? []).filter(a => a.urgente).length;
  const avisos = avisosQ.avisos;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={recarregando} onRefresh={recarregar} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela titulo={T.titulo} semOlho apoio={naoLidas == null ? undefined : naoLidas === 0 ? 'Tudo lido' : rotuloNaoLidas(naoLidas)}
            voltar={() => (router.canGoBack() ? router.back() : router.replace(rotaDoDestino({ tela: 'dashboard' }, 'app', area) as any))}
            acoesTopo={<BotaoTopo icone={SlidersHorizontal} rotulo="Escolher avisos" onPress={() => router.push(`/(${area})/configuracoes?aba=notificacoes` as any)} />} />
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {/* ── Alertas (calculados na hora) ── */}
          <Painel>
            <TituloPainel titulo={T.secaoAlertas}
              acao={alertas && alertas.length > 0 ? <Selo tom={urgentes > 0 ? 'rosa' : 'ambar'} texto={String(alertas.length)} /> : undefined} />
            {alertasQ.isError ? (
              <ErroCarga texto={alertasQ.error instanceof Error ? alertasQ.error.message : T.erroAlertas} onTentar={() => void alertasQ.refetch()} />
            ) : alertas === null ? (
              <Carregando />
            ) : alertas.length === 0 ? (
              <Vazio icone={Check} titulo={T.semAlertasTitulo} texto={T.semAlertas} />
            ) : (
              <>
                {resumoAg && (
                  <Linha onPress={() => setAgsExpandido(x => !x)} antes={<Quadro nome={VISUAL_ALERTA.agendamentos.icone} cor={VISUAL_ALERTA.agendamentos.cor} />}
                    titulo={resumoAg.titulo} apoio={resumoAg.descricao}
                    depois={<View style={{ transform: [{ rotate: agsExpandido ? '90deg' : '0deg' }] }}><ChevronRight size={17} color={C.text4} strokeWidth={2} /></View>} />
                )}
                {resumoAg && agsExpandido && ags.map(a => <LinhaAlerta key={a.id} dentro alerta={a} onPress={abrirAlerta(a)} />)}
                {outros.map(a => <LinhaAlerta key={a.id} alerta={a} onPress={abrirAlerta(a)} />)}
              </>
            )}
          </Painel>

          {/* ── Avisos (gravados no banco) ── */}
          <Painel>
            <TituloPainel titulo={T.secaoAvisos} />
            <Filtros style={{ marginBottom: 12 }} ativo={filtro} onChange={k => setFiltro(k as typeof filtro)}
              itens={[{ key: 'todas', label: T.filtroTodas }, { key: 'nao-lidas', label: T.filtroNaoLidas, n: naoLidas || undefined }]} />
            {(naoLidas ?? 0) > 0 && (
              <View style={{ paddingHorizontal: 16, marginTop: -6 }}>
                <BotaoTexto icone={CheckCheck} texto={marcandoTodas ? T.marcando : T.marcarTodas} onPress={marcarTodasComoLidas} disabled={marcandoTodas} />
              </View>
            )}
            {avisosQ.isError ? (
              <ErroCarga texto={avisosQ.error instanceof Error ? avisosQ.error.message : T.erroAvisos} onTentar={() => void avisosQ.refetch()} />
            ) : avisos === null ? (
              <Carregando />
            ) : avisos.length === 0 ? (
              <Vazio icone={Bell} titulo={filtro === 'nao-lidas' ? T.semAvisosNaoLidos : T.semAvisos}
                acao={filtro === 'nao-lidas' ? <BotaoTexto texto="Ver todos" onPress={() => setFiltro('todas')} /> : undefined} />
            ) : (
              avisos.map(a => <LinhaAviso key={a.id} aviso={a} onPress={() => void abrirAviso(a)} onMarcar={() => void marcar(a.id)} />)
            )}
            {avisosQ.temMais && (
              <View style={{ paddingHorizontal: 16, paddingVertical: 4, borderTopWidth: 1, borderTopColor: C.linha }}>
                <BotaoTexto texto={avisosQ.carregandoMais ? T.carregando : T.mostrarMais} onPress={avisosQ.carregarMais} disabled={avisosQ.carregandoMais} />
              </View>
            )}
          </Painel>
        </View>
      </ScrollView>
    </View>
  );
}
