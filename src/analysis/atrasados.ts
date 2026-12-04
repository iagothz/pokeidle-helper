export const ATRASADOS = { mult: 500, nivelTeto: 3000, multDepoisDoTeto: 10 } as const;

const inteiro = (v: unknown) => Math.floor(Number(v)) || 0;

export function multAtrasados(alvo: number | undefined, nivel: number): number {
  const n = inteiro(nivel);
  if (!(inteiro(alvo) > n)) return 1;
  return n < ATRASADOS.nivelTeto ? ATRASADOS.mult : ATRASADOS.multDepoisDoTeto;
}

export function viradasAtrasados(alvo: number, nivel: number): number[] {
  const n = inteiro(nivel);
  const a = inteiro(alvo);
  return [ATRASADOS.nivelTeto, a].filter((v, i, l) => v > n && v <= a && l.indexOf(v) === i);
}
