'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { camadaAberta, letraAtalho } from '@/lib/atalhosTeclado';

const BUSCA = '[data-busca-comanda] input';
const CLIENTE = 'button[data-cliente-comanda]:not(:disabled)';
const METODO = 'button[data-metodo-comanda]:not(:disabled)';
const TITULO = '[data-titulo-comanda]';

function editandoFora(painel: HTMLElement) {
  const foco = document.activeElement;
  return !painel.contains(foco) && !!foco?.closest('input, select, textarea, [contenteditable=true], [role=combobox]');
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

/** Atalhos locais e restauração do foco. Nenhum atalho grava ou confirma uma cobrança. */
export function useTecladoComanda({
  chave, recibo, ocupada, semana, mostrarSemana, limparBusca, quantidadePagamentos,
}: {
  chave?: string;
  recibo: boolean;
  ocupada: boolean;
  semana: boolean;
  mostrarSemana: (view: 'semana') => void;
  limparBusca: () => void;
  quantidadePagamentos: number;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const anterior = useRef<string | undefined>(undefined);
  const estavaNoRecibo = useRef(false);
  const buscarAoVoltar = useRef(false);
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
      const cliente = Array.from(tela.querySelectorAll<HTMLButtonElement>(CLIENTE))
        .find(b => b.dataset.clienteComanda === anterior.current);
      if (cliente) cliente.focus();
      else busca?.focus();
    } else if (semana && buscarAoVoltar.current) {
      buscarAoVoltar.current = false;
      focarBusca(tela);
    }
    if (chave || !recibo) anterior.current = chave;
    estavaNoRecibo.current = recibo;
  }, [chave, recibo, semana]);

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
  }, [quantidadePagamentos]);

  const buscar = useCallback(() => {
    const tela = painel.current;
    if (!tela || ocupada || camadaAberta() || editandoFora(tela)) return;
    if ((chave || recibo) && !window.matchMedia?.('(min-width: 1024px)').matches) return;
    if (semana) focarBusca(tela);
    else {
      buscarAoVoltar.current = true;
      mostrarSemana('semana');
    }
  }, [ocupada, chave, recibo, semana, mostrarSemana]);

  useEffect(() => {
    function atalho(evento: globalThis.KeyboardEvent) {
      const tela = painel.current;
      if (!tela || ocupada || evento.defaultPrevented || evento.repeat || evento.isComposing || evento.keyCode === 229 ||
        !evento.altKey || !evento.shiftKey || evento.ctrlKey || evento.metaKey || evento.getModifierState('AltGraph') ||
        camadaAberta() || editandoFora(tela)) return;
      const tecla = letraAtalho(evento);
      if (tecla === 'b') { evento.preventDefault(); buscar(); return; }
      if (!chave || recibo) return;
      if (tecla === 'p') {
        evento.preventDefault();
        tela.querySelector<HTMLElement>(METODO)?.focus();
      } else if (tecla === 'r') {
        evento.preventDefault();
        // Aguarda o recálculo de preço ou quantidade no blur. Se o total deixou
        // de estar coberto, o foco fica no resumo com o motivo do bloqueio.
        const resumo = tela.querySelector<HTMLElement>('[data-resumo-comanda]');
        resumo?.focus();
        queueMicrotask(() => {
          if (resumo && document.activeElement === resumo && !camadaAberta()) {
            resumo.querySelector<HTMLButtonElement>('[data-confirmar-comanda]:enabled')?.focus();
          }
        });
      }
    }
    window.addEventListener('keydown', atalho);
    window.addEventListener('bm:buscar-comanda', buscar);
    return () => {
      window.removeEventListener('keydown', atalho);
      window.removeEventListener('bm:buscar-comanda', buscar);
    };
  }, [buscar, chave, ocupada, recibo]);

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
    painel.current?.querySelector<HTMLElement>(secao === 'itens' ? TITULO : METODO)?.focus();
  }

  return { painel, navegar, selecionarValor, focarEditor };
}
