import { afterEach, describe, expect, it, vi } from 'vitest';
import { Aplicacao } from '../../src/content/aplicacao';
import { EstadoJogo } from '../../src/domain/estadoJogo';
import { CONFIG_PADRAO } from '../../src/shared/config';
import { baixarJson, montarInterface } from '../../src/ui/montar';
import { comSinal, curto, duracao, fracao, numero } from '../../src/ui/formatar';
import { novaSessao, type Sessao } from '../../src/domain/sessao';
import welcome from '../fixtures/welcome.json';
import { textoGanho } from '../../src/ui/Resumo';
import batalhas from '../fixtures/batalha-bellsprout.json';
import { catalogos } from '../helpers/catalogos';
import { logDeTeste } from '../helpers/log';
import { PREFERENCIAS_PADRAO, type PreferenciasUi } from '../../src/shared/preferencias';
import {
  PREFERENCIAS_AUTOMACAO_PADRAO,
  type PreferenciasAutomacao,
} from '../../src/shared/preferenciasAutomacao';
import type { ModeloAutomacao } from '../../src/content/automacao/servicoAutomacao';
import type { ModeloMercado } from '../../src/content/servicoMercado';
import type { RegistroAnuncio } from '../../src/persistence/repositorioMercado';
import {
  PREFERENCIAS_MERCADO_PADRAO,
  type PreferenciasMercado,
} from '../../src/shared/preferenciasMercado';

function automacaoFalsa(inicial: PreferenciasAutomacao = PREFERENCIAS_AUTOMACAO_PADRAO) {
  let prefs = inicial;
  const modelo: ModeloAutomacao = {
    ligada: inicial.ligada,
    vip: false,
    viagem: null,
    ultimaViagem: null,
    comandos: [],
    farm: null,
    topCatch: null,
  };
  return {
    preferencias: () => prefs,
    salvar: vi.fn((p: PreferenciasAutomacao) => {
      prefs = p;
    }),
    modelo: () => ({ ...modelo, ligada: prefs.ligada }),
    viajar: vi.fn(() => true),
    cancelarViagem: vi.fn(),
    itensCompraveis: () => [
      { kind: 'ball' as const, id: 1, nome: 'Poke Ball', preco: 100, estoque: 150 },
    ],
    pedirTopCatch: vi.fn(),
    pularHuntTopCatch: vi.fn(),
  };
}

const anuncioUi = (id: string, preco: number, extra: Partial<RegistroAnuncio> = {}) => ({
  especieId: 212,
  nome: 'Scizor',
  forma: '',
  nivel: 411,
  nota: 3.7,
  ivTotal: 120,
  qualidade: 1.8,
  shiny: false,
  p5: false,
  refino: 2,
  lendario: false,
  mitico: false,
  id,
  preco,
  moeda: 'ouro' as const,
  qtd: 1,
  retidoAte: null,
  expiraEm: null,
  meu: false,
  vistoEm: 0,
  primeiraVez: 0,
  ultimaVez: 0,
  faltas: 0,
  primeiraFaltaEm: null,
  sumiuEm: null,
  ...extra,
});

function mercadoFalso(parcial: Partial<ModeloMercado> = {}) {
  let prefs: PreferenciasMercado = PREFERENCIAS_MERCADO_PADRAO;
  let modelo: ModeloMercado = {
    progresso: {
      fase: 'parada',
      pagina: 0,
      paginasLidas: 0,
      anuncios: 0,
      vendas: 0,
      especies: 0,
      pausada: false,
      motivoFim: null,
    },
    oportunidades: [],
    sumidos: [],
    ultimaVarreduraEm: null,
    totais: { anunciosAtivos: 0, vendas: 0 },
    aviso: null,
    prefs,
    ...parcial,
  };
  const ouvintes = new Set<() => void>();
  return {
    definir(m: Partial<ModeloMercado>) {
      modelo = { ...modelo, ...m };
      ouvintes.forEach((f) => f());
    },
    modelo: () => ({ ...modelo, prefs }),
    assinar: (f: () => void) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    varrer: vi.fn(() => true),
    parar: vi.fn(),
    salvar: vi.fn((p: PreferenciasMercado) => {
      prefs = p;
    }),
  };
}

const esperar = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const relogio = { agora: 0 };
const env = (dados: unknown, recebidoEm: number) => {
  relogio.agora = recebidoEm;
  return {
    origem: 'pokeidle-helper' as const,
    v: 1 as const,
    tipo: 'mensagem' as const,
    recebidoEm,
    dados,
  };
};

function sessaoComTrechos(): Sessao {
  const trechos = [1, 2, 3, 4, 5].map((lv) => ({
    inicio: lv * 1000,
    fim: lv * 1000 + 999,
    pokemonId: '1',
    level: lv,
    tipoSazonal: null,
    msAtivo: 30 * (3_000 + 1_000 * (6 - lv)),
    abates: 30,
    golpesDados: 30 * (1 + 6 - lv),
    danoCausado: 0,
    xpPokemon: 30 * 10,
    gold: 30 * 5,
    desmaios: 0,
    fases: { lutaMs: 0, deslocamentoMs: 0, esperaMs: 0, ondas: 0 },
  }));
  return {
    ...novaSessao('bellsprout', 'Bellsprout', 0),
    id: 'com-trechos',
    msAtivo: 1_000_000,
    abates: 150,
    aberta: false,
    trechos,
  };
}

function sessaoComAutocatch(): Sessao {
  const capturas = [1, 2, 3, 4].map((t) => ({ t, k: 'captura' as const, sp: 69, v: 900 }));
  return {
    ...novaSessao('bellsprout', 'Bellsprout', 0),
    id: 'autocatch',
    msAtivo: 600_000,
    abates: 200,
    aberta: false,
    bolas: { '1': 100 },
    capturas: 4,
    vendasAuto: 3_600,
    consumo: capturas,
  };
}

function criarApp() {
  const { log } = logDeTeste();
  const { especies, itens } = catalogos();
  const memoria = new Map<string, Sessao>();
  return new Aplicacao({
    config: { ...CONFIG_PADRAO, sessaoMinimaMs: 0 },
    log,
    estado: new EstadoJogo(log),
    repositorio: {
      salvar: async (s) => memoria.set(s.id, s),
      listar: async () => [...memoria.values()],
      limpar: async () => memoria.clear(),
    },
    especies,
    itens,
    versao: '0.1.0-teste',
    agora: () => relogio.agora,
  });
}

