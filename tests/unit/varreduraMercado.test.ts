import { describe, expect, it } from 'vitest';
import {
  ESPERA_AVULSA_MS,
  INTERVALO_MIN_MS,
  PAGINAS_VENDAS_POR_ESPECIE,
  SEQ_INICIAL,
  TEMPO_LIMITE_MS,
  VarreduraMercado,
} from '../../src/content/varreduraMercado';
import type { AnuncioMercado, RespostaMercado, VendaMercado } from '../../src/domain/mercado';
import type { Comando } from '../../src/shared/comandos';
import { esquemaComando } from '../../src/shared/comandos';
import { GerenciadorLog } from '../../src/shared/logger';
import {
  PREFERENCIAS_MERCADO_PADRAO,
  type PreferenciasMercado,
} from '../../src/shared/preferenciasMercado';
import pedidos from '../fixtures/mercado-pedidos.json';

function montar(prefs: Partial<PreferenciasMercado> = {}) {
  const enviados: Comando[] = [];
  const estado = { agora: 1_000_000, pausada: false, aceitar: true };
  const v = new VarreduraMercado({
    enviar: (c) => {
      if (!estado.aceitar) return false;
      expect(esquemaComando.safeParse(c).success).toBe(true);
      enviados.push(c);
      return true;
    },
    agora: () => estado.agora,
    prefs: () => ({ ...PREFERENCIAS_MERCADO_PADRAO, ...prefs }),
    pausada: () => estado.pausada,
    log: new GerenciadorLog().logger('teste'),
  });
  const avancar = (ms: number) => {
    estado.agora += ms;
    return v.tique();
  };
  return { v, enviados, estado, avancar };
}

let seq = 0;
const anuncio = (preco: number, especieId = 212, nome = 'Scizor'): AnuncioMercado => ({
  especieId,
  nome,
  forma: '',
  nivel: 100,
  nota: 4,
  ivTotal: 100,
  qualidade: 1,
  shiny: false,
  p5: false,
  refino: 0,
  lendario: false,
  mitico: false,
  id: `a${++seq}`,
  preco,
  moeda: 'ouro',
  qtd: 1,
  retidoAte: null,
  expiraEm: null,
  meu: false,
  vistoEm: 0,
});
const vitrine = (
  pagina: number,
  anuncios: AnuncioMercado[],
  totalPaginas: number | null = 10,
  extra: Partial<Extract<RespostaMercado, { aba: 'vitrine' }>> = {},
): RespostaMercado => ({
  aba: 'vitrine',
  pagina,
  totalPaginas,
  anuncios,
  invalidos: 0,
  linhas: anuncios.length,
  ordem: 'baratos',
  ...extra,
});
const precos = (seqR: number | null, vendas: VendaMercado[] = []): RespostaMercado => ({
  aba: 'historicoGlobal',
  pagina: 0,
  temMais: true,
  seq: seqR,
  vendas,
  invalidos: 0,
});
const venda = (nome: string): VendaMercado => ({
  especieId: nome === 'Mew' ? 151 : nome === 'Mewtwo' ? 150 : 212,
  nome,
  forma: '',
  nivel: 100,
  nota: 4,
  ivTotal: 100,
  qualidade: 1,
  shiny: false,
  p5: false,
  refino: 0,
  lendario: false,
  mitico: false,
  chave: `v${++seq}`,
  pokemonId: null,
  preco: 1e6,
  moeda: 'ouro',
  em: 1,
});
const ultimo = (enviados: Comando[]) => enviados.at(-1);
const seqDe = (c: Comando | undefined) => (c?.t === 'market.historicoGlobal' ? c.seq : -1);

