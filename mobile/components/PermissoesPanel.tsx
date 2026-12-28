// mobile/components/PermissoesPanel.tsx
import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { History, Info, Search, Users } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { usePermissoes } from '@/lib/permissions';
import { BarraBusca } from '@/components/BarraBusca';
import { BarraSalvar, Interruptor, TelaFormulario } from '@/components/Formulario';
import { AvisoCurto, corDoTom, Erro, F, Nota, Painel, Retrato, TituloPainel, Vazio, type AvisoDaTela } from '@/components/Pecas';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Toque } from '@/components/Toque';
import { filtrarPorBusca } from '@shared/busca';
import {
  CATALOGO_PERMISSOES, GRUPOS_PERMISSAO, aplicarMudancas, chaveMudanca, configVazia, contarExcecoes,
  descreverHistorico, estadoDoMembro, podeConcederChave, podeEditarAlvo, valorDoPapel,
  type ChavePermissao, type ConfigPermissoes, type EstadoExcecao, type LinhaHistorico, type MudancaPermissao, type Papel,
} from '@shared/permissoes';
import { carregarConfigPermissoes, carregarHistoricoPermissoes, salvarPermissoes } from '@shared/permissoes-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { useTema } from '@/lib/tema';
import { SkLista } from '@/components/Esqueleto';

type Membro = { user_id: string; nome: string; role: 'owner' | 'gestor' | 'profissional' };
type SubAba = 'papel' | 'pessoa' | 'historico';
const PAPEIS: { key: Papel; label: string }[] = [{ key: 'gestor', label: 'Gestora' }, { key: 'profissional', label: 'Profissional' }];

