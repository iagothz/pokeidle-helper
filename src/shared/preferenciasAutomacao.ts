import * as z from 'zod';

export const CHAVE_PREFERENCIAS_AUTOMACAO = 'pokeidleHelper.automacao';
export const MINIMO_PADRAO = 200;
export const ALVO_PADRAO = 1000;
export const MAXIMO_REGRAS = 40;
export const REAVALIAR_MIN_PADRAO = 15;
export const MARGEM_PCT_PADRAO = 5;
export const LIMITE_TOP_CATCH_MIN_PADRAO = 20;

export type KindCompra = 'ball' | 'item';
export type CriterioRotacao = 'lucro' | 'xp' | 'nivel';
export type EscolhaTierOutland = 'maximo' | number;
export const TIER_OUTLAND_MIN = 101;
export const TIER_OUTLAND_MAX = 200;

export interface RegraReposicao {
  kind: KindCompra;
  id: number;
  minimo: number;
  alvo: number;
}

export interface PreferenciasAutomacao {
  ligada: boolean;
  viagem: boolean;
  autoBallDex: boolean;
  bolaSemParar: boolean;
  bolaCaidos: number | null;
  melhorAtivo: boolean;
  reposicao: { ligada: boolean; reservaGold: number; regras: RegraReposicao[] };
  rotacao: {
    ligada: boolean;
    criterio: CriterioRotacao;
    reavaliarMin: number;
    margemPct: number;
  };
  outlandTier: EscolhaTierOutland;
  farm: { ligado: boolean; item: string | null; nome: string | null };
  topCatch: { ligado: boolean; limiteMin: number };
}

export const PREFERENCIAS_AUTOMACAO_PADRAO: Readonly<PreferenciasAutomacao> =
  Object.freeze<PreferenciasAutomacao>({
    ligada: false,
    viagem: true,
    autoBallDex: false,
    bolaSemParar: false,
    bolaCaidos: null,
    melhorAtivo: false,
    reposicao: { ligada: false, reservaGold: 0, regras: [] },
    rotacao: {
      ligada: false,
      criterio: 'lucro',
      reavaliarMin: REAVALIAR_MIN_PADRAO,
      margemPct: MARGEM_PCT_PADRAO,
    },
    outlandTier: 'maximo',
    farm: { ligado: false, item: null, nome: null },
    topCatch: { ligado: false, limiteMin: LIMITE_TOP_CATCH_MIN_PADRAO },
  });

const quantidade = z.number().int().min(0).max(1_000_000);

const esquemaRegra = z
  .object({
    kind: z.enum(['ball', 'item']),
    id: z.number().int().positive(),
    minimo: quantidade,
    alvo: quantidade,
  })
  .refine((r) => r.alvo > r.minimo);

const esquema = z.object({
  ligada: z.boolean().catch(false),
  viagem: z.boolean().catch(true),
  autoBallDex: z.boolean().catch(false),
  bolaSemParar: z.boolean().catch(false),
  bolaCaidos: z.number().int().positive().max(1_000_000_000).nullable().catch(null),
  melhorAtivo: z.boolean().catch(false),
  reposicao: z
    .object({
      ligada: z.boolean().catch(false),
      reservaGold: z.number().min(0).max(1e15).catch(0),
      regras: z
        .array(z.unknown())
        .catch([])
        .transform((l) =>
          l
            .flatMap((r) => {
              const res = esquemaRegra.safeParse(r);
              return res.success ? [res.data] : [];
            })
            .slice(0, MAXIMO_REGRAS),
        ),
    })
    .catch({ ligada: false, reservaGold: 0, regras: [] }),
  rotacao: z
    .object({
      ligada: z.boolean().catch(false),
      criterio: z.enum(['lucro', 'xp', 'nivel']).catch('lucro'),
      reavaliarMin: z.number().int().min(0).max(1440).catch(REAVALIAR_MIN_PADRAO),
      margemPct: z.number().min(0).max(50).catch(MARGEM_PCT_PADRAO),
    })
    .catch({ ...PREFERENCIAS_AUTOMACAO_PADRAO.rotacao }),
  outlandTier: z
    .union([z.literal('maximo'), z.number().int().min(TIER_OUTLAND_MIN).max(TIER_OUTLAND_MAX)])
    .catch('maximo'),
  farm: z
    .object({
      ligado: z.boolean().catch(false),
      item: z
        .string()
        .regex(/^(\d{1,10}|nome:.{1,80})$/)
        .nullable()
        .catch(null),
      nome: z.string().max(80).nullable().catch(null),
    })
    .catch({ ligado: false, item: null, nome: null }),
  topCatch: z
    .object({
      ligado: z.boolean().catch(false),
      limiteMin: z.number().int().min(0).max(240).catch(LIMITE_TOP_CATCH_MIN_PADRAO),
    })
    .catch({ ligado: false, limiteMin: LIMITE_TOP_CATCH_MIN_PADRAO }),
});

export function lerPreferenciasAutomacao(bruto: unknown): PreferenciasAutomacao {
  const base = typeof bruto === 'object' && bruto !== null ? bruto : {};
  const res = esquema.safeParse({ ...PREFERENCIAS_AUTOMACAO_PADRAO, ...base });
  if (!res.success) return structuredClone(PREFERENCIAS_AUTOMACAO_PADRAO);
  return res.data as PreferenciasAutomacao;
}

export function regraPadrao(kind: KindCompra, id: number): RegraReposicao {
  return { kind, id, minimo: MINIMO_PADRAO, alvo: ALVO_PADRAO };
}
