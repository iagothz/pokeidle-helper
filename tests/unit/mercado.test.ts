import { describe, expect, it } from 'vitest';
import { lerRespostaMercado } from '../../src/domain/mercado';
import vitrine from '../fixtures/mercado-vitrine.json';
import historico from '../fixtures/mercado-historico-global.json';

const AGORA = 1_796_425_000_000;
const NICKS = ['jogador1', 'jogador2', 'jogador3', 'jogador4', 'jogador5', 'jogador9'];

describe('lerRespostaMercado', () => {
  it('lê a vitrine em ouro com ficha, preço e página', () => {
    const r = lerRespostaMercado(vitrine, AGORA, undefined);
    expect(r).toMatchObject({
      aba: 'vitrine',
      pagina: 1,
      totalPaginas: 235,
      invalidos: 0,
      linhas: 3,
      ordem: 'baratos',
    });
    if (r?.aba !== 'vitrine') throw new Error('aba');
    expect(r.anuncios).toHaveLength(3);
    expect(r.anuncios[0]).toEqual({
      id: '2649686',
      especieId: 416,
      nome: 'Vespiquen',
      forma: '',
      nivel: 207,
      nota: 3.651,
      ivTotal: 120,
      qualidade: 1.8,
      shiny: false,
      p5: false,
      refino: 0,
      lendario: false,
      mitico: false,
      preco: 32_000_000,
      moeda: 'ouro',
      qtd: 1,
      retidoAte: 1796424893694,
      expiraEm: 1796511173694,
      meu: false,
      vistoEm: AGORA,
    });
  });

  it('lê a tabela de preços com instante e chave estável', () => {
    const a = lerRespostaMercado(historico, AGORA, undefined);
    const b = lerRespostaMercado(structuredClone(historico), AGORA + 5, undefined);
    if (a?.aba !== 'historicoGlobal' || b?.aba !== 'historicoGlobal') throw new Error('aba');
    expect(a).toMatchObject({ pagina: 1, temMais: true, seq: 4 });
    expect(a.vendas[0]).toMatchObject({
      chave: '2787327',
      especieId: 257,
      nivel: 150,
      preco: 37_400_000,
      moeda: 'ouro',
      em: 1796424847227,
      ivTotal: 123,
    });
    expect(a.vendas[1]?.p5).toBe(false);
    expect(a.vendas.map((v) => v.chave)).toEqual(b.vendas.map((v) => v.chave));
  });

  it('descarta preço inválido e moeda de gemas e conta inválidos', () => {
    const h = structuredClone(historico);
    h.linhas[0]!.bruto = 0;
    const r = lerRespostaMercado(h, AGORA, undefined);
    if (r?.aba !== 'historicoGlobal') throw new Error('aba');
    expect(r.vendas.map((v) => v.chave)).toEqual(['2787321', '2787317']);
    expect(r.vendas.every((v) => v.pokemonId === null || /^\d+$/.test(v.pokemonId))).toBe(true);
    expect(r.invalidos).toBe(2);
    const v = structuredClone(vitrine);
    (v.linhas[1] as { preco: unknown }).preco = 'muito';
    (v.linhas[2] as { moeda: string }).moeda = 'orb';
    const rv = lerRespostaMercado(v, AGORA, undefined);
    if (rv?.aba !== 'vitrine') throw new Error('aba');
    expect(rv.anuncios).toHaveLength(1);
    expect(rv.invalidos).toBe(2);
  });

  it('marca o anúncio do próprio jogador sem guardar nick', () => {
    const r = lerRespostaMercado(vitrine, AGORA, 'jogador2');
    if (r?.aba !== 'vitrine') throw new Error('aba');
    expect(r.anuncios.map((a) => a.meu)).toEqual([false, false, true]);
    const h = lerRespostaMercado(historico, AGORA, 'jogador2');
    const texto = JSON.stringify([r, h]);
    for (const nick of NICKS) expect(texto).not.toContain(nick);
  });

  it('campos ausentes viram null, não zero', () => {
    const h = structuredClone(historico);
    const ficha = h.linhas[0]!.ficha as Record<string, unknown>;
    delete ficha.ivTotal;
    delete ficha.ivs;
    delete ficha.nota;
    delete ficha.refinoTotal;
    delete ficha.quality;
    const r = lerRespostaMercado(h, AGORA, undefined);
    if (r?.aba !== 'historicoGlobal') throw new Error('aba');
    expect(r.vendas[0]).toMatchObject({ ivTotal: null, nota: null, refino: null, qualidade: null });
  });

  it('soma os IVs quando não vem o total', () => {
    const h = structuredClone(historico);
    delete (h.linhas[0]!.ficha as Record<string, unknown>).ivTotal;
    const r = lerRespostaMercado(h, AGORA, undefined);
    if (r?.aba !== 'historicoGlobal') throw new Error('aba');
    expect(r.vendas[0]?.ivTotal).toBe(123);
  });

  it('outras abas devolvem null', () => {
    expect(lerRespostaMercado({ t: 'market', aba: 'especies', linhas: [] }, AGORA, undefined)).toBe(
      null,
    );
    expect(lerRespostaMercado({ t: 'market', aba: 'meus', linhas: [] }, AGORA, undefined)).toBe(
      null,
    );
    expect(lerRespostaMercado({ t: 'estado' }, AGORA, undefined)).toBe(null);
    expect(lerRespostaMercado(null, AGORA, undefined)).toBe(null);
  });

  it('resposta sem linhas vira lista vazia', () => {
    const r = lerRespostaMercado({ t: 'market', aba: 'vitrine', pagina: 3 }, AGORA, undefined);
    expect(r).toMatchObject({ aba: 'vitrine', pagina: 3, totalPaginas: null, anuncios: [] });
  });
});
