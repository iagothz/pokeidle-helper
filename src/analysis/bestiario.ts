import type { CatalogoEspecies } from '../domain/catalogo';
import type { Hunt } from '../domain/schemas';

export interface DegrauBestiario {
  abates: number;
  bp: number;
}

export const DEGRAUS_BESTIARIO: readonly DegrauBestiario[] = [
  { abates: 25_000, bp: 5 },
  { abates: 50_000, bp: 15 },
  { abates: 100_000, bp: 50 },
];

export const TIPOS_BESTIARIO = [
  'NORMAL',
  'FIRE',
  'WATER',
  'GRASS',
  'ELECTRIC',
  'ICE',
  'FIGHTING',
  'POISON',
  'GROUND',
  'FLYING',
  'PSYCHIC',
  'BUG',
  'ROCK',
  'GHOST',
  'DRAGON',
  'DARK',
  'STEEL',
  'FAIRY',
] as const;

const BP_POR_UNIDADE = 10_000;
const MS_POR_HORA = 3_600_000;
const AREA_OUTLAND = 'outland';
const INICIO_FORMAS_REGIONAIS = 13_000;
const MODULO_FORMA = 1_000;

export function degrauDoBestiario(abates: number): number {
  const n = Number(abates) || 0;
  return DEGRAUS_BESTIARIO.filter((g) => n >= g.abates).length;
}

export function bpDaEspecie(abates: number): number {
  return DEGRAUS_BESTIARIO[degrauDoBestiario(abates) - 1]?.bp ?? 0;
}

export function proximoDegrauDoBestiario(abates: number): DegrauBestiario | null {
  const n = Number(abates) || 0;
  return DEGRAUS_BESTIARIO.find((g) => n < g.abates) ?? null;
}

export function multBestiario(
  bpPorTipo: Readonly<Record<string, number>>,
  tiposAlvo: readonly string[],
): number {
  let bp = 0;
  for (const t of new Set(tiposAlvo)) bp += Number(bpPorTipo[t]) || 0;
  return bp > 0 ? 1 + bp / BP_POR_UNIDADE : 1;
}

export function pctDoBp(bp: number): number {
  return (bp / BP_POR_UNIDADE) * 100;
}

export function chaveBestiario(pokeId: number): number | null {
  const id = Number(pokeId);
  if (!Number.isInteger(id) || id < 1) return null;
  return id >= INICIO_FORMAS_REGIONAIS ? id % MODULO_FORMA : id;
}

export function lerAbatesDex(bruto: unknown): Map<number, number> {
  const abates = new Map<number, number>();
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return abates;
  for (const [chave, entrada] of Object.entries(bruto)) {
    const id = Number(chave);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (!entrada || typeof entrada !== 'object') continue;
    const k = Math.max(0, Number((entrada as { k?: unknown }).k) || 0);
    abates.set(id, k);
  }
  return abates;
}

export interface SessaoRitmo {
  huntSlug: string;
  huntNome: string;
  msAtivo: number;
  abates: number;
  spawns: Readonly<Record<string, number>>;
}

export interface RitmoEspecie {
  slug: string;
  nome: string;
  abatesH: number;
}

export interface EspecieBestiario {
  chave: number;
  speciesId: number;
  tipos: string[];
  nivelHunt: number;
  abates: number;
  degrau: number;
  bp: number;
  proximo: DegrauBestiario | null;
  faltam: number | null;
  ritmo: RitmoEspecie | null;
  etaMs: number | null;
}

export interface TipoBestiario {
  tipo: string;
  bp: number;
  com: number;
  total: number;
}

export interface Bestiario {
  tipos: TipoBestiario[];
  especies: EspecieBestiario[];
  proximos: EspecieBestiario[];
}

export interface EntradaBestiario {
  hunts: readonly Hunt[];
  catalogo: CatalogoEspecies;
  pokedex: unknown;
  sessoes: Iterable<SessaoRitmo>;
}

const ehTipoBestiario = (t: string): boolean => (TIPOS_BESTIARIO as readonly string[]).includes(t);

