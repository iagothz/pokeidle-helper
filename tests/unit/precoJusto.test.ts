import { describe, expect, it } from 'vitest';
import { faixaDeNivel, mediana, precoJusto } from '../../src/analysis/precoJusto';
import type { AnuncioMercado, FichaMercado, VendaMercado } from '../../src/domain/mercado';

const DIA = 86_400_000;
const AGORA = 100 * DIA;
const OPCOES = { amostrasMinimas: 3, diasVendas: 14, agora: AGORA };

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
const venda = (preco: number, mudar: Partial<VendaMercado> = {}): VendaMercado => ({
  ...ficha,
  chave: `v${++seq}`,
  pokemonId: null,
  preco,
  moeda: 'ouro',
  em: AGORA - DIA,
  ...mudar,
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

const alvo = anuncio(37_000_000, { id: 'alvo' });

describe('mediana e faixa de nível', () => {
  it('mediana de ímpares e pares', () => {
    expect(mediana([1, 3, 2])).toBe(2);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
  });

  it('faixas 50, 100, 200, 300 e 500', () => {
    expect(faixaDeNivel(99)).not.toBe(faixaDeNivel(100));
    expect(faixaDeNivel(411)).toBe(faixaDeNivel(300));
    expect(faixaDeNivel(499)).not.toBe(faixaDeNivel(500));
    expect(faixaDeNivel(50)).toBe(faixaDeNivel(99));
  });
});

describe('precoJusto', () => {
  it('degrau 1: vendas do grupo base na mesma faixa de nível e nota ±0,5', () => {
    const vendas = [
      venda(80e6),
      venda(100e6),
      venda(90e6, { nota: 3.3 }),
      venda(10e6, { nivel: 100 }),
    ];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toEqual({
      valor: 90e6,
      fonte: 'vendas-estrito',
      amostras: 3,
      semCriterios: [],
    });
  });

  it('degrau 2 quando o estrito tem menos de 3: mesma faixa, nota ±1 e IV livre', () => {
    const vendas = [venda(80e6), venda(60e6, { nota: 4.5 }), venda(70e6, { ivTotal: 150 })];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toMatchObject({
      valor: 70e6,
      fonte: 'vendas-grupo',
      amostras: 3,
    });
  });

  it('degrau 2 nunca mistura faixas de nível', () => {
    const vendas = [venda(80e6), venda(300e6, { nivel: 558 }), venda(595e6, { nivel: 1441 })];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toBe(null);
  });

  it('degrau 2 descarta nota a mais de 1 ponto', () => {
    const vendas = [venda(80e6), venda(60e6, { nota: 4.5 }), venda(70e6, { nota: 2.6 })];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toBe(null);
  });

  it('degrau 3 com anúncios ativos, sem contar o próprio anúncio', () => {
    const ativos = [
      alvo,
      anuncio(60e6),
      anuncio(70e6),
      anuncio(65e6),
      anuncio(1e6, { nivel: 120 }),
    ];
    expect(precoJusto(alvo, [venda(80e6)], ativos, OPCOES)).toMatchObject({
      valor: 65e6,
      fonte: 'anuncios',
      amostras: 3,
    });
  });

  it('refino diferente ou IV a mais de 15 pontos não é comparável', () => {
    const vendas = [
      venda(80e6, { refino: 5 }),
      venda(80e6, { ivTotal: 136 }),
      venda(80e6, { ivTotal: 104 }),
      venda(90e6, { ivTotal: 135 }),
      venda(90e6, { ivTotal: 105 }),
    ];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toMatchObject({
      fonte: 'vendas-grupo',
      amostras: 4,
    });
    expect(precoJusto(alvo, [...vendas, venda(90e6)], [], OPCOES)).toMatchObject({
      fonte: 'vendas-estrito',
      amostras: 3,
    });
  });

  it('forma, espécie, shiny e P5 separam grupos', () => {
    const vendas = [
      venda(80e6, { forma: 'mega' }),
      venda(80e6, { especieId: 123 }),
      venda(80e6, { shiny: true }),
      venda(80e6, { p5: true }),
    ];
    expect(precoJusto(alvo, vendas, [], { ...OPCOES, amostrasMinimas: 1 })).toBe(null);
  });

  it('vendas mais antigas que diasVendas são ignoradas', () => {
    const velhas = [80e6, 90e6, 100e6].map((p) => venda(p, { em: AGORA - 15 * DIA }));
    expect(precoJusto(alvo, velhas, [], OPCOES)).toBe(null);
    expect(precoJusto(alvo, velhas, [], { ...OPCOES, diasVendas: 30 })).toMatchObject({
      valor: 90e6,
    });
  });

  it('revendas do mesmo pokémon contam uma vez, pela venda mais recente', () => {
    const vendas = [
      venda(109e6, { pokemonId: '77', em: AGORA - 2 * DIA }),
      venda(200e6, { pokemonId: '77', em: AGORA - DIA }),
      venda(29e6, { pokemonId: '78' }),
      venda(90e6, { pokemonId: '79' }),
    ];
    expect(precoJusto(alvo, vendas, [], OPCOES)).toMatchObject({
      valor: 90e6,
      amostras: 3,
    });
  });

  it('sem amostras suficientes em nenhum degrau devolve null', () => {
    expect(precoJusto(alvo, [venda(80e6), venda(90e6)], [anuncio(1e6)], OPCOES)).toBe(null);
  });

  it('critério nulo nas vendas sai da comparação e aparece em semCriterios', () => {
    const vendas = [80e6, 90e6, 100e6].map((p) => venda(p, { ivTotal: null, refino: null }));
    expect(precoJusto(alvo, vendas, [], OPCOES)).toEqual({
      valor: 90e6,
      fonte: 'vendas-estrito',
      amostras: 3,
      semCriterios: ['refino', 'iv'],
    });
  });
});
