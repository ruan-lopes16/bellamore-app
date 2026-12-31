'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as TeclaReact } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight, Bell, CalendarPlus, ChevronDown, ChevronRight, Keyboard, LogOut, MessagesSquare, Search,
  Settings, ShoppingBag, Tag, UserRound, X,
} from 'lucide-react';
import { buscarNoCatalogo, carregarBuscaGlobal } from '@shared/busca-global';
import { casaBusca, normalizarBusca } from '@shared/busca';
import { pode, type PermissoesUsuario } from '@shared/permissoes';
import type { PerfilAtual } from '@/lib/auth/perfil';
import { atalhosLigados } from '@/lib/aparelho';
import { camadaAberta, letraAtalho } from '@/lib/atalhosTeclado';
import { SETORES_NAV, RODAPE_NAV, type ItemNav } from '@/lib/navegacao';
import { createClient } from '@/lib/supabase/client';
import { useAssistente } from './assistente/AssistenteProvider';
import { Janela } from './Janela';
import { Retrato } from './Retrato';
import SeletorEmpresa, { type OpcaoEmpresa } from './SeletorEmpresa';

type Props = {
  perfil: PerfilAtual & { id: string };
  permissoes: PermissoesUsuario;
  empresaId: string;
  empresaNome: string;
  vinculos: OpcaoEmpresa[];
  alertas: number;
  sair: () => Promise<void>;
};

type Resultado = ItemNav & { grupo: 'Tela' | 'Cliente' | 'Serviço' | 'Ação' | 'Assistente'; apoio?: string };
const PERGUNTAR = '#assistente';

/** As telas da busca usam o mesmo catálogo e as mesmas permissões do menu. */
function destinos(permissoes: PermissoesUsuario, texto: string): Resultado[] {
  const itens: ItemNav[] = [
    ...SETORES_NAV.flatMap(s => s.itens),
    { href: '/pacotes', label: 'Pacotes', icon: ShoppingBag },
    ...RODAPE_NAV,
  ];
  const telas = itens.filter(i => (!i.permissao || pode(permissoes, i.permissao)) && casaBusca(texto, i.label))
    .map(i => ({ ...i, grupo: 'Tela' as const }));
  const agendar: Resultado = { label: 'Agendar horário', href: '/agenda?novo=1', icon: CalendarPlus, grupo: 'Ação' };
  if (texto) {
    // "Pacotes" abre a aba diretamente, mesmo que também apareça em "Serviços e pacotes".
    const termo = normalizarBusca(texto);
    const exata = telas.findIndex(tela => normalizarBusca(tela.label) === termo);
    if (exata > 0) telas.unshift(...telas.splice(exata, 1));
    return casaBusca(texto, agendar.label) ? [...telas, agendar] : telas;
  }
  return [
    agendar,
    ...telas.filter(t => ['/agenda', '/comanda', '/clientes', '/vendas', '/servicos', '/financeiro'].includes(t.href)),
  ];
}

