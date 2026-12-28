/**
 * @file PacoteForm.tsx
 * Cadastro e edição de pacote do app (novo-pacote.tsx e editar-pacote/[id].tsx), com as mesmas regras do web:
 * - tipo "Com sessões" ou "Combo" (`controla_sessoes`);
 * - serviços, cada um com quantidade ou ∞ (ilimitado; combo sempre com quantidade);
 * - preço; validade em dias livres ou "Sem validade" (a tela sempre envia o valor explícito:
 *   editar um pacote sem validade mantém sem validade);
 * - composição sincronizada por diferença (upsert pela chave (pacote_id, servico_id) e só depois o
 *   delete do que saiu, os dois com `.select` e linhas conferidas);
 * - pacote já vendido: tipo, serviços e quantidades travados. Se a contagem de "já vendido" der erro,
 *   a composição também fica travada até recarregar (nunca é tratada como "não vendido").
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AlertCircle, Lock, Plus, Power, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { rotuloValidade, validarPacote, MSG_VENDIDO_NAO_CONFERIDO } from '@shared/pacotes';
import { sincronizarServicosPacote } from '@shared/pacotes-consultas';
import { precoAvulso } from '@shared/pacotes-cartao';
import { useTema } from '@/lib/tema';
import { Alternar, AvisoTela, Entrada, Grupo, TelaFormulario } from '@/components/Formulario';
import { Botao, BotaoIcone, BotaoTexto, Contador, Erro, F, ListaEmFolha, Nota, Opcoes, Selo } from '@/components/Pecas';
import { SmoothTabs } from '@/components/SmoothTabs';
import { parseValorBR } from '@shared/comanda-fechamento';


/** Atalhos de validade (dias); qualquer número inteiro positivo vale. */
const ATALHOS_VALIDADE = [30, 90, 180, 365];

/** Aviso quando a contagem de vendas falhou (composição travada até recarregar). Texto único (shared). */
export const MSG_VENDIDO_ERRO = MSG_VENDIDO_NAO_CONFERIDO;

/** Serviço dentro do pacote na tela. `quantidade` null = sessões ilimitadas. */
type Item = { servico_id: string; nome: string; quantidade: number | null };
type ServicoOpcao = { id: string; nome: string; preco: number };

