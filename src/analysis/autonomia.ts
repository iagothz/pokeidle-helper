export const AMOSTRA_MINIMA_MS = 5 * 60_000;
export const USOS_MINIMOS = 3;
const MS_HORA = 3_600_000;

export type CategoriaConsumivel = 'pocao' | 'revive' | 'bola';

export interface EntradaAutonomia {
  msAtivo: number;
  consumo: {
    pocoes: Readonly<Record<string, number>>;
    revives: Readonly<Record<string, number>>;
    bolas: Readonly<Record<string, number>>;
  };
  estoque: {
    itens: Readonly<Record<string, number>>;
    bolas: Readonly<Record<string, number>>;
  };
  reservas?: Readonly<Record<CategoriaSomada, readonly string[]>>;
  nome: (categoria: CategoriaConsumivel, id: string) => string;
}

export type CategoriaSomada = 'pocao' | 'revive';

export const ID_TOTAL = 'total';
const NOME_TOTAL: Record<CategoriaSomada, string> = {
  pocao: 'Poções somadas',
  revive: 'Revives somados',
};

export interface LinhaAutonomia {
  categoria: CategoriaConsumivel;
  id: string;
  nome: string;
  usados: number;
  porHora: number;
  estoque: number;
  suficiente: boolean;
  msRestante: number | null;
}

export interface Autonomia {
  linhas: LinhaAutonomia[];
  totais: LinhaAutonomia[];
  limitante: LinhaAutonomia | null;
}

function quantidade(mapa: Readonly<Record<string, number>>, id: string): number {
  return Math.max(0, Math.floor(Number(mapa[id]) || 0));
}

export function calcularAutonomia(e: EntradaAutonomia): Autonomia {
  const horas = e.msAtivo / MS_HORA;
  const montar = (
    categoria: CategoriaConsumivel,
    id: string,
    nome: string,
    usados: number,
    estoque: number,
  ): LinhaAutonomia => {
    const suficiente = e.msAtivo >= AMOSTRA_MINIMA_MS && usados >= USOS_MINIMOS;
    const porHora = horas > 0 ? usados / horas : 0;
    return {
      categoria,
      id,
      nome,
      usados,
      porHora,
      estoque,
      suficiente,
      msRestante: suficiente && porHora > 0 ? (estoque / porHora) * MS_HORA : null,
    };
  };
  const linha = (
    categoria: CategoriaConsumivel,
    id: string,
    usados: number,
    estoqueMapa: Readonly<Record<string, number>>,
  ) => montar(categoria, id, e.nome(categoria, id), usados, quantidade(estoqueMapa, id));
  const total = (categoria: CategoriaSomada, consumo: Readonly<Record<string, number>>) => {
    const usados = Object.values(consumo).reduce((t, q) => t + q, 0);
    if (usados <= 0) return null;
    const ids = new Set([...Object.keys(consumo), ...(e.reservas?.[categoria] ?? [])]);
    const estoque = [...ids].reduce((t, id) => t + quantidade(e.estoque.itens, id), 0);
    return montar(categoria, ID_TOTAL, NOME_TOTAL[categoria], usados, estoque);
  };
  const totais = [total('pocao', e.consumo.pocoes), total('revive', e.consumo.revives)].filter(
    (l): l is LinhaAutonomia => l !== null,
  );
  const linhas = [
    ...Object.entries(e.consumo.pocoes).map(([id, q]) => linha('pocao', id, q, e.estoque.itens)),
    ...Object.entries(e.consumo.revives).map(([id, q]) => linha('revive', id, q, e.estoque.itens)),
    ...Object.entries(e.consumo.bolas).map(([id, q]) => linha('bola', id, q, e.estoque.bolas)),
  ];
  const limitante =
    totais
      .filter((l) => l.msRestante !== null)
      .toSorted((a, b) => (a.msRestante ?? 0) - (b.msRestante ?? 0))[0] ?? null;
  return { linhas, totais, limitante };
}

export interface ListasDoAuto {
  autoPotion: boolean;
  potionIds: readonly number[];
  autoRevive: boolean;
  reviveIds: readonly number[];
}

const CATEGORIA_DO_JOGO: Record<CategoriaSomada, string> = { pocao: 'potion', revive: 'revive' };

export function reservasDoAuto(
  itens: Readonly<Record<string, number>>,
  auto: ListasDoAuto | undefined,
  categoriaDe: (id: string) => string | undefined,
): Record<CategoriaSomada, string[]> {
  const daCategoria = (c: CategoriaSomada) =>
    Object.keys(itens).filter((id) => categoriaDe(id)?.toLowerCase() === CATEGORIA_DO_JOGO[c]);
  const escolher = (c: CategoriaSomada, ligado: boolean, ids: readonly number[]) =>
    ligado && ids.length ? ids.map(String) : daCategoria(c);
  return {
    pocao: escolher('pocao', auto?.autoPotion ?? false, auto?.potionIds ?? []),
    revive: escolher('revive', auto?.autoRevive ?? false, auto?.reviveIds ?? []),
  };
}
