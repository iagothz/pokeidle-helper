import type { AnuncioMercado, FichaMercado, VendaMercado } from '../domain/mercado';

export const FAIXAS_NIVEL: readonly number[] = [50, 100, 200, 300, 500];
export const TOLERANCIA_IV = 15;
export const TOLERANCIA_NOTA = 0.5;
export const TOLERANCIA_NOTA_GRUPO = 1;

const DIA_MS = 86_400_000;

export type FontePreco = 'vendas-estrito' | 'vendas-grupo' | 'anuncios';
export type CriterioComparavel = 'nivel' | 'nota' | 'refino' | 'iv';

export interface PrecoJusto {
  valor: number;
  fonte: FontePreco;
  amostras: number;
  semCriterios: CriterioComparavel[];
}

export interface OpcoesPreco {
  amostrasMinimas: number;
  diasVendas: number;
  agora: number;
}

export function faixaDeNivel(nivel: number): number {
  let faixa = 0;
  FAIXAS_NIVEL.forEach((inicio, i) => {
    if (nivel >= inicio) faixa = i + 1;
  });
  return faixa;
}

export function mediana(valores: readonly number[]): number {
  const ordenados = valores.toSorted((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2
    ? (ordenados[meio] ?? 0)
    : ((ordenados[meio - 1] ?? 0) + (ordenados[meio] ?? 0)) / 2;
}

const VALOR_DO_CRITERIO: Record<CriterioComparavel, (f: FichaMercado) => number | null> = {
  nivel: (f) => f.nivel,
  nota: (f) => f.nota,
  refino: (f) => f.refino,
  iv: (f) => f.ivTotal,
};
const CRITERIOS = Object.keys(VALOR_DO_CRITERIO) as CriterioComparavel[];

const mesmoGrupo = (a: FichaMercado, b: FichaMercado) =>
  a.especieId === b.especieId && a.forma === b.forma && a.shiny === b.shiny && a.p5 === b.p5;

function criteriosAusentes(alvo: FichaMercado, candidatos: readonly FichaMercado[]) {
  return CRITERIOS.filter((c) => {
    const ler = VALOR_DO_CRITERIO[c];
    if (ler(alvo) === null) return true;
    const sem = candidatos.filter((f) => ler(f) === null).length;
    return sem * 2 > candidatos.length;
  });
}

function comparavel(
  alvo: FichaMercado,
  f: FichaMercado,
  ignorar: readonly CriterioComparavel[],
  estrito: boolean,
): boolean {
  const usa = (c: CriterioComparavel) => !ignorar.includes(c);
  const toleranciaNota = estrito ? TOLERANCIA_NOTA : TOLERANCIA_NOTA_GRUPO;
  if (usa('refino') && f.refino !== alvo.refino) return false;
  if (faixaDeNivel(f.nivel) !== faixaDeNivel(alvo.nivel)) return false;
  if (usa('nota') && (f.nota === null || Math.abs(f.nota - (alvo.nota ?? NaN)) > toleranciaNota))
    return false;
  if (!estrito) return true;
  return !(
    usa('iv') &&
    (f.ivTotal === null || Math.abs(f.ivTotal - (alvo.ivTotal ?? NaN)) > TOLERANCIA_IV)
  );
}

function degrau<T extends FichaMercado>(
  alvo: FichaMercado,
  candidatos: readonly T[],
  preco: (x: T) => number,
  estrito: boolean,
  fonte: FontePreco,
  minimo: number,
): PrecoJusto | null {
  const semCriterios = criteriosAusentes(alvo, candidatos);
  const comparaveis = candidatos.filter((f) => comparavel(alvo, f, semCriterios, estrito));
  if (comparaveis.length < minimo) return null;
  return {
    valor: mediana(comparaveis.map(preco)),
    fonte,
    amostras: comparaveis.length,
    semCriterios,
  };
}

function semRevendas(vendas: readonly VendaMercado[]): VendaMercado[] {
  const maisRecente = new Map<string, VendaMercado>();
  const avulsas: VendaMercado[] = [];
  for (const v of vendas) {
    if (v.pokemonId === null || v.pokemonId === undefined) {
      avulsas.push(v);
      continue;
    }
    const atual = maisRecente.get(v.pokemonId);
    if (!atual || v.em > atual.em) maisRecente.set(v.pokemonId, v);
  }
  return [...avulsas, ...maisRecente.values()];
}

export function precoJusto(
  alvo: AnuncioMercado,
  vendas: readonly VendaMercado[],
  ativos: readonly AnuncioMercado[],
  o: OpcoesPreco,
): PrecoJusto | null {
  const desde = o.agora - o.diasVendas * DIA_MS;
  const doGrupo = semRevendas(vendas.filter((v) => v.em >= desde && mesmoGrupo(alvo, v)));
  const outrosAtivos = ativos.filter((a) => a.id !== alvo.id && mesmoGrupo(alvo, a));
  const minimo = Math.max(1, o.amostrasMinimas);
  return (
    degrau(alvo, doGrupo, (v) => v.preco, true, 'vendas-estrito', minimo) ??
    degrau(alvo, doGrupo, (v) => v.preco, false, 'vendas-grupo', minimo) ??
    degrau(alvo, outrosAtivos, (a) => a.preco, true, 'anuncios', minimo)
  );
}
