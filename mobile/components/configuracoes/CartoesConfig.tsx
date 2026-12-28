/**
 * Configurações → Cartões (app): maquininhas (tabela padrão de taxas + exceções por bandeira) e bandeiras.
 * Espelha `web/components/configuracoes/CartoesConfig.tsx`. Edição exige a permissão `config.taxas`;
 * sem ela, ou antes da migration 086 (`legado`), é só leitura.
 */
import { useRef, useState, useCallback, useEffect } from 'react';
import {
  View, Text, Alert,
} from 'react-native';
import { CreditCard, Plus, Pencil, Star, Trash2, Undo2, ChevronDown, ChevronRight } from 'lucide-react-native';
import { Entrada, Interruptor } from '@/components/Formulario';
import { Gaveta } from '@/components/Gaveta';
import { AcaoDaLinha, AcoesDaLinha, Atalho, Botao, BotaoIcone, BotaoTexto, Campo, CampoTexto, Erro, F, Linha, Nota, Painel, QuadroIcone, Selo, TituloPainel } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { usePermissoes } from '@/lib/permissions';
import { mensagemErroBanco } from '@shared/erros';
import {
  MAX_PARCELAS, bandeirasAtivas, bandeirasComExcecao, campoParaTaxa, chaveBandeira, descartarExcecoesRedundantes, propagarPadraoParaExcecoes, avisoExcecoesAcompanharam,
  gradeParaTaxas, maquininhaPadrao, maquininhasAtivas, mascararPercentual, resumoMaquininha, taxasParaGrade, validarTabela,
  type BandeiraCartao, type ConfigCartoes, type GradeTaxas, type Maquininha, type ResumoTaxas, type TaxaLinha,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes, definirPadrao, excluirBandeira, salvarBandeira, salvarMaquininha } from '@shared/taxas-cartao-consultas';
import { useTema } from '@/lib/tema';
import { SkLista } from '@/components/Esqueleto';

type Editor = {
  id?: string; nome: string; max: string; ativa: boolean; padrao: boolean; ordem: number;
  originais: TaxaLinha[]; padraoGrade: GradeTaxas; excecoes: Record<string, GradeTaxas>;
};

function msgErro(e: unknown, acao: string): string {
  return e instanceof Error && e.message ? e.message : mensagemErroBanco(e as Parameters<typeof mensagemErroBanco>[0], acao);
}

/** Linha do resumo: nome da bandeira (ou "Padrão") e suas três taxas. */
function LinhaResumo({ nome, taxas, cabecalho = false }: { nome: string; taxas: ResumoTaxas; cabecalho?: boolean }) {
  const { C } = useTema();
  const valor = cabecalho ? { fontFamily: F.semi, fontSize: 12.5, color: C.text3 } : { fontFamily: F.semi, fontSize: 14, color: C.text };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: cabecalho ? 6 : 9, gap: 6, borderTopWidth: cabecalho ? 0 : 1, borderTopColor: C.linha }}>
      <Text numberOfLines={1} style={cabecalho ? [valor, { flex: 1.35 }] : { flex: 1.35, fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{nome}</Text>
      {[taxas.debito, taxas.creditoAvista, taxas.creditoParcelado].map((t, i) => <Text key={i} style={[valor, { flex: 1, textAlign: 'right' }]}>{t}</Text>)}
    </View>
  );
}

/** Resumo das taxas da maquininha: a tabela padrão e o que cada bandeira com taxa própria cobra. */
function ResumoTaxasMaquininha({ m, bandeiras }: { m: Maquininha; bandeiras: BandeiraCartao[] }) {
  const { C } = useTema();
  const r = resumoMaquininha(m, bandeiras);
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
      <LinhaResumo cabecalho nome="Bandeira" taxas={{ debito: 'Débito', creditoAvista: 'Crédito 1x', creditoParcelado: r.faixaParcelado ?? 'Parcelado' }} />
      <LinhaResumo nome={r.excecoes.length ? 'Demais bandeiras' : 'Todas'} taxas={r.padrao} />
      {r.excecoes.map(e => <LinhaResumo key={e.bandeira.id} nome={e.bandeira.nome} taxas={e.taxas} />)}
      {r.excecoes.length > 0 && r.usamPadrao.length > 0 && (
        <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, paddingTop: 6 }}>
          Usam a tabela padrão: {r.usamPadrao.map(b => b.nome).join(', ')}
        </Text>
      )}
    </View>
  );
}