export function PacoteForm({ pacoteId }: { pacoteId?: string }) {
  const { C } = useTema();
  const empresaId = useAuthStore(s => s.empresaAtiva?.id ?? null);
  const qc = useQueryClient();
  const editando = !!pacoteId;

  const [idAtual, setIdAtual] = useState<string | null>(pacoteId ?? null);
  const [nome, setNome] = useState('');
  const [preco, setPreco] = useState('');
  const [semValidade, setSemValidade] = useState(false);
  const [validade, setValidade] = useState('90');
  const [controlaSessoes, setControlaSessoes] = useState(true);
  const [itens, setItens] = useState<Item[]>([]);
  /** Serviços gravados no banco (para a sincronização por diferença). */
  const [originais, setOriginais] = useState<string[]>([]);
  const [servicos, setServicos] = useState<ServicoOpcao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [jaVendido, setJaVendido] = useState(false);
  const [erroVendido, setErroVendido] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);
  const [ativo, setAtivo] = useState(true);
  const reqRef = useRef(0);


  // Tipo, serviços e quantidades travados: pacote já vendido, ou não deu para conferir.
  const composicaoTravada = jaVendido || !!erroVendido;

  const carregar = useCallback(async () => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    setCarregando(true); setErroCarga(null); setErroVendido(null);
    try {
      const listaServicos = await buscarTodasOuLancar<ServicoOpcao>((de, ate) => supabase.from('servicos')
        .select('id, nome, preco').eq('empresa_id', empresaId).eq('ativo', true)
        .order('nome').order('id').range(de, ate));
      if (req !== reqRef.current) return;
      setServicos(listaServicos.map(s => ({ ...s, preco: Number(s.preco ?? 0) })));

      if (pacoteId) {
        const { data, error } = await supabase.from('pacotes')
          .select('id, nome, preco, ativo, validade_dias, controla_sessoes, servicos:pacote_servicos(servico_id, quantidade, servico:servicos(nome))')
          .eq('id', pacoteId).eq('empresa_id', empresaId).maybeSingle();
        if (req !== reqRef.current) return;
        if (error) throw error;
        if (!data) { setErroCarga('Pacote não encontrado.'); return; }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = data as any;
        setNome(p.nome ?? '');
        setAtivo(p.ativo !== false);
        setPreco(Number(p.preco ?? 0).toFixed(2).replace('.', ','));
        setSemValidade(p.validade_dias == null);
        setValidade(p.validade_dias != null ? String(p.validade_dias) : '');
        setControlaSessoes(p.controla_sessoes ?? true);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lista: Item[] = (p.servicos ?? []).map((s: any) => ({
          servico_id: s.servico_id, nome: s.servico?.nome ?? 'Serviço', quantidade: s.quantidade ?? null,
        }));
        setItens(lista);
        setOriginais(lista.map(i => i.servico_id));

        // Já foi vendido a alguma cliente? Trava a composição. Erro na contagem também trava.
        const { count, error: eCount } = await supabase.from('pacote_clientes')
          .select('id', { count: 'exact', head: true })
          .eq('pacote_id', pacoteId).eq('empresa_id', empresaId);
        if (req !== reqRef.current) return;
        if (eCount) { setErroVendido(MSG_VENDIDO_ERRO); setJaVendido(false); }
        else setJaVendido((count ?? 0) > 0);
      }
    } catch (e) {
      if (req !== reqRef.current) return;
      setErroCarga(mensagemErroBanco(e as { code?: string; message?: string }, 'carregar o pacote'));
    } finally {
      if (req === reqRef.current) setCarregando(false);
    }
  }, [empresaId, pacoteId]);

  useEffect(() => { carregar(); }, [carregar]);


  function adicionarServico(id: string) {
    const s = servicos.find(x => x.id === id);
    setEscolhendo(false);
    if (!s || composicaoTravada || itens.some(i => i.servico_id === s.id)) return;
    setItens(prev => [...prev, { servico_id: s.id, nome: s.nome, quantidade: 1 }]);
  }
  function mudarQtd(id: string, delta: number) {
    if (composicaoTravada) return;
    setItens(prev => prev.map(i => i.servico_id === id ? { ...i, quantidade: Math.max(1, (i.quantidade ?? 1) + delta) } : i));
  }
  function alternarIlimitado(id: string) {
    if (composicaoTravada) return;
    setItens(prev => prev.map(i => i.servico_id === id ? { ...i, quantidade: i.quantidade == null ? 1 : null } : i));
  }
  function remover(id: string) {
    if (composicaoTravada) return;
    setItens(prev => prev.filter(i => i.servico_id !== id));
  }

  function invalidar() {
    qc.invalidateQueries({ queryKey: ['pacotes'] });
    qc.invalidateQueries({ queryKey: ['pacotes-vendidos'] });
  }

  /** Composição por diferença (regra única de shared: upsert do que fica, depois o delete do que saiu). */
  async function sincronizarComposicao(id: string): Promise<string | null> {
    // Combo não tem sessão ilimitada: grava quantidade concreta.
    const gravar = itens.map(i => ({ servico_id: i.servico_id, quantidade: controlaSessoes ? i.quantidade : (i.quantidade ?? 1) }));
    const falha = await sincronizarServicosPacote(supabase, id, originais, gravar);
    if (!falha) setOriginais(gravar.map(i => i.servico_id));
    return falha;
  }

  async function salvar() {
    if (!empresaId || salvando || carregando || erroCarga) return;
    const v = validarPacote({ nome, precoTxt: preco, validadeTxt: validade, semValidade, qtdServicos: itens.length, composicaoTravada });
    if (v.erro !== null) { setErro(v.erro); return; }
    setErro(''); setSalvando(true);
    const precoN = v.preco;
    // Sempre explícita: null = sem validade (o default da coluna nunca é usado pela tela).
    const validadeN = v.validadeDias;

    let id = idAtual;
    if (id) {
      const dados = composicaoTravada
        ? { nome: nome.trim(), preco: precoN, validade_dias: validadeN }
        : { nome: nome.trim(), preco: precoN, validade_dias: validadeN, controla_sessoes: controlaSessoes };
      const { data: salvos, error } = await supabase.from('pacotes').update(dados)
        .eq('id', id).eq('empresa_id', empresaId).select('id');
      if (error || !salvos || salvos.length === 0) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'salvar o pacote'));
        return;
      }
    } else {
      const { data: criado, error } = await supabase.from('pacotes').insert({
        empresa_id: empresaId, nome: nome.trim(), preco: precoN, validade_dias: validadeN,
        controla_sessoes: controlaSessoes, ativo: true,
      }).select('id').single();
      if (error || !criado) {
        setSalvando(false);
        setErro(mensagemErroBanco(error ?? { code: '42501' }, 'criar o pacote'));
        return;
      }
      id = (criado as { id: string }).id;
      // Nova tentativa depois de falhar nos serviços atualiza este pacote (não cria outro).
      setIdAtual(id);
    }

    const errComp = composicaoTravada ? null : await sincronizarComposicao(id);
    setSalvando(false);
    invalidar();
    if (errComp) {
      setErro(`${idAtual || editando ? 'Pacote salvo' : 'Pacote criado'}, mas os serviços não: ${errComp}`);
      return;
    }
    Alert.alert(editando ? 'Pacote atualizado!' : 'Pacote criado!', nome.trim(), [{ text: 'OK', onPress: () => router.back() }]);
  }

  function desativar() {
    if (!idAtual || !empresaId) return;
    Alert.alert(
      'Desativar pacote',
      `"${nome}" não aparecerá para novas vendas, mas o histórico fica intacto.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desativar', style: 'destructive',
          onPress: async () => {
            const { data: alterados, error } = await supabase.from('pacotes').update({ ativo: false })
              .eq('id', idAtual).eq('empresa_id', empresaId).select('id');
            if (error || !alterados || alterados.length === 0) {
              Alert.alert('Não foi possível desativar', mensagemErroBanco(error ?? { code: '42501' }, 'desativar o pacote'));
              return;
            }
            invalidar();
            router.back();
          },
        },
      ],
    );
  }

  const titulo = editando ? 'Editar pacote' : 'Novo pacote';
  const voltar = () => router.back();
  if (carregando) return <TelaFormulario rotulo="Pacotes" titulo={titulo} voltar={voltar} carregando />;
  if (erroCarga) return <AvisoTela titulo={titulo} icone={AlertCircle} texto={erroCarga} voltar={voltar} tentar={carregar} />;

  const precoAtual = parseValorBR(preco);
  // Combo grava sempre quantidade concreta, mesmo que o serviço estivesse como uso livre.
  const avulso = precoAvulso({ servicos: itens.map(i => ({ servico_id: i.servico_id, quantidade: controlaSessoes ? i.quantidade : (i.quantidade ?? 1) })) }, servicos);
  const economia = avulso === null ? 0 : avulso - precoAtual;
  const apoio = { fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 } as const;

  return (
    <TelaFormulario rotulo="Pacotes" titulo={titulo} apoio={editando ? nome : undefined} voltar={voltar}
      antesDoBotao={erro ? <Erro texto={erro} /> : undefined}
      acao={{ texto: editando ? 'Salvar alterações' : 'Criar pacote', onPress: salvar, carregando: salvando }}>
      <Grupo>
        <Entrada titulo="Nome do pacote" obrigatorio value={nome} onChangeText={setNome} placeholder="Ex.: Manicure do mês" autoCapitalize="sentences" />
      </Grupo>

      {jaVendido && <Nota tom="ambar" icone={Lock} texto="Pacote já vendido — o tipo, os serviços e as quantidades não podem ser alterados." />}
      {erroVendido && <Nota tom="rosa" icone={AlertCircle} texto={erroVendido}><Botao texto="Recarregar" onPress={carregar} /></Nota>}

      <Grupo titulo="Tipo de pacote">
        <View pointerEvents={composicaoTravada ? 'none' : 'auto'} accessibilityState={{ disabled: composicaoTravada }} style={{ opacity: composicaoTravada ? 0.55 : 1 }}>
          <SmoothTabs variant="segmented" active={controlaSessoes ? 'sessoes' : 'combo'} onChange={v => { if (!composicaoTravada) setControlaSessoes(v === 'sessoes'); }}
            tabs={[{ key: 'sessoes', label: 'Com sessões' }, { key: 'combo', label: 'Combo' }]} />
        </View>
        <Text style={apoio}>
          {controlaSessoes
            ? 'Conta as sessões que faltam a cada atendimento. Ex.: 10 sessões de manicure.'
            : 'Junta serviços para um mesmo atendimento, sem contar sessões. Ex.: spa dos lábios, design e buço.'}
        </Text>
      </Grupo>

      <Grupo titulo="Serviços incluídos *">
        {itens.length === 0
          ? <Text style={apoio}>Nenhum serviço adicionado.</Text>
          : (
            <View style={{ marginTop: -8 }}>
              {itens.map((item, i) => {
                const livre = controlaSessoes && item.quantidade == null;
                const qtd = item.quantidade ?? 1;
                const unidade = !controlaSessoes ? `${qtd}×` : `${qtd} ${qtd === 1 ? 'sessão' : 'sessões'}`;
                return (
                  <View key={item.servico_id} style={{ gap: 6, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
                      <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{item.nome}</Text>
                      {composicaoTravada
                        ? livre ? <Selo texto="Uso livre" tom="marca" /> : <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text2 }}>{unidade}</Text>
                        : <BotaoIcone icone={X} rotulo={`Remover ${item.nome}`} onPress={() => remover(item.servico_id)} />}
                    </View>
                    {!composicaoTravada && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                        {!livre && <Contador texto={unidade} menos={`Diminuir ${item.nome}`} mais={`Aumentar ${item.nome}`} semMenos={qtd <= 1} aoMudar={d => mudarQtd(item.servico_id, d)} />}
                        {controlaSessoes && <Opcoes rotulo={`Uso livre de ${item.nome}`} opcoes={[{ valor: 'livre', rotulo: '∞ Uso livre' }]} marcada={() => livre} aoEscolher={() => alternarIlimitado(item.servico_id)} />}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        {!composicaoTravada && (servicos.length === 0
          ? <Text style={apoio}>Nenhum serviço ativo cadastrado.</Text>
          : <BotaoTexto icone={Plus} texto="Adicionar serviço" onPress={() => setEscolhendo(true)} />)}
      </Grupo>

      <Grupo>
        <Entrada titulo="Preço do pacote (R$)" obrigatorio value={preco} onChangeText={setPreco} placeholder="0,00" keyboardType="decimal-pad"
          apoio={avulso === null || !(precoAtual > 0) ? undefined
            : economia >= 0.01 ? `Avulso sai por ${formatarMoeda(avulso)}. A cliente economiza ${formatarMoeda(economia)}.`
              : `Avulso sai por ${formatarMoeda(avulso)}: o pacote não está mais barato.`} />
      </Grupo>

      <Grupo titulo="Validade">
        <Alternar titulo="Sem validade" apoio="Vale enquanto houver sessões." valor={semValidade} aoMudar={setSemValidade} />
        {!semValidade && (
          <>
            <Entrada titulo="Dias a partir da venda" value={validade} onChangeText={v => setValidade(v.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad" placeholder="Ex.: 90" accessibilityLabel="Validade em dias" apoio={rotuloValidade(Number(validade) || null)} />
            <Opcoes rotulo="Validades mais usadas" marcada={d => validade === d} aoEscolher={setValidade}
              opcoes={ATALHOS_VALIDADE.map(d => ({ valor: String(d), rotulo: d === 365 ? '1 ano' : `${d} dias` }))} />
          </>
        )}
      </Grupo>

      {editando && ativo && <Botao icone={Power} texto="Desativar pacote" onPress={desativar} disabled={salvando} />}

      {escolhendo && (
        <ListaEmFolha titulo="Adicionar serviço" busca="Buscar serviço" aoFechar={() => setEscolhendo(false)} aoEscolher={adicionarServico}
          itens={servicos.filter(s => !itens.some(i => i.servico_id === s.id)).map(s => ({ chave: s.id, rotulo: s.nome, valor: formatarMoeda(s.preco) }))} />
      )}
    </TelaFormulario>
  );
}
