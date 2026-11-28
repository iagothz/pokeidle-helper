import { describe, expect, it } from 'vitest';
import {
  AMOSTRA_MINIMA_MS,
  USOS_MINIMOS,
  calcularAutonomia,
  reservasDoAuto,
} from '../../src/analysis/autonomia';

const nome = (cat: string, id: string) => `${cat}-${id}`;
const HORA = 3_600_000;

describe('calcularAutonomia', () => {
  it('estima o tempo até acabar cada consumível e aponta o primeiro a acabar', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '11': 60 }, revives: { '12': 4 }, bolas: { '1': 10 } },
      estoque: { itens: { '11': 30, '12': 10 }, bolas: { '1': 5 } },
      nome,
    });
    expect(r.linhas).toEqual([
      expect.objectContaining({
        categoria: 'pocao',
        id: '11',
        porHora: 60,
        estoque: 30,
        msRestante: HORA / 2,
      }),
      expect.objectContaining({
        categoria: 'revive',
        id: '12',
        porHora: 4,
        estoque: 10,
        msRestante: 2.5 * HORA,
      }),
      expect.objectContaining({
        categoria: 'bola',
        id: '1',
        porHora: 10,
        estoque: 5,
        msRestante: HORA / 2,
      }),
    ]);
    expect(r.limitante).toMatchObject({ categoria: 'pocao', id: 'total', msRestante: HORA / 2 });
  });

  it('bolas não limitam a permanência na hunt', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '11': 10 }, revives: {}, bolas: { '1': 100 } },
      estoque: { itens: { '11': 100 }, bolas: { '1': 1 } },
      nome,
    });
    expect(r.limitante?.categoria).toBe('pocao');
  });

  it('marca como medindo enquanto a amostra é pequena', () => {
    const r = calcularAutonomia({
      msAtivo: AMOSTRA_MINIMA_MS - 1,
      consumo: { pocoes: { '11': 50 }, revives: { '12': USOS_MINIMOS - 1 }, bolas: {} },
      estoque: { itens: { '11': 10, '12': 1 }, bolas: {} },
      nome,
    });
    expect(r.linhas.every((l) => !l.suficiente && l.msRestante === null)).toBe(true);
    expect(r.limitante).toBeNull();
  });

  it('exige usos mínimos por item mesmo com tempo suficiente', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '11': USOS_MINIMOS - 1 }, revives: {}, bolas: {} },
      estoque: { itens: {}, bolas: {} },
      nome,
    });
    expect(r.linhas[0]).toMatchObject({ suficiente: false, estoque: 0, msRestante: null });
  });

  it('estoque zerado com amostra suficiente dá zero de autonomia', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '11': 10 }, revives: {}, bolas: {} },
      estoque: { itens: { '11': 0 }, bolas: {} },
      nome,
    });
    expect(r.limitante).toMatchObject({ msRestante: 0 });
  });

  it('soma o estoque de todas as poções e revives que o auto pode usar', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '21': 100 }, revives: { '12': 4 }, bolas: {} },
      estoque: { itens: { '21': 0, '22': 10_000, '12': 0, '13': 8, '99': 50 }, bolas: {} },
      reservas: { pocao: ['21', '22'], revive: ['12', '13'] },
      nome,
    });
    expect(r.linhas.find((l) => l.id === '21')?.msRestante).toBe(0);
    expect(r.totais).toEqual([
      expect.objectContaining({ categoria: 'pocao', id: 'total', usados: 100, estoque: 10_000 }),
      expect.objectContaining({ categoria: 'revive', id: 'total', usados: 4, estoque: 8 }),
    ]);
    expect(r.totais[0]!.msRestante).toBe(100 * HORA);
    expect(r.limitante).toMatchObject({ categoria: 'revive', msRestante: 2 * HORA });
  });

  it('sem consumo medido na categoria não há total para ela', () => {
    const r = calcularAutonomia({
      msAtivo: HORA,
      consumo: { pocoes: { '21': 10 }, revives: {}, bolas: {} },
      estoque: { itens: { '21': 5, '13': 8 }, bolas: {} },
      reservas: { pocao: ['21'], revive: ['13'] },
      nome,
    });
    expect(r.totais.map((t) => t.categoria)).toEqual(['pocao']);
  });
});

describe('reservasDoAuto', () => {
  const categoria = (id: string) =>
    ({ '21': 'potion', '22': 'potion', '12': 'revive', '13': 'Revive', '5': 'berry' })[id];

  it('usa as listas configuradas no auto do jogo', () => {
    expect(
      reservasDoAuto(
        { '21': 0, '22': 10_000, '12': 3 },
        { autoPotion: true, potionIds: [22, 21], autoRevive: true, reviveIds: [12] },
        categoria,
      ),
    ).toEqual({ pocao: ['22', '21'], revive: ['12'] });
  });

  it('sem lista configurada, usa todos os itens da categoria no estoque', () => {
    expect(
      reservasDoAuto(
        { '21': 0, '22': 10_000, '12': 3, '13': 1, '5': 9 },
        { autoPotion: false, potionIds: [], autoRevive: true, reviveIds: [] },
        categoria,
      ),
    ).toEqual({ pocao: ['21', '22'], revive: ['12', '13'] });
  });
});
