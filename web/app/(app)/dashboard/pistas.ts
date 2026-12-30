/**
 * @file pistas.ts
 * Em que altura cada horário entra na linha do dia do Início.
 */
type Horario = { de: number; ate: number; nome: string };

/** Largura mínima do cartão do horário (retrato e borda), em px. */
const MINIMO_PX = 34;
/** Letra média do nome (Schibsted 13px, peso 600), arredondada para cima. */
const LETRA_PX = 8;
/** Recuo do nome e o respiro até o vizinho. */
const FOLGA_PX = 10;

/**
 * Horários ao mesmo tempo descem uma pista, para nenhum cobrir o outro. Num atendimento curto, o nome é
 * mais largo que o cartão: ele também ocupa espaço, e o vizinho desce se não couber ao lado.
 * @param itens Em ordem de início.
 * @param pxPorMinuto Escala da linha na tela.
 */
export function emPistas<T extends Horario>(itens: T[], rotulo: (item: T) => string, pxPorMinuto: number): { item: T; pista: number }[] {
  const fins: number[] = [];
  return itens.map(item => {
    const de = item.de * pxPorMinuto;
    let pista = fins.findIndex(fim => fim <= de);
    if (pista < 0) pista = fins.length;
    fins[pista] = Math.max(item.ate * pxPorMinuto, de + MINIMO_PX, de + rotulo(item).length * LETRA_PX + FOLGA_PX);
    return { item, pista };
  });
}
