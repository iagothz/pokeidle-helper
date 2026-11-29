import { describe, expect, it } from 'vitest';
import { estimar, recomendar, valorEstimado } from '../../src/analysis/recomendacao';
import type { LinhaRanking, ValoresHunt } from '../../src/analysis/ranking';

const HORA = 3_600_000;

const v = (xpH: number, lucroH: number | null = 100): ValoresHunt => ({
  xpH,
  xpTimeH: xpH,
  goldH: 200,
  lucroH,
});

function linha(
  slug: string,
  nivel: number,
  xp: number,
  extra: Partial<LinhaRanking> = {},
): LinhaRanking {
  return {
    slug,
    nome: slug.toUpperCase(),
    nivel,
    fonte: 'simulado',
    sessoes: 0,
    msAtivo: 0,
    ...v(xp),
    cru: v(xp / 1.5),
    custoH: 100,
    abatesH: 1000,
    tipo: { classificacao: 'neutro' } as LinhaRanking['tipo'],
    simulacao: { tAbateS: 3, acoesPorAbate: 1, segundosParaDesmaiar: null },
    ...extra,
  };
}

const projecao = (xp: number, msAtivo: number) => ({
  sessoes: 3,
  msAtivo,
  msEfetivo: msAtivo,
  reconstruidas: 0,
  abatesH: 1000,
  comBonus: v(xp),
  cru: v(xp / 1.5),
});

describe('estimativa combinada', () => {
  it('sem histórico usa a simulação com confiança baixa', () => {
    const e = estimar(linha('a', 1, 100));
    expect(e).toMatchObject({ confianca: 'baixa', pesoProjecao: 0, divergencia: null });
    expect(e.valores.xpH).toBe(100);
  });

  it('pesa a projeção pelo tempo medido', () => {
    const e = estimar(linha('a', 1, 100, { projecao: projecao(110, 2 * HORA) }));
    expect(e.pesoProjecao).toBeCloseTo(0.5, 10);
    expect(e.valores.xpH).toBeCloseTo(105, 10);
    expect(e.confianca).toBe('alta');
    expect(e.divergencia).toBeCloseTo(10 / 110, 10);
  });

  it('o peso contra a simulação usa todo o tempo medido, mesmo antigo', () => {
    const p = { ...projecao(110, 2 * HORA), msEfetivo: 0 };
    expect(estimar(linha('a', 1, 100, { projecao: p })).pesoProjecao).toBeCloseTo(0.5, 10);
  });

  it('confiança cai com pouca amostra ou fontes discordando', () => {
    expect(estimar(linha('a', 1, 100, { projecao: projecao(110, HORA / 2) })).confianca).toBe(
      'media',
    );
    expect(estimar(linha('a', 1, 100, { projecao: projecao(200, 10 * HORA) })).confianca).toBe(
      'baixa',
    );
  });

  it('valor cru ou com bônus e por lucro', () => {
    const l = linha('a', 1, 150);
    expect(valorEstimado(l, 'xp', false)).toBeCloseTo(100, 10);
    expect(valorEstimado(l, 'lucro')).toBe(100);
  });
});

describe('recomendação', () => {
  const linhas = [
    linha('atual', 100, 100),
    linha('melhor', 200, 120, { projecao: projecao(120, 3 * HORA) }),
    linha('travada', 999, 500),
  ];

  it('aponta a melhor hunt liberada e o ganho sobre a atual', () => {
    const r = recomendar(linhas, {
      huntAtual: 'atual',
      criterio: 'xp',
      nivelTreinador: 300,
      margem: 0.05,
    })!;
    expect(r.melhor.slug).toBe('melhor');
    expect(r.ganho).toBeCloseTo(0.2, 10);
    expect(r).toMatchObject({ vale: true, jaEsta: false });
    expect(r.motivos).toEqual([
      'mata em 1 golpe',
      '3h medidas nela',
      'histórico e simulação concordam',
    ]);
  });

  it('já na melhor, ou ganho abaixo da margem, não vale trocar', () => {
    const r = recomendar(linhas, {
      huntAtual: 'melhor',
      criterio: 'xp',
      nivelTreinador: 300,
      margem: 0.05,
    })!;
    expect(r).toMatchObject({ jaEsta: true, vale: false });
    const perto = recomendar([linha('atual', 1, 100), linha('outra', 1, 103)], {
      huntAtual: 'atual',
      criterio: 'xp',
      nivelTreinador: 10,
      margem: 0.05,
    })!;
    expect(perto).toMatchObject({ vale: false, jaEsta: false });
    expect(
      recomendar([], { huntAtual: null, criterio: 'xp', nivelTreinador: 1, margem: 0 }),
    ).toBeNull();
  });
});
