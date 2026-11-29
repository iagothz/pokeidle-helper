import { describe, expect, it } from 'vitest';
import {
  chanceOvoShiny,
  dropsDaHunt,
  itensDoMapa,
  mapaPorHunt,
  mapaPorItem,
  melhorHuntParaItem,
  tierEfetivo,
  type ContextoDrops,
} from '../../src/analysis/drops';
import { CatalogoEspecies } from '../../src/domain/catalogo';
import {
  CHANCE_OVO_SHINY_BASE,
  PARAMETROS_DROPS_PADRAO,
  TIERS_OUTLAND_PADRAO,
  lerParametrosDrops,
} from '../../src/domain/drops';
import type { Hunt } from '../../src/domain/schemas';

function catalogo() {
  const c = new CatalogoEspecies();
  c.adicionarJson([
    {
      pokeId: 1,
      name: 'A',
      loot: [
        { name: 'Leaf', chance: 50_000, minCount: 1, maxCount: 3 },
        { name: 'Nada', chance: 0, minCount: 1, maxCount: 1 },
        { name: 'Misterio', chance: 1_000, minCount: 2, maxCount: 2 },
      ],
    },
    { pokeId: 2, name: 'B', loot: [{ name: 'Leaf', chance: 100_000, minCount: 1, maxCount: 1 }] },
  ]);
  return c;
}

const itens: Record<string, { id: number; name: string }> = {
  leaf: { id: 10, name: 'Leaf' },
  'bicycle fragment': { id: 70013, name: 'Bicycle Fragment' },
};

function contexto(tier = TIERS_OUTLAND_PADRAO[0]!): ContextoDrops {
  return {
    especies: catalogo(),
    itemPorNome: (n) => itens[n.toLowerCase()],
    parametros: PARAMETROS_DROPS_PADRAO,
    tier,
  };
}

const hunt = (slug: string, nivel: number, area?: string): Hunt => ({
  slug,
  nome: slug.toUpperCase(),
  nivel,
  ...(area ? { area } : {}),
  especies: [
    { pokeId: 1, pontos: 3 },
    { pokeId: 2, pontos: 1 },
  ],
});

describe('parâmetros de drop', () => {
  it('lê chances, tiers e bosses do welcome, com padrões do jogo', () => {
    const p = lerParametrosDrops({
      chanceBossToken: 0.0002,
      bicicletas: { fragmento: { chanceDrop: 0.00001, itemId: 70013 } },
      shinyStone: { chanceDrop: 'x', fragmentoId: 70012 },
      outlandTiers: [
        { tier: 102, nivel: 500, mult: 1.1 },
        { tier: 101, numero: 1, rotulo: 'Outland 1', nivel: 150, mult: 1 },
        { tier: 'x' },
      ],
      bossesCatalogo: [
        {
          key: 'articuno',
          nome: 'Articuno',
          posicao: 0,
          entrada: { itemId: 70000, qtd: 3, nome: 'Bronze Boss Token' },
          dropsDetalhe: [{ itemId: 59194, nome: 'TM Disk Piece', chance: 0.01 }, { lixo: 1 }],
          dropsDetalhePorPremio: { mega: [{ itemId: 70014, nome: 'Mega', chance: null }] },
        },
        { sem: 'key' },
      ],
    });
    expect(p.outland.map((f) => [f.itemId, f.chance])).toEqual([
      [70000, 0.0002],
      [70011, 0.000004],
      [70012, 0.000004],
      [70013, 0.00001],
      [70018, 0.000004],
    ]);
    expect(p.tiers.map((t) => [t.tier, t.rotulo])).toEqual([
      [101, 'Outland 1'],
      [102, 'Outland 2'],
    ]);
    expect(p.bosses).toEqual([
      {
        key: 'articuno',
        nome: 'Articuno',
        posicao: 0,
        entrada: { itemId: 70000, qtd: 3, nome: 'Bronze Boss Token' },
        drops: [{ itemId: 59194, nome: 'TM Disk Piece', chance: 0.01, qtd: 1 }],
        dropsPorPremio: { mega: [{ itemId: 70014, nome: 'Mega', chance: null, qtd: 1 }] },
      },
    ]);
    expect(PARAMETROS_DROPS_PADRAO.tiers).toHaveLength(40);
    expect(PARAMETROS_DROPS_PADRAO.tiers.at(-1)).toMatchObject({
      tier: 140,
      nivel: 65_000,
      mult: 20,
    });
  });

  it('o catálogo guarda o loot das espécies como probabilidade por abate', () => {
    expect(catalogo().obter(1)?.loot).toEqual([
      { nome: 'Leaf', chance: 0.5, min: 1, max: 3 },
      { nome: 'Misterio', chance: 0.01, min: 2, max: 2 },
    ]);
  });
});

