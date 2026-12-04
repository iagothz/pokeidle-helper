import { describe, expect, it } from 'vitest';
import {
  FAIXA_NEUTRA,
  MULTIPLICADORES_NEUTROS,
  VIP_MULT_XP,
  calcularMultiplicadores,
  faixaEm,
  faixaNoNivel,
  faixasDeBonus,
} from '../../src/analysis/multiplicadores';

const AGORA = 1_000_000;
const tiposBoost = [
  { chave: 'xp', mult: 2 },
  { chave: 'pokexp', mult: 1.5 },
  { chave: 'loot', mult: 1.25 },
];

describe('calcularMultiplicadores', () => {
  it('sem bônus ativos devolve multiplicadores neutros', () => {
    expect(calcularMultiplicadores({ agora: AGORA, tiposBoost })).toEqual(MULTIPLICADORES_NEUTROS);
  });

  it('combina VIP, boosts da loja, bônus e boost da guild como o jogo', () => {
    const m = calcularMultiplicadores({
      agora: AGORA,
      tiposBoost,
      loja: { vipAte: AGORA + 1, boosts: { xp: AGORA + 1, pokexp: AGORA + 1, loot: AGORA + 1 } },
      guildBonusPct: 10,
      guildBoostAte: AGORA + 1,
      farmEventoPct: 5,
    });
    expect(m.xpTreinador).toBeCloseTo(2 * VIP_MULT_XP * 1.1 * 1.1, 10);
    expect(m.xpPokemon).toBeCloseTo(1.5 * VIP_MULT_XP * 1.1 * 1.1, 10);
    expect(m.bonusLootPct).toBeCloseTo(25 + 10 + 5, 10);
    expect(m.ativos).toEqual([
      { rotulo: 'VIP', mult: 1.5, ate: AGORA + 1 },
      { rotulo: 'boost XP treinador', mult: 2, ate: AGORA + 1 },
      { rotulo: 'boost XP pokémon', mult: 1.5, ate: AGORA + 1 },
      { rotulo: 'guild', pct: 10 },
      { rotulo: 'boost da guild', mult: 1.1, ate: AGORA + 1 },
      { rotulo: 'boost loot', mult: 1.25, ate: AGORA + 1 },
      { rotulo: 'evento de farm', pct: 5 },
    ]);
  });

  it('aplica o XP do evento do jogo até ele terminar', () => {
    const evento = { xpTreinadorPct: 10, xpPokemonPct: 20, ate: AGORA + 1 };
    const m = calcularMultiplicadores({
      agora: AGORA,
      tiposBoost,
      loja: { vipAte: AGORA + 1 },
      evento,
    });
    expect(m.xpTreinador).toBeCloseTo(VIP_MULT_XP * 1.1, 10);
    expect(m.xpPokemon).toBeCloseTo(VIP_MULT_XP * 1.2, 10);
    expect(m.ativos).toContainEqual({ rotulo: 'evento de XP treinador', pct: 10, ate: AGORA + 1 });
    expect(m.ativos).toContainEqual({ rotulo: 'evento de XP pokémon', pct: 20, ate: AGORA + 1 });
    expect(calcularMultiplicadores({ agora: AGORA + 1, tiposBoost, evento })).toEqual(
      MULTIPLICADORES_NEUTROS,
    );
    const faixas = faixasDeBonus({
      agora: AGORA,
      tiposBoost,
      evento: { ...evento, ate: AGORA + HORA },
    });
    expect(faixas.map((f) => [f.horas, f.xpPokemon])).toEqual([
      [1, 1.2],
      [Infinity, 1],
    ]);
  });

  it('ignora bônus vencidos e boosts sem tipo conhecido', () => {
    const m = calcularMultiplicadores({
      agora: AGORA,
      tiposBoost: [],
      loja: { vipAte: AGORA, boosts: { xp: AGORA + 1 } },
      guildBoostAte: AGORA - 1,
    });
    expect(m).toEqual(MULTIPLICADORES_NEUTROS);
  });
});

const HORA = 3_600_000;

describe('faixasDeBonus', () => {
  it('sem bônus devolve uma faixa neutra sem fim', () => {
    expect(faixasDeBonus({ agora: AGORA, tiposBoost })).toEqual([
      { horas: Infinity, xpTreinador: 1, xpPokemon: 1 },
    ]);
  });

  it('corta a linha do tempo em cada vencimento, em ordem', () => {
    const faixas = faixasDeBonus({
      agora: AGORA,
      tiposBoost,
      loja: { vipAte: AGORA + 10 * HORA, boosts: { xp: AGORA + HORA, pokexp: AGORA + 2 * HORA } },
    });
    expect(faixas).toHaveLength(4);
    expect(faixas.map((f) => f.horas)).toEqual([1, 1, 8, Infinity]);
    expect(faixas[0]).toMatchObject({ xpTreinador: 2 * 1.5, xpPokemon: 1.5 * 1.5 });
    expect(faixas[1]).toMatchObject({ xpTreinador: 1.5, xpPokemon: 1.5 * 1.5 });
    expect(faixas[2]).toMatchObject({ xpTreinador: 1.5, xpPokemon: 1.5 });
    expect(faixas[3]).toMatchObject({ xpTreinador: 1, xpPokemon: 1 });
  });

  it('junta vencimentos iguais e ignora os já vencidos', () => {
    const faixas = faixasDeBonus({
      agora: AGORA,
      tiposBoost,
      loja: { vipAte: AGORA + HORA, boosts: { xp: AGORA + HORA, loot: AGORA - 1 } },
      guildBoostAte: AGORA - HORA,
    });
    expect(faixas.map((f) => f.horas)).toEqual([1, Infinity]);
  });
});

