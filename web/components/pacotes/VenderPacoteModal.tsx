'use client';

/**
 * @file VenderPacoteModal.tsx
 * Venda de pacote única do web (Pacotes e, na Task 7, Agenda): cliente, quantidade, valor, desconto
 * %/R$ e a cobrança — "Cobrar agora" (bloco de pagamento da Venda avulsa) ou "Cobrar na comanda"
 * (pacote "a cobrar", cobrado ao fechar a comanda). Grava por `venderPacote` (função `vender_pacote`,
 * 096) com a chave `vendaId` gerada uma vez por abertura do modal e reaproveitada na nova tentativa
 * (a função não duplica). Sem a 096: "Cobrar na comanda" fica escondido e "Cobrar agora" usa o caminho
 * antigo, gravando também a venda (`venderPacoteSem096`). Contrato: docs/superpowers/notes/2026-10-23-contrato-pacotes.md.
 */
import { ModalTeclado } from '@/components/ModalTeclado';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CalendarClock, Plus } from 'lucide-react';
import { Alternador, CampoReais, Contador } from '@/components/Campos';
import { Gaveta } from '@/components/Gaveta';
import { format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import { avancarComEnter } from '@/lib/formNav';
import { useScrollLock } from '@/lib/useScrollLock';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SearchSelect } from '@/components/SearchSelect';
import { BlocoPagamento, splitsNumericos, type SplitTela } from '@/components/pacotes/BlocoPagamento';
import {
  venderPacote, ErroPacote, SemMigration096, assinaturaVendaPacote, chaveVendaPacote, motivoBloqueioVendaPacote,
  vendaPacoteFoiGravada, venderPacoteSem096, MSG_ALTERADA_SEM_RESPOSTA, MSG_VENDA_JA_GRAVADA, MSG_COMANDA_INDISPONIVEL,
  valorPacoteEditavel, DICA_VALOR_PACOTE_CATALOGO, textoBotaoVenderPacote, MSG_VENDIDO_A_COBRAR, tituloSucessoVendaPacote,
  TEXTO_COBRANCA, type TentativaVendaPacote, type ResultadoVendaPacote,
} from '@shared/pacotes-venda';
import { tem096 as detectar096 } from '@shared/pacotes-consultas';
import { calcularDesconto, montarPagamentos, parseValorBR, resumoComanda, type ModoDesconto } from '@shared/comanda-fechamento';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import { configIndisponivel, AVISO_CARTOES_SEM_TAXA, type ConfigCartoes } from '@shared/taxas-cartao';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { dataValidade, subtotalVendaPacote } from '@shared/pacotes';
import { hojeBRT } from '@shared/periodos';
import { novoUuid } from '@shared/uuid';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { SucessoCheck } from '@/components/SucessoCheck';

const supabase = createClient();

/** Pacote do catálogo que pode ser vendido (o mínimo de `PacoteCatalogo`). */
export type PacoteParaVenda = { id: string; nome: string; preco: number; validade_dias: number | null; ativo?: boolean };

/** O que a venda gravou (tipo único de web e app, em shared). */
export type { ResultadoVendaPacote };

export type VenderPacoteModalProps = {
  empresaId: string;
  /** Pacotes que podem ser vendidos. Com mais de um, o modal mostra o seletor. */
  pacotes: PacoteParaVenda[];
  pacoteInicialId?: string;
  /** Cobrança marcada ao abrir: "agora" em Pacotes, "comanda" na Agenda (o atendimento ainda vai acontecer). */
  padraoCobranca: 'agora' | 'comanda';
  /** Cliente pré-selecionada (ex.: a do agendamento). */
  clienteInicial?: { id: string; nome: string } | null;
  /** Não deixa trocar a cliente (e não carrega a lista). Exige `clienteInicial`. */
  travarCliente?: boolean;
  /** A 096 está no banco? Omitido → o modal sonda ao abrir. `null` = não deu para saber. */
  tem096?: boolean | null;
  onClose: () => void;
  /** Chamado depois da tela de sucesso. */
  onVendido: (r: ResultadoVendaPacote) => void;
};

type Cliente = { id: string; nome: string };

