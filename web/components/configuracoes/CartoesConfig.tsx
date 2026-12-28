'use client';
/**
 * Configurações → Cartões: maquininhas (tabela padrão de taxas + exceções por bandeira) e bandeiras.
 * Edição exige a permissão `config.taxas`; sem ela, ou antes da migration 086 (`legado`), é só leitura.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, CreditCard, Loader2, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Interruptor } from '@/components/Campos';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Gaveta } from '@/components/Gaveta';
import { ErroDeCarga } from '@/app/(app)/estoque/pecas';
import { avancarComEnter } from '@/lib/formNav';
import { useScrollLock } from '@/lib/useScrollLock';
import { usePermissoes } from '@/components/PermissoesProvider';
import { mensagemErroBanco } from '@shared/erros';
import {
  MAX_PARCELAS, bandeirasAtivas, bandeirasComExcecao, campoParaTaxa, chaveBandeira, descartarExcecoesRedundantes, propagarPadraoParaExcecoes, avisoExcecoesAcompanharam,
  gradeParaTaxas, maquininhaPadrao, maquininhasAtivas, mascararPercentual, resumoMaquininha, taxasParaGrade, validarTabela,
  type BandeiraCartao, type ConfigCartoes, type GradeTaxas, type Maquininha, type ResumoTaxas, type TaxaLinha,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes, definirPadrao, excluirBandeira, salvarBandeira, salvarMaquininha } from '@shared/taxas-cartao-consultas';

const supabase = createClient();

/** Resumo das taxas da maquininha: a tabela padrão e o que cada bandeira com taxa própria cobra. */
function ResumoTaxasMaquininha({ m, bandeiras }: { m: Maquininha; bandeiras: BandeiraCartao[] }) {
  const r = resumoMaquininha(m, bandeiras);
  const linhas: { id: string; nome: string; taxas: ResumoTaxas }[] = [
    { id: 'padrao', nome: r.excecoes.length ? 'Padrão (demais)' : 'Padrão (todas)', taxas: r.padrao },
    ...r.excecoes.map(e => ({ id: e.bandeira.id, nome: e.bandeira.nome, taxas: e.taxas })),
  ];
  return (
    <>
      <table className="cf-taxas">
        <thead><tr><th scope="col">Bandeira</th><th scope="col">Débito</th><th scope="col">Crédito 1x</th><th scope="col">{r.faixaParcelado ?? 'Parcelado'}</th></tr></thead>
        <tbody>
          {linhas.map(l => (
            <tr key={l.id}><th scope="row">{l.nome}</th><td>{l.taxas.debito}</td><td>{l.taxas.creditoAvista}</td><td>{l.taxas.creditoParcelado}</td></tr>
          ))}
        </tbody>
      </table>
      {r.usamPadrao.length > 0 && <p className="cf-apoio">Usam a tabela padrão: {r.usamPadrao.map(b => b.nome).join(', ')}</p>}
    </>
  );
}

type Editor = {
  id?: string; nome: string; max: string; ativa: boolean; padrao: boolean; ordem: number;
  originais: TaxaLinha[]; padraoGrade: GradeTaxas; excecoes: Record<string, GradeTaxas>;
};

function msgErro(e: unknown, acao: string): string {
  return e instanceof Error && e.message ? e.message : mensagemErroBanco(e as Parameters<typeof mensagemErroBanco>[0], acao);
}

/** Campo de percentual com sufixo "%". */
function CampoTaxa({ rotulo, valor, onChange, desabilitado, placeholder }: {
  rotulo: string; valor: string; onChange: (v: string) => void; desabilitado: boolean; placeholder?: string;
}) {
  return (
    <label className="pc-campo"><span>{rotulo}</span>
      <span className="cf-pct">
        <input className="pc-entrada" value={valor} onChange={e => onChange(mascararPercentual(e.target.value))} inputMode="decimal"
          placeholder={placeholder ?? '0,00'} disabled={desabilitado} autoComplete="off"/>
        <span aria-hidden>%</span>
      </span>
    </label>
  );
}

