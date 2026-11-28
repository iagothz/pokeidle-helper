import * as z from 'zod';

export const ESCADA_OUTLAND: readonly (readonly [number, number])[] = [
  [150, 1],
  [500, 1.1],
  [750, 1.15],
  [1_000, 1.25],
  [1_250, 1.3],
  [1_500, 1.5],
  [1_800, 1.65],
  [2_000, 1.85],
  [2_250, 2],
  [2_500, 2.15],
  [3_000, 2.3],
  [3_250, 2.45],
  [3_500, 2.6],
  [4_000, 2.75],
  [5_000, 3],
  [6_000, 3.25],
  [7_000, 3.5],
  [8_000, 3.75],
  [10_000, 4],
  [11_000, 4.25],
  [12_000, 4.5],
  [14_000, 5],
  [15_000, 5.25],
  [17_000, 6],
  [19_000, 6.5],
  [21_000, 7],
  [24_000, 7.5],
  [28_000, 8],
  [32_000, 8.5],
  [36_000, 9],
  [38_000, 9.5],
  [40_000, 10],
  [41_000, 10.5],
  [43_000, 11],
  [45_000, 12],
  [48_000, 13],
  [52_000, 14],
  [58_000, 16],
  [60_000, 17],
  [65_000, 20],
];

export const ID_BASE_OUTLAND = 100;

export interface TierOutland {
  tier: number;
  numero: number;
  rotulo: string;
  nivel: number;
  mult: number;
}

export const TIERS_OUTLAND_PADRAO: readonly TierOutland[] = ESCADA_OUTLAND.map(
  ([nivel, mult], i) => ({
    tier: ID_BASE_OUTLAND + i + 1,
    numero: i + 1,
    rotulo: `Outland ${i + 1}`,
    nivel,
    mult,
  }),
);

export const CHANCE_FRAGMENTO_PADRAO = 0.000004;
export const CHANCE_BOSS_TOKEN_PADRAO = 0.0001;
export const BOSS_TOKEN_ID = 70000;
export const FRAGMENTO_CHAVE_ID = 70011;
export const FRAGMENTO_SHINY_STONE_ID = 70012;
export const FRAGMENTO_BICICLETA_ID = 70013;
export const OSSO_SACRIFICIO_ID = 70018;
export const FRAGMENTO_OVO_SHINY_ID = 70017;

export const CHANCE_OVO_SHINY_BASE = 1 / 150_000;
export const PASSO_RELATIVO_OVO_SHINY = 0.04;
export const DEGRAUS_OVO_SHINY: readonly number[] = [
  5000, 5400, 5900, 6400, 6950, 8000, 8600, 10000, 11250, 12750, 14350, 16000, 20000, 21200, 25000,
  26150, 27500, 28950, 30450, 35150, 40000, 42800, 46150, 49650, 53350, 64950, 75000, 84650, 95950,
  108000, 120550, 160300,
];

export interface DropFixo {
  itemId: number;
  nome: string;
  chance: number;
}

export interface DropBoss {
  itemId: number;
  nome: string;
  chance: number | null;
  qtd: number;
}

export interface BossCatalogo {
  key: string;
  nome: string;
  nivel?: number;
  posicao?: number;
  entrada?: { itemId: number; qtd: number; nome: string };
  drops: DropBoss[];
  dropsPorPremio: Record<string, DropBoss[]>;
}

export interface ParametrosDrops {
  outland: DropFixo[];
  tiers: TierOutland[];
  bosses: BossCatalogo[];
}

const numero = z.coerce.number().finite();
const chance = numero.min(0).max(1);
const id = numero.int().positive();

const esquemaFragmento = z.object({
  chanceDrop: chance.optional().catch(undefined),
  itemId: id.optional().catch(undefined),
  fragmentoId: id.optional().catch(undefined),
});

const esquemaTier = z.object({
  tier: id,
  numero: id.optional().catch(undefined),
  rotulo: z.string().optional().catch(undefined),
  nivel: numero.min(0),
  mult: numero.positive(),
});

const esquemaDropBoss = z.object({
  itemId: id,
  nome: z.string().catch(''),
  chance: chance.nullable().optional().catch(null),
  qtd: numero.positive().optional().catch(undefined),
});