/** Campo de percentual com sufixo "%". */
function CampoTaxa({ rotulo, valor, onChange, desabilitado, placeholder }: {
  rotulo: string; valor: string; onChange: (v: string) => void; desabilitado: boolean; placeholder?: string;
}) {
  const { C } = useTema();
  return (
    <View style={{ width: '30%', flexGrow: 1 }}>
      <Campo titulo={rotulo}>
        <View style={{ justifyContent: 'center' }}>
          <CampoTexto accessibilityLabel={`Taxa, ${rotulo}`} value={valor} onChangeText={v => onChange(mascararPercentual(v))} keyboardType="decimal-pad" selectTextOnFocus
            placeholder={placeholder ?? '0,00'} editable={!desabilitado} recuo={30} />
          <Text accessible={false} style={{ position: 'absolute', right: 12, fontFamily: F.semi, fontSize: 14, color: C.text3 }}>%</Text>
        </View>
      </Campo>
    </View>
  );
}

function GradeEditor({ grade, max, onChange, desabilitado, vazioOk }: {
  grade: GradeTaxas; max: number; onChange: (g: GradeTaxas) => void; desabilitado: boolean; vazioOk?: boolean;
}) {
  const ph = vazioOk ? 'padrão' : '0,00';
  const colunas = Math.ceil((max + 1) / 3) * 3;
  // Débito e cada parcela do crédito na mesma grade de três colunas.
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <CampoTaxa rotulo="Débito" valor={grade.debito} desabilitado={desabilitado} placeholder={ph} onChange={v => onChange({ ...grade, debito: v })} />
      {Array.from({ length: max }, (_, i) => (
        <CampoTaxa key={i} rotulo={`Crédito ${i + 1}x`} valor={grade.credito[i] ?? ''} desabilitado={desabilitado} placeholder={ph}
          onChange={v => {
            const credito = Array.from({ length: max }, (_, j) => grade.credito[j] ?? '');
            credito[i] = v;
            onChange({ ...grade, credito });
          }} />
      ))}
      {/* Completa a última fileira, para os campos ficarem todos da mesma largura. */}
      {Array.from({ length: colunas - max - 1 }, (_, i) => <View key={`v${i}`} style={{ width: '30%', flexGrow: 1 }} />)}
    </View>
  );
}

