'use client';

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { atalhosLigados } from '@/lib/aparelho';
import { camadaAberta, letraAtalho } from '@/lib/atalhosTeclado';

const BUSCA = '[data-busca-comanda] input';
const CLIENTE = 'button[data-cliente-comanda]:not(:disabled)';
const METODO = 'button[data-metodo-comanda]:not(:disabled)';
const TITULO = '[data-titulo-comanda]';
const CAMPO = 'input, select, textarea, [contenteditable=true], [role=combobox]';
/** A partir daqui a lista e a comanda aparecem lado a lado (mesma medida de `comanda.css`). */
const LADO_A_LADO = '(min-width: 768px)';

function editandoFora(painel: HTMLElement) {
  const foco = document.activeElement;
  return !painel.contains(foco) && !!foco?.closest(CAMPO);
}

function focarBusca(painel: HTMLElement) {
  const campo = painel.querySelector<HTMLInputElement>(BUSCA);
  campo?.focus();
  if (campo && document.activeElement === campo) campo.select();
}

/** As setas percorrem controles disponíveis. Enter e Espaço continuam sendo ações nativas do botão. */
function percorrer(evento: KeyboardEvent, painel: HTMLElement, seletor: string, eixo: 'fila' | 'metodo') {
  const botoes = Array.from(painel.querySelectorAll<HTMLButtonElement>(seletor));
  const indice = botoes.indexOf(evento.target as HTMLButtonElement);
  if (indice < 0) return;
  const tecla = evento.key;
  let destino: number;
  if (tecla === 'Home') destino = 0;
  else if (tecla === 'End') destino = botoes.length - 1;
  else if (tecla === 'ArrowUp' || (eixo === 'metodo' && tecla === 'ArrowLeft')) destino = indice - 1;
  else if (tecla === 'ArrowDown' || (eixo === 'metodo' && tecla === 'ArrowRight')) destino = indice + 1;
  else return;
  evento.preventDefault();
  if (eixo === 'fila' && destino < 0) focarBusca(painel);
  else botoes[(destino + botoes.length) % botoes.length].focus();
}

/**
 * Atalhos locais e restauração do foco. Nenhum atalho grava ou confirma uma cobrança: F (ou
 * Alt+Shift+R) só leva ao botão de fechar, e quem confirma é o Enter.
 */