export function VenderPacoteModal({
  empresaId, pacotes, pacoteInicialId, padraoCobranca, clienteInicial = null, travarCliente = false,
  tem096: tem096Prop, onClose, onVendido,
}: VenderPacoteModalProps) {
  useScrollLock();
  const { pode } = usePermissoes();
  const podeDesconto = pode('comanda.desconto');
  // Valor diferente do preço do catálogo é desconto: só editável com comanda.desconto (o banco confere).
  const valorEditavel = valorPacoteEditavel(podeDesconto);

  // Chave da venda: uma por abertura do modal; a nova tentativa da MESMA venda reaproveita.
  const [chaveAbertura] = useState(() => novoUuid());
  const [tentativa, setTentativa] = useState<TentativaVendaPacote | null>(null);
  const gravandoRef = useRef(false);
  // Refs: a tela que abriu pode recriar estes objetos a cada render sem refazer cargas nem o timer.
  const clienteInicialRef = useRef(clienteInicial);
  const onVendidoRef = useRef(onVendido);
  onVendidoRef.current = onVendido;

  const [tem096, setTem096] = useState<boolean | null | undefined>(tem096Prop);
  const [cobranca, setCobranca] = useState<'agora' | 'comanda'>(tem096Prop === false ? 'agora' : padraoCobranca);
  const [pacoteId, setPacoteId] = useState(pacoteInicialId ?? (pacotes.length === 1 ? pacotes[0].id : ''));
  const pacote = pacotes.find(p => p.id === pacoteId) ?? null;
  const [clienteId, setClienteId] = useState(clienteInicial?.id ?? '');
  const [clientes, setClientes] = useState<Cliente[]>(clienteInicial ? [clienteInicial] : []);
  const [erroClientes, setErroClientes] = useState<string | null>(null);
  const [quantidadeTxt, setQuantidadeTxt] = useState('1');
  const [valorTxt, setValorTxt] = useState(pacote ? pacote.preco.toFixed(2).replace('.', ',') : '');
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoAberto, setDescontoAberto] = useState(false);
  const [descontoModo, setDescontoModo] = useState<ModoDesconto>('percentual');
  const [splits, setSplits] = useState<SplitTela[]>([]);
  const [config, setConfig] = useState<ConfigCartoes>(() => configIndisponivel());
  const [configPronta, setConfigPronta] = useState(false);
  const [erroConfig, setErroConfig] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState<(ResultadoVendaPacote & { clienteNome: string; pacoteNome: string; validade: string | null; jaGravada: boolean }) | null>(null);

  // 096: sonda só se a tela não informou. Sem ela, "Cobrar na comanda" some.
  useEffect(() => {
    if (tem096Prop !== undefined) return;
    let vivo = true;
    detectar096(supabase).then(r => {
      if (!vivo) return;
      setTem096(r);
      if (r === false) setCobranca('agora');
    });
    return () => { vivo = false; };
  }, [tem096Prop]);

  // Maquininhas, bandeiras e taxas (086). Taxa nunca inventada: sem configuração, cartão sem taxa.
  useEffect(() => {
    let vivo = true;
    carregarConfigCartoes(supabase, empresaId)
      .then(c => { if (vivo) setConfig(c); })
      .catch(e => {
        if (!vivo) return;
        setErroConfig(`${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}`);
        setConfig(configIndisponivel());
      })
      .finally(() => { if (vivo) setConfigPronta(true); });
    return () => { vivo = false; };
  }, [empresaId]);

  // Clientes ativas, paginadas (acima de 1000 o PostgREST cortaria a lista em silêncio).
  useEffect(() => {
    if (travarCliente) return;
    let vivo = true;
    buscarTodasOuLancar<Cliente>((de, ate) => supabase.from('clientes').select('id, nome')
      .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate))
      .then(lista => {
        if (!vivo) return;
        setErroClientes(null);
        const ini = clienteInicialRef.current;
        setClientes(ini && !lista.some(c => c.id === ini.id) ? [ini, ...lista] : lista);
      })
      .catch(e => { if (vivo) setErroClientes(mensagemErroBanco(e as { message?: string }, 'carregar as clientes')); });
    return () => { vivo = false; };
  }, [empresaId, travarCliente]);

  // Trocar de pacote volta o valor para o preço dele.
  function escolherPacote(id: string) {
    setPacoteId(id);
    const p = pacotes.find(x => x.id === id);
    if (p) setValorTxt(p.preco.toFixed(2).replace('.', ','));
  }

  // ── Totais (mesma regra da comanda e da Venda avulsa)
  const quantidade = Number(quantidadeTxt);
  const valorUnit = parseValorBR(valorTxt);
  const subtotal = subtotalVendaPacote(valorUnit, quantidade);
  const { valor: desconto, erro: erroDesconto } = calcularDesconto(subtotal, podeDesconto ? parseValorBR(descontoEntrada) : 0, descontoModo);
  const splitsN = splitsNumericos(splits);
  const resumo = resumoComanda({ subtotal, desconto, erroDesconto, descontoReserva: 0, splits: cobranca === 'agora' ? splitsN : [] });
  const validadePrevista = pacote ? dataValidade(pacote.validade_dias, hojeBRT()) : null;

  const motivoBloqueio = useMemo(() => motivoBloqueioVendaPacote({
    temPacote: !!pacote, temCliente: !!clienteId, quantidade, valorTxt, valorUnit, erroDesconto, cobranca,
    resumo: { podeFechar: resumo.podeFechar, motivo: resumo.motivo }, configPronta,
    precoCatalogo: pacote?.preco ?? null, podeDesconto,
  }), [pacote, clienteId, quantidade, valorUnit, valorTxt, erroDesconto, cobranca, resumo.podeFechar, resumo.motivo, configPronta, podeDesconto]);

  async function vender() {
    if (gravandoRef.current || !pacote) return;
    if (motivoBloqueio) { setErro(motivoBloqueio); return; }

    const pagamentos = cobranca === 'agora'
      ? montarPagamentos(splitsN, { empresaId, config, total: resumo.total })
      : [];
    const entrada = { empresaId, clienteId, pacoteId: pacote.id, quantidade, valorUnit, desconto, cobranca, pagamentos };
    const assinatura = assinaturaVendaPacote(entrada);
    const chave = chaveVendaPacote(tentativa, chaveAbertura, assinatura);
    if (!chave) { setErro(MSG_ALTERADA_SEM_RESPOSTA); return; }

    gravandoRef.current = true;
    setSalvando(true); setErro('');
    try {
      let aviso: string | null = null;
      let pacoteClienteId: string | null = chave;
      try {
        await venderPacote(supabase, { ...entrada, vendaId: chave });
      } catch (e) {
        if (!(e instanceof SemMigration096)) throw e;
        // Sem a 096: "Cobrar na comanda" não existe; "Cobrar agora" pelo caminho antigo, com a venda.
        setTem096(false);
        if (cobranca === 'comanda') {
          setCobranca('agora');
          setErro(MSG_COMANDA_INDISPONIVEL);
          return;
        }
        ({ aviso, pacoteClienteId } = await venderPacoteSem096(supabase, {
          vendaId: chave, empresaId, clienteId, pacote: { id: pacote.id, validade_dias: pacote.validade_dias },
          quantidade, valorUnit, desconto, splits: splitsN, config,
        }));
      }
      setTentativa(null);
      setSucesso({
        cobranca, vendaId: chave, clienteId, pacoteId: pacote.id, quantidade, pacoteClienteId, aviso,
        clienteNome: clientes.find(c => c.id === clienteId)?.nome ?? 'Cliente',
        pacoteNome: pacote.nome, validade: validadePrevista, jaGravada: false,
      });
    } catch (e) {
      if (e instanceof ErroPacote) {
        // Erro definitivo: nada foi gravado com a chave (a próxima tentativa diferente usa outra).
        // Sem resposta: pode ter gravado — a mesma venda reaproveita a chave; mudar exige conferir.
        setTentativa({ chave, assinatura, semResposta: e.semResposta });
        setErro(e.message);
      } else {
        setErro(e instanceof Error && e.message ? e.message : 'Não foi possível vender o pacote.');
      }
    } finally {
      gravandoRef.current = false;
      setSalvando(false);
    }
  }

  /** Confere no banco (só leitura) a venda que ficou sem resposta. */
  async function conferir() {
    if (!tentativa || conferindo || !pacote) return;
    setConferindo(true);
    try {
      if (await vendaPacoteFoiGravada(supabase, tentativa.chave)) {
        setSucesso({
          cobranca, vendaId: tentativa.chave, clienteId, pacoteId: pacote.id, quantidade, pacoteClienteId: null, aviso: null,
          clienteNome: clientes.find(c => c.id === clienteId)?.nome ?? 'Cliente',
          pacoteNome: pacote.nome, validade: validadePrevista, jaGravada: true,
        });
      } else {
        setTentativa(null); setErro('');
      }
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível conferir a venda.');
    } finally {
      setConferindo(false);
    }
  }

  useEffect(() => {
    if (!sucesso || sucesso.aviso) return;
    const t = setTimeout(() => onVendidoRef.current(sucesso), 1500);
    return () => clearTimeout(t);
  }, [sucesso]);

  // ── Sucesso
  if (sucesso) {
    return (
      <ModalTeclado aria-label="Pacote vendido" aoFechar={() => onVendido(sucesso)} className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40"/>
        <div className="pac-sucesso">
          <SucessoCheck icone={28} />
          <h2>{sucesso.jaGravada ? MSG_VENDA_JA_GRAVADA : tituloSucessoVendaPacote(sucesso.cobranca)}</h2>
          <p>{sucesso.quantidade > 1 ? `${sucesso.quantidade}× ` : ''}{sucesso.pacoteNome} para {sucesso.clienteNome}</p>
          <small>
            {sucesso.cobranca === 'comanda'
              ? MSG_VENDIDO_A_COBRAR
              : sucesso.validade ? `Válido até ${format(parseISO(sucesso.validade), 'dd/MM/yyyy')}` : 'Sem validade — vale enquanto houver sessões'}
          </small>
          {sucesso.aviso && (
            <>
              <p className="pc-nota ambar"><AlertCircle size={17}/><span>{sucesso.aviso}</span></p>
              <button type="button" className="cmd-botao cheio" onClick={() => onVendido(sucesso)}>Entendi</button>
            </>
          )}
        </div>
      </ModalTeclado>
    );
  }

  const travado = !!tentativa?.semResposta;

  return (
    <Gaveta titulo="Vender pacote" apoio={pacote ? `${pacote.nome}, ${fmtBRL(pacote.preco)}` : undefined} aoFechar={onClose}>
      <form className="gaveta-form" onSubmit={e => { e.preventDefault(); void vender(); }} onKeyDown={avancarComEnter}>
        <div className="gaveta-corpo">
          {pacotes.length > 1 && (
            <div className="pc-campo"><span>Pacote</span>
              <SearchSelect
                options={pacotes.map(p => ({ value: p.id, label: p.nome, sub: fmtBRL(p.preco) }))}
                value={pacoteId} onChange={escolherPacote} placeholder="Escolher pacote"
              />
            </div>
          )}

          <fieldset disabled={travado} className="pac-pagamento">
            <div className="pc-campo"><span>Cliente</span>
              {travarCliente ? (
                <p className="pac-fixo">{clienteInicial?.nome ?? '—'}</p>
              ) : (
                <SearchSelect
                  options={clientes.map(c => ({ value: c.id, label: c.nome }))}
                  value={clienteId} onChange={setClienteId} placeholder="Buscar cliente" required
                />
              )}
              {erroClientes && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erroClientes}</span></p>}
            </div>

            <div className="pc-dupla">
              <div className="pc-campo"><span>Quantidade</span>
                <Contador valor={quantidade || 0} min={1} rotulo="Quantidade" texto={quantidadeTxt} disabled={travado}
                  onChange={q => setQuantidadeTxt(String(q))} onTexto={t => setQuantidadeTxt(t.replace(/\D/g, ''))}/>
              </div>
              <label className="pc-campo">Valor (cada)
                <CampoReais valor={valorTxt} onChange={v => { if (valorEditavel) setValorTxt(v); }} readOnly={!valorEditavel}
                  title={valorEditavel ? undefined : DICA_VALOR_PACOTE_CATALOGO}/>
              </label>
            </div>

            {podeDesconto && (descontoAberto || descontoEntrada ? (
              <div className="pc-campo" role="group" aria-label="Desconto"><span>Desconto</span>
                <div className="pac-desconto">
                  {/* Trocar o modo limpa o valor para não reinterpretar o número */}
                  <Alternador rotulo="Tipo de desconto" opcoes={[{ key: 'percentual', label: '%' }, { key: 'valor', label: 'R$' }]} valor={descontoModo}
                    onChange={modo => { if (descontoModo !== modo) { setDescontoModo(modo); setDescontoEntrada(''); } }}/>
                  <input className="pc-entrada" aria-label="Desconto" value={descontoEntrada} onChange={e => setDescontoEntrada(e.target.value)} aria-invalid={!!erroDesconto}
                    autoFocus={descontoAberto} inputMode="decimal" placeholder={descontoModo === 'percentual' ? '0' : '0,00'} autoComplete="off"/>
                </div>
                {erroDesconto && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erroDesconto}</span></p>}
              </div>
            ) : (
              <button type="button" className="pc-link pac-mais" onClick={() => setDescontoAberto(true)}><Plus size={15}/>Adicionar desconto</button>
            ))}

            <div className="pc-campo" role="group" aria-label="Cobrança"><span>Cobrança</span>
              {tem096 !== false && (
                <Alternador rotulo="Cobrança" opcoes={[{ key: 'agora', label: 'Cobrar agora' }, { key: 'comanda', label: 'Cobrar na comanda' }]} valor={cobranca}
                  onChange={c => { setCobranca(c); if (c === 'comanda') setSplits([]); }}/>
              )}
              <small>{TEXTO_COBRANCA[cobranca]}</small>
            </div>
          </fieldset>

          {cobranca === 'agora' && (
            <div className="pc-campo" role="group" aria-label="Pagamento"><span>Pagamento</span>
              <BlocoPagamento splits={splits} onChange={setSplits} config={config} falta={resumo.falta}
                permitirCortesia={podeDesconto} desabilitado={travado}/>
              {erroConfig && <p className="pc-nota ambar"><AlertCircle size={17}/><span>{erroConfig}</span></p>}
            </div>
          )}

          {pacote && (
            <p className="pc-nota marca"><CalendarClock size={17}/>
              <span>{validadePrevista
                ? <>Válido até <b>{format(parseISO(validadePrevista), 'dd/MM/yyyy')}</b>, {pacote.validade_dias} dias a partir de hoje.</>
                : 'Pacote sem validade — vale enquanto houver sessões.'}</span>
            </p>
          )}

          {erro && (
            <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/>
              <span>{erro}{travado && <> <button type="button" onClick={conferir} disabled={conferindo}>{conferindo ? 'Conferindo...' : 'Conferir'}</button></>}</span>
            </p>
          )}
        </div>

        <div className="pac-total">
          {desconto > 0 && (
            <>
              <p><span>Subtotal</span><span>{fmtBRL(subtotal)}</span></p>
              <p className="verde"><span>Desconto</span><span>− {fmtBRL(desconto)}</span></p>
            </>
          )}
          <p className="total"><span>Total</span><b>{fmtBRL(resumo.total)}</b></p>
          {cobranca === 'agora' && splits.length > 0 && resumo.troco > 0.01 && <p className="marca"><span>Troco</span><b>{fmtBRL(resumo.troco)}</b></p>}
          {cobranca === 'agora' && resumo.cortesiaAutomatica && splits.length === 0 && <small>Total R$ 0 — será registrado como Cortesia</small>}
          {motivoBloqueio && !erro && <small className="ambar">{motivoBloqueio}</small>}
        </div>
        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={salvando || !!motivoBloqueio || (cobranca === 'agora' && !configPronta)}>
            {salvando ? 'Salvando...' : textoBotaoVenderPacote(cobranca, resumo.total)}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}
