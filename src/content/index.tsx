import { escutarPonte } from '../bridge/receptor';
import { EstadoJogo } from '../domain/estadoJogo';
import { lerVersaoJogo } from '../domain/versaoJogo';
import { abrirBanco } from '../persistence/banco';
import { DestinoLogBanco } from '../persistence/destinoLogBanco';
import { RepositorioSessoes } from '../persistence/repositorioSessoes';
import { CHAVE_CONFIG, mesclarConfig, type OverridesConfig } from '../shared/config';
import { CHAVE_PREFERENCIAS, lerPreferencias, type PreferenciasUi } from '../shared/preferencias';
import { DestinoConsole, GerenciadorLog, erroParaCtx, type NivelLog } from '../shared/logger';
import { baixarJson, montarInterface } from '../ui/montar';
import { Aplicacao } from './aplicacao';
import { carregarCatalogos } from './carregarCatalogos';
import { enviarBackup, importarTextos, pastaDaConta, type MensagemBackup } from './backupArquivo';
import type { RespostaBackup } from '../background/gravadorBackup';
import type { EnvelopeValido } from '../bridge/receptor';
import type { Sessao } from '../domain/sessao';
import { ServicoAutomacao } from './automacao/servicoAutomacao';
import { estimar } from '../analysis/recomendacao';
import { montarAcoesAutomacao } from './automacao/acoesAutomacao';
import {
  CHAVE_PREFERENCIAS_AUTOMACAO,
  lerPreferenciasAutomacao,
  type PreferenciasAutomacao,
} from '../shared/preferenciasAutomacao';
import type { ResultadoComando } from '../shared/comandos';
import { RepositorioMercado } from '../persistence/repositorioMercado';
import { ServicoMercado } from './servicoMercado';
import { VarreduraMercado } from './varreduraMercado';
import {
  CHAVE_PREFERENCIAS_MERCADO,
  lerPreferenciasMercado,
  type PreferenciasMercado,
} from '../shared/preferenciasMercado';

const versao = __VERSAO__;
const gerenciador = new GerenciadorLog('INFO');
gerenciador.adicionarDestino(new DestinoConsole());
const log = gerenciador.logger('helper');

const pendentes: EnvelopeValido[] = [];
let entregar: (e: EnvelopeValido) => void = (e) => {
  if (pendentes.length < 5000) pendentes.push(e);
};
const pararPonte = escutarPonte(
  window,
  window.location.origin,
  (e) => entregar(e),
  log.filho('ponte'),
);

async function lerOverrides(): Promise<unknown> {
  try {
    const r = await chrome.storage.local.get(CHAVE_CONFIG);
    return r[CHAVE_CONFIG];
  } catch (erro) {
    log.warn('Não foi possível ler a configuração salva', erroParaCtx(erro));
    return undefined;
  }
}

async function carregarPreferencias(): Promise<PreferenciasUi> {
  try {
    const r = await chrome.storage.local.get(CHAVE_PREFERENCIAS);
    return lerPreferencias(r[CHAVE_PREFERENCIAS]);
  } catch (erro) {
    log.warn('Não foi possível ler as preferências do painel', erroParaCtx(erro));
    return lerPreferencias(undefined);
  }
}

let preferenciasAtuais: PreferenciasUi = lerPreferencias(undefined);
let automacaoAtual: PreferenciasAutomacao = lerPreferenciasAutomacao(undefined);

async function carregarPreferenciasAutomacao(): Promise<PreferenciasAutomacao> {
  try {
    const r = await chrome.storage.local.get(CHAVE_PREFERENCIAS_AUTOMACAO);
    return lerPreferenciasAutomacao(r[CHAVE_PREFERENCIAS_AUTOMACAO]);
  } catch (erro) {
    log.warn('Não foi possível ler as preferências de automação', erroParaCtx(erro));
    return lerPreferenciasAutomacao(undefined);
  }
}

function salvarPreferenciasAutomacao(p: PreferenciasAutomacao): void {
  automacaoAtual = p;
  log.info('Preferências de automação alteradas', {
    ligada: p.ligada,
    viagem: p.viagem,
    autoBallDex: p.autoBallDex,
    bolaSemParar: p.bolaSemParar,
    melhorAtivo: p.melhorAtivo,
    reposicao: p.reposicao.ligada,
    regras: p.reposicao.regras.length,
    rotacao: p.rotacao.ligada,
  });
  chrome.storage.local
    .set({ [CHAVE_PREFERENCIAS_AUTOMACAO]: p })
    .catch((erro: unknown) =>
      log.warn('Falha ao salvar preferências de automação', erroParaCtx(erro)),
    );
}
let mercadoAtual: PreferenciasMercado = lerPreferenciasMercado(undefined);