const listaDropsBoss = z
  .array(z.unknown())
  .catch([])
  .transform((l) =>
    l.flatMap((d): DropBoss[] => {
      const r = esquemaDropBoss.safeParse(d);
      return r.success
        ? [
            {
              itemId: r.data.itemId,
              nome: r.data.nome,
              chance: r.data.chance ?? null,
              qtd: r.data.qtd ?? 1,
            },
          ]
        : [];
    }),
  );

const esquemaBoss = z.object({
  key: z.string().min(1),
  nome: z.string().optional().catch(undefined),
  name: z.string().optional().catch(undefined),
  level: numero.optional().catch(undefined),
  posicao: numero.int().min(0).optional().catch(undefined),
  entrada: z
    .object({ itemId: id, qtd: numero.positive(), nome: z.string().catch('') })
    .optional()
    .catch(undefined),
  dropsDetalhe: listaDropsBoss.optional(),
  dropsDetalhePorPremio: z.record(z.string(), listaDropsBoss).optional().catch(undefined),
});

function fragmento(
  bruto: unknown,
  idPadrao: number,
  nome: string,
  campoId: 'itemId' | 'fragmentoId',
) {
  const r = esquemaFragmento.safeParse(bruto ?? {});
  const f = r.success ? r.data : {};
  return {
    itemId: f[campoId] ?? idPadrao,
    nome,
    chance: f.chanceDrop ?? CHANCE_FRAGMENTO_PADRAO,
  };
}

function campo(o: unknown, chave: string): unknown {
  return o && typeof o === 'object' && !Array.isArray(o)
    ? (o as Record<string, unknown>)[chave]
    : undefined;
}

export function lerParametrosDrops(welcome: Record<string, unknown>): ParametrosDrops {
  const token = chance.safeParse(welcome.chanceBossToken);
  const tiers = Array.isArray(welcome.outlandTiers)
    ? welcome.outlandTiers.flatMap((t): TierOutland[] => {
        const r = esquemaTier.safeParse(t);
        if (!r.success) return [];
        const numeroTier = r.data.numero ?? r.data.tier - ID_BASE_OUTLAND;
        return [
          {
            tier: r.data.tier,
            numero: numeroTier,
            rotulo: r.data.rotulo ?? `Outland ${numeroTier}`,
            nivel: r.data.nivel,
            mult: r.data.mult,
          },
        ];
      })
    : [];
  const bosses = Array.isArray(welcome.bossesCatalogo)
    ? welcome.bossesCatalogo.flatMap((b): BossCatalogo[] => {
        const r = esquemaBoss.safeParse(b);
        if (!r.success) return [];
        const d = r.data;
        return [
          {
            key: d.key,
            nome: d.nome ?? d.name ?? d.key,
            ...(d.level !== undefined ? { nivel: d.level } : {}),
            ...(d.posicao !== undefined ? { posicao: d.posicao } : {}),
            ...(d.entrada ? { entrada: d.entrada } : {}),
            drops: d.dropsDetalhe ?? [],
            dropsPorPremio: d.dropsDetalhePorPremio ?? {},
          },
        ];
      })
    : [];
  return {
    outland: [
      {
        itemId: BOSS_TOKEN_ID,
        nome: 'Bronze Boss Token',
        chance: token.success ? token.data : CHANCE_BOSS_TOKEN_PADRAO,
      },
      fragmento(campo(welcome.casas, 'fragmento'), FRAGMENTO_CHAVE_ID, 'Key Fragment', 'itemId'),
      fragmento(
        welcome.shinyStone,
        FRAGMENTO_SHINY_STONE_ID,
        'Shiny Stone Fragment',
        'fragmentoId',
      ),
      fragmento(
        campo(welcome.bicicletas, 'fragmento'),
        FRAGMENTO_BICICLETA_ID,
        'Bicycle Fragment',
        'itemId',
      ),
      { itemId: OSSO_SACRIFICIO_ID, nome: 'Sacrifice Bone', chance: CHANCE_FRAGMENTO_PADRAO },
    ],
    tiers: tiers.length ? tiers.toSorted((a, b) => a.nivel - b.nivel) : [...TIERS_OUTLAND_PADRAO],
    bosses,
  };
}

export const PARAMETROS_DROPS_PADRAO: Readonly<ParametrosDrops> = Object.freeze(
  lerParametrosDrops({}),
);
