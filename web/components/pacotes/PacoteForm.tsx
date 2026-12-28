'use client';

/**
 * @file PacoteForm.tsx
 * Cadastro do pacote (catálogo): tipo "Com sessões" ou "Combo", serviços com quantidade ou ∞
 * (ilimitado), preço e validade em dias livres ou "Sem validade" (editar um pacote sem validade
 * mantém sem validade: a tela sempre envia o valor explícito). A composição é sincronizada por
 * diferença com o erro conferido (`sincronizarServicosPacote`). Pacote já vendido tem a composição
 * travada; se a contagem de vendidos falhou, a composição também trava até recarregar.
 */
import { useRef, useState } from 'react';
import { AlertCircle, Infinity as Infinito, X } from 'lucide-react';
import { Alternador, CampoReais, Contador } from '@/components/Campos';
import { Gaveta } from '@/components/Gaveta';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { avancarComEnter } from '@/lib/formNav';
import { SearchSelect } from '@/components/SearchSelect';
import { validarPacote, MSG_VENDIDO_NAO_CONFERIDO } from '@shared/pacotes';
import { sincronizarServicosPacote } from '@shared/pacotes-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { parseValorBR } from '@shared/comanda-fechamento';
import type { PacoteCatalogo, ServicoDoPacote } from '@shared/pacotes-consultas';

const supabase = createClient();

/** Validades mais usadas, em dias. */
const VALIDADES = [30, 60, 90, 180, 365];

