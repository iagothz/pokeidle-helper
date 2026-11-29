import type { PokemonJogador } from '../domain/schemas';
import type { FichaCombate, Sessao } from '../domain/sessao';

const MS_HORA = 3_600_000;

export interface ProjecaoSessao {
  abatesHMedido: number;
  abatesHAgora: number;
  razao: number;
  nivelEpoca: number | null;
  nivelAgora: number | null;
  tipoSazonal: string | null;
  reconstruida: boolean;
}

export interface ProjecaoHunt {
  abatesH: number;
  sessoes: number;
  msAtivo: number;
  msEfetivo: number;
  reconstruidas: number;
}

export function fichaDe(pk: PokemonJogador): FichaCombate {
  return {
    id: String(pk.id),
    ...(pk.speciesId !== undefined ? { speciesId: pk.speciesId } : {}),
    ...(pk.level !== undefined ? { level: pk.level } : {}),
    ...(pk.ivs ? { ivs: { ...pk.ivs } } : {}),
    ...(pk.quality !== undefined ? { quality: pk.quality } : {}),
    ...(pk.potencia !== undefined ? { potencia: pk.potencia } : {}),
    ...(pk.shiny !== undefined ? { shiny: pk.shiny } : {}),
    ...(pk.refino ? { refino: { ...pk.refino } } : {}),
    ...(pk.stats ? { stats: { ...pk.stats } } : {}),
    ...(pk.maxHp !== undefined ? { maxHp: pk.maxHp } : {}),
    ...(pk.tmElemental !== undefined ? { tmElemental: pk.tmElemental } : {}),
    ...(pk.tmFisico !== undefined ? { tmFisico: pk.tmFisico } : {}),
    ...(pk.tmAoe !== undefined ? { tmAoe: pk.tmAoe } : {}),
  };
}

function nivelMedio(inicial: number | undefined, final: number | undefined): number | undefined {
  if (inicial === undefined) return final;
  return final === undefined ? inicial : Math.round((inicial + final) / 2);
}

function noNivel(pk: PokemonJogador, nivel: number | undefined): PokemonJogador {
  if (nivel === undefined || pk.level === nivel) return pk;
  return { ...pk, level: nivel, stats: undefined, maxHp: undefined };
}

export function pokemonNaEpoca(
  s: Sessao,
  atual: PokemonJogador | undefined,
): { pokemon: PokemonJogador; reconstruida: boolean } | null {
  const registro = s.pokemon;
  if (!registro) return null;
  const nivel = nivelMedio(registro.level, registro.levelFinal);
  if (s.ficha && s.ficha.id === registro.id) {
    const { id, ...resto } = s.ficha;
    return { pokemon: noNivel({ id, ...resto } as PokemonJogador, nivel), reconstruida: false };
  }
  if (!atual) return null;
  const base: PokemonJogador = {
    ...atual,
    ...(registro.speciesId !== undefined ? { speciesId: registro.speciesId } : {}),
  };
  return { pokemon: noNivel(base, nivel), reconstruida: true };
}

export function projetarSessao(
  s: Pick<Sessao, 'abates' | 'msAtivo' | 'sazonal'>,
  abatesHSimEpoca: number,
  abatesHSimAgora: number,
  niveis: { epoca: number | null; agora: number | null },
  reconstruida: boolean,
): ProjecaoSessao | null {
  if (s.msAtivo <= 0 || s.abates <= 0 || !(abatesHSimEpoca > 0) || !(abatesHSimAgora > 0))
    return null;
  const abatesHMedido = (s.abates / s.msAtivo) * MS_HORA;
  const razao = abatesHSimAgora / abatesHSimEpoca;
  return {
    abatesHMedido,
    abatesHAgora: abatesHMedido * razao,
    razao,
    nivelEpoca: niveis.epoca,
    nivelAgora: niveis.agora,
    tipoSazonal: s.sazonal?.tipo ?? null,
    reconstruida,
  };
}

export const MEIA_VIDA_SESSAO_MS = 6 * MS_HORA;

export function pesoPorIdade(fim: number, agora: number): number {
  const idade = Math.max(0, agora - fim);
  return 0.5 ** (idade / MEIA_VIDA_SESSAO_MS);
}

export function agregarProjecoes(
  amostras: readonly { msAtivo: number; fim: number; projecao: ProjecaoSessao }[],
  agora: number,
): ProjecaoHunt | null {
  const validas = amostras.filter((a) => a.msAtivo > 0);
  const ms = validas.reduce((t, a) => t + a.msAtivo, 0);
  if (ms <= 0) return null;
  const pesos = validas.map((a) => a.msAtivo * pesoPorIdade(a.fim, agora));
  const msEfetivo = pesos.reduce((t, p) => t + p, 0);
  const usados = msEfetivo > 0 ? pesos : validas.map((a) => a.msAtivo);
  const total = msEfetivo > 0 ? msEfetivo : ms;
  const soma = validas.reduce((t, a, i) => t + a.projecao.abatesHAgora * (usados[i] ?? 0), 0);
  return {
    abatesH: soma / total,
    sessoes: validas.length,
    msAtivo: ms,
    msEfetivo,
    reconstruidas: validas.filter((a) => a.projecao.reconstruida).length,
  };
}
