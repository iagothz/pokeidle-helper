import { afterEach, describe, expect, it } from 'vitest';
import { abrirBanco, type Banco } from '../../src/persistence/banco';
import { RepositorioMercado } from '../../src/persistence/repositorioMercado';
import type { AnuncioMercado, FichaMercado, VendaMercado } from '../../src/domain/mercado';

const DIA = 86_400_000;
const AGORA = 200 * DIA;

let contador = 0;
const abertos: Banco[] = [];
async function repo() {
  const b = await abrirBanco(`mercado-${contador++}`);
  abertos.push(b);
  return new RepositorioMercado(b);
}
afterEach(() => abertos.splice(0).forEach((b) => b.close()));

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
const anuncio = (id: string, preco: number, vistoEm = AGORA): AnuncioMercado => ({
  ...ficha,
  id,
  preco,
  moeda: 'ouro',
  qtd: 1,
  retidoAte: null,
  expiraEm: null,
  meu: false,
  vistoEm,
});
const venda = (chave: string, em: number): VendaMercado => ({
  pokemonId: null,
  ...ficha,
  chave,
  preco: 1e6,
  moeda: 'ouro',
  em,
});
const SEM_FAIXA = { min: null, max: null };

describe('RepositorioMercado', () => {
  it('gravar anúncio de novo atualiza preço e ultimaVez e zera faltas', async () => {
    const r = await repo();
    await r.gravarAnuncios([anuncio('a', 10e6, AGORA)]);
    await r.fecharVarredura(new Set(), SEM_FAIXA, 20e6, AGORA + 1);
    await r.gravarAnuncios([anuncio('a', 12e6, AGORA + 5)]);
    expect(await r.anunciosAtivos()).toEqual([
      {
        ...anuncio('a', 12e6, AGORA + 5),
        primeiraVez: AGORA,
        ultimaVez: AGORA + 5,
        faltas: 0,
        primeiraFaltaEm: null,
        sumiuEm: null,
      },
    ]);
  });

  it('gravarVendas deduplica pela chave e devolve quantas eram novas', async () => {
    const r = await repo();
    expect(await r.gravarVendas([venda('x', AGORA), venda('y', AGORA)])).toBe(2);
    expect(await r.gravarVendas([venda('y', AGORA), venda('z', AGORA - DIA)])).toBe(1);
    expect((await r.vendasDesde(AGORA - DIA)).map((v) => v.chave).sort()).toEqual(['x', 'y', 'z']);
    expect((await r.vendasDesde(AGORA)).map((v) => v.chave).sort()).toEqual(['x', 'y']);
  });

  it('fecharVarredura: falta uma vez não marca; falta duas seguidas marca sumiuEm com o instante da primeira falta', async () => {
    const r = await repo();
    await r.gravarAnuncios([anuncio('a', 10e6), anuncio('b', 11e6)]);
    expect(await r.fecharVarredura(new Set(['b']), SEM_FAIXA, 20e6, AGORA + 10)).toBe(0);
    expect((await r.anunciosAtivos()).map((a) => a.id).sort()).toEqual(['a', 'b']);
    expect(await r.fecharVarredura(new Set(['b']), SEM_FAIXA, 20e6, AGORA + 20)).toBe(1);
    expect((await r.anunciosAtivos()).map((a) => a.id)).toEqual(['b']);
    expect(await r.sumidosDesde(AGORA)).toMatchObject([{ id: 'a', sumiuEm: AGORA + 10 }]);
    expect(await r.sumidosDesde(AGORA + 11)).toEqual([]);
  });

  it('reaparecer depois de uma falta zera a contagem', async () => {
    const r = await repo();
    await r.gravarAnuncios([anuncio('a', 10e6)]);
    await r.fecharVarredura(new Set(), SEM_FAIXA, 20e6, AGORA + 10);
    await r.gravarAnuncios([anuncio('a', 10e6, AGORA + 15)]);
    await r.fecharVarredura(new Set(['a']), SEM_FAIXA, 20e6, AGORA + 20);
    expect(await r.fecharVarredura(new Set(), SEM_FAIXA, 20e6, AGORA + 30)).toBe(0);
    expect(await r.anunciosAtivos()).toMatchObject([{ id: 'a', faltas: 1, sumiuEm: null }]);
  });

  it('fecharVarredura não julga anúncio acima do tetoLido nem fora da faixa', async () => {
    const r = await repo();
    await r.gravarAnuncios([anuncio('caro', 30e6), anuncio('barato', 1e6), anuncio('meio', 5e6)]);
    const faixa = { min: 2e6, max: 50e6 };
    await r.fecharVarredura(new Set(), faixa, 20e6, AGORA + 10);
    expect(await r.fecharVarredura(new Set(), faixa, 20e6, AGORA + 20)).toBe(1);
    expect((await r.sumidosDesde(0)).map((a) => a.id)).toEqual(['meio']);
    expect((await r.anunciosAtivos()).map((a) => a.id).sort()).toEqual(['barato', 'caro']);
  });

  it('podar remove anúncios com ultimaVez > 30 dias e vendas com em > 60 dias', async () => {
    const r = await repo();
    await r.gravarAnuncios([anuncio('velho', 1e6, AGORA - 31 * DIA), anuncio('novo', 1e6)]);
    await r.gravarVendas([venda('velha', AGORA - 61 * DIA), venda('nova', AGORA - 59 * DIA)]);
    await r.podar(AGORA);
    expect((await r.anunciosAtivos()).map((a) => a.id)).toEqual(['novo']);
    expect((await r.vendasDesde(0)).map((v) => v.chave)).toEqual(['nova']);
  });
});

describe('RepositorioMercado: ativos de verdade', () => {
  it('anunciosAtivos com filtro exige visto desde o início da última varredura e não vencido', async () => {
    const r = await repo();
    await r.gravarAnuncios([
      anuncio('antigo', 1e6, AGORA - 2 * DIA),
      anuncio('recente', 1e6, AGORA),
      { ...anuncio('vencido', 1e6, AGORA), expiraEm: AGORA - 1 },
      { ...anuncio('valido', 1e6, AGORA), expiraEm: AGORA + DIA },
    ]);
    const ids = (await r.anunciosAtivos({ desde: AGORA - DIA, agora: AGORA })).map((a) => a.id);
    expect(ids.sort()).toEqual(['recente', 'valido']);
  });

  it('guarda o início da última varredura', async () => {
    const r = await repo();
    expect(await r.inicioUltimaVarredura()).toBe(null);
    await r.gravarInicioVarredura(AGORA);
    expect(await r.inicioUltimaVarredura()).toBe(AGORA);
  });
});
