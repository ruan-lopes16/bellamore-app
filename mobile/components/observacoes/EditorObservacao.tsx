/**
 * @file observacoes/EditorObservacao.tsx
 * Formulário da observação de uma cliente em um procedimento. Quem abre usa `useEditorObservacao()`:
 * `editar(alvo)` mostra a folha, `editor` é o elemento a colocar na tela e `salvo` a confirmação.
 * Dentro de um `Modal`, `editor` precisa ficar dentro dele: o iOS só abre um sobre o outro assim.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, Camera, ChevronDown, ListChecks, Minus, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react-native';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';
import { resolverCategoriaServico } from '@shared/categorias';
import { mascararDataBR } from '@shared/comanda-alteracoes';
import { dataBRParaIso } from '@shared/estoque-compra';
import {
  LADOS, MODELOS_CILIOS, MM_MAX, MM_MIN, NOMES_TONS, SITUACOES, TONS,
  ajustarMm, ajustarTempo, arrumarAndamento, campoDoModelo, categoriaDoServico, comValor, curvaturaDe, escolherOpcao, exemploEmAndamento,
  igualarOlhos, lerMedida, linhasDaObservacao, maisUmaCor, mapaDoModelo, mapaIgualAoModelo, mudancasParaGravar, servicosQueUsam, valorDe, valoresParaGravar,
  type CampoComDono, type EmAndamento, type Formula, type MapaCilios, type ObservacaoDoServico, type ValorObs, type Valores,
} from '@shared/observacoes';
import { caminhoFotoObs, salvarObservacao } from '@shared/observacoes-consultas';
import { ordemDoOlho } from '@shared/olho-cilios';
import { hojeBRT, somarDias } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { novoUuid } from '@shared/uuid';
import { AndamentoVer, FaixaDeCor, FotoObs, type ClienteObs } from './LeituraObservacao';
import { CantosDoOlho, NOME_DO_OLHO, OlhoCilios } from './OlhoCilios';
import { Botao, BotaoIcone, BotaoTexto, Campo, CampoTexto, Contador, Erro, F, Folha, ListaEmFolha, Marcar, Opcoes } from './Pecas';
import { apagarFotosObs, enviarFotoObs, escolherFotoObs, useAtualizarObs, useModelosObs, type FotoEscolhida } from './useObservacoes';

export type AlvoObs = { cliente: ClienteObs; item: ObservacaoDoServico };

export function useEditorObservacao(): { editar: (a: AlvoObs) => void; editor: ReactNode; salvo: ReactNode } {
  const { C } = useTema();
  const [alvo, setAlvo] = useState<AlvoObs | null>(null);
  const [salvo, setSalvo] = useState('');
  useEffect(() => {
    if (!salvo) return;
    const t = setTimeout(() => setSalvo(''), 6000);
    return () => clearTimeout(t);
  }, [salvo]);
  return {
    editar: a => { setSalvo(''); setAlvo(a); },
    editor: alvo && <EditorObservacao {...alvo} aoFechar={() => setAlvo(null)} aoSalvar={texto => { setAlvo(null); setSalvo(texto); }} />,
    salvo: !!salvo && <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13, color: C.greenTexto }}>{salvo}</Text>,
  };
}

function EditorDaMistura({ nome, valor: f, aoMudar }: { nome: string; valor: Formula; aoMudar: (f: Formula) => void }) {
  const { C } = useTema();
  const [cor, setCor] = useState<number | null>(null);
  const trocar = (n: number, novo: Partial<Formula['itens'][number]>) => aoMudar({ ...f, itens: f.itens.map((i, k) => (k === n ? { ...i, ...novo } : i)) });
  const atual = cor === null ? null : f.itens[cor];
  return (
    <View style={{ gap: 10 }}>
      <CampoTexto value={f.marca} placeholder="Marca ou nome da tintura" accessibilityLabel={`Marca de ${nome}`} onChangeText={t => aoMudar({ ...f, marca: t })} />
      {f.itens.map((i, n) => (
        <View key={n} style={{ gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 1, borderColor: C.border, backgroundColor: TONS[i.n] ?? C.text4 }} />
            <TouchableOpacity onPress={() => setCor(n)} accessibilityRole="button" accessibilityLabel={`Cor ${n + 1}: ${i.n}. Trocar`}
              style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ flexShrink: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{i.n}</Text><ChevronDown size={16} color={C.text3} />
            </TouchableOpacity>
            <BotaoIcone icone={X} rotulo={`Tirar ${i.n}`} onPress={() => aoMudar({ ...f, itens: f.itens.filter((_, k) => k !== n) })} />
          </View>
          <Contador texto={`${i.p} ${i.p === 1 ? 'parte' : 'partes'}`} menos="Menos uma parte" mais="Mais uma parte" semMenos={i.p < 2}
            aoMudar={d => trocar(n, { p: Math.min(9, Math.max(1, i.p + d)) })} />
        </View>
      ))}
      {f.itens.length > 1 && <FaixaDeCor itens={f.itens} />}
      <BotaoTexto texto={f.itens.length ? 'Misturar outra cor' : 'Escolher a cor'} icone={Plus} onPress={() => aoMudar(maisUmaCor(f))} />
      {atual && (
        <ListaEmFolha titulo="Cor" aoFechar={() => setCor(null)} aoEscolher={t => { trocar(cor!, { n: t }); setCor(null); }}
          itens={(NOMES_TONS.includes(atual.n) ? NOMES_TONS : [...NOMES_TONS, atual.n]).map(t => ({ chave: t, rotulo: t, cor: TONS[t], marcado: t === atual.n }))} />
      )}
    </View>
  );
}

function EditorDoMapa({ campo, campos, valores, aoMudar }: { campo: CampoComDono; campos: CampoComDono[]; valores: Valores; aoMudar: (m: MapaCilios) => void }) {
  const { C } = useTema();
  const m = valorDe(campo, valores) as MapaCilios | null;
  const doModelo = campoDoModelo(campos);
  const modelo = doModelo ? (valorDe(doModelo, valores) as string | null) : null;
  const curvatura = curvaturaDe(campos, valores);
  const apoio = { fontFamily: F.normal, fontSize: 13, color: C.text3 } as const;
  const passo = (rotulo: string, off: boolean, Icone: typeof Plus, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: '94%', maxWidth: 48, height: 42, borderRadius: 9, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}>
      <Icone size={15} color={C.text2} strokeWidth={2.3} />
    </TouchableOpacity>
  );
  return (
    <View style={{ gap: 12 }}>
      {!doModelo ? (
        <Opcoes rotulo="Começar de um modelo" opcoes={Object.keys(MODELOS_CILIOS)} marcada={o => mapaIgualAoModelo(m, o)} aoEscolher={o => aoMudar(mapaDoModelo(o))} />
      ) : m && modelo && MODELOS_CILIOS[modelo] && (mapaIgualAoModelo(m, modelo)
        ? <Text style={apoio}>Medidas do modelo {modelo}. Mude só o que for diferente nela.</Text>
        : <BotaoTexto texto={`Voltar às medidas do modelo ${modelo}`} icone={RotateCcw} onPress={() => aoMudar(mapaDoModelo(modelo))} />)}
      {m ? (
        <>
          {(m.iguais ? ['d'] as const : ['d', 'e'] as const).map(lado => (
            <View key={lado} style={{ gap: 4 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2, textAlign: 'center' }}>{m.iguais ? 'Os dois olhos' : NOME_DO_OLHO[lado]}</Text>
              <OlhoCilios mm={m[lado]} lado={lado} curvatura={curvatura} />
              <View style={{ flexDirection: 'row' }}>
                {ordemDoOlho(lado).map(i => (
                  <View key={i} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                    {passo(`Aumentar parte ${i + 1}`, m[lado][i] >= MM_MAX, Plus, () => aoMudar(ajustarMm(m, lado, i, 1)))}
                    <Text maxFontSizeMultiplier={1.2} accessibilityLabel={`Parte ${i + 1}: ${m[lado][i]} milímetros`} style={{ fontFamily: F.forte, fontSize: 18, color: C.text }}>{m[lado][i]}</Text>
                    {passo(`Diminuir parte ${i + 1}`, m[lado][i] <= MM_MIN, Minus, () => aoMudar(ajustarMm(m, lado, i, -1)))}
                  </View>
                ))}
              </View>
              <CantosDoOlho lado={lado} />
            </View>
          ))}
          <View style={{ alignSelf: 'center' }}><Marcar texto="Os dois olhos iguais" marcado={m.iguais} aoMudar={v => aoMudar(igualarOlhos(m, v))} /></View>
        </>
      ) : <Text style={apoio}>Escolha {doModelo ? 'o modelo acima' : 'um modelo'} para começar e ajuste os milímetros.</Text>}
    </View>
  );
}

function EditorDaMedida({ nome, valor, unidade, aoMudar }: { nome: string; valor: number | null; unidade?: string; aoMudar: (n: number | null) => void }) {
  const { C } = useTema();
  const [texto, setTexto] = useState(valor === null ? '' : String(valor).replace('.', ','));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, width: 150 }}>
      <CampoTexto flex={1} value={texto} keyboardType="decimal-pad" accessibilityLabel={nome}
        onChangeText={bruto => { const t = bruto.trim(); if (t && lerMedida(t) === null) return; setTexto(t); aoMudar(lerMedida(t)); }} />
      {!!unidade && <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text2 }}>{unidade}</Text>}
    </View>
  );
}

/** Um campo do modelo, com o controle do tipo dele. */
function CampoEditavel({ campo, campos, valores, mudar, foto }: {
  campo: CampoComDono; campos: CampoComDono[]; valores: Valores; mudar: (v: Valores) => void;
  foto: { local?: string; preparando: boolean; escolher: () => void };
}) {
  const { C } = useTema();
  const v = valorDe(campo, valores);
  const grava = (x: ValorObs | null) => mudar(comValor(valores, campo.id, x));
  let controle: ReactNode;
  switch (campo.tipo) {
    case 'opcao': case 'varias': {
      const atual = v === null ? [] : Array.isArray(v) ? (v as string[]) : [v as string];
      const ops = campo.ops ?? [];
      // Opção que saiu do modelo mas já foi anotada continua visível, para poder ser trocada.
      controle = <Opcoes rotulo={campo.nome} opcoes={[...ops, ...atual.filter(o => !ops.includes(o))]} marcada={o => atual.includes(o)} aoEscolher={o => mudar(escolherOpcao(valores, campo, o, campos))} />;
      break;
    }
    case 'tempo':
      controle = (
        <View style={{ gap: 9 }}>
          <Contador texto={v === null ? 'Sem tempo' : `${v} min`} menos="Menos 1 minuto" mais="Mais 1 minuto" semMenos={v === null} aoMudar={d => grava(ajustarTempo(v as number | null, d))} />
          <Opcoes rotulo={`${campo.nome} em minutos`} opcoes={['5', '8', '10', '12', '15', '20']} marcada={o => v === Number(o)} aoEscolher={o => grava(v === Number(o) ? null : Number(o))} />
        </View>
      );
      break;
    case 'medida': controle = <EditorDaMedida nome={campo.nome} valor={v as number | null} unidade={campo.un} aoMudar={grava} />; break;
    case 'formula': {
      // A marca vem como foi digitada: `valorDe` tira os espaços das pontas e atrapalharia quem escreve.
      const marca = (valores[campo.id] as Partial<Formula> | undefined)?.marca ?? '';
      controle = <EditorDaMistura nome={campo.nome} valor={{ marca, itens: (v as Formula | null)?.itens ?? [] }} aoMudar={grava} />;
      break;
    }
    case 'mapa': controle = <EditorDoMapa campo={campo} campos={campos} valores={valores} aoMudar={grava} />; break;
    case 'foto':
      controle = v ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}><FotoObs caminho={v as string} nome={campo.nome} local={foto.local} /><Botao texto="Tirar" icone={Trash2} onPress={() => grava(null)} /></View>
      ) : <View style={{ alignSelf: 'flex-start' }}><Botao texto={foto.preparando ? 'Abrindo...' : 'Escolher foto'} icone={Camera} disabled={foto.preparando} onPress={foto.escolher} /></View>;
      break;
    default:
      controle = <CampoTexto value={(valores[campo.id] as string | undefined) ?? ''} maxLength={500} multiline accessibilityLabel={campo.nome} onChangeText={grava} />;
  }
  return <Campo titulo={campo.nome} depois={campo.aviso && <View accessible accessibilityLabel="Sai no aviso"><Bell size={13} color={C.accent} strokeWidth={2.2} /></View>}>{controle}</Campo>;
}

const isoParaBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** O que está acontecendo, onde, de que lado, por quê, o que fazer e até quando. */
function FormAndamento({ inicial, categoria, aoVoltar, aoConfirmar }: {
  inicial: EmAndamento; categoria: string; aoVoltar: () => void; aoConfirmar: (x: EmAndamento) => void;
}) {
  const { C } = useTema();
  const [x, setX] = useState(inicial);
  const [data, setData] = useState(isoParaBR(inicial.ate));
  const [erro, setErro] = useState('');
  const hoje = hojeBRT();
  const ex = exemploEmAndamento(categoria);
  const por = (campo: Partial<EmAndamento>) => setX(a => ({ ...a, ...campo }));
  const prazos = [{ valor: '', rotulo: 'Sem prazo' }, ...[30, 60, 90].map(n => ({ valor: somarDias(hoje, n), rotulo: `${n} dias` }))];

  function confirmar() {
    const ate = data ? dataBRParaIso(data) : null;
    // Um prazo que já venceu pode continuar como estava; um novo precisa ser de hoje em diante.
    if (ate === '' || (ate && ate < hoje && ate !== inicial.ate)) { setErro('Escreva o prazo como dia/mês/ano, de hoje em diante.'); return; }
    aoConfirmar(arrumarAndamento({ ...x, ate }));
  }
  return (
    <View style={{ gap: 16, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border }}>
      <Campo titulo="O que está acontecendo">
        <Opcoes rotulo="O que está acontecendo" opcoes={SITUACOES} marcada={o => x.oque === o} aoEscolher={o => por({ oque: x.oque === o ? '' : o })} />
        <CampoTexto value={x.oque} maxLength={120} placeholder="Ou escreva do seu jeito" accessibilityLabel="O que está acontecendo" onChangeText={t => por({ oque: t })} />
      </Campo>
      <Campo titulo="Onde"><CampoTexto value={x.onde} maxLength={120} placeholder={ex.onde} accessibilityLabel="Onde" onChangeText={t => por({ onde: t })} /></Campo>
      <Campo titulo="Lado"><Opcoes rotulo="Lado" opcoes={LADOS} marcada={o => x.lado === o} aoEscolher={o => por({ lado: x.lado === o ? '' : o as EmAndamento['lado'] })} /></Campo>
      <Campo titulo="Motivo"><CampoTexto value={x.motivo} maxLength={300} placeholder="Por que está assim" accessibilityLabel="Motivo" onChangeText={t => por({ motivo: t })} /></Campo>
      <Campo titulo="O que fazer ou evitar"><CampoTexto value={x.cuidado} maxLength={300} placeholder={ex.cuidado} accessibilityLabel="O que fazer ou evitar" onChangeText={t => por({ cuidado: t })} /></Campo>
      <Campo titulo="Até quando">
        <Opcoes rotulo="Até quando" opcoes={prazos} marcada={o => (o ? dataBRParaIso(data) === o : !data)} aoEscolher={o => { setData(isoParaBR(o || null)); setErro(''); }} />
        <CampoTexto value={data} placeholder="DD/MM/AAAA" keyboardType="number-pad" accessibilityLabel="Data do prazo" onChangeText={t => { setData(mascararDataBR(t)); setErro(''); }} />
      </Campo>
      {!!erro && <Erro texto={erro} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao texto="Voltar" flex={1} onPress={aoVoltar} />
        <Botao texto="Pronto" flex={1} cheio disabled={!x.oque.trim()} onPress={confirmar} />
      </View>
    </View>
  );
}

function EditorObservacao({ cliente, item, aoFechar, aoSalvar }: AlvoObs & { aoFechar: () => void; aoSalvar: (texto: string) => void }) {
  const { C } = useTema();
  const { pode } = usePermissoes();
  const gestao = useAuthStore(s => s.isOwner || s.roleAtivo === 'gestor');
  const { empresaId, modelos, servicos } = useModelosObs();
  const atualizar = useAtualizarObs();
  const { servico, campos } = item;
  const [antes] = useState(() => (item.observacao ? { valores: item.observacao.valores, andamento: item.observacao.andamento } : null));
  const [valores, setValores] = useState<Valores>(antes?.valores ?? {});
  const [andamento, setAndamento] = useState<EmAndamento[]>(antes?.andamento ?? []);
  const [emEdicao, setEmEdicao] = useState<EmAndamento | null>(null);
  /** Fotos escolhidas agora: só vão para o armazenamento ao salvar. */
  const [fotos, setFotos] = useState<Record<string, FotoEscolhida>>({});
  const [preparando, setPreparando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const enviadas = useRef(new Set<string>());

  const rascunho = { valores: valoresParaGravar(campos, valores), andamento };
  const mudancas = mudancasParaGravar(campos, antes, rascunho);
  const mudou = mudancas.length > 0 || emEdicao !== null;
  const noAviso = linhasDaObservacao([{ ...item, observacao: { id: '', cliente_id: cliente.id, servico_id: servico.id, ...rascunho, atualizado_em: '', autor: null } }], hojeBRT());
  const usam = servicosQueUsam(modelos, servicos, servico.id);
  const chaveCat = categoriaDoServico(servico);
  const doServico = campos.filter(c => c.dono === 'servico'), daCategoria = campos.filter(c => c.dono === 'categoria');
  const nomeCategoria = (servico.personalizada?.nome ?? resolverCategoriaServico(servico.categoria, null, []).label).toLowerCase();
  const exemplo = exemploEmAndamento(chaveCat).exemplo;
  const dica = { fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 } as const;
  const titulo = { flex: 1, fontFamily: F.forte, fontSize: 16, color: C.text } as const;

  /** Sair com algo digitado pede confirmação. */
  function sair(destino: () => void) {
    if (salvando) return;
    if (!mudou) { destino(); return; }
    Alert.alert('Sair sem salvar?', 'O que você mudou nesta observação será perdido.', [
      { text: 'Continuar editando', style: 'cancel' },
      { text: 'Sair sem salvar', style: 'destructive', onPress: destino },
    ]);
  }

  async function escolherFoto(campo: CampoComDono) {
    if (!empresaId || preparando) return;
    setPreparando(campo.id); setErro('');
    try {
      const foto = await escolherFotoObs();
      if (!foto) return;
      const caminho = caminhoFotoObs(empresaId, cliente.id, novoUuid());
      setFotos(f => ({ ...f, [caminho]: foto }));
      setValores(v => comValor(v, campo.id, caminho));
    } catch {
      setErro('Não foi possível abrir esta foto. Tente outra.');
    } finally {
      setPreparando(null);
    }
  }

  async function salvar() {
    if (salvando) return;
    if (!mudancas.length) { aoFechar(); return; }
    setSalvando(true); setErro('');
    const fotosDe = (v: Valores) => campos.filter(c => c.tipo === 'foto').map(c => valorDe(c, v) as string | null).filter((p): p is string => !!p);
    try {
      for (const p of fotosDe(rascunho.valores)) {
        if (!fotos[p] || enviadas.current.has(p)) continue;
        await enviarFotoObs(p, fotos[p]);
        enviadas.current.add(p);
      }
      await salvarObservacao(supabase, { clienteId: cliente.id, servicoId: servico.id, rascunho, mudancas, base: item.observacao?.atualizado_em ?? null });
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
      return;
    }
    // A gravação já valeu: apagar foto antiga e atualizar as telas não pode virar erro aqui.
    const ficaram = new Set(fotosDe(rascunho.valores));
    void apagarFotosObs([...fotosDe(antes?.valores ?? {}), ...enviadas.current].filter(p => !ficaram.has(p)));
    await atualizar.observacoes().catch(() => {});
    aoSalvar(`Observação de ${primeiroNome(cliente.nome)} salva para os próximos horários.`);
  }

  const secao = (nome: string, lista: CampoComDono[]) => lista.length > 0 && (
    <View style={{ gap: 18, paddingTop: 18, borderTopWidth: 1, borderTopColor: C.border }}>
      <Text accessibilityRole="header" style={{ ...titulo, flex: undefined }}>{nome}</Text>
      {lista.map(c => (
        <CampoEditavel key={c.id} campo={c} campos={campos} valores={valores} mudar={setValores}
          foto={{ local: fotos[valores[c.id] as string]?.uri, preparando: preparando === c.id, escolher: () => void escolherFoto(c) }} />
      ))}
    </View>
  );

  return (
    <Folha titulo={servico.nome} aoFechar={() => sair(aoFechar)}
      apoio={`${cliente.nome}${usam.length ? `. Vale também para ${usam.map(u => u.nome.toLowerCase()).join(' e ')}` : ''}`}
      pe={
        <>
          <View>
            <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{noAviso.length ? 'No aviso antes do horário' : 'Preencha um campo com sino para ele sair no aviso'}</Text>
            {noAviso.length > 0 && <Text numberOfLines={2} style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2 }}>{noAviso.map(l => l.texto).join('. ')}</Text>}
          </View>
          {!!erro && <Erro texto={erro} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Botao texto="Cancelar" flex={1} disabled={salvando} onPress={() => sair(aoFechar)} />
            <Botao texto={salvando ? 'Salvando...' : 'Salvar'} flex={1} cheio disabled={salvando || !!emEdicao || !!preparando} onPress={() => void salvar()} />
          </View>
        </>
      }>
      <View style={{ gap: 12 }}>
        <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text accessibilityRole="header" style={titulo}>Em andamento</Text>
          {!emEdicao && <BotaoTexto texto="Adicionar" icone={Plus} onPress={() => setEmEdicao({ id: `g${novoUuid().slice(0, 8)}`, oque: '', onde: '', lado: '', motivo: '', cuidado: '', desde: hojeBRT(), ate: null })} />}
        </View>
        {andamento.filter(x => x.id !== emEdicao?.id).map(x => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, minWidth: 0 }}><AndamentoVer x={x} /></View>
            <View>
              <BotaoIcone icone={Pencil} rotulo={`Editar ${x.oque}`} disabled={!!emEdicao} onPress={() => setEmEdicao(x)} />
              <BotaoIcone icone={Trash2} rotulo={`Remover ${x.oque}`} disabled={!!emEdicao} onPress={() => setAndamento(l => l.filter(i => i.id !== x.id))} />
            </View>
          </View>
        ))}
        {emEdicao && (
          <FormAndamento key={emEdicao.id} inicial={emEdicao} categoria={chaveCat} aoVoltar={() => setEmEdicao(null)}
            aoConfirmar={x => { setAndamento(l => (l.some(i => i.id === x.id) ? l.map(i => (i.id === x.id ? x : i)) : [...l, x])); setEmEdicao(null); }} />
        )}
        {!andamento.length && !emEdicao && <Text style={dica}>Algo por um tempo, com lado, motivo e prazo.{exemplo && ` Exemplo: ${exemplo}.`}</Text>}
      </View>
      {secao(servico.nome, doServico)}
      {secao(`Todo serviço de ${nomeCategoria}`, daCategoria)}
      {!campos.length && <Text style={dica}>Este serviço ainda não tem campos.</Text>}
      {gestao && pode('servicos.gerenciar') && (
        <BotaoTexto texto="Mudar os campos deste serviço" icone={ListChecks}
          onPress={() => sair(() => { aoFechar(); router.push(`/(empresa)/observacoes-servicos?servico=${servico.id}` as never); })} />
      )}
    </Folha>
  );
}