/** O catálogo só é lido ao pesquisar e sai do cache quando a janela fecha. */
function Busca({ empresaId, perfil, permissoes, fechar, ir, instantanea }: Pick<Props, 'empresaId' | 'perfil' | 'permissoes'> & {
  fechar: () => void;
  ir: (url: string) => void;
  instantanea: boolean;
}) {
  const [termo, alterar] = useState('');
  const [selecao, selecionar] = useState(0);
  const texto = termo.trim();
  const { liberado, escrita, abrir } = useAssistente();
  const perguntavel = liberado && escrita && !!texto;
  const id = useId();
  const consulta = useQuery({
    queryKey: ['busca-geral', empresaId, perfil.id, permissoes.chaves],
    queryFn: () => carregarBuscaGlobal(createClient(), empresaId),
    enabled: !!texto,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const encontrados = useMemo(() => {
    const itens = destinos(permissoes, texto);
    if (!texto || !consulta.data) return itens;
    const { clientes, servicos } = buscarNoCatalogo(consulta.data, texto);
    for (const c of clientes) {
      const repetido = clientes.some(outra => outra.id !== c.id && outra.nome === c.nome);
      itens.push({ grupo: 'Cliente', icon: UserRound, label: c.nome, href: '/clientes/' + encodeURIComponent(c.id),
        apoio: repetido ? c.telefone || c.email || undefined : undefined });
    }
    // Serviços homônimos abrem o mesmo filtro. Ofereça o destino uma única vez.
    for (const nome of new Set(servicos.map(s => s.nome))) {
      itens.push({ grupo: 'Serviço', icon: Tag, label: nome, href: '/servicos?busca=' + encodeURIComponent(nome) });
    }
    return itens;
  }, [consulta.data, permissoes, texto]);
  // Sempre por último, e só leva o texto para o campo: um nome digitado com pressa não sai do app.
  const resultados: Resultado[] = perguntavel
    ? [...encontrados, { grupo: 'Assistente', icon: MessagesSquare, label: `Perguntar “${texto}”`, href: PERGUNTAR }]
    : encontrados;
  const escolher = (href: string) => {
    if (href !== PERGUNTAR) return ir(href);
    fechar();
    abrir(texto);
  };

  const foco = Math.max(0, Math.min(selecao, resultados.length - 1));
  const opcao = id + '-item-' + foco;
  useEffect(() => {
    document.getElementById(opcao)?.scrollIntoView?.({ block: 'nearest' });
  }, [opcao, texto]);

  return (
    <Janela titulo="Busca geral" tipo="buscador" sair={fechar} instantanea={instantanea}>
      <div className="campo-global">
        <Search size={21} aria-hidden />
        <input autoComplete="off" placeholder="Buscar cliente, serviço ou tela" aria-label="Buscar cliente, serviço ou tela"
          aria-expanded="true" aria-autocomplete="list" role="combobox" aria-controls="achados"
          aria-activedescendant={resultados.length ? opcao : undefined}
          value={termo} onChange={e => { alterar(e.target.value); selecionar(0); }}
          onKeyDown={e => {
            if (!resultados.length || e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) escolher(resultados[foco].href); }
            if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              selecionar(e.key === 'Home' ? 0 : resultados.length - 1);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              selecionar((foco + (e.key === 'ArrowDown' ? 1 : -1) + resultados.length) % resultados.length);
            }
          }} />
        <button type="button" className="icone" aria-label="Fechar busca" data-dispensar><X size={18} /></button>
      </div>
      <div id="achados" role="listbox" aria-label="Resultados" aria-busy={consulta.isFetching}>
        {resultados.map(({ href, label, grupo, icon: Icon, apoio }, i) => (
          <button type="button" key={href} id={id + '-item-' + i} role="option" aria-selected={foco === i} tabIndex={-1}
            onPointerMove={e => { if (e.pointerType === 'mouse') selecionar(i); }} onClick={() => escolher(href)}>
            {grupo === 'Cliente' ? <Retrato nome={label} tam={28} /> : <Icon size={17} />}
            <span>{label}{apoio && <small className="block">{apoio}</small>}</span>
            <small>{grupo}</small><ArrowUpRight size={15} />
          </button>
        ))}
      </div>
      {texto && (
        <div role="status" className="sem-resultados">
          {consulta.isLoading ? 'Buscando clientes e serviços…' : consulta.isError ? (
            <>Não foi possível consultar os cadastros. <button type="button" className="font-semibold underline" onClick={() => consulta.refetch()}>Tentar de novo</button></>
          ) : !encontrados.length ? 'Nenhum resultado. Tente parte do nome ou o telefone da cliente.' : null}
        </div>
      )}
    </Janela>
  );
}