describe('VarreduraMercado', () => {
  it('iniciar pede a página 0 dos anúncios na forma do jogo; um segundo iniciar é ignorado', () => {
    const { v, enviados } = montar({ precoMin: 1_000_000, precoMax: 50_000_000 });
    expect(v.iniciar()).toBe(true);
    expect(v.iniciar()).toBe(false);
    expect(enviados).toEqual([
      { ...pedidos.listar, pagina: 0, precoMin: '1000000', precoMax: '50000000' },
    ]);
    expect(v.progresso).toMatchObject({ fase: 'anuncios', pagina: 0, motivoFim: null });
  });

  it('só pede a próxima página depois da resposta e nunca antes de 1,5 s', () => {
    const { v, enviados, avancar } = montar();
    v.iniciar();
    avancar(5_000);
    expect(enviados).toHaveLength(1);
    expect(v.aoResposta(vitrine(0, [anuncio(1e6)]))).toBe('da-varredura');
    avancar(0);
    expect(enviados).toHaveLength(2);
    expect(ultimo(enviados)).toMatchObject({ t: 'market.listar', pagina: 1 });
    v.aoResposta(vitrine(1, [anuncio(2e6)]));
    avancar(INTERVALO_MIN_MS - 1);
    expect(enviados).toHaveLength(2);
    avancar(1);
    expect(ultimo(enviados)).toMatchObject({ pagina: 2 });
  });

  it('preço máximo no teto de 15 dígitos ainda vira um pedido válido', () => {
    const { v, enviados } = montar({ precoMax: 999_999_999_999_999 });
    v.iniciar();
    expect(enviados[0]).toMatchObject({ precoMax: '999999999999999' });
  });

  it('anúncios param na última página, em paginasMax ou ao passar de precoMax; tique devolve vistos e tetoLido uma única vez', () => {
    const a = montar();
    a.v.iniciar();
    const lidos = [anuncio(1e6), anuncio(3e6)];
    a.v.aoResposta(vitrine(0, lidos, 1));
    const r = a.avancar(0);
    expect(r).toEqual({ vistos: new Set(lidos.map((x) => x.id)), tetoLido: 3e6, completa: true });
    expect(a.avancar(INTERVALO_MIN_MS)).toBe(null);
    expect(a.v.progresso.fase).toBe('vendas');

    const b = montar({ paginasMax: 2 });
    b.v.iniciar();
    b.v.aoResposta(vitrine(0, [anuncio(1e6)]));
    b.avancar(INTERVALO_MIN_MS);
    b.v.aoResposta(vitrine(1, [anuncio(2e6)]));
    expect(b.avancar(INTERVALO_MIN_MS)).toMatchObject({ tetoLido: 2e6, completa: false });

    const c = montar({ precoMax: 5e6 });
    c.v.iniciar();
    c.v.aoResposta(vitrine(0, [anuncio(4e6), anuncio(6e6)]));
    expect(c.avancar(0)).toMatchObject({ tetoLido: 6e6, completa: false });
    expect(c.v.progresso.fase).toBe('vendas');
  });

  it('vendas: um pedido por espécie com busca, priorizando as espécies com mais anúncios; termina na última', () => {
    const { v, enviados, avancar } = montar({ paginasMax: 2 });
    v.iniciar();
    v.aoResposta(
      vitrine(0, [anuncio(1e6, 1, 'Bulbasaur'), anuncio(2e6, 212), anuncio(3e6, 212)], 2),
    );
    avancar(INTERVALO_MIN_MS);
    v.aoResposta(vitrine(1, [anuncio(4e6, 7, 'Squirtle'), anuncio(5e6, 7, 'Squirtle')], 2));
    avancar(INTERVALO_MIN_MS);
    const pedido = ultimo(enviados);
    expect(pedido).toMatchObject({
      ...pedidos.historico,
      pagina: 0,
      seq: expect.any(Number),
      busca: 'Scizor',
    });
    expect(v.aoResposta(precos(seqDe(pedido)))).toBe('da-varredura');
    avancar(INTERVALO_MIN_MS);
    expect(ultimo(enviados)).toMatchObject({ t: 'market.historicoGlobal', busca: 'Squirtle' });
    v.aoResposta(precos(seqDe(ultimo(enviados))));
    avancar(INTERVALO_MIN_MS);
    expect(enviados).toHaveLength(4);
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'concluída' });
  });

  it('seq da varredura fica longe do seq do jogo, e a tabela que o jogo pede sozinha é avulsa', () => {
    const { v, enviados, avancar } = montar({ paginasMax: 1 });
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6)], 1));
    avancar(INTERVALO_MIN_MS);
    const s = seqDe(ultimo(enviados));
    expect(s).toBeGreaterThanOrEqual(SEQ_INICIAL);
    expect(v.aoResposta(precos(1))).toBe('avulsa');
    avancar(ESPERA_AVULSA_MS);
    expect(seqDe(ultimo(enviados))).toBe(s + 1);
    expect(v.aoResposta(precos(s + 1))).toBe('da-varredura');
  });

  it('progresso conta só as vendas novas que o serviço informa', () => {
    const { v, enviados, avancar } = montar({ paginasMax: 1 });
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6), anuncio(2e6, 7, 'Squirtle')], 1));
    avancar(INTERVALO_MIN_MS);
    v.aoResposta(precos(seqDe(ultimo(enviados)), [venda('Scizor'), venda('Scizor')]));
    expect(v.progresso.vendas).toBe(0);
    v.registrarVendasNovas(1);
    expect(v.progresso.vendas).toBe(1);
  });

  it('busca que traz outras espécies (Mew → Mewtwo) pede mais páginas da mesma espécie, até o limite', () => {
    const { v, enviados, avancar } = montar({ paginasMax: 2 });
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6, 151, 'Mew'), anuncio(1e6, 151, 'Mew')], 1));
    avancar(INTERVALO_MIN_MS);
    const misturadas = [venda('Mew'), ...Array.from({ length: 29 }, () => venda('Mewtwo'))];
    for (let pagina = 0; pagina < PAGINAS_VENDAS_POR_ESPECIE; pagina++) {
      expect(ultimo(enviados)).toMatchObject({ busca: 'Mew', pagina });
      v.aoResposta(precos(seqDe(ultimo(enviados)), misturadas));
      avancar(INTERVALO_MIN_MS);
    }
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'concluída' });
  });

  it('página só da espécie buscada não pede a próxima', () => {
    const { v, enviados, avancar } = montar({ paginasMax: 2 });
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6, 151, 'Mew')], 1));
    avancar(INTERVALO_MIN_MS);
    v.aoResposta(
      precos(
        seqDe(ultimo(enviados)),
        Array.from({ length: 30 }, () => venda('Mew')),
      ),
    );
    avancar(INTERVALO_MIN_MS);
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'concluída' });
  });

  it('resposta de outra página é avulsa: espera 3 s e repete a página atual', () => {
    const { v, enviados, avancar } = montar();
    v.iniciar();
    expect(v.aoResposta(vitrine(4, [anuncio(1e6)]))).toBe('avulsa');
    expect(v.aoResposta(precos(999))).toBe('avulsa');
    avancar(ESPERA_AVULSA_MS - 1);
    expect(enviados).toHaveLength(1);
    avancar(1);
    expect(enviados).toHaveLength(2);
    expect(ultimo(enviados)).toMatchObject({ t: 'market.listar', pagina: 0 });
  });

  it('tempo limite de 8 s repete; o segundo seguido encerra com motivoFim', () => {
    const { v, enviados, avancar } = montar();
    v.iniciar();
    avancar(TEMPO_LIMITE_MS);
    expect(enviados).toHaveLength(2);
    expect(ultimo(enviados)).toMatchObject({ pagina: 0 });
    avancar(TEMPO_LIMITE_MS);
    expect(enviados).toHaveLength(2);
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'tempo limite' });
    expect(v.iniciar()).toBe(true);
  });

  it('pausada (Torre ou WebSocket fechado) não envia nem conta tempo limite, e retoma da mesma página', () => {
    const { v, enviados, estado, avancar } = montar();
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6)]));
    estado.pausada = true;
    avancar(INTERVALO_MIN_MS);
    avancar(TEMPO_LIMITE_MS * 3);
    expect(enviados).toHaveLength(1);
    expect(v.progresso).toMatchObject({ fase: 'anuncios', pausada: true });
    estado.pausada = false;
    avancar(0);
    expect(enviados).toHaveLength(2);
    expect(ultimo(enviados)).toMatchObject({ pagina: 1 });
    expect(v.progresso.pausada).toBe(false);
  });

  it('enviar recusado conta como tempo limite', () => {
    const { v, estado, avancar } = montar();
    estado.aceitar = false;
    expect(v.iniciar()).toBe(true);
    avancar(INTERVALO_MIN_MS);
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'tempo limite' });
  });

  it('parar encerra sem devolver resultado', () => {
    const { v, avancar } = montar();
    v.iniciar();
    v.aoResposta(vitrine(0, [anuncio(1e6)], 1));
    v.parar();
    expect(avancar(0)).toBe(null);
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'parada' });
  });
});

