'use client';

/**
 * @file observacoes/LeituraObservacao.tsx
 * A observação de uma cliente na tela: o que está em andamento, os campos preenchidos e o resumo em
 * linhas. `ObservacoesDoHorario` é o bloco completo do atendimento e do agendamento.
 */
import { useState } from 'react';
import { CalendarDays, Check, CircleAlert, Hourglass, NotebookPen, Pencil, Plus, Sprout } from 'lucide-react';
import { usePermissoes } from '@/components/PermissoesProvider';
import { Sk } from '@/components/Skeleton';
import {
  TONS, andamentoEmTexto, curvaturaDe, ddmm, diferencas, linhasDaObservacao, motivoEPrazo, prazoVenceu, temAnotacao, valorDe, valorEmTexto,
  type CampoComDono, type EmAndamento, type Formula, type LinhaResumo, type MapaCilios, type ObservacaoDoServico, type Valores,
} from '@shared/observacoes';
import { salvarObservacao } from '@shared/observacoes-consultas';
import { chaveDiaBRT, hojeBRT, somarDias } from '@shared/periodos';
import { primeiroNome } from '@shared/saudacao';
import { createClient } from '@/lib/supabase/client';
import { MapaDosCilios } from './OlhoCilios';
import { useEditorObservacao, type AlvoObs } from './EditorObservacao';
import { atualizarObservacoes, useFotoObs, useObservacoes } from './useObservacoes';

export type ClienteObs = { id: string; nome: string };

const corDoTom = (nome: string) => TONS[nome] ?? 'var(--color-ink4)';

/** Faixa com a proporção de cada cor da mistura. */
export function FaixaDeCor({ itens }: { itens: Formula['itens'] }) {
  return <span className="obs-faixa-cor" aria-hidden>{itens.map((i, n) => <i key={n} style={{ flex: i.p, background: corDoTom(i.n) }} />)}</span>;
}

export function FotoObs({ caminho, nome, local }: { caminho: string; nome: string; local?: string }) {
  const { url, erro } = useFotoObs(local ? null : caminho);
  if (erro) return <span className="obs-foto-falha">Não foi possível abrir a foto.</span>;
  const src = local ?? url;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="obs-foto" src={src} alt={nome} /> : <Sk className="obs-foto" />;
}

/** Algo temporário: o que não pode passar batido no atendimento. */
export function AndamentoVer({ x, aoTerminar, aoProrrogar, ocupado }: {
  x: EmAndamento; aoTerminar?: () => void; aoProrrogar?: () => void; ocupado?: boolean;
}) {
  const hoje = hojeBRT();
  const venceu = prazoVenceu(x, hoje);
  const Icone = venceu ? Hourglass : x.oque === 'Deixando crescer' ? Sprout : CircleAlert;
  return (
    <div className={`obs-andamento${venceu ? ' venceu' : ''}`}>
      <Icone size={20} aria-hidden />
      <div>
        <b>{andamentoEmTexto(x)}</b>
        {x.cuidado && <p>{x.cuidado}.</p>}
        <small>{motivoEPrazo(x, hoje)}</small>
        {venceu && aoTerminar && aoProrrogar && (
          <span className="obs-andamento-acoes">
            <button type="button" className="cmd-botao pequeno" disabled={ocupado} onClick={aoTerminar}><Check size={15} />Acabou</button>
            <button type="button" className="cmd-botao pequeno" disabled={ocupado} onClick={aoProrrogar}>Mais 30 dias</button>
          </span>
        )}
      </div>
    </div>
  );
}