async function carregarPreferenciasMercado(): Promise<PreferenciasMercado> {
  try {
    const r = await chrome.storage.local.get(CHAVE_PREFERENCIAS_MERCADO);
    return lerPreferenciasMercado(r[CHAVE_PREFERENCIAS_MERCADO]);
  } catch (erro) {
    log.warn('Não foi possível ler as preferências do Mercado', erroParaCtx(erro));
    return lerPreferenciasMercado(undefined);
  }
}

function salvarPreferenciasMercado(p: PreferenciasMercado): void {
  mercadoAtual = lerPreferenciasMercado(p);
  log.info('Preferências do Mercado alteradas', { ...mercadoAtual });
  chrome.storage.local
    .set({ [CHAVE_PREFERENCIAS_MERCADO]: mercadoAtual })
    .catch((erro: unknown) =>
      log.warn('Falha ao salvar preferências do Mercado', erroParaCtx(erro)),
    );
}

let backupAgendado: number | null = null;
const ESPERA_BACKUP_MS = 3_000;
const BACKUP_PERIODICO_MS = 5 * 60_000;
const ESPERA_PEDIDO_TOP_CATCH_MS = 3_000;
const INTERVALO_LISTA_TOP_CATCH_MS = 60_000;
const SILENCIO_PAUSA_MERCADO_MS = 30_000;
const TIQUE_MERCADO_MS = 250;

function enviarAoServiceWorker(m: MensagemBackup): Promise<RespostaBackup> {
  return chrome.runtime.sendMessage(m) as Promise<RespostaBackup>;
}

let nickParaBackup: () => string | undefined = () => undefined;

function fazerBackup(app: Aplicacao): Promise<RespostaBackup> {
  return enviarBackup(
    app.backupCompleto(),
    enviarAoServiceWorker,
    log.filho('backup'),
    pastaDaConta(nickParaBackup()),
  );
}

let appParaBackup: Aplicacao | null = null;

function agendarBackup(): void {
  if (backupAgendado !== null) window.clearTimeout(backupAgendado);
  backupAgendado = window.setTimeout(() => {
    backupAgendado = null;
    if (appParaBackup) void fazerBackup(appParaBackup);
  }, ESPERA_BACKUP_MS);
}

function salvarPreferencias(p: PreferenciasUi): void {
  chrome.storage.local
    .set({ [CHAVE_PREFERENCIAS]: p })
    .catch((erro: unknown) =>
      log.warn('Falha ao salvar preferências do painel', erroParaCtx(erro)),
    );
}

async function salvarOverride(parcial: OverridesConfig): Promise<void> {
  const atual = ((await lerOverrides()) ?? {}) as OverridesConfig;
  await chrome.storage.local.set({ [CHAVE_CONFIG]: { ...atual, ...parcial } });
}