describe('VarreduraMercado: correções da revisão', () => {
  it('recusa sem-conexao ou limite pausa sem contar tempo limite e repete a mesma página', () => {
    const { v, enviados, avancar } = montar();
    v.iniciar();
    v.aoRecusa('market.listar', 'sem-conexao');
    expect(v.progresso.pausada).toBe(true);
    avancar(TEMPO_LIMITE_MS);
    v.aoRecusa('market.listar', 'sem-conexao');
    avancar(TEMPO_LIMITE_MS);
    v.aoRecusa('market.listar', 'limite');
    avancar(TEMPO_LIMITE_MS);
    expect(v.progresso.fase).toBe('anuncios');
    expect(enviados.every((c) => c.t === 'market.listar' && c.pagina === 0)).toBe(true);
    expect(enviados.length).toBeGreaterThan(1);
  });

  it('recusa de outro tipo de comando não afeta a varredura; invalido conta tempo limite', () => {
    const { v } = montar();
    v.iniciar();
    v.aoRecusa('shop.buy', 'sem-conexao');
    expect(v.progresso.pausada).toBe(false);
    v.aoRecusa('market.listar', 'invalido');
    v.aoRecusa('market.listar', 'invalido');
    expect(v.progresso).toMatchObject({ fase: 'parada', motivoFim: 'tempo limite' });
  });

  it('página com todas as linhas inválidas ou em outra ordem não encerra a fase como última', () => {
    const { v, enviados, avancar } = montar();
    v.iniciar();
    expect(v.aoResposta(vitrine(0, [], 1, { linhas: 24, invalidos: 24 }))).toBe('avulsa');
    expect(v.aoResposta(vitrine(0, [anuncio(1e6)], 1, { ordem: 'caros' }))).toBe('avulsa');
    expect(avancar(ESPERA_AVULSA_MS)).toBe(null);
    expect(v.progresso.fase).toBe('anuncios');
    expect(ultimo(enviados)).toMatchObject({ t: 'market.listar', pagina: 0 });
  });
});
