'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, Users, MapPin, Cake, CalendarPlus, ChevronDown, AlertCircle, SearchX } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import type { Cliente } from '@/types';
import { Sk } from '@/components/Skeleton';
import { maskPhone } from '@/lib/masks';
import { montarAniversario, diasNoMes, nomeClienteValido, erroTelefoneCliente, erroEmailCliente, serializarEndereco, contatosCliente, formatarAniversario } from '@shared/clientes';
import {
  contarFiltros, filtrarClientes, agregarClientes, tagsDaLinha, textoUltimaVisita, textoListaVazia, dataUltimaVisita,
  ROTULO_FILTRO, FILTROS_CLIENTES,
  type Agregado, type ClienteBase, type FiltroClientes,
} from '@shared/clientes-segmentos';
import { clienteComMesmoTelefone, ordenarClientes, servicosDaUltimaVisita, type OrdemClientes } from '@shared/clientes-ficha';
import { aniversariantesProximos } from '@shared/dashboard';
import { carregarBaseClientes, type BaseClientes } from '@shared/clientes-consultas';
import { podeEditarAnamnese } from '@shared/permissoes';
import { hojeBRT } from '@shared/periodos';
import { mensagemErroBanco } from '@shared/erros';
import { avancarComEnter } from '@/lib/formNav';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { ExportButton } from '@/components/ExportButton';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { Gaveta } from '@/components/Gaveta';
import { IconeWhats } from '@/components/IconeWhats';
import { MenuSuspenso } from '@/components/MenuSuspenso';
import { Vazio } from '@/components/Vazio';
import { definicaoClientes } from '@shared/exportacao/clientes';
import { COR_TAG_CLIENTE, COR_TAG_CLIENTE_PADRAO } from './corTagCliente';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SucessoCheck } from '@/components/SucessoCheck';

const supabase = createClient();

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

// ── Cadastro ─────────────────────────────────────────────────

/**
 * Cadastro de cliente. `inicial` é o que foi digitado na busca sem resultado: vira o telefone, se for
 * um número, ou o nome. Telefone igual ao de outra cliente só avisa (mãe e filha dividem o número).
 */
