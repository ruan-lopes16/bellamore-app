'use client';

/**
 * @file observacoes/EditorObservacao.tsx
 * Formulário da observação de uma cliente em um procedimento. Quem abre usa `useEditorObservacao()`:
 * `editar(alvo)` mostra a gaveta e `editor` é o elemento a colocar na tela.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Bell, Camera, ListChecks, Minus, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { EntradaData } from '@/components/EntradaData';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Gaveta } from '@/components/Gaveta';
import { usePermissoes } from '@/components/PermissoesProvider';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { resolverCategoriaServico } from '@shared/categorias';
import {
  LADOS, MODELOS_CILIOS, MM_MAX, MM_MIN, NOMES_TONS, SITUACOES, TONS,
  ajustarMm, ajustarTempo, arrumarAndamento, campoDoModelo, comValor, curvaturaDe, escolherOpcao, exemploEmAndamento, origemDaCategoria,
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
import { apagarFotosObs, atualizarObservacoes, enviarFotoObs, reduzirFoto, useModelosObs } from './useObservacoes';

export type AlvoObs = { cliente: ClienteObs; item: ObservacaoDoServico };

export function useEditorObservacao(): { editar: (a: AlvoObs) => void; editor: ReactNode; aberto: boolean } {
  const [alvo, setAlvo] = useState<AlvoObs | null>(null);
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  return {
    editar: setAlvo, aberto: alvo !== null,
    editor: (
      <>
        {alvo && <EditorObservacao {...alvo} aoFechar={() => setAlvo(null)}
          aoSalvar={texto => { setAlvo(null); setAviso({ chave: Date.now(), texto }); }} />}
        <AvisoTela aviso={aviso} sair={() => setAviso(null)} />
      </>
    ),
  };
}

/** Escolha em pílulas. */
function Opcoes({ rotulo, opcoes, marcada, aoEscolher }: {
  rotulo: string; opcoes: readonly (string | { valor: string; rotulo: string })[]; marcada: (o: string) => boolean; aoEscolher: (o: string) => void;
}) {
  return (
    <div className="pc-filtros" role="group" aria-label={rotulo}>
      {opcoes.map(o => {
        const { valor, rotulo: nome } = typeof o === 'string' ? { valor: o, rotulo: o } : o;
        return <button key={valor} type="button" aria-pressed={marcada(valor)} onClick={() => aoEscolher(valor)}>{nome}</button>;
      })}
    </div>
  );
}

/** Menos, valor e mais. */
function Contador({ texto, menos, mais, aoMudar, semMenos }: { texto: string; menos: string; mais: string; aoMudar: (d: number) => void; semMenos?: boolean }) {
  return (
    <span className="cmd-qtd obs-contador">
      <button type="button" aria-label={menos} disabled={semMenos} onClick={() => aoMudar(-1)}><Minus size={16} /></button>
      <b aria-live="polite">{texto}</b>
      <button type="button" aria-label={mais} onClick={() => aoMudar(1)}><Plus size={16} /></button>
    </span>
  );
}

function EditorDaMistura({ nome, valor: f, aoMudar }: { nome: string; valor: Formula; aoMudar: (f: Formula) => void }) {
  const trocar = (n: number, novo: Partial<Formula['itens'][number]>) => aoMudar({ ...f, itens: f.itens.map((i, k) => (k === n ? { ...i, ...novo } : i)) });
  return (
    <>
      <input className="pc-entrada" value={f.marca} placeholder="Marca ou nome da tintura" aria-label={`Marca de ${nome}`} autoComplete="off" onChange={e => aoMudar({ ...f, marca: e.target.value })} />
      {f.itens.map((i, n) => (
        <div key={n} className="obs-cor">
          <i style={{ background: TONS[i.n] ?? 'var(--color-ink4)' }} aria-hidden />
          <select className="pc-entrada" value={i.n} aria-label={`Cor ${n + 1}`} onChange={e => trocar(n, { n: e.target.value })}>
            {(NOMES_TONS.includes(i.n) ? NOMES_TONS : [...NOMES_TONS, i.n]).map(t => <option key={t}>{t}</option>)}
          </select>
          <Contador texto={`${i.p} ${i.p === 1 ? 'parte' : 'partes'}`} menos="Menos uma parte" mais="Mais uma parte" semMenos={i.p < 2}
            aoMudar={d => trocar(n, { p: Math.min(9, Math.max(1, i.p + d)) })} />
          <button type="button" className="cmd-icone" aria-label={`Tirar ${i.n}`} onClick={() => aoMudar({ ...f, itens: f.itens.filter((_, k) => k !== n) })}><X size={17} /></button>
        </div>
      ))}
      {f.itens.length > 1 && <FaixaDeCor itens={f.itens} />}
      <button type="button" className="pc-link" onClick={() => aoMudar(maisUmaCor(f))}><Plus size={16} />{f.itens.length ? 'Misturar outra cor' : 'Escolher a cor'}</button>
    </>
  );
}

