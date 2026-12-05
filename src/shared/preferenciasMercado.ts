import * as z from 'zod';

export const CHAVE_PREFERENCIAS_MERCADO = 'pokeidleHelper.mercado';
export const DIAS_ANUNCIO_MIN = 1;
export const DIAS_ANUNCIO_MAX = 30;
export const PAGINAS_MAX_MIN = 1;
export const PAGINAS_MAX_MAX = 200;
export const PRECO_MAXIMO = 999_999_999_999_999;
export const AMOSTRAS_MIN = 1;
export const AMOSTRAS_MAX = 100;
export const DIAS_VENDAS_MIN = 1;
export const DIAS_VENDAS_MAX = 60;

export interface PreferenciasMercado {
  margemMinimaPct: number;
  diasAnuncio: number;
  amostrasMinimas: number;
  diasVendas: number;
  precoMin: number | null;
  precoMax: number | null;
  paginasMax: number;
}

export const PREFERENCIAS_MERCADO_PADRAO: Readonly<PreferenciasMercado> =
  Object.freeze<PreferenciasMercado>({
    margemMinimaPct: 15,
    diasAnuncio: 1,
    amostrasMinimas: 3,
    diasVendas: 14,
    precoMin: null,
    precoMax: null,
    paginasMax: 60,
  });

const P = PREFERENCIAS_MERCADO_PADRAO;

const inteiroLimitado = (min: number, max: number, padrao: number) =>
  z
    .number()
    .finite()
    .transform((n) => Math.min(max, Math.max(min, Math.round(n))))
    .catch(padrao);

const preco = z
  .number()
  .finite()
  .positive()
  .transform((n) => Math.min(PRECO_MAXIMO, Math.floor(n)))
  .nullable()
  .catch(null);

const esquema = z.object({
  margemMinimaPct: z.number().finite().min(0).max(1000).catch(P.margemMinimaPct),
  diasAnuncio: inteiroLimitado(DIAS_ANUNCIO_MIN, DIAS_ANUNCIO_MAX, P.diasAnuncio),
  amostrasMinimas: inteiroLimitado(AMOSTRAS_MIN, AMOSTRAS_MAX, P.amostrasMinimas),
  diasVendas: inteiroLimitado(DIAS_VENDAS_MIN, DIAS_VENDAS_MAX, P.diasVendas),
  precoMin: preco,
  precoMax: preco,
  paginasMax: inteiroLimitado(PAGINAS_MAX_MIN, PAGINAS_MAX_MAX, P.paginasMax),
});

export function lerPreferenciasMercado(bruto: unknown): PreferenciasMercado {
  const objeto = typeof bruto === 'object' && bruto !== null ? bruto : {};
  return esquema.parse(objeto);
}
