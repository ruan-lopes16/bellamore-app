'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { History, Info, Search, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { BarraSalvar } from '@/components/BarraSalvar';
import { Alternador, Interruptor } from '@/components/Campos';
import { CampoBusca } from '@/components/CampoBusca';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Retrato } from '@/components/Retrato';
import { Sk } from '@/components/Skeleton';
import { Vazio } from '@/components/Vazio';
import { ErroDeCarga } from '@/app/(app)/estoque/pecas';
import { usePermissoes } from '@/components/PermissoesProvider';
import {
  CATALOGO_PERMISSOES, GRUPOS_PERMISSAO, aplicarMudancas, chaveMudanca, configVazia, contarExcecoes,
  descreverHistorico, estadoDoMembro, podeConcederChave, podeEditarAlvo, valorDoPapel,
  type ChavePermissao, type ConfigPermissoes, type EstadoExcecao, type LinhaHistorico,
  type MudancaPermissao, type Papel,
} from '@shared/permissoes';
import { carregarConfigPermissoes, carregarHistoricoPermissoes, salvarPermissoes } from '@shared/permissoes-consultas';
import { mensagemErroBanco } from '@shared/erros';

const supabase = createClient();

type Membro = { user_id: string; nome: string; role: 'owner' | 'gestor' | 'profissional' };
type SubAba = 'papel' | 'pessoa' | 'historico';

const SUB_ABAS: { key: SubAba; label: string }[] = [
  { key: 'papel', label: 'Por papel' }, { key: 'pessoa', label: 'Por pessoa' }, { key: 'historico', label: 'Histórico' },
];
const PAPEIS: { key: Papel; label: string }[] = [{ key: 'gestor', label: 'Gestora' }, { key: 'profissional', label: 'Profissional' }];
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Aba Permissões de Configurações. Dona edita tudo; gestora só o papel Profissional e
 * exceções de profissionais (nunca as próprias). Alterações ficam num rascunho até "Salvar",
 * que chama a RPC salvar_permissoes (valida no banco e grava o histórico).
 */