function EditorDoMapa({ campo, campos, valores, aoMudar }: { campo: CampoComDono; campos: CampoComDono[]; valores: Valores; aoMudar: (m: MapaCilios) => void }) {
  const m = valorDe(campo, valores) as MapaCilios | null;
  const doModelo = campoDoModelo(campos);
  const modelo = doModelo ? (valorDe(doModelo, valores) as string | null) : null;
  const curvatura = curvaturaDe(campos, valores);
  return (
    <>
      {!doModelo ? (
        <Opcoes rotulo="Começar de um modelo" opcoes={Object.keys(MODELOS_CILIOS)} marcada={o => mapaIgualAoModelo(m, o)} aoEscolher={o => aoMudar(mapaDoModelo(o))} />
      ) : m && modelo && MODELOS_CILIOS[modelo] && (mapaIgualAoModelo(m, modelo)
        ? <small>Medidas do modelo {modelo}. Mude só o que for diferente nela.</small>
        : <button type="button" className="pc-link" onClick={() => aoMudar(mapaDoModelo(modelo))}><RotateCcw size={15} />Voltar às medidas do modelo {modelo}</button>)}
      {m ? (
        <>
          <div className={`mapa-cilios editar${m.iguais ? ' um' : ''}`}>
            {(m.iguais ? ['d'] as const : ['d', 'e'] as const).map(lado => (
              <figure key={lado}>
                <figcaption>{m.iguais ? 'Os dois olhos' : NOME_DO_OLHO[lado]}</figcaption>
                <OlhoCilios mm={m[lado]} lado={lado} curvatura={curvatura} />
                <div className="mapa-mm">
                  {ordemDoOlho(lado).map(i => (
                    <span key={i}>
                      <button type="button" aria-label={`Aumentar parte ${i + 1}`} disabled={m[lado][i] >= MM_MAX} onClick={() => aoMudar(ajustarMm(m, lado, i, 1))}><Plus size={15} /></button>
                      <b>{m[lado][i]}</b>
                      <button type="button" aria-label={`Diminuir parte ${i + 1}`} disabled={m[lado][i] <= MM_MIN} onClick={() => aoMudar(ajustarMm(m, lado, i, -1))}><Minus size={15} /></button>
                    </span>
                  ))}
                </div>
                <CantosDoOlho lado={lado} />
              </figure>
            ))}
          </div>
          <label className="pc-marcar obs-iguais"><input type="checkbox" checked={m.iguais} onChange={e => aoMudar(igualarOlhos(m, e.target.checked))} />Os dois olhos iguais</label>
        </>
      ) : <small>Escolha {doModelo ? 'o modelo acima' : 'um modelo'} para começar e ajuste os milímetros.</small>}
    </>
  );
}

function EditorDaMedida({ valor, unidade, rotuloId, aoMudar }: { valor: number | null; unidade?: string; rotuloId: string; aoMudar: (n: number | null) => void }) {
  const [texto, setTexto] = useState(valor === null ? '' : String(valor).replace('.', ','));
  return (
    <span className="obs-medida">
      <input className="pc-entrada" value={texto} inputMode="decimal" autoComplete="off" aria-labelledby={rotuloId}
        onChange={e => { const t = e.target.value.trim(); if (t && lerMedida(t) === null) return; setTexto(t); aoMudar(lerMedida(t)); }} />
      {unidade && <span>{unidade}</span>}
    </span>
  );
}

