import { describe, expect, it } from 'vitest';
import { DIA_MS, efeitoNoAtivo, mudancaSazonal } from '../../src/analysis/diaSazonal';

const FIM = 10 * DIA_MS;
const INICIO = FIM - DIA_MS;
const sessao = (inicio: number, tipo?: string) => ({
  inicio,
  ...(tipo ? { sazonal: { tipo, escudo: false } } : {}),
});

describe('mudancaSazonal', () => {
  it('detecta a troca pelo tipo da última sessão do dia anterior', () => {
    const sessoes = [sessao(INICIO - 5000, 'GRASS'), sessao(INICIO - 1000, 'FIRE')];
    expect(mudancaSazonal(sessoes, 'STEEL', FIM)).toEqual({
      de: 'FIRE',
      para: 'STEEL',
      desde: INICIO,
    });
  });

  it('não avisa quando o tipo é o mesmo, sem sessões de ontem ou sem dia conhecido', () => {
    expect(mudancaSazonal([sessao(INICIO - 1000, 'STEEL')], 'STEEL', FIM)).toBeNull();
    expect(mudancaSazonal([sessao(INICIO - DIA_MS - 1, 'FIRE')], 'STEEL', FIM)).toBeNull();
    expect(mudancaSazonal([sessao(INICIO - 1000)], 'STEEL', FIM)).toBeNull();
    expect(mudancaSazonal([sessao(INICIO - 1000, 'FIRE')], null, FIM)).toBeNull();
    expect(mudancaSazonal([sessao(INICIO - 1000, 'FIRE')], 'STEEL', null)).toBeNull();
  });

  it('ignora sessões do próprio dia', () => {
    expect(mudancaSazonal([sessao(INICIO + 10, 'STEEL')], 'STEEL', FIM)).toBeNull();
  });
});

describe('efeitoNoAtivo', () => {
  const m = { de: 'FIRE', para: 'STEEL', desde: 0 };
  it('diz se o ativo perdeu ou ganhou o bônus do dia', () => {
    expect(efeitoNoAtivo(['FIRE', 'FLYING'], m)).toBe('perdeu');
    expect(efeitoNoAtivo(['STEEL'], m)).toBe('ganhou');
    expect(efeitoNoAtivo(['WATER'], m)).toBeNull();
    expect(efeitoNoAtivo(['FIRE', 'STEEL'], m)).toBeNull();
  });
});
