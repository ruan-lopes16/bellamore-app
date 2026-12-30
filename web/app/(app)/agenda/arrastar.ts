'use client';

/**
 * @file agenda/arrastar.ts
 * Mover um atendimento direto na grade (Dia e Semana), com mouse, dedo ou teclado.
 *
 * - Mouse: arrasta depois de 6 px. Dedo: segurar 260 ms (antes disso a tela rola normalmente).
 * - O destino aparece como um espaço tracejado; se houver choque, ele fica rosa e diz com quem.
 * - Esc cancela. Soltar num horário ocupado devolve o cartão ao lugar.
 * - A grade marca o que é o quê: cartão `data-mover={id}`, coluna `data-coluna-prof` + `data-coluna-dia`.
 *
 * As regras (quem pode, o que impede, gravar) ficam com a página; aqui só há gesto e desenho.
 */
import { useCallback, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { horaDoClique, horaDosMinutos, PASSO_MIN, TL_HOUR_H, TL_MIN_H, type AlvoMover } from './visoes';
import { movimentoReduzido } from '@/lib/aparelho';
import type { Janela } from '@shared/agenda';

export type OrigemMover = AlvoMover & { duracao: number };

export type RegrasMover = {
  /** Onde o atendimento está agora, ou null quando ele não pode ser movido (concluído, sem permissão). */
  origem: (id: string) => OrigemMover | null;
  /** Texto curto do que impede o destino, ou null quando está livre. */
  impedimento: (id: string, alvo: AlvoMover) => string | null;
  soltar: (id: string, alvo: AlvoMover) => void;
  negar: (id: string, alvo: AlvoMover) => void;
};

const MARGEM_ROLAGEM = 56;
const MENU_DE_BAIXO = 64;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Coluna sob o ponto: no Dia basta a horizontal; na Semana a célula tem altura própria. */
function colunaEm(caixa: HTMLElement, x: number, y: number, porDia: boolean) {
  return Array.from(caixa.querySelectorAll<HTMLElement>('[data-coluna-prof]')).find(c => {
    const r = c.getBoundingClientRect();
    return x >= r.left && x <= r.right && (porDia || (y >= r.top && y <= r.bottom));
  });
}

/**
 * Liga o gesto na área rolável da grade. Devolve a função para o `ref` do contêiner (a grade só
 * existe depois do esqueleto). `janela` nula = Semana: muda dia e profissional e mantém a hora.
 */
export function useArrastar(regras: RegrasMover | undefined, janela: Janela | null) {
  const atual = useRef({ regras, janela });
  useLayoutEffect(() => { atual.current = { regras, janela }; });

  return useCallback((caixa: HTMLElement | null) => {
    if (!caixa) return;
    const ligacao = new AbortController();
    let cancelar: (() => void) | null = null;
    let arrastando = false;

    caixa.addEventListener('pointerdown', e => {
      const cartao = (e.target as HTMLElement).closest<HTMLElement>('[data-mover]');
      const id = cartao?.dataset.mover;
      const origem = id && !cancelar ? atual.current.regras?.origem(id) : null;
      if (!cartao || !id || !origem || e.button !== 0 || !e.isPrimary) return;
      cancelar = pegar(caixa, cartao, id, origem, e, atual.current.janela, () => atual.current.regras,
        v => { arrastando = v; }, () => { cancelar = null; });
    }, { signal: ligacao.signal });
    // Só depois de pegar o cartão com o dedo a página para de rolar (precisa ser um ouvinte ativo).
    caixa.addEventListener('touchmove', e => { if (arrastando) e.preventDefault(); }, { passive: false, signal: ligacao.signal });

    return () => { cancelar?.(); ligacao.abort(); };
  }, []);
}

function pegar(
  caixa: HTMLElement, cartao: HTMLElement, id: string, origem: OrigemMover, inicio: PointerEvent, janela: Janela | null,
  regras: () => RegrasMover | undefined, marcar: (v: boolean) => void, aoFim: () => void,
) {
  const fim = new AbortController();
  const opcoes = { signal: fim.signal };
  const mouse = inicio.pointerType === 'mouse';
  const pagina = document.scrollingElement ?? document.documentElement;
  const rolagem = () => ({ x: caixa.scrollLeft, y: caixa.scrollTop + pagina.scrollTop });
  const r0 = cartao.getBoundingClientRect();
  const s0 = rolagem();
  const ponto = { x: inicio.clientX, y: inicio.clientY };
  let ativo = false;
  let quadro = 0;
  let alvo: AlvoMover | null = null;
  let motivo: string | null = null;
  const lugar = document.createElement('span');
  lugar.className = 'agenda-lugar';
  lugar.setAttribute('aria-hidden', 'true');

  function ligar() {
    ativo = true;
    marcar(true);
    cartao.classList.add('levando');
    caixa.classList.add('movendo');
    try { cartao.setPointerCapture(inicio.pointerId); } catch { /* o ponteiro já saiu */ }
    quadro = requestAnimationFrame(passo);
  }

  function desenhar() {
    const s = rolagem();
    const dx = ponto.x - inicio.clientX;
    const dy = ponto.y - inicio.clientY;
    cartao.style.transform = `translate(${dx + s.x - s0.x}px, ${dy + s.y - s0.y}px)`;
    const coluna = colunaEm(caixa, ponto.x, ponto.y, !!janela);
    if (!coluna) { alvo = null; lugar.remove(); return; }
    let ini = origem.ini;
    if (janela) {
      const topo = r0.top + dy - coluna.getBoundingClientRect().top;
      const passos = Math.round(topo / TL_MIN_H / PASSO_MIN);
      ini = limitar(janela.ini * 60 + passos * PASSO_MIN, janela.ini * 60, Math.max(janela.ini * 60, janela.fim * 60 - origem.duracao));
    }
    const novo = { dia: coluna.dataset.colunaDia!, profId: coluna.dataset.colunaProf!, ini };
    if (alvo && lugar.parentNode === coluna && alvo.ini === novo.ini) return;
    alvo = novo;
    motivo = igual(novo, origem) ? null : regras()?.impedimento(id, novo) ?? null;
    lugar.classList.toggle('ruim', !!motivo);
    lugar.textContent = motivo ?? horaDosMinutos(ini);
    // Na mesma coluna o cartão cobre o lugar de destino: a hora nova vai escrita nele também.
    if (janela) {
      cartao.dataset.hora = lugar.textContent;
      cartao.classList.toggle('ruim', !!motivo);
    }
    if (janela) {
      lugar.style.top = `${(ini - janela.ini * 60) * TL_MIN_H + 2}px`;
      lugar.style.height = `${Math.max(22, origem.duracao * TL_MIN_H - 4)}px`;
    }
    if (lugar.parentNode !== coluna) coluna.append(lugar);
  }

  /** Perto da borda a grade rola sozinha, mesmo com o ponteiro parado. */
  function passo() {
    const c = caixa.getBoundingClientRect();
    const rolar = (perto: number) => limitar(perto / 5, -11, 11);
    // No Dia do computador a grade rola por dentro; no celular e na Semana quem rola é a página,
    // descontando os nomes presos no alto e o menu de baixo.
    const porDentro = !!janela && caixa.scrollHeight > caixa.clientHeight + 1;
    const alvoY = porDentro ? caixa : pagina;
    const topoY = janela ? Math.max(c.top, 0) + MARGEM_ROLAGEM : 0;
    const baseY = porDentro ? Math.min(c.bottom, innerHeight) : innerHeight - (innerWidth < 1024 ? MENU_DE_BAIXO : 0);
    if (ponto.y > baseY - MARGEM_ROLAGEM) alvoY.scrollTop += rolar(ponto.y - (baseY - MARGEM_ROLAGEM));
    else if (ponto.y < topoY + MARGEM_ROLAGEM) alvoY.scrollTop += rolar(ponto.y - (topoY + MARGEM_ROLAGEM));
    if (ponto.x > c.right - MARGEM_ROLAGEM) caixa.scrollLeft += rolar(ponto.x - (c.right - MARGEM_ROLAGEM));
    else if (ponto.x < c.left + MARGEM_ROLAGEM) caixa.scrollLeft += rolar(ponto.x - (c.left + MARGEM_ROLAGEM));
    desenhar();
    quadro = requestAnimationFrame(passo);
  }

  const espera = mouse ? 0 : window.setTimeout(() => { ligar(); navigator.vibrate?.(8); }, 260);

  addEventListener('pointermove', e => {
    if (e.pointerId !== inicio.pointerId) return;
    ponto.x = e.clientX;
    ponto.y = e.clientY;
    if (ativo) return;
    if (Math.hypot(e.clientX - inicio.clientX, e.clientY - inicio.clientY) < (mouse ? 6 : 10)) return;
    // Com o dedo, mexer antes de segurar é rolagem: desiste do gesto.
    if (mouse) ligar(); else encerrar(false);
  }, opcoes);
  addEventListener('pointerup', e => { if (e.pointerId === inicio.pointerId) encerrar(true); }, opcoes);
  addEventListener('pointercancel', () => encerrar(false), opcoes);
  addEventListener('blur', () => encerrar(false), opcoes);
  addEventListener('keydown', e => {
    if (!ativo || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    encerrar(false);
  }, { ...opcoes, capture: true });

  function encerrar(soltou: boolean) {
    clearTimeout(espera);
    cancelAnimationFrame(quadro);
    fim.abort();
    marcar(false);
    aoFim();
    if (!ativo) return;
    if (soltou) desenhar();
    lugar.remove();
    caixa.classList.remove('movendo');
    // O clique que vem depois de soltar abriria o detalhe.
    const semClique = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    addEventListener('click', semClique, { capture: true, once: true });
    const liberar = () => setTimeout(() => removeEventListener('click', semClique, { capture: true }), 80);
    // Com Esc o botão ainda está apertado: o clique só vem quando a pessoa soltar.
    if (soltou) liberar(); else addEventListener('pointerup', liberar, { once: true });

    const mudou = soltou && alvo && !igual(alvo, origem);
    const de = cartao.style.transform;
    const limpar = () => { cartao.classList.remove('levando', 'ruim'); cartao.style.transform = ''; delete cartao.dataset.hora; };
    if (mudou && !motivo) {
      regras()?.soltar(id, alvo!);
      // A nova posição já foi desenhada quando o próximo quadro chega: solta sem piscar.
      requestAnimationFrame(limpar);
      return;
    }
    limpar();
    if (!movimentoReduzido()) cartao.animate?.([{ transform: de }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.16,1,.3,1)' });
    if (mudou) regras()?.negar(id, alvo!);
  }

  return () => encerrar(false);
}

const igual = (a: AlvoMover, b: AlvoMover) => a.dia === b.dia && a.profId === b.profId && a.ini === b.ini;

/**
 * Espaço livre sob o mouse: mostra a hora em que o clique vai agendar. Desenhado direto no DOM para
 * a grade inteira não ser refeita a cada movimento.
 */
export function useVaga(janela: Janela) {
  const atual = useRef(janela);
  useLayoutEffect(() => { atual.current = janela; });
  return useCallback((caixa: HTMLElement | null) => {
    if (!caixa) return;
    const ligacao = new AbortController();
    const vaga = document.createElement('span');
    vaga.className = 'agenda-vaga';
    vaga.setAttribute('aria-hidden', 'true');
    vaga.style.height = `${TL_HOUR_H / 4}px`;
    caixa.addEventListener('pointermove', e => {
      const coluna = e.target as HTMLElement;
      if (e.pointerType !== 'mouse' || !coluna.matches?.('[data-coluna-prof]') || caixa.classList.contains('movendo')) {
        vaga.remove();
        return;
      }
      const hora = horaDoClique(e.clientY - coluna.getBoundingClientRect().top, atual.current);
      const min = Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3)) - atual.current.ini * 60;
      vaga.style.transform = `translateY(${min * TL_MIN_H}px)`;
      vaga.textContent = `+ ${hora}`;
      if (vaga.parentNode !== coluna) coluna.append(vaga);
    }, { signal: ligacao.signal });
    caixa.addEventListener('pointerleave', () => vaga.remove(), { signal: ligacao.signal });
    return () => { ligacao.abort(); vaga.remove(); };
  }, []);
}

/** Shift + setas movem o cartão em foco. Devolve o passo, ou null quando a tecla não é essa. */
export function passoPelaTecla(e: KeyboardEvent): { minutos: number; lado: number } | null {
  if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return null;
  switch (e.key) {
    case 'ArrowUp': return { minutos: -PASSO_MIN, lado: 0 };
    case 'ArrowDown': return { minutos: PASSO_MIN, lado: 0 };
    case 'ArrowLeft': return { minutos: 0, lado: -1 };
    case 'ArrowRight': return { minutos: 0, lado: 1 };
    default: return null;
  }
}