/** Um campo do modelo, com o controle do tipo dele. */
function CampoEditavel({ campo, campos, valores, mudar, foto }: {
  campo: CampoComDono; campos: CampoComDono[]; valores: Valores; mudar: (v: Valores) => void;
  foto: { local?: string; preparando: boolean; escolher: (a: File) => void };
}) {
  const id = useId();
  const v = valorDe(campo, valores);
  const grava = (x: ValorObs | null) => mudar(comValor(valores, campo.id, x));
  const rotulo = <span id={id} className="obs-rotulo">{campo.nome}{campo.aviso && <Bell size={13} aria-label="Sai no aviso" />}</span>;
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
        <span className="obs-tempo-editar">
          <Contador texto={v === null ? 'Sem tempo' : `${v} min`} menos="Menos 1 minuto" mais="Mais 1 minuto" semMenos={v === null} aoMudar={d => grava(ajustarTempo(v as number | null, d))} />
          <Opcoes rotulo={`${campo.nome} em minutos`} opcoes={['5', '8', '10', '12', '15', '20']} marcada={o => v === Number(o)} aoEscolher={o => grava(v === Number(o) ? null : Number(o))} />
        </span>
      );
      break;
    case 'medida': controle = <EditorDaMedida valor={v as number | null} unidade={campo.un} rotuloId={id} aoMudar={grava} />; break;
    case 'formula': {
      // A marca vem como foi digitada: `valorDe` tira os espaços das pontas e atrapalharia quem escreve.
      const marca = (valores[campo.id] as Partial<Formula> | undefined)?.marca ?? '';
      controle = <EditorDaMistura nome={campo.nome} valor={{ marca, itens: (v as Formula | null)?.itens ?? [] }} aoMudar={grava} />;
      break;
    }
    case 'mapa': controle = <EditorDoMapa campo={campo} campos={campos} valores={valores} aoMudar={grava} />; break;
    case 'foto':
      controle = v ? (
        <span className="obs-foto-editar"><FotoObs caminho={v as string} nome={campo.nome} local={foto.local} />
          <button type="button" className="cmd-botao pequeno" onClick={() => grava(null)}><Trash2 size={15} />Tirar</button></span>
      ) : (
        <label className="cmd-botao obs-escolher-foto" aria-busy={foto.preparando}><Camera size={18} />{foto.preparando ? 'Abrindo...' : 'Escolher foto'}
          <input type="file" accept="image/*" className="sr-only" aria-labelledby={id} disabled={foto.preparando}
            onChange={e => { const a = e.target.files?.[0]; e.target.value = ''; if (a) foto.escolher(a); }} /></label>
      );
      break;
    default:
      controle = <input className="pc-entrada" value={(valores[campo.id] as string | undefined) ?? ''} maxLength={500} autoComplete="off" aria-labelledby={id} onChange={e => grava(e.target.value)} />;
  }
  return <div className="pc-campo obs-campo">{rotulo}{controle}</div>;
}

/** O que está acontecendo, onde, de que lado, por quê, o que fazer e até quando. */
function FormAndamento({ inicial, categoria, aoVoltar, aoConfirmar }: {
  inicial: EmAndamento; categoria: string; aoVoltar: () => void; aoConfirmar: (x: EmAndamento) => void;
}) {
  const [x, setX] = useState(inicial);
  const hoje = hojeBRT();
  const ex = exemploEmAndamento(categoria);
  const por = (campo: Partial<EmAndamento>) => setX(a => ({ ...a, ...campo }));
  const prazos = [{ valor: '', rotulo: 'Sem prazo' }, ...[30, 60, 90].map(n => ({ valor: somarDias(hoje, n), rotulo: `${n} dias` }))];
  return (
    <div className="obs-form-andamento">
      <div className="pc-campo">O que está acontecendo
        <Opcoes rotulo="O que está acontecendo" opcoes={SITUACOES} marcada={o => x.oque === o} aoEscolher={o => por({ oque: x.oque === o ? '' : o })} />
        <input className="pc-entrada" autoFocus value={x.oque} maxLength={120} placeholder="Ou escreva do seu jeito" aria-label="O que está acontecendo" autoComplete="off" onChange={e => por({ oque: e.target.value })} />
      </div>
      <div className="obs-onde">
        <label className="pc-campo">Onde<input value={x.onde} maxLength={120} placeholder={ex.onde} autoComplete="off" onChange={e => por({ onde: e.target.value })} /></label>
        <div className="pc-campo">Lado<Opcoes rotulo="Lado" opcoes={LADOS} marcada={o => x.lado === o} aoEscolher={o => por({ lado: x.lado === o ? '' : o as EmAndamento['lado'] })} /></div>
      </div>
      <label className="pc-campo">Motivo<input value={x.motivo} maxLength={300} placeholder="Por que está assim" autoComplete="off" onChange={e => por({ motivo: e.target.value })} /></label>
      <label className="pc-campo">O que fazer ou evitar<input value={x.cuidado} maxLength={300} placeholder={ex.cuidado} autoComplete="off" onChange={e => por({ cuidado: e.target.value })} /></label>
      <div className="pc-campo">Até quando
        <span className="obs-prazo">
          <Opcoes rotulo="Até quando" opcoes={prazos} marcada={o => (x.ate ?? '') === o} aoEscolher={o => por({ ate: o || null })} />
          <EntradaData className="pc-entrada" value={x.ate ?? ''} min={hoje} aria-label="Data do prazo" onChange={e => por({ ate: e.target.value || null })} />
        </span>
      </div>
      <div className="obs-form-pe">
        <button type="button" className="cmd-botao" onClick={aoVoltar}>Voltar</button>
        <button type="button" className="cmd-botao cheio" disabled={!x.oque.trim()} onClick={() => aoConfirmar(arrumarAndamento(x))}>Pronto</button>
      </div>
    </div>
  );
}