function acoesFalsas(
  preferencias: PreferenciasUi = PREFERENCIAS_PADRAO,
  automacao = automacaoFalsa(),
  mercado: ReturnType<typeof mercadoFalso> | null = mercadoFalso(),
) {
  return {
    automacao,
    mercado,
    preferencias: () => preferencias,
    salvarPreferencias: vi.fn(),
    exportarDados: vi.fn(),
    exportarLogs: vi.fn(),
    limparHistorico: vi.fn(async () => undefined),
    definirNivelLog: vi.fn(),
    nivelLog: () => 'INFO' as const,
    fazerBackup: vi.fn(async () => ({
      ok: true as const,
      arquivos: ['pokeidle-helper/pokeidle-helper-backup.json'],
    })),
    importarBackup: vi.fn(async (_textos: string[]) => ({
      formatoValido: true,
      novas: 2,
      atualizadas: 1,
      mantidas: 0,
      invalidas: 0,
    })),
  };
}

let desmontar: (() => void) | null = null;
afterEach(() => {
  desmontar?.();
  desmontar = null;
});

const clicar = (raiz: ShadowRoot, texto: string) => {
  const alvo = [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);
  if (!alvo) throw new Error(`botão "${texto}" não encontrado`);
  alvo.click();
};

describe('formatação', () => {
  it('ganho enorme vira multiplicador em vez de porcentagem', () => {
    expect(textoGanho(0.09)).toBe('+9%');
    expect(textoGanho(-0.2)).toBe('-20%');
    expect(textoGanho(2186)).toBe('×2.187');
    expect(textoGanho(null)).toBe('');
  });

  it('formata números, frações e durações em pt-BR', () => {
    expect(numero(1234)).toBe('1.234');
    expect(numero(2_500_000)).toMatch(/2,5\s?mi/);
    expect(numero(null)).toBe('—');
    expect(fracao(1.234)).toBe('1,23');
    expect(fracao(Number.NaN)).toBe('—');
    expect(duracao(3_725_000)).toBe('1h 02min');
    expect(duracao(65_000)).toBe('1min 05s');
    expect(duracao(21_000)).toBe('21s');
    expect(duracao(16 * 60_000)).toBe('16min');
    expect(duracao((147 * 60 + 58) * 60_000)).toBe('6d 03h');
    expect(curto(9_999)).toBe('9.999');
    expect(curto(11_520)).toMatch(/^11,5\s?mil$/);
    expect(curto(-655_000)).toMatch(/^-655\s?mil$/);
    expect(curto(null)).toBe('—');
    expect(comSinal(2_300)).toBe('+2.300');
    expect(comSinal(-12_400)).toMatch(/^-12,4\s?mil$/);
    expect(comSinal(0)).toBe('0');
  });
});