function fontesDoJogo(origem: string) {
  const baixar = async (caminho: string) => {
    const r = await fetch(new URL(caminho, origem), { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${caminho}`);
    return r;
  };
  return {
    baixarJson: async (caminho: string) => (await baixar(caminho)).json() as Promise<unknown>,
    baixarTexto: async (caminho: string) => (await baixar(caminho)).text(),
  };
}

function quandoPronto(fn: () => void) {
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}

async function iniciar() {
  const { config, avisos } = mesclarConfig(await lerOverrides());
  let nivelAtual: NivelLog = config.logLevel;
  gerenciador.definirNivel(nivelAtual);
  avisos.forEach((a) => log.warn(a));

  let destinoBanco: DestinoLogBanco | null = null;
  let repositorio: RepositorioSessoes | null = null;
  let repositorioMercado: RepositorioMercado | null = null;
  let avisoBanco =
    'O navegador bloqueou o armazenamento local; o histórico só vale até fechar a aba.';
  try {
    const banco = await abrirBanco();
    repositorioMercado = new RepositorioMercado(banco);
    destinoBanco = new DestinoLogBanco(banco, config.logs);
    gerenciador.adicionarDestino(destinoBanco);
    repositorio = new RepositorioSessoes(banco);
    const fechadas = await repositorio.fecharAbertas();
    if (fechadas) log.info('Sessões da visita anterior fechadas', { fechadas });
  } catch (erro) {
    log.error('IndexedDB indisponível; o histórico não será salvo nesta visita', erroParaCtx(erro));
    if (erro instanceof Error && /bloqueado/i.test(erro.message)) avisoBanco = erro.message;
  }

  const { especies, itens } = await carregarCatalogos(
    config.jogo,
    fontesDoJogo(config.jogo.origem),
    log.filho('catalogo'),
  );
  const estado = new EstadoJogo(log.filho('estado'));
  nickParaBackup = () => estado.jogador()?.nick;
  const memoria = new Map<string, Sessao>();
  const app = new Aplicacao({
    config,
    log: log.filho('app'),
    estado,
    repositorio: repositorio ?? {
      salvar: async (s) => memoria.set(s.id, s),
      listar: async () => [...memoria.values()],
      limpar: async () => memoria.clear(),
    },
    especies,
    itens,
    versao,
    aoFecharSessao: () => {
      if (preferenciasAtuais.backupAutomatico) agendarBackup();
    },
  });
  if (!repositorio) app.avisar(avisoBanco);
  appParaBackup = app;
  await app.carregarHistorico();
  const preferencias = await carregarPreferencias();
  preferenciasAtuais = preferencias;

  automacaoAtual = await carregarPreferenciasAutomacao();
  const automacao = new ServicoAutomacao({
    preferencias: () => automacaoAtual,
    jogador: () => estado.jogador(),
    postar: (envelope) => window.postMessage(envelope, window.location.origin),
    preco: (kind, id) =>
      kind === 'ball'
        ? estado.bolas.get(id)?.priceGold
        : (estado.itensJogo.get(id)?.npcPrice ?? itens.obter(id)?.npcPrice),
    melhorDaHunt: (slug) => {
      const linha = app.modelo().ranking?.linhas.find((l) => l.slug === slug);
      return linha?.melhorPokemon ? String(linha.melhorPokemon.id) : null;
    },
    candidatasRotacao: () =>
      (app.modelo().ranking?.linhas ?? []).map((l) => {
        const e = estimar(l);
        const v = e.valores;
        return {
          slug: l.slug,
          nivel: l.nivel,
          xpH: v.xpH,
          goldH: v.goldH,
          lucroH: v.lucroH,
          confianca: e.confianca,
        };
      }),
    especiePorNome: (() => {
      let mapa: Map<string, number> | null = null;
      return (nome: string) => {
        mapa ??= new Map([...especies.todas()].map((e) => [e.nome.toLowerCase(), e.pokeId]));
        return mapa.get(nome.toLowerCase());
      };
    })(),
    destinoFarm: (item) => app.destinoFarm(item, automacaoAtual.outlandTier),
    semanaTopCatch: () => app.semanaTopCatch(),
    alvosTopCatch: (pulados) => app.alvosTopCatch(pulados),
    log: log.filho('automacao'),
  });

  mercadoAtual = await carregarPreferenciasMercado();
  let ultimaMensagemEm = 0;
  const logMercado = log.filho('mercado');
  const varreduraMercado = new VarreduraMercado({
    enviar: (c) => automacao.emissor.enviar(c, 'mercado'),
    agora: () => Date.now(),
    prefs: () => mercadoAtual,
    pausada: () =>
      Date.now() - ultimaMensagemEm > SILENCIO_PAUSA_MERCADO_MS ||
      (estado.jogador()?.naTorre ?? false),
    log: logMercado,
  });
  const mercado = repositorioMercado
    ? new ServicoMercado({
        repo: repositorioMercado,
        varredura: varreduraMercado,
        nick: () => estado.jogador()?.nick,
        agora: () => Date.now(),
        prefs: () => mercadoAtual,
        log: logMercado,
      })
    : null;
  if (mercado) await mercado.carregar();

  const receber = (e: EnvelopeValido) => {
    if (e.tipo === 'resultadoComando') {
      automacao.aoResultado(e.dados as ResultadoComando);
      mercado?.aoResultadoComando(e.dados as ResultadoComando);
      return;
    }
    app.receber(e);
    const dados = e.dados as { t?: unknown; ev?: unknown } | null;
    if (e.tipo === 'mensagem') ultimaMensagemEm = Date.now();
    if (e.tipo === 'mensagem' && dados?.t === 'market') void mercado?.receber(e.dados);
    if (e.tipo === 'mensagem' && dados?.t === 'welcome')
      window.setTimeout(() => automacao.pedirTopCatch(true), ESPERA_PEDIDO_TOP_CATCH_MS);
    if (e.tipo === 'mensagem' && dados?.t === 'batalha' && Array.isArray(dados.ev))
      automacao.aoEventosBatalha(dados.ev);
  };
  entregar = receber;
  for (const e of pendentes.splice(0)) receber(e);
  const tiqueAutomacao = window.setInterval(() => {
    try {
      automacao.tique();
    } catch (erro) {
      log.error('Falha no ciclo de automação', erroParaCtx(erro));
    }
  }, 250);

  const tiqueMercado = window.setInterval(() => {
    mercado
      ?.tique()
      .catch((erro: unknown) => log.error('Falha no ciclo do Mercado', erroParaCtx(erro)));
  }, TIQUE_MERCADO_MS);

  const checkpoint = window.setInterval(() => app.checkpoint(), 30_000);
  const listaTopCatch = window.setInterval(() => {
    if (app.semanaTopCatch() !== null && app.alvosTopCatch() === null)
      automacao.pedirTopCatch(false);
  }, INTERVALO_LISTA_TOP_CATCH_MS);
  const descarga = window.setInterval(() => void destinoBanco?.descarregar(), config.logs.flushMs);
  const backupPeriodico = window.setInterval(() => {
    if (!preferenciasAtuais.backupAutomatico || !app.rastreador.sessaoAtual) return;
    app.checkpoint();
    agendarBackup();
  }, BACKUP_PERIODICO_MS);
  window.addEventListener('pagehide', () => {
    app.checkpoint();
    void destinoBanco?.descarregar();
  });

  quandoPronto(() => {
    app.definirVersaoJogo(lerVersaoJogo(document));
    const ui = montarInterface(document, app, {
      exportarDados: () =>
        baixarJson(
          document,
          ui.raiz,
          `pokeidle-helper-dados-${Date.now()}.json`,
          app.exportarDados(),
        ),
      exportarLogs: () => {
        void (async () => {
          const logs = destinoBanco ? await destinoBanco.exportar() : [];
          baixarJson(document, ui.raiz, `pokeidle-helper-logs-${Date.now()}.json`, {
            versao,
            logs,
          });
        })();
      },
      limparHistorico: () => app.limparHistorico(),
      definirNivelLog: (nivel: NivelLog) => {
        nivelAtual = nivel;
        gerenciador.definirNivel(nivel);
        void salvarOverride({ logLevel: nivel }).catch((erro: unknown) =>
          log.warn('Falha ao salvar nível de log', erroParaCtx(erro)),
        );
      },
      nivelLog: () => nivelAtual,
      preferencias: () => preferencias,
      salvarPreferencias: (p: PreferenciasUi) => {
        preferenciasAtuais = p;
        salvarPreferencias(p);
      },
      fazerBackup: () => fazerBackup(app),
      importarBackup: (textos: string[]) =>
        importarTextos(textos, (json) => app.importarSessoes(json)),
      automacao: montarAcoesAutomacao({
        servico: automacao,
        estado,
        itens,
        preferencias: () => automacaoAtual,
        salvar: salvarPreferenciasAutomacao,
      }),
      mercado: mercado
        ? {
            modelo: () => mercado.modelo,
            assinar: (fn) => mercado.assinar(fn),
            varrer: () => mercado.varrer(),
            parar: () => mercado.parar(),
            salvar: (p) => {
              salvarPreferenciasMercado(p);
              void mercado.aoMudarPreferencias();
            },
          }
        : null,
    });
    log.info('Helper iniciado', { versao });
  });

  return () => {
    pararPonte();
    clearInterval(checkpoint);
    clearInterval(listaTopCatch);
    clearInterval(descarga);
    clearInterval(backupPeriodico);
    clearInterval(tiqueAutomacao);
    clearInterval(tiqueMercado);
  };
}

iniciar().catch((erro: unknown) => log.error('Falha ao iniciar o helper', erroParaCtx(erro)));
