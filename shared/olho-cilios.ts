/**
 * @file olho-cilios.ts
 * Desenho do olho com o mapping dos cílios, igual no web (SVG) e no app (react-native-svg).
 * Só devolve os caminhos: cor e traço ficam com a tela. Área do desenho: `CAIXA_OLHO`.
 */

/** Área do desenho: x, y, largura e altura. */
export const CAIXA_OLHO = '0 -18 240 128';

type Ponto = readonly [number, number];
const PALPEBRA: readonly Ponto[] = [[0, 84], [44, 40], [138, 26], [210, 66]];
const PALPEBRA_BAIXO: readonly Ponto[] = [[0, 84], [58, 116], [150, 114], [210, 66]];

/** Quanto cada curvatura vira o fio. Curvatura desconhecida usa a C. */
const CURVAS: Readonly<Record<string, number>> = { B: .25, C: .5, CC: .72, D: .95, L: .85, M: .8 };
export const ehCurvatura = (x: string): boolean => Object.prototype.hasOwnProperty.call(CURVAS, x);

function naCurva(p: readonly Ponto[], u: number): Ponto {
  const a = 1 - u;
  const eixo = (k: 0 | 1) => a * a * a * p[0][k] + 3 * a * a * u * p[1][k] + 3 * a * u * u * p[2][k] + u * u * u * p[3][k];
  return [eixo(0), eixo(1)];
}

export type DesenhoOlho = {
  /** Contorno fechado do olho (também recorta a íris). */
  contorno: string;
  /** Só a pálpebra de cima, onde os fios nascem. */
  palpebra: string;
  /** Linhas entre as sete partes. */
  guias: string;
  /** Todos os fios num caminho só. */
  fios: string;
  /** Centro da íris no eixo x (o y é sempre 66). */
  iris: number;
};

/**
 * Olho visto de frente. `mm` vai do canto de dentro ao de fora (sete partes); `lado` é o olho da
 * cliente: o direito dela aparece com o canto de fora à esquerda.
 */
export function desenhoDoOlho(mm: readonly number[], lado: 'd' | 'e', curvatura = 'C'): DesenhoOlho {
  const x = (v: number) => (lado === 'd' ? 225 - v : 15 + v).toFixed(1);
  const y = (v: number) => v.toFixed(1);
  const k = CURVAS[curvatura] ?? .5;
  const tamanho = (u: number) => {
    const t = Math.min(6, Math.max(0, u * 7 - .5));
    const i = Math.floor(t);
    return mm[i] + (mm[Math.min(6, i + 1)] - mm[i]) * (t - i);
  };
  const angulo = (u: number) => (-26 + 82 * u) * Math.PI / 180;

  const FIOS = 34;
  let fios = '';
  for (let i = 0; i <= FIOS; i++) {
    const u = .035 + .945 * i / FIOS;
    const [px, py] = naCurva(PALPEBRA, u);
    const l = Math.max(6, (tamanho(u) - 4) * 4.5 + 5) * (i % 2 ? .93 : 1);
    const a = angulo(u);
    const b = a + (.25 + k * .55) * (u < .22 ? -.5 : 1);
    const cx = px + Math.sin(b) * l * .55, cy = py - Math.cos(b) * l * .5;
    const fx = px + Math.sin(a) * l, fy = py - Math.cos(a) * l;
    fios += `M${x(px - 1.25)} ${y(py)}Q${x(cx - .5)} ${y(cy)} ${x(fx)} ${y(fy)}Q${x(cx + .7)} ${y(cy + .5)} ${x(px + 1.25)} ${y(py)}Z`;
  }

  let guias = '';
  for (let i = 1; i <= 6; i++) {
    const [px, py] = naCurva(PALPEBRA, i / 7);
    const a = angulo(i / 7);
    guias += `M${x(px)} ${y(py)}L${x(px + Math.sin(a) * 52)} ${y(py - Math.cos(a) * 52)}`;
  }

  const p = (l: readonly Ponto[], i: number) => `${x(l[i][0])} ${l[i][1]}`;
  const palpebra = `M${p(PALPEBRA, 0)}C${p(PALPEBRA, 1)} ${p(PALPEBRA, 2)} ${p(PALPEBRA, 3)}`;
  return {
    palpebra, guias, fios,
    contorno: `${palpebra}C${p(PALPEBRA_BAIXO, 2)} ${p(PALPEBRA_BAIXO, 1)} ${p(PALPEBRA_BAIXO, 0)}Z`,
    iris: Number(x(106)),
  };
}

/** Os números seguem a posição na tela: no olho direito dela, o canto de fora fica à esquerda. */
export const ordemDoOlho = (lado: 'd' | 'e'): readonly number[] => (lado === 'd' ? [6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6]);