describe('painel', () => {
  it('liga a automação, viaja ao clicar numa hunt e configura a reposição', async () => {
    const app = criarApp();
    const automacao = automacaoFalsa();
    const ui = montarInterface(document, app, acoesFalsas(PREFERENCIAS_PADRAO, automacao));
    desmontar = ui.desmontar;
    const raiz = ui.raiz;
    app.receber(env(welcome, 0));
    clicar(raiz, 'PH');
    await esperar(10);
    expect(raiz.textContent).toContain('somente leitura');
    clicar(raiz, 'Automação');
    await esperar(10);
    expect(raiz.textContent).toContain('Sem VIP');
    const caixas = () => [...raiz.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    caixas()[0]!.click();
    await esperar(10);
    expect(automacao.salvar).toHaveBeenLastCalledWith(expect.objectContaining({ ligada: true }));
    const semParar = caixas().find((c) =>
      c.parentElement?.textContent?.includes('Arremessar sem parar'),
    )!;
    semParar.click();
    await esperar(10);
    expect(automacao.preferencias().bolaSemParar).toBe(true);
    expect(raiz.textContent).toContain('Lançar sem Parar');
    expect(raiz.textContent).toContain('modo economia');
    const bolaCaidos = raiz.querySelector(
      'select[aria-label="Bola dos caídos"]',
    ) as HTMLSelectElement;
    expect([...bolaCaidos.options].map((o) => o.textContent)).toEqual([
      'A mais barata que você tiver',
      'Poke Ball (150)',
    ]);
    bolaCaidos.value = '1';
    bolaCaidos.dispatchEvent(new Event('change'));
    await esperar(10);
    expect(automacao.preferencias().bolaCaidos).toBe(1);
    bolaCaidos.value = '';
    bolaCaidos.dispatchEvent(new Event('change'));
    await esperar(10);
    expect(automacao.preferencias().bolaCaidos).toBeNull();
    const pokeBall = caixas().find((c) => c.parentElement?.textContent?.includes('Poke Ball'))!;
    pokeBall.click();
    await esperar(10);
    expect(automacao.preferencias().reposicao.regras).toEqual([
      { kind: 'ball', id: 1, minimo: 200, alvo: 1000 },
    ]);
    expect(raiz.textContent).toContain('a cada 15 min');
    const margem = [...raiz.querySelectorAll('label')]
      .find((l) => l.textContent?.includes('Empate até'))!
      .querySelector('input')!;
    margem.value = '3';
    margem.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(automacao.preferencias().rotacao.margemPct).toBe(3);
    clicar(raiz, 'Hunts');
    await esperar(1100);
    expect(raiz.textContent).toContain('automação ligada');
    (raiz.querySelector('tr.linha-clicavel') as HTMLElement).click();
    expect(automacao.viajar).toHaveBeenCalledTimes(1);
  });

  it('mostra aguardando login, depois sessão, ranking e opções', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    const raiz = ui.raiz;
    clicar(raiz, 'PH');
    await esperar(10);
    expect(raiz.textContent).toContain('Aguardando os dados de login');

    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    await esperar();
    expect(raiz.textContent).toContain('Bellsprout');
    expect(raiz.textContent).toContain('Lucro líquido/h');
    expect(raiz.textContent).toContain('Potion');
    expect(raiz.textContent).toContain('Lucro real/h');
    expect(raiz.textContent).toMatch(/Seed\s*2\s*2 abates/);

    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 240_000));
    await esperar();
    expect(raiz.textContent).toContain('desvantagem de tipo');
    expect(raiz.textContent).toContain('Squirtle do seu time rende mais');

    clicar(raiz, 'Hunts');
    await esperar(10);
    expect(raiz.textContent).toContain('Geodude');
    expect(raiz.textContent).toMatch(/real|estimado/);
    clicar(raiz, 'XP/h');
    const caixa = raiz.querySelector('input[type="checkbox"]') as HTMLInputElement;
    caixa.click();
    await esperar(10);
    expect(raiz.querySelectorAll('tbody tr').length).toBeGreaterThan(0);

    clicar(raiz, 'Opções');
    await esperar(10);
    clicar(raiz, 'Exportar dados (JSON)');
    clicar(raiz, 'Exportar logs');
    expect(acoes.exportarDados).toHaveBeenCalled();
    expect(acoes.exportarLogs).toHaveBeenCalled();
    const select = raiz.querySelector('select') as HTMLSelectElement;
    select.value = 'DEBUG';
    select.dispatchEvent(new Event('change'));
    expect(acoes.definirNivelLog).toHaveBeenCalledWith('DEBUG');
    clicar(raiz, 'Limpar histórico');
    await esperar(10);
    clicar(raiz, 'Cancelar');
    await esperar(10);
    clicar(raiz, 'Limpar histórico');
    await esperar(10);
    clicar(raiz, 'Sim, apagar');
    expect(acoes.limparHistorico).toHaveBeenCalledTimes(1);
    expect(raiz.textContent).toContain('0.1.0-teste');
    expect(raiz.textContent).toMatch(
      /Dados de combate do ativos*IVs não · qualidade não · stats não/,
    );
    expect(raiz.textContent).toMatch(/Golpes da espécie do ativos*2/);
    expect(raiz.textContent).toMatch(/Versão do jogo\s*desconhecida/);
    app.definirVersaoJogo('1.496.0');
    await esperar();
    expect(raiz.textContent).toMatch(/Versão do jogo\s*1\.496\.0/);
    expect(raiz.textContent).not.toContain('o jogo foi atualizado');
    app.definirVersaoJogo('9.9.9');
    await esperar();
    expect(raiz.textContent).toContain('o jogo foi atualizado; o helper foi conferido na 1.496.0');
    expect(raiz.querySelector('.aviso')).toBeNull();
  });

  it('troca o alerta teórico pelo dano real recebido quando há amostra', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    await esperar();
    expect(ui.raiz.textContent).not.toContain('dos golpes recebidos');

    const golpes = Array.from({ length: 20 }, (_, i) => ({
      k: 'ataque',
      por: 'selvagem',
      tipo: 'GRASS',
      dano: 100,
      ef: i < 10 ? 2 : 1,
    }));
    app.receber(env({ t: 'batalha', ev: golpes }, 100_000));
    await esperar();
    expect(ui.raiz.textContent).toContain('50% dos golpes recebidos foram super efetivos');
    expect(ui.raiz.textContent).toMatch(/dano médio\s*100/);
    expect(ui.raiz.textContent).not.toContain('acertam');
  });

  it('mostra quanto tempo dá para ficar na hunt com o estoque atual', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    app.receber(env(welcome, 0));
    app.receber(
      env({ t: 'batalha', ev: [{ k: 'hunt', slug: 'bellsprout', nome: 'Bellsprout' }] }, 0),
    );
    app.receber(env({ t: 'batalha', ev: [{ k: 'spawn', speciesId: 69 }] }, 1000));
    await esperar();
    const placar = () => ui.raiz.querySelector('.placar')?.textContent ?? '';
    expect(placar()).not.toContain('Autonomia');
    app.receber(env({ t: 'batalha', ev: [{ k: 'cura', itemId: 11 }] }, 1000));
    await esperar();
    expect(placar()).toContain('Autonomia');
    expect(placar()).toContain('medindo');

    for (let i = 1; i <= 12; i++) {
      const ev: unknown[] = [{ k: 'spawn', speciesId: 69 }];
      if (i % 2 === 0) ev.push({ k: 'cura', itemId: 11 });
      app.receber(env({ t: 'batalha', ev }, 1000 + i * 30_000));
    }
    app.receber(env({ t: 'estado', estado: { items: { '11': 7, '12': 2 } } }, 361_000));
    await esperar();
    expect(ui.raiz.textContent).toMatch(/Dá para ficar\s*~?6min/);
    expect(ui.raiz.textContent).toContain('acaba primeiro: poções somadas');
    expect(ui.raiz.textContent).toContain('Poções somadas');
  });

  it('mostra a previsão do próximo nível, desmaios, XP perdido e taxa de captura', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          estado: {
            ...welcome.estado,
            level: 4,
            xp: 100,
            xpNivel: 0,
            xpProximo: 1000,
            pokemons: [
              { ...welcome.estado.pokemons[0], xp: 50, xpNivel: 0, xpProximo: 100 },
              welcome.estado.pokemons[1],
            ],
          },
        },
        0,
      ),
    );
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    app.receber(
      env(
        {
          t: 'batalha',
          ev: [{ k: 'xpPerdido', qtd: 30 }, { k: 'fugiu' }, { k: 'fugiu' }, { k: 'fugiu' }],
        },
        98_000,
      ),
    );
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Próximo nível');
    expect(texto).toMatch(/Treinador nv 5\s*10%/);
    expect(texto).toMatch(/Charmander nv 6\s*50%/);
    expect(texto).toMatch(/Desmaios\s*1/);
    expect(texto).toMatch(/XP perdido\s*30/);
    expect(texto).toMatch(/Captura\s*25%/);
  });

  it('aba Time: simula o time na hunt atual e as melhores hunts por pokémon', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Time');
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Entre numa hunt');
    app.receber(env(welcome, 0));
    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 1000));
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Seu time em Geodude');
    expect(texto.indexOf('Squirtle')).toBeLessThan(texto.indexOf('Charmander'));
    expect(texto).toMatch(/sem calibração/);
    const select = ui.raiz.querySelector('select[aria-label="Pokémon"]') as HTMLSelectElement;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Melhores hunts para Squirtle');
    expect(
      ui.raiz.querySelectorAll('table')[1]?.querySelectorAll('tbody tr').length,
    ).toBeGreaterThan(0);
    const textoElementos = ui.raiz.textContent ?? '';
    expect(textoElementos).toContain('Time por elementos');
    expect(textoElementos).toContain('Cobertura por elemento');
    expect(textoElementos).toMatch(/Time sugerido \(\d de 5\)/);
  });

  it('aba Progresso: progressão por nível na hunt atual', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    await app.importarSessoes({ sessoes: [sessaoComTrechos()] });
    app.receber(env(welcome, 0));
    await esperar();
    clicar(ui.raiz, 'Progresso');
    await esperar(10);
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Progressão por nível em Bellsprout');
    expect(texto).toMatch(/Ajuste em 5 níveis \(nv 1–5, 150 abates\)/);
    expect(texto).toMatch(/do teto/);
    expect(texto).toContain('Limite atual: nv 9 (treinador + 5).');
    expect(texto).toContain('Amostra pequena');
    expect(texto).toContain('Tempo pela curva de Bellsprout');
    const alvo = ui.raiz.querySelector(
      'input[aria-label="Nível-alvo do ativo"]',
    ) as HTMLInputElement;
    alvo.value = '8';
    alvo.dispatchEvent(new Event('input'));
    await esperar(10);
    expect(ui.raiz.textContent).toMatch(/faltam\s*[\d.]+ XP\s*~.*pela curva/);
  });

  it('aba Progresso: meta de nível, evolução, travados e refino', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          estado: {
            ...welcome.estado,
            level: 4,
            xp: 300,
            huntSlug: 'geodude',
            pokemons: [
              { ...welcome.estado.pokemons[0], xp: 2000, refino: { atk: 2 } },
              { ...welcome.estado.pokemons[1], level: 20 },
            ],
          },
        },
        0,
      ),
    );
    await esperar();
    clicar(ui.raiz, 'Progresso');
    await esperar(10);
    const texto = () => ui.raiz.textContent ?? '';
    expect(texto()).toContain('Charmander evolui no nv 40');
    expect(texto()).toMatch(/Squirtle\s*nv 20 · libera com o treinador no nv 15/);
    expect(texto()).toMatch(/Refino de Charmander/);
    expect(texto()).toMatch(/atk\s*2\s*9\.500/);
    const alvo = ui.raiz.querySelector(
      'input[aria-label="Nível-alvo do treinador"]',
    ) as HTMLInputElement;
    alvo.value = '10';
    alvo.dispatchEvent(new Event('input'));
    await esperar(10);
    expect(texto()).toMatch(/faltam\s*[\d.]+ XP/);
  });

  it('mostra bike e XP Share nas abas Sessão, Progresso e Hunts', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          estado: {
            ...welcome.estado,
            casa: { lista: [{ id: 1, rar: 'lendaria', postos: [2, null] }] },
            bicicleta: { equipadaRar: 'comum' },
          },
        },
        0,
      ),
    );
    await esperar();
    const texto = () => ui.raiz.textContent ?? '';
    expect(texto()).toMatch(/Bike comum \(passo 2× mais rápido\) · XP Share: 1 posto, \+100%/);
    clicar(ui.raiz, 'Progresso');
    await esperar(10);
    expect(texto()).toMatch(/XP Share\s*Squirtle\s*nv 8 · casa lendária · 100%/);
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    clicar(ui.raiz, 'XP/h');
    await esperar(10);
    expect(texto()).toContain('XP Share ativo (+100%)');
    expect(texto()).toContain('Valores crus');
    expect(texto()).toMatch(/time [\d,]+/);
  });

  it('aba Drops: onde cai, tier da Outland, farmar item e visão por hunt', async () => {
    const app = criarApp();
    const automacao = automacaoFalsa({ ...PREFERENCIAS_AUTOMACAO_PADRAO, ligada: true });
    const ui = montarInterface(document, app, acoesFalsas(PREFERENCIAS_PADRAO, automacao));
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          hunts: [
            ...welcome.hunts,
            {
              slug: 'outland-1',
              nome: 'Outland',
              nivel: 150,
              area: 'outland',
              especies: [{ pokeId: 4, pontos: 1 }],
            },
          ],
          estado: { ...welcome.estado, level: 600 },
        },
        0,
      ),
    );
    await esperar();
    clicar(ui.raiz, 'Drops');
    await esperar(10);
    const texto = () => ui.raiz.textContent ?? '';
    const select = (rotulo: string) =>
      ui.raiz.querySelector(`select[aria-label="${rotulo}"]`) as HTMLSelectElement;
    expect(texto()).toContain('Meu maior liberado (Outland 2, ×1,1)');
    select('Item').value = '70013';
    select('Item').dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(texto()).toMatch(/Outland\s*nv 150\s*Outland/);
    expect(texto()).toContain('0,00044%');
    clicar(ui.raiz, 'Farmar este item');
    await esperar(10);
    expect(automacao.salvar).toHaveBeenLastCalledWith(
      expect.objectContaining({ farm: { ligado: true, item: '70013', nome: 'Bicycle Fragment' } }),
    );
    expect(texto()).toContain('Farmando Bicycle Fragment');
    select('Tier da Outland').value = '140';
    select('Tier da Outland').dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(automacao.preferencias().outlandTier).toBe(140);
    expect(texto()).toContain('0,008%');
    clicar(ui.raiz, 'Por hunt');
    await esperar(10);
    select('Hunt').value = 'outland-1';
    select('Hunt').dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(texto()).toContain('Boss Token');
  });

  it('no dia do tipo de um pokémon do time, sugere a melhor hunt dele e abre a aba Time', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          estado: {
            ...welcome.estado,
            level: 20,
            diaSazonal: { tipo: 'WATER', fim: Date.now() + 3_600_000 },
          },
        },
        0,
      ),
    );
    await esperar();
    expect(ui.raiz.textContent).toMatch(
      /Hoje é dia\s*WATER: o seu Squirtle \(nv 8\) causa dano ×2/,
    );
    clicar(ui.raiz, 'Ver na aba Time');
    await esperar(10);
    const escolha = ui.raiz.querySelector('select[aria-label="Pokémon"]') as HTMLSelectElement;
    expect(escolha.value).toBe('2');
  });

  it('aba Hunts: seletor de base filtra as hunts com medido e mostra as outras referências', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    app.checkpoint();
    await esperar();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    const nomes = () =>
      [...ui.raiz.querySelectorAll('tbody td:first-child')].map((td) => td.textContent ?? '');
    expect(nomes().some((n) => n.includes('Geodude'))).toBe(true);
    expect(ui.raiz.querySelector('.card-rec')?.textContent).toMatch(
      /Você já está na melhor hunt|Vá para|Você está numa das melhores hunts/,
    );
    expect(nomes().find((n) => n.includes('Bellsprout'))).toMatch(/medidos/);
    const base = ui.raiz.querySelector('select[aria-label="Base do ranking"]') as HTMLSelectElement;
    base.value = 'medido';
    base.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(nomes().some((n) => n.includes('Geodude'))).toBe(false);
    const celula = [...ui.raiz.querySelectorAll('tbody tr')]
      .find((tr) => tr.textContent?.includes('Bellsprout'))!
      .querySelector('td.celula-valor')!;
    expect(celula.getAttribute('title')).toMatch(/simulado .* · medido .* em /);
  });

  it('faixa de resumo, menu Mais e meta do treinador no card da sessão', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    await esperar();
    const faixa = ui.raiz.querySelector('.faixa-resumo') as HTMLButtonElement;
    expect(faixa.textContent).toMatch(/XP\/h.*Lucro\/h.*Autonomia.*nv 5/);
    const mais = ui.raiz.querySelector('.botao-mais') as HTMLButtonElement;
    expect(mais.textContent).toBe('Mais ▾');
    mais.click();
    await esperar(10);
    expect(ui.raiz.querySelector('.menu-mais')?.classList.contains('aberto')).toBe(true);
    clicar(ui.raiz, 'Drops');
    await esperar(10);
    expect(ui.raiz.querySelector('.menu-mais')?.classList.contains('aberto')).toBe(false);
    expect((ui.raiz.querySelector('.botao-mais') as HTMLButtonElement).textContent).toBe('Drops ▾');
    faixa.click();
    await esperar(10);
    const alvo = ui.raiz.querySelector('.kpi-meta input') as HTMLInputElement;
    alvo.value = '10';
    alvo.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: expect.objectContaining({ metas: { Treinador: 10 } }) }),
    );
    expect(ui.raiz.querySelector('.kpi-meta')?.textContent).toMatch(/Meta do treinador~/);
  });

  it('mostra onde vai o tempo: luta, deslocamento e espera de onda', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    const seq: [unknown, number][] = [
      [{ k: 'spawn', speciesId: 69 }, 1_000],
      [{ k: 'ataque', por: 'jogador', dano: 60 }, 3_000],
      [{ k: 'ataque', por: 'jogador', dano: 40 }, 4_000],
      [{ k: 'morte', quem: 'selvagem', xp: 8, ouro: 41, drops: [] }, 6_000],
      [{ k: 'spawn', speciesId: 69 }, 8_000],
    ];
    for (const [ev, em] of seq) app.receber(env({ t: 'batalha', ev: [ev] }, em));
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Onde vai o tempo');
    expect(texto).toMatch(/Lutando\s*43%/);
    expect(texto).toMatch(/Andando\s*29%/);
    expect(texto).toMatch(/Esperando onda\s*29%/);
    expect(texto).toMatch(/2 golpes por abate/);
    expect(ui.raiz.querySelector('.barra-fases')).not.toBeNull();
  });

  it('XP/h cai ao vivo enquanto o pokémon não bate, sem esperar evento do jogo', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    for (const t of [0, 30_000, 60_000, 90_000])
      app.receber(env({ t: 'batalha', ev: [{ k: 'spawn', speciesId: 69 }] }, t));
    app.receber(
      env(
        { t: 'batalha', ev: [{ k: 'morte', quem: 'selvagem', xp: 9000, ouro: 41, drops: [] }] },
        120_000,
      ),
    );
    await esperar();
    const xpH = () =>
      [...ui.raiz.querySelectorAll('.kpi')]
        .find((k) => k.textContent?.includes('XP/H') || k.textContent?.includes('XP/h'))
        ?.querySelector('.kpi-valor')?.textContent;
    const antes = xpH();
    relogio.agora = 180_000;
    await esperar(1_100);
    const depois = xpH();
    expect(antes).toMatch(/^270\s?mil$/);
    expect(depois).toMatch(/^180\s?mil$/);
  });

  it('aba Economia: veredito do autocatch com gold líquido e XP/h', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    await app.importarSessoes({ sessoes: [sessaoComAutocatch()] });
    app.receber(env(welcome, 0));
    await esperar();
    clicar(ui.raiz, 'Economia');
    await esperar(10);
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Vale ligar o autocatch e vender?');
    expect(texto).toMatch(/Gold líquido:\s*[+−-]?[\d.,]+/);
    expect(texto).toMatch(/medido \(4 capturas em 100 bolas\)/);
    expect(texto).toContain('média de 4 vendas automáticas');
    expect(texto).toContain('atrasa os abates');
    expect(texto).toContain('Chance real de captura nesta hunt');
    expect(texto).toMatch(/4\s*\/\s*100/);
    expect(texto).toMatch(/4 capturas contra [\d,]+ esperadas/);
  });

  it('aba Economia: captura por bola, melhor bola, shiny e pedras', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Economia');
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Entre numa hunt');
    app.receber(env({ ...welcome, estado: { ...welcome.estado, balls: { '1': 30 } } }, 0));
    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 1000));
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Economia em Geodude');
    expect(texto).toMatch(/Geodude.*melhor: Poke Ball/);
    expect(texto).toMatch(/1 shiny a cada\s*2\.000 arremessos/);
    expect(texto).toContain('Rock Stone');
  });

  it('Histórico mostra todas as sessões em páginas de 50', async () => {
    const { log } = logDeTeste();
    const { especies, itens } = catalogos();
    const salvas = Array.from({ length: 60 }, (_, i) => ({
      ...novaSessao('bellsprout', 'Bellsprout', i * 1000),
      msAtivo: 600_000,
      abates: 10,
      aberta: false,
    }));
    const app = new Aplicacao({
      config: CONFIG_PADRAO,
      log,
      estado: new EstadoJogo(log),
      repositorio: {
        salvar: async () => undefined,
        listar: async () => salvas,
        limpar: async () => undefined,
      },
      especies,
      itens,
      versao: 'teste',
    });
    await app.carregarHistorico();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Histórico');
    await esperar(10);
    expect(ui.raiz.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(ui.raiz.textContent).toMatch(/60 sessões/);
    clicar(ui.raiz, 'Mostrar mais (10 restantes)');
    await esperar(10);
    expect(ui.raiz.querySelectorAll('tbody tr')).toHaveLength(60);
    expect(ui.raiz.textContent).not.toContain('Mostrar mais');
  });

  it('lista as sessões salvas na aba Histórico com filtro por hunt', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Histórico');
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Nenhuma sessão salva ainda');

    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 240_000));
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('Bellsprout');
    expect(texto).toMatch(/1 sessão/);
    const select = ui.raiz.querySelector(
      'select[aria-label="Filtrar por hunt"]',
    ) as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'bellsprout']);
    select.value = 'bellsprout';
    select.dispatchEvent(new Event('change'));
    await esperar(10);
    expect(ui.raiz.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('Histórico abre os detalhes da sessão ao clicar e fecha no segundo clique', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 240_000));
    clicar(ui.raiz, 'Histórico');
    await esperar();
    const linha = ui.raiz.querySelector('tr.linha-sessao') as HTMLTableRowElement;
    expect(linha.getAttribute('aria-expanded')).toBe('false');
    linha.click();
    await esperar(10);
    const detalhe = ui.raiz.querySelector('[aria-label="Detalhes da sessão em Bellsprout"]');
    expect(detalhe?.textContent).toContain('XP treinador');
    expect(detalhe?.textContent).toContain('Abates');
    expect(ui.raiz.querySelector('.selo-shiny')?.textContent).toMatch(
      /✨ shiny (avistado|capturado)/,
    );
    (ui.raiz.querySelector('tr.linha-sessao') as HTMLTableRowElement).click();
    await esperar(10);
    expect(ui.raiz.querySelector('.detalhe-sessao')).toBeNull();
  });

  it('aba Top Catch: placar, onde pegar, ranking e caça automática', async () => {
    const app = criarApp();
    const automacao = automacaoFalsa({
      ...PREFERENCIAS_AUTOMACAO_PADRAO,
      ligada: true,
      farm: { ligado: true, item: '5', nome: 'Pedra' },
    });
    const ui = montarInterface(document, app, acoesFalsas(PREFERENCIAS_PADRAO, automacao));
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    const em = Date.parse('2026-11-29T15:00:00Z');
    app.receber(
      env(
        {
          ...welcome,
          estado: { ...welcome.estado, level: 50, topCatch: { s: '2026-11-29', n: 2, r: 0 } },
        },
        em,
      ),
    );
    clicar(ui.raiz, 'Top Catch');
    await esperar(10);
    let texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('2 espécies na semana');
    expect(texto).toContain('Próximo marco: 10 (faltam 8)');
    expect(texto).toContain('Carregando do jogo a lista');
    app.receber(
      env(
        {
          t: 'topCatch',
          s: '2026-11-29',
          n: 2,
          e: [
            ['69', 5],
            ['1', 9],
          ],
        },
        em,
      ),
    );
    app.receber(
      env(
        {
          t: 'ranking',
          aba: 'capturas',
          semana: '2026-11-29',
          linhas: [{ nick: 'a', valor: 30, level: 9 }],
        },
        em,
      ),
    );
    await esperar();
    texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('2º lugar');
    expect(texto).toMatch(/2 espécies que você ainda não pegou nesta semana em 2\s+hunts/);
    const linhas = [...ui.raiz.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');
    expect(linhas.some((l) => l.startsWith('Oddish'))).toBe(true);
    expect(linhas.some((l) => l.startsWith('Geodude'))).toBe(true);
    const chave = [...ui.raiz.querySelectorAll('label')]
      .find((l) => l.textContent?.includes('Rodar as hunts'))
      ?.querySelector('input') as HTMLInputElement;
    chave.click();
    await esperar(10);
    expect(automacao.salvar).toHaveBeenLastCalledWith(
      expect.objectContaining({
        topCatch: expect.objectContaining({ ligado: true }),
        farm: expect.objectContaining({ ligado: false }),
      }),
    );
    clicar(ui.raiz, 'Atualizar');
    expect(automacao.pedirTopCatch).toHaveBeenCalledWith(true);
  });

  it('aba Bestiário: bônus por elemento e espécies mais perto do degrau', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        {
          ...welcome,
          estado: {
            ...welcome.estado,
            pokedex: { '74': { k: 30_000 }, '69': { k: 24_000 } },
          },
        },
        0,
      ),
    );
    clicar(ui.raiz, 'Bestiário');
    await esperar(10);
    const linhas = [...ui.raiz.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');
    expect(linhas.find((l) => l.includes('ROCK'))).toMatch(/\+0,05%\s*1 \/ 1/);
    const proximos = linhas.filter((l) => /sem sessão/.test(l));
    expect(proximos[0]).toMatch(/Bellsprout.*24\.000.*25\smil → \+0,05%.*1\.000/);
  });

  it('avisa a troca do dia sazonal até o jogador confirmar', async () => {
    const DIA = 86_400_000;
    const FIM = 10 * DIA;
    const app = criarApp();
    await app.importarSessoes({
      sessoes: [
        {
          ...novaSessao('bellsprout', 'Bellsprout', FIM - DIA - 3_600_000),
          id: 'ontem',
          aberta: false,
          sazonal: { tipo: 'FIRE', escudo: false },
        },
      ],
    });
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(
      env(
        { ...welcome, estado: { ...welcome.estado, diaSazonal: { tipo: 'STEEL', fim: FIM } } },
        0,
      ),
    );
    await esperar();
    const texto = ui.raiz.textContent ?? '';
    expect(texto).toContain('O dia sazonal mudou de FIRE para STEEL');
    expect(texto).toContain('perdeu o bônus do dia');
    expect(texto).toContain('Dia sazonal: STEEL');
    expect(ui.raiz.querySelector('img.icone-tipo')?.getAttribute('src')).toBe(
      '/img/tipos/steel.svg',
    );
    clicar(ui.raiz, 'Entendi');
    await esperar(10);
    expect(ui.raiz.textContent).not.toContain('O dia sazonal mudou');
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ sazonalVisto: FIM - DIA }),
    );
  });

  it('salva os filtros da aba Hunts e abre com eles', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    await esperar();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    clicar(ui.raiz, 'XP/h');
    await esperar(10);
    (ui.raiz.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({
        filtros: expect.objectContaining({ huntsCriterio: 'xp', huntsAteNivelAtivo: true }),
      }),
    );
    ui.desmontar();

    const salvas = vi.mocked(acoes.salvarPreferencias).mock.lastCall![0];
    const outra = montarInterface(document, app, acoesFalsas(salvas));
    desmontar = outra.desmontar;
    clicar(outra.raiz, 'PH');
    await esperar(10);
    const xp = [...outra.raiz.querySelectorAll('button')].find((b) => b.textContent === 'XP/h')!;
    expect(xp.getAttribute('aria-pressed')).toBe('true');
    expect((outra.raiz.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('salva o filtro do Histórico e a meta de nível', async () => {
    const app = criarApp();
    const acoes = acoesFalsas({
      ...PREFERENCIAS_PADRAO,
      filtros: { ...PREFERENCIAS_PADRAO.filtros, historicoHunt: 'bellsprout' },
    });
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    for (const b of batalhas) app.receber(env({ t: 'batalha', ev: b.ev }, b.em));
    app.receber(env({ t: 'estado', estado: { huntSlug: 'geodude' } }, 240_000));
    await esperar();
    clicar(ui.raiz, 'Histórico');
    await esperar(10);
    const select = ui.raiz.querySelector(
      'select[aria-label="Filtrar por hunt"]',
    ) as HTMLSelectElement;
    expect(select.value).toBe('bellsprout');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtros: expect.objectContaining({ historicoHunt: '' }) }),
    );
    clicar(ui.raiz, 'Progresso');
    await esperar(10);
    const alvo = ui.raiz.querySelector(
      'input[aria-label="Nível-alvo do treinador"]',
    ) as HTMLInputElement;
    alvo.value = '10';
    alvo.dispatchEvent(new Event('input'));
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({
        filtros: expect.objectContaining({ metas: { Treinador: 10 } }),
      }),
    );
  });

  it('filtra as hunts liberadas pelo nível do treinador, como o jogo', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env(welcome, 0));
    await esperar();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    const caixa = ui.raiz.querySelector('input[type="checkbox"]') as HTMLInputElement;
    caixa.click();
    await esperar(10);
    const nomes = () =>
      [...ui.raiz.querySelectorAll('tbody td:first-child')].map((td) => td.textContent ?? '');
    expect(nomes().some((n) => n.includes('Bellsprout'))).toBe(true);
    expect(nomes().some((n) => n.includes('Oddish'))).toBe(false);
    expect(ui.raiz.textContent).toMatch(/só as liberadas \(treinador nv 4\)/);

    app.receber(env({ t: 'estado', estado: { level: 10 } }, 1000));
    await esperar();
    expect(nomes().some((n) => n.includes('Geodude'))).toBe(true);
    expect(ui.raiz.textContent).toMatch(/treinador nv 10/);
  });

  it('mostra os bônus ativos aplicados às estimativas', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    const futuro = Date.now() + 3_600_000;
    app.receber(
      env(
        {
          ...welcome,
          tiposBoost: [{ chave: 'loot', mult: 1.5 }],
          estado: { ...welcome.estado, loja: { vipAte: futuro, boosts: { loot: futuro } } },
        },
        0,
      ),
    );
    await esperar();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Valores crus: sem VIP, boosts, guild e eventos');
    const caixaBonus = [...ui.raiz.querySelectorAll('label')]
      .find((l) => l.textContent?.includes('simular com bônus ativos atualmente'))!
      .querySelector('input') as HTMLInputElement;
    caixaBonus.click();
    await esperar(10);
    expect(ui.raiz.textContent).toContain('Com os bônus de agora: VIP ×1,5 · boost loot ×1,5');
    clicar(ui.raiz, 'Progresso');
    await esperar(10);
    expect(ui.raiz.textContent).toMatch(
      /Bônus ativos: VIP ×1,5 \(vence em [^)]+\) · boost loot ×1,5 \(vence em [^)]+\)\. Os tempos já contam o fim de cada bônus\./,
    );
  });

  it('avisa quando o nível do treinador é desconhecido em vez de filtrar em silêncio', async () => {
    const app = criarApp();
    const ui = montarInterface(document, app, acoesFalsas());
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    app.receber(env({ ...welcome, estado: { cheio: true, nick: 'x', pokemons: [] } }, 0));
    await esperar();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    (ui.raiz.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await esperar(10);
    expect(ui.raiz.textContent).toContain('nível do treinador ainda não foi identificado');
  });

  it('minimiza, restaura e salva a preferência', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    (ui.raiz.querySelector('button[aria-label="Minimizar"]') as HTMLButtonElement).click();
    await esperar(10);
    expect(ui.raiz.querySelector('.conteudo')).toBeNull();
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ minimizado: true }),
    );
    (ui.raiz.querySelector('button[aria-label="Restaurar"]') as HTMLButtonElement).click();
    await esperar(10);
    expect(ui.raiz.querySelector('.conteudo')).not.toBeNull();
    clicar(ui.raiz, 'Hunts');
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ aba: 'hunts' }),
    );
  });

  it('aumenta e diminui o painel e salva o tamanho', async () => {
    const app = criarApp();
    const acoes = acoesFalsas({ ...PREFERENCIAS_PADRAO, tamanho: 1 });
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    const painel = () => ui.raiz.querySelector('section.painel') as HTMLElement;
    const botao = (r: string) =>
      ui.raiz.querySelector(`button[aria-label="${r}"]`) as HTMLButtonElement;
    expect(painel().style.width).toBe('520px');
    botao('Aumentar painel').click();
    await esperar(10);
    expect(painel().style.width).toBe('680px');
    expect(painel().style.maxHeight).toBe('88vh');
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ tamanho: 2 }),
    );
    botao('Diminuir painel').click();
    await esperar(10);
    botao('Diminuir painel').click();
    await esperar(10);
    expect(painel().style.width).toBe('400px');
    expect(botao('Diminuir painel').disabled).toBe(true);
  });

  it('arrasta o painel pelo cabeçalho e salva a posição', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    const cabecalho = ui.raiz.querySelector('.cabecalho') as HTMLElement;
    cabecalho.dispatchEvent(
      new MouseEvent('mousedown', { clientX: 100, clientY: 100, button: 0, bubbles: true }),
    );
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 150, clientY: 130 }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 150, clientY: 130 }));
    await esperar(10);
    const painel = ui.raiz.querySelector('section.painel') as HTMLElement;
    expect(painel.style.left).toBe('50px');
    expect(painel.style.top).toBe('30px');
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ posicao: { x: 50, y: 30 } }),
    );
  });

  it('abre com a aba, a posição e o estado salvos', async () => {
    const app = criarApp();
    const ui = montarInterface(
      document,
      app,
      acoesFalsas({
        ...PREFERENCIAS_PADRAO,
        posicao: { x: 12, y: 34 },
        aba: 'opcoes',
      }),
    );
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    const painel = ui.raiz.querySelector('section.painel') as HTMLElement;
    expect(painel.style.left).toBe('12px');
    expect(ui.raiz.textContent).toContain('Exportar dados');
  });

  it('Opções: backup automático, backup agora e importar arquivos', async () => {
    const app = criarApp();
    const acoes = acoesFalsas();
    const ui = montarInterface(document, app, acoes);
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Opções');
    await esperar(10);
    const auto = ui.raiz.querySelector('input[aria-label="Backup automático"]') as HTMLInputElement;
    expect(auto.checked).toBe(true);
    expect(auto.closest('label')?.textContent).toBe(
      'Baixar backup automaticamente (a cada 5 min e ao fechar cada sessão)',
    );
    auto.click();
    await esperar(10);
    expect(acoes.salvarPreferencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ backupAutomatico: false }),
    );
    clicar(ui.raiz, 'Fazer backup agora');
    await esperar(10);
    expect(acoes.fazerBackup).toHaveBeenCalled();
    const caminho = ['Downloads', 'pokeidle-helper', 'pokeidle-helper-backup.json'].join('\\');
    expect(ui.raiz.textContent).toContain(`Backup gravado em ${caminho}`);
    const porConta = [
      'Downloads',
      'pokeidle-helper',
      '<nick da conta>',
      'pokeidle-helper-backup.json',
    ].join('\\');
    expect(ui.raiz.textContent).toContain(`${porConta} (sobrescreve`);
    const entrada = ui.raiz.querySelector('input[type="file"]') as HTMLInputElement;
    const arquivo = new File(['{"sessoes":[]}'], 'backup.json', { type: 'application/json' });
    Object.defineProperty(entrada, 'files', { value: [arquivo] });
    entrada.dispatchEvent(new Event('change'));
    await esperar(20);
    expect(acoes.importarBackup).toHaveBeenCalledWith(['{"sessoes":[]}']);
    expect(ui.raiz.textContent).toMatch(/2 novas · 1 atualizada/);
  });

  it('remonta sem duplicar e baixa JSON pelo shadow root', () => {
    const app = criarApp();
    const a = montarInterface(document, app, acoesFalsas());
    const b = montarInterface(document, app, acoesFalsas());
    desmontar = b.desmontar;
    expect(document.querySelectorAll('#pokeidle-helper-raiz')).toHaveLength(1);
    void a;
    const criar = vi.fn(() => 'blob:teste');
    const revogar = vi.fn();
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar });
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    baixarJson(document, b.raiz, 'x.json', { a: 1 });
    expect(criar).toHaveBeenCalled();
    expect(clique).toHaveBeenCalled();
    expect(b.raiz.querySelector('a')).toBeNull();
    clique.mockRestore();
  });
});

