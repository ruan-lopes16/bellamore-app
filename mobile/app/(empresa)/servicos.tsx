/**
 * @file (empresa)/servicos.tsx
 * Catálogo de serviços do app, por categoria (a mesma tela do web, `web/app/(app)/servicos`). Tocar no
 * serviço edita; a chave ao lado tira ou devolve o serviço às escolhas da agenda, com desfazer.
 */
import { Fragment, useState, useCallback, useEffect, useRef } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Palette, Pencil, Plus, SearchX, Sparkles } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Toque } from '@/components/Toque';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { useAtualizarObs, useModelosObs } from '@/components/observacoes/useObservacoes';
import { CategoriaEditorModal } from '@/components/CategoriaEditorModal';
import { CATEGORIA_LABEL, gruposDeCategoria, resolverCategoriaServico, sugestoesRestantes, type CategoriaCustom, type CategoriaServico } from '@shared/categorias';
import { adicionarCategorias } from '@shared/categorias-consultas';
import type { Servico } from '@/types';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo, AbasFaixa } from '@/components/CabecalhoTela';
import { definicaoServicos } from '@shared/exportacao/servicos';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda } from '@shared/moeda';
import { mensagemErroBanco } from '@shared/erros';
import { definirAtivoServico } from '@/components/servicos/servicos-gravacao';
import { pontoNoTema } from '@/lib/cores';
import { useTema, comTemaDoUsuario } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { Interruptor } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { AvisoCurto, Botao, BotaoIcone, Erro, F, Filtros, Painel, Vazio, type AvisoDaTela } from '@/components/Pecas';
import { casaBusca, compararNome } from '@shared/busca';
import { SkLista, SkChips } from '@/components/Esqueleto';

// ── Hook ─────────────────────────────────────────────────────

function useServicos() {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['servicos-gestao', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const [rServ, rCat] = await Promise.all([
        supabase.from('servicos').select('*')
          .eq('empresa_id', empresaId!).order('categoria').order('nome'),
        supabase.from('categorias_servico').select('*')
          .eq('empresa_id', empresaId!).order('nome'),
      ]);
      if (rServ.error) throw rServ.error;
      if (rCat.error) throw rCat.error;
      return {
        servicos: (rServ.data ?? []) as Servico[],
        categorias: (rCat.data ?? []) as CategoriaCustom[],
      };
    },
  });
}

// ── Linha de serviço ──────────────────────────────────────────

