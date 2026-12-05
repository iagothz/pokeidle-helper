import { afterEach, describe, expect, it } from 'vitest';
import {
  AVISO_SEM_NICK,
  INTERVALO_RECALCULO_MS,
  ServicoMercado,
} from '../../src/content/servicoMercado';
import { INTERVALO_MIN_MS, VarreduraMercado } from '../../src/content/varreduraMercado';
import { abrirBanco, type Banco } from '../../src/persistence/banco';
import { RepositorioMercado } from '../../src/persistence/repositorioMercado';
import type { Comando } from '../../src/shared/comandos';
import { DestinoMemoria, GerenciadorLog } from '../../src/shared/logger';
import { PREFERENCIAS_MERCADO_PADRAO } from '../../src/shared/preferenciasMercado';

const DIA = 86_400_000;

let contador = 0;
const abertos: Banco[] = [];
afterEach(() => abertos.splice(0).forEach((b) => b.close()));

const ficha = (extra: Record<string, unknown> = {}) => ({
  speciesId: 212,
  nome: 'Scizor',
  level: 300,
  nota: 3.7,
  ivTotal: 120,
  quality: 1,
  shiny: false,
  potencia: 2,
  refinoTotal: 0,
  caughtBy: 'jogadorX',
  ...extra,
});
const linhaAnuncio = (id: number, preco: number) => ({
  id,
  tipo: 'pokemon',
  moeda: 'gold',
  preco,
  qtd: 1,
  compravelEm: 0,
  vendedor: 'jogadorV',
  ficha: ficha(),
});
const vitrine = (pagina: number, linhas: unknown[]) => ({
  t: 'market',
  aba: 'vitrine',
  total: linhas.length,
  pagina,
  porPagina: 24,
  linhas,
});
const linhaVenda = (id: number, bruto: number, em: number, f = ficha()) => ({
  id,
  tipo: 'pokemon',
  moeda: 'gold',
  bruto,
  em,
  vendedor: 'jogadorY',
  comprador: 'jogadorZ',
  ficha: f,
});
const historico = (seq: number, linhas: unknown[]) => ({
  t: 'market',
  aba: 'historicoGlobal',
  pagina: 0,
  porPagina: 30,
  temMais: false,
  seq,
  linhas,
});

async function montar(nick: string | null = 'jogadorX') {
  const banco = await abrirBanco(`servico-mercado-${contador++}`);
  abertos.push(banco);
  const memoria = new DestinoMemoria();
  const gerenciador = new GerenciadorLog('DEBUG');
  gerenciador.adicionarDestino(memoria);
  const log = gerenciador.logger('mercado');
  const relogio = { agora: 100 * DIA };
  const enviados: Comando[] = [];
  const prefs = { atual: PREFERENCIAS_MERCADO_PADRAO };
  const varredura = new VarreduraMercado({
    enviar: (c) => {
      enviados.push(c);
      return true;
    },
    agora: () => relogio.agora,
    prefs: () => prefs.atual,
    pausada: () => false,
    log,
  });
  const repo = new RepositorioMercado(banco);
  const servico = new ServicoMercado({
    repo,
    varredura,
    nick: () => nick ?? undefined,
    agora: () => relogio.agora,
    prefs: () => prefs.atual,
    log,
  });
  await servico.carregar();
  const avancar = async (ms: number) => {
    relogio.agora += ms;
    await servico.tique();
  };
  const assentar = () => avancar(INTERVALO_RECALCULO_MS);
  return { banco, memoria, relogio, enviados, repo, servico, varredura, avancar, assentar, prefs };
}

const ultimoSeq = (enviados: Comando[]) => {
  const c = enviados.at(-1);
  return c?.t === 'market.historicoGlobal' ? c.seq : -1;
};