function EditorObservacao({ cliente, item, aoFechar, aoSalvar }: AlvoObs & { aoFechar: () => void; aoSalvar: (texto: string) => void }) {
  useScrollLock();
  const { pode } = usePermissoes();
  const router = useRouter();
  const { empresaId, modelos, servicos } = useModelosObs();
  const { servico, campos } = item;
  const [antes] = useState(() => (item.observacao ? { valores: item.observacao.valores, andamento: item.observacao.andamento } : null));
  const [valores, setValores] = useState<Valores>(antes?.valores ?? {});
  const [andamento, setAndamento] = useState<EmAndamento[]>(antes?.andamento ?? []);
  const [emEdicao, setEmEdicao] = useState<EmAndamento | null>(null);
  /** Fotos escolhidas agora: só vão para o armazenamento ao salvar. */
  const [fotos, setFotos] = useState<Record<string, { blob: Blob; url: string }>>({});
  const [preparando, setPreparando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [saida, setSaida] = useState<(() => void) | null>(null);
  const enviadas = useRef(new Set<string>());
  const urls = useRef<string[]>([]);
  useEffect(() => () => { for (const u of urls.current) URL.revokeObjectURL(u); }, []);

  const rascunho = { valores: valoresParaGravar(campos, valores), andamento };
  const mudancas = mudancasParaGravar(campos, antes, rascunho);
  const mudou = mudancas.length > 0 || emEdicao !== null;
  const noAviso = linhasDaObservacao([{ ...item, observacao: { id: '', cliente_id: cliente.id, servico_id: servico.id, ...rascunho, atualizado_em: '', autor: null } }], hojeBRT());
  const usam = servicosQueUsam(modelos, servicos, servico.id);
  const chaveCat = origemDaCategoria(servico);
  const doServico = campos.filter(c => c.dono === 'servico'), daCategoria = campos.filter(c => c.dono === 'categoria');
  const nomeCategoria = (servico.personalizada?.nome ?? resolverCategoriaServico(servico.categoria, null, []).label).toLowerCase();
  const exemplo = exemploEmAndamento(chaveCat).exemplo;

  /** Sair com algo digitado pede confirmação. */
  function sair(destino: () => void) {
    if (salvando) return;
    if (mudou) setSaida(() => destino); else destino();
  }

  async function escolherFoto(campo: CampoComDono, arquivo: File) {
    if (!empresaId) return;
    setPreparando(campo.id); setErro('');
    try {
      const blob = await reduzirFoto(arquivo);
      const caminho = caminhoFotoObs(empresaId, cliente.id, novoUuid());
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      setFotos(f => ({ ...f, [caminho]: { blob, url } }));
      setValores(v => comValor(v, campo.id, caminho));
    } catch (e) {
      setErro((e as Error).message);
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
        await enviarFotoObs(p, fotos[p].blob);
        enviadas.current.add(p);
      }
      await salvarObservacao(createClient(), { clienteId: cliente.id, servicoId: servico.id, rascunho, mudancas, base: item.observacao?.atualizado_em ?? null });
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
      return;
    }
    // A gravação já valeu: apagar foto antiga e atualizar as telas não pode virar erro aqui.
    const ficaram = new Set(fotosDe(rascunho.valores));
    void apagarFotosObs([...fotosDe(antes?.valores ?? {}), ...enviadas.current].filter(p => !ficaram.has(p)));
    await atualizarObservacoes().catch(() => {});
    aoSalvar(`Observação de ${primeiroNome(cliente.nome)} salva para os próximos horários.`);
  }

  const secao = (titulo: string, lista: CampoComDono[]) => lista.length > 0 && (
    <section>
      <h3>{titulo}</h3>
      {lista.map(c => (
        <CampoEditavel key={c.id} campo={c} campos={campos} valores={valores} mudar={setValores}
          foto={{ local: fotos[valores[c.id] as string]?.url, preparando: preparando === c.id, escolher: a => void escolherFoto(c, a) }} />
      ))}
    </section>
  );

  // Os eventos de um portal sobem pela árvore do React: sem parar aqui, Enter e atalhos chegariam ao
  // formulário ou à grade que abriu esta janela.
  return createPortal(
    <div className="contents" onKeyDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <Gaveta titulo={servico.nome} rotulo={`Observação de ${cliente.nome} em ${servico.nome}`} focoNoFechar className="obs-gaveta" aoFechar={() => sair(aoFechar)}
        apoio={`${cliente.nome}${usam.length ? `. Vale também para ${usam.map(u => u.nome.toLowerCase()).join(' e ')}` : ''}`}>
        <div className="gaveta-corpo obs-form">
          <section>
            <div className="obs-secao-topo">
              <h3>Em andamento</h3>
              {!emEdicao && (
                <button type="button" className="pc-link" onClick={() => setEmEdicao({ id: `g${novoUuid().slice(0, 8)}`, oque: '', onde: '', lado: '', motivo: '', cuidado: '', desde: hojeBRT(), ate: null })}>
                  <Plus size={16} />Adicionar
                </button>
              )}
            </div>
            {andamento.filter(x => x.id !== emEdicao?.id).map(x => (
              <div key={x.id} className="obs-andamento-linha">
                <AndamentoVer x={x} />
                <span>
                  <button type="button" className="cmd-icone" aria-label={`Editar ${x.oque}`} disabled={!!emEdicao} onClick={() => setEmEdicao(x)}><Pencil size={17} /></button>
                  <button type="button" className="cmd-icone" aria-label={`Remover ${x.oque}`} disabled={!!emEdicao} onClick={() => setAndamento(l => l.filter(i => i.id !== x.id))}><Trash2 size={17} /></button>
                </span>
              </div>
            ))}
            {emEdicao && (
              <FormAndamento key={emEdicao.id} inicial={emEdicao} categoria={chaveCat} aoVoltar={() => setEmEdicao(null)}
                aoConfirmar={x => { setAndamento(l => (l.some(i => i.id === x.id) ? l.map(i => (i.id === x.id ? x : i)) : [...l, x])); setEmEdicao(null); }} />
            )}
            {!andamento.length && !emEdicao && <p className="obs-dica">Algo por um tempo, com lado, motivo e prazo.{exemplo && ` Exemplo: ${exemplo}.`}</p>}
          </section>
          {secao(servico.nome, doServico)}
          {secao(`Todo serviço de ${nomeCategoria}`, daCategoria)}
          {!campos.length && <p className="obs-dica">Este serviço ainda não tem campos.</p>}
          {pode('servicos.gerenciar') && (
            <button type="button" className="pc-link" onClick={() => sair(() => { aoFechar(); router.push(`/servicos?aba=observacoes&servico=${servico.id}`); })}>
              <ListChecks size={16} />Mudar os campos deste serviço
            </button>
          )}
        </div>
        {erro && <p role="alert" className="obs-erro obs-erro-pe">{erro}</p>}
        <div className="gaveta-pe obs-pe">
          <div>
            <small>{noAviso.length ? 'No aviso antes do horário' : 'Preencha um campo com sino para ele sair no aviso'}</small>
            {noAviso.length > 0 && <p>{noAviso.map(l => l.texto).join('. ')}</p>}
          </div>
          <button type="button" className="cmd-botao" disabled={salvando} onClick={() => sair(aoFechar)}>Cancelar</button>
          <button type="button" className="cmd-botao cheio" disabled={salvando || !!emEdicao || !!preparando} onClick={() => void salvar()}>{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </Gaveta>
      <ConfirmDialog open={!!saida} variant="warning" title="Sair sem salvar?" message="O que você mudou nesta observação será perdido."
        confirmLabel="Sair sem salvar" cancelLabel="Continuar editando" onCancel={() => setSaida(null)} onConfirm={() => { const ir = saida; setSaida(null); ir?.(); }} />
    </div>,
    document.body,
  );
}