/** Nome, descrição e duração; preço e a chave de disponível à direita. Tocar edita. */
function LinhaServico({ servico, podeGerenciar, onToggle, onEdit }: {
  servico: Servico;
  podeGerenciar: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { C } = useTema();
  const inativo = !servico.ativo;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3 } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 14, borderTopWidth: 1, borderTopColor: C.linha }}>
      <Toque onPress={podeGerenciar ? onEdit : undefined} disabled={!podeGerenciar} accessibilityRole={podeGerenciar ? 'button' : undefined}
        accessibilityHint={podeGerenciar ? 'Editar serviço' : undefined}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingLeft: 16, paddingVertical: 11, opacity: inativo ? 0.62 : 1 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{servico.nome}</Text>
          {!!servico.descricao && <Text numberOfLines={1} style={apoio}>{servico.descricao}</Text>}
          <Text style={apoio}>{formatarDuracao(servico.duracao_minutos)}{inativo ? ', inativo' : ''}</Text>
        </View>
        <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(servico.preco)}</Text>
      </Toque>
      {podeGerenciar && <Interruptor rotulo={`${servico.nome} disponível para agendar`} valor={servico.ativo} aoMudar={onToggle} />}
    </View>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Servicos() {
  const { C, escuro } = useTema();
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const { pode } = usePermissoes();
  const qc = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useServicos();
  const servicos = data?.servicos ?? [];
  const categorias = data?.categorias ?? [];
  const [categoriaEditor, setCategoriaEditor] = useState<{ categoria: CategoriaCustom | null } | null>(null);
  const [verCategorias, setVerCategorias] = useState(false);
  const [adicionando, setAdicionando] = useState(false);
  const [erroCategorias, setErroCategorias] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroCat, setFiltroCat] = useState('todos');
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
  const contaAvisos = useRef(0);
  const avisar = (texto: string, extra?: Partial<AvisoDaTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });
  const podeGerenciar = pode('servicos.gerenciar');
  const { disponivel: temObs } = useModelosObs();
  const atualizarObs = useAtualizarObs();
  const { servico } = useLocalSearchParams<{ servico?: string }>();
  // O destino recebe só o ID. O nome vem do catálogo da empresa ativa.
  useEffect(() => {
    if (!servico || !data) return;
    const encontrado = data.servicos.find(s => s.id === servico);
    if (encontrado) {
      setFiltroCat('todos');
      setBusca(encontrado.nome);
    } else {
      Alert.alert('Serviço indisponível', 'Atualize o catálogo e tente novamente.');
    }
    router.setParams({ servico: '' });
  }, [servico, data]);


  const onRefresh = useCallback(() => refetch(), [refetch]);


  const grupos = gruposDeCategoria(categorias, servicos);
  const antigas = grupos.filter((g) => !g.categoriaId && g.chave !== 'outros');
  const sugestoes = sugestoesRestantes(categorias).filter((k) => !antigas.some((g) => g.chave === k));
  const ordem = new Map(grupos.map((g, i) => [g.chave, i]));
  const comCategoria = servicos.map((s) => ({ s, cat: resolverCategoriaServico(s.categoria, s.categoria_id, categorias) }));
  const contagem: Record<string, number> = {};
  for (const { cat } of comCategoria) contagem[cat.chave] = (contagem[cat.chave] ?? 0) + 1;
  const chips = grupos.filter((g) => (contagem[g.chave] ?? 0) > 0 || g.chave === filtroCat);

  // Busca por nome do serviço ou da categoria; agrupado pela ordem das categorias e A → Z (igual ao web).
  const visiveis = comCategoria
    .filter(({ cat }) => filtroCat === 'todos' || cat.chave === filtroCat)
    .filter(({ s, cat }) => casaBusca(busca, s.nome, cat.label))
    .sort((a, b) => ((ordem.get(a.cat.chave) ?? 99) - (ordem.get(b.cat.chave) ?? 99)) || compararNome(a.s.nome, b.s.nome));

  const total  = servicos.length;
  const ativos = servicos.filter((s) => s.ativo).length;
  // Carregando ou com erro: "—", nunca zeros.
  const totalTexto = isError || isLoading ? '—' : total;

  /** Lista em faixas, uma por categoria. */
  const faixas: { cat: (typeof visiveis)[number]['cat']; itens: Servico[] }[] = [];
  for (const { s, cat } of visiveis) {
    const ultima = faixas[faixas.length - 1];
    if (ultima?.cat.chave === cat.chave) ultima.itens.push(s);
    else faixas.push({ cat, itens: [s] });
  }

  async function toggleServico(s: Servico, desfazendo = false) {
    // Mesma gravação do cadastro: linhas conferidas e erro traduzido (mensagemErroBanco).
    const err = await definirAtivoServico(s.id, !s.ativo);
    if (err) { avisar(err, { erro: true }); return; }
    if (desfazendo) setAviso(null);
    else avisar(`Serviço "${s.nome}" ${s.ativo ? 'desativado' : 'ativado'}.`, { desfazer: () => void toggleServico({ ...s, ativo: !s.ativo }, true) });
    void atualizarObs.modelos();
    qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
    qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
  }

  async function adicionarSugestao(k: CategoriaServico) {
    if (!empresaId || adicionando) return;
    setAdicionando(true); setErroCategorias('');
    try {
      await adicionarCategorias(supabase, empresaId, [k]);
      void atualizarObs.modelos();
      await qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
    } catch (e) {
      setErroCategorias(e instanceof Error ? e.message : `Não foi possível adicionar ${CATEGORIA_LABEL[k]}.`);
    }
    setAdicionando(false);
  }

  /** "Novo serviço" já com a categoria do filtro escolhido. */
  function novoServico() {
    if (filtroCat === 'todos') { router.push('/(empresa)/novo-servico' as any); return; }
    const g = grupos.find((x) => x.chave === filtroCat);
    router.push({
      pathname: '/(empresa)/novo-servico',
      params: g?.categoriaId ? { categoriaId: filtroCat } : { categoria: filtroCat },
    } as any);
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Serviços e pacotes"
            apoio={isError || isLoading ? undefined : `${ativos} ${ativos === 1 ? 'serviço ativo' : 'serviços ativos'}${total - ativos > 0 ? `, ${total - ativos} ${total - ativos === 1 ? 'inativo' : 'inativos'}` : ''}`}
            acoesTopo={
              <BotaoExportar
                redondo
                disabled={isLoading || isError}
                definicao={definicaoServicos()}
                getLinhas={() => servicos.map((s) => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
              />
            }>
            <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar serviço ou categoria" style={{ width: '100%' }} />
            {podeGerenciar && !isLoading && !isError && <Botao icone={Palette} texto="Categorias" onPress={() => { setErroCategorias(''); setVerCategorias(true); }} />}
            <Espacador />
            {podeGerenciar && <BotaoCriar rotulo="Serviço" onPress={novoServico} />}
          </CabecalhoTela>
          {/* Serviços e pacotes numa tela só (redesign Fichário, 2026-12): as abas de pacotes ficam na tela de pacotes. */}
          <AbasFaixa
            tabs={[
              { key: 'servicos', label: 'Serviços' },
              { key: 'catalogo', label: 'Pacotes' },
              { key: 'vendidos', label: 'Pacotes vendidos' },
              ...(podeGerenciar && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active="servicos"
            onChange={(k) => {
              if (k === 'servicos') return;
              router.replace((k === 'catalogo' ? '/(empresa)/pacotes' : k === 'observacoes' ? '/(empresa)/observacoes-servicos' : `/(empresa)/pacotes?aba=${k}`) as any);
            }}
          />
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {isError && (
            <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
              <Erro texto={mensagemErroBanco(error as { code?: string; message?: string }, 'carregar os serviços')} aoTentar={() => refetch()} />
            </Painel>
          )}

          {isLoading && (
            <View style={{ gap: 14, marginHorizontal: -16 }}><SkChips /><SkLista linhas={6} avatar={false} /></View>
          )}

          {servicos.length > 0 && (
            <>
              {/* Categorias viram filtros; a edição fica no botão "Categorias" */}
              <Filtros style={{ marginHorizontal: -16 }} ativo={filtroCat} onChange={setFiltroCat}
                itens={[{ key: 'todos', label: 'Todos', n: totalTexto }, ...chips.map((g) => ({ key: g.chave, label: g.label, n: contagem[g.chave] ?? 0 }))]} />

              {visiveis.length === 0 ? (
                <Painel>
                  <Vazio icone={busca.trim() ? SearchX : Sparkles} titulo={busca.trim() ? `Nenhum serviço encontrado para “${busca.trim()}”.` : 'Nenhum serviço nesta categoria.'}
                    acao={filtroCat !== 'todos' ? <Botao texto={busca.trim() ? 'Buscar em todos' : 'Ver todos'} onPress={() => setFiltroCat('todos')} /> : undefined} />
                </Painel>
              ) : (
                <Painel>
                  {faixas.map(({ cat, itens }, i) => (
                    <Fragment key={cat.chave}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha, backgroundColor: C.surface2 }}>
                        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: pontoNoTema(cat.cor, escuro) }} />
                        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: C.text2 }}>{cat.label}</Text>
                      </View>
                      {itens.map((s) => (
                        <LinhaServico key={s.id} servico={s} podeGerenciar={podeGerenciar} onToggle={() => toggleServico(s)}
                          onEdit={() => router.push(`/(empresa)/editar-servico/${s.id}` as any)} />
                      ))}
                    </Fragment>
                  ))}
                </Painel>
              )}
            </>
          )}

          {servicos.length === 0 && !isLoading && !isError && (
            <Painel>
              <Vazio icone={Sparkles} titulo="Nenhum serviço cadastrado ainda." texto="Cadastre o que o estúdio faz, com preço e duração, para poder agendar."
                acao={podeGerenciar ? <Botao cheio texto="Cadastrar primeiro serviço" onPress={() => router.push('/(empresa)/novo-servico' as any)} /> : undefined} />
            </Painel>
          )}
        </View>
      </ScrollView>

      {/* Categorias da empresa, com editar e excluir pelo lápis, e as sugestões que faltam. */}
      {verCategorias && (
        <Gaveta titulo="Categorias" apoio="Organizam a lista e dão a cor na agenda." aoFechar={() => setVerCategorias(false)} corpo={{ gap: 0 }}
          pe={<Botao cheio icone={Plus} texto="Nova categoria" onPress={() => { setVerCategorias(false); setCategoriaEditor({ categoria: null }); }} />}>
          {categorias.length + antigas.length === 0 && (
            <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>Nenhuma categoria ainda. Adicione as sugestões que combinam com o estúdio ou crie as suas.</Text>
          )}
          {grupos.filter((g) => g.chave !== 'outros').map((g, i) => (
            <View key={g.chave} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.linha }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: pontoNoTema(g.cor, escuro) }} />
              <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{g.label}</Text>
              <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                {contagem[g.chave] ?? 0} {(contagem[g.chave] ?? 0) === 1 ? 'serviço' : 'serviços'}
              </Text>
              {g.categoriaId && (
                <BotaoIcone icone={Pencil} rotulo={`Editar categoria ${g.label}`}
                  onPress={() => { setVerCategorias(false); setCategoriaEditor({ categoria: categorias.find((c) => c.id === g.categoriaId) ?? null }); }} />
              )}
            </View>
          ))}
          {!!erroCategorias && <Erro texto={erroCategorias} />}
          {sugestoes.length > 0 && (
            <View style={{ gap: 10, marginTop: 16 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.text3 }}>Sugestões</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {sugestoes.map((k) => <Botao key={k} icone={Plus} texto={CATEGORIA_LABEL[k]} rotulo={`Adicionar ${CATEGORIA_LABEL[k]}`} onPress={() => void adicionarSugestao(k)} disabled={adicionando} />)}
              </View>
            </View>
          )}
        </Gaveta>
      )}

      {categoriaEditor && empresaId && (
        <CategoriaEditorModal
          empresaId={empresaId}
          categoria={categoriaEditor.categoria}
          customs={categorias}
          usos={categoriaEditor.categoria ? servicos.filter((s) => s.categoria_id === categoriaEditor.categoria!.id).length : 0}
          onClose={() => setCategoriaEditor(null)}
          onSalva={() => {
            setCategoriaEditor(null);
            void atualizarObs.modelos();
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
          }}
          onExcluida={(id) => {
            setCategoriaEditor(null);
            if (filtroCat === id) setFiltroCat('todos');
            void atualizarObs.modelos();
            qc.invalidateQueries({ queryKey: ['servicos-gestao'] });
            qc.invalidateQueries({ queryKey: ['servicos-empresa'] });
          }}
        />
      )}

      <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </View>
  );
}

export default comTemaDoUsuario(Servicos);
