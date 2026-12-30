/**
 * @file VenderPacoteSheet.tsx
 * Venda única de pacote no app (tela Pacotes e, na Task 7, Agenda). Mesma regra do web:
 * - cliente (pré-selecionada ou escolhida na lista paginada), pacote, quantidade, valor e desconto %/R$;
 * - "Cobrar agora": o bloco de pagamento da Venda avulsa (PagamentosEditor: maquininha, bandeira,
 *   parcelas e taxa da configuração de cartões) — grava venda, pacotes e pagamentos numa transação;
 * - "Cobrar na comanda": grava o pacote "a cobrar" (nada entra no faturamento até fechar a comanda).
 * Grava por `venderPacote` (função `vender_pacote`, migration 096). A chave `vendaId` é gerada uma vez
 * por abertura e reaproveitada na nova tentativa (a repetição não duplica). Depois de "sem resposta" o
 * formulário trava até tentar de novo com a MESMA venda.
 *
 * Sem a 096 (`SemMigration096`): "Cobrar na comanda" fica escondido e "Cobrar agora" usa o caminho
 * antigo (`venderSem096`), gravando também `vendas` e `pagamentos` (o pacote nunca fica sem receita).
 * Contrato: docs/superpowers/notes/2026-10-23-contrato-pacotes.md.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { AlertCircle, CalendarClock, Plus, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';

import { BarraBusca } from '@/components/BarraBusca';
import { Gaveta } from '@/components/Gaveta';
import { Botao, BotaoIcone, BotaoTexto, Campo, CampoEscolha, CampoTexto, Contador, F, Linha, ListaEmFolha, Nota, Painel, Retrato } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SmoothTabs } from '@/components/SmoothTabs';
import { supabase } from '@/lib/supabase';
import { usePermissoes } from '@/lib/permissions';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import PagamentosEditor, { type SplitEditavel } from '@/components/comanda/PagamentosEditor';
import {
  calcularDesconto, resumoComanda, parseValorBR, montarPagamentos, type ModoDesconto,
} from '@shared/comanda-fechamento';
import { configIndisponivel, AVISO_CARTOES_SEM_TAXA, type ConfigCartoes } from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import {
  venderPacote, venderPacoteSem096, ErroPacote, SemMigration096, assinaturaVendaPacote, chaveVendaPacote,
  motivoBloqueioVendaPacote, MSG_COMANDA_INDISPONIVEL, TEXTO_COBRANCA, type TentativaVendaPacote,
  type ResultadoVendaPacote, valorPacoteEditavel, DICA_VALOR_PACOTE_CATALOGO, textoBotaoVenderPacote,
} from '@shared/pacotes-venda';
import { dataValidade, subtotalVendaPacote } from '@shared/pacotes';
import { tem096 as detectar096, type PacoteCatalogo } from '@shared/pacotes-consultas';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, rotuloDataBR } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { useTema } from '@/lib/tema';


export type CobrancaPacote = 'agora' | 'comanda';

/** O que a venda gravou (tipo único de web e app, em shared). */
export type { ResultadoVendaPacote };

export type VenderPacoteSheetProps = {
  visible: boolean;
  empresaId: string;
  /** Catálogo; só os pacotes ativos são oferecidos. */
  pacotes: PacoteCatalogo[];
  /** Pacote já escolhido (ex.: "Vender" no card do catálogo). */
  pacoteId?: string | null;
  /** Cliente já escolhida (ex.: na Agenda): a escolha fica travada nela. */
  cliente?: { id: string; nome: string } | null;
  /** Cobrança marcada ao abrir: Pacotes abre em "agora", a Agenda em "comanda". */
  padraoCobranca: 'agora' | 'comanda';
  onClose: () => void;
  onVendido: (r: ResultadoVendaPacote) => void;
};

type Cliente = { id: string; nome: string; telefone: string | null };

/** Mensagem do erro de qualquer etapa. */
const msgErro = (e: unknown, acao: string) =>
  e instanceof Error && e.message && !(e as { code?: string }).code ? e.message : mensagemErroBanco(e as { code?: string; message?: string }, acao);

/** Gaveta de venda de pacote. Monta só quando aberta: cada abertura começa do zero (e com chave nova). */
export function VenderPacoteSheet(props: VenderPacoteSheetProps) {
  return props.visible ? <ConteudoVenda {...props} /> : null;
}