describe('ServicoMercado', () => {
  it('respostas que o jogo pede sozinho também são gravadas', async () => {
    const { servico, repo, relogio, assentar } = await montar();
    await servico.receber(vitrine(3, [linhaAnuncio(1, 10e6), linhaAnuncio(2, 11e6)]));
    await servico.receber(historico(77, [linhaVenda(9, 50e6, relogio.agora - DIA)]));
    await assentar();
    expect((await repo.anunciosAtivos()).map((a) => a.id).sort()).toEqual(['1', '2']);
    expect((await repo.vendasDesde(0)).map((v) => v.chave)).toEqual(['9']);
    expect(servico.modelo.totais).toEqual({ anunciosAtivos: 2, vendas: 1 });
  });

  it('varredura completa grava, fecha a varredura e recalcula as oportunidades', async () => {
    const { servico, enviados, relogio, avancar } = await montar();
    let avisos = 0;
    servico.assinar(() => avisos++);
    expect(servico.varrer()).toBe(true);
    expect(enviados).toHaveLength(1);
    await servico.receber(vitrine(0, [linhaAnuncio(1, 40e6), linhaAnuncio(2, 98e6)]));
    await avancar(INTERVALO_MIN_MS);
    expect(enviados.at(-1)).toMatchObject({ t: 'market.historicoGlobal', busca: 'Scizor' });
    const vendas = [1, 2, 3].map((i) => linhaVenda(100 + i, 100e6, relogio.agora - i * 1000));
    await servico.receber(historico(ultimoSeq(enviados), vendas));
    await avancar(0);
    const m = servico.modelo;
    expect(m.progresso).toMatchObject({ fase: 'parada', motivoFim: 'concluída' });
    expect(m.ultimaVarreduraEm).toBe(relogio.agora);
    expect(m.oportunidades.map((o) => o.anuncio.id)).toEqual(['1']);
    expect(m.oportunidades[0]).toMatchObject({
      margem: 44_900_000,
      preco: { valor: 100e6, fonte: 'vendas-estrito', amostras: 3 },
    });
    expect(m.aviso).toBe(null);
    expect(avisos).toBeGreaterThan(0);
  });

  it('anúncio que falta em duas varreduras seguidas aparece nos sumidos', async () => {
    const { servico, avancar } = await montar();
    await servico.receber(vitrine(5, [linhaAnuncio(7, 5e6)]));
    for (let i = 0; i < 2; i++) {
      servico.varrer();
      await servico.receber(vitrine(0, [linhaAnuncio(8, 9e6)]));
      await avancar(INTERVALO_MIN_MS);
      servico.parar();
      await avancar(0);
    }
    expect(servico.modelo.sumidos.map((a) => a.id)).toEqual(['7']);
  });

  it('avisa quando a tabela de preços não traz refino ou IV', async () => {
    const { servico, relogio, assentar } = await montar();
    const semRefinoIv = ficha({ refinoTotal: undefined, ivTotal: undefined });
    const vendas = [1, 2, 3].map((i) => linhaVenda(i, 100e6, relogio.agora - DIA, semRefinoIv));
    await servico.receber(historico(1, vendas));
    await servico.receber(vitrine(0, [linhaAnuncio(50, 40e6)]));
    await assentar();
    expect(servico.modelo.oportunidades[0]?.preco.semCriterios).toEqual(['refino', 'iv']);
    expect(servico.modelo.aviso).toMatch(/refino.*IV/);
  });

  it('log de varredura não contém nick', async () => {
    const { servico, enviados, memoria, relogio, avancar } = await montar();
    servico.varrer();
    await servico.receber(vitrine(0, [linhaAnuncio(1, 40e6)]));
    await avancar(INTERVALO_MIN_MS);
    await servico.receber(
      historico(ultimoSeq(enviados), [linhaVenda(3, 1e6, relogio.agora - DIA)]),
    );
    await avancar(0);
    expect(memoria.entradas.length).toBeGreaterThan(2);
    expect(JSON.stringify(memoria.entradas)).not.toMatch(/jogador/);
  });

  it('falha do banco vira aviso e log de erro, sem derrubar a varredura', async () => {
    const { servico, banco, memoria, varredura } = await montar();
    servico.varrer();
    banco.close();
    await servico.receber(vitrine(0, [linhaAnuncio(1, 40e6)]));
    expect(servico.modelo.aviso).toMatch(/banco/i);
    expect(memoria.entradas.some((e) => e.nivel === 'ERROR')).toBe(true);
    expect(varredura.progresso).toMatchObject({ fase: 'vendas', paginasLidas: 1 });
  });
});