/** A barra reflete o vínculo atual e reaproveita o contador e a saída da lateral. */
export function BarraEstudio({ perfil, permissoes, empresaId, empresaNome, vinculos, alertas, sair }: Props) {
  const [menu, mostrar] = useState<'perfil' | 'busca' | 'atalho' | 'ajuda' | null>(null);
  const router = useRouter();
  const caminho = usePathname();
  const papel = permissoes.isOwner ? 'Proprietária' : permissoes.papel === 'gestor' ? 'Gestão' : 'Profissional';
  const nome = perfil.nome || 'Meu perfil';
  const assistente = useAssistente();

  useEffect(() => {
    function teclado(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.getModifierState('AltGraph')) return;
      const letra = letraAtalho(e);
      const busca = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && letra === 'k';
      const rapido = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && ['a', 'c'].includes(letra);
      const perguntar = assistente.liberado && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && letra === 'i';
      if (perguntar) {
        e.preventDefault();
        if (assistente.painel) assistente.fechar();
        else if (!menu && !camadaAberta()) assistente.abrir();
        return;
      }
      const ajuda = e.key === '?' && atalhosLigados() && !e.altKey && !e.ctrlKey && !e.metaKey &&
        !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true],[role=combobox]'));
      if (!busca && !rapido && !ajuda) return;
      if (busca) e.preventDefault();
      if (menu) {
        if (busca && (menu === 'busca' || menu === 'atalho')) mostrar(null);
        return;
      }
      if (camadaAberta()) return;
      e.preventDefault();
      if (busca) mostrar('atalho');
      else if (ajuda) mostrar('ajuda');
      else if (letra === 'a') router.push('/agenda?novo=1');
      else if (caminho === '/comanda') window.dispatchEvent(new Event('bm:buscar-comanda'));
      else router.push('/comanda');
    }
    window.addEventListener('keydown', teclado);
    return () => window.removeEventListener('keydown', teclado);
  }, [assistente, caminho, menu, router]);

  const fechar = () => mostrar(null);
  const ir = (url: string) => { fechar(); router.push(url); };

  return (
    <header className="barra bm-conteudo lg:ml-[var(--bm-rail)]">
      <div className="barra-dentro">
        <button type="button" className="pesquisar" onClick={() => mostrar('busca')} aria-label="Busca geral"
          aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">
          <Search size={18} /><span>Buscar <span className="estendido">cliente, serviço ou tela</span></span><kbd>Ctrl K</kbd>
        </button>
        <button type="button" className="icone bm-atalhos" aria-label="Atalhos de teclado" title="Atalhos de teclado (?)"
          aria-haspopup="dialog" aria-keyshortcuts="?" onClick={() => mostrar('ajuda')}><Keyboard size={20} /></button>
        {assistente.liberado && (
          <button type="button" className="icone" aria-label="Perguntar ao Assistente" title="Assistente (Ctrl I)"
            aria-haspopup="dialog" aria-keyshortcuts="Control+I Meta+I" onClick={() => assistente.abrir()}><MessagesSquare size={20} /></button>
        )}
        <button type="button" className="icone avisos" aria-label={alertas ? 'Notificações, há avisos novos' : 'Notificações'}
          title="Notificações" onClick={() => ir('/notificacoes')}>
          <Bell size={20} />{alertas > 0 && <i />}
        </button>
        <button type="button" className="identidade" aria-label={'Perfil de ' + nome} aria-haspopup="dialog" onClick={() => mostrar('perfil')}>
          <Retrato nome={nome} src={perfil.foto_url} tam={34} />
          <span>{nome}<small>{papel}</small></span>
          <ChevronDown size={15} />
        </button>
      </div>
      {menu === 'ajuda' && (
        <Janela titulo="Atalhos de teclado" tipo="bm-guia" sair={fechar}>
          <div className="janela-topo">
            <h2>Atalhos de teclado</h2>
            <button className="icone" aria-label="Fechar atalhos" data-dispensar><X size={18} /></button>
          </div>
          <h3>Navegação</h3>
          <dl>
            <div><dt>Busca geral</dt><dd><kbd>Ctrl + K</kbd> ou <kbd>⌘ + K</kbd></dd></div>
            {assistente.liberado && <div><dt>Perguntar ao Assistente</dt><dd><kbd>Ctrl + I</kbd> ou <kbd>⌘ + I</kbd></dd></div>}
            <div><dt>Novo agendamento</dt><dd><kbd>Alt + Shift + A</kbd></dd></div>
            <div><dt>Abrir Comanda</dt><dd><kbd>Alt + Shift + C</kbd></dd></div>
            <div><dt>Ver estes atalhos</dt><dd><kbd>?</kbd></dd></div>
          </dl>
          <h3>Na Agenda</h3>
          <dl>
            <div><dt>Ver Dia, Semana ou Mês</dt><dd><kbd>D</kbd> <kbd>S</kbd> <kbd>M</kbd></dd></div>
            <div><dt>Período anterior ou próximo</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
            <div><dt>Voltar para hoje</dt><dd><kbd>H</kbd></dd></div>
            <div><dt>Buscar na agenda</dt><dd><kbd>/</kbd></dd></div>
            <div><dt>Mudar o atendimento de horário</dt><dd><kbd>Shift</kbd> + setas</dd></div>
          </dl>
          <h3>Na Comanda</h3>
          <dl>
            <div><dt>Ver Dia, Semana ou Mês</dt><dd><kbd>D</kbd> <kbd>S</kbd> <kbd>M</kbd></dd></div>
            <div><dt>Período anterior ou próximo</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
            <div><dt>Voltar para hoje</dt><dd><kbd>H</kbd></dd></div>
            <div><dt>Buscar cliente</dt><dd><kbd>/</kbd> ou <kbd>Alt + Shift + B</kbd></dd></div>
            <div><dt>Forma de pagamento</dt><dd><kbd>1</kbd> a <kbd>5</kbd>, ou <kbd>Alt + Shift + P</kbd></dd></div>
            <div><dt>Ir para o botão de fechar</dt><dd><kbd>F</kbd> ou <kbd>Alt + Shift + R</kbd></dd></div>
          </dl>
          <h3>Em Clientes</h3>
          <dl>
            <div><dt>Buscar cliente</dt><dd><kbd>/</kbd></dd></div>
            <div><dt>Nova cliente, ou novo horário na ficha</dt><dd><kbd>N</kbd></dd></div>
            <div><dt>Editar o cadastro, na ficha</dt><dd><kbd>E</kbd></dd></div>
            <div><dt>Voltar para a lista</dt><dd><kbd>Esc</kbd></dd></div>
          </dl>
          <h3>Em Vendas</h3>
          <dl>
            <div><dt>Buscar produto</dt><dd><kbd>/</kbd></dd></div>
            <div><dt>Forma de pagamento</dt><dd><kbd>1</kbd> a <kbd>5</kbd></dd></div>
            <div><dt>Ir para o botão de finalizar</dt><dd><kbd>F</kbd></dd></div>
            <div><dt>Nova venda</dt><dd><kbd>N</kbd></dd></div>
            <div><dt>Período anterior ou próximo, no histórico</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
          </dl>
          <h3>No Estoque</h3>
          <dl>
            <div><dt>Comprei, Usei, Perdi ou venceu</dt><dd><kbd>C</kbd> <kbd>U</kbd> <kbd>P</kbd></dd></div>
            <div><dt>Novo produto</dt><dd><kbd>N</kbd></dd></div>
            <div><dt>Buscar produto</dt><dd><kbd>/</kbd></dd></div>
          </dl>
          <h3>No Financeiro</h3>
          <dl>
            <div><dt>Lançar uma despesa, ou retirada na aba dela</dt><dd><kbd>D</kbd></dd></div>
            <div><dt>Buscar despesa</dt><dd><kbd>/</kbd></dd></div>
            <div><dt>Mês anterior ou próximo</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
          </dl>
          <h3>Em Comissões</h3>
          <dl>
            <div><dt>Período anterior ou próximo</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
            <div><dt>Pagar, com o botão em foco</dt><dd>segure <kbd>Enter</kbd></dd></div>
            <div><dt>Buscar no histórico e voltar</dt><dd><kbd>/</kbd> <kbd>Esc</kbd></dd></div>
          </dl>
          <h3>Em Relatórios</h3>
          <dl>
            <div><dt>Aba anterior ou próxima</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
            <div><dt>Semana, mês ou ano anterior ou próximo</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div>
            <div><dt>Ler as barras do gráfico, com ele em foco</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
          </dl>
          <h3>Em Serviços e pacotes</h3>
          <dl>
            <div><dt>Novo serviço, ou pacote nas abas dele</dt><dd><kbd>N</kbd></dd></div>
            <div><dt>Buscar</dt><dd><kbd>/</kbd></dd></div>
          </dl>
          <h3>Na Equipe</h3>
          <dl>
            <div><dt>Convidar profissional</dt><dd><kbd>N</kbd></dd></div>
            <div><dt>Buscar pessoa</dt><dd><kbd>/</kbd></dd></div>
          </dl>
          <h3>Em Configurações</h3>
          <dl>
            <div><dt>Passar pelos assuntos</dt><dd><kbd>↑</kbd> <kbd>↓</kbd></dd></div>
            <div><dt>Buscar permissão</dt><dd><kbd>/</kbd></dd></div>
          </dl>
          <p>Use Tab para avançar e Shift + Tab para voltar. Nas listas, use as setas e confirme com Enter. Esc fecha a lista ou janela atual.</p>
          <p>Revise o total antes de pressionar Enter no botão de fechar a comanda ou de finalizar a venda.</p>
        </Janela>
      )}
      {menu === 'perfil' && (
        <Janela titulo="Minha conta" tipo="perfil" sair={fechar}>
          <div className="janela-topo">
            <h2>Minha conta</h2>
            <button className="icone" aria-label="Fechar" data-dispensar><X size={17} /></button>
          </div>
          <button type="button" onClick={() => ir('/configuracoes?conta=perfil')}>
            <Retrato nome={nome} src={perfil.foto_url} tam={36} />
            <span>{nome}<small>{papel} · {empresaNome}</small></span><ChevronRight size={16} />
          </button>
          <SeletorEmpresa vinculos={vinculos} empresaId={empresaId} />
          <hr />
          <button type="button" onClick={() => ir('/configuracoes')}><Settings size={17} />Configurações</button>
          <button type="button" onClick={() => { fechar(); void sair(); }}><LogOut size={17} />Sair</button>
        </Janela>
      )}
      {(menu === 'busca' || menu === 'atalho') && (
        <Busca empresaId={empresaId} perfil={perfil} permissoes={permissoes} fechar={fechar} ir={ir} instantanea={menu === 'atalho'} />
      )}
    </header>
  );
}