function ConteudoVenda({ empresaId, pacotes, pacoteId, cliente, padraoCobranca, onClose, onVendido }: VenderPacoteSheetProps) {
  const { C } = useTema();
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  // Desconto e Cortesia: mesma regra da comanda e da venda avulsa (comanda.desconto).
  const podeDesconto = pode('comanda.desconto');
  // Valor diferente do preço do catálogo é desconto: só editável com comanda.desconto (o banco confere).
  const valorEditavel = valorPacoteEditavel(podeDesconto);

  // Chave da venda: uma por abertura; a nova tentativa da MESMA venda reaproveita (regra de shared:
  // venda mudada depois de um erro definitivo ganha chave nova).
  const [chaveAbertura] = useState(() => novoUuid());
  const [tentativa, setTentativa] = useState<TentativaVendaPacote | null>(null);

  const ativos = useMemo(() => pacotes.filter(p => p.ativo), [pacotes]);
  const [pacoteSel, setPacoteSel] = useState<string>(pacoteId ?? (ativos.length === 1 ? ativos[0].id : ''));
  const pacote = ativos.find(p => p.id === pacoteSel) ?? null;

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [erroClientes, setErroClientes] = useState<string | null>(null);
  const [clienteId, setClienteId] = useState(cliente?.id ?? '');
  const [buscaCliente, setBuscaCliente] = useState('');

  const [quantidade, setQuantidade] = useState(1);
  const [valorTxt, setValorTxt] = useState('');
  const [descontoTxt, setDescontoTxt] = useState('');
  const [descontoModo, setDescontoModo] = useState<ModoDesconto>('percentual');
  const [descontoAberto, setDescontoAberto] = useState(false);
  const [escolhendoPacote, setEscolhendoPacote] = useState(false);
  const [cobranca, setCobranca] = useState<CobrancaPacote>(padraoCobranca);
  const [splits, setSplits] = useState<SplitEditavel[]>([]);
  const [config, setConfig] = useState<ConfigCartoes>(() => configIndisponivel());
  /** Taxas dos cartões carregadas (ou a falha já avisada): "Cobrar agora" espera, nunca inventa taxa. */
  const [configPronta, setConfigPronta] = useState(false);
  /** A 096 existe? false = não ("Cobrar na comanda" escondido); null = não deu para saber (a venda decide). */
  const [tem096, setTem096] = useState<boolean | null>(null);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  /** A última tentativa ficou sem resposta: o formulário trava e só a MESMA venda é repetida. */
  const [semResposta, setSemResposta] = useState(false);
  const gravandoRef = useRef(false);

  // Valor unitário começa no preço do pacote escolhido
  useEffect(() => { if (pacote) setValorTxt(pacote.preco.toFixed(2).replace('.', ',')); }, [pacote?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let vivo = true;
    // Confere a 096 só lendo a coluna nova (nada é gravado). Mesma regra do web.
    detectar096(supabase).then(r => {
      if (!vivo) return;
      setTem096(r);
      if (r === false) setCobranca('agora');
    });
    carregarConfigCartoes(supabase, empresaId).then(
      c => { if (vivo) { setConfig(c); setConfigPronta(true); } },
      (e: unknown) => {
        if (!vivo) return;
        setConfigPronta(true);
        Alert.alert('Cartões', `${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}`);
      },
    );
    if (!cliente) {
      buscarTodasOuLancar<Cliente>((de, ate) => supabase.from('clientes')
        .select('id, nome, telefone').eq('empresa_id', empresaId).eq('ativo', true)
        .order('nome').order('id').range(de, ate)).then(
        lista => { if (vivo) setClientes(lista); },
        (e: unknown) => { if (vivo) setErroClientes(mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as clientes')); },
      );
    }
    return () => { vivo = false; };
  }, [empresaId, cliente]);

  const clienteSel = cliente ?? clientes.find(c => c.id === clienteId) ?? null;
  const clientesFiltrados = useMemo(() => {
    const q = buscaCliente.trim().toLowerCase();
    if (!q) return [];
    const dig = q.replace(/\D/g, '');
    return clientes.filter(c => c.nome.toLowerCase().includes(q) || (!!dig && (c.telefone ?? '').replace(/\D/g, '').includes(dig))).slice(0, 6);
  }, [clientes, buscaCliente]);

  // Totais (mesma regra da comanda e da venda avulsa)
  const valorUnit = parseValorBR(valorTxt);
  const subtotal = subtotalVendaPacote(valorUnit, quantidade);
  const { valor: desconto, erro: erroDesconto } = calcularDesconto(subtotal, podeDesconto ? parseValorBR(descontoTxt) : 0, descontoModo);
  const splitsNum = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({
    subtotal, desconto, erroDesconto, descontoReserva: 0, splits: cobranca === 'agora' ? splitsNum : [],
  });
  const motivoBloqueio = motivoBloqueioVendaPacote({
    temPacote: !!pacote, temCliente: !!clienteSel, quantidade, valorTxt, valorUnit, erroDesconto, cobranca,
    resumo: { podeFechar: resumo.podeFechar, motivo: resumo.motivo }, configPronta,
    precoCatalogo: pacote?.preco ?? null, podeDesconto,
  });
  const pronto = !motivoBloqueio;

  async function confirmar() {
    if (gravandoRef.current) return;
    if (motivoBloqueio || !pacote || !clienteSel) { setErro(motivoBloqueio ?? ''); return; }
    const pagamentos = cobranca === 'agora'
      ? montarPagamentos(splitsNum, { empresaId, config, total: resumo.total })
      : [];
    const entrada = { empresaId, clienteId: clienteSel.id, pacoteId: pacote.id, quantidade, valorUnit, desconto, cobranca, pagamentos };
    const assinatura = assinaturaVendaPacote(entrada);
    // Depois de "sem resposta" o formulário fica travado: a assinatura é a mesma e a chave também.
    const vendaId = chaveVendaPacote(tentativa, chaveAbertura, assinatura);
    if (!vendaId) return;
    gravandoRef.current = true;
    setSalvando(true); setErro('');
    try {
      let pacoteClienteId: string | null = vendaId; // na 096 o 1º pacote_clientes recebe id = venda_id
      let aviso: string | null = null;
      try {
        await venderPacote(supabase, { ...entrada, vendaId });
      } catch (e) {
        if (!(e instanceof SemMigration096)) throw e;
        setTem096(false);
        if (cobranca === 'comanda') {
          setCobranca('agora');
          throw new ErroPacote(MSG_COMANDA_INDISPONIVEL);
        }
        const r = await venderPacoteSem096(supabase, {
          vendaId, empresaId, clienteId: clienteSel.id, pacote: { id: pacote.id, validade_dias: pacote.validade_dias },
          quantidade, valorUnit, desconto, splits: splitsNum, config,
        });
        pacoteClienteId = r.pacoteClienteId;
        aviso = r.aviso;
      }
      setTentativa(null);
      invalidarFinanceiro(qc);
      qc.invalidateQueries({ queryKey: ['pacotes-vendidos'] });
      if (aviso) Alert.alert('Venda do pacote', aviso);
      onVendido({ vendaId, pacoteClienteId, cobranca, quantidade, clienteId: clienteSel.id, pacoteId: pacote.id, aviso });
    } catch (e) {
      if (e instanceof ErroPacote) setTentativa({ chave: vendaId, assinatura, semResposta: e.semResposta });
      if (e instanceof ErroPacote && e.semResposta) {
        setSemResposta(true);
        setErro(`${e.message} Toque em "Tentar de novo": a mesma venda não é registrada duas vezes.`);
      } else {
        setErro(msgErro(e, 'vender o pacote'));
      }
    } finally {
      gravandoRef.current = false;
      setSalvando(false);
    }
  }

  const travado = semResposta || salvando;
  const hoje = hojeBRT();
  const validadePrevia = pacote ? dataValidade(pacote.validade_dias, hoje) : null;

  const conta = (rotulo: string, valor: string, cor: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text3 }}>{rotulo}</Text>
      <SecretText style={{ fontFamily: F.semi, fontSize: 13.5, color: cor }}>{valor}</SecretText>
    </View>
  );

  return (
    <Gaveta titulo="Vender pacote" apoio={pacote ? `${pacote.nome}, ${formatarMoeda(pacote.preco)}` : undefined} aoFechar={() => { if (!salvando) onClose(); }}
      pe={
        <>
          {!erro && !salvando && motivoBloqueio
            ? <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.amberTexto, textAlign: 'center' }}>{motivoBloqueio}</Text>
            : null}
          {desconto > 0 && (
            <View style={{ gap: 3 }}>
              {conta('Subtotal', formatarMoeda(subtotal), C.text)}
              {conta('Desconto', `− ${formatarMoeda(desconto)}`, C.greenTexto)}
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flexShrink: 1 }}>
              <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text3 }}>Total</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.forte, fontSize: 21, letterSpacing: -0.4, color: C.text }}>{formatarMoeda(resumo.total)}</SecretText>
            </View>
            <Botao cheio flex={1} onPress={confirmar} disabled={salvando || !pronto}
              texto={salvando ? 'Salvando…' : semResposta ? 'Tentar de novo' : textoBotaoVenderPacote(cobranca, resumo.total)} />
          </View>
        </>
      }>
      <View pointerEvents={travado ? 'none' : 'auto'} style={{ gap: 18, opacity: semResposta ? 0.6 : 1 }}>
        {!pacoteId && (
          <Campo titulo="Pacote">
            {ativos.length === 0
              ? <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Nenhum pacote ativo no catálogo.</Text>
              : <CampoEscolha rotulo="Escolher pacote" vazio="Escolher pacote" valor={pacote?.nome} onPress={() => setEscolhendoPacote(true)} />}
          </Campo>
        )}

        <Campo titulo="Cliente">
          {clienteSel ? (
            <Painel>
              <Linha primeira antes={<Retrato nome={clienteSel.nome} />} titulo={clienteSel.nome}
                depois={cliente ? undefined : <BotaoIcone icone={X} rotulo="Trocar a cliente" onPress={() => setClienteId('')} />} />
            </Painel>
          ) : erroClientes ? (
            <Nota tom="rosa" icone={AlertCircle} texto={erroClientes} />
          ) : (
            <>
              <BarraBusca valor={buscaCliente} onChange={setBuscaCliente} placeholder="Nome ou telefone" />
              {clientesFiltrados.length > 0 && (
                <Painel>
                  {clientesFiltrados.map((c, i) => (
                    <Linha key={c.id} primeira={i === 0} antes={<Retrato nome={c.nome} />} titulo={c.nome} apoio={c.telefone ?? undefined}
                      onPress={() => { setClienteId(c.id); setBuscaCliente(''); }} />
                  ))}
                </Painel>
              )}
              {!!buscaCliente.trim() && clientes.length > 0 && clientesFiltrados.length === 0 && (
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Nenhuma cliente encontrada.</Text>
              )}
            </>
          )}
        </Campo>

        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Campo titulo="Quantidade">
            <Contador texto={String(quantidade)} menos="Diminuir quantidade" mais="Aumentar quantidade" semMenos={quantidade <= 1}
              aoMudar={d => setQuantidade(q => Math.min(100, Math.max(1, q + d)))} />
          </Campo>
          <View style={{ flex: 1 }}>
            <Campo titulo="Valor de cada (R$)">
              <CampoTexto value={valorTxt} onChangeText={setValorTxt} editable={valorEditavel} accessibilityHint={valorEditavel ? undefined : DICA_VALOR_PACOTE_CATALOGO}
                keyboardType="decimal-pad" placeholder="0,00" accessibilityLabel="Valor do pacote" />
            </Campo>
          </View>
        </View>

        {podeDesconto && (descontoAberto || descontoTxt ? (
          <Campo titulo="Desconto">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {/* Trocar o modo limpa o valor para não reinterpretar o número */}
              <SmoothTabs variant="segmented" style={{ width: 116 }} active={descontoModo} tabs={[{ key: 'percentual', label: '%' }, { key: 'valor', label: 'R$' }]}
                onChange={m => { if (m !== descontoModo) { setDescontoModo(m as ModoDesconto); setDescontoTxt(''); } }} />
              <CampoTexto flex={1} value={descontoTxt} onChangeText={setDescontoTxt} autoFocus={descontoAberto} keyboardType="decimal-pad"
                placeholder={descontoModo === 'percentual' ? '0' : '0,00'} accessibilityLabel="Desconto" />
            </View>
            {erroDesconto && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.redTexto }}>{erroDesconto}</Text>}
          </Campo>
        ) : <BotaoTexto icone={Plus} texto="Adicionar desconto" onPress={() => setDescontoAberto(true)} />)}

        <Campo titulo="Cobrança">
          {tem096 !== false && (
            <SmoothTabs variant="segmented" active={cobranca} onChange={c => setCobranca(c as CobrancaPacote)}
              tabs={[{ key: 'agora', label: 'Cobrar agora' }, { key: 'comanda', label: 'Cobrar na comanda' }]} />
          )}
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>{TEXTO_COBRANCA[cobranca]}</Text>
        </Campo>

        {cobranca === 'agora' && (
          <PagamentosEditor splits={splits} setSplits={setSplits} config={config} resumo={resumo}
            permitirCortesia={podeDesconto} desabilitado={travado} />
        )}
      </View>

      {pacote && (
        <Nota icone={CalendarClock} texto={validadePrevia ? `Válido até ${rotuloDataBR(validadePrevia)}, ${pacote.validade_dias} dias a partir de hoje.` : 'Pacote sem validade — vale enquanto houver sessões.'} />
      )}
      {!!erro && <Nota tom="rosa" icone={AlertCircle} texto={erro} />}

      {escolhendoPacote && (
        <ListaEmFolha titulo="Escolher pacote" busca="Buscar pacote" aoFechar={() => setEscolhendoPacote(false)} aoEscolher={id => { setPacoteSel(id); setEscolhendoPacote(false); }}
          itens={ativos.map(p => ({ chave: p.id, rotulo: p.nome, valor: formatarMoeda(p.preco), marcado: p.id === pacoteSel }))} />
      )}
    </Gaveta>
  );
}