export function useTecladoComanda({
  chave, recibo, ocupada, escolherForma, limparBusca, formasNaTela,
}: {
  /** Linha aberta da lista (dia + cartão). */
  chave?: string;
  recibo: boolean;
  ocupada: boolean;
  /** Tecla 1 a 9: a forma de pagamento naquela posição. */
  escolherForma: (posicao: number) => void;
  limparBusca: () => void;
  /** Formas já lançadas, em ordem. Mudou depois de um toque: o foco vai para o valor. */
  formasNaTela: string;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const anterior = useRef<string | undefined>(undefined);
  const estavaNoRecibo = useRef(false);
  const selecionarValor = useRef(false);

  useLayoutEffect(() => {
    const tela = painel.current;
    if (!tela || camadaAberta()) return;
    const busca = tela.querySelector<HTMLInputElement>(BUSCA);
    busca?.setAttribute('aria-keyshortcuts', 'Alt+Shift+B');
    if (recibo) {
      tela.querySelector<HTMLElement>('.fechar-recibo')?.focus();
    } else if (chave && chave !== anterior.current) {
      tela.querySelector<HTMLElement>(TITULO)?.focus();
    } else if (!chave && (anterior.current || estavaNoRecibo.current)) {
      // A comanda que acabou de fechar muda de aba: o foco vai para a primeira que falta fechar.
      const fila = Array.from(tela.querySelectorAll<HTMLButtonElement>(CLIENTE));
      const cliente = fila.find(b => b.dataset.clienteComanda === anterior.current) ?? fila[0];
      if (cliente) cliente.focus();
      else busca?.focus();
    }
    if (chave || !recibo) anterior.current = chave;
    estavaNoRecibo.current = recibo;
  }, [chave, recibo]);

  useEffect(() => {
    const tela = painel.current;
    if (!tela || camadaAberta() || editandoFora(tela) || !window.matchMedia?.('(pointer: fine)').matches) return;
    if (document.activeElement === document.body || !tela.contains(document.activeElement)) {
      tela.querySelector<HTMLInputElement>(BUSCA)?.focus({ preventScroll: true });
    }
  }, []);

  useLayoutEffect(() => {
    if (!selecionarValor.current) return;
    selecionarValor.current = false;
    const campos = painel.current?.querySelectorAll<HTMLInputElement>('[data-valor-pagamento]');
    const campo = campos?.[campos.length - 1];
    if (!campo || camadaAberta()) return;
    campo.focus();
    campo.select();
  }, [formasNaTela]);

  const buscar = useCallback(() => {
    const tela = painel.current;
    if (!tela || ocupada || camadaAberta() || editandoFora(tela)) return;
    if ((chave || recibo) && !window.matchMedia?.(LADO_A_LADO).matches) return;
    focarBusca(tela);
  }, [ocupada, chave, recibo]);

  /**
   * Leva ao botão de fechar. Aguarda o recálculo de preço ou quantidade no blur: se o total deixou
   * de estar coberto, o foco fica no resumo com o motivo do bloqueio.
   */
  const conferir = useCallback((tela: HTMLElement) => {
    const resumo = tela.querySelector<HTMLElement>('[data-resumo-comanda]');
    resumo?.focus();
    queueMicrotask(() => {
      if (resumo && document.activeElement === resumo && !camadaAberta()) {
        resumo.querySelector<HTMLButtonElement>('[data-confirmar-comanda]:enabled')?.focus();
      }
    });
  }, []);

  const aoEscolher = useEffectEvent(escolherForma);

  useEffect(() => {
    function atalho(evento: globalThis.KeyboardEvent) {
      const tela = painel.current;
      if (!tela || ocupada || evento.defaultPrevented || evento.repeat || evento.isComposing || evento.keyCode === 229 ||
        evento.ctrlKey || evento.metaKey || evento.getModifierState('AltGraph') || camadaAberta() || editandoFora(tela)) return;
      if (!evento.altKey && !evento.shiftKey) {
        // Uma tecla só, fora dos campos: 1 a 9 escolhe a forma de pagamento e F vai conferir.
        if (!chave || recibo || !atalhosLigados() || (evento.target as Element | null)?.closest?.(CAMPO)) return;
        if (/^[1-9]$/.test(evento.key)) { evento.preventDefault(); aoEscolher(Number(evento.key)); }
        else if (evento.key.toLowerCase() === 'f') { evento.preventDefault(); conferir(tela); }
        return;
      }
      if (!evento.altKey || !evento.shiftKey) return;
      const tecla = letraAtalho(evento);
      if (tecla === 'b') { evento.preventDefault(); buscar(); return; }
      if (!chave || recibo) return;
      if (tecla === 'p') {
        evento.preventDefault();
        tela.querySelector<HTMLElement>(METODO)?.focus();
      } else if (tecla === 'r') {
        evento.preventDefault();
        conferir(tela);
      }
    }
    window.addEventListener('keydown', atalho);
    window.addEventListener('bm:buscar-comanda', buscar);
    return () => {
      window.removeEventListener('keydown', atalho);
      window.removeEventListener('bm:buscar-comanda', buscar);
    };
  }, [buscar, chave, conferir, ocupada, recibo]);

  function navegar(evento: KeyboardEvent<HTMLDivElement>) {
    const alvo = evento.target;
    if (!(alvo instanceof HTMLElement) || evento.defaultPrevented || evento.nativeEvent.isComposing || evento.nativeEvent.keyCode === 229 ||
      evento.ctrlKey || evento.metaKey || evento.altKey || evento.shiftKey || camadaAberta()) return;
    const tela = evento.currentTarget;
    const tecla = evento.key;
    if ((tecla === 'Enter' || tecla === ' ') && evento.repeat && alvo.matches('button')) {
      evento.preventDefault();
      return;
    }
    if (ocupada) return;
    if (alvo.matches(BUSCA)) {
      if (tecla === 'Escape') { evento.preventDefault(); limparBusca(); return; }
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(tecla)) return;
      evento.preventDefault();
      const fila = tela.querySelectorAll<HTMLButtonElement>(CLIENTE);
      if (tecla === 'Enter') {
        if (!evento.repeat) fila[0]?.click();
      } else fila[tecla === 'ArrowDown' ? 0 : fila.length - 1]?.focus();
      return;
    }
    if (alvo.matches(CLIENTE)) {
      if (tecla === 'Escape') focarBusca(tela);
      else percorrer(evento, tela, CLIENTE, 'fila');
    } else if (alvo.matches(METODO) && tecla !== 'Escape') {
      percorrer(evento, tela, METODO, 'metodo');
    } else if (tecla === 'Escape' && chave && !alvo.matches('input, textarea, select, [role=combobox]')) {
      evento.preventDefault();
      tela.querySelector<HTMLElement>('[data-voltar-comanda]')?.focus();
    }
  }

  /** A remoção de um botão não deve deixar o teclado perdido no início da página. */
  function focarEditor(secao: 'itens' | 'pagamento') {
    const tela = painel.current;
    ((secao === 'pagamento' && tela?.querySelector<HTMLElement>(METODO)) || tela?.querySelector<HTMLElement>(TITULO))?.focus();
  }

  return { painel, navegar, selecionarValor, focarEditor, buscar };
}
