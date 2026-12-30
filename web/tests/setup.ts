// Fuso fixo nos testes: nada depende do fuso da máquina (CI em UTC, dev em Brasília).
process.env.TZ = 'America/Sao_Paulo';
import '@testing-library/jest-dom';

// O jsdom não tem matchMedia: nos testes a tela é de computador, salvo quando o teste troca.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.scrollTo ??= () => {};
}
