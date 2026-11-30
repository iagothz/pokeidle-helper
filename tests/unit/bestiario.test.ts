import { describe, expect, it } from 'vitest';
import { CatalogoEspecies } from '../../src/domain/catalogo';
import {
  bpDaEspecie,
  chaveBestiario,
  degrauDoBestiario,
  lerAbatesDex,
  montarBestiario,
  multBestiario,
  proximoDegrauDoBestiario,
} from '../../src/analysis/bestiario';
import type { Hunt } from '../../src/domain/schemas';

const catalogo = new CatalogoEspecies();
catalogo.adicionarJson({
  creatures: [
    { pokeId: 4, name: 'Charmander', type1: 'FIRE' },
    { pokeId: 6, name: 'Charizard', type1: 'FIRE', type2: 'FLYING' },
    { pokeId: 16, name: 'Pidgey', type1: 'NORMAL', type2: 'FLYING' },
    { pokeId: 167, name: 'Spinarak', type1: 'BUG', type2: 'POISON' },
    { pokeId: 13004, name: 'Charmander Orre', type1: 'FIRE' },
  ],
});

const hunt = (slug: string, nivel: number, ids: number[], area?: string): Hunt => ({
  slug,
  nome: slug.toUpperCase(),
  nivel,
  ...(area ? { area } : {}),
  especies: ids.map((pokeId) => ({ pokeId, pontos: 1 })),
});

const sessao = (
  huntSlug: string,
  horas: number,
  abates: number,
  spawns: Record<string, number>,
) => ({
  huntSlug,
  huntNome: huntSlug.toUpperCase(),
  msAtivo: horas * 3_600_000,
  abates,
  spawns,
});

describe('degraus do bestiário', () => {
  it('vale o maior degrau alcançado', () => {
    expect(degrauDoBestiario(24_999)).toBe(0);
    expect(degrauDoBestiario(25_000)).toBe(1);
    expect(degrauDoBestiario(99_999)).toBe(2);
    expect(degrauDoBestiario(150_000)).toBe(3);
    expect(bpDaEspecie(0)).toBe(0);
    expect(bpDaEspecie(60_000)).toBe(15);
    expect(bpDaEspecie(100_000)).toBe(50);
    expect(proximoDegrauDoBestiario(30_000)).toEqual({ abates: 50_000, bp: 15 });
    expect(proximoDegrauDoBestiario(100_000)).toBeNull();
  });

  it('soma os bônus das duas tipagens do alvo, em pontos-base', () => {
    expect(multBestiario({ FIRE: 50, FLYING: 15 }, ['FIRE', 'FLYING'])).toBeCloseTo(1.0065);
    expect(multBestiario({ FIRE: 50 }, ['FIRE', 'FIRE'])).toBeCloseTo(1.005);
    expect(multBestiario({}, ['WATER'])).toBe(1);
  });

  it('a chave da pokédex junta as formas regionais à espécie base', () => {
    expect(chaveBestiario(4)).toBe(4);
    expect(chaveBestiario(13004)).toBe(4);
    expect(chaveBestiario(0)).toBeNull();
  });

  it('lê os abates da pokédex', () => {
    const m = lerAbatesDex({
      '4': { k: 30_000, c: 1 },
      '16': { k: '12' },
      x: { k: 9 },
      '20': null,
    });
    expect([...m]).toEqual([
      [4, 30_000],
      [16, 12],
    ]);
    expect(lerAbatesDex(undefined).size).toBe(0);
  });
});

describe('montar o bestiário', () => {
  const hunts = [
    hunt('charmander', 1, [4, 16]),
    hunt('charizard', 300, [6, 13004]),
    hunt('spinarak', 50, [167]),
    hunt('fora', 10, [167, 6], 'outland'),
  ];

  it('soma os bônus por tipo e conta as espécies com bônus', () => {
    const r = montarBestiario({
      hunts,
      catalogo,
      pokedex: { '4': { k: 60_000 }, '6': { k: 100_000 }, '167': { k: 13_146 } },
      sessoes: [],
    });
    const de = (t: string) => r.tipos.find((x) => x.tipo === t);
    expect(r.tipos).toHaveLength(18);
    expect(de('FIRE')).toMatchObject({ bp: 65, com: 2, total: 2 });
    expect(de('FLYING')).toMatchObject({ bp: 50, com: 1, total: 2 });
    expect(de('BUG')).toMatchObject({ bp: 0, com: 0, total: 1 });
    expect(r.especies.map((e) => e.chave).sort((a, b) => a - b)).toEqual([4, 6, 16, 167]);
  });

  it('ordena pelo que falta para o próximo degrau e estima o tempo pelo ritmo das sessões', () => {
    const r = montarBestiario({
      hunts,
      catalogo,
      pokedex: { '4': { k: 24_000 }, '167': { k: 13_146 }, '16': { k: 400 } },
      sessoes: [
        sessao('spinarak', 2, 2_000, { '167': 2_000 }),
        sessao('charmander', 1, 600, { '4': 300, '16': 300 }),
        sessao('charmander', 1, 400, { '4': 100, '16': 100 }),
      ],
    });
    const [primeiro, segundo] = r.proximos;
    expect(primeiro).toMatchObject({
      chave: 4,
      faltam: 1_000,
      proximo: { abates: 25_000, bp: 5 },
      ritmo: { slug: 'charmander', abatesH: 250 },
    });
    expect(primeiro?.etaMs).toBe(4 * 3_600_000);
    expect(segundo).toMatchObject({ chave: 167, faltam: 11_854, ritmo: { abatesH: 1_000 } });
    expect(r.proximos.find((e) => e.chave === 6)?.ritmo).toBeNull();
    expect(r.proximos.find((e) => e.chave === 6)?.etaMs).toBeNull();
  });

  it('espécie completa sai da lista de próximos', () => {
    const r = montarBestiario({ hunts, catalogo, pokedex: { '6': { k: 120_000 } }, sessoes: [] });
    expect(r.proximos.some((e) => e.chave === 6)).toBe(false);
    expect(r.especies.find((e) => e.chave === 6)).toMatchObject({ degrau: 3, bp: 50 });
  });
});
