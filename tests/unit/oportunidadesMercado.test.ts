import { describe, expect, it } from 'vitest';
import {
  listarOportunidades,
  margemLiquida,
  podeReanunciar,
} from '../../src/analysis/oportunidadesMercado';
import type { AnuncioMercado, FichaMercado, VendaMercado } from '../../src/domain/mercado';
import { PREFERENCIAS_MERCADO_PADRAO } from '../../src/shared/preferenciasMercado';

const DIA = 86_400_000;
const AGORA = 100 * DIA;

const ficha: FichaMercado = {
  especieId: 212,
  nome: 'Scizor',
  forma: '',
  nivel: 411,
  nota: 3.7,
  ivTotal: 120,
  qualidade: 1.8,
  shiny: false,
  p5: false,
  refino: 0,
  lendario: false,
  mitico: false,
};

let seq = 0;
const venda = (preco: number): VendaMercado => ({
  ...ficha,
  chave: `v${++seq}`,
  pokemonId: null,
  preco,
  moeda: 'ouro',
  em: AGORA - DIA,
});
const anuncio = (preco: number, mudar: Partial<AnuncioMercado> = {}): AnuncioMercado => ({
  ...ficha,
  id: `a${++seq}`,
  preco,
  moeda: 'ouro',
  qtd: 1,
  retidoAte: null,
  expiraEm: null,
  meu: false,
  vistoEm: AGORA,
  ...mudar,
});

const VENDAS = [venda(100e6), venda(100e6), venda(100e6)];

describe('margem e reanúncio', () => {
  it('margem líquida desconta comissão de 15% e diária', () => {
    expect(margemLiquida(100_000_000, 50_000_000, 1)).toBe(34_900_000);
  });

  it('podeReanunciar: nível ≥ 50 e nota ≥ 3,5, ou shiny, P5, lendário ou mítico em qualquer nível', () => {
    expect(podeReanunciar({ ...ficha, nivel: 49, nota: 4 })).toBe(false);
    expect(podeReanunciar({ ...ficha, nivel: 10, nota: 1, shiny: true })).toBe(true);
    expect(podeReanunciar({ ...ficha, nivel: 10, nota: null, p5: true })).toBe(true);
    expect(podeReanunciar({ ...ficha, nivel: 300, nota: 3.4 })).toBe(false);
    expect(podeReanunciar({ ...ficha, nivel: 50, nota: 3.5 })).toBe(true);
    expect(podeReanunciar({ ...ficha, nivel: 300, nota: null })).toBe(false);
  });
});

describe('listarOportunidades', () => {
  it('lista só ouro, qtd 1, fora de retenção, não meu, reanunciável e com margem% ≥ mínima, ordenado por margem', () => {
    const boa = anuncio(50e6);
    const melhor = anuncio(40e6);
    const ativos = [
      boa,
      melhor,
      anuncio(40e6, { moeda: 'outra' }),
      anuncio(40e6, { qtd: 2 }),
      anuncio(40e6, { retidoAte: AGORA + 60_000 }),
      anuncio(40e6, { meu: true }),
      anuncio(40e6, { nota: 3.0 }),
      anuncio(80e6),
      anuncio(45e6, { retidoAte: AGORA - 1 }),
    ];
    const r = listarOportunidades(ativos, VENDAS, PREFERENCIAS_MERCADO_PADRAO, AGORA);
    expect(r.map((o) => o.anuncio.preco)).toEqual([40e6, 40e6 + 5e6, 50e6]);
    expect(r[0]).toMatchObject({
      anuncio: melhor,
      margem: 44_900_000,
      margemPct: (44_900_000 / 40e6) * 100,
      preco: { valor: 100e6, fonte: 'vendas-estrito', amostras: 3 },
    });
  });

  it('não lista anúncio sem preço justo', () => {
    expect(
      listarOportunidades([anuncio(1e6)], VENDAS.slice(0, 2), PREFERENCIAS_MERCADO_PADRAO, AGORA),
    ).toEqual([]);
  });
});
