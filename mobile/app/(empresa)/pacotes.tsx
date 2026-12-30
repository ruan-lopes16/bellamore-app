/**
 * @file pacotes.tsx
 * Pacotes no app — a mesma tela do web (web/app/(app)/pacotes/page.tsx).
 *
 * ## Abas
 * - Catálogo  : cartões (CartaoPacote) com "Vender"; editar, desativar e excluir no botão do canto
 * - Vendidos  : filtros Todos, Ativos, Concluídos, Expirados e A cobrar; a linha abre VendidoGaveta
 * - Relatório : utilização por pacote (calcularRelatorioUtilizacao), com exportação
 *
 * ## Regras (shared)
 * - saldo e status: saldoSessoes / statusPacoteCliente (hooks/usePacotes.ts), último dia de validade vale
 * - venda: VenderPacoteSheet → venderPacote ("Cobrar agora" ou "Cobrar na comanda", migration 096)
 * - excluir venda: excluirPacoteCliente (sem a 096: caminho antigo, com linhas conferidas)
 * - permissões: cadastrar = pacotes.gerenciar; vender e excluir venda = pacotes.vender
 */
import { useCallback, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams, useSegments } from 'expo-router';
import { ChevronRight, Gift, Pencil, Power, SearchX, Trash2 } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { useModelosObs } from '@/components/observacoes/useObservacoes';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import {
  usePacotes, usePacotesVendidos, usePacotesRelatorio,
  type PacoteCatalogo, type PacoteVendido,
} from '@/hooks/usePacotes';
import { useServicosEmpresa } from '@/hooks/useServicosEmpresa';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo, AbasFaixa } from '@/components/CabecalhoTela';
import { Gaveta } from '@/components/Gaveta';
import { SeletorMes } from '@/components/SeletorMes';
import { SecretText } from '@/components/Secret';
import { AvisoCurto, Botao, Erro, F, Filtros, Linha, Painel, QuadroIcone, Retrato, Vazio, type AvisoDaTela } from '@/components/Pecas';
import { CartaoCriar, CartaoPacote } from '@/components/pacotes/CartaoPacote';
import { RelatorioPacotes } from '@/components/pacotes/RelatorioPacotes';
import { VendidoGaveta } from '@/components/pacotes/VendidoGaveta';
import { SelosVendido, Sessoes, fmtData } from '@/components/pacotes/pecas';
import { VenderPacoteSheet } from '@/components/pacotes/VenderPacoteSheet';
import { definicaoPacotesCatalogo, definicaoPacotesVendidos, definicaoPacotesUtilizacao } from '@shared/exportacao/pacotes';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import {
  podeExcluirPacoteVendido, filtrarVendidos, rotuloStatusVendido, estaACobrar, textoExcluirVendido,
  MSG_SESSOES_USADAS, MSG_EXCLUSAO_SEM_096, TITULO_EXCLUIR_VENDIDO, type FiltroVendidos, textoVendidosVazio,
} from '@shared/pacotes';
import { textoSessoes, vencemAte, vendasDoMes } from '@shared/pacotes-cartao';
import {
  excluirPacoteCliente, excluirVendaPacotes, MSG_VENDA_VARIOS_PACOTES, ErroPacote, SemMigration096, MSG_VENDIDO_A_COBRAR, tituloSucessoVendaPacote,
} from '@shared/pacotes-venda';
import { marcarComboUtilizado, pacotesDaMesmaVenda } from '@shared/pacotes-consultas';
import { acoesPacoteVendido } from '@shared/permissoes';
import { hojeBRT, rotuloMesAno, somarDias, somarMeses } from '@shared/periodos';
import { useTema, comTemaDoUsuario } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { SkCartoes, SkLista, SkChips, SkNumeros } from '@/components/Esqueleto';

type TipoCatalogo = 'todos' | 'pacote' | 'combo' | 'inativo';
/** Inativo só aparece em "Todos" e no próprio filtro. */
const doTipo = (p: PacoteCatalogo, t: TipoCatalogo) =>
  t === 'todos' || (t === 'inativo' ? !p.ativo : p.ativo && (t === 'combo' ? !p.controla_sessoes : p.controla_sessoes));