describe('aba Mercado', () => {
  async function aguardarTexto(raiz: ShadowRoot, texto: string) {
    for (let i = 0; i < 150 && !raiz.textContent?.includes(texto); i++) await esperar(10);
    expect(raiz.textContent).toContain(texto);
  }

  async function abrir(mercado: ReturnType<typeof mercadoFalso>) {
    const app = criarApp();
    const ui = montarInterface(
      document,
      app,
      acoesFalsas(PREFERENCIAS_PADRAO, automacaoFalsa(), mercado),
    );
    desmontar = ui.desmontar;
    clicar(ui.raiz, 'PH');
    await esperar(10);
    clicar(ui.raiz, 'Mercado');
    await esperar(10);
    return ui.raiz;
  }

  it('sem dados mostra como começar', async () => {
    const raiz = await abrir(mercadoFalso());
    expect(raiz.textContent).toContain('Clique em Varrer');
  });

  it('aba Mercado: Varrer chama o serviço e mostra progresso e o aviso de não usar o RMT', async () => {
    const mercado = mercadoFalso();
    const raiz = await abrir(mercado);
    clicar(raiz, 'Varrer');
    expect(mercado.varrer).toHaveBeenCalledTimes(1);
    mercado.definir({
      progresso: {
        fase: 'anuncios',
        pagina: 4,
        paginasLidas: 4,
        anuncios: 96,
        vendas: 0,
        especies: 0,
        pausada: false,
        motivoFim: null,
      },
    });
    await aguardarTexto(raiz, 'página 5');
    expect(raiz.textContent).toContain('96 anúncios');
    expect(raiz.textContent).toContain('Não use o RMT');
    clicar(raiz, 'Parar');
    expect(mercado.parar).toHaveBeenCalledTimes(1);
    mercado.definir({
      progresso: {
        fase: 'vendas',
        pagina: 2,
        paginasLidas: 12,
        anuncios: 240,
        vendas: 60,
        especies: 9,
        pausada: true,
        motivoFim: null,
      },
      aviso: 'Falha ao gravar o Mercado no banco local.',
    });
    await aguardarTexto(raiz, 'espécie 3 de 9');
    expect(raiz.textContent).toContain('pausada');
    expect(raiz.textContent).toContain('Falha ao gravar o Mercado');
  });

  it('tabela de oportunidades mostra espécie, nível, nota, IV, refino, preço, preço justo, fonte com amostras e margem em ouro e %', async () => {
    const raiz = await abrir(
      mercadoFalso({
        totais: { anunciosAtivos: 100, vendas: 40 },
        oportunidades: [
          {
            anuncio: anuncioUi('1', 37_000_000),
            preco: { valor: 90_000_000, fonte: 'vendas-grupo', amostras: 4, semCriterios: ['iv'] },
            margem: 39_400_000,
            margemPct: 106.5,
          },
        ],
      }),
    );
    const linha = raiz
      .querySelector('table.oportunidades tbody tr')!
      .textContent!.replace(/\s/g, ' ');
    for (const t of ['Scizor', '411', '3,7', '120', '+2', '37 mi', '90 mi'])
      expect(linha).toContain(t);
    expect(linha).toContain('vendas (grupo) · 4 amostras · sem IV');
    expect(linha).toContain('39,4 mi');
    expect(linha).toContain('107%');
  });

  it('configuração altera margem mínima, dias de anúncio e faixa de preço', async () => {
    const mercado = mercadoFalso();
    const raiz = await abrir(mercado);
    const campo = (rotulo: string) =>
      [...raiz.querySelectorAll('label')]
        .find((l) => l.textContent?.includes(rotulo))!
        .querySelector('input')!;
    const mudar = async (rotulo: string, valor: string) => {
      const c = campo(rotulo);
      c.value = valor;
      c.dispatchEvent(new Event('change', { bubbles: true }));
      await esperar(10);
    };
    await mudar('Margem mínima', '25');
    await mudar('Dias de anúncio', '3');
    await mudar('Preço mín', '1000000');
    await mudar('Preço máx', '50000000');
    expect(mercado.salvar).toHaveBeenLastCalledWith({
      ...PREFERENCIAS_MERCADO_PADRAO,
      margemMinimaPct: 25,
      diasAnuncio: 3,
      precoMin: 1_000_000,
      precoMax: 50_000_000,
    });
    await mudar('Preço máx', '');
    expect(mercado.salvar).toHaveBeenLastCalledWith(expect.objectContaining({ precoMax: null }));
    await mudar('Amostras mínimas', '5');
    await mudar('Dias de vendas', '30');
    expect(mercado.salvar).toHaveBeenLastCalledWith(
      expect.objectContaining({ amostrasMinimas: 5, diasVendas: 30 }),
    );
    await mudar('Dias de anúncio', '45');
    expect(mercado.salvar).toHaveBeenLastCalledWith(expect.objectContaining({ diasAnuncio: 30 }));
    expect(campo('Dias de anúncio').value).toBe('30');
  });

  it('lista de sumidos recentes com preço', async () => {
    const raiz = await abrir(
      mercadoFalso({
        totais: { anunciosAtivos: 10, vendas: 0 },
        sumidos: [anuncioUi('9', 12_500_000, { nome: 'Gengar', nivel: 220, sumiuEm: 1 })],
      }),
    );
    const sumidos = raiz.querySelector('.sumidos')!.textContent!.replace(/\s/g, ' ');
    expect(sumidos).toContain('Gengar');
    expect(sumidos).toContain('220');
    expect(sumidos).toContain('12,5 mi');
  });
});
