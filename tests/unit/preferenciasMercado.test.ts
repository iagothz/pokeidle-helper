import { describe, expect, it } from 'vitest';
import {
  PRECO_MAXIMO,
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

  it('preço acima de 15 dígitos fica no teto que o jogo aceita; amostras e dias de vendas são limitados', () => {
    expect(PRECO_MAXIMO).toBe(999_999_999_999_999);
    expect(lerPreferenciasMercado({ precoMax: 5e15, precoMin: 2.7e15 })).toMatchObject({
      precoMax: PRECO_MAXIMO,
      precoMin: PRECO_MAXIMO,
    });
    expect(lerPreferenciasMercado({ precoMax: 12_345_678.9 }).precoMax).toBe(12_345_678);
    expect(lerPreferenciasMercado({ amostrasMinimas: 500 }).amostrasMinimas).toBe(100);
    expect(lerPreferenciasMercado({ amostrasMinimas: 0 }).amostrasMinimas).toBe(1);
    expect(lerPreferenciasMercado({ diasVendas: 0 }).diasVendas).toBe(1);
    expect(lerPreferenciasMercado({ diasVendas: 90 }).diasVendas).toBe(60);
  });
});