/** Grade de taxas em dois blocos: Débito (uma taxa) e Crédito (uma taxa por parcela). */
function GradeEditor({ grade, max, onChange, desabilitado, vazioOk }: {
  grade: GradeTaxas; max: number; onChange: (g: GradeTaxas) => void; desabilitado: boolean; vazioOk?: boolean;
}) {
  const ph = vazioOk ? 'padrão' : '0,00';
  return (
    <div className="cf-grade">
      <fieldset>
        <legend>Débito</legend>
        <div><CampoTaxa rotulo="À vista" valor={grade.debito} desabilitado={desabilitado} placeholder={ph}
          onChange={v => onChange({ ...grade, debito: v })}/></div>
      </fieldset>
      <fieldset>
        <legend>Crédito <small>até {max}x</small></legend>
        <div>
          {Array.from({ length: max }, (_, i) => (
            <CampoTaxa key={i} rotulo={i === 0 ? '1x (à vista)' : `${i + 1}x`} valor={grade.credito[i] ?? ''} desabilitado={desabilitado} placeholder={ph}
              onChange={v => {
                const credito = Array.from({ length: max }, (_, j) => grade.credito[j] ?? '');
                credito[i] = v;
                onChange({ ...grade, credito });
              }}/>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Pedido de confirmação mostrado no diálogo do app (no lugar do `window.confirm`). */
type Confirmacao = { titulo: string; mensagem: string; rotulo: string; variante: 'danger' | 'warning'; acao: () => void };

export function CartoesConfig({ empresaId }: { empresaId: string }) {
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
  const [excecaoNova, setExcecaoNova] = useState('');
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const confirmacaoRef = useRef<Confirmacao | null>(null);
  confirmacaoRef.current = confirmacao;
  const inicialRef = useRef('');
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  const ocupadoRef = useRef(false);
  ocupadoRef.current = ocupado;

  /** Fecha o editor; com alterações não salvas pede confirmação. */
  const fecharEditor = useCallback(() => {
    if (ocupadoRef.current || confirmacaoRef.current) return;
    const ed = editorRef.current;
    if (ed && JSON.stringify(ed) !== inicialRef.current) {
      setConfirmacao({
        titulo: 'Descartar alterações?', mensagem: 'As alterações desta maquininha ainda não foram salvas.',
        rotulo: 'Descartar', variante: 'warning', acao: () => setEditor(null),
      });
      return;
    }
    setEditor(null);
  }, []);

  useEffect(() => {
    if (!editor) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmacaoRef.current) setConfirmacao(null); else fecharEditor();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [editor === null, fecharEditor]); // eslint-disable-line react-hooks/exhaustive-deps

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
      ? <ErroDeCarga tentar={() => void recarregar()}>{erroCarga}</ErroDeCarga>
      : <div className="flex flex-col gap-3"><Sk className="h-24 rounded-xl"/><Sk className="h-40 rounded-xl"/></div>;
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
    setErroEditor(''); setExcecaoNova('');
    abrir({
      nome: '', max: String(max), ativa: true, padrao: false,
      ordem: Math.max(0, ...cfg.maquininhas.map(m => m.ordem)) + 1,
      originais: [],
      padraoGrade: base ? taxasParaGrade(base.taxas, null, max) : { debito: '', credito: Array(max).fill('') },
      excecoes: {},
    });
  }

  function abrirEdicao(m: Maquininha) {
    setErroEditor(''); setExcecaoNova('');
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
    setConfirmacao({
      titulo: `Remover a maquininha "${m.nome}"?`,
      mensagem: 'Pagamentos já registrados continuam como estão e você pode restaurá-la depois.',
      rotulo: 'Remover', variante: 'danger',
      acao: () => void executar('remover a maquininha', async () => {
        await salvarMaquininha(supabase, empresaId, { ...m, ativa: false }, m.taxas);
      }),
    });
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
    if (!b || rascunho === undefined) return;
    const nome = rascunho.trim();
    if (nome === b.nome) { setNomesBandeira(s => { const { [id]: _, ...r } = s; return r; }); return; }
    if (!nome) { setErro('Informe o nome da bandeira'); void recarregar(); return; }
    if (b.ativa && nomeRepetido(nome, id)) { setErro('Já existe uma bandeira ativa com esse nome'); void recarregar(); return; }
    void executar('salvar a bandeira', () => salvarBandeira(supabase, empresaId, { id, nome, ativa: b.ativa }, chavesTodas));
  }

  function excluirBandeiraAcao(id: string) {
    const b = cfg.bandeiras.find(x => x.id === id);
    if (!b) return;
    setConfirmacao({
      titulo: `Excluir a bandeira "${b.nome}"?`,
      mensagem: 'As exceções de taxa dela também somem. Pagamentos já registrados continuam como estão.',
      rotulo: 'Excluir', variante: 'danger',
      acao: () => void executar('excluir a bandeira', () => excluirBandeira(supabase, empresaId, id)),
    });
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
    <>
      <p className="cf-apoio">
        Cadastre suas maquininhas, as bandeiras aceitas e a taxa de cada parcela. Valem para os próximos pagamentos; os já registrados mantêm a taxa de quando foram feitos.
      </p>
      {cfg.legado && <p className="pc-nota">Disponível após a atualização do sistema</p>}
      {!cfg.legado && !podeEditar && <p className="pc-nota">Você pode consultar, mas não editar as taxas.</p>}
      {erro && <p className="pc-nota rosa" role="alert">{erro}</p>}
      {aviso && <p className="pc-nota marca" role="status">{aviso}</p>}

      <section className="cf-bloco" aria-labelledby="cf-maquininhas">
        <div className="cf-bloco-topo">
          <h3 id="cf-maquininhas">Maquininhas</h3>
          {!somenteLeitura && (
            <button type="button" onClick={abrirNova} disabled={ocupado} className="cmd-botao pequeno"><Plus size={15} aria-hidden/> Adicionar maquininha</button>
          )}
        </div>
        {ativas.map(m => (
          <article key={m.id} className="cf-maquininha" aria-label={m.nome}>
            <header>
              <span className="pc-icone marca" aria-hidden><CreditCard size={19}/></span>
              <div><b>{m.nome}</b><small>até {m.maxParcelas}x</small></div>
              {m.padrao && <span className="pc-selo marca">Padrão</span>}
              {!somenteLeitura && (
                <span className="cf-maquininha-acoes">
                  {!m.padrao && <button type="button" onClick={() => tornarPadrao(m)} disabled={ocupado} className="cmd-botao pequeno">Tornar padrão</button>}
                  <button type="button" onClick={() => abrirEdicao(m)} disabled={ocupado} className="cmd-botao pequeno" aria-label={`Editar ${m.nome}`}><Pencil size={14} aria-hidden/> Editar</button>
                  <button type="button" onClick={() => remover(m)} disabled={ocupado} aria-label={`Remover ${m.nome}`} title="Remover" className="cmd-icone tirar"><Trash2 size={17}/></button>
                </span>
              )}
            </header>
            <ResumoTaxasMaquininha m={m} bandeiras={cfg.bandeiras}/>
          </article>
        ))}
        {removidas.length > 0 && (
          <div>
            <button type="button" className="pc-link cf-removidas" onClick={() => setRemovidasAbertas(v => !v)} aria-expanded={removidasAbertas}>
              {removidasAbertas ? <ChevronDown size={16} aria-hidden/> : <ChevronRight size={16} aria-hidden/>} Removidas ({removidas.length})
            </button>
            {removidasAbertas && removidas.map(m => (
              <div key={m.id} className="cf-bandeira removida">
                <span>{m.nome}</span>
                {!somenteLeitura && (
                  <button type="button" onClick={() => restaurar(m)} disabled={ocupado} className="cmd-botao pequeno" aria-label={`Restaurar ${m.nome}`}><Undo2 size={14} aria-hidden/> Restaurar</button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cf-bloco" aria-labelledby="cf-bandeiras">
        <h3 id="cf-bandeiras">Bandeiras</h3>
        {bandeiras.map(b => (
          <div key={b.id} className={b.ativa ? 'cf-bandeira' : 'cf-bandeira inativa'}>
            <input value={nomesBandeira[b.id] ?? b.nome} disabled={somenteLeitura || ocupado} className="pc-entrada" aria-label={`Nome da bandeira ${b.nome}`}
              onChange={e => setNomesBandeira(s => ({ ...s, [b.id]: e.target.value }))}
              onBlur={() => renomearBandeira(b.id)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}/>
            <Interruptor ligado={b.ativa} onChange={() => alternarBandeira(b.id)} disabled={somenteLeitura || ocupado}
              rotulo={`Aceitar ${b.nome}`} dica={b.ativa ? 'Desativar' : 'Ativar'}/>
            {!somenteLeitura && (
              <button type="button" onClick={() => excluirBandeiraAcao(b.id)} disabled={ocupado} aria-label={`Excluir ${b.nome}`} title="Excluir" className="cmd-icone tirar"><Trash2 size={17}/></button>
            )}
          </div>
        ))}
        {!somenteLeitura && (
          <div className="cf-bandeira nova">
            <input value={novaBandeira} onChange={e => setNovaBandeira(e.target.value)} placeholder="Nome da nova bandeira" aria-label="Nome da nova bandeira"
              disabled={ocupado} className="pc-entrada"
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); adicionarBandeira(); } }}/>
            <button type="button" onClick={adicionarBandeira} disabled={ocupado} className="cmd-botao"><Plus size={16} aria-hidden/> Adicionar bandeira</button>
          </div>
        )}
      </section>

      {editor && createPortal(
        <EditorMaquininha editor={editor} mudar={setEditor} max={maxEditor} bandeiras={cfg.bandeiras} semExcecao={bandeirasSemExcecao}
          excecaoNova={excecaoNova} escolherExcecao={setExcecaoNova} ocupado={ocupado} erro={erroEditor} fechar={fecharEditor} salvar={() => void salvarEditor()}/>,
        document.body)}

      {confirmacao && createPortal(
        <ConfirmDialog open title={confirmacao.titulo} message={confirmacao.mensagem}
          confirmLabel={confirmacao.rotulo} variant={confirmacao.variante}
          onCancel={() => setConfirmacao(null)}
          onConfirm={() => { const a = confirmacao.acao; setConfirmacao(null); a(); }}/>,
        document.body)}
    </>
  );
}

/** Gaveta da maquininha: nome, parcelas, tabela padrão e o que muda por bandeira. */
function EditorMaquininha({ editor, mudar, max, bandeiras, semExcecao, excecaoNova, escolherExcecao, ocupado, erro, fechar, salvar }: {
  editor: Editor;
  mudar: (e: Editor) => void;
  max: number;
  bandeiras: BandeiraCartao[];
  semExcecao: BandeiraCartao[];
  excecaoNova: string;
  escolherExcecao: (id: string) => void;
  ocupado: boolean;
  erro: string;
  fechar: () => void;
  salvar: () => void;
}) {
  useScrollLock();
  function tirarExcecao(id: string) {
    const resto = { ...editor.excecoes };
    delete resto[id];
    mudar({ ...editor, excecoes: resto });
  }
  function novaExcecao() {
    mudar({ ...editor, excecoes: { ...editor.excecoes, [excecaoNova]: {
      debito: editor.padraoGrade.debito,
      credito: Array.from({ length: max }, (_, i) => editor.padraoGrade.credito[i] ?? ''),
    } } });
    escolherExcecao('');
  }
  return (
    <Gaveta titulo={editor.id ? 'Editar maquininha' : 'Nova maquininha'} aoFechar={fechar} className="larga">
      <form className="gaveta-form" noValidate onKeyDown={avancarComEnter} onSubmit={e => { e.preventDefault(); salvar(); }}>
        <div className="gaveta-corpo">
          <div className="cf-nome-max">
            <label className="pc-campo"><span>Nome</span>
              <input value={editor.nome} onChange={e => mudar({ ...editor, nome: e.target.value })} placeholder="Ex: InfinitePay" autoComplete="off" aria-required/>
            </label>
            <label className="pc-campo"><span>Máx. de parcelas</span>
              <input value={editor.max} inputMode="numeric" autoComplete="off"
                onChange={e => mudar({ ...editor, max: e.target.value.replace(/\D/g, '').slice(0, 2) })}/>
            </label>
          </div>
          <section className="cf-bloco">
            <h3>Tabela padrão</h3>
            <GradeEditor grade={editor.padraoGrade} max={max} desabilitado={ocupado} onChange={g => mudar({ ...editor, padraoGrade: g })}/>
          </section>
          <section className="cf-bloco">
            <h3>Exceções por bandeira</h3>
            <p className="cf-apoio">Preencha só o que muda; o que ficar vazio usa a tabela padrão.</p>
            {Object.entries(editor.excecoes).map(([bid, g]) => {
              const nome = bandeiras.find(x => x.id === bid)?.nome ?? 'Bandeira';
              return (
                <div key={bid} className="cf-excecao">
                  <div className="cf-bloco-topo">
                    <b>{nome}</b>
                    <button type="button" disabled={ocupado} className="cmd-botao pequeno" aria-label={`Remover exceção de ${nome}`} onClick={() => tirarExcecao(bid)}>
                      <Trash2 size={14} aria-hidden/> Remover exceção
                    </button>
                  </div>
                  <GradeEditor grade={g} max={max} desabilitado={ocupado} vazioOk
                    onChange={ng => mudar({ ...editor, excecoes: { ...editor.excecoes, [bid]: ng } })}/>
                </div>
              );
            })}
            {semExcecao.length > 0 && (
              <div className="cf-bandeira nova">
                <select value={excecaoNova} onChange={e => escolherExcecao(e.target.value)} className="pc-entrada" aria-label="Bandeira da exceção">
                  <option value="">Escolha uma bandeira…</option>
                  {semExcecao.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
                </select>
                <button type="button" disabled={!excecaoNova || ocupado} className="cmd-botao" onClick={novaExcecao}><Plus size={16} aria-hidden/> Adicionar exceção</button>
              </div>
            )}
          </section>
          {erro && <p className="pc-nota rosa" role="alert">{erro}</p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" onClick={fechar} disabled={ocupado} className="cmd-botao">Cancelar</button>
          <button type="submit" disabled={ocupado} className="cmd-botao cheio">
            {ocupado && <Loader2 size={16} className="animate-spin" aria-hidden/>}{ocupado ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}