function especiesDasHunts(hunts: readonly Hunt[], catalogo: CatalogoEspecies) {
  const nivelDe = new Map<number, number>();
  const ids = new Set<number>();
  for (const h of hunts) {
    if (h.area === AREA_OUTLAND) continue;
    for (const { pokeId } of h.especies) {
      ids.add(pokeId);
      const atual = nivelDe.get(pokeId);
      if (atual === undefined || h.nivel < atual) nivelDe.set(pokeId, h.nivel);
    }
  }
  const vistas = new Set<number>();
  const lista: { chave: number; speciesId: number; tipos: string[]; nivelHunt: number }[] = [];
  for (const speciesId of [...ids].sort((a, b) => a - b)) {
    const chave = chaveBestiario(speciesId);
    if (chave === null || vistas.has(chave)) continue;
    const esp = catalogo.obter(speciesId);
    if (!esp) continue;
    const tipos = [...new Set(esp.tipos.map((t) => t.toUpperCase()))].filter(ehTipoBestiario);
    if (!tipos.length) continue;
    vistas.add(chave);
    lista.push({ chave, speciesId, tipos, nivelHunt: nivelDe.get(speciesId) ?? 0 });
  }
  return lista;
}

interface TotaisHunt {
  nome: string;
  ms: number;
  abates: number;
  spawns: number;
  porChave: Map<number, number>;
}

function totaisPorHunt(sessoes: Iterable<SessaoRitmo>): Map<string, TotaisHunt> {
  const porHunt = new Map<string, TotaisHunt>();
  for (const s of sessoes) {
    if (!(s.msAtivo > 0) || !(s.abates > 0)) continue;
    const t = porHunt.get(s.huntSlug) ?? {
      nome: s.huntNome || s.huntSlug,
      ms: 0,
      abates: 0,
      spawns: 0,
      porChave: new Map<number, number>(),
    };
    t.ms += s.msAtivo;
    t.abates += s.abates;
    for (const [id, qtd] of Object.entries(s.spawns)) {
      const chave = chaveBestiario(Number(id));
      if (chave === null || !(qtd > 0)) continue;
      t.spawns += qtd;
      t.porChave.set(chave, (t.porChave.get(chave) ?? 0) + qtd);
    }
    porHunt.set(s.huntSlug, t);
  }
  return porHunt;
}

function melhorRitmo(chave: number, porHunt: Map<string, TotaisHunt>): RitmoEspecie | null {
  let melhor: RitmoEspecie | null = null;
  for (const [slug, t] of porHunt) {
    const vistos = t.porChave.get(chave) ?? 0;
    if (!vistos || !t.spawns) continue;
    const abatesH = ((vistos / t.spawns) * t.abates) / (t.ms / MS_POR_HORA);
    if (!melhor || abatesH > melhor.abatesH) melhor = { slug, nome: t.nome, abatesH };
  }
  return melhor;
}

export function montarBestiario(e: EntradaBestiario): Bestiario {
  const abatesDex = lerAbatesDex(e.pokedex);
  const porHunt = totaisPorHunt(e.sessoes);
  const tipos = new Map<string, TipoBestiario>(
    TIPOS_BESTIARIO.map((tipo) => [tipo, { tipo, bp: 0, com: 0, total: 0 }]),
  );
  const especies: EspecieBestiario[] = especiesDasHunts(e.hunts, e.catalogo).map((b) => {
    const abates = abatesDex.get(b.chave) ?? 0;
    const bp = bpDaEspecie(abates);
    const proximo = proximoDegrauDoBestiario(abates);
    const faltam = proximo ? proximo.abates - abates : null;
    const ritmo = proximo ? melhorRitmo(b.chave, porHunt) : null;
    for (const tipo of b.tipos) {
      const t = tipos.get(tipo);
      if (!t) continue;
      t.total++;
      t.bp += bp;
      if (bp > 0) t.com++;
    }
    return {
      ...b,
      abates,
      degrau: degrauDoBestiario(abates),
      bp,
      proximo,
      faltam,
      ritmo,
      etaMs: faltam !== null && ritmo ? (faltam / ritmo.abatesH) * MS_POR_HORA : null,
    };
  });
  const proximos = especies
    .filter((x) => x.faltam !== null)
    .sort((a, b) => (a.faltam ?? 0) - (b.faltam ?? 0) || b.abates - a.abates);
  return { tipos: [...tipos.values()], especies, proximos };
}