/** O valor de um campo, com o desenho próprio de cada tipo. */
function ValorDoCampo({ campo, valores, curvatura }: { campo: CampoComDono; valores: Valores; curvatura?: string }) {
  const v = valorDe(campo, valores);
  if (campo.tipo === 'mapa') return <MapaDosCilios mapa={v as MapaCilios} curvatura={curvatura} />;
  if (campo.tipo === 'foto') return <FotoObs caminho={v as string} nome={campo.nome} />;
  if (campo.tipo === 'tempo') return <span className="obs-tempo"><b>{v as number}</b> min</span>;
  if (campo.tipo === 'formula') {
    const f = v as Formula;
    return (
      <span className="obs-mistura">
        {f.itens.length > 0 && <FaixaDeCor itens={f.itens} />}
        <span>
          {f.itens.length > 1 ? f.itens.map((i, n) => <span key={n}>{n > 0 && ' + '}<b>{i.p}</b> {i.n}</span>) : <b>{f.itens[0]?.n ?? f.marca}</b>}
          {f.marca && f.itens.length > 0 && <small>{f.marca}</small>}
        </span>
      </span>
    );
  }
  return <>{valorEmTexto(campo, valores)}</>;
}

/** Tudo o que está em andamento e os campos preenchidos. `soAviso` mostra só o que vai no aviso. */
export function CorpoDaObservacao({ item, clienteId, soAviso = false }: { item: ObservacaoDoServico; clienteId: string; soAviso?: boolean }) {
  const { pode } = usePermissoes();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const { observacao: o, campos } = item;
  if (!o) return null;
  const todos = campos.filter(c => valorDe(c, o.valores) !== null);
  const doAviso = soAviso ? todos.filter(c => c.aviso) : todos;
  // Nada marcado para o aviso: melhor mostrar tudo do que um bloco vazio.
  const preenchidos = doAviso.length || o.andamento.length ? doAviso : todos;
  const largo = (c: CampoComDono) => ['mapa', 'formula', 'foto'].includes(c.tipo) || valorEmTexto(c, o.valores).length > 22;

  async function mudar(andamento: EmAndamento[]) {
    if (ocupado) return;
    setOcupado(true); setErro('');
    try {
      const antes = { valores: o!.valores, andamento: o!.andamento };
      const depois = { valores: o!.valores, andamento };
      await salvarObservacao(createClient(), { clienteId, servicoId: item.servico.id, rascunho: depois, mudancas: diferencas(campos, antes, depois), base: o!.atualizado_em });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      await atualizarObservacoes();
      setOcupado(false);
    }
  }

  return (
    <>
      {o.andamento.map(x => (
        <AndamentoVer key={x.id} x={x} ocupado={ocupado}
          aoTerminar={pode('clientes.editar') ? () => void mudar(o.andamento.filter(i => i.id !== x.id)) : undefined}
          aoProrrogar={() => void mudar(o.andamento.map(i => (i.id === x.id ? { ...i, ate: somarDias(hojeBRT(), 30) } : i)))} />
      ))}
      {erro && <p role="alert" className="obs-erro">{erro}</p>}
      {preenchidos.length > 0 && (
        <dl className="obs-campos">
          {preenchidos.map(c => (
            <div key={c.id} className={largo(c) ? 'largo' : undefined}>
              <dt>{c.nome}</dt><dd><ValorDoCampo campo={c} valores={o.valores} curvatura={curvaturaDe(campos, o.valores)} /></dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

const ICONE_DA_LINHA = { recado: CalendarDays, andamento: CircleAlert, campos: NotebookPen } as const;

/** Uma ou poucas linhas, para onde não cabe o bloco (Início e Comanda). */
export function LinhasDaObservacao({ linhas }: { linhas: LinhaResumo[] }) {
  return (
    <>
      {linhas.map((l, i) => {
        const Icone = ICONE_DA_LINHA[l.tipo];
        return <span key={i} className={`obs-linha ${l.tipo}`}><Icone size={16} aria-hidden /><span>{l.texto}</span></span>;
      })}
    </>
  );
}

/** Resumo de um atendimento em linhas. Com observação sem nada marcado para o aviso, diz que ela existe. */
export function resumoDoHorario(itens: ObservacaoDoServico[], recado?: string | null): LinhaResumo[] {
  const l = linhasDaObservacao(itens, hojeBRT(), recado);
  const semMarcado = !l.some(x => x.tipo !== 'recado') && itens.some(temAnotacao);
  return !semMarcado ? l : [...l, { tipo: 'campos', texto: 'Tem observação. Toque para ver.' }];
}

/** O sinal no cartão da agenda: o que está em andamento ou só que há algo escrito. */
export function marcaDaObservacao(itens: ObservacaoDoServico[], recado?: string | null): { texto: string; andamento: boolean } | null {
  const x = itens.flatMap(i => i.observacao?.andamento ?? [])[0];
  if (x) return { texto: andamentoEmTexto(x), andamento: true };
  if (itens.some(temAnotacao)) return { texto: 'Tem observação', andamento: false };
  return recado?.trim() ? { texto: 'Tem observação deste horário', andamento: false } : null;
}

/**
 * Bloco completo das observações de um atendimento: o recado do horário e uma observação por
 * procedimento, com editar e anotar. Sem a 115, sobra só o recado, como antes.
 */
export function ObservacoesDoHorario({ cliente, servicoIds, recado, soAviso = false, aoEditar }: {
  cliente: ClienteObs; servicoIds: string[]; recado?: string | null;
  /** Só o que está em andamento e o que vai no aviso (ao agendar). */
  soAviso?: boolean;
  /** Dentro de um `<dialog>` nativo, que cobriria o formulário: quem abriu fecha o diálogo e edita. */
  aoEditar?: (alvo: AlvoObs) => void;
}) {
  const { pode } = usePermissoes();
  const obs = useObservacoes([cliente.id]);
  const proprio = useEditorObservacao();
  const editar = aoEditar ?? proprio.editar;
  const texto = recado?.trim();

  if (!obs.disponivel && !obs.carregando && !obs.erro) return texto ? <p className="atd-nota">{texto}</p> : null;

  const nota = texto && <p className="pc-nota obs-recado"><CalendarDays size={18} aria-hidden /><span><b>Só neste horário:</b> {texto}</span></p>;
  if (obs.erro) {
    return <>{nota}<div className="obs-bloco"><p role="alert" className="obs-erro">{obs.erro}</p><button type="button" className="cmd-botao pequeno" onClick={obs.recarregar}>Tentar de novo</button></div></>;
  }
  if (obs.carregando) {
    return <>{nota}<div className="obs-bloco" role="status" aria-label="Carregando a observação"><Sk className="h-4 w-40" /><Sk className="h-12 w-full mt-3" /></div></>;
  }
  const itens = obs.de(cliente.id, servicoIds);
  const podeAnotar = pode('clientes.editar');

  return (
    <>
      {nota}
      {itens.map(item => {
        const o = temAnotacao(item) ? item.observacao : null;
        const outro = item.feitos.find(f => f.id !== item.servico.id);
        const titulo = itens.length > 1 ? item.servico.nome : 'Observação deste serviço';
        return (
          <section key={item.servico.id} className="obs-bloco" aria-label={itens.length > 1 ? `Observação de ${item.servico.nome}` : titulo}>
            <header>
              <h4>{titulo}</h4>
              {o && podeAnotar && <button type="button" className="pc-link" aria-haspopup="dialog" onClick={() => editar({ cliente, item })}><Pencil size={15} />Editar</button>}
            </header>
            {o ? (
              <>
                <CorpoDaObservacao item={item} clienteId={cliente.id} soAviso={soAviso} />
                <p className="obs-rodape">
                  Atualizada em {ddmm(chaveDiaBRT(o.atualizado_em))}{o.autor && ` por ${primeiroNome(o.autor)}`}.{outro && ` É a mesma de ${item.servico.nome.toLowerCase()}.`}
                </p>
              </>
            ) : (
              <div className="obs-vazio">
                <p>Nada anotado para {primeiroNome(cliente.nome)} neste serviço.{podeAnotar && ' O que você escrever aqui volta em todo horário dela.'}</p>
                {podeAnotar && <button type="button" className="cmd-botao pequeno" aria-haspopup="dialog" onClick={() => editar({ cliente, item })}><Plus size={16} />Anotar</button>}
              </div>
            )}
          </section>
        );
      })}
      {proprio.editor}
    </>
  );
}
