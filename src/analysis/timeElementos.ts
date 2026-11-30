import type { CatalogoEspecies } from '../domain/catalogo';
import type { Hunt, PokemonJogador, TabelaTipos } from '../domain/schemas';
import { atacanteDe } from './atacante';
import { statsNoNivel } from './combate';
import { tiposDoPokemon } from './dicasTipo';
import { melhorEfetividade } from './tipos';

export const TAMANHO_EQUIPE = 5;
export const SUPER_EFETIVO = 2;
const MAX_CAPTURAS_POR_TIPO = 3;
const MAX_CAPTURAS_GERAIS = 8;

export type LocalPokemon = 'equipe' | 'guardado';

export interface CandidatoTime {
  pokemon: PokemonJogador;
  local: LocalPokemon;
  ataque: string[];
  cobre: string[];
  forca: number;
}

export interface CoberturaTipo {
  tipo: string;
  melhor: CandidatoTime | null;
  opcoes: number;
}

export interface CapturaSugerida {
  speciesId: number;
  ataque: string[];
  cobre: string[];
  hunt: { slug: string; nome: string; nivel: number };
}

export interface TimeElementos {
  tipos: string[];
  forcaMaxima: number;
  cobertura: CoberturaTipo[];
  sugerido: CandidatoTime[];
  descobertosNoSugerido: string[];
  capturas: CapturaSugerida[];
  capturasPorTipo: Record<string, CapturaSugerida[]>;
}

export interface EntradaTimeElementos {
  pokemons: readonly PokemonJogador[];
  activeId: string | undefined;
  catalogo: CatalogoEspecies;
  tabela: TabelaTipos;
  hunts: readonly Hunt[];
  nivelTreinador: number | null;
  nivelMinimo?: number;
}

export function tiposDoJogo(tabela: TabelaTipos): string[] {
  const tipos = new Set<string>();
  for (const [atq, linha] of Object.entries(tabela)) {
    tipos.add(atq.toUpperCase());
    for (const def of Object.keys(linha)) tipos.add(def.toUpperCase());
  }
  return [...tipos].sort();
}

function cobertos(ataque: readonly string[], tipos: readonly string[], tabela: TabelaTipos) {
  if (!ataque.length) return [];
  return tipos.filter((t) => melhorEfetividade(ataque, [t], tabela) >= SUPER_EFETIVO);
}

function ataqueDe(pk: PokemonJogador, catalogo: CatalogoEspecies): string[] {
  const base = tiposDoPokemon(pk, catalogo)?.ataque ?? [];
  const tm = pk.tmElemental ? [pk.tmElemental.toUpperCase()] : [];
  return [...new Set([...base.map((t) => t.toUpperCase()), ...tm])];
}

const FORCA_SEM_STATS = 50;

export function forcaOfensiva(pk: PokemonJogador, catalogo: CatalogoEspecies): number {
  const nivel = Math.max(1, pk.level ?? 1);
  const fatorNivel = (2 * nivel) / 5 + 2;
  const a = atacanteDe(pk, catalogo);
  const stats =
    a?.statsProntos ??
    (a?.especie.bases ? statsNoNivel(a.especie.bases, a.ivs, a.nivel, a.qualidade, a.mult) : null);
  const ofensivo = stats ? Math.max(stats.atk, stats.spAtk) : FORCA_SEM_STATS * (nivel / 100);
  return fatorNivel * Math.max(1, ofensivo);
}

function escolherTime(candidatos: readonly CandidatoTime[], tipos: readonly string[]) {
  const faltam = new Set(tipos);
  const atual = new Map<string, number>();
  const time: CandidatoTime[] = [];
  const restantes = [...candidatos];
  while (time.length < TAMANHO_EQUIPE) {
    let melhor: CandidatoTime | null = null;
    let ganho = 0;
    for (const c of restantes) {
      const g = c.cobre.reduce((t, tipo) => t + Math.max(0, c.forca - (atual.get(tipo) ?? 0)), 0);
      if (g > ganho) {
        melhor = c;
        ganho = g;
      }
    }
    if (!melhor || ganho <= 0) break;
    time.push(melhor);
    restantes.splice(restantes.indexOf(melhor), 1);
    for (const t of melhor.cobre) {
      faltam.delete(t);
      atual.set(t, Math.max(atual.get(t) ?? 0, melhor.forca));
    }
  }
  return { time, faltam: tipos.filter((t) => faltam.has(t)) };
}

function capturasPara(descobertos: readonly string[], e: EntradaTimeElementos): CapturaSugerida[] {
  if (!descobertos.length) return [];
  const porEspecie = new Map<number, CapturaSugerida>();
  for (const h of e.hunts) {
    if (e.nivelTreinador === null || h.nivel > e.nivelTreinador) continue;
    for (const { pokeId } of h.especies) {
      const esp = e.catalogo.obter(pokeId);
      if (!esp) continue;
      const ataque = (esp.tiposAtaque.length ? esp.tiposAtaque : esp.tipos).map((t) =>
        t.toUpperCase(),
      );
      const cobre = cobertos(ataque, descobertos, e.tabela);
      if (!cobre.length) continue;
      const atual = porEspecie.get(pokeId);
      if (!atual || h.nivel > atual.hunt.nivel)
        porEspecie.set(pokeId, {
          speciesId: pokeId,
          ataque,
          cobre,
          hunt: { slug: h.slug, nome: h.nome || h.slug, nivel: h.nivel },
        });
    }
  }
  return [...porEspecie.values()].sort(
    (a, b) => b.cobre.length - a.cobre.length || b.hunt.nivel - a.hunt.nivel,
  );
}

export function montarTimeElementos(e: EntradaTimeElementos): TimeElementos {
  const tipos = tiposDoJogo(e.tabela);
  const minimo = e.nivelMinimo ?? 0;
  const candidatos: CandidatoTime[] = [];
  for (const pokemon of e.pokemons) {
    if ((pokemon.level ?? 0) < minimo) continue;
    const ataque = ataqueDe(pokemon, e.catalogo);
    const cobre = cobertos(ataque, tipos, e.tabela);
    if (!cobre.length) continue;
    const equipe = pokemon.slot != null || String(pokemon.id) === String(e.activeId);
    candidatos.push({
      pokemon,
      local: equipe ? 'equipe' : 'guardado',
      ataque,
      cobre,
      forca: forcaOfensiva(pokemon, e.catalogo),
    });
  }
  const porForca = candidatos.toSorted((a, b) => b.forca - a.forca);
  const cobertura = tipos.map((tipo) => {
    const opcoes = porForca.filter((c) => c.cobre.includes(tipo));
    return { tipo, melhor: opcoes[0] ?? null, opcoes: opcoes.length };
  });
  const { time, faltam } = escolherTime(porForca, tipos);
  const semNinguem = cobertura.filter((c) => !c.melhor).map((c) => c.tipo);
  const alvoCaptura = [...new Set([...semNinguem, ...faltam])];
  const capturas = capturasPara(alvoCaptura, e);
  const capturasPorTipo: Record<string, CapturaSugerida[]> = {};
  for (const t of alvoCaptura)
    capturasPorTipo[t] = capturas
      .filter((c) => c.cobre.includes(t))
      .slice(0, MAX_CAPTURAS_POR_TIPO);
  return {
    tipos,
    forcaMaxima: porForca[0]?.forca ?? 0,
    cobertura,
    sugerido: time,
    descobertosNoSugerido: faltam,
    capturas: capturas.slice(0, MAX_CAPTURAS_GERAIS),
    capturasPorTipo,
  };
}
