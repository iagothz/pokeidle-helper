import { describe, expect, it } from 'vitest';
import { detalharSessao } from '../../src/analysis/detalheSessao';
import { novaSessao, type Sessao } from '../../src/domain/sessao';

const HORA = 3_600_000;

const sessao = (): Sessao => ({
  ...novaSessao('geodude', 'Geodude', 0),
  fim: 2 * HORA,
  msAtivo: HORA,
  xpTreinador: 1000,
  xpPokemon: 800,
  gold: 5000,
  abates: 300,
  capturas: 4,
  shiniesVistos: 2,
  bolas: { '1': 10 },
  pocoes: { '7': 2 },
  drops: { '50': { nome: 'Rock Stone', qtd: 3 }, 'nome:Pena': { nome: 'Pena', qtd: 1 } },
  spawns: { '74': 290, '95': 0 },
  pokemon: { id: '9', speciesId: 6, level: 200, levelFinal: 203 },
  bonus: { xpTreinador: 1, xpPokemon: 1, lootPct: 0, ativos: ['XP +50%'] },
});

const precos = {
  bola: (id: number) => (id === 1 ? 100 : 0),
  item: (id: number) => (id === 7 ? 50 : id === 50 ? 200 : 0),
};
const nomes = {
  bola: (id: number) => `Bola ${id}`,
  item: (id: number) => `Item ${id}`,
  especie: (id: number) => (id === 6 ? 'Charizard' : id === 74 ? 'Geodude' : `#${id}`),
};

describe('detalhe da sessão', () => {
  it('reúne totais, consumo, drops, spawns e o pokémon', () => {
    const d = detalharSessao(sessao(), precos, nomes);
    expect(d).toMatchObject({ huntNome: 'Geodude', msAtivo: HORA, msTotal: 2 * HORA });
    expect(d.totais).toMatchObject({ xpTreinador: 1000, xpPokemon: 800, gold: 5000, custo: 1100 });
    expect(d.contagens).toMatchObject({ abates: 300, capturas: 4, shiniesVistos: 2 });
    expect(d.consumo).toEqual([
      { nome: 'Bola 1', qtd: 10, valor: 1000 },
      { nome: 'Item 7', qtd: 2, valor: 100 },
    ]);
    expect(d.drops).toEqual([
      { nome: 'Rock Stone', qtd: 3, valor: 600 },
      { nome: 'Pena', qtd: 1, valor: 0 },
    ]);
    expect(d.spawns).toEqual([{ nome: 'Geodude', qtd: 290, valor: null }]);
    expect(d.pokemon).toEqual({ nome: 'Charizard', nivelInicial: 200, nivelFinal: 203 });
    expect(d.bonus).toEqual(['XP +50%']);
    expect(d.taxas.abatesH).toBeCloseTo(300, 6);
  });
});
