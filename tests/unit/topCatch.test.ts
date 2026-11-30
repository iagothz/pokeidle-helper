import { describe, expect, it } from 'vitest';
import {
  RastreadorTopCatch,
  ehSemana,
  fimDaSemana,
  inicioDaSemana,
  posicaoNoRanking,
  premioDaPosicao,
  proximoMarco,
  semanaDe,
} from '../../src/domain/topCatch';
import { alvosTopCatch, especiesAlcancaveis } from '../../src/analysis/topCatch';
import type { Hunt } from '../../src/domain/schemas';

const em = Date.parse('2026-11-29T15:00:00Z');

describe('semana do Top Catch', () => {
  it('vira no domingo 00:00 de Brasília', () => {
    expect(semanaDe(Date.parse('2026-11-29T02:59:00Z'))).toBe('2026-11-22');
    expect(semanaDe(Date.parse('2026-11-29T03:00:00Z'))).toBe('2026-11-29');
    expect(semanaDe(Date.parse('2026-12-06T02:59:00Z'))).toBe('2026-11-29');
    expect(inicioDaSemana('2026-11-29')).toBe(Date.parse('2026-11-29T03:00:00Z'));
    expect(fimDaSemana('2026-11-29')).toBe(Date.parse('2026-12-06T03:00:00Z'));
  });

  it('só aceita domingos válidos', () => {
    expect(ehSemana('2026-11-29')).toBe(true);
    expect(ehSemana('2026-11-30')).toBe(false);
    expect(ehSemana('2026-02-30')).toBe(false);
    expect(ehSemana(20261129)).toBe(false);
  });
});

describe('marcos e prêmios', () => {
  it('próximo marco e prêmio da posição', () => {
    expect(proximoMarco(2)?.marco).toBe(10);
    expect(proximoMarco(10)?.marco).toBe(25);
    expect(proximoMarco(600)).toBeNull();
    expect(premioDaPosicao(1)).toBe(50);
    expect(premioDaPosicao(7)).toBe(20);
    expect(premioDaPosicao(100)).toBe(5);
    expect(premioDaPosicao(101)).toBeNull();
    expect(premioDaPosicao(0)).toBeNull();
  });
});

describe('posição no ranking', () => {
  const linhas = Array.from({ length: 100 }, (_, i) => ({
    nick: `p${i}`,
    valor: 300 - i * 2,
    level: 100,
  }));
  linhas[99] = { nick: 'p99', valor: 34, level: 100 };

  it('fora do Top 100 mostra o corte e quanto falta', () => {
    const p = posicaoNoRanking(2, linhas, 'eu', 500);
    expect(p).toMatchObject({ pos: 101, dentro: false, corte: 34, faltaParaEntrar: 33 });
  });

  it('dentro do Top 100 e empate decidido pelo nível', () => {
    const p = posicaoNoRanking(296, linhas, 'eu', 50);
    expect(p).toMatchObject({ pos: 4, dentro: true, faltaParaEntrar: null });
    expect(p.acima?.nick).toBe('p2');
    expect(posicaoNoRanking(296, linhas, 'eu', 200).pos).toBe(3);
    expect(
      posicaoNoRanking(296, [...linhas, { nick: 'eu', valor: 1, level: 1 }], 'eu', 200).pos,
    ).toBe(3);
  });

  it('ranking com menos de 100 linhas não tem corte', () => {
    expect(posicaoNoRanking(1, linhas.slice(0, 5), 'eu', 1)).toMatchObject({
      pos: 6,
      dentro: true,
      corte: null,
    });
  });
});