/** Cliente, pacote e sessões usadas; valor e situação à direita. Tocar abre a gaveta com as ações. */
function LinhaVendido({ v, primeira, onAbrir }: { v: PacoteVendido; primeira: boolean; onAbrir: () => void }) {
  const { C } = useTema();
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 } as const;
  return (
    <Linha primeira={primeira} onPress={onAbrir} antes={<Retrato nome={v.cliente.nome} />}
      titulo={
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{v.cliente.nome}</Text>
          <SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{v.valor_pago != null ? formatarMoeda(v.valor_pago) : '—'}</SecretText>
        </View>
      }
      apoio={
        <Text numberOfLines={2} style={apoio}>{v.pacote.nome}{v.observacao ? `, “${v.observacao}”` : ''}</Text>
      }
      depois={<ChevronRight size={17} color={C.text4} strokeWidth={2} />}>
      {v.pacote.controla_sessoes && <View style={{ marginVertical: 5 }}><Sessoes total={v.total_sessoes} usadas={v.usadas} /></View>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 10, rowGap: 6 }}>
        <Text style={apoio}>{textoSessoes({ controlaSessoes: v.pacote.controla_sessoes, total: v.total_sessoes, usadas: v.usadas })}, {v.data_validade ? `até ${fmtData(v.data_validade)}` : 'sem validade'}</Text>
        <SelosVendido v={v} />
      </View>
    </Linha>
  );
}

