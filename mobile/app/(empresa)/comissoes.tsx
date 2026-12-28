/**
 * @file (empresa)/comissoes.tsx
 * Comissões da equipe, igual ao web (ComissoesGestorView): 3 números, lista de profissionais e,
 * ao tocar numa delas, bruto, comissão e serviços feitos. "Ver histórico" troca a lista pelas
 * comissões uma a uma; o voltar do Android retorna à lista.
 */
import { useCallback, useState } from 'react';
import { Alert, BackHandler, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MotiView } from 'moti';
import { Banknote, Check, ChevronDown, HandCoins, History, Lock } from 'lucide-react-native';

import { useComissoesGestor } from '@/hooks/useComissoesGestor';
import { entrada } from '@/lib/movimento';
import { usePermissoes } from '@/lib/permissions';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { ListaComissoes, useFiltroComissoes } from '@/components/comissoes/ListaComissoes';
import { SkLista, SkNumeros } from '@/components/Esqueleto';
import { AvisoTela } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Erro, F, Numeros, Painel, Retrato, Vazio } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Toque } from '@/components/Toque';
import { rotuloPercentualComissao, proporcaoPaga, type ComissoesDaProfissional } from '@shared/comissoes';
import { definicaoComissoes } from '@shared/exportacao/comissoes';
import { formatarMoeda } from '@shared/moeda';
import { PERIODOS_COMISSAO, rotuloPeriodoComissao, chaveDiaBRT, datasDoPeriodo, rotuloDataBR, type PeriodoComissao } from '@shared/periodos';

// ── Confirmação do pagamento ─────────────────────────────────

function ConfirmarPagamento({ nome, valor, oQue, onClose, onConfirmar }: {
  nome: string; valor: number; oQue: string; onClose: () => void; onConfirmar: () => Promise<unknown>;
}) {
  const { C } = useTema();
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    setSalvando(true);
    try {
      await onConfirmar();
      onClose();
    } catch (e) {
      Alert.alert('Não foi possível registrar o pagamento', (e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Gaveta titulo={`Pagar ${nome}`} apoio={oQue} aoFechar={onClose}
      pe={<Botao cheio icone={salvando ? undefined : Check} texto={salvando ? 'Salvando…' : 'Confirmar pagamento'} onPress={confirmar} disabled={salvando} />}>
      <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderRadius: 14, backgroundColor: C.primarySoft, gap: 2 }}>
        <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>A repassar</Text>
        <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.forte, fontSize: 28, letterSpacing: -0.6, color: C.text }}>{formatarMoeda(valor)}</SecretText>
      </View>
      <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>As comissões ficam marcadas como pagas. O dinheiro você repassa por fora.</Text>
    </Gaveta>
  );
}

// ── Uma profissional ─────────────────────────────────────────