describe('rastreador do Top Catch', () => {
  it('lê o resumo do estado e a lista da resposta', () => {
    const r = new RastreadorTopCatch();
    expect(r.situacao()).toBeNull();
    expect(r.aoEstado({ s: '2026-11-29', n: 2, r: 0, ini: false }, em)).toBe(true);
    expect(r.situacao()).toMatchObject({ semana: '2026-11-29', n: 2, especies: null });
    r.aoResposta(
      {
        s: '2026-11-29',
        n: 2,
        e: [
          ['19', 10],
          ['74', 30],
          ['x', 1],
        ],
      },
      em,
    );
    expect([...(r.situacao()?.especies ?? [])]).toEqual(['19', '74']);
  });

  it('captura nova soma a espécie e o total', () => {
    const r = new RastreadorTopCatch();
    r.aoResposta({ s: '2026-11-29', n: 1, e: [['19', 1]] }, em);
    r.aoCapturaNova({ k: 'topCatchNova', s: '2026-11-29', chave: 74, n: 2, pontua: true }, em);
    expect(r.situacao()).toMatchObject({ n: 2 });
    expect(r.situacao()?.especies?.has('74')).toBe(true);
    expect(r.aoCapturaNova({ k: 'outra', chave: 1 }, em)).toBe(false);
  });

  it('a virada da semana zera a lista e ignora dados velhos', () => {
    const r = new RastreadorTopCatch();
    r.aoResposta({ s: '2026-11-22', n: 58, e: [['1', 1]] }, em);
    r.aoRanking({ aba: 'capturas', semana: '2026-11-22', linhas: [{ nick: 'a', valor: 9 }] }, em);
    r.aoEstado({ s: '2026-11-29', n: 0 }, em);
    expect(r.situacao()).toMatchObject({
      semana: '2026-11-29',
      n: 0,
      especies: null,
      ranking: null,
    });
    expect(r.aoEstado({ s: '2026-11-22', n: 58 }, em)).toBe(false);
    expect(r.situacao()?.n).toBe(0);
  });

  it('vira sozinho quando o relógio passa do domingo', () => {
    const r = new RastreadorTopCatch();
    r.aoResposta({ s: '2026-11-22', n: 5, e: [] }, em);
    expect(r.verificarVirada(Date.parse('2026-11-29T03:00:01Z'))).toBe(true);
    expect(r.situacao()).toMatchObject({ semana: '2026-11-29', n: 0 });
  });

  it('guarda o ranking de capturas e ignora outras abas', () => {
    const r = new RastreadorTopCatch();
    r.aoEstado({ s: '2026-11-29', n: 2 }, em);
    expect(r.aoRanking({ aba: 'level', linhas: [] }, em)).toBe(false);
    r.aoRanking(
      {
        aba: 'capturas',
        semana: '2026-11-29',
        linhas: [{ nick: 'a', valor: '327', level: 9 }, {}],
      },
      em,
    );
    expect(r.situacao()?.ranking?.linhas).toEqual([{ nick: 'a', valor: 327, level: 9 }]);
  });
});

const hunt = (slug: string, nivel: number, ...ids: number[]): Hunt => ({
  slug,
  nome: slug.toUpperCase(),
  nivel,
  especies: ids.map((pokeId) => ({ pokeId, pontos: 1 })),
});

describe('alvos do Top Catch', () => {
  const hunts = [
    hunt('geodude', 1, 74),
    hunt('pidgey', 1, 16),
    hunt('scizor', 470, 212),
    hunt('onix', 30, 95, 74),
    hunt('travada', 9999, 1),
  ];

  it('lista as hunts liberadas por nível com as espécies que faltam', () => {
    const alvos = alvosTopCatch(hunts, 500, new Set(['16']));
    expect(alvos.map((a) => a.slug)).toEqual(['geodude', 'onix', 'scizor']);
    expect(alvos[1]?.faltam).toEqual([95]);
  });

  it('ignora as hunts puladas e conta as espécies ao alcance', () => {
    expect(alvosTopCatch(hunts, 500, new Set(), new Set(['geodude']))[0]?.slug).toBe('pidgey');
    expect(alvosTopCatch(hunts, null, new Set())).toEqual([]);
    expect(especiesAlcancaveis(hunts, 500)).toBe(4);
  });
});
