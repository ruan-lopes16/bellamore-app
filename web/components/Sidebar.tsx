'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard, CalendarDays, Users, Wallet, Tag, UserCog, Package, BarChart2,
  Bell, Settings, LogOut, Receipt, ShoppingCart, MoreHorizontal, Percent, X, ChevronRight,
} from 'lucide-react';
import { SETORES_NAV, RODAPE_NAV, rotaAtiva, type ItemNav } from '@/lib/navegacao';
import { createClient } from '@/lib/supabase/client';
import { carregarContagensSino, contarAvisosNaoLidos } from '@shared/notificacoes-consultas';
import { badgesDoMenu, EVENTO_SINO } from '@/lib/sino';
import { useScrollLock } from '@/lib/useScrollLock';
import { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import Image from 'next/image';
import { pode, type Acesso, type PermissoesUsuario } from '@/lib/permissions';
import SeletorEmpresa, { type OpcaoEmpresa } from '@/components/SeletorEmpresa';
import { desinscreverPushDoNavegador } from '@/components/SwRegister';
import { DURACAO, sentidoTroca } from '@shared/movimento';

const supabase = createClient();

// Menu desktop: setores do fichário (Atendimento · Caixa · Gestão) vêm de lib/navegacao.

// 5 abas do bottom nav mobile — sem permissão condicionada.
// Comanda no bottom nav; Financeiro vive em "Mais" e some de lá quando restrito.
const MOBILE_NAV: ItemNav[] = [
  { href: '/dashboard',  label: 'Início',   icon: LayoutDashboard },
  { href: '/agenda',     label: 'Agenda',   icon: CalendarDays    },
  { href: '/comanda',    label: 'Comanda',  icon: Receipt         },
  { href: '/clientes',   label: 'Clientes', icon: Users           },
  { href: '/mais',       label: 'Mais',     icon: MoreHorizontal  },
];

// Itens do drawer "Mais" (mobile), agrupados pelo mesmo setor do menu desktop
const MAIS_NAV: (ItemNav & { setor: string })[] = [
  { setor: 'Caixa',   href: '/vendas',        label: 'Vendas',        icon: ShoppingCart, permissao: 'vendas.acessar' },
  { setor: 'Caixa',   href: '/financeiro',    label: 'Financeiro',    icon: Wallet,       permissao: 'financeiro.ver' },
  { setor: 'Caixa',   href: '/comissoes',     label: 'Comissões',     icon: Percent },
  { setor: 'Caixa',   href: '/relatorios',    label: 'Relatórios',    icon: BarChart2,    permissao: 'financeiro.ver' },
  { setor: 'Gestão',  href: '/equipe',        label: 'Equipe',        icon: UserCog,      permissao: 'equipe.gerenciar' },
  { setor: 'Gestão',  href: '/servicos',      label: 'Serviços e pacotes', icon: Tag },
  { setor: 'Gestão',  href: '/estoque',       label: 'Estoque',       icon: Package,      permissao: 'estoque.acessar' },
  { setor: 'Ajustes', href: '/notificacoes',  label: 'Notificações',  icon: Bell },
  { setor: 'Ajustes', href: '/configuracoes', label: 'Configurações', icon: Settings },
];

const SETORES_MAIS = ['Caixa', 'Gestão', 'Ajustes'];

/** Ordem do menu (setores + rodapé): decide o sentido da troca de tela. */
const ORDEM_MENU = [...SETORES_NAV.flatMap(s => s.itens.map(i => i.href)), ...RODAPE_NAV.map(i => i.href)];

/** No navegador roda antes da pintura (sem quadro com o marcador no lugar antigo); no servidor vira useEffect. */
const useLayoutEffectSeguro = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Contador pequeno do menu: rosa = pede ação, âmbar = atenção. */
function Contador({ n, cor, max = 99, title }: { n: number; cor: string; max?: number; title?: string }) {
  return (
    <span title={title}
      className="ml-auto text-[10.5px] font-bold text-white px-1.5 py-[3px] rounded-[5px] min-w-[18px] text-center leading-none tabular-nums"
      style={{ background: cor }}>
      {n > max ? `${max}+` : n}
    </span>
  );
}

export default function Sidebar({
  empresaId,
  empresaNome,
  empresaLogo,
  empresaSegmento,
  permissoes,
  vinculos,
}: {
  empresaId: string;
  empresaNome: string;
  empresaLogo: string | null;
  empresaSegmento: string;
  permissoes: PermissoesUsuario;
  /** Empresas em que a pessoa tem vínculo ativo (o seletor só aparece com 2 ou mais). */
  vinculos: OpcaoEmpresa[];
}) {
  const pathname        = usePathname();
  const router          = useRouter();
  const [alertCount,     setAlertCount]     = useState(0);
  const [comissoesCount, setComissoesCount] = useState(0);
  const [comandasAbertasCount, setComandasAbertasCount] = useState(0);
  const [maisAberto,     setMaisAberto]     = useState(false);
  const [maisSaindo,     setMaisSaindo]     = useState(false);
  const saidaMais = useRef<number | undefined>(undefined);
  /** Fecha a gaveta "Mais" com a saída (180ms) antes de desmontar. */
  const fecharMais = useCallback(() => {
    if (saidaMais.current) return;
    setMaisSaindo(true);
    saidaMais.current = window.setTimeout(() => {
      saidaMais.current = undefined;
      setMaisSaindo(false);
      setMaisAberto(false);
    }, DURACAO.saida);
  }, []);
  useEffect(() => () => { if (saidaMais.current) window.clearTimeout(saidaMais.current); }, []);

  /*
   * Folhear o fichário: a divisória ativa da lateral desliza até o novo item e a tela nova entra
   * no sentido da troca (--bm-dir lido pelo .bm-page). O sentido vem antes da medida do marcador:
   * a leitura de offsetTop força o cálculo de estilo e a animação da tela já sairia com o valor.
   */
  const navRef = useRef<HTMLElement>(null);
  const rotaAnterior = useRef<string | null>(null);
  const marcaRef = useRef<HTMLSpanElement>(null);
  useLayoutEffectSeguro(() => {
    const sentido = sentidoTroca(ORDEM_MENU, rotaAnterior.current, pathname);
    document.documentElement.style.setProperty('--bm-dir', sentido === -1 ? '-1' : '1');
    rotaAnterior.current = pathname;
  }, [pathname]);
  // O drawer "Mais" e lg:hidden — so existe no mobile/tablet.
  useScrollLock(maisAberto, { apenasMobile: true });

  const permitido = (item: ItemNav) => !item.permissao || pode(permissoes, item.permissao);
  const setoresFiltrados  = SETORES_NAV
    .map(setor => ({ ...setor, itens: setor.itens.filter(permitido) }))
    .filter(setor => setor.itens.length > 0);
  const rodapeFiltrado    = RODAPE_NAV.filter(permitido);
  const mobileNavFiltrado = MOBILE_NAV.filter(permitido);
  const maisNavFiltrado   = MAIS_NAV.filter(permitido);

  /**
   * Sino e badges pelas mesmas regras da tela de Notificações (shared): só o que a permissão deixa
   * ver (despesas só com financeiro.ver, estoque com estoque.acessar, comissões todas ou as
   * próprias, comandas com comanda.fechar). Só contagens (`count head`), não os dados completos
   * dos alertas: a Sidebar carrega em toda página. Carga com erro mantém o número anterior.
   */
  const atualizarBadges = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const acesso = { userId: user.id, pode: (a: Acesso) => pode(permissoes, a) };
    const [contagens, naoLidas] = await Promise.all([
      carregarContagensSino(supabase, empresaId, acesso).catch(() => null),
      contarAvisosNaoLidos(supabase, empresaId, user.id).catch(() => null),
    ]);
    const b = badgesDoMenu(contagens, permissoes, naoLidas);
    if (b.sino !== null) setAlertCount(b.sino);
    if (b.comissoes !== null) setComissoesCount(b.comissoes);
    if (b.comandas !== null) setComandasAbertasCount(b.comandas);
  }, [empresaId, permissoes]);

  useEffect(() => {
    atualizarBadges().catch(() => {});
    // A tela de Notificações avisa quando marca avisos como lidos.
    const ouvir = () => { atualizarBadges().catch(() => {}); };
    window.addEventListener(EVENTO_SINO, ouvir);
    return () => window.removeEventListener(EVENTO_SINO, ouvir);
  }, [atualizarBadges]);

  async function sair() {
    // Antes do signOut: a inscrição de push deste navegador sai junto com a conta.
    await desinscreverPushDoNavegador();
    await supabase.auth.signOut();
    router.push('/login');
  }

  const isActive = (href: string) => rotaAtiva(pathname, href);

  const chaveMenu = setoresFiltrados.map(s => s.itens.map(i => i.href).join(',')).join('|');
  // Medida direto no elemento (sem estado): a primeira posição entra sem deslizar; as seguintes
  // deslizam. Com o marcador posto, `nav[data-marca]` tira o fundo próprio do item ativo (CSS).
  useLayoutEffectSeguro(() => {
    const nav = navRef.current;
    const marcaEl = marcaRef.current;
    if (!nav || !marcaEl) return;
    const ativo = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!ativo) {
      delete nav.dataset.marca;
      marcaEl.style.opacity = '0';
      marcaEl.dataset.instantaneo = '';
      return;
    }
    const primeira = marcaEl.dataset.instantaneo !== undefined;
    marcaEl.style.height = `${ativo.offsetHeight}px`;
    marcaEl.style.transform = `translateY(${ativo.offsetTop}px)`;
    marcaEl.style.opacity = '1';
    nav.dataset.marca = '';
    if (primeira) {
      // Depois de pintar no lugar, as próximas trocas deslizam.
      const id = requestAnimationFrame(() => { delete marcaEl.dataset.instantaneo; });
      return () => cancelAnimationFrame(id);
    }
  }, [pathname, chaveMenu]);

  /** Contador de cada item do menu (null = sem contador). */
  function contadorDe(href: string) {
    if (href === '/comanda' && comandasAbertasCount > 0)
      return <Contador n={comandasAbertasCount} cor="var(--color-rose)" title="Comandas não fechadas" />;
    if (href === '/comissoes' && comissoesCount > 0)
      return <Contador n={comissoesCount} cor="var(--color-amber)" title="Comissões a pagar" />;
    if (href === '/notificacoes' && alertCount > 0)
      return <Contador n={alertCount} cor="var(--color-rose)" max={9} />;
    return null;
  }

  function itemRail(item: ItemNav) {
    const { href, label, icon: Icon } = item;
    const active = isActive(href);
    return (
      <Link key={href} href={href} aria-current={active ? 'page' : undefined}
        className={`bm-rail-item relative z-[1] flex items-center gap-2.5 pl-3 pr-3 h-9 text-[13.5px] rounded-l-lg${active ? ' is-active' : ''}`}
        style={{
          color:      active ? 'var(--color-ink)' : 'var(--color-rail-ink)',
          background: active ? 'var(--color-bg)' : undefined,
          fontWeight: active ? 650 : 500,
        }}>
        <Icon size={16} strokeWidth={active ? 2.2 : 1.8}
          style={{ color: active ? 'var(--color-primary)' : 'var(--color-rail-muted)' }} />
        <span className="truncate">{label}</span>
        {contadorDe(href)}
      </Link>
    );
  }

  return (
    <>
      {/* ── Menu desktop: capa do fichário ─────────────────────── */}
      <aside className="hidden lg:flex fixed top-0 left-0 h-screen w-60 flex-col z-40"
        style={{ background: 'var(--color-rail)' }}>

        {/* Estúdio */}
        <div className="pl-5 pr-4 pt-5 pb-4">
          <div className="flex items-center gap-3">
            {empresaLogo ? (
              <Image src={empresaLogo} alt={empresaNome} width={36} height={36} unoptimized
                className="w-9 h-9 rounded-lg object-contain flex-shrink-0"
                style={{ background: '#FBFAF8' }} />
            ) : (
              <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,0.10)' }}>
                <span className="text-sm font-bold" style={{ color: 'var(--color-rail-ink)' }}>
                  {empresaNome.trim().charAt(0).toUpperCase() || 'B'}
                </span>
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[14px] font-bold truncate" style={{ color: '#FFFFFF', lineHeight: 1.2 }}>{empresaNome}</p>
              <p className="text-[12px] truncate" style={{ color: 'var(--color-rail-muted)' }}>{empresaSegmento}</p>
            </div>
          </div>
          {vinculos.length >= 2 && (
            <div className="mt-3"><SeletorEmpresa vinculos={vinculos} empresaId={empresaId} /></div>
          )}
        </div>

        {/* Setores */}
        <nav ref={navRef} className="bm-rail-nav relative flex-1 overflow-y-auto pl-3 pb-4 flex flex-col" aria-label="Menu principal">
          {/* Divisória ativa que desliza; posição e altura postas pelo efeito acima. */}
          <span ref={marcaRef} aria-hidden data-instantaneo=""
            className="bm-rail-marca absolute left-3 right-0 top-0 h-9 rounded-l-lg pointer-events-none"
            style={{ background: 'var(--color-bg)', opacity: 0 }} />
          {setoresFiltrados.map((setor, i) => (
            <div key={setor.titulo ?? 'inicio'} className={i === 0 ? '' : 'mt-4'}>
              {setor.titulo && (
                <p className="pl-3 pb-1.5 text-[11.5px] font-semibold" style={{ color: 'var(--color-rail-muted)' }}>
                  {setor.titulo}
                </p>
              )}
              <div className="flex flex-col gap-px">
                {setor.itens.map(itemRail)}
              </div>
            </div>
          ))}
        </nav>

        {/* Rodapé */}
        <div className="pl-3 pb-4 pt-3 flex flex-col gap-px" style={{ borderTop: '1px solid var(--color-rail-line)' }}>
          {rodapeFiltrado.map(itemRail)}
          <button onClick={sair}
            className="bm-rail-item flex items-center gap-2.5 pl-3 pr-3 h-9 text-[13.5px] font-medium rounded-l-lg w-full text-left"
            style={{ color: 'var(--color-rail-muted)' }}>
            <LogOut size={16} strokeWidth={1.8} />
            Sair
          </button>
        </div>
      </aside>

      {/* ── Menu inferior mobile ─────────────────────────────── */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex" aria-label="Menu"
        style={{
          background:    'var(--color-nav-bg)',
          borderTop:     '1px solid var(--color-border)',
          // border-box: o min-height inclui o padding da safe area. Com só a altura da nav, no
          // iPhone ela ficava ~14px menor que o espaço reservado (`--bm-mobile-nav-space`) e
          // sobrava uma faixa de fundo entre o rodapé da Comanda e o menu.
          minHeight:     'var(--bm-mobile-nav-space)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}>
        {mobileNavFiltrado.map(({ href, label, icon: Icon }) => {
          const isMais = href === '/mais';
          const active = isMais
            ? maisNavFiltrado.some(({ href: h }) => isActive(h))
            : isActive(href);
          const handleClick = isMais
            ? (e: React.MouseEvent) => { e.preventDefault(); setMaisAberto(true); }
            : undefined;
          const ponto = (href === '/agenda' && alertCount > 0) || (href === '/comanda' && comandasAbertasCount > 0);
          return (
            <Link key={href} href={isMais ? '#' : href}
              onClick={handleClick}
              aria-current={active && !isMais ? 'page' : undefined}
              className="relative flex-1 flex flex-col items-center justify-center py-2 gap-1 press"
            >
              {active && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-b"
                  style={{ background: 'var(--color-primary)' }} />
              )}
              <Icon size={20} strokeWidth={active ? 2.2 : 1.8}
                style={{ color: active ? 'var(--color-primary)' : 'var(--color-ink3)' }} />
              <span className="text-[11px] leading-none"
                style={{
                  color:      active ? 'var(--color-primary)' : 'var(--color-ink3)',
                  fontWeight: active ? 650 : 500,
                }}>
                {label}
              </span>
              {ponto && (
                <span className="absolute top-1.5 left-[calc(50%+6px)] w-1.5 h-1.5 rounded-full"
                  style={{ background: 'var(--color-rose)' }} />
              )}
            </Link>
          );
        })}
      </nav>

      {/* ── Drawer "Mais" mobile, agrupado por setor ───────────── */}
      {maisAberto && (
        <>
          <div className={`lg:hidden bm-modal fixed inset-0 z-50 bg-black/40 ${maisSaindo ? 'bm-sai-fundo' : 'bm-entra-fundo'}`}
            onClick={fecharMais} />
          <div role="dialog" aria-label="Mais opções"
            className={`lg:hidden fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl overflow-hidden max-h-[85dvh] overflow-y-auto overscroll-none ${maisSaindo ? 'bm-sai-gaveta' : 'bm-entra-gaveta'}`}
            style={{ background: 'linear-gradient(#2C1750 50%, var(--color-bg) 50%)' }}>
            {/* Topo na faixa ameixa (redesign Fichário, 2026-12): estúdio em lilás e "Mais" em branco. */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-4" style={{ background: '#2C1750' }}>
              <div className="min-w-0">
                <p className="text-[12.5px] font-medium break-words" style={{ color: '#B9A9D6' }}>{empresaNome}</p>
                <p className="text-[20px] font-bold" style={{ color: '#fff', letterSpacing: '-0.015em' }}>Mais</p>
              </div>
              <button onClick={fecharMais} aria-label="Fechar"
                className="w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(255,255,255,.1)' }}>
                <X size={16} style={{ color: '#fff' }} strokeWidth={2.2}/>
              </button>
            </div>
            {/* Fundo da gaveta: ameixa em cima (sem fio claro na borda arredondada) e claro embaixo, para o
                elástico do iOS no fim da lista não mostrar uma faixa roxa. */}
            <div className="pt-2" style={{ background: 'var(--color-bg)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
            {vinculos.length >= 2 && (
              <div className="px-4 pt-2"><SeletorEmpresa vinculos={vinculos} empresaId={empresaId} /></div>
            )}
            {/* Mesmos setores do menu do computador; Ajustes sem título, com "Sair" no fim da lista. */}
            {SETORES_MAIS.map(setor => {
              const itens = maisNavFiltrado.filter(i => i.setor === setor);
              const ehAjustes = setor === 'Ajustes';
              if (itens.length === 0 && !ehAjustes) return null;
              const linha = (idx: number) => ({ borderTop: idx === 0 ? undefined : '1px solid var(--color-border-soft)' });
              return (
                <div key={setor} className="px-4 pt-3">
                  {!ehAjustes && <p className="px-1 pb-1.5 text-[13px] font-semibold" style={{ color: 'var(--color-ink3)' }}>{setor}</p>}
                  <div className="rounded-[10px] overflow-hidden" style={{ border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
                    {itens.map(({ href, label, icon: Icon }, idx) => {
                      const active = isActive(href);
                      const contador = contadorDe(href);
                      return (
                        <Link key={href} href={href} onClick={fecharMais}
                          aria-current={active ? 'page' : undefined}
                          className="flex items-center gap-3 px-4 min-h-12 py-2.5 press"
                          style={{ background: active ? 'var(--color-primary-soft)' : undefined, ...linha(idx) }}>
                          <Icon size={18} strokeWidth={active ? 2.2 : 1.8} style={{ color: 'var(--color-primary)' }} />
                          <span className="text-[14px] break-words" style={{ color: 'var(--color-ink)', fontWeight: active ? 650 : 500 }}>
                            {label}
                          </span>
                          {contador ?? <ChevronRight size={16} className="ml-auto flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />}
                        </Link>
                      );
                    })}
                    {ehAjustes && (
                      <button onClick={() => { setMaisAberto(false); sair(); }}
                        className="w-full flex items-center gap-3 px-4 min-h-12 py-2.5 press text-left"
                        style={linha(itens.length)}>
                        <LogOut size={18} strokeWidth={1.8} style={{ color: 'var(--color-rose)' }}/>
                        <span className="text-[14px] font-medium" style={{ color: 'var(--color-rose)' }}>Sair</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="pb-4" />
            </div>
          </div>
        </>
      )}
    </>
  );
}
