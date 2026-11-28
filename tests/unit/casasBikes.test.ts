import { describe, expect, it } from 'vitest';
import { lerBicicleta, lerCasas } from '../../src/domain/casasBikes';
import { EstadoJogo } from '../../src/domain/estadoJogo';
import type { Sessao } from '../../src/domain/sessao';
import { ajustarSessaoABike, fatorBike } from '../../src/analysis/bicicleta';
import { fatorXpTime, receptoresXp } from '../../src/analysis/xpShare';
import { logDeTeste } from '../helpers/log';

describe('leitura de casas e bike', () => {
  it('lê só as casas em uso, com raridade conhecida, e os postos', () => {
    expect(
      lerCasas({
        lista: [
          { id: 1, rar: 'rara', postos: [10, null], emUso: true },
          { id: 2, rar: 'comum', postos: [11], emUso: false },
          { id: 3, rar: 'incomum', postos: [12], anunciada: true },
          { id: 4, rar: 'falsa', postos: [13] },
          { id: 5, rar: 'lendaria', postos: ['14', 'x', null] },
          'lixo',
        ],
      }),
    ).toEqual([
      { id: '1', raridade: 'rara', postos: ['10', null] },
      { id: '5', raridade: 'lendaria', postos: ['14', 'x', null] },
    ]);
    expect(lerCasas(undefined)).toEqual([]);
    expect(lerCasas({ lista: 'x' })).toEqual([]);
  });

  it('lê a raridade da bike equipada', () => {
    expect(lerBicicleta({ equipada: 7, equipadaRar: 'rara' })).toBe('rara');
    expect(lerBicicleta({ equipada: null, equipadaRar: null })).toBeNull();
    expect(lerBicicleta({ equipadaRar: 'turbo' })).toBeNull();
    expect(lerBicicleta(undefined)).toBeNull();
  });

  it('o estado do jogador traz casas, bike e item segurado', () => {
    const { log } = logDeTeste();
    const estado = new EstadoJogo(log);
    estado.aplicarMensagem({
      t: 'welcome',
      estado: {
        cheio: true,
        nick: 'a',
        pokemons: [{ id: 1, heldItemId: 70050 }, { id: 2 }],
        casa: { lista: [{ id: 9, rar: 'comum', postos: [2] }] },
        bicicleta: { equipada: 3, equipadaRar: 'mitica' },
      },
    });
    const j = estado.jogador()!;
    expect(j.casas).toEqual([{ id: '9', raridade: 'comum', postos: ['2'] }]);
    expect(j.bicicleta).toBe('mitica');
    expect(j.pokemons[0]?.heldItemId).toBe(70050);
  });

  it('sem os campos, fica sem casas e a pé', () => {
    const { log } = logDeTeste();
    const estado = new EstadoJogo(log);
    estado.aplicarMensagem({ t: 'welcome', estado: { cheio: true, nick: 'a' } });
    expect(estado.jogador()).toMatchObject({ casas: [], bicicleta: null });
  });
});

describe('XP Share', () => {
  const casa = (raridade: 'comum' | 'rara' | 'lendaria', postos: (string | null)[]) => ({
    id: postos.join('-'),
    raridade,
    postos,
  });

  it('soma os postos das casas e o Exp. Share segurado, sem o ativo', () => {
    const r = receptoresXp({
      activeId: '1',
      casas: [casa('rara', ['2']), casa('lendaria', ['3', null]), casa('comum', ['1'])],
      pokemons: [
        { id: 1 },
        { id: 2 },
        { id: 3 },
        { id: 4, heldItemId: 70050 },
        { id: 5, heldItemId: 1 },
      ],
    });
    expect(r).toEqual([
      { pokemonId: '2', fonte: 'casa', raridade: 'rara', pct: 0.75 },
      { pokemonId: '3', fonte: 'casa', raridade: 'lendaria', pct: 1 },
      { pokemonId: '4', fonte: 'item', pct: 0.05 },
    ]);
    expect(fatorXpTime(r)).toBeCloseTo(2.8, 10);
  });

  it('conta no máximo 5 casas e um posto por pokémon', () => {
    const casas = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => casa('comum', [id]));
    casas.push(casa('rara', ['a']));
    const r = receptoresXp({ activeId: 'z', casas, pokemons: [] });
    expect(r.map((x) => x.pokemonId)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(fatorXpTime([])).toBe(1);
  });
});

describe('bike', () => {
  it('fator do passo na hunt por raridade', () => {
    expect(fatorBike(null)).toBe(1);
    expect(fatorBike('comum')).toBe(2);
    expect(fatorBike('lendaria')).toBe(3.5);
  });

  it('reescala só o deslocamento da sessão para a bike atual', () => {
    const s = {
      msAtivo: 100_000,
      fases: { deslocamentoMs: 40_000, esperaMs: 0, ondas: 0 },
      bicicleta: null,
    } as unknown as Sessao;
    const r = ajustarSessaoABike(s, 2);
    expect(r.msAtivo).toBe(80_000);
    expect(r.fases.deslocamentoMs).toBe(20_000);
    const semRegistro = { ...s, bicicleta: undefined } as unknown as Sessao;
    expect(ajustarSessaoABike(semRegistro, 2)).toBe(semRegistro);
    const mesma = { ...s, bicicleta: 'comum' } as unknown as Sessao;
    expect(ajustarSessaoABike(mesma, 2)).toBe(mesma);
  });
});
