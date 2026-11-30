import { describe, expect, it } from 'vitest';
import { LIMITE_HISTORICO, montarHistorico } from '../../src/analysis/historico';
import { novaSessao, type Sessao } from '../../src/domain/sessao';
import { catalogos } from '../helpers/catalogos';

const HORA = 3_600_000;
const { precos } = catalogos();

function sessao(slug: string, inicio: number, extra: Partial<Sessao> = {}): Sessao {
  return {
    ...novaSessao(slug, slug.toUpperCase(), inicio),
    msAtivo: HORA,
    xpPokemon: 1000,
    gold: 500,
    pocoes: { '11': 1 },
    aberta: false,
    ...extra,
  };
}

describe('montarHistorico', () => {
  const sessoes = [
    sessao('a', 1000),
    sessao('b', 3000, { desmaios: 2 }),
    sessao('a', 2000, { msAtivo: 2 * HORA, xpPokemon: 4000 }),
  ];

  it('lista as sessões da mais recente para a mais antiga com taxas por hora', () => {
    const h = montarHistorico(sessoes, precos);
    expect(h.linhas.map((l) => l.id)).toEqual(['b-3000', 'a-2000', 'a-1000']);
    expect(h.linhas[0]).toMatchObject({
      huntNome: 'B',
      msAtivo: HORA,
      xpPokemonH: 1000,
      lucroH: 400,
      desmaios: 2,
    });
    expect(h.hunts).toEqual([
      { slug: 'a', nome: 'A' },
      { slug: 'b', nome: 'B' },
    ]);
  });

  it('marca as sessões com shiny avistado ou capturado', () => {
    const h = montarHistorico(
      [
        sessao('e', 3000, { shiniesVistos: 4, shinies: 1 }),
        sessao('f', 2000, { shiniesVistos: 2 }),
        sessao('g', 1000),
      ],
      precos,
    );
    expect(h.linhas.map((l) => l.shiny)).toEqual(['capturado', 'avistado', null]);
  });

  it('mostra os bônus da sessão, o XP cru e o dia sazonal', () => {
    const h = montarHistorico(
      [
        sessao('c', 5000, {
          xpPokemon: 1650,
          bonus: {
            xpTreinador: 1.65,
            xpPokemon: 1.65,
            lootPct: 5,
            ativos: ['VIP ×1,5', 'evento de XP +10%'],
          },
          sazonal: { tipo: 'DARK', escudo: false },
        }),
        sessao('d', 4000),
      ],
      precos,
    );
    expect(h.linhas[0]).toMatchObject({
      bonus: ['VIP ×1,5', 'evento de XP +10%'],
      tipoSazonal: 'DARK',
    });
    expect(h.linhas[0]!.xpCruH).toBeCloseTo(1000, 6);
    expect(h.linhas[1]).toMatchObject({ bonus: null, xpCruH: null, tipoSazonal: null });
  });

  it('filtra por hunt e resume o total do filtro', () => {
    const h = montarHistorico(sessoes, precos, 'a');
    expect(h.linhas.map((l) => l.id)).toEqual(['a-2000', 'a-1000']);
    expect(h.resumo).toMatchObject({ sessoes: 2, msAtivo: 3 * HORA, xpPokemonH: 5000 / 3 });
    expect(h.resumo?.lucroH).toBeCloseTo((1000 - 200) / 3, 6);
  });

  it('sem sessões não tem resumo; pagina as linhas e informa o total', () => {
    expect(montarHistorico([], precos)).toEqual({ linhas: [], hunts: [], resumo: null, total: 0 });
    const muitas = Array.from({ length: LIMITE_HISTORICO + 5 }, (_, i) => sessao('a', i));
    const h = montarHistorico(muitas, precos);
    expect(h.linhas).toHaveLength(LIMITE_HISTORICO);
    expect(h.total).toBe(LIMITE_HISTORICO + 5);
    expect(h.resumo?.sessoes).toBe(LIMITE_HISTORICO + 5);
    expect(montarHistorico(muitas, precos, undefined, 1_000).linhas).toHaveLength(
      LIMITE_HISTORICO + 5,
    );
  });
});