/** Fechado, quanto falta pagar; aberto, bruto, comissão e serviços feitos, com o que já foi pago. */
function CartaoProfissional({ prof, anterior, aberta, ordem, podePagar, onAbrir, onPagar, onHistorico }: {
  prof: ComissoesDaProfissional;
  /** Pendente de antes do período mostrado. */
  anterior: number;
  aberta: boolean;
  ordem: number;
  podePagar: boolean;
  onAbrir: () => void;
  onPagar: (anteriores: boolean) => void;
  onHistorico: () => void;
}) {
  const { C } = useTema();
  const temPeriodo = prof.itens.length > 0;
  const devendo = prof.pendente !== 0;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 };
  return (
    <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(Math.min(ordem, 8) * 35)}>
      <Painel>
        <Toque onPress={onAbrir} accessibilityRole="button" accessibilityState={{ expanded: aberta }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 }}>
          <Retrato nome={prof.nome} tamanho={46} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 15.5, color: C.text }}>{prof.nome}</Text>
            <Text style={apoio}>
              {!temPeriodo ? 'Sem comissão neste período' : prof.percentual === null ? 'Percentuais diferentes no período' : `${rotuloPercentualComissao(prof.percentual)} por serviço`}
              {anterior !== 0 && <>. Ficou <SecretText style={apoio}>{formatarMoeda(anterior)}</SecretText> de antes</>}
            </Text>
          </View>
          {temPeriodo && (
            <View style={{ alignItems: 'flex-end' }}>
              <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(devendo ? prof.pendente : prof.total)}</SecretText>
              <Text style={{ fontFamily: F.semi, fontSize: 13, color: devendo ? C.amberTexto : C.greenTexto }}>{devendo ? 'a pagar' : 'tudo pago'}</Text>
            </View>
          )}
          <View style={{ transform: [{ rotate: aberta ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={C.text3} /></View>
        </Toque>
        {aberta && (
          <View style={{ borderTopWidth: 1, borderTopColor: C.linha, padding: 14, gap: 14 }}>
            <Numeros destaquePrimeiro itens={[
              { rotulo: 'Bruto dos serviços', valor: formatarMoeda(prof.bruto), sigiloso: true },
              { rotulo: temPeriodo ? `Comissão (${rotuloPercentualComissao(prof.percentual)})` : 'Comissão', valor: formatarMoeda(prof.total), sigiloso: true },
              { rotulo: 'Serviços feitos', valor: String(prof.servicos) },
            ]} />
            {temPeriodo && (
              <View style={{ gap: 7 }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: C.trilho }}>
                  <View style={{ height: 8, borderRadius: 4, width: `${proporcaoPaga(prof) * 100}%`, backgroundColor: C.green }} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 }}>
                  <Text style={apoio}>Já pago <SecretText style={{ ...apoio, fontFamily: F.semi, color: C.text2 }}>{formatarMoeda(prof.pago)}</SecretText></Text>
                  <Text style={apoio}>{devendo ? <>A pagar <SecretText style={{ ...apoio, fontFamily: F.semi, color: C.text2 }}>{formatarMoeda(prof.pendente)}</SecretText></> : 'Nada a pagar'}</Text>
                </View>
              </View>
            )}
            {anterior !== 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 8, paddingVertical: 8, minHeight: 52, borderRadius: 12, backgroundColor: C.amberSoft }}>
                <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, color: C.text }}>
                  De períodos anteriores: <SecretText style={{ fontFamily: F.forte, fontSize: 14, color: C.text }}>{formatarMoeda(anterior)}</SecretText>
                </Text>
                {anterior > 0 && podePagar && <Botao texto="Pagar também" onPress={() => onPagar(true)} />}
              </View>
            )}
            {temPeriodo && (
              <View style={{ gap: 10 }}>
                {prof.pendente > 0 && podePagar && <Botao cheio icone={HandCoins} texto="Pagar o período" onPress={() => onPagar(false)} />}
                <Botao icone={History} texto="Ver histórico" onPress={onHistorico} />
              </View>
            )}
          </View>
        )}
      </Painel>
    </MotiView>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Comissoes() {
  const { C } = useTema();
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  /** O pagamento aberto é do que ficou de antes do período (e não do período). */
  const [pagandoAntes, setPagandoAntes] = useState(false);
  const lista = useFiltroComissoes();
  /** Profissional com o resumo aberto na lista (null = todas fechadas). */
  const [abertaId, setAbertaId] = useState<string | null>(null);
  /** Profissional do histórico na tela (null = lista). O nome fica para períodos sem comissão dela. */
  const [historico, setHistorico] = useState<{ id: string; nome: string } | null>(null);
  const noHistorico = historico !== null;
  useFocusEffect(useCallback(() => {
    if (!noHistorico) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setHistorico(null); return true; });
    return () => sub.remove();
  }, [noHistorico]));
  function abrirHistorico(p: ComissoesDaProfissional) {
    lista.limpar();
    setHistorico({ id: p.profissionalId, nome: p.nome });
  }

  // Trava de permissão dentro da tela (a rota também é alcançável pela Equipe ou por deep link).
  const { pode } = usePermissoes();
  const podeVer = pode('comissoes.ver_todas');
  const podePagar = pode('comissoes.pagar');

  const { limites, itens, profissionais, anteriores, resumo, pronto, isFetching, isError, erro, refetch, pagar } =
    useComissoesGestor(periodo, deslocamento, podeVer);
  // Pagamento derivado da lista atual: reflete o valor depois do refetch.
  const alvo = profissionais.find((x) => x.profissionalId === pagandoId);
  const aPagar = !alvo ? null : pagandoAntes ? anteriores[alvo.profissionalId] ?? null : { ids: alvo.idsPendentes, valor: alvo.pendente };
  const rotulo = rotuloPeriodoComissao(periodo, limites);
  const podeAvancar = deslocamento < 0;

  const doHistorico = historico ? profissionais.find((p) => p.profissionalId === historico.id) ?? null : null;
  const pendenteAnterior = Object.values(anteriores).reduce((t, p) => t + Math.round(p.valor * 100), 0) / 100;
  const bruto = profissionais.reduce((t, p) => t + Math.round(p.bruto * 100), 0) / 100;
  const servicos = profissionais.reduce((t, p) => t + p.servicos, 0);
  const apoio = { fontFamily: F.normal, fontSize: 12.5, lineHeight: 17, color: C.text3 } as const;

  if (!podeVer) return <AvisoTela titulo="Comissões" icone={Lock} texto="Sem permissão para ver as comissões da equipe" voltar={() => router.back()} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* A key volta a rolagem ao topo na troca entre lista e histórico. */}
      <ScrollView
        key={historico?.id ?? 'lista'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => refetch()} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela rotulo={historico ? 'Comissões' : 'Caixa'} titulo={historico ? `Histórico de ${historico.nome}` : 'Comissões'} apoio={datasDoPeriodo(limites)}
            voltar={() => (historico ? setHistorico(null) : router.back())}
            acoesTopo={
              <BotaoExportar
                redondo
                definicao={pronto && !isError ? definicaoComissoes(rotulo) : null}
                getLinhas={() => (historico ? doHistorico?.itens ?? [] : itens).map((c) => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), servico: c.servicoNome, valorServico: c.valorServico, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' }))}
              />
            }>
            {/* Período: opções e navegação (nunca o futuro) */}
            <SmoothTabs style={{ width: '100%' }} tabs={PERIODOS_COMISSAO} active={periodo} onChange={k => { setPeriodo(k as PeriodoComissao); setDeslocamento(0); }} />
            <SeletorMes rotulo={rotulo}
              onAnterior={() => setDeslocamento((d) => d - 1)}
              onSeguinte={podeAvancar ? () => setDeslocamento((d) => d + 1) : null} />
          </CabecalhoTela>
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
          {isError ? (
            <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
              <Erro texto={`Não foi possível carregar as comissões. ${erro?.message ?? 'Falha ao buscar os dados.'}`} aoTentar={() => refetch()} />
            </Painel>
          ) : !pronto ? (
            <><SkNumeros n={3} style={{ marginHorizontal: 0 }} /><SkLista linhas={4} style={{ marginHorizontal: 0 }} /></>
          ) : historico ? (
            <ListaComissoes itens={doHistorico?.itens ?? []} periodo={periodo} controle={lista} />
          ) : (
            <>
              <Numeros destaquePrimeiro itens={[
                { rotulo: 'Comissões do período', valor: formatarMoeda(resumo.total), sigiloso: true, apoio: <Text style={apoio}>{servicos} {servicos === 1 ? 'serviço' : 'serviços'}, <SecretText style={apoio}>{formatarMoeda(bruto)}</SecretText> brutos</Text> },
                { rotulo: 'Já pago', valor: formatarMoeda(resumo.pago), sigiloso: true, apoio: resumo.total > 0 ? `${Math.round((resumo.pago / resumo.total) * 100)}% do período` : undefined },
                { rotulo: 'A pagar', valor: formatarMoeda(resumo.pendente), sigiloso: true, tom: resumo.pendente > 0 ? 'rosa' : undefined, apoio: pendenteAnterior !== 0
                  ? <Text style={apoio}>+ <SecretText style={apoio}>{formatarMoeda(pendenteAnterior)}</SecretText> de períodos anteriores</Text>
                  : resumo.pendente !== 0 ? 'neste período' : 'Tudo em dia' },
              ]} />
              {profissionais.length === 0 ? (
                <Painel><Vazio icone={Banknote} titulo="Sem comissões" texto="Nenhuma comissão neste período. Elas nascem quando um atendimento é concluído." /></Painel>
              ) : (
                <>
                  <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, color: C.text, marginTop: 4, marginBottom: -4 }}>Profissionais</Text>
                  {profissionais.map((p, idx) => (
                    <CartaoProfissional key={p.profissionalId} prof={p} ordem={idx} anterior={anteriores[p.profissionalId]?.valor ?? 0} podePagar={podePagar}
                      aberta={p.profissionalId === abertaId} onAbrir={() => setAbertaId(p.profissionalId === abertaId ? null : p.profissionalId)}
                      onPagar={(antes) => { setPagandoAntes(antes); setPagandoId(p.profissionalId); }} onHistorico={() => abrirHistorico(p)} />
                  ))}
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {alvo && aPagar && aPagar.valor > 0 && (
        <ConfirmarPagamento nome={alvo.nome} valor={aPagar.valor}
          oQue={pagandoAntes ? `Pendentes de antes de ${rotuloDataBR(limites.startDate)}` : `Pendentes de ${rotulo}`}
          onClose={() => setPagandoId(null)}
          onConfirmar={async () => {
            await pagar(aPagar.ids);
            Alert.alert('Comissões pagas', `Pagamento registrado para ${alvo.nome}.`);
          }} />
      )}
    </View>
  );
}

export default comTemaDoUsuario(Comissoes);