export function PermissoesPanel({ empresaId, meuUserId, membroInicial, aoSujar }: {
  empresaId: string;
  meuUserId: string;
  membroInicial?: string;
  /** Avisa a tela se há rascunho, para ela não sair daqui sem perguntar. */
  aoSujar?: (sujo: boolean) => void;
}) {
  const { isOwner, papel, chaves } = usePermissoes();
  const editor = { isOwner, papel, userId: meuUserId };
  /** A gestora não liga o que ela mesma não tem (salvar_permissoes recusaria). Já gravado ligado pode ficar. */
  const travaLigar = (chave: ChavePermissao, gravadoLigado: boolean) =>
    !podeConcederChave(editor, chaves, chave) && !gravadoLigado;
  const DICA_SEM_CHAVE = 'Você só pode conceder permissões que você mesma tem.';

  const [sub, setSub] = useState<SubAba>(membroInicial ? 'pessoa' : 'papel');
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState<ConfigPermissoes>(configVazia());
  const [membros, setMembros] = useState<Membro[]>([]);
  const [historico, setHistorico] = useState<LinhaHistorico[]>([]);
  const [rascunho, setRascunho] = useState<Record<string, MudancaPermissao>>({});
  const [membroSel, setMembroSel] = useState(membroInicial ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [busca, setBusca] = useState('');
  const refBusca = useRef<HTMLInputElement>(null);
  useAtalhos({ '/': () => refBusca.current?.focus() });
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  /** O que fazer se a pessoa confirmar que quer perder o rascunho. */
  const [descarte, setDescarte] = useState<{ acao: () => void } | null>(null);

  async function carregar() {
    setErroCarga('');
    try {
      const [c, h, rM] = await Promise.all([
        carregarConfigPermissoes(supabase, empresaId),
        carregarHistoricoPermissoes(supabase, empresaId),
        supabase.from('empresa_membros').select('user_id, role, user:users(nome)')
          .eq('empresa_id', empresaId).in('role', ['owner', 'gestor', 'profissional']),
      ]);
      if (rM.error) throw rM.error;
      setCfg(c); setHistorico(h);
      setMembros(((rM.data ?? []) as { user_id: string; role: Membro['role']; user: { nome: string } | null }[])
        .map(m => ({ user_id: m.user_id, role: m.role, nome: m.user?.nome ?? 'Sem nome' }))
        .sort((a, b) => a.nome.localeCompare(b.nome)));
    } catch (e) {
      setErroCarga(mensagemErroBanco(e as Parameters<typeof mensagemErroBanco>[0], 'carregar as permissões'));
    }
    setLoading(false);
  }

  const carregarAgora = useEffectEvent(() => { void carregar(); });
  useEffect(() => { if (empresaId) carregarAgora(); }, [empresaId]);

  const mudancas = useMemo(() => Object.values(rascunho), [rascunho]);
  const sujo = mudancas.length > 0;
  const avisarTela = useEffectEvent((v: boolean) => aoSujar?.(v));
  useEffect(() => { avisarTela(sujo); return () => avisarTela(false); }, [sujo]);
  const visivel = useMemo(() => aplicarMudancas(cfg, mudancas), [cfg, mudancas]);
  const nomes = useMemo(() => Object.fromEntries(membros.map(m => [m.user_id, m.nome])), [membros]);
  const membrosEditaveis = membros.filter(m => podeEditarAlvo(editor, { tipo: 'membro', userId: m.user_id, papel: m.role }));
  // Só alvos que a pessoa pode editar (o membro da URL pode ser ela mesma ou outra gestora).
  const membroAtual = membrosEditaveis.find(m => m.user_id === membroSel);

  function mudar(m: MudancaPermissao) {
    setErro('');
    setRascunho(prev => {
      const k = chaveMudanca(m);
      // Voltar ao valor gravado remove a mudança do rascunho (não conta como "não salva").
      const igualAoGravado = m.tipo === 'papel'
        ? valorDoPapel(cfg, m.alvo, m.chave) === m.permitido
        : (cfg.membros[m.alvo]?.[m.chave] ?? null) === m.permitido;
      const prox = { ...prev };
      if (igualAoGravado) delete prox[k]; else prox[k] = m;
      return prox;
    });
  }

  /** Com rascunho não salvo, trocar de aba ou de pessoa pede confirmação; confirmar descarta o rascunho. */
  function comConfirmacaoDeDescarte(acao: () => void) {
    if (sujo) setDescarte({ acao }); else acao();
  }

  async function salvar() {
    setSalvando(true); setErro('');
    const { error } = await salvarPermissoes(supabase, empresaId, mudancas);
    setSalvando(false);
    if (error) { setErro(mensagemErroBanco(error, 'alterar estas permissões')); return; }
    setRascunho({});
    setAviso(a => ({ chave: (a?.chave ?? 0) + 1, texto: 'Permissões salvas' }));
    await carregar();
  }

  if (loading) {
    return (
      <div aria-hidden>
        <Sk className="h-11 rounded-xl mb-4"/>
        {[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} className="h-14 rounded-xl mb-2"/>)}
      </div>
    );
  }
  if (erroCarga) return <ErroDeCarga tentar={() => { setLoading(true); void carregar(); }}>{erroCarga}</ErroDeCarga>;

  const procura = semAcento(busca.trim());
  const grupos = GRUPOS_PERMISSAO
    .map(grupo => ({
      grupo,
      itens: CATALOGO_PERMISSOES.filter(p => p.grupo === grupo && (!procura || semAcento(`${p.rotulo} ${p.descricao} ${grupo}`).includes(procura))),
    }))
    .filter(g => g.itens.length > 0);
  const campoBusca = <CampoBusca valor={busca} onChange={setBusca} campoRef={refBusca} rotulo="Buscar permissão" dica="Buscar: desconto, comissão, estoque…" className="cf-perm-busca"/>;
  const nada = grupos.length === 0 && (
    <Vazio icone={Search} titulo="Nenhuma permissão com esse nome" acao={<button type="button" className="cmd-botao" onClick={() => setBusca('')}>Limpar busca</button>}/>
  );

  return (
    <div className="cf-perm">
      <Alternador rotulo="O que ver" opcoes={SUB_ABAS} valor={sub} onChange={k => { if (k !== sub) comConfirmacaoDeDescarte(() => setSub(k)); }}/>

      {sub === 'papel' && (
        <>
          {!isOwner && (
            <p className="pc-nota"><Info size={17} aria-hidden/><span>Como gestora, você altera só o papel Profissional e só liga o que você mesma tem. A coluna Gestora é somente leitura.</span></p>
          )}
          {campoBusca}
          {nada || (
            <div className="cf-perm-topo" aria-hidden><span/>{PAPEIS.map(pp => <b key={pp.key}>{pp.label}</b>)}</div>
          )}
          {grupos.map(({ grupo, itens }) => (
            <section key={grupo} aria-label={grupo}>
              <h3>{grupo}</h3>
              {itens.map(p => (
                <div key={p.chave} className="cf-perm-linha">
                  <span><b>{p.rotulo}</b>{p.descricao && <small>{p.descricao}</small>}</span>
                  {PAPEIS.map(({ key: pp, label }) => {
                    const ligado = valorDoPapel(visivel, pp, p.chave);
                    const podeAlvo = podeEditarAlvo(editor, { tipo: 'papel', papel: pp });
                    const semChave = !ligado && travaLigar(p.chave, valorDoPapel(cfg, pp, p.chave));
                    return (
                      <Interruptor key={pp} rotulo={`${p.rotulo}, ${label}`} ligado={ligado} disabled={!podeAlvo || semChave}
                        dica={semChave && podeAlvo ? DICA_SEM_CHAVE : undefined}
                        onChange={v => mudar({ tipo: 'papel', alvo: pp, chave: p.chave, permitido: v })}/>
                    );
                  })}
                </div>
              ))}
            </section>
          ))}
        </>
      )}

      {sub === 'pessoa' && (
        <>
          {membrosEditaveis.length === 0
            ? <Vazio icone={Users} titulo="Ninguém da equipe que você possa ajustar individualmente."/>
            : (
              <div className="cf-perm-pessoas" role="group" aria-label="Pessoa">
                {membrosEditaveis.map(m => {
                  const n = contarExcecoes(visivel, m.user_id, m.role);
                  return (
                    <button key={m.user_id} type="button" aria-pressed={m.user_id === membroSel}
                      onClick={() => { if (m.user_id !== membroSel) comConfirmacaoDeDescarte(() => setMembroSel(m.user_id)); }}>
                      <Retrato nome={m.nome} tam={32} equipe/>
                      <span>{m.nome}<small>{m.role === 'gestor' ? 'Gestora' : 'Profissional'}{n ? ` · ${n} ${n === 1 ? 'exceção' : 'exceções'}` : ''}</small></span>
                    </button>
                  );
                })}
              </div>
            )}
          {!membroAtual && membrosEditaveis.length > 0 && (
            <p className="pc-nota"><Info size={17} aria-hidden/><span>Escolha uma pessoa para ver e ajustar as exceções dela.</span></p>
          )}
          {membroAtual && membroAtual.role !== 'owner' && (
            <>
              <p className="pc-nota">
                <Info size={17} aria-hidden/>
                <span>{membroAtual.nome} segue o papel {membroAtual.role === 'gestor' ? 'Gestora' : 'Profissional'}. O que você mudar aqui vale só para esta pessoa, mesmo que o papel mude depois.</span>
              </p>
              {campoBusca}
              {nada}
              {grupos.map(({ grupo, itens }) => (
                <section key={grupo} aria-label={grupo}>
                  <h3>{grupo}</h3>
                  {itens.map(p => {
                    const estado = estadoDoMembro(visivel, membroAtual.user_id, p.chave as ChavePermissao);
                    const padrao = valorDoPapel(visivel, membroAtual.role as Papel, p.chave);
                    const semChave = travaLigar(p.chave, cfg.membros[membroAtual.user_id]?.[p.chave] === true);
                    return (
                      <label key={p.chave} className={estado === 'padrao' ? 'cf-perm-linha pessoa' : 'cf-perm-linha pessoa excecao'}>
                        <span><b>{p.rotulo}</b>{p.descricao && <small>{p.descricao}</small>}</span>
                        <select value={estado} className="pc-entrada" data-estado={estado} title={semChave ? DICA_SEM_CHAVE : undefined}
                          onChange={e => {
                            const novo = e.target.value as EstadoExcecao;
                            mudar({ tipo: 'membro', alvo: membroAtual.user_id, chave: p.chave, permitido: novo === 'padrao' ? null : novo === 'permitir' });
                          }}>
                          <option value="padrao">Padrão: {padrao ? 'pode' : 'não pode'}</option>
                          <option value="permitir" disabled={semChave}>Permitir</option>
                          <option value="bloquear">Bloquear</option>
                        </select>
                      </label>
                    );
                  })}
                </section>
              ))}
            </>
          )}
        </>
      )}

      {sub === 'historico' && (historico.length === 0
        ? <Vazio icone={History} titulo="Nenhuma alteração registrada ainda."/>
        : (
          <ol className="cf-historico">
            {historico.map(l => {
              // "27/12 14:30 · Autora · Alvo · Permissão: ✘ → ✔" (a mesma frase do app), com a data em coluna.
              const frase = descreverHistorico(l, nomes);
              const corte = frase.indexOf(' · ');
              return <li key={l.id}><time dateTime={l.criado_em}>{frase.slice(0, corte)}</time><span>{frase.slice(corte + 3)}</span></li>;
            })}
          </ol>
        ))}

      {sujo && (
        <BarraSalvar texto={`${mudancas.length} ${mudancas.length === 1 ? 'alteração não salva' : 'alterações não salvas'}`} erro={erro}
          salvando={salvando} salvar={() => void salvar()} descartar={() => { setErro(''); setRascunho({}); }}/>
      )}
      <ConfirmDialog open={descarte !== null} variant="warning" title="Descartar as alterações não salvas?"
        message="O que você mudou aqui ainda não foi salvo." confirmLabel="Descartar" cancelLabel="Continuar editando"
        onCancel={() => setDescarte(null)}
        onConfirm={() => { setRascunho({}); setErro(''); descarte?.acao(); setDescarte(null); }}/>
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