function NovoClienteModal({ empresaId, clientes, inicial = '', onClose }: {
  empresaId: string; clientes: ClienteBase[]; inicial?: string; onClose: () => void;
}) {
  useScrollLock();
  const router   = useRouter();
  const { pode } = usePermissoes();
  const comecaPeloTelefone = inicial !== '' && !/[a-zà-ú]/i.test(inicial);
  const [nome,     setNome]     = useState(comecaPeloTelefone ? '' : inicial);
  const [telefone, setTelefone] = useState(comecaPeloTelefone ? maskPhone(inicial) : '');
  const [email,    setEmail]    = useState('');
  const [nascMes,  setNascMes]  = useState('');
  const [nascDia,  setNascDia]  = useState('');
  const [obs,      setObs]      = useState('');
  const [comEndereco, setComEndereco] = useState(false);
  const [logradouro,  setLogradouro]  = useState('');
  const [numero,      setNumero]      = useState('');
  const [bairro,      setBairro]      = useState('');
  const [complemento, setComplemento] = useState('');
  const podeAnamnese = podeEditarAnamnese(pode);
  const [anamneseDepois, setAnamneseDepois] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState('');
  const [sucesso,  setSucesso]  = useState<{ nome: string; id: string } | null>(null);
  const repetida = clienteComMesmoTelefone(clientes, telefone);
  const vaiParaAnamnese = podeAnamnese && anamneseDepois;

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (!nomeClienteValido(nome)) { setErro('O nome é obrigatório (mínimo 2 caracteres).'); return; }
    const erroTel = erroTelefoneCliente(telefone);
    if (erroTel) { setErro(erroTel); return; }
    const erroMail = erroEmailCliente(email);
    if (erroMail) { setErro(erroMail); return; }
    if (!!nascMes !== !!nascDia) { setErro('Escolha o mês e o dia do aniversário, ou deixe os dois em branco.'); return; }
    setSalvando(true);
    const data_nascimento = montarAniversario(nascMes, nascDia);
    const { data, error } = await supabase.from('clientes').insert({
      empresa_id: empresaId, nome: nome.trim(),
      telefone: telefone.trim() || null,
      email: email.trim() || null,
      data_nascimento,
      observacoes: obs.trim() || null,
      endereco: serializarEndereco({ logradouro, numero, bairro, complemento }),
    }).select().single();
    setSalvando(false);
    if (error) { setErro(mensagemErroBanco(error, 'cadastrar cliente')); return; }
    setSucesso({ nome: (data as Cliente).nome, id: (data as Cliente).id });
  }

  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => router.push(`/clientes/${sucesso.id}${vaiParaAnamnese ? '?aba=anamnese&editar=1' : ''}`), 900);
    return () => clearTimeout(t);
  }, [sucesso, vaiParaAnamnese, router]);

  if (sucesso) {
    return (
      <ModalTeclado aria-label="Cliente cadastrada" className="bm-modal fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm"/>
        <div className="relative bg-surface rounded-2xl shadow-xl w-full max-w-sm flex flex-col items-center text-center gap-2.5 py-10 px-6">
          <SucessoCheck icone={28} cor="var(--color-green)" fundo="var(--color-green-soft)" />
          <p className="text-[17px] font-semibold text-text">Cliente cadastrada!</p>
          <p className="text-sm text-text-2 break-words max-w-full">{sucesso.nome}</p>
          <p className="text-[13px] text-text-3">{vaiParaAnamnese ? 'Indo para a ficha de anamnese...' : 'Abrindo a ficha...'}</p>
        </div>
      </ModalTeclado>
    );
  }

  return (
    <Gaveta titulo="Nova cliente" aoFechar={onClose}>
      <form onSubmit={salvar} onKeyDown={avancarComEnter} className="gaveta-form">
        <div className="gaveta-corpo">
          <label className="pc-campo">Nome
            <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome e sobrenome" required autoComplete="off"
              data-foco-inicial={comecaPeloTelefone || !inicial ? '' : undefined}/>
          </label>
          <label className="pc-campo">Telefone com WhatsApp
            <input value={telefone} onChange={e => setTelefone(maskPhone(e.target.value))} placeholder="(11) 98765-4321" type="tel" maxLength={15} required autoComplete="off"
              data-foco-inicial={inicial && !comecaPeloTelefone ? '' : undefined}/>
          </label>
          {repetida && (
            <p role="status" className="pc-nota ambar">
              <AlertCircle size={17}/>
              <span>Esse número já é de {repetida.nome}. <Link href={`/clientes/${repetida.id}`}>Abrir a ficha</Link></span>
            </p>
          )}
          <label className="pc-campo"><span>E-mail <i>(opcional)</i></span>
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@exemplo.com" type="email" autoComplete="off"/>
          </label>
          <div className="pc-campo" role="group" aria-label="Aniversário">
            <span>Aniversário <i>(opcional)</i></span>
            <div className="pc-dupla">
              <select aria-label="Mês do aniversário" value={nascMes} onChange={e => { const m = e.target.value; setNascMes(m); if (nascDia && Number(nascDia) > diasNoMes(m)) setNascDia(''); }} className="pc-entrada">
                <option value="">Mês</option>
                {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
              </select>
              <select aria-label="Dia do aniversário" value={nascDia} onChange={e => setNascDia(e.target.value)} className="pc-entrada">
                <option value="">Dia</option>
                {Array.from({ length: diasNoMes(nascMes) }, (_, i) => i + 1).map(d => (
                  <option key={d} value={String(d).padStart(2, '0')}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <button type="button" className="pc-link cli-dobra" aria-expanded={comEndereco} onClick={() => setComEndereco(!comEndereco)}>
            <MapPin size={16}/>Endereço{!comEndereco && logradouro ? `: ${logradouro}` : ''}<ChevronDown size={16}/>
          </button>
          {comEndereco && (
            <div className="cli-endereco">
              <label className="pc-campo">Logradouro
                <input value={logradouro} onChange={e => setLogradouro(e.target.value)} placeholder="Rua, avenida, estrada"/>
              </label>
              <div className="pc-dupla">
                <label className="pc-campo">Número
                  <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="123"/>
                </label>
                <label className="pc-campo">Bairro
                  <input value={bairro} onChange={e => setBairro(e.target.value)} placeholder="Centro"/>
                </label>
              </div>
              <label className="pc-campo">Complemento
                <input value={complemento} onChange={e => setComplemento(e.target.value)} placeholder="Ap. 12, bloco B"/>
              </label>
            </div>
          )}
          <label className="pc-campo"><span>Observações internas <i>(opcional)</i></span>
            <textarea value={obs} rows={3} onChange={e => setObs(e.target.value)} placeholder="Preferências, restrições, como nos conheceu"/>
          </label>
          {podeAnamnese && (
            <label className="pc-marcar">
              <input type="checkbox" checked={anamneseDepois} onChange={e => setAnamneseDepois(e.target.checked)}/>
              Preencher a anamnese em seguida
            </label>
          )}
          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}
        </div>
        <div className="gaveta-pe">
          <button type="button" onClick={onClose} className="cmd-botao">Cancelar</button>
          <button type="submit" disabled={salvando || !nomeClienteValido(nome)} className="cmd-botao cheio">
            {salvando ? 'Cadastrando...' : 'Cadastrar'}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}

// ── Lista ─────────────────────────────────────────────────────

/** Quantas linhas a lista mostra de cada vez ("Carregar mais"). */
const PASSO_LISTA = 50;

/** Filtros à vista; os demais ficam em "Mais filtros", também com a contagem. */
const FILTROS_A_VISTA: FiltroClientes[] = ['todas', 'vip', 'em_risco', 'sumida', 'aniversariantes'];

/** Tags da linha (segmentos ou "Arquivada"), por `tagsDaLinha`. */
function Tags({ cliente, agregado, hojeChave }: { cliente: ClienteBase; agregado: Agregado | undefined; hojeChave: string }) {
  return tagsDaLinha(cliente, agregado, hojeChave).map(t => {
    const { cor, bg } = COR_TAG_CLIENTE[t] ?? COR_TAG_CLIENTE_PADRAO;
    return <span key={t} className="pc-selo" style={{ color: cor, background: bg }}>{t}</span>;
  });
}

const emDias = (n: number) => n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`;

export default function ClientesPage() {
  const empresaAtiva = useEmpresaAtiva();
  const router    = useRouter();
  const { pode } = usePermissoes();
  const [base,      setBase]      = useState<BaseClientes | null>(null);
  const [erroCarga, setErroCarga] = useState('');
  const [busca,     setBusca]     = useState('');
  const [filtro,    setFiltro]    = useState<FiltroClientes>('todas');
  const [ordem,     setOrdem]     = useState<OrdemClientes>('recente');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  /** Cadastro aberto, com o texto da busca que não achou ninguém ('' = em branco). */
  const [cadastro,  setCadastro]  = useState<string | null>(null);
  const [limite,    setLimite]    = useState(PASSO_LISTA);
  const campoBusca = useRef<HTMLInputElement>(null);
  const loading = base === null && !erroCarga;
  const hojeChave = hojeBRT();
  const podeCadastrar = pode('clientes.cadastrar');

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!ativo) return;
        if (!user) { setErroCarga('Sessão expirada. Entre de novo.'); return; }
        setEmpresaId(empresaAtiva.empresaId);
        const dados = await carregarBaseClientes(supabase, empresaAtiva.empresaId);
        if (ativo) { setBase(dados); setErroCarga(''); }
      } catch (e) {
        if (ativo) setErroCarga(mensagemErroBanco(e as { message?: string }, 'carregar as clientes'));
      }
    })();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId]);

  // Nova busca, filtro ou ordem voltam para o começo da lista.
  function buscar(texto: string) { setBusca(texto); setLimite(PASSO_LISTA); }
  function filtrar(novo: FiltroClientes) { setFiltro(novo); setLimite(PASSO_LISTA); }

  useAtalhos({
    '/': () => campoBusca.current?.focus(),
    n: podeCadastrar && (() => setCadastro('')),
  });

  const agregados = useMemo(
    () => (base ? agregarClientes(base.atendimentos, base.extras, base.vendas) : new Map<string, Agregado>()),
    [base],
  );
  const ultimosServicos = useMemo(() => servicosDaUltimaVisita(base?.atendimentos ?? []), [base]);
  const contagem = useMemo(
    () => (base ? contarFiltros(base.clientes, agregados, hojeChave) : null),
    [base, agregados, hojeChave],
  );
  /** Aniversário nos próximos 7 dias (a mesma janela do aviso do Início). */
  const aniversarios = useMemo(
    () => new Map(aniversariantesProximos((base?.clientes ?? []).filter(c => c.ativo !== false), hojeChave, { limite: Infinity }).map(a => [a.id, a.diasAte])),
    [base, hojeChave],
  );
  const filtrados = useMemo(() => {
    if (!base) return [];
    const lista = filtrarClientes(base.clientes, agregados, filtro, busca, hojeChave);
    // Aniversariantes seguem a ordem do dia.
    return filtro === 'aniversariantes' ? lista : ordenarClientes(lista, agregados, ordem);
  }, [base, agregados, filtro, busca, ordem, hojeChave]);
  const visiveis = filtrados.slice(0, limite);

  // Filtros com contagem (os 6 cartões de segmento viraram estes filtros no redesign).
  const filtros = FILTROS_CLIENTES.map(f => ({ key: f, label: ROTULO_FILTRO[f], n: contagem ? contagem[f] : null }));
  const outros = filtros.filter(f => !FILTROS_A_VISTA.includes(f.key));
  const outroAtivo = outros.find(f => f.key === filtro);
  const termo = busca.trim();

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      {/* "Situação da carteira" dos Relatórios: abre já no grupo pedido. */}
      <Suspense fallback={null}>
        <ParametroDeEntrada parametro="filtro" abrir={f => { const pedido = FILTROS_CLIENTES.find(x => x === f); if (pedido) filtrar(pedido); }}/>
      </Suspense>
      {/* Header (padrão do dono, 2026-12): olho e Exportar no canto; busca, ordem e "+ Nova cliente" na linha 2. */}
      <CabecalhoTela titulo="Clientes" apoio={contagem ? `${contagem.todas} ${contagem.todas === 1 ? 'cliente ativa' : 'clientes ativas'}` : undefined} acoesTopo={
        <ExportButton
          disabled={loading || !!erroCarga}
          variant="icone"
          definicao={definicaoClientes()}
          getLinhas={() => filtrados.map(c => ({ nome: c.nome, telefone: c.telefone ?? null, email: c.email ?? null, dataNascimento: c.data_nascimento ?? null, criadoEm: c.created_at }))}
        />
      }>
        <div className="ag-busca pc-busca relative sm:max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
          <input ref={campoBusca} data-busca type="search" value={busca} onChange={e => buscar(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape' && busca) { e.preventDefault(); buscar(''); }
              else if (e.key === 'Enter' && termo && visiveis[0] && !e.nativeEvent.isComposing) router.push(`/clientes/${visiveis[0].id}`);
            }}
            placeholder="Buscar por nome, telefone ou e-mail" aria-label="Buscar cliente"
            className="w-full pl-9 pr-3 border border-border bg-surface text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
          <kbd aria-hidden>/</kbd>
        </div>
        <select className="pc-ordem" aria-label="Ordenar a lista" value={ordem} disabled={filtro === 'aniversariantes'} onChange={e => { setOrdem(e.target.value as OrdemClientes); setLimite(PASSO_LISTA); }}>
          <option value="recente">Última visita</option>
          <option value="nome">Nome, de A a Z</option>
        </select>
        {pode('clientes.cadastrar') && (
          <div className="ml-auto"><BotaoCriar rotulo="Nova cliente" onClick={() => setCadastro('')}/></div>
        )}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/><p>{erroCarga} Os números ficam em &quot;—&quot; até carregar de novo.</p>
        </div>
      )}

      {/* Filtros com contagem */}
      <div className="pc-filtros cli-filtros" role="group" aria-label="Filtrar clientes">
        {filtros.filter(f => FILTROS_A_VISTA.includes(f.key))
          .sort((a, b) => FILTROS_A_VISTA.indexOf(a.key) - FILTROS_A_VISTA.indexOf(b.key))
          .map(({ key, label, n }) => (
            <button key={key} type="button" aria-pressed={filtro === key} onClick={() => filtrar(key)}>
              {label}<small>{n ?? '—'}</small>
            </button>
          ))}
        <MenuSuspenso rotulo="Mais filtros" aria-pressed={!!outroAtivo}
          itens={outros.map(({ key, label, n }) => ({ chave: key, rotulo: label, valor: n ?? '—', marcado: filtro === key, aoEscolher: () => filtrar(key) }))}>
          {outroAtivo ? <>{outroAtivo.label}<small>{outroAtivo.n ?? '—'}</small></> : 'Mais filtros'}<ChevronDown size={15}/>
        </MenuSuspenso>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="pc-painel">
          {[1,2,3,4,5,6,7].map(i => (
            <div key={i} className="pc-linha">
              <Sk className="w-10 h-10 rounded-full flex-shrink-0"/>
              <div className="flex-1 flex flex-col gap-1.5"><Sk className="h-3.5 w-40"/><Sk className="h-3 w-24"/></div>
              <Sk className="h-3.5 w-20"/>
            </div>
          ))}
        </div>
      ) : !base ? null : filtrados.length === 0 ? (
        <section className="pc-painel">
          {termo ? (
            <Vazio icone={SearchX} titulo={`Ninguém com “${termo}”`} acao={podeCadastrar && (
              <button type="button" className="cmd-botao cheio" onClick={() => setCadastro(termo)}>Cadastrar “{termo}”</button>
            )}>
              {filtro !== 'todas' ? `A busca vale só para ${ROTULO_FILTRO[filtro]}.` : 'Confira a grafia ou cadastre uma cliente nova.'}
              {filtro !== 'todas' && <> <button type="button" className="font-semibold underline" onClick={() => filtrar('todas')}>Buscar em todas</button></>}
            </Vazio>
          ) : filtro === 'todas' ? (
            <Vazio icone={Users} titulo={textoListaVazia(filtro, busca)} acao={podeCadastrar && (
              <button type="button" className="cmd-botao cheio" onClick={() => setCadastro('')}>Cadastrar a primeira cliente</button>
            )}>Cadastre aqui ou deixe que ela apareça ao agendar.</Vazio>
          ) : (
            <Vazio icone={Users} titulo={textoListaVazia(filtro, busca)}>
              Quando alguém entrar em {ROTULO_FILTRO[filtro]}, aparece aqui.
            </Vazio>
          )}
        </section>
      ) : (
        <section className="pc-painel">
          {/* Cabeçalho da lista (computador). Sem valores (pedido do dono, 2026-12): o total gasto fica na ficha. */}
          <div className="cli-colunas" aria-hidden>
            <span>Cliente</span>
            <span>Última visita</span>
            <span className="cli-vezes">Atendimentos</span>
            <span>Situação</span>
          </div>
          <ul className="cli-lista">
            {visiveis.map(c => {
              const ag = agregados.get(c.id);
              const ultimaVisita = ag?.ultimaVisita;
              const contatos = contatosCliente(c.telefone);
              const dias = aniversarios.get(c.id);
              const nascimento = dias !== undefined ? emDias(dias) : filtro === 'aniversariantes' ? formatarAniversario(c.data_nascimento) : '';
              return (
                <li key={c.id} className="cli-linha">
                  <Retrato nome={c.nome} tam={40}/>
                  <div className="cli-nome">
                    <Link href={`/clientes/${c.id}`} prefetch={false} data-item>{c.nome}</Link>
                    <small className="so-celular">{textoUltimaVisita(ultimaVisita)}</small>
                    <small className="hidden lg:block">{c.telefone || c.email || 'Sem telefone'}</small>
                  </div>
                  <div className="cli-visita">
                    <span><span className="sr-only">Última visita: </span>{dataUltimaVisita(ultimaVisita)}</span>
                    {ultimosServicos.has(c.id) && <small>{ultimosServicos.get(c.id)}</small>}
                  </div>
                  <span className="cli-vezes">{ag?.atendimentos ?? 0}<span className="sr-only"> atendimentos</span></span>
                  <div className="cli-situacao">
                    {nascimento && <span className="pc-selo rosa" title="Aniversário"><Cake size={14}/><span className="sr-only">Aniversário </span>{nascimento}</span>}
                    <Tags cliente={c} agregado={ag} hojeChave={hojeChave}/>
                  </div>
                  <div className="cli-acoes">
                    {contatos && (
                      <a href={contatos.whatsapp} target="_blank" rel="noopener noreferrer" title="WhatsApp" aria-label={`Conversar com ${c.nome} no WhatsApp`}><IconeWhats tam={18}/></a>
                    )}
                    {c.ativo !== false && (
                      <Link href={`/clientes/${c.id}?agendar=1`} prefetch={false} title="Agendar" aria-label={`Agendar para ${c.nome}`}><CalendarPlus size={18}/></Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="pc-rodape">
            <span>Mostrando {visiveis.length} de {filtrados.length}</span>
            {visiveis.length < filtrados.length && (
              <button type="button" className="pc-link" onClick={() => setLimite(l => l + PASSO_LISTA)}>Carregar mais</button>
            )}
          </div>
        </section>
      )}

      {cadastro !== null && empresaId && (
        <NovoClienteModal empresaId={empresaId} clientes={base?.clientes ?? []} inicial={cadastro} onClose={() => setCadastro(null)}/>
      )}
    </div>
  );
}
