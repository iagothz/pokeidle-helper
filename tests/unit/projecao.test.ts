import { describe, expect, it } from 'vitest';
import {
  agregarProjecoes,
  fichaDe,
  pokemonNaEpoca,
  projetarSessao,
} from '../../src/analysis/projecao';
import { novaSessao, type Sessao } from '../../src/domain/sessao';

const HORA = 3_600_000;

const sessao = (extra: Partial<Sessao> = {}): Sessao => ({
  ...novaSessao('h', 'H', 0),
  msAtivo: HORA,
  abates: 600,
  pokemon: { id: '9', speciesId: 6, level: 200, levelFinal: 210 },
  sazonal: { tipo: 'FIRE', escudo: false },
  ...extra,
});

describe('ficha de combate', () => {
  it('copia só os campos de combate do pokémon', () => {
    expect(
      fichaDe({ id: 9, speciesId: 6, level: 207, ivs: { atk: 31 }, quality: 1.2, nome: 'X' }),
    ).toEqual({ id: '9', speciesId: 6, level: 207, ivs: { atk: 31 }, quality: 1.2 });
  });
});

describe('pokémon na época da sessão', () => {
  const atual = { id: '9', speciesId: 6, level: 468, ivs: { atk: 20 }, stats: { atk: 2000 } };

  it('usa a ficha gravada, recalculando os stats no nível médio da sessão', () => {
    const r = pokemonNaEpoca(
      sessao({ ficha: { id: '9', level: 200, ivs: { atk: 31 }, stats: { atk: 900 } } }),
      atual,
    )!;
    expect(r.reconstruida).toBe(false);
    expect(r.pokemon).toMatchObject({ id: '9', level: 205, ivs: { atk: 31 } });
    expect(r.pokemon.stats).toBeUndefined();
    const mesmoNivel = pokemonNaEpoca(
      sessao({
        pokemon: { id: '9', level: 200 },
        ficha: { id: '9', level: 200, stats: { atk: 900 } },
      }),
      atual,
    )!;
    expect(mesmoNivel.pokemon.stats).toEqual({ atk: 900 });
  });

  it('sem ficha, reconstrói pelo pokémon de hoje no nível da época', () => {
    const r = pokemonNaEpoca(sessao(), atual)!;
    expect(r.reconstruida).toBe(true);
    expect(r.pokemon).toMatchObject({ id: '9', level: 205, ivs: { atk: 20 } });
    expect(r.pokemon.stats).toBeUndefined();
    expect(pokemonNaEpoca(sessao(), undefined)).toBeNull();
    const semPokemon = sessao();
    delete (semPokemon as Partial<Sessao>).pokemon;
    expect(pokemonNaEpoca(semPokemon, atual)).toBeNull();
  });
});

describe('projeção', () => {
  it('multiplica o medido pela razão simulação de hoje ÷ da época', () => {
    const p = projetarSessao(sessao(), 500, 650, { epoca: 205, agora: 468 }, false)!;
    expect(p.abatesHMedido).toBeCloseTo(600, 6);
    expect(p.razao).toBeCloseTo(1.3, 10);
    expect(p.abatesHAgora).toBeCloseTo(780, 6);
    expect(p).toMatchObject({ nivelEpoca: 205, nivelAgora: 468, tipoSazonal: 'FIRE' });
    expect(projetarSessao(sessao(), 0, 650, { epoca: 1, agora: 2 }, false)).toBeNull();
    expect(projetarSessao(sessao({ abates: 0 }), 1, 1, { epoca: 1, agora: 2 }, false)).toBeNull();
  });

  it('agrega as sessões da hunt pesando pelo tempo', () => {
    const p = (abatesHAgora: number, reconstruida = false) => ({
      abatesHMedido: 0,
      abatesHAgora,
      razao: 1,
      nivelEpoca: null,
      nivelAgora: null,
      tipoSazonal: null,
      reconstruida,
    });
    const r = agregarProjecoes(
      [
        { msAtivo: HORA, fim: 0, projecao: p(600) },
        { msAtivo: 3 * HORA, fim: 0, projecao: p(1000, true) },
      ],
      0,
    )!;
    expect(r.abatesH).toBeCloseTo(900, 6);
    expect(r).toMatchObject({ sessoes: 2, msAtivo: 4 * HORA, reconstruidas: 1 });
    expect(r.msEfetivo).toBeCloseTo(4 * HORA, 6);
    expect(agregarProjecoes([], 0)).toBeNull();
  });

  it('sessões antigas perdem peso pela idade (meia-vida de 6h)', () => {
    const p = (abatesHAgora: number) => ({
      abatesHMedido: 0,
      abatesHAgora,
      razao: 1,
      nivelEpoca: null,
      nivelAgora: null,
      tipoSazonal: null,
      reconstruida: false,
    });
    const agora = 48 * HORA;
    const r = agregarProjecoes(
      [
        { msAtivo: 9 * HORA, fim: agora - 36 * HORA, projecao: p(1100) },
        { msAtivo: HORA / 4, fim: agora, projecao: p(950) },
      ],
      agora,
    )!;
    const pesoAntiga = 9 * HORA * 0.5 ** 6;
    expect(r.msEfetivo).toBeCloseTo(pesoAntiga + HORA / 4, 3);
    expect(r.abatesH).toBeCloseTo((1100 * pesoAntiga + 950 * (HORA / 4)) / r.msEfetivo, 6);
    expect(r.abatesH).toBeLessThan(1010);
    const antigas = agregarProjecoes([{ msAtivo: HORA, fim: 0, projecao: p(700) }], 1e15)!;
    expect(antigas).toMatchObject({ abatesH: 700, msEfetivo: 0 });
    expect(r.msAtivo).toBeCloseTo(9.25 * HORA, 6);
  });
});