/** Filtros de módulo com botões nativos. SmoothTabs já trata o próprio teclado. */
function navegarAbas(e: TeclaReact<HTMLDivElement>) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
  if (!(e.target instanceof HTMLElement) || !e.target.matches('button[role=tab]')) return;
  const grupo = e.target.closest('[role=tablist]');
  if (!grupo || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const abas = [...grupo.querySelectorAll<HTMLButtonElement>('button[role=tab]:not(:disabled)')];
  const indice = abas.findIndex(a => a === e.target);
  if (indice === -1) return;
  const passo = e.key === 'ArrowRight' ? 1 : -1;
  const destino = e.key === 'Home' ? 0 : e.key === 'End' ? abas.length - 1 : (indice + passo + abas.length) % abas.length;
  e.preventDefault();
  abas[destino].focus();
  if (destino !== indice) abas[destino].click();
}

/** Após a troca de tela, saia da lateral sem roubar o foco de um campo ou diálogo. */
export function AreaEstudio({ children }: { children: React.ReactNode }) {
  const caminho = usePathname();
  const anterior = useRef(caminho);
  useEffect(() => {
    if (anterior.current === caminho) return;
    anterior.current = caminho;
    const origem = document.activeElement;
    if (origem === document.body || origem?.closest('.bm-lateral, header.barra, nav[aria-label="Menu"]')) {
      document.getElementById('conteudo-principal')?.focus({ preventScroll: true });
    }
  }, [caminho]);
  const rota = caminho.startsWith('/clientes/') ? 'ficha' : caminho.split('/')[1];
  return <div data-rota={rota} className="min-w-0" onKeyDown={navegarAbas}>{children}</div>;
}