/** Permissões do app: tela inteira, com a mesma regra e o mesmo rascunho até "Salvar" do web. */
export function PermissoesPanel({ empresaId, meuUserId, membroInicial, voltar, aoSujar }: {
  empresaId: string; meuUserId: string; membroInicial?: string; voltar: () => void;
  /** Avisa a tela se há rascunho, para ela não sair daqui sem perguntar. */
  aoSujar?: (sujo: boolean) => void;
}) {
  const { C } = useTema();
  const { isOwner, papel, chaves } = usePermissoes();
  const editor = { isOwner, papel, userId: meuUserId };
  /** A gestora não liga o que ela mesma não tem (salvar_permissoes recusaria). Já gravado ligado pode ficar. */
  const travaLigar = (chave: ChavePermissao, gravadoLigado: boolean) =>
    !podeConcederChave(editor, chaves, chave) && !gravadoLigado;

  const [sub, setSub] = useState<SubAba>(membroInicial ? 'pessoa' : 'papel');
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState<ConfigPermissoes>(configVazia());
  const [membros, setMembros] = useState<Membro[]>([]);
  const [historico, setHistorico] = useState<LinhaHistorico[]>([]);
  const [rascunho, setRascunho] = useState<Record<string, MudancaPermissao>>({});
  const [membroSel, setMembroSel] = useState(membroInicial ?? '');
  const [busca, setBusca] = useState('');
  const [buscaChave, setBuscaChave] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [aviso, setAviso] = useState<AvisoDaTela | null>(null);

  async function carregar() {
    setLoading(true); setErroCarga('');
    try {
      const [c, h, rM] = await Promise.all([
        carregarConfigPermissoes(supabase, empresaId),
        carregarHistoricoPermissoes(supabase, empresaId),
        supabase.from('empresa_membros').select('user_id, role, user:users(nome)')
          .eq('empresa_id', empresaId).in('role', ['owner', 'gestor', 'profissional']),
      ]);
      if (rM.error) throw rM.error;
      setCfg(c); setHistorico(h);
      setMembros(((rM.data ?? []) as any[])
        .map(m => ({ user_id: m.user_id, role: m.role, nome: m.user?.nome ?? 'Sem nome' }))
        .sort((a: Membro, b: Membro) => a.nome.localeCompare(b.nome)));
    } catch (e) {
      setErroCarga(mensagemErroBanco(e as Parameters<typeof mensagemErroBanco>[0], 'carregar as permissões'));
    }
    setLoading(false);
  }
  useEffect(() => { if (empresaId) carregar(); }, [empresaId]);

  const mudancas = useMemo(() => Object.values(rascunho), [rascunho]);
  const sujo = mudancas.length > 0;
  useEffect(() => { aoSujar?.(sujo); return () => aoSujar?.(false); }, [sujo, aoSujar]);
  // A barra de salvar ocupa o lugar do aviso.
  useEffect(() => { if (sujo) setAviso(null); }, [sujo]);
  const visivel = useMemo(() => aplicarMudancas(cfg, mudancas), [cfg, mudancas]);
  const nomes = useMemo(() => Object.fromEntries(membros.map(m => [m.user_id, m.nome])), [membros]);
  const editaveis = membros.filter(m => podeEditarAlvo(editor, { tipo: 'membro', userId: m.user_id, papel: m.role }));
  const filtrados = filtrarPorBusca(editaveis, busca, m => [m.nome]);
  // Só alvos que a pessoa pode editar: o membro vindo da URL pode ser ela mesma ou outra gestora.
  const membroAtual = editaveis.find(m => m.user_id === membroSel);

  function mudar(m: MudancaPermissao) {
    setErro('');
    setRascunho(prev => {
      const k = chaveMudanca(m);
      const igual = m.tipo === 'papel'
        ? valorDoPapel(cfg, m.alvo, m.chave) === m.permitido
        : (cfg.membros[m.alvo]?.[m.chave] ?? null) === m.permitido;
      const prox = { ...prev };
      if (igual) delete prox[k]; else prox[k] = m;
      return prox;
    });
  }

  /** Com rascunho não salvo, trocar de aba ou de pessoa pede confirmação; "Descartar" zera o rascunho. */
  function comConfirmacaoDeDescarte(acao: () => void) {
    if (!sujo) { acao(); return; }
    Alert.alert('Descartar as alterações não salvas?', undefined, [
      { text: 'Continuar editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => { setRascunho({}); acao(); } },
    ]);
  }

  async function salvar() {
    setSalvando(true); setErro('');
    const { error } = await salvarPermissoes(supabase, empresaId, mudancas);
    setSalvando(false);
    if (error) { setErro(mensagemErroBanco(error, 'alterar estas permissões')); return; }
    setRascunho({});
    setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto: 'Permissões salvas' }));
    await carregar();
  }

  const barra = mudancas.length > 0 && (
    <BarraSalvar texto={`${mudancas.length} ${mudancas.length === 1 ? 'alteração não salva' : 'alterações não salvas'}`} erro={erro}
      salvando={salvando} salvar={() => void salvar()} descartar={() => { setErro(''); setRascunho({}); }} />
  );

  const grupos = GRUPOS_PERMISSAO
    .map(grupo => ({ grupo, itens: filtrarPorBusca(CATALOGO_PERMISSOES.filter(p => p.grupo === grupo), buscaChave, p => [p.rotulo, p.descricao, grupo]) }))
    .filter(g => g.itens.length > 0);
  const campoBusca = <BarraBusca valor={buscaChave} onChange={setBuscaChave} placeholder="Desconto, comissão, estoque…" />;
  const nada = grupos.length === 0 && <Vazio icone={Search} titulo="Nenhuma permissão com esse nome" />;
  const textos = (p: { rotulo: string; descricao?: string }) => (
    <>
      <Text style={{ fontFamily: F.semi, fontSize: 14.5, lineHeight: 20, color: C.text }}>{p.rotulo}</Text>
      {!!p.descricao && <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, marginTop: 1 }}>{p.descricao}</Text>}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
    <TelaFormulario titulo="Permissões" rotulo="Configurações" apoio="Quem pode ver e fazer o quê" voltar={voltar} pe={barra || undefined}>
      <SmoothTabs variant="segmented"
        tabs={[{ key: 'papel', label: 'Por papel' }, { key: 'pessoa', label: 'Por pessoa' }, { key: 'historico', label: 'Histórico' }]}
        active={sub}
        onChange={(k: string) => { if (k !== sub) comConfirmacaoDeDescarte(() => setSub(k as SubAba)); }}
      />

      {loading ? <SkLista linhas={6} avatar={false} style={{ marginHorizontal: 0 }} />
        : erroCarga ? <Erro texto={erroCarga} aoTentar={() => void carregar()} />
        : sub === 'papel' ? (
          <>
            {!isOwner && <Nota icone={Info} texto="Como gestora, você altera só o papel Profissional e só liga o que você mesma tem. A coluna Gestora é somente leitura." />}
            {campoBusca}
            {nada}
            {grupos.map(({ grupo, itens }) => (
              <Painel key={grupo}>
                <TituloPainel titulo={grupo} acao={
                  <View accessible={false} style={{ flexDirection: 'row', gap: 4 }}>
                    {PAPEIS.map(pp => <Text key={pp.key} style={{ width: 74, textAlign: 'center', fontFamily: F.semi, fontSize: 12, color: C.text3 }} numberOfLines={1}>{pp.label}</Text>)}
                  </View>
                } />
                {itens.map((p, i) => (
                  <View key={p.chave} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
                    <View style={{ flex: 1, minWidth: 0 }}>{textos(p)}</View>
                    {PAPEIS.map(({ key: pp, label }) => {
                      const ligado = valorDoPapel(visivel, pp, p.chave);
                      return (
                        <View key={pp} style={{ width: 74, alignItems: 'center' }}>
                          <Interruptor rotulo={`${p.rotulo}, ${label}`} valor={ligado}
                            disabled={!podeEditarAlvo(editor, { tipo: 'papel', papel: pp }) || (!ligado && travaLigar(p.chave, valorDoPapel(cfg, pp, p.chave)))}
                            aoMudar={v => mudar({ tipo: 'papel', alvo: pp, chave: p.chave, permitido: v })} />
                        </View>
                      );
                    })}
                  </View>
                ))}
              </Painel>
            ))}
          </>
        ) : sub === 'pessoa' ? (
          <>
            {editaveis.length > 8 && <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar pessoa da equipe" />}
            {editaveis.length === 0
              ? <Vazio icone={Users} titulo="Ninguém da equipe que você possa ajustar individualmente." />
              : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                  {filtrados.map(m => {
                    const n = contarExcecoes(visivel, m.user_id, m.role);
                    const ativo = m.user_id === membroSel;
                    return (
                      <Toque key={m.user_id} onPress={() => { if (m.user_id !== membroSel) comConfirmacaoDeDescarte(() => setMembroSel(m.user_id)); }}
                        accessibilityRole="button" accessibilityState={{ selected: ativo }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 8, paddingRight: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: ativo ? C.accent : C.border, backgroundColor: ativo ? C.primarySoft : C.surface }}>
                        <Retrato nome={m.nome} tamanho={34} />
                        <View>
                          <Text style={{ fontFamily: ativo ? F.forte : F.semi, fontSize: 14, color: ativo ? C.primaryTexto : C.text }}>{m.nome}</Text>
                          <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>
                            {m.role === 'gestor' ? 'Gestora' : 'Profissional'}{n ? `, ${n} ${n === 1 ? 'exceção' : 'exceções'}` : ''}
                          </Text>
                        </View>
                      </Toque>
                    );
                  })}
                </ScrollView>
              )}
            {!membroAtual && editaveis.length > 0 && <Nota icone={Info} texto="Escolha uma pessoa para ver e ajustar as permissões dela." />}
            {membroAtual && membroAtual.role !== 'owner' && (
              <>
                <Nota icone={Info} texto={`${membroAtual.nome} segue o papel ${membroAtual.role === 'gestor' ? 'Gestora' : 'Profissional'}. O que você mudar aqui vale só para esta pessoa, mesmo que o papel mude depois.`} />
                {campoBusca}
                {nada}
                {grupos.map(({ grupo, itens }) => (
                  <Painel key={grupo}>
                    <TituloPainel titulo={grupo} />
                    {itens.map((p, i) => {
                      const estado = estadoDoMembro(visivel, membroAtual.user_id, p.chave);
                      const padrao = valorDoPapel(visivel, membroAtual.role as Papel, p.chave);
                      return (
                        <View key={p.chave} style={{ paddingHorizontal: 16, paddingTop: 11, paddingBottom: 13, gap: 9, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
                          <View>{textos(p)}</View>
                          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={p.rotulo}>
                            {(['padrao', 'permitir', 'bloquear'] as EstadoExcecao[]).map(e => {
                              const semChave = e === 'permitir' && travaLigar(p.chave, cfg.membros[membroAtual.user_id]?.[p.chave] === true);
                              const on = estado === e;
                              const tom = corDoTom(C, e === 'permitir' ? 'verde' : e === 'bloquear' ? 'rosa' : 'marca');
                              const rotulo = e === 'padrao' ? `Padrão: ${padrao ? 'pode' : 'não pode'}` : e === 'permitir' ? 'Permitir' : 'Bloquear';
                              return (
                                <Toque key={e} disabled={semChave} accessibilityRole="button" accessibilityLabel={`${p.rotulo}, ${rotulo}`} accessibilityState={{ selected: on, disabled: semChave }}
                                  onPress={() => mudar({ tipo: 'membro', alvo: membroAtual.user_id, chave: p.chave, permitido: e === 'padrao' ? null : e === 'permitir' })}
                                  style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, opacity: semChave ? 0.4 : 1, borderColor: on ? tom.texto : C.border, backgroundColor: on ? tom.fundo : 'transparent' }}>
                                  <Text style={{ fontFamily: on ? F.forte : F.medio, fontSize: 13.5, color: on ? tom.texto : C.text2 }}>{rotulo}</Text>
                                </Toque>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                  </Painel>
                ))}
              </>
            )}
          </>
        ) : historico.length === 0 ? <Vazio icone={History} titulo="Nenhuma alteração registrada ainda." /> : (
          <Painel>
            {historico.map((l, i) => {
              // "27/12 14:30 · Autora · Alvo · Permissão: ✘ → ✔" (a mesma frase do web), com a data em cima.
              const frase = descreverHistorico(l, nomes), corte = frase.indexOf(' · ');
              return (
                <View key={l.id} style={{ paddingHorizontal: 16, paddingVertical: 11, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
                  <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{frase.slice(0, corte)}</Text>
                  <Text style={{ fontFamily: F.medio, fontSize: 14, lineHeight: 20, color: C.text }}>{frase.slice(corte + 3)}</Text>
                </View>
              );
            })}
          </Painel>
        )}
    </TelaFormulario>
    <AvisoCurto aviso={aviso} sair={() => setAviso(null)} />
    </View>
  );
}
