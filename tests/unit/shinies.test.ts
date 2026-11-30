import { describe, expect, it } from 'vitest';
import { lerShinyDex, shiniesDasSessoes, shiniesNuncaCapturados } from '../../src/analysis/shinies';

const sessao = (id: string, fim: number, shiniesVistos: number, shinies: number) => ({
  id,
  inicio: fim - 1000,
  fim,
  huntSlug: id,
  huntNome: id.toUpperCase(),
  shiniesVistos,
  shinies,
});

describe('shinies das sessões', () => {
  it('lista só as sessões com shiny, da mais recente para a mais antiga', () => {
    const r = shiniesDasSessoes([
      sessao('a', 10, 0, 0),
      sessao('b', 20, 3, 1),
      sessao('c', 30, 2, 0),
    ]);
    expect(r.map((s) => s.sessaoId)).toEqual(['c', 'b']);
    expect(r[0]).toMatchObject({ escapou: true, lancamentos: 2, capturados: 0, huntNome: 'C' });
    expect(r[1]?.escapou).toBe(false);
  });
});

describe('shinies na pokédex', () => {
  it('lê vistos e capturados e acha os nunca capturados', () => {
    const dex = lerShinyDex({
      '74': { c: 3, sv: 2, sc: 0 },
      '16': { c: 1, sv: 1, sc: 1 },
      '19': { c: 1 },
      x: { sv: 9 },
      '20': null,
    });
    expect(dex).toEqual([
      { speciesId: 16, vistos: 1, capturados: 1 },
      { speciesId: 74, vistos: 2, capturados: 0 },
    ]);
    expect(shiniesNuncaCapturados(dex).map((d) => d.speciesId)).toEqual([74]);
    expect(lerShinyDex(null)).toEqual([]);
  });
});