export function PacoteForm({
  pacote, jaVendido = false, vendidosIndisponivel = false, servicos, empresaId, onClose, onSalvo,
}: {
  pacote:    PacoteCatalogo | null;
  /** Pacote com venda registrada: tipo, serviços e quantidades travados (nome/preço/validade seguem editáveis). */
  jaVendido?: boolean;
  /** A contagem de vendidos falhou: nunca tratar como "não vendido" — a composição trava até recarregar. */
  vendidosIndisponivel?: boolean;
  servicos:  { id: string; nome: string; preco: number }[];
  empresaId: string;
  onClose:   () => void;
  onSalvo:   () => void;
}) {
  useScrollLock();
  const travadoPorVenda = !!pacote && jaVendido;
  const servicosTravados = !!pacote && (jaVendido || vendidosIndisponivel);
  const [nome,            setNome]            = useState(pacote?.nome ?? '');
  const [preco,           setPreco]           = useState(pacote ? pacote.preco.toFixed(2).replace('.', ',') : '');
  const [semValidade,     setSemValidade]     = useState(pacote ? pacote.validade_dias == null : false);
  const [validade,        setValidade]        = useState(pacote?.validade_dias != null ? String(pacote.validade_dias) : pacote ? '' : '90');
  const [controlaSessoes, setControlaSessoes] = useState(pacote?.controla_sessoes ?? true);
  const [itensList,       setItensList]       = useState<ServicoDoPacote[]>(pacote?.servicos ?? []);
  const [addServId,       setAddServId]       = useState('');
  const [salvando,        setSalvando]        = useState(false);
  const [erro,            setErro]            = useState('');
  // Pacote novo já criado numa tentativa que falhou na composição: a nova tentativa atualiza, não cria outro.
  const criadoRef = useRef<string | null>(null);
  // Serviços gravados no banco (base da diferença); atualizado a cada sincronização que deu certo.
  const gravadosRef = useRef<string[]>(pacote ? pacote.servicos.map(s => s.servico_id) : []);

  function adicionarServico(id: string) {
    if (!id || itensList.find(i => i.servico_id === id)) return;
    const s = servicos.find(x => x.id === id);
    if (!s) return;
    setItensList(prev => [...prev, { servico_id: id, nome: s.nome, quantidade: 1 }]);
    setAddServId('');
  }
  const atualizarQtd = (id: string, qtd: number) =>
    setItensList(prev => prev.map(i => i.servico_id === id ? { ...i, quantidade: Math.max(1, qtd) } : i));
  const toggleIlimitado = (id: string) =>
    setItensList(prev => prev.map(i => i.servico_id === id ? { ...i, quantidade: i.quantidade == null ? 1 : null } : i));
  const removerItem = (id: string) => setItensList(prev => prev.filter(i => i.servico_id !== id));

  async function salvar(e?: React.FormEvent) {
    e?.preventDefault();
    if (salvando) return;
    setErro('');
    const v = validarPacote({ nome, precoTxt: preco, validadeTxt: validade, semValidade, qtdServicos: itensList.length, composicaoTravada: servicosTravados });
    if (v.erro !== null) { setErro(v.erro); return; }
    const precoN = v.preco;
    const validadeN = v.validadeDias;

    setSalvando(true);
    try {
      const existenteId = pacote?.id ?? criadoRef.current;
      let pacoteId: string;
      if (existenteId) {
        const campos = servicosTravados
          ? { nome: nome.trim(), preco: precoN, validade_dias: validadeN }
          : { nome: nome.trim(), preco: precoN, validade_dias: validadeN, controla_sessoes: controlaSessoes };
        const { data: salvos, error: e1 } = await supabase.from('pacotes').update(campos)
          .eq('id', existenteId).eq('empresa_id', empresaId).select('id');
        if (e1) { setErro(mensagemErroBanco(e1, 'salvar o pacote')); return; }
        if (!salvos || salvos.length === 0) { setErro('Você não tem permissão para alterar pacotes.'); return; }
        pacoteId = existenteId;
        if (servicosTravados) { onSalvo(); return; }
      } else {
        const { data: novo, error: e1 } = await supabase.from('pacotes').insert({
          empresa_id: empresaId, nome: nome.trim(), preco: precoN, validade_dias: validadeN, controla_sessoes: controlaSessoes,
        }).select('id').single();
        if (e1 || !novo) { setErro(mensagemErroBanco(e1 ?? { code: '42501' }, 'criar o pacote')); return; }
        pacoteId = novo.id;
        criadoRef.current = novo.id;
      }

      // Combo não tem sessão ilimitada: força quantidade concreta.
      const itensSalvar = itensList.map(i => ({ servico_id: i.servico_id, quantidade: controlaSessoes ? i.quantidade : (i.quantidade ?? 1) }));
      const falha = await sincronizarServicosPacote(supabase, pacoteId, gravadosRef.current, itensSalvar);
      if (falha) { setErro(falha); return; }
      gravadosRef.current = itensSalvar.map(i => i.servico_id);
      onSalvo();
    } finally {
      setSalvando(false);
    }
  }

  // Quanto os mesmos serviços custam avulsos (sem uso livre, que não tem quantidade para comparar).
  const comparavel = itensList.length > 0 && itensList.every(i => (!controlaSessoes || i.quantidade != null) && servicos.some(s => s.id === i.servico_id));
  const avulso = comparavel ? itensList.reduce((t, i) => t + Math.round((servicos.find(s => s.id === i.servico_id)?.preco ?? 0) * 100) * (i.quantidade ?? 1), 0) / 100 : 0;
  const precoAtual = parseValorBR(preco);
  const economia = avulso - precoAtual;

  return (
    <Gaveta titulo={pacote ? 'Editar pacote' : 'Novo pacote'} apoio={pacote?.nome} aoFechar={onClose}>
      <form className="gaveta-form" onSubmit={salvar} onKeyDown={avancarComEnter}>
        <div className="gaveta-corpo">
          <label className="pc-campo">Nome do pacote
            <input value={nome} onChange={e => setNome(e.target.value)} required placeholder="Ex.: Manicure do mês" autoComplete="off"/>
          </label>

          {servicosTravados && (
            <p className="pc-nota ambar"><AlertCircle size={17}/>
              <span>{travadoPorVenda
                ? 'Pacote já vendido — o tipo, os serviços e as quantidades não podem ser alterados.'
                : MSG_VENDIDO_NAO_CONFERIDO}</span>
            </p>
          )}

          <div className="pc-campo" role="group" aria-label="Tipo de pacote">
            <span>Tipo de pacote</span>
            <Alternador rotulo="Tipo de pacote" opcoes={[{ key: 'sessoes', label: 'Com sessões' }, { key: 'combo', label: 'Combo' }]}
              valor={controlaSessoes ? 'sessoes' : 'combo'} onChange={v => setControlaSessoes(v === 'sessoes')} disabled={servicosTravados}/>
            <small>
              {controlaSessoes
                ? 'Conta as sessões que faltam a cada atendimento. Ex.: 10 sessões de manicure.'
                : 'Junta serviços para um mesmo atendimento, sem contar sessões. Ex.: spa dos lábios, design e buço.'}
            </small>
          </div>

          <div className="pc-campo" role="group" aria-label="Serviços incluídos">
            <span>Serviços incluídos</span>
            {itensList.length > 0 && (
              <ul className="pac-itens">
                {itensList.map(item => {
                  const livre = controlaSessoes && item.quantidade == null;
                  return (
                    <li key={item.servico_id}>
                      <span>{item.nome}</span>
                      {livre ? <span className="pc-selo marca">Uso livre</span> : servicosTravados ? (
                        <b>{item.quantidade ?? 1} {controlaSessoes ? ((item.quantidade ?? 1) === 1 ? 'sessão' : 'sessões') : '×'}</b>
                      ) : (
                        <Contador valor={item.quantidade ?? 1} min={1} rotulo={controlaSessoes ? `sessões de ${item.nome}` : `quantidade de ${item.nome}`}
                          onChange={q => atualizarQtd(item.servico_id, q)}
                          onTexto={t => atualizarQtd(item.servico_id, parseInt(t.replace(/\D/g, '').slice(0, 3), 10) || 1)}/>
                      )}
                      {!servicosTravados && <>
                        {controlaSessoes && (
                          <button type="button" className="cmd-icone" aria-pressed={livre} aria-label={`Uso livre de ${item.nome}`}
                            title={livre ? 'Definir quantidade' : 'Tornar ilimitado'} onClick={() => toggleIlimitado(item.servico_id)}><Infinito size={17}/></button>
                        )}
                        <button type="button" className="cmd-icone" aria-label={`Tirar ${item.nome}`} title="Tirar" onClick={() => removerItem(item.servico_id)}><X size={16}/></button>
                      </>}
                    </li>
                  );
                })}
              </ul>
            )}
            {!servicosTravados && (
              <SearchSelect
                options={servicos
                  .filter(s => !itensList.find(i => i.servico_id === s.id))
                  .map(s => ({ value: s.id, label: s.nome, sub: fmtBRL(s.preco) }))}
                value={addServId}
                onChange={id => { setAddServId(id); adicionarServico(id); }}
                placeholder="Adicionar serviço"
              />
            )}
          </div>

          <label className="pc-campo">Preço do pacote
            <CampoReais valor={preco} onChange={setPreco} required/>
            {comparavel && precoAtual > 0 && (
              <small>{economia >= 0.01
                ? <>Avulso sai por {fmtBRL(avulso)}. A cliente economiza <b className="pac-economia">{fmtBRL(economia)}</b>.</>
                : `Avulso sai por ${fmtBRL(avulso)}: o pacote não está mais barato.`}</small>
            )}
          </label>

          <div className="pc-campo" role="group" aria-label="Validade">
            <span>Validade</span>
            <div className="pac-validade">
              <input className="pc-entrada" value={semValidade ? '' : validade} onChange={e => setValidade(e.target.value.replace(/\D/g, ''))} aria-label="Validade em dias"
                disabled={semValidade} inputMode="numeric" placeholder={semValidade ? 'Sem validade' : 'Ex.: 90'} autoComplete="off"/>
              {!semValidade && <span>dias a partir da venda</span>}
            </div>
            <div className="pc-filtros" role="group" aria-label="Validades mais usadas">
              {VALIDADES.map(d => (
                <button key={d} type="button" aria-pressed={!semValidade && validade === String(d)} onClick={() => { setSemValidade(false); setValidade(String(d)); }}>{d === 365 ? '1 ano' : `${d} dias`}</button>
              ))}
              <button type="button" aria-pressed={semValidade} onClick={() => setSemValidade(!semValidade)}>Sem validade</button>
            </div>
          </div>

          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>

        <div className="gaveta-pe">
          <button type="button" className="cmd-botao" onClick={onClose}>Cancelar</button>
          <button type="submit" className="cmd-botao cheio" disabled={salvando}>{salvando ? 'Salvando...' : pacote ? 'Salvar' : 'Criar pacote'}</button>
        </div>
      </form>
    </Gaveta>
  );
}
