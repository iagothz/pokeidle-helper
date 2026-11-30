import { describe, expect, it } from 'vitest';
import { CatalogoEspecies } from '../../src/domain/catalogo';
import { montarTimeElementos, tiposDoJogo } from '../../src/analysis/timeElementos';
import type { Hunt, PokemonJogador } from '../../src/domain/schemas';

const tabela = {
  FIRE: { GRASS: 2, ICE: 2, WATER: 0.5 },
  WATER: { FIRE: 2, ROCK: 2 },
  GRASS: { WATER: 2, ROCK: 2, FIRE: 0.5 },
  ELECTRIC: { WATER: 2 },
};

const catalogo = new CatalogoEspecies();
catalogo.adicionarJson({
  creatures: [
    { pokeId: 4, name: 'Charmander', type1: 'FIRE' },
    { pokeId: 7, name: 'Squirtle', type1: 'WATER' },
    { pokeId: 1, name: 'Bulbasaur', type1: 'GRASS' },
    { pokeId: 25, name: 'Pikachu', type1: 'ELECTRIC' },
    { pokeId: 74, name: 'Geodude', type1: 'ROCK' },
  ],
});

const pk = (id: number, speciesId: number, level: number, extra: Partial<PokemonJogador> = {}) =>
  ({ id, speciesId, level, ...extra }) as PokemonJogador;

const hunt = (slug: string, nivel: number, ...ids: number[]): Hunt => ({
  slug,
  nome: slug,
  nivel,
  especies: ids.map((pokeId) => ({ pokeId, pontos: 1 })),
});

const base = {
  catalogo,
  tabela,
  activeId: '1',
  hunts: [hunt('squirtle', 50, 7), hunt('squirtle-alto', 300, 7), hunt('travada', 999, 7)],
  nivelTreinador: 400,
};

describe('time por elementos', () => {
  it('lista os tipos do jogo pela tabela', () => {
    expect(tiposDoJogo(tabela)).toEqual(['ELECTRIC', 'FIRE', 'GRASS', 'ICE', 'ROCK', 'WATER']);
  });

  it('acha o melhor de cada elemento, com o local, e os elementos sem cobertura', () => {
    const r = montarTimeElementos({
      ...base,
      pokemons: [pk(1, 4, 500, { slot: 0 }), pk(2, 4, 50), pk(3, 1, 120)],
    });
    const de = (t: string) => r.cobertura.find((c) => c.tipo === t);
    expect(de('GRASS')).toMatchObject({ opcoes: 2, melhor: { local: 'equipe' } });
    expect(de('GRASS')?.melhor?.pokemon.id).toBe(1);
    expect(de('WATER')?.melhor).toMatchObject({ local: 'guardado', cobre: ['ROCK', 'WATER'] });
    expect(de('FIRE')?.melhor).toBeNull();
    expect(r.descobertosNoSugerido).toEqual(['ELECTRIC', 'FIRE']);
  });

  it('o time sugerido cobre o máximo de elementos com até 5 pokémon', () => {
    const r = montarTimeElementos({
      ...base,
      pokemons: [pk(1, 4, 500), pk(2, 1, 120), pk(3, 1, 300), pk(4, 7, 10)],
    });
    expect(r.sugerido.map((c) => c.pokemon.id)).toEqual([1, 3, 4]);
    expect(r.descobertosNoSugerido).toEqual(['ELECTRIC']);
  });

  it('pesa a força: um forte cobrindo menos vence um fraco cobrindo mais', () => {
    const forte = pk(1, 1, 168, {
      stats: { hp: 500, atk: 300, def: 300, spAtk: 400, spDef: 300, speed: 200 },
    });
    const fraco = pk(2, 74, 30, {
      tmElemental: 'WATER',
      stats: { hp: 90, atk: 60, def: 60, spAtk: 60, spDef: 60, speed: 40 },
    });
    const r = montarTimeElementos({ ...base, pokemons: [fraco, forte] });
    expect(r.cobertura.find((c) => c.tipo === 'ROCK')?.melhor?.pokemon.id).toBe(1);
    expect(r.sugerido[0]?.pokemon.id).toBe(1);
    expect(r.sugerido[0]?.forca).toBeGreaterThan(10 * (r.sugerido[1]?.forca ?? 0));
  });

  it('o TM elemental conta como tipo de ataque e o nível mínimo filtra', () => {
    const r = montarTimeElementos({
      ...base,
      pokemons: [pk(1, 74, 500, { tmElemental: 'WATER' }), pk(2, 1, 20)],
      nivelMinimo: 100,
    });
    expect(r.cobertura.find((c) => c.tipo === 'FIRE')?.melhor?.pokemon.id).toBe(1);
    expect(r.cobertura.find((c) => c.tipo === 'WATER')?.melhor).toBeNull();
  });

  it('sugere capturas nas hunts liberadas para os elementos descobertos', () => {
    const r = montarTimeElementos({ ...base, pokemons: [] });
    expect(r.capturasPorTipo.FIRE?.map((c) => c.speciesId)).toEqual([7]);
    expect(r.capturas[0]).toMatchObject({
      speciesId: 7,
      cobre: ['FIRE', 'ROCK'],
      hunt: { slug: 'squirtle-alto', nivel: 300 },
    });
  });
});
