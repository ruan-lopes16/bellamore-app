/**
 * Início da gestão: o próximo horário, o dia do estúdio, a receita do mês, o que precisa ser resolvido
 * e com quem falar. Mesma ordem e mesmas regras do web no celular.
 */
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MotiView } from 'moti';
import {
  Banknote, Cake, Calendar, CalendarPlus, ChevronRight, Package, Percent, Receipt, TrendingDown, TrendingUp, UserMinus, UserPlus,
} from 'lucide-react-native';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import { cartoesKpiDashboard, rotuloProgressoMeta } from '@shared/dashboard';
import { dataDoDia } from '@shared/agenda-grade';
import { faturamentoPrevistoDia } from '@shared/kpis-financeiros';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, horaBRT, rotuloDataHoraBRT, rotuloMesAno, somarMeses } from '@shared/periodos';
import { primeiroNome, saudacao } from '@shared/saudacao';
import { BotaoCriar, CabecalhoTela, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { Sk } from '@/components/Esqueleto';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import { Atalho, F, Linha, Numeros, Painel, QuadroIcone, Retrato, SeloSituacao, TituloPainel, Vazio, type Numero } from '@/components/Pecas';
import { ProximoHorario } from '@/components/ProximoHorario';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { Toque } from '@/components/Toque';
import { useDashboard } from '@/hooks/useDashboard';
import { useRelogio } from '@/hooks/useRelogio';
import { entrada } from '@/lib/movimento';
import { filaDoDia } from '@/lib/navegacaoEstudio';
import { usePermissoes } from '@/lib/permissions';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

/** Quantos horários em aberto a lista do dia mostra antes de "Ver todos". */
const NA_LISTA = 4;

function Dashboard() {
  const { C } = useTema();
  const { user, empresaAtiva } = useAuthStore();
  const { pode } = usePermissoes();
  const podeVerEstoque = pode('estoque.acessar');
  const podeVerFinanceiro = pode('financeiro.ver');
  const podeFecharComanda = pode('comanda.fechar');
  const [mesSolicitado, setMesSolicitado] = useState<string | null>(null);

  const {
    nav, kpisMes, kpisAnt, sparkline, sparklineAnterior, diasDoMes, meta, metaValor, metaPronta, isOwner,
    retiradasMes, emprestimosAbertos, despesasVencendo, reconquista, aniversariantes, hojePronto, agendamentosHoje,
    receitaHoje, receitaMes, variacaoReceitaMes, comissoesPendentes, estoqueBaixo, comandasNaoFechadas, financeiroPronto,
    comissoesPendentesPronto, mesDosNumeros, trocaMes, agendadas, receitaPrevista, isLoading, isError, erro, refetch,
  } = useDashboard(mesSolicitado, { podeVerFinanceiro, podeFecharComanda });
  // Troca de mês em curso: números do mês anterior esmaecidos até os novos chegarem.
  const opacidadeMes = trocaMes.atualizando ? 0.45 : 1;

  const agora = useRelogio();
  const hoje = dataDoDia(hojeBRT(agora));
  const dia = format(hoje, "EEEE',' d 'de' MMMM", { locale: ptBR });
  const [mostrarTudo, mostrar] = useState(false);
  const fila = filaDoDia(agendamentosHoje, agora.getTime(), mostrarTudo);
  const lista = mostrarTudo ? fila.visiveis : fila.visiveis.slice(0, NA_LISTA);
  const concluidos = agendamentosHoje.filter(a => a.status === 'concluido').length;
  const marcadoHoje = faturamentoPrevistoDia(agendamentosHoje);

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);
  const abrir = (rota: string) => router.push(`/(empresa)/${rota}` as never);

  const numeros: Numero[] = cartoesKpiDashboard(kpisMes, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt: formatarMoeda }).map(c => ({
    rotulo: c.rotulo, valor: c.valor, sigiloso: true,
    tom: c.tom === 'negativo' ? 'rosa' : c.tom === 'alerta' ? 'ambar' : undefined,
    apoio: (c.delta !== null || c.sub) ? (
      <>
        {c.delta !== null && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {c.delta >= 0 ? <TrendingUp size={13} color={C.greenTexto} strokeWidth={2.4} /> : <TrendingDown size={13} color={C.rose} strokeWidth={2.4} />}
            <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: c.delta >= 0 ? C.greenTexto : C.rose }}>{Math.abs(c.delta)}%</Text>
          </View>
        )}
        {c.sub && <SecretText style={{ fontFamily: c.subDestaque ? F.semi : F.normal, fontSize: 12.5, color: c.subDestaque ? C.amberTexto : C.text3 }}>{c.sub}</SecretText>}
      </>
    ) : undefined,
  }));
  if (podeVerFinanceiro) numeros.push({
    rotulo: 'Clientes agendadas',
    valor: agendadas === null ? '—' : String(agendadas.mes.clientes),
    apoio: agendadas === null ? undefined
      : nav.isMesAtual ? `${agendadas.dia.clientes} hoje, ${agendadas.semana.clientes} nesta semana`
      : nav.isFuturo ? 'Agendadas até agora' : `Em ${rotuloMesAno(nav.chave)}`,
  });

  const atalhos = [
    { icone: CalendarPlus, nome: 'Agendar', tom: 'marca' as const, rota: 'novo-agendamento', ver: true },
    { icone: Receipt, nome: 'Comanda', tom: 'rosa' as const, rota: 'nova-comanda', ver: podeFecharComanda },
    { icone: UserPlus, nome: 'Cliente', tom: 'verde' as const, rota: 'novo-cliente', ver: pode('clientes.cadastrar') },
    { icone: Banknote, nome: 'Despesa', tom: 'ambar' as const, rota: 'nova-despesa', ver: pode('despesas.gerenciar') },
  ].filter(a => a.ver);

  // ── Para resolver: cada linha leva à tela que resolve ──
  const seta = <ChevronRight size={18} color={C.text4} strokeWidth={2} />;
  const resolver: { id: string; no: (primeira: boolean) => ReactNode }[] = [];
  if (podeFecharComanda && comandasNaoFechadas.quantidade > 0 && comandasNaoFechadas.maisAntiga) {
    const antiga = comandasNaoFechadas.maisAntiga;
    resolver.push({ id: 'comandas', no: p => (
      <Linha key="comandas" primeira={p} antes={<QuadroIcone icone={Receipt} tom="rosa" />} depois={seta} onPress={() => abrir(`agendamento/${antiga.id}`)}
        titulo={`${comandasNaoFechadas.quantidade} ${comandasNaoFechadas.quantidade === 1 ? 'comanda não fechada' : 'comandas não fechadas'}`}
        apoio={`A mais antiga é de ${rotuloDataHoraBRT(antiga.data_hora_inicio)}`} />
    ) });
  }
  if (podeVerFinanceiro) for (const d of despesasVencendo) resolver.push({ id: d.id, no: p => (
    <Linha key={d.id} primeira={p} antes={<QuadroIcone icone={Banknote} tom="ambar" />} depois={seta} onPress={() => abrir('financeiro')} titulo={d.descricao}
      apoio={<Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
        <SecretText>{formatarMoeda(Number(d.valor))}</SecretText>{`, vence em ${d.data_vencimento.slice(8, 10)}/${d.data_vencimento.slice(5, 7)}`}
      </Text>} />
  ) });
  if (podeVerFinanceiro && comissoesPendentes.quantidade > 0) resolver.push({ id: 'comissoes', no: p => (
    <Linha key="comissoes" primeira={p} antes={<QuadroIcone icone={Percent} tom="ambar" />} depois={seta} onPress={() => abrir('comissoes')} titulo="Comissões a pagar"
      apoio={<Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
        <SecretText>{comissoesPendentesPronto ? formatarMoeda(comissoesPendentes.total) : '—'}</SecretText>{` em ${comissoesPendentes.quantidade} ${comissoesPendentes.quantidade === 1 ? 'serviço' : 'serviços'}`}
      </Text>} />
  ) });
  if (podeVerEstoque) for (const produto of estoqueBaixo) resolver.push({ id: produto.id, no: p => (
    <Linha key={produto.id} primeira={p} antes={<QuadroIcone icone={Package} tom="ambar" />} depois={seta} onPress={() => abrir('estoque')}
      titulo={produto.nome} apoio={`Restam ${produto.estoque_atual}, o mínimo é ${produto.estoque_minimo}`} />
  ) });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        <FaixaTopo marginBottom={0}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <LogoEmpresa nome={empresaAtiva?.nome ?? 'Meu Estúdio'} logoUrl={empresaAtiva?.logo_url} tamanho={46} claro soLogo />
            <View style={{ flex: 1 }}>
              <CabecalhoTela rotulo={empresaAtiva?.nome ?? 'Meu Estúdio'} titulo={saudacao(primeiroNome(user?.nome), agora)}
                apoio={dia.charAt(0).toUpperCase() + dia.slice(1)} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 }}>
            {/* Navegação de mês */}
            {podeVerFinanceiro && (
              <SeletorMes rotulo={rotuloMesAno(nav.chave)}
                onAnterior={() => setMesSolicitado(nav.anterior)}
                onSeguinte={nav.seguinte ? () => setMesSolicitado(nav.seguinte) : null} />
            )}
            <Espacador />
            <BotaoCriar rotulo="Agendar" icone={CalendarPlus} onPress={() => abrir('novo-agendamento')} />
          </View>
          {podeVerFinanceiro && (!nav.isMesAtual || trocaMes.aviso) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
              {!nav.isMesAtual && (
                <Toque onPress={() => setMesSolicitado(null)} accessibilityRole="button"
                  style={{ minHeight: 36, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.13)', borderRadius: 18, paddingHorizontal: 14 }}>
                  <Text style={{ fontFamily: F.forte, fontSize: 13.5, color: '#FFFFFF' }}>Voltar para hoje</Text>
                </Toque>
              )}
              {trocaMes.aviso && (
                <View accessibilityRole="progressbar" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                  <ActivityIndicator size="small" color={C.faixaTexto2} />
                  <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 12.5, color: C.faixaTexto2, flexShrink: 1 }}>{trocaMes.aviso}</Text>
                </View>
              )}
            </View>
          )}
        </FaixaTopo>

        {fila.proximo && <ProximoHorario key={fila.proximo.id} ag={fila.proximo} />}

        <View style={{ padding: 16, gap: 14 }}>
          {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
          {isError && (
            <Toque onPress={() => refetch()} accessibilityRole="button"
              style={{ backgroundColor: C.roseSoft, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.rose, marginBottom: 2 }}>Não foi possível carregar o painel</Text>
              <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{erro?.message ?? 'Falha ao buscar alguns dados'}. Toque para tentar de novo.</Text>
            </Toque>
          )}

          {/* ── O dia no estúdio ── */}
          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}>
            <Painel>
              <TituloPainel titulo="O dia no estúdio" acao={<Atalho texto="Abrir agenda" icone={ChevronRight} onPress={() => abrir('agenda')} />} />
              {hojePronto && agendamentosHoje.length > 0 && (
                <Text style={{ paddingHorizontal: 16, paddingBottom: 12, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>
                  {`${agendamentosHoje.length} ${agendamentosHoje.length === 1 ? 'horário' : 'horários'}, ${concluidos} ${concluidos === 1 ? 'concluído' : 'concluídos'}, `}
                  <SecretText>{formatarMoeda(marcadoHoje)}</SecretText> na agenda.
                  {podeVerFinanceiro && <>{'\n'}Faturado hoje: <SecretText style={{ fontFamily: F.forte, color: C.text }}>{hojePronto ? formatarMoeda(receitaHoje) : '—'}</SecretText></>}
                </Text>
              )}
              {!hojePronto && !isError ? (
                <View style={{ padding: 16, gap: 10 }}>{[1, 2, 3].map(i => <Sk key={i} h={46} r={10} />)}</View>
              ) : agendamentosHoje.length === 0 ? (
                <Vazio icone={Calendar} titulo="Nenhum horário hoje" texto="O que for marcado para hoje aparece aqui." />
              ) : lista.map((ag, i) => (
                <MotiView key={ag.id} from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={entrada(i * 25)}>
                  <Linha onPress={() => abrir(`agendamento/${ag.id}`)}
                    antes={<><Text style={{ width: 44, fontFamily: F.semi, fontSize: 14.5, color: C.text2 }}>{horaBRT(ag.data_hora_inicio)}</Text><Retrato nome={ag.cliente?.nome} tamanho={36} /></>}
                    titulo={ag.cliente?.nome ?? 'Cliente'}
                    apoio={`${ag.servico?.nome ?? 'Atendimento'}, com ${primeiroNome(ag.profissional?.nome) || 'a equipe'}`}
                    depois={<View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <SecretText style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{formatarMoeda(ag.valor)}</SecretText>
                      <SeloSituacao status={ag.status} />
                    </View>} />
                </MotiView>
              ))}
              {(mostrarTudo ? agendamentosHoje.length > NA_LISTA : agendamentosHoje.length > lista.length) && (
                <Toque onPress={() => mostrar(!mostrarTudo)} accessibilityRole="button"
                  style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: C.linha }}>
                  <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>{mostrarTudo ? 'Mostrar menos' : `Ver os ${agendamentosHoje.length} horários`}</Text>
                </Toque>
              )}
            </Painel>
          </MotiView>

          {/* ── Receita do mês ── */}
          {podeVerFinanceiro && (
            <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: opacidadeMes, translateY: 0 }} transition={entrada(60)}>
              <Painel style={{ padding: 16 }}>
                <Toque accessibilityRole="button" accessibilityHint="Abrir Financeiro" onPress={() => abrir('financeiro')}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, color: C.text3 }}>
                      {nav.isFuturo ? 'Receita prevista' : 'Receita'} de {rotuloMesAno(mesDosNumeros)}
                    </Text>
                    <ChevronRight size={18} color={C.text4} strokeWidth={2} />
                  </View>
                  <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
                    style={{ fontFamily: F.forte, fontSize: 34, lineHeight: 42, letterSpacing: -1, color: C.text }}>{nav.isFuturo
                      ? (receitaPrevista === null ? '—' : formatarMoeda(receitaPrevista))
                      : financeiroPronto ? formatarMoeda(receitaMes) : '—'}</SecretText>
                  {nav.isFuturo && (
                    <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>
                      Soma do que já está agendado até agora. Muda conforme entram novos horários.
                    </Text>
                  )}
                  {variacaoReceitaMes !== null && !nav.isFuturo && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
                      {variacaoReceitaMes >= 0 ? <TrendingUp size={15} color={C.greenTexto} strokeWidth={2.4} /> : <TrendingDown size={15} color={C.rose} strokeWidth={2.4} />}
                      <Text style={{ flexShrink: 1, fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                        <SecretText style={{ fontFamily: F.forte, color: variacaoReceitaMes >= 0 ? C.greenTexto : C.rose }}>{`${Math.abs(variacaoReceitaMes)}%`}</SecretText>
                        {` ${nav.isMesAtual ? 'sobre o mesmo período de' : 'sobre'} ${rotuloMesAno(somarMeses(mesDosNumeros, -1)).split(' ')[0].toLowerCase()}`}
                      </Text>
                    </View>
                  )}
                  <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3, marginTop: 3 }}>
                    Lucro <SecretText style={{ fontFamily: F.forte, color: C.text }}>{financeiroPronto ? formatarMoeda(kpisMes.lucro) : '—'}</SecretText>
                  </Text>
                  {kpisMes.mesesComFechamento.length > 0 && (
                    <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, marginTop: 6 }}>
                      Mês com fechamento importado: a linha mostra só os lançamentos feitos no app.
                    </Text>
                  )}
                </Toque>

                {/* ── Meta do mês ── */}
                {metaPronta && meta.temMeta && (
                  <View style={{ marginTop: 16, gap: 7 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                      <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>Meta do mês</Text>
                      <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{formatarMoeda(metaValor)}</SecretText>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: C.trilho, overflow: 'hidden' }}>
                      <View style={{ height: 8, borderRadius: 4, width: `${meta.percentual}%`, backgroundColor: meta.atingida ? C.green : C.accent }} />
                    </View>
                    <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{rotuloProgressoMeta(meta, formatarMoeda)}</SecretText>
                  </View>
                )}

                {/* Linha de desempenho: mês exibido x mês anterior (não existe para mês futuro). */}
                {!nav.isFuturo && financeiroPronto && (
                  <LinhaDesempenho atual={sparkline} anterior={sparklineAnterior} totalDias={diasDoMes}
                    rotuloAtual={rotuloMesAno(mesDosNumeros).split(' ')[0]}
                    rotuloAnterior={rotuloMesAno(somarMeses(mesDosNumeros, -1)).split(' ')[0]} />
                )}
              </Painel>
            </MotiView>
          )}

          {/* ── Para resolver ── */}
          {resolver.length > 0 && (
            <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(100)}>
              <Painel>
                <TituloPainel titulo="Para resolver" acao={<Contagem n={resolver.length} />} />
                {resolver.map((r, i) => r.no(i === 0))}
              </Painel>
            </MotiView>
          )}

          {/* ── Ações rápidas ── */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {atalhos.map(a => (
              <Toque key={a.nome} onPress={() => abrir(a.rota)} accessibilityRole="button"
                style={{ flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16 }}>
                <QuadroIcone icone={a.icone} tom={a.tom} tamanho={38} />
                <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 13, color: C.text2 }}>{a.nome}</Text>
              </Toque>
            ))}
          </View>

          {/* ── Números do mês (mesma lista do web) ── */}
          {podeVerFinanceiro && financeiroPronto && (
            <View style={{ opacity: opacidadeMes }}><Numeros itens={numeros} /></View>
          )}

          {/* ── Contatar esta semana ── */}
          {podeVerFinanceiro && aniversariantes.length > 0 && (
            <Painel>
              <TituloPainel titulo="Aniversariantes" acao={<Contagem n={aniversariantes.length} />} />
              {aniversariantes.map((c, i) => (
                <Linha key={c.id} primeira={i === 0} antes={<QuadroIcone icone={Cake} />} depois={seta} onPress={() => abrir(`cliente/${c.id}`)}
                  titulo={c.nome} apoio={`${c.dataAniversario.slice(8, 10)}/${c.dataAniversario.slice(5, 7)}, ${c.rotulo}`} />
              ))}
            </Painel>
          )}
          {podeVerFinanceiro && reconquista.length > 0 && (
            <Painel>
              <TituloPainel titulo="Reconquistar" apoio="Clientes que não voltam há um tempo" acao={<Contagem n={reconquista.length} />} />
              {reconquista.map((c, i) => (
                <Linha key={c.clienteId} primeira={i === 0} antes={<QuadroIcone icone={UserMinus} tom="rosa" />} depois={seta} onPress={() => abrir(`cliente/${c.clienteId}`)}
                  titulo={c.nome} apoio={`Sem visita há ${c.diasSemVisita} dias`} />
              ))}
            </Painel>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Contagem({ n }: { n: number }) {
  const { C } = useTema();
  return (
    <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.roseSoft }}>
      <Text style={{ fontFamily: F.forte, fontSize: 13, color: C.rose }}>{n}</Text>
    </View>
  );
}

export default comTemaDoUsuario(Dashboard);
