/**
 * @file observacoes/ModelosObservacao.tsx
 * Serviços e pacotes > Observações no app: quais campos cada categoria e cada serviço têm, o que sai
 * no aviso e quais serviços dividem a mesma observação. Cada mudança grava na hora. A tela é dona da
 * escolha (`escolha` e `aoEscolher`) e do aviso no pé (`avisar`), que fica fora da rolagem.
 */
import { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { ArrowDown, ArrowLeft, ArrowUp, Bell, ChevronDown, ChevronRight, Link2, Plus, Trash2, X } from 'lucide-react-native';
import { Sk } from '@/components/Esqueleto';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { compararNome, normalizarBusca } from '@shared/busca';
import {
  ORDEM_TIPOS, TIPOS_CAMPO, UNIDADES,
  camposDaCategoria, camposDaObservacao, camposDoServico, categoriaDoServico, erroDoCampo, linhasDaObservacao, moverCampo, servicoDaObservacao,
  servicosQueUsam, sugestaoDeLigacao, temOpcoes, valoresDeExemplo, versaoDoModelo,
  type CampoObs, type TipoCampo,
} from '@shared/observacoes';
import { contarAnotacoesDoCampo, salvarModeloObs, type AlvoModelo } from '@shared/observacoes-consultas';
import { hojeBRT } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { ICONE_DO_TIPO } from './iconesDoCampo';
import { Botao, BotaoIcone, BotaoTexto, Campo, CampoTexto, Erro, F, Folha, ListaEmFolha, Marcar, Opcoes, type AvisoDaTela } from './Pecas';
import { PreviaDoAviso } from './PreviaDoAviso';
import { useAtualizarObs, useModelosObs } from './useObservacoes';

/** Categoria da tela de Serviços; com `categoriaId`, é uma das criadas pela empresa. */
export type CategoriaDosModelos = { chave: string; label: string; cor: string; categoriaId?: string };
/** O que está aberto: `null` é a lista de categorias e serviços. */
export type EscolhaDoModelo = { categoria: string; servico: string | null } | null;

const minuscula = (t: string) => t.toLowerCase();

export function ModelosObservacao({ categorias, escolha, aoEscolher, avisar }: {
  categorias: CategoriaDosModelos[]; escolha: EscolhaDoModelo; aoEscolher: (e: EscolhaDoModelo) => void; avisar: (a: AvisoDaTela) => void;
}) {
  const { C } = useTema();
  const { empresaId, modelos, servicos: todos, carregando, erro, recarregar } = useModelosObs();
  const atualizar = useAtualizarObs();
  /** Lista já na tela enquanto grava. */
  const [gravando, setGravando] = useState<CampoObs[] | null>(null);
  const [campo, setCampo] = useState<CampoObs | 'novo' | null>(null);
  const [ligando, setLigando] = useState(false);

  const cartao = { borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, overflow: 'hidden' } as const;
  const dica = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;
  const subtitulo = { flex: 1, fontFamily: F.semi, fontSize: 13.5, color: C.text2 } as const;

  if (erro) return <View style={{ ...cartao, padding: 16 }}><Erro texto={erro} aoTentar={recarregar} /></View>;
  if (carregando) return <View style={{ ...cartao, padding: 16, gap: 18 }} accessibilityLabel="Carregando os campos">{[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} h={18} />)}</View>;

  const servicos = todos.filter(s => s.ativo || s.id === escolha?.servico);
  const comServico = categorias.filter(c => servicos.some(s => categoriaDoServico(s) === c.chave));
  const daCat = (c: string) => servicos.filter(s => categoriaDoServico(s) === c).sort((a, b) => compararNome(a.nome, b.nome));
  if (!comServico.length || !empresaId) {
    return (
      <View style={{ ...cartao, padding: 26, gap: 6 }}>
        <Text style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text, textAlign: 'center' }}>Nenhum serviço ativo</Text>
        <Text style={{ ...dica, textAlign: 'center' }}>Cadastre um serviço para escolher o que a equipe anota nele.</Text>
      </View>
    );
  }

  const cat = escolha && comServico.find(c => c.chave === escolha.categoria);
  if (!cat) {
    return (
      <View style={cartao}>
        {comServico.map((c, n) => (
          <View key={c.chave} style={{ borderTopWidth: n ? 1 : 0, borderTopColor: C.border, paddingVertical: 4 }}>
            <TouchableOpacity onPress={() => aoEscolher({ categoria: c.chave, servico: null })} accessibilityRole="button" accessibilityLabel={`Categoria ${c.label}`}
              style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.cor }} />
              <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{c.label}</Text>
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{camposDaCategoria(modelos, c.chave).length || ''}</Text>
              <ChevronRight size={16} color={C.text4} />
            </TouchableOpacity>
            {daCat(c.chave).map(s => {
              const extras = camposDoServico(modelos, s).length;
              const ligado = servicoDaObservacao(modelos, s.id) !== s.id;
              return (
                <TouchableOpacity key={s.id} onPress={() => aoEscolher({ categoria: c.chave, servico: s.id })} accessibilityRole="button"
                  accessibilityHint={ligado ? 'Usa a observação de outro serviço' : undefined}
                  style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 37, paddingRight: 16 }}>
                  <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{s.nome}</Text>
                  {ligado ? <Link2 size={15} color={C.text3} /> : <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{extras ? `+${extras}` : ''}</Text>}
                  <ChevronRight size={16} color={C.text4} />
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    );
  }

  const servico = escolha.servico ? servicos.find(s => s.id === escolha.servico) ?? null : null;
  const ligadoA = servico ? todos.find(s => s.id === servicoDaObservacao(modelos, servico.id) && s.id !== servico.id) ?? null : null;
  const proprios = gravando ?? (servico ? camposDoServico(modelos, servico) : camposDaCategoria(modelos, cat.chave));
  const alvo: AlvoModelo = servico ? { servicoId: servico.id } : { categoria: cat.chave, personalizada: !!cat.categoriaId };
  const versao = versaoDoModelo(modelos, servico ? { servicoId: servico.id } : { categoria: cat.chave });
  const ocupado = gravando !== null;

  /** Grava a lista inteira de campos do alvo. Devolve `false` se falhou. */
  async function gravar(campos: CampoObs[], texto: string, opcoes: { usa?: string | null; desfazer?: CampoObs[] } = {}): Promise<boolean> {
    if (ocupado) return false;
    setGravando(campos);
    try {
      const base = await salvarModeloObs(supabase, { empresaId: empresaId!, alvo, campos, usa: opcoes.usa ?? null, base: versao });
      const { desfazer } = opcoes;
      avisar({
        chave: Date.now(), texto,
        desfazer: desfazer && (() => {
          salvarModeloObs(supabase, { empresaId: empresaId!, alvo, campos: desfazer, usa: null, base })
            .catch(e => avisar({ chave: Date.now(), texto: (e as Error).message, erro: true }))
            .finally(() => void atualizar.modelos());
        }),
      });
      if (opcoes.usa !== undefined) void atualizar.observacoes();
      return true;
    } catch (e) {
      // Com a janela do campo aberta, o aviso da tela ficaria escondido atrás dela.
      if (campo) Alert.alert('Não foi possível salvar', (e as Error).message);
      else avisar({ chave: Date.now(), texto: (e as Error).message, erro: true });
      return false;
    } finally {
      await atualizar.modelos().catch(() => {});
      setGravando(null);
    }
  }

  function ligar(id: string | null) {
    setLigando(false);
    if (id === (ligadoA?.id ?? null)) return;
    const nome = id && todos.find(s => s.id === id)?.nome;
    void gravar(proprios, nome ? `${servico!.nome} agora usa a observação de ${minuscula(nome)}.` : `${servico!.nome} voltou a ter observação própria.`, { usa: id });
  }

  const tirar = (c: CampoObs) => gravar(proprios.filter(x => x.id !== c.id), `Campo “${c.nome}” removido.`, { desfazer: proprios });
  async function pedirRemocao(c: CampoObs) {
    setCampo(null);
    const n = await contarAnotacoesDoCampo(supabase, empresaId!, c.id);
    if (n === 0) { void tirar(c); return; }
    Alert.alert(`Remover “${c.nome}”?`,
      n ? `${n === 1 ? '1 cliente tem' : `${n} clientes têm`} algo anotado neste campo. A anotação some das telas e do aviso.` : 'O que já foi anotado neste campo some das telas e do aviso.',
      [{ text: 'Cancelar', style: 'cancel' }, { text: 'Remover', style: 'destructive', onPress: () => void tirar(c) }]);
  }

  const irmaos = servico ? daCat(cat.chave).filter(s => s.id !== servico.id && servicoDaObservacao(modelos, s.id) === s.id) : [];
  const podeLigar = !!servico && irmaos.length > 0 && !servicosQueUsam(modelos, todos, servico.id).length;
  const sugestao = servico && podeLigar && !ligadoA ? sugestaoDeLigacao(modelos, servicos, servico) : null;
  const paraLigar = ligadoA && !irmaos.some(s => s.id === ligadoA.id) ? [...irmaos, ligadoA] : irmaos;

  // Prévia com valores de mentira, na ordem em que os campos saem no aviso.
  const exemplo = servico ? todos.find(s => s.id === servicoDaObservacao(modelos, servico.id)) ?? servico : daCat(cat.chave)[0];
  const camposDoExemplo = camposDaObservacao(modelos, exemplo);
  const linhas = linhasDaObservacao([{
    servico: exemplo, feitos: [exemplo], campos: camposDoExemplo,
    observacao: { id: '', cliente_id: '', servico_id: exemplo.id, valores: valoresDeExemplo(camposDoExemplo), andamento: [], atualizado_em: '', autor: null },
  }], hojeBRT());
  const nAtivos = daCat(cat.chave).length;
  const herdados = camposDaCategoria(modelos, cat.chave);

  return (
    <View style={{ gap: 14 }}>
      <BotaoTexto texto="Categorias e serviços" icone={ArrowLeft} onPress={() => aoEscolher(null)} />
      <View style={{ ...cartao, padding: 16, gap: 14 }}>
        <View>
          <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 18, color: C.text }}>{servico?.nome ?? cat.label}</Text>
          <Text style={dica}>{servico ? 'Campos que a equipe preenche para cada cliente' : `Vale para ${nAtivos === 1 ? 'o serviço' : `os ${nAtivos} serviços`} desta categoria`}</Text>
        </View>

        {podeLigar && (
          <Campo titulo="Observação deste serviço">
            <TouchableOpacity onPress={() => setLigando(true)} disabled={ocupado} accessibilityRole="button"
              style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, opacity: ocupado ? 0.5 : 1 }}>
              <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 15, color: C.text }}>{ligadoA ? `A mesma de ${minuscula(ligadoA.nome)}` : 'Própria'}</Text>
              <ChevronDown size={17} color={C.text3} />
            </TouchableOpacity>
          </Campo>
        )}
        {sugestao && (
          <View style={{ gap: 4, padding: 13, borderRadius: 12, backgroundColor: C.primarySoft }}>
            <Text style={{ fontFamily: F.medio, fontSize: 13.5, lineHeight: 19, color: C.primaryTexto }}>A manutenção costuma repetir o que foi feito em {minuscula(sugestao.nome)}.</Text>
            <BotaoTexto texto="Usar a mesma observação" icone={Link2} disabled={ocupado} onPress={() => ligar(sugestao.id)} />
          </View>
        )}

        {ligadoA ? (
          <View style={{ flexDirection: 'row', gap: 10, padding: 13, borderRadius: 12, backgroundColor: C.bg }}>
            <Link2 size={18} color={C.text3} />
            <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text2 }}>
              <Text style={{ fontFamily: F.forte, color: C.text }}>Usa a mesma observação de {minuscula(ligadoA.nome)}.</Text> O que for anotado em um aparece no outro. O que já existia só neste serviço fica guardado e volta se você escolher “Própria”.
            </Text>
          </View>
        ) : (
          <>
            {servico && (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={subtitulo}>De todo serviço de {minuscula(cat.label)}</Text>
                  <BotaoTexto texto="Mudar" onPress={() => aoEscolher({ categoria: cat.chave, servico: null })} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {herdados.map(c => {
                    const Icone = ICONE_DO_TIPO[c.tipo];
                    return (
                      <View key={c.id} style={{ minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, borderRadius: 9, backgroundColor: C.bg }}>
                        <Icone size={15} color={C.text3} /><Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{c.nome}</Text>
                        {c.aviso && <View accessible accessibilityLabel="Sai no aviso"><Bell size={13} color={C.accent} /></View>}
                      </View>
                    );
                  })}
                  {!herdados.length && <Text style={dica}>Nenhum campo na categoria.</Text>}
                </View>
                <Text style={{ ...subtitulo, flex: undefined }}>Só de {minuscula(servico.nome)}</Text>
              </>
            )}
            {proprios.length > 0 ? (
              <View>
                {proprios.map((c, i) => {
                  const Icone = ICONE_DO_TIPO[c.tipo];
                  return (
                    <View key={c.id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.border, paddingVertical: 8 }}>
                      <TouchableOpacity onPress={() => setCampo(c)} accessibilityRole="button" accessibilityHint="Abre o campo para mudar"
                        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Icone size={18} color={C.primaryTexto} /></View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{c.nome}</Text>
                          <Text numberOfLines={2} style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{c.ops?.join(', ') ?? TIPOS_CAMPO[c.tipo].nome}</Text>
                        </View>
                        <ChevronRight size={16} color={C.text4} />
                      </TouchableOpacity>
                      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 48 }}>
                        <View style={{ flex: 1 }}>
                          {c.tipo !== 'foto' && (
                            <Marcar texto="No aviso" rotulo={`${c.nome} no aviso`} marcado={c.aviso} disabled={ocupado}
                              aoMudar={v => void gravar(proprios.map(x => (x.id === c.id ? { ...x, aviso: v } : x)), `${c.nome} ${v ? 'sai' : 'não sai mais'} no aviso.`)} />
                          )}
                        </View>
                        <BotaoIcone icone={ArrowUp} rotulo={`Subir ${c.nome}`} disabled={ocupado || i === 0} onPress={() => void gravar(moverCampo(proprios, c.id, -1), 'Ordem salva.')} />
                        <BotaoIcone icone={ArrowDown} rotulo={`Descer ${c.nome}`} disabled={ocupado || i === proprios.length - 1} onPress={() => void gravar(moverCampo(proprios, c.id, 1), 'Ordem salva.')} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : <Text style={dica}>{servico ? 'Este serviço usa só os campos da categoria.' : 'Esta categoria ainda não tem campos.'}</Text>}
            <Botao texto="Adicionar campo" icone={Plus} disabled={ocupado} onPress={() => setCampo('novo')} />
          </>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={{ ...subtitulo, flex: undefined }}>Como chega no celular</Text>
        <PreviaDoAviso titulo="Marina Alves às 11:30" apoio={`${exemplo.nome}, em 30 min`} linhas={linhas} />
        <Text style={dica}>{linhas.length ? 'Vai primeiro o que está em andamento, depois os campos marcados, nesta ordem. O celular corta textos longos.' : 'Marque “No aviso” em um campo para ele aparecer aqui.'}</Text>
      </View>

      {campo && (
        <JanelaDoCampo campo={campo === 'novo' ? null : campo} onde={servico ? minuscula(servico.nome) : `toda a categoria ${cat.label}`}
          outros={proprios.filter(c => campo === 'novo' || c.id !== campo.id)}
          aoFechar={() => setCampo(null)} aoRemover={campo === 'novo' ? undefined : () => void pedirRemocao(campo)}
          aoSalvar={async c => {
            const existe = proprios.some(x => x.id === c.id);
            if (await gravar(existe ? proprios.map(x => (x.id === c.id ? c : x)) : [...proprios, c], `Campo “${c.nome}” ${existe ? 'atualizado' : 'criado'}.`)) setCampo(null);
          }} />
      )}
      {ligando && (
        <ListaEmFolha titulo="Observação deste serviço" aoFechar={() => setLigando(false)} aoEscolher={id => ligar(id || null)}
          itens={[{ chave: '', rotulo: 'Própria', marcado: !ligadoA }, ...paraLigar.map(s => ({ chave: s.id, rotulo: `A mesma de ${minuscula(s.nome)}`, marcado: s.id === ligadoA?.id }))]} />
      )}
    </View>
  );
}

/** Criar ou editar um campo. O tipo não muda depois de criado, para não perder o que já foi anotado. */
function JanelaDoCampo({ campo, onde, outros, aoFechar, aoSalvar, aoRemover }: {
  campo: CampoObs | null; onde: string; outros: CampoObs[];
  aoFechar: () => void; aoSalvar: (c: CampoObs) => Promise<void>; aoRemover?: () => void;
}) {
  const { C } = useTema();
  const [nome, setNome] = useState(campo?.nome ?? '');
  const [tipo, setTipo] = useState<TipoCampo | null>(campo?.tipo ?? null);
  const [aviso, setAviso] = useState(campo?.aviso ?? true);
  const [ops, setOps] = useState<string[]>(campo?.ops ?? []);
  const [un, setUn] = useState<string>(campo?.un ?? 'mm');
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  /** Opções com a que ficou digitada, ou `null` se ela repete outra. */
  function comNova(): string[] | null {
    const o = nova.trim();
    if (!o) return ops;
    return ops.some(x => normalizarBusca(x) === normalizarBusca(o)) ? null : [...ops, o];
  }
  function incluir() {
    const l = comNova();
    if (!l) { setErro('Esta opção já está na lista.'); return; }
    setOps(l); setNova(''); setErro('');
  }
  async function salvar() {
    if (salvando) return;
    const lista = tipo && temOpcoes(tipo) ? comNova() : ops;
    if (!lista) { setErro('Esta opção já está na lista.'); return; }
    const falta = erroDoCampo({ nome, tipo, ops: lista });
    if (falta || !tipo) { setErro(falta ?? ''); return; }
    if (outros.some(c => normalizarBusca(c.nome) === normalizarBusca(nome))) { setErro('Já existe um campo com este nome aqui.'); return; }
    setSalvando(true); setErro('');
    await aoSalvar({
      id: campo?.id ?? `k${novoUuid().replace(/-/g, '').slice(0, 12)}`, nome: nome.trim(), tipo, aviso: tipo !== 'foto' && aviso,
      ...(temOpcoes(tipo) ? { ops: lista } : {}), ...(tipo === 'medida' ? { un } : {}),
    });
    setSalvando(false);
  }

  return (
    <Folha titulo={campo ? 'Editar campo' : 'Novo campo'} apoio={`Em ${onde}`} aoFechar={() => { if (!salvando) aoFechar(); }}
      pe={
        <>
          {!!erro && <Erro texto={erro} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {aoRemover ? <Botao texto="Remover" icone={Trash2} perigo flex={1} disabled={salvando} onPress={aoRemover} /> : <Botao texto="Cancelar" flex={1} disabled={salvando} onPress={aoFechar} />}
            <Botao texto={salvando ? 'Salvando...' : 'Salvar'} cheio flex={1} disabled={salvando} onPress={() => void salvar()} />
          </View>
        </>
      }>
      <Campo titulo="Nome do campo"><CampoTexto value={nome} maxLength={60} placeholder="Exemplo: tempo de ação" accessibilityLabel="Nome do campo" onChangeText={setNome} /></Campo>
      <Campo titulo="Como a equipe preenche">
        <View style={{ gap: 8 }}>
          {ORDEM_TIPOS.map(t => {
            const Icone = ICONE_DO_TIPO[t];
            const on = tipo === t, off = !!campo && !on;
            return (
              <TouchableOpacity key={t} onPress={() => { setTipo(t); setErro(''); }} disabled={!!campo} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!campo }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 11, borderWidth: on ? 1.5 : 1, borderColor: on ? C.accent : C.border, backgroundColor: on ? C.primarySoft : C.surface, opacity: off ? 0.45 : 1 }}>
                <Icone size={19} color={on ? C.primaryTexto : C.text3} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.semi, fontSize: 14, color: on ? C.primaryTexto : C.text }}>{TIPOS_CAMPO[t].nome}</Text>
                  <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{TIPOS_CAMPO[t].exemplo}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {campo && <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>O tipo não muda depois de criado, para não perder o que já foi anotado.</Text>}
      </Campo>
      {tipo && temOpcoes(tipo) && (
        <Campo titulo="Opções">
          {ops.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ops.map(o => (
                <TouchableOpacity key={o} onPress={() => setOps(l => l.filter(x => x !== o))} accessibilityRole="button" accessibilityLabel={`Tirar ${o}`}
                  style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg }}>
                  <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text }}>{o}</Text><X size={14} color={C.text3} />
                </TouchableOpacity>
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <CampoTexto flex={1} value={nova} maxLength={60} placeholder="Escreva uma opção" accessibilityLabel="Nova opção" returnKeyType="done" blurOnSubmit={false} onChangeText={setNova} onSubmitEditing={() => { if (nova.trim()) incluir(); }} />
            <Botao texto="Incluir" disabled={!nova.trim()} onPress={incluir} />
          </View>
        </Campo>
      )}
      {tipo === 'medida' && <Campo titulo="Unidade"><Opcoes rotulo="Unidade" opcoes={UNIDADES} marcada={u => un === u} aoEscolher={setUn} /></Campo>}
      {tipo !== 'foto' && <Marcar texto="Mostrar no aviso antes do horário" marcado={aviso} aoMudar={setAviso} />}
    </Folha>
  );
}
