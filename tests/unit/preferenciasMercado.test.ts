import { describe, expect, it } from 'vitest';
import {
  PREFERENCIAS_MERCADO_PADRAO,
  lerPreferenciasMercado,
} from '../../src/shared/preferenciasMercado';

describe('lerPreferenciasMercado', () => {
  it('preferências do mercado: padrão, limites e valores inválidos', () => {
    expect(PREFERENCIAS_MERCADO_PADRAO).toEqual({
      margemMinimaPct: 15,
      diasAnuncio: 1,
      amostrasMinimas: 3,
      diasVendas: 14,
      precoMin: null,
      precoMax: null,
      paginasMax: 60,
    });
    expect(lerPreferenciasMercado(undefined)).toEqual(PREFERENCIAS_MERCADO_PADRAO);
    expect(lerPreferenciasMercado({ diasAnuncio: 0 }).diasAnuncio).toBe(1);
    expect(lerPreferenciasMercado({ diasAnuncio: 45 }).diasAnuncio).toBe(30);
    expect(lerPreferenciasMercado({ paginasMax: 0 }).paginasMax).toBe(1);
    expect(lerPreferenciasMercado({ paginasMax: 999 }).paginasMax).toBe(200);
    expect(lerPreferenciasMercado({ margemMinimaPct: -5 }).margemMinimaPct).toBe(15);
    expect(lerPreferenciasMercado({ amostrasMinimas: 'x' }).amostrasMinimas).toBe(3);
    expect(lerPreferenciasMercado({ precoMin: 1e6, precoMax: -1 })).toMatchObject({
      precoMin: 1e6,
      precoMax: null,
    });
  });
});