describe('faixaEm', () => {
  const faixas = [
    { horas: 1, xpTreinador: 3, xpPokemon: 2 },
    { horas: Infinity, xpTreinador: 1, xpPokemon: 1 },
  ];

  it('acha a faixa do instante e quanto falta para ela acabar', () => {
    expect(faixaEm(faixas, 0.25)).toEqual({ faixa: faixas[0], restante: 0.75 });
    expect(faixaEm(faixas, 1)).toEqual({ faixa: faixas[1], restante: Infinity });
    expect(faixaEm(faixas, 50)).toEqual({ faixa: faixas[1], restante: Infinity });
  });

  it('lista vazia vira neutra', () => {
    expect(faixaEm([], 3)).toEqual({ faixa: FAIXA_NEUTRA, restante: Infinity });
  });
});

describe('bônus de XP do servidor', () => {
  const bonusXp = {
    tr: 1500,
    pk: 1125,
    partes: [
      { id: 'vip', tr: 1.5, pk: 1.5 },
      { id: 'atrasados', tr: 500, pk: 500 },
      { id: 'boostXp', tr: 2, pk: 1, ate: AGORA + HORA },
      { id: 'boostPokexp', tr: 1, pk: 1.5, ate: AGORA - 1 },
    ],
  };

  it('usa o bônus que o servidor manda no lugar da conta local', () => {
    const m = calcularMultiplicadores({
      agora: AGORA,
      tiposBoost,
      loja: { vipAte: AGORA + 1, boosts: { xp: AGORA + 1, loot: AGORA + 1 } },
      bonusXp,
      atrasadosAlvo: 4000,
      nivelTreinador: 1200,
      farmEventoPct: 5,
    });
    expect(m.xpTreinador).toBeCloseTo(1500, 8);
    expect(m.xpPokemon).toBeCloseTo(750, 8);
    expect(m.bonusLootPct).toBeCloseTo(25 + 5, 10);
    expect(m.atrasados).toEqual({ alvo: 4000, mult: 500 });
    expect(m.ativos).toEqual([
      { rotulo: 'VIP', mult: 1.5 },
      { rotulo: 'Boost dos Atrasados', mult: 500 },
      { rotulo: 'XP Boost', mult: 2, ate: AGORA + HORA },
      { rotulo: 'boost loot', mult: 1.25, ate: AGORA + 1 },
      { rotulo: 'evento de farm', pct: 5 },
    ]);
  });

  it('a diferença entre o total e as partes vira outro bônus', () => {
    const m = calcularMultiplicadores({
      agora: AGORA,
      tiposBoost,
      bonusXp: { tr: 3, pk: 3, partes: [{ id: 'vip', tr: 1.5, pk: 1.5 }] },
    });
    expect(m.xpTreinador).toBeCloseTo(3, 10);
    expect(m.ativos).toEqual([
      { rotulo: 'VIP', mult: 1.5 },
      { rotulo: 'Outro bônus', mult: 2 },
    ]);
  });

  it('as faixas seguem o vencimento das partes e levam o alvo dos Atrasados', () => {
    const faixas = faixasDeBonus({ agora: AGORA, tiposBoost, bonusXp, atrasadosAlvo: 4000 });
    expect(faixas.map((f) => [f.horas, f.xpTreinador])).toEqual([
      [1, 1500],
      [Infinity, 750],
    ]);
    expect(faixas.every((f) => f.atrasados?.alvo === 4000)).toBe(true);
  });

  it('sem o bônus do servidor, aplica os Atrasados pelo nível do treinador', () => {
    const com = (nivelTreinador: number, atrasadosAlvo: number) =>
      calcularMultiplicadores({ agora: AGORA, tiposBoost, atrasadosAlvo, nivelTreinador });
    expect(com(1200, 4000).xpTreinador).toBe(500);
    expect(com(1200, 4000).xpPokemon).toBe(500);
    expect(com(3200, 4000).xpTreinador).toBe(10);
    expect(com(4000, 4000).xpTreinador).toBe(1);
    expect(com(1200, 4000).atrasados).toEqual({ alvo: 4000, mult: 500 });
  });
});

describe('faixaNoNivel', () => {
  const faixa = {
    horas: 1,
    xpTreinador: 750,
    xpPokemon: 500,
    atrasados: { alvo: 4000, mult: 500 },
  };

  it('troca o multiplicador dos Atrasados pelo do nível do treinador', () => {
    expect(faixaNoNivel(faixa, 2999)).toEqual(faixa);
    expect(faixaNoNivel(faixa, 3000)).toMatchObject({ xpTreinador: 15, xpPokemon: 10 });
    expect(faixaNoNivel(faixa, 4000)).toMatchObject({ xpTreinador: 1.5, xpPokemon: 1 });
    expect(faixaNoNivel(FAIXA_NEUTRA, 5000)).toBe(FAIXA_NEUTRA);
  });
});