export function CartoesConfig({ empresaId }: { empresaId: string }) {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const podeEditar = pode('config.taxas');
  const [config, setConfig] = useState<ConfigCartoes | null>(null);
  const [erroCarga, setErroCarga] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [erroEditor, setErroEditor] = useState('');
  const [removidasAbertas, setRemovidasAbertas] = useState(false);
  const [novaBandeira, setNovaBandeira] = useState('');
  const [nomesBandeira, setNomesBandeira] = useState<Record<string, string>>({});
  const inicialRef = useRef('');
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  const ocupadoRef = useRef(false);
  ocupadoRef.current = ocupado;

  /** Fecha o editor; com alterações não salvas pede confirmação. */
  const fecharEditor = useCallback(() => {
    if (ocupadoRef.current) return;
    const ed = editorRef.current;
    if (ed && JSON.stringify(ed) !== inicialRef.current) {
      Alert.alert('Descartar alterações?', 'As alterações desta maquininha ainda não foram salvas.', [
        { text: 'Continuar editando', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => setEditor(null) },
      ]);
      return;
    }
    setEditor(null);
  }, []);

  const recarregar = useCallback(async (): Promise<ConfigCartoes | null> => {
    try {
      const c = await carregarConfigCartoes(supabase, empresaId);
      setConfig(c); setErroCarga('');
      setNomesBandeira({});
      return c;
    } catch (e) {
      setErroCarga(msgErro(e, 'carregar as configurações de cartão'));
      return null;
    }
  }, [empresaId]);

  useEffect(() => { void recarregar(); }, [recarregar]);

  if (!config) {
    return erroCarga
      ? <Erro texto={erroCarga} aoTentar={() => void recarregar()} />
      : <SkLista linhas={4} avatar={false} style={{ marginHorizontal: 0 }} />;
  }

  const cfg: ConfigCartoes = config;
  const somenteLeitura = cfg.legado || !podeEditar;
  const ativas = maquininhasAtivas(cfg);
  const removidas = cfg.maquininhas.filter(m => !m.ativa);
  const padrao = maquininhaPadrao(cfg);
  const bandeiras = [...cfg.bandeiras].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
  const chavesTodas = cfg.bandeiras.map(b => b.chave);

  /** Executa uma gravação: em erro mostra a mensagem; sempre recarrega a configuração. */
  async function executar(acao: string, fn: () => Promise<void>): Promise<boolean> {
    setOcupado(true); setErro('');
    try { await fn(); await recarregar(); return true; }
    catch (e) { setErro(msgErro(e, acao)); await recarregar(); return false; }
    finally { setOcupado(false); }
  }

  function abrir(ed: Editor) { inicialRef.current = JSON.stringify(ed); setEditor(ed); }

  function abrirNova() {
    const base = padrao;
    const max = base?.maxParcelas ?? 12;
    setErroEditor('');
    abrir({
      nome: '', max: String(max), ativa: true, padrao: false,
      ordem: Math.max(0, ...cfg.maquininhas.map(m => m.ordem)) + 1,
      originais: [],
      padraoGrade: base ? taxasParaGrade(base.taxas, null, max) : { debito: '', credito: Array(max).fill('') },
      excecoes: {},
    });
  }

  function abrirEdicao(m: Maquininha) {
    setErroEditor('');
    const excecoes: Record<string, GradeTaxas> = {};
    for (const bid of bandeirasComExcecao(m.taxas)) excecoes[bid] = taxasParaGrade(m.taxas, bid, m.maxParcelas);
    abrir({
      id: m.id, nome: m.nome, max: String(m.maxParcelas), ativa: m.ativa, padrao: m.padrao, ordem: m.ordem,
      originais: m.taxas, padraoGrade: taxasParaGrade(m.taxas, null, m.maxParcelas), excecoes,
    });
  }

  async function salvarEditor() {
    if (!editor) return;
    const nome = editor.nome.trim();
    if (!nome) { setErroEditor('Informe o nome da maquininha'); return; }
    const max = Number(editor.max);
    if (!Number.isInteger(max) || max < 1 || max > MAX_PARCELAS) {
      setErroEditor(`O máximo de parcelas precisa ficar entre 1 e ${MAX_PARCELAS}`); return;
    }
    const linhasPadrao = gradeParaTaxas(editor.padraoGrade, null, max, true);
    if (!linhasPadrao) { setErroEditor('Preencha todas as taxas da tabela padrão (entre 0% e 20%)'); return; }
    const excecoesLinhas: TaxaLinha[] = [];
    for (const [bid, g] of Object.entries(editor.excecoes)) {
      const campos = [g.debito, ...g.credito.slice(0, max)].filter(c => c.trim() !== '');
      if (campos.some(c => campoParaTaxa(c) === null)) { setErroEditor('As taxas das exceções precisam ficar entre 0% e 20%'); return; }
      excecoesLinhas.push(...(gradeParaTaxas(g, bid, max, false) ?? []));
    }
    // Exceção que tinha o mesmo valor da padrão antiga acompanha a nova (C10).
    const prop = propagarPadraoParaExcecoes(editor.originais, linhasPadrao, excecoesLinhas);
    const taxas = descartarExcecoesRedundantes([...linhasPadrao, ...prop.excecoes]);
    const invalida = validarTabela({ maxParcelas: max, taxas });
    if (invalida) { setErroEditor(invalida); return; }
    setOcupado(true); setErroEditor(''); setAviso('');
    try {
      await salvarMaquininha(supabase, empresaId, {
        id: editor.id, nome, maxParcelas: max, ativa: editor.ativa, padrao: editor.padrao, ordem: editor.ordem, taxas,
      }, editor.originais);
      setEditor(null);
      await recarregar();
      setAviso(prop.acompanharam > 0 ? avisoExcecoesAcompanharam(prop.acompanharam) : '');
    } catch (e) {
      setErroEditor(msgErro(e, 'salvar a maquininha'));
      // Maquininha nova criada antes de uma falha parcial: adota o id para o retry atualizar em vez de duplicar.
      const criada = (e as { maquininhaId?: string }).maquininhaId;
      const idAtual = editor.id ?? criada;
      const c = await recarregar();
      const atual = c?.maquininhas.find(m => m.id === idAtual);
      setEditor(ed => (ed ? { ...ed, id: idAtual, originais: atual ? atual.taxas : ed.originais } : ed));
    } finally { setOcupado(false); }
  }

  function remover(m: Maquininha) {
    if (m.padrao) { setErro('Escolha outra maquininha padrão antes de remover esta'); return; }
    if (ativas.length <= 1) { setErro('Mantenha ao menos uma maquininha ativa'); return; }
    Alert.alert(
      `Remover a maquininha "${m.nome}"?`,
      'Pagamentos já registrados continuam como estão e você pode restaurá-la depois.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover', style: 'destructive',
          onPress: () => void executar('remover a maquininha', async () => {
            await salvarMaquininha(supabase, empresaId, { ...m, ativa: false }, m.taxas);
          }),
        },
      ],
    );
  }

  function restaurar(m: Maquininha) {
    void executar('restaurar a maquininha', async () => {
      await salvarMaquininha(supabase, empresaId, { ...m, ativa: true }, m.taxas);
    });
  }

  function tornarPadrao(m: Maquininha) {
    void executar('definir a maquininha padrão', () => definirPadrao(supabase, empresaId, m.id));
  }

  /** Nome igual (ignorando maiúsculas/acentos) a uma bandeira ativa diferente de `ignorarId`. */
  function nomeRepetido(nome: string, ignorarId?: string): boolean {
    const k = chaveBandeira(nome, []);
    return bandeirasAtivas(cfg).some(b => b.id !== ignorarId && chaveBandeira(b.nome, []) === k);
  }

  function adicionarBandeira() {
    const nome = novaBandeira.trim();
    if (!nome) { setErro('Informe o nome da bandeira'); return; }
    if (nomeRepetido(nome)) { setErro('Já existe uma bandeira ativa com esse nome'); return; }
    void executar('salvar a bandeira', async () => {
      await salvarBandeira(supabase, empresaId, { nome, ativa: true, ordem: Math.max(0, ...cfg.bandeiras.map(b => b.ordem)) + 1 }, chavesTodas);
      setNovaBandeira('');
    });
  }

  function renomearBandeira(id: string) {
    const b = cfg.bandeiras.find(x => x.id === id);
    const rascunho = nomesBandeira[id];
    if (!b || rascunho === undefined || ocupado) return;
    const nome = rascunho.trim();
    if (nome === b.nome) { setNomesBandeira(s => { const { [id]: _, ...r } = s; return r; }); return; }
    if (!nome) { setErro('Informe o nome da bandeira'); void recarregar(); return; }
    if (b.ativa && nomeRepetido(nome, id)) { setErro('Já existe uma bandeira ativa com esse nome'); void recarregar(); return; }
    void executar('salvar a bandeira', () => salvarBandeira(supabase, empresaId, { id, nome, ativa: b.ativa }, chavesTodas));
  }

  function excluirBandeiraAcao(id: string) {
    const b = cfg.bandeiras.find(x => x.id === id);
    if (!b) return;
    Alert.alert(
      `Excluir a bandeira "${b.nome}"?`,
      'As exceções de taxa dela também somem. Pagamentos já registrados continuam como estão.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Excluir', style: 'destructive', onPress: () => void executar('excluir a bandeira', () => excluirBandeira(supabase, empresaId, id)) },
      ],
    );
  }

  function alternarBandeira(id: string) {
    const b = cfg.bandeiras.find(x => x.id === id);
    if (!b) return;
    if (!b.ativa && nomeRepetido(b.nome, id)) { setErro('Já existe uma bandeira ativa com esse nome'); return; }
    void executar('salvar a bandeira', () => salvarBandeira(supabase, empresaId, { id, nome: b.nome, ativa: !b.ativa }, chavesTodas));
  }

  const maxEditor = editor ? Math.min(MAX_PARCELAS, Math.max(1, Number(editor.max) || 1)) : 1;
  const bandeirasSemExcecao = editor ? bandeirasAtivas(cfg).filter(b => !editor.excecoes[b.id]) : [];

  return (
    <View style={{ gap: 14 }}>
      <Text style={{ paddingHorizontal: 4, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>
        Cadastre suas maquininhas, as bandeiras aceitas e a taxa de cada parcela. Valem para os próximos pagamentos; os já registrados mantêm a taxa de quando foram feitos.
      </Text>
      {cfg.legado && <Nota tom="ambar" texto="Disponível após a atualização do sistema" />}
      {!cfg.legado && !podeEditar && <Nota tom="neutro" texto="Você pode consultar, mas não editar as taxas." />}
      {!!erro && <Nota tom="rosa" texto={erro} />}
      {!!aviso && <Nota texto={aviso} />}

      {/* Maquininhas */}
      {ativas.map(m => (
        <Painel key={m.id}>
          <Linha primeira antes={<QuadroIcone icone={CreditCard} />} titulo={m.nome} apoio={`Parcela em até ${m.maxParcelas}x`}
            depois={m.padrao ? <View><Selo texto="Padrão" tom="marca" icone={Star} /></View> : undefined} />
          <ResumoTaxasMaquininha m={m} bandeiras={cfg.bandeiras} />
          {!somenteLeitura && (
            <AcoesDaLinha>
              <AcaoDaLinha icone={Pencil} texto="Editar" rotulo={`Editar ${m.nome}`} onPress={() => { if (!ocupado) abrirEdicao(m); }} />
              {!m.padrao && <AcaoDaLinha icone={Star} texto="Tornar padrão" rotulo={`Tornar ${m.nome} a padrão`} onPress={() => { if (!ocupado) tornarPadrao(m); }} />}
              <AcaoDaLinha icone={Trash2} texto="Remover" cor={C.redTexto} rotulo={`Remover ${m.nome}`} onPress={() => { if (!ocupado) remover(m); }} />
            </AcoesDaLinha>
          )}
        </Painel>
      ))}
      {!somenteLeitura && <Botao icone={Plus} texto="Adicionar maquininha" onPress={abrirNova} disabled={ocupado} />}
      {removidas.length > 0 && (
        <View>
          <View style={{ paddingHorizontal: 4 }}>
            <BotaoTexto icone={removidasAbertas ? ChevronDown : ChevronRight} texto={`Removidas (${removidas.length})`} onPress={() => setRemovidasAbertas(v => !v)} />
          </View>
          {removidasAbertas && (
            <Painel>
              {removidas.map((m, i) => (
                <Linha key={m.id} primeira={i === 0} titulo={<Text numberOfLines={1} style={{ fontFamily: F.medio, fontSize: 15, color: C.text2 }}>{m.nome}</Text>}
                  depois={somenteLeitura ? undefined : <Atalho icone={Undo2} texto="Restaurar" onPress={() => { if (!ocupado) restaurar(m); }} />} />
              ))}
            </Painel>
          )}
        </View>
      )}

      {/* Bandeiras */}
      <Painel>
        <TituloPainel titulo="Bandeiras" apoio="As ligadas aparecem na hora de receber" />
        <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 10 }}>
          {bandeiras.map(b => (
            <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CampoTexto flex={1} accessibilityLabel={`Nome da bandeira ${b.nome}`} value={nomesBandeira[b.id] ?? b.nome} editable={!somenteLeitura && !ocupado && b.ativa}
                onChangeText={v => setNomesBandeira(s => ({ ...s, [b.id]: v }))} onEndEditing={() => renomearBandeira(b.id)} returnKeyType="done" />
              <Interruptor rotulo={`Aceitar ${b.nome}`} valor={b.ativa} disabled={somenteLeitura || ocupado} aoMudar={() => alternarBandeira(b.id)} />
              {!somenteLeitura && <BotaoIcone icone={Trash2} rotulo={`Excluir ${b.nome}`} onPress={() => excluirBandeiraAcao(b.id)} disabled={ocupado} />}
            </View>
          ))}
          {!somenteLeitura && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <CampoTexto flex={1} accessibilityLabel="Nome da nova bandeira" value={novaBandeira} onChangeText={setNovaBandeira} placeholder="Nome da nova bandeira"
                editable={!ocupado} onSubmitEditing={adicionarBandeira} returnKeyType="done" />
              <Botao icone={Plus} texto="Adicionar" rotulo="Adicionar bandeira" onPress={adicionarBandeira} disabled={ocupado} />
            </View>
          )}
        </View>
      </Painel>

      {/* Editor de maquininha */}
      <Gaveta visivel={!!editor} titulo={editor?.id ? 'Editar maquininha' : 'Nova maquininha'} aoFechar={fecharEditor} corpo={{ gap: 20 }}
        pe={<>
          {!!erroEditor && <Erro texto={erroEditor} />}
          <Botao cheio texto={ocupado ? 'Salvando…' : 'Salvar maquininha'} onPress={() => void salvarEditor()} disabled={ocupado} />
        </>}>
        {editor && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Entrada flex={1} titulo="Nome" obrigatorio value={editor.nome} onChangeText={v => setEditor({ ...editor, nome: v })} placeholder="Ex: InfinitePay" />
              <View style={{ width: 118 }}>
                <Entrada titulo="Máx. parcelas" value={editor.max} keyboardType="number-pad" onChangeText={v => setEditor({ ...editor, max: v.replace(/\D/g, '').slice(0, 2) })} />
              </View>
            </View>
            <View style={{ gap: 10 }}>
              <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>Tabela padrão</Text>
              <GradeEditor grade={editor.padraoGrade} max={maxEditor} desabilitado={ocupado} onChange={g => setEditor({ ...editor, padraoGrade: g })} />
            </View>
            <View style={{ gap: 10 }}>
              <View>
                <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>Exceções por bandeira</Text>
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>Preencha só o que muda; o que ficar vazio usa a tabela padrão.</Text>
              </View>
              {Object.entries(editor.excecoes).map(([bid, g]) => {
                const nome = cfg.bandeiras.find(x => x.id === bid)?.nome ?? 'Bandeira';
                return (
                  <View key={bid} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 13, paddingLeft: 13, paddingRight: 13, paddingBottom: 13, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -8 }}>
                      <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{nome}</Text>
                      <BotaoIcone icone={Trash2} rotulo={`Remover exceção de ${nome}`} disabled={ocupado}
                        onPress={() => { const { [bid]: _, ...resto } = editor.excecoes; setEditor({ ...editor, excecoes: resto }); }} />
                    </View>
                    <GradeEditor grade={g} max={maxEditor} desabilitado={ocupado} vazioOk onChange={ng => setEditor({ ...editor, excecoes: { ...editor.excecoes, [bid]: ng } })} />
                  </View>
                );
              })}
              {bandeirasSemExcecao.length > 0 && (
                <Campo titulo="Adicionar exceção para">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {bandeirasSemExcecao.map(b => (
                      <Botao key={b.id} icone={Plus} texto={b.nome} rotulo={`Adicionar exceção para ${b.nome}`} disabled={ocupado}
                        onPress={() => setEditor({ ...editor, excecoes: { ...editor.excecoes, [b.id]: {
                          debito: editor.padraoGrade.debito,
                          credito: Array.from({ length: maxEditor }, (_, i) => editor.padraoGrade.credito[i] ?? ''),
                        } } })} />
                    ))}
                  </View>
                </Campo>
              )}
            </View>
          </>
        )}
      </Gaveta>
    </View>
  );
}