describe('ServicoMercado: pendências da revisão', () => {
  it('a venda é lida com o id do pokémon', async () => {
    const { servico, repo, relogio } = await montar();
    await servico.receber(historico(5, [linhaVenda(1, 1e6, relogio.agora, ficha({ id: 4242 }))]));
    expect((await repo.vendasDesde(0))[0]?.pokemonId).toBe('4242');
  });

  it('progresso da varredura conta só vendas novas', async () => {
    const { servico, enviados, relogio, avancar } = await montar();
    await servico.receber(historico(5, [linhaVenda(1, 1e6, relogio.agora - DIA)]));
    servico.varrer();
    await servico.receber(vitrine(0, [linhaAnuncio(1, 40e6), linhaAnuncio(2, 41e6)]));
    await avancar(INTERVALO_MIN_MS);
    await servico.receber(
      historico(ultimoSeq(enviados), [
        linhaVenda(1, 1e6, relogio.agora - DIA),
        linhaVenda(2, 1e6, relogio.agora - DIA),
      ]),
    );
    expect(servico.modelo.progresso.vendas).toBe(1);
  });

  it('sem o nick do jogador não varre nem grava anúncios, para não listar anúncio seu', async () => {
    const { servico, repo, enviados } = await montar(null);
    expect(servico.varrer()).toBe(false);
    expect(enviados).toHaveLength(0);
    expect(servico.modelo.aviso).toBe(AVISO_SEM_NICK);
    await servico.receber(vitrine(3, [linhaAnuncio(1, 10e6)]));
    expect(await repo.anunciosAtivos()).toEqual([]);
  });

  it('anúncio visto pelo RMT durante a varredura não ganha falta', async () => {
    const { servico, repo, avancar } = await montar();
    await servico.receber(vitrine(5, [linhaAnuncio(7, 5e6)]));
    servico.varrer();
    await servico.receber(vitrine(0, [linhaAnuncio(8, 9e6)]));
    await servico.receber(vitrine(5, [linhaAnuncio(7, 5e6)]));
    await avancar(INTERVALO_MIN_MS);
    servico.parar();
    await avancar(0);
    const sete = (await repo.anunciosAtivos()).find((a) => a.id === '7');
    expect(sete?.faltas).toBe(0);
  });

  it('respostas avulsas seguidas recalculam uma vez só, no tique', async () => {
    const { servico, repo, avancar } = await montar();
    let leituras = 0;
    const original = repo.anunciosAtivos.bind(repo);
    repo.anunciosAtivos = (f) => {
      leituras++;
      return original(f);
    };
    for (let i = 0; i < 5; i++) await servico.receber(vitrine(i, [linhaAnuncio(i, 10e6)]));
    expect(leituras).toBe(0);
    await avancar(INTERVALO_RECALCULO_MS);
    await avancar(1);
    expect(leituras).toBe(1);
    expect(servico.modelo.totais.anunciosAtivos).toBe(5);
  });
});

describe('ServicoMercado: correções da revisão', () => {
  it('anúncio visto antes do início da última varredura e não revisto não é oportunidade', async () => {
    const { servico, enviados, relogio, avancar, assentar } = await montar();
    const vendas = [1, 2, 3].map((i) => linhaVenda(200 + i, 100e6, relogio.agora - i * 1000));
    await servico.receber(historico(1, vendas));
    await servico.receber(vitrine(9, [linhaAnuncio(5, 40e6)]));
    await assentar();
    expect(servico.modelo.oportunidades.map((o) => o.anuncio.id)).toEqual(['5']);
    relogio.agora += 2 * DIA;
    servico.varrer();
    await servico.receber(vitrine(0, [linhaAnuncio(6, 40e6)]));
    await avancar(INTERVALO_MIN_MS);
    servico.parar();
    await avancar(0);
    const novas = [1, 2, 3].map((i) => linhaVenda(300 + i, 100e6, relogio.agora - i * 1000));
    await servico.receber(historico(ultimoSeq(enviados) + 100, novas));
    await assentar();
    expect(servico.modelo.oportunidades.map((o) => o.anuncio.id)).toEqual(['6']);
  });

  it('o início da última varredura fica gravado no banco', async () => {
    const a = await montar();
    a.servico.varrer();
    await a.servico.receber(vitrine(0, [linhaAnuncio(1, 40e6)]));
    await a.avancar(INTERVALO_MIN_MS);
    expect(await a.repo.inicioUltimaVarredura()).toBe(a.relogio.agora - INTERVALO_MIN_MS);
  });

  it('mudar as preferências recalcula as oportunidades', async () => {
    const { servico, relogio, prefs, assentar } = await montar();
    const vendas = [1, 2, 3].map((i) => linhaVenda(i, 100e6, relogio.agora - DIA));
    await servico.receber(historico(1, vendas));
    await servico.receber(vitrine(0, [linhaAnuncio(1, 60e6)]));
    await assentar();
    expect(servico.modelo.oportunidades).toHaveLength(1);
    prefs.atual = { ...prefs.atual, margemMinimaPct: 50 };
    await servico.aoMudarPreferencias();
    expect(servico.modelo.oportunidades).toHaveLength(0);
  });

  it('recusa de comando do Mercado chega à varredura como pausa', async () => {
    const { servico, varredura } = await montar();
    servico.varrer();
    servico.aoResultadoComando({
      id: 1,
      t: 'market.listar',
      enviado: false,
      motivo: 'sem-conexao',
    });
    expect(varredura.progresso.pausada).toBe(true);
  });
});