function Pacotes() {
  const { C } = useTema();
  const { empresaAtiva } = useAuthStore();
  const { pode, isOwner, papel } = usePermissoes();
  const { disponivel: temObs } = useModelosObs();
  const empresaId = empresaAtiva?.id;
  // A mesma tela abre na área da profissional: serviços e agendamento seguem na área em que a pessoa está.
  const area = useSegments()[0] === '(profissional)' ? '/(profissional)' : '/(empresa)';
  const podeGerenciarCatalogo = pode('pacotes.gerenciar');
  const podeVender = pode('pacotes.vender');
  // Pacote vendido (excluir, combo, sessões): regra única de shared, igual à RLS (093/096).
  // B11: "Excluir" também para gestora/dona (o banco aceita `pacotes.vender` OU gestora/dona, 100).
  const acoesVendido = { ...acoesPacoteVendido(pode), excluir: podeExcluirPacoteVendido(podeVender, isOwner ? 'owner' : papel) };
  const qc = useQueryClient();

  // Aba pedida pela tela de Serviços (?aba=vendidos|relatorio): Serviços e pacotes são uma tela só.
  const { aba: abaPedida } = useLocalSearchParams<{ aba?: string }>();
  const [aba, setAba] = useState<'catalogo' | 'vendidos' | 'relatorio'>(
    abaPedida === 'vendidos' || abaPedida === 'relatorio' ? abaPedida : 'catalogo');
  const [filtro, setFiltro] = useState<FiltroVendidos>('todos');
  const [tipoCat, setTipoCat] = useState<TipoCatalogo>('todos');
  const [busca, setBusca] = useState('');
  const [mes, setMes] = useState(() => hojeBRT().slice(0, 7));
  /** Vendido com a gaveta aberta. Pelo id, para acompanhar a lista depois de cada recarga. */
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [comAcoes, setComAcoes] = useState<PacoteCatalogo | null>(null);
  const [vendendo, setVendendo] = useState<PacoteCatalogo | null>(null);
  const [marcando, setMarcando] = useState(false);
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
  const contaAvisos = useRef(0);
  const avisar = (texto: string, extra?: Partial<AvisoDaTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });

  const catalogo = usePacotes();
  const vend = usePacotesVendidos();
  const servicosAtivos = useServicosEmpresa();
  // Relatório: carga própria (sabe se a 096 existe), só com a aba aberta.
  const rel = usePacotesRelatorio(aba === 'relatorio');
  const pacotes = catalogo.data ?? [];
  const vendidos = vend.data ?? [];
  const onRefresh = useCallback(() => { catalogo.refetch(); vend.refetch(); if (aba === 'relatorio') rel.refetch(); }, [catalogo, vend, rel, aba]);

  // Busca (Catálogo: pacote ou serviço · Vendidos: cliente ou pacote), igual ao web.
  const termo = busca.trim();
  const pacotesVisiveis = filtrarPorBusca(pacotes.filter((p) => doTipo(p, tipoCat)), busca, (p) => [p.nome, ...p.servicos.map((s) => s.nome)])
    .sort((a, b) => Number(b.ativo) - Number(a.ativo));
  const conta = (f: FiltroVendidos) => filtrarVendidos(vendidos, f).length;
  const vendidosFiltrados = filtrarPorBusca(filtrarVendidos(vendidos, filtro), busca, (v) => [v.cliente.nome, v.pacote.nome]);
  const vendidoAberto = abertoId ? vendidos.find((v) => v.id === abertoId) : undefined;
  const relatorio = rel.data;
  const hoje = hojeBRT();
  const doMes = vend.isSuccess ? vendasDoMes(vendidos, mes) : null;
  const vencem = vend.isSuccess ? vencemAte(vendidos, hoje, somarDias(hoje, 15)) : 0;
  const invalidarVendidos = () => qc.invalidateQueries({ queryKey: ['pacotes-vendidos'] });
  const novoPacote = () => router.push('/(empresa)/novo-pacote' as any);
  const editarPacote = (p: PacoteCatalogo) => router.push(`/(empresa)/editar-pacote/${p.id}` as any);

  async function togglePacote(p: PacoteCatalogo, desfazendo = false) {
    if (!empresaId) return;
    const { data: alterados, error } = await supabase
      .from('pacotes')
      .update({ ativo: !p.ativo })
      .eq('id', p.id).eq('empresa_id', empresaId)
      .select('id');
    if (error || !alterados || alterados.length === 0) {
      avisar(mensagemErroBanco(error ?? { code: '42501' }, 'alterar o pacote'), { erro: true });
      return;
    }
    if (desfazendo) setAviso(null);
    else avisar(`Pacote "${p.nome}" ${p.ativo ? 'desativado' : 'de volta à venda'}.`, { desfazer: () => void togglePacote({ ...p, ativo: !p.ativo }, true) });
    qc.invalidateQueries({ queryKey: ['pacotes'] });
  }

  /** Pacote já vendido não sai do catálogo: só desativa. */
  function excluirPacote(p: PacoteCatalogo) {
    if (!empresaId) return;
    if (!vend.isSuccess) { avisar('Não foi possível conferir se o pacote já foi vendido. Recarregue a tela.', { erro: true }); return; }
    if (vendidos.some(v => v.pacote.id === p.id)) { avisar('Pacote já foi vendido — desative em vez de excluir.', { erro: true }); return; }
    Alert.alert('Excluir pacote?', `"${p.nome}" será removido permanentemente do catálogo. Essa ação não pode ser desfeita.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir', style: 'destructive', onPress: async () => {
          const { data: apagados, error } = await supabase.from('pacotes')
            .delete().eq('id', p.id).eq('empresa_id', empresaId).select('id');
          if (error || !apagados || apagados.length === 0) { avisar(mensagemErroBanco(error ?? { code: '42501' }, 'excluir o pacote'), { erro: true }); return; }
          avisar('Pacote excluído.');
          qc.invalidateQueries({ queryKey: ['pacotes'] });
        },
      },
    ]);
  }

  function excluirVenda(v: PacoteVendido) {
    if (!empresaId) return;
    if (v.usadas > 0) { Alert.alert('Não foi possível excluir', MSG_SESSOES_USADAS); return; }
    // Venda com vários pacotes (mesmo venda_id) só sai inteira: a confirmação explica e exclui a venda toda.
    const naVenda = pacotesDaMesmaVenda(vendidos, v);
    // Com comanda_id segue o fluxo de um pacote (o banco recusa com a mensagem de comanda).
    const vendaInteira = naVenda > 1 && !!v.venda_id && !v.comanda_id;
    Alert.alert(
      TITULO_EXCLUIR_VENDIDO,
      vendaInteira
        ? MSG_VENDA_VARIOS_PACOTES(naVenda)
        : textoExcluirVendido({ pacote: v.pacote.nome, cliente: v.cliente.nome, aCobrar: estaACobrar(v) }),
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: vendaInteira ? 'Excluir a venda inteira' : 'Excluir', style: 'destructive', onPress: async () => {
            let falha: string | null = null;
            try {
              if (vendaInteira) await excluirVendaPacotes(supabase, empresaId, v.venda_id!);
              else await excluirPacoteCliente(supabase, empresaId, v.id);
            } catch (e) {
              // Sem a 096 a exclusão fica indisponível: o caminho antigo deixava a venda no faturamento.
              if (e instanceof SemMigration096) falha = MSG_EXCLUSAO_SEM_096;
              else falha = e instanceof ErroPacote ? e.message : mensagemErroBanco(null, 'excluir o pacote vendido');
            }
            invalidarVendidos();
            invalidarFinanceiro(qc);
            if (falha) Alert.alert('Não foi possível excluir', falha);
            else { setAbertoId(null); avisar('Pacote vendido excluído.'); }
          },
        },
      ],
    );
  }

  async function marcarCombo(pcId: string) {
    if (!empresaId || marcando) return;
    setMarcando(true);
    const falha = await marcarComboUtilizado(supabase, empresaId, pcId);
    setMarcando(false);
    if (falha) { Alert.alert('Não foi possível marcar', falha); return; }
    invalidarVendidos();
    setAbertoId(null);
    avisar('Combo marcado como utilizado.');
  }

  const falhou = (q: { isError: boolean; error: unknown; refetch: () => unknown }, acao: string) => q.isError && (
    <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
      <Erro texto={mensagemErroBanco(q.error as { code?: string; message?: string }, acao)} aoTentar={() => q.refetch()} />
    </Painel>
  );

  const naVenda = pacotes.filter((p) => p.ativo).length;
  const tipos: [TipoCatalogo, string][] = [['todos', 'Todos'], ['pacote', 'Pacotes'], ['combo', 'Combos']];
  if (pacotes.some((p) => !p.ativo) || tipoCat === 'inativo') tipos.push(['inativo', 'Inativos']);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={catalogo.isFetching || vend.isFetching} onRefresh={onRefresh} tintColor={C.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Serviços e pacotes"
            apoio={catalogo.isSuccess && vend.isSuccess
              ? `${naVenda} à venda, ${conta('ativo')} em andamento${conta('a_cobrar') > 0 ? `, ${conta('a_cobrar')} a cobrar` : ''}`
              : undefined}
            acoesTopo={aba === 'catalogo' && catalogo.isSuccess ? (
              <BotaoExportar
                disabled={catalogo.isFetching || catalogo.isError}
                definicao={definicaoPacotesCatalogo()}
                getLinhas={() => pacotes.map((p) => ({ nome: p.nome, preco: p.preco, validadeDias: p.validade_dias, servicos: p.servicos.map((s) => ({ nome: s.nome, quantidade: s.quantidade })), ativo: p.ativo }))}
                redondo
              />
            ) : aba === 'vendidos' && vend.isSuccess ? (
              <BotaoExportar
                disabled={vend.isFetching || vend.isError}
                definicao={definicaoPacotesVendidos()}
                getLinhas={() => vendidosFiltrados.map((v) => ({ cliente: v.cliente.nome, pacote: v.pacote.nome, usadas: v.usadas, totalSessoes: v.total_sessoes, valorPago: v.valor_pago, inicio: v.data_inicio, validade: v.data_validade, status: rotuloStatusVendido(v) }))}
                redondo
              />
            ) : aba === 'relatorio' && rel.isSuccess && relatorio ? (
              <BotaoExportar
                disabled={rel.isFetching || rel.isError}
                definicao={definicaoPacotesUtilizacao()}
                getLinhas={() => relatorio.porPacote.map((l) => ({ nome: l.nome, vendas: l.vendas, totalSessoes: l.totalSessoes, sessoesUsadas: l.sessoesUsadas, receita: l.receita }))}
                redondo
              />
            ) : undefined}>
            {aba !== 'relatorio'
              ? <BarraBusca valor={busca} onChange={setBusca} placeholder={aba === 'catalogo' ? 'Pacote ou serviço' : 'Cliente ou pacote'} style={{ flex: 1 }} />
              : <Espacador />}
            {podeGerenciarCatalogo && <BotaoCriar rotulo="Pacote" onPress={novoPacote} />}
          </CabecalhoTela>
          {/* Serviços e pacotes numa tela só (redesign Fichário, 2026-12): "Serviços" volta para a tela de serviços. */}
          <AbasFaixa
            tabs={[
              { key: 'servicos', label: 'Serviços' },
              { key: 'catalogo', label: 'Pacotes' },
              { key: 'vendidos', label: 'Pacotes vendidos' },
              ...(pode('servicos.gerenciar') && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active={aba}
            onChange={(k) => {
              if (k === 'servicos') { router.replace(`${area}/servicos` as any); return; }
              if (k === 'observacoes') { router.replace('/(empresa)/observacoes-servicos' as any); return; }
              setAba(k as typeof aba); setBusca('');
            }}
          />
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {/* Vendas do mês: a venda conta no mês em que o pacote começa */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => setMes((m) => somarMeses(m, -1))} onSeguinte={() => setMes((m) => somarMeses(m, 1))} ocupado={vend.isPending} />
            <View style={{ flexGrow: 1, alignItems: 'flex-end' }}>
              <SecretText style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>{doMes ? formatarMoeda(doMes.valor) : '—'}</SecretText>
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{doMes ? `${doMes.quantidade} ${doMes.quantidade === 1 ? 'venda' : 'vendas'} no mês` : 'Vendas do mês'}</Text>
              {vencem > 0 && <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.amberTexto }}>{vencem} {vencem === 1 ? 'vence' : 'vencem'} em 15 dias</Text>}
            </View>
          </View>

          {/* ══ CATÁLOGO ══ */}
          {aba === 'catalogo' && (falhou(catalogo, 'carregar o catálogo de pacotes') || (catalogo.isPending ? (
            <View style={{ gap: 14, marginHorizontal: -16 }}><SkChips /><SkCartoes /></View>
          ) : pacotes.length === 0 ? (
            <Painel>
              <Vazio icone={Gift} titulo="Nenhum pacote cadastrado ainda" texto="Junte sessões ou serviços num preço só para a cliente voltar."
                acao={podeGerenciarCatalogo ? <Botao cheio texto="Criar primeiro pacote" onPress={novoPacote} /> : undefined} />
            </Painel>
          ) : (
            <>
              <Filtros style={{ marginHorizontal: -16 }} ativo={tipoCat} onChange={(k) => setTipoCat(k as TipoCatalogo)}
                itens={tipos.map(([key, label]) => ({ key, label, n: pacotes.filter((p) => doTipo(p, key)).length }))} />
              {pacotesVisiveis.length === 0 ? (
                <Painel>
                  <Vazio icone={termo ? SearchX : Gift}
                    titulo={termo ? `Nenhum pacote encontrado para “${termo}”.` : tipoCat === 'combo' ? 'Nenhum combo cadastrado.' : tipoCat === 'inativo' ? 'Nenhum pacote inativo.' : 'Nenhum pacote com sessões cadastrado.'}
                    acao={termo && tipoCat !== 'todos' ? <Botao texto="Buscar em todos" onPress={() => setTipoCat('todos')} /> : undefined} />
                </Painel>
              ) : pacotesVisiveis.map((p) => (
                <CartaoPacote key={p.id} p={p} servicos={servicosAtivos.data ?? []} vendidos={vend.isSuccess ? vendidos.filter((v) => v.pacote.id === p.id).length : null}
                  podeGerenciar={podeGerenciarCatalogo} podeVender={podeVender}
                  onEditar={() => editarPacote(p)} onVender={() => setVendendo(p)} onReativar={() => togglePacote(p)} onAcoes={() => setComAcoes(p)} />
              ))}
              {podeGerenciarCatalogo && !termo && tipoCat === 'todos' && <CartaoCriar onPress={novoPacote} />}
            </>
          )))}

          {/* ══ VENDIDOS ══ */}
          {aba === 'vendidos' && (falhou(vend, 'carregar os pacotes vendidos') || (
            <>
              <Filtros style={{ marginHorizontal: -16 }} ativo={filtro} onChange={(k) => setFiltro(k as FiltroVendidos)}
                itens={([
                  { key: 'todos', label: 'Todos' },
                  { key: 'ativo', label: 'Ativos' },
                  { key: 'concluido', label: 'Concluídos' },
                  { key: 'expirado', label: 'Expirados' },
                  { key: 'a_cobrar', label: 'A cobrar' },
                  // Número só com a carga certa: carregando mostra '—', nunca zero.
                ] as { key: FiltroVendidos; label: string }[]).map((f) => ({ ...f, n: vend.isSuccess ? conta(f.key) : '—' }))} />
              {vend.isPending ? (
                <View style={{ marginHorizontal: -16 }}><SkLista linhas={5} /></View>
              ) : (
                <Painel>
                  {vendidosFiltrados.length === 0 ? (
                    <Vazio icone={termo ? SearchX : Gift} titulo={termo ? `Nenhum pacote vendido encontrado para “${termo}”.` : textoVendidosVazio(filtro)}
                      acao={filtro !== 'todos' ? <Botao texto="Ver todos" onPress={() => setFiltro('todos')} /> : undefined} />
                  ) : vendidosFiltrados.map((v, i) => <LinhaVendido key={v.id} v={v} primeira={i === 0} onAbrir={() => setAbertoId(v.id)} />)}
                </Painel>
              )}
            </>
          ))}

          {/* ══ RELATÓRIO ══ */}
          {aba === 'relatorio' && (falhou(rel, 'carregar o relatório de pacotes') || (rel.isPending || !relatorio ? (
            <View style={{ gap: 14, marginHorizontal: -16 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
          ) : (
            <RelatorioPacotes relatorio={relatorio}
              sessoesRestantes={vend.isSuccess ? vendidos.reduce((s, v) => s + (v.statusExibido === 'ativo' && v.total_sessoes != null ? Math.max(0, v.total_sessoes - v.usadas) : 0), 0) : null}
              situacao={vend.isSuccess ? ([['ativo', 'Ativos', 'verde'], ['concluido', 'Concluídos', 'marca'], ['expirado', 'Expirados', 'rosa']] as const).map(([f, nome, tom]) => ({ filtro: f, label: nome, tom, n: conta(f) })) : null}
              onVer={(f) => { setBusca(''); setFiltro(f); setAba('vendidos'); }} />
          )))}
        </View>
      </ScrollView>

      {comAcoes && (
        <Gaveta titulo={comAcoes.nome} apoio={formatarMoeda(comAcoes.preco)} aoFechar={() => setComAcoes(null)} corpo={{ padding: 0, gap: 0 }}>
          <Linha primeira antes={<QuadroIcone icone={Pencil} />} titulo="Editar" onPress={() => { setComAcoes(null); editarPacote(comAcoes); }} />
          <Linha antes={<QuadroIcone icone={Power} tom={comAcoes.ativo ? 'neutro' : 'verde'} />} titulo={comAcoes.ativo ? 'Desativar' : 'Reativar'}
            apoio={comAcoes.ativo ? 'Sai da venda; os vendidos continuam valendo' : 'Volta para a venda'} onPress={() => { setComAcoes(null); void togglePacote(comAcoes); }} />
          <Linha antes={<QuadroIcone icone={Trash2} tom="rosa" />} titulo="Excluir" onPress={() => { setComAcoes(null); excluirPacote(comAcoes); }} />
          <View style={{ height: 14 }} />
        </Gaveta>
      )}

      {vendidoAberto && empresaId && (
        <VendidoGaveta key={vendidoAberto.id} v={vendidoAberto} empresaId={empresaId} acoes={acoesVendido} marcando={marcando}
          onMarcarCombo={() => marcarCombo(vendidoAberto.id)} onExcluir={() => excluirVenda(vendidoAberto)}
          onAgendar={() => { setAbertoId(null); router.push(`${area}/novo-agendamento?clienteId=${vendidoAberto.cliente.id}` as any); }}
          onMudou={invalidarVendidos} onClose={() => setAbertoId(null)} />
      )}

      {empresaId && (
        <VenderPacoteSheet
          visible={!!vendendo}
          empresaId={empresaId}
          pacotes={pacotes}
          pacoteId={vendendo?.id ?? null}
          padraoCobranca="agora"
          onClose={() => setVendendo(null)}
          onVendido={(r) => {
            setVendendo(null);
            setBusca('');
            setAba('vendidos');
            setFiltro(r.cobranca === 'comanda' ? 'a_cobrar' : 'todos');
            Alert.alert(tituloSucessoVendaPacote(r.cobranca), r.cobranca === 'comanda' ? MSG_VENDIDO_A_COBRAR : 'Venda registrada.');
          }}
        />
      )}

      <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </View>
  );
}

export default comTemaDoUsuario(Pacotes);