describe('drops por hunt', () => {
  it('pondera o loot pelos pontos de cada espécie e usa a média de min e max', () => {
    const d = dropsDaHunt(hunt('h', 100), contexto());
    const leaf = d.find((x) => x.chave === '10')!;
    expect(leaf.chance).toBeCloseTo(0.75 * 0.5 + 0.25 * 1, 10);
    expect(leaf.qtdPorAbate).toBeCloseTo(0.75 * 0.5 * 2 + 0.25 * 1, 10);
    const misterio = d.find((x) => x.chave === 'nome:Misterio')!;
    expect(misterio).toMatchObject({ itemId: null, nome: 'Misterio' });
    expect(misterio.qtdPorAbate).toBeCloseTo(0.75 * 0.01 * 2, 10);
    expect(d.some((x) => x.fonte === 'outland')).toBe(false);
  });

  it('na Outland soma os exclusivos com o multiplicador do tier', () => {
    const t20 = TIERS_OUTLAND_PADRAO[39]!;
    const d = dropsDaHunt(hunt('out', 150, 'outland'), contexto(t20));
    const bike = d.find((x) => x.chave === '70013')!;
    expect(bike).toMatchObject({ fonte: 'outland', nome: 'Bicycle Fragment' });
    expect(bike.chance).toBeCloseTo(0.000004 * 20, 12);
    expect(d.find((x) => x.chave === '70000')?.chance).toBeCloseTo(0.0001 * 20, 12);
  });

  it('fragmento de ovo shiny só fora da Outland e a partir do nível 5000', () => {
    expect(chanceOvoShiny({ nivel: 4999 })).toBe(0);
    expect(chanceOvoShiny({ nivel: 5000 })).toBeCloseTo(CHANCE_OVO_SHINY_BASE, 15);
    expect(chanceOvoShiny({ nivel: 5400 })).toBeCloseTo(CHANCE_OVO_SHINY_BASE * 1.04, 15);
    expect(chanceOvoShiny({ nivel: 9000, area: 'outland' })).toBe(0);
    expect(dropsDaHunt(hunt('h', 5000), contexto()).some((x) => x.fonte === 'ovo')).toBe(true);
  });
});

describe('tier da Outland', () => {
  it('maior liberado pelo nível do treinador, ou o tier escolhido', () => {
    const tiers = TIERS_OUTLAND_PADRAO;
    expect(tierEfetivo(tiers, 'maximo', 1_100)?.numero).toBe(4);
    expect(tierEfetivo(tiers, 'maximo', 10)?.numero).toBe(1);
    expect(tierEfetivo(tiers, 'maximo', undefined)?.numero).toBe(1);
    expect(tierEfetivo(tiers, 140, 10)?.mult).toBe(20);
    expect(tierEfetivo(tiers, 999, 10)).toBeNull();
    expect(tierEfetivo([], 'maximo', 10)).toBeNull();
  });
});

describe('mapa por item e melhor hunt para farmar', () => {
  const tier = TIERS_OUTLAND_PADRAO[3]!;
  const c = contexto(tier);
  const hunts = [hunt('baixa', 100), hunt('alta', 2000), hunt('out', 150, 'outland')];
  const abates = new Map([
    ['baixa', 1000],
    ['alta', 3000],
    ['out', 2000],
  ]);
  const linhas = mapaPorHunt(hunts, abates, 1_500, c);

  it('converte por abate em por hora e marca o que está liberado', () => {
    expect(linhas.map((l) => [l.slug, l.liberada])).toEqual([
      ['baixa', true],
      ['alta', false],
      ['out', true],
    ]);
    const leaf = linhas[0]!.drops.find((d) => d.chave === '10')!;
    expect(leaf.porHora).toBeCloseTo(leaf.qtdPorAbate * 1000, 6);
    expect(mapaPorHunt(hunts, new Map(), 1_500, c)[0]!.drops[0]!.porHora).toBeNull();
  });

  it('lista onde cai, do maior por hora, e os bosses', () => {
    const bosses = [
      {
        key: 'zapdos',
        nome: 'Zapdos',
        drops: [{ itemId: 10, nome: 'Leaf', chance: 0.5, qtd: 2 }],
        dropsPorPremio: {},
      },
    ];
    const onde = mapaPorItem('10', linhas, bosses);
    expect(onde.map((o) => (o.tipo === 'hunt' ? o.slug : o.key))).toEqual([
      'alta',
      'out',
      'baixa',
      'zapdos',
    ]);
    const primeiro = onde[0]!;
    expect(primeiro.tipo === 'hunt' && primeiro.abatesAteUm).toBeCloseTo(
      1 / (0.75 * 0.5 * 2 + 0.25),
      6,
    );
    expect(itensDoMapa(linhas, bosses).map((i) => i.nome)).toContain('Bicycle Fragment');
  });

  it('melhor hunt liberada com o maior por hora do item', () => {
    expect(melhorHuntParaItem('10', linhas)?.linha.slug).toBe('out');
    expect(melhorHuntParaItem('70013', linhas)?.linha.slug).toBe('out');
    expect(melhorHuntParaItem('inexistente', linhas)).toBeNull();
  });
});

describe('ordem das hunts no mapa por item', () => {
  it('liberadas primeiro, depois o maior por hora', async () => {
    const { ordenarOnde } = await import('../../src/ui/AbaDrops');
    const h = (slug: string, liberada: boolean, porHora: number | null) => ({
      tipo: 'hunt' as const,
      slug,
      nome: slug,
      nivel: 1,
      outland: false,
      liberada,
      fonte: 'especie' as const,
      chance: 0.1,
      qtdPorAbate: 0.1,
      abatesAteUm: 10,
      porHora,
    });
    expect(
      ordenarOnde([h('a', false, 99), h('b', true, 1), h('c', true, 5), h('d', true, null)]).map(
        (o) => o.slug,
      ),
    ).toEqual(['c', 'b', 'd', 'a']);
  });
});
