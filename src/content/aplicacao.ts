import type { EnvelopeValido } from '../bridge/receptor';
import type { CatalogoEspecies, CatalogoItens } from '../domain/catalogo';
import type { EstadoJogo, Jogador } from '../domain/estadoJogo';
import type { Fases } from '../domain/medidorFases';
import { RastreadorSessao, normalizarSessao, type Sessao } from '../domain/sessao';
import type { Hunt, PokemonJogador } from '../domain/schemas';
import {
  avaliarHunt,
  melhorDoTime,
  pontuarParaHunt,
  tiposDoPokemon,
  type AvaliacaoTipo,
} from '../analysis/dicasTipo';
import { calcularAutonomia, reservasDoAuto, type Autonomia } from '../analysis/autonomia';
import { avaliarDanoRecebido, type AvaliacaoDano } from '../analysis/danoRecebido';
import {
  ajustarCurvaNivel,
  projetarProgressao,
  trechosDaHunt,
  type CurvaNivel,
  type Projecao,
  type BonusNoTempo,
} from '../analysis/curvaNivel';
import {
  efeitoNoAtivo,
  mudancaSazonal,
  type EfeitoSazonal,
  type MudancaSazonal,
} from '../analysis/diaSazonal';
import { montarHistorico, type Historico } from '../analysis/historico';
import { fatorXpTime, receptoresXp, type ReceptorXp } from '../analysis/xpShare';
import { fatorBike } from '../analysis/bicicleta';
import {
  agregarProjecoes,
  fichaDe,
  type ProjecaoHunt,
  type ProjecaoSessao,
} from '../analysis/projecao';
import type { Raridade } from '../domain/casasBikes';
import { previsaoDeNivel, type PrevisaoNivel } from '../analysis/metas';
import {
  FAIXA_NEUTRA,
  calcularMultiplicadores,
  textoBonus,
  faixaEm,
  faixasDeBonus,
  type BonusAtivo,
  type Multiplicadores,
} from '../analysis/multiplicadores';
import { montarRanking, type ResultadoRanking } from '../analysis/ranking';
import {
  itensDoMapa,
  mapaPorHunt,
  melhorHuntParaItem,
  tierEfetivo,
  type EscolhaTier,
  type LinhaMapaHunt,
} from '../analysis/drops';
import type { BossCatalogo, TierOutland } from '../domain/drops';
import type { DestinoFarm } from './automacao/farmItem';
import { agregar, taxasDe, type Precos, type Taxas } from '../analysis/taxas';
import type { Config } from '../shared/config';
import type { Logger } from '../shared/logger';
import { erroParaCtx } from '../shared/logger';
import { VERSAO_JOGO_VALIDADA } from '../shared/protocolo';
import type { Calibracao } from '../analysis/calibracao';
import { ServicoSimulacao, type AnaliseDoPokemon } from './servicoSimulacao';
import { dadosDeCombate, montarResumoSessao } from './resumoSessao';
import { lerBackup, mesclarSessoes, montarBackup, type Backup } from '../domain/backup';
import { analisarAutocatch, type AnaliseAutocatch } from '../analysis/autocatch';
import {
  amostrasDeCaptura,
  calibrarChance,
  fatorGlobalCaptura,
} from '../analysis/calibracaoCaptura';
import { analisarCaptura } from '../analysis/economia';
import { detalharSessao, type DetalheSessao } from '../analysis/detalheSessao';
import { montarTimeElementos, type TimeElementos } from '../analysis/timeElementos';
import { montarBestiario, type Bestiario } from '../analysis/bestiario';
import {
  RastreadorTopCatch,
  fimDaSemana,
  posicaoNoRanking,
  proximoMarco,
  type PosicaoTopCatch,
  type PremioMarco,
} from '../domain/topCatch';
import { alvosTopCatch, especiesAlcancaveis, type AlvoTopCatch } from '../analysis/topCatch';
import {
  lerShinyDex,
  shiniesDasSessoes,
  shiniesNuncaCapturados,
  type ShinyDaSessao,
} from '../analysis/shinies';
import { ouroPorAbate, xpDoNivel } from '../analysis/formulasJogo';
import {
  chanceMediaDaBola,
  montarEconomia,
  type ChanceDaBola,
  type Economia,
} from './servicoEconomia';
import {
  FOLGA_NIVEL_POKEMON,
  custoRefino,
  pokemonsTravados,
  progressoEvolucao,
  type PokemonTravado,
  type ProgressoEvolucao,
  type QuemGanhaXp,
  type RitmoXp,
} from '../analysis/progressao';

const AMOSTRA_RITMO_MS = 5 * 60_000;
const MS_HORA = 3_600_000;

interface RitmosDeXp {
  agora: number;
  mult: Multiplicadores;
  bonus: BonusNoTempo;
  treinador: RitmoXp;
  pokemon: RitmoXp;
}

const xpHAgora = (r: RitmoXp) => r.xpHBase * faixaEm(r.faixas, 0).faixa[r.quem];
const DIA_MS = 86_400_000;
const NOME_FRAGMENTO_OVO = 'Shiny Egg Fragment';

export interface RepositorioSessoesPorta {
  salvar(s: Sessao): Promise<unknown>;
  listar(): Promise<Sessao[]>;
  limpar(): Promise<void>;
}

export interface ItemConsumido {
  nome: string;
  qtd: number;
  custo: number;
}

export interface ItemDrop {
  nome: string;
  qtd: number;
  aCadaAbates: number | null;
}

export interface ValoresHunt {
  xp: number;
  lucro: number;
  gold: number;
  abates: number;
}

export interface ReferenciaHunt {
  outras: { xp: number[]; lucro: number[]; gold: number[]; abates: number[] };
  historico: ValoresHunt | null;
}

export interface ModeloSessao {
  huntSlug: string;
  huntNome: string;
  taxas: Taxas;
  abates: number;
  capturas: number;
  fugas: number;
  desmaios: number;
  xpPerdido: number;
  metas: { treinador: PrevisaoNivel | null; pokemon: PrevisaoNivel | null };
  consumidos: ItemConsumido[];
  drops: ItemDrop[];
  autonomia: Autonomia;
  tipo: AvaliacaoTipo | null;
  dano: AvaliacaoDano;
  referencia: ReferenciaHunt;
  fases: Fases;
  golpesDados: number;
  danoCausado: number;
  sugestao: PokemonJogador | null;
  ativo: PokemonJogador | null;
}

export interface Diagnostico {
  versao: string;
  versaoJogo: string | null;
  versaoValidada: string;
  welcome: boolean;
  especies: number;
  sessoesSalvas: number;
  eventosInvalidos: number;
  captura: Record<string, number> | null;
  ultimaMensagemEm: number | null;
  dadosAtivo: { ivs: boolean; qualidade: boolean; stats: boolean; golpes: number } | null;
}

export interface AnaliseTime {
  huntNome: string;
  huntNivel: number;
  ativoId: string | null;
  linhas: AnaliseDoPokemon[];
  calibracao: Calibracao | null;
}

export interface RefinoStat {
  stat: string;
  pontos: number;
  proximo: number;
}

export interface ModeloProgresso {
  treinador: { level: number | null; xp: number | null; xpH: number };
  ativo: {
    pokemon: PokemonJogador;
    xpH: number;
    evolucao: ProgressoEvolucao | null;
    refino: RefinoStat[];
  } | null;
  travados: PokemonTravado<PokemonJogador>[];
  ritmo: 'sessao' | 'simulado' | 'nenhum';
  ritmoTreinador: RitmoXp;
  ritmoPokemon: RitmoXp;
  bonus: { agora: number; ativos: BonusAtivo[] };
  curvaNivel: CurvaDaHunt | null;
  xpShare: ReceptorNoProgresso[];
}

export interface ReceptorNoProgresso {
  receptor: ReceptorXp;
  pokemon: PokemonJogador | null;
  xpH: number;
  previsao: PrevisaoNivel | null;
}

export interface ModeloTopCatch {
  semana: string;
  n: number;
  estreia: boolean;
  fimMs: number;
  proximo: { marco: number; faltam: number; premios: readonly PremioMarco[] } | null;
  posicao: PosicaoTopCatch | null;
  rankingEm: number | null;
  listaConhecida: boolean;
  alvos: (AlvoTopCatch & { nomes: string[] })[];
  alcancaveis: number;
  nivelTreinador: number | null;
}

export interface ShinyPendente {
  speciesId: number;
  nome: string;
  vistos: number;
}

export interface ModeloShinies {
  sessoes: (ShinyDaSessao & { especies: string[] })[];
  nuncaCapturados: ShinyPendente[];
}

export interface ModeloDrops {
  tier: TierOutland | null;
  tiers: readonly TierOutland[];
  nivelTreinador: number | null;
  linhas: LinhaMapaHunt[];
  bosses: readonly BossCatalogo[];
  itens: { chave: string; nome: string }[];
}

export interface ModeloFarm {
  bicicleta: Raridade | null;
  fatorBike: number;
  postos: number;
  comItem: number;
  pctXpShare: number;
}

export interface CurvaDaHunt {
  huntNome: string;
  tipoSazonal: string | null;
  curva: CurvaNivel;
  projecao: Projecao;
  bonus: BonusNoTempo;
}

export interface ResultadoImportacao {
  formatoValido: boolean;
  novas: number;
  atualizadas: number;
  mantidas: number;
  invalidas: number;
}

const MAX_CANDIDATOS_DO_DIA = 3;

export interface ModeloSazonal {
  tipo: string;
  fim: number | null;
  ativoDoTipo: boolean;
  mudanca: MudancaSazonal | null;
  efeitoAtivo: EfeitoSazonal | null;
  doTipo: DoTipoDoDia | null;
}

export interface DoTipoDoDia {
  pokemon: PokemonJogador;
  huntSlug: string;
  huntNome: string;
  xpH: number;
  ativoXpH: number | null;
  ativoHuntNome: string | null;
}

export interface Modelo {
  status: 'aguardando-login' | 'pronto';
  time: AnaliseTime | null;
  progresso: ModeloProgresso | null;
  economia: Economia | null;
  sessao: ModeloSessao | null;
  ranking: ResultadoRanking | null;
  nivelAtivo: number | null;
  nivelTreinador: number | null;
  avisos: string[];
  sazonal: ModeloSazonal | null;
  farm: ModeloFarm | null;
  diagnostico: Diagnostico;
}

export interface DependenciasAplicacao {
  config: Config;
  log: Logger;
  estado: EstadoJogo;
  repositorio: RepositorioSessoesPorta;
  especies: CatalogoEspecies;
  itens: CatalogoItens;
  versao: string;
  agora?: () => number;
  aoFecharSessao?: () => void;
}

export class Aplicacao {
  readonly rastreador: RastreadorSessao;
  private readonly rastreadorTopCatch = new RastreadorTopCatch();
  private readonly sessoes = new Map<string, Sessao>();
  private readonly ouvintes = new Set<() => void>();
  private readonly avisos = new Set<string>();
  private capturaStats: Record<string, number> | null = null;
  private ultimaMensagemEm: number | null = null;
  private cacheRanking: ResultadoRanking | null = null;
  private versaoJogo: string | null = null;
  private cacheTime: AnaliseTime | null = null;
  private cacheDoTipo: DoTipoDoDia | null = null;
  private cacheProjecoes = new Map<string, ProjecaoSessao>();
  private analisesValidasAte = Infinity;
  private readonly ativosLogados = new Set<string>();
  private diaCarimbado: number | null = null;
  private cacheFormulaCaptura: {
    hunts: unknown;
    valores: Map<string, number | null>;
  } = { hunts: null, valores: new Map() };
  readonly simulacao: ServicoSimulacao;
  private readonly log: Logger;

  constructor(private readonly d: DependenciasAplicacao) {
    this.log = d.log;
    this.simulacao = new ServicoSimulacao(d.estado, d.especies);
    this.rastreador = new RastreadorSessao(
      {
        pausaMaximaMs: d.config.pausaMaximaMs,
        sessaoMinimaMs: d.config.sessaoMinimaMs,
        ...(d.agora ? { agora: d.agora } : {}),
        aoSalvar: (s) => this.salvarSessao(s),
        nomeDaHunt: (slug) => d.estado.huntPorSlug(slug)?.nome,
      },
      d.log.filho('sessao'),
    );
    d.estado.inscrever(() => this.aoMudarEstado());
  }

  async carregarHistorico(): Promise<void> {
    try {
      for (const s of await this.d.repositorio.listar())
        this.sessoes.set(s.id, normalizarSessao(s));
      this.cacheRanking = null;
      this.log.info('Histórico carregado', { sessoes: this.sessoes.size });
    } catch (erro) {
      this.avisar(
        'Não foi possível ler o histórico salvo; as novas sessões continuam sendo registradas.',
      );
      this.log.error('Falha ao carregar histórico', erroParaCtx(erro));
    }
    this.notificar();
  }

  receber(envelope: EnvelopeValido): void {
    if (envelope.tipo === 'diagnostico') {
      this.capturaStats = envelope.dados as Record<string, number>;
      return;
    }
    if (envelope.tipo === 'resultadoComando') return;
    this.ultimaMensagemEm = envelope.recebidoEm;
    const tipo = this.d.estado.aplicarMensagem(envelope.dados);
    if (tipo === 'ignorada') this.receberTopCatch(envelope.dados, envelope.recebidoEm);
    if (tipo === 'batalha') {
      const eventos = (envelope.dados as { ev: unknown[] }).ev;
      this.rastreador.processarEventos(eventos, envelope.recebidoEm);
      for (const ev of eventos) this.rastreadorTopCatch.aoCapturaNova(ev, envelope.recebidoEm);
      this.registrarPokemonAtivo();
      this.notificar();
    }
    if (tipo === 'welcome') this.cacheRanking = null;
  }

  private receberTopCatch(dados: unknown, em: number): void {
    const t = (dados as { t?: unknown } | null)?.t;
    const mudou =
      t === 'topCatch'
        ? this.rastreadorTopCatch.aoResposta(dados, em)
        : t === 'ranking'
          ? this.rastreadorTopCatch.aoRanking(dados, em)
          : false;
    if (mudou) this.notificar();
  }

  private carimbarDiaSazonal() {
    const fim = this.d.estado.fimDiaSazonal;
    if (this.diaCarimbado === fim || fim === null) return;
    this.diaCarimbado = fim;
    const p = this.d.estado.parametrosCombate;
    for (const s of this.sessoes.values()) {
      if (s.sazonal || s.inicio < fim - DIA_MS || s.inicio >= fim) continue;
      const carimbada = { ...s, sazonal: { tipo: p.tipoSazonal, escudo: p.escudoSazonal } };
      this.sessoes.set(s.id, carimbada);
      this.d.repositorio.salvar(carimbada).catch((erro: unknown) =>
        this.log.warn('Falha ao gravar o dia sazonal na sessão', {
          id: s.id,
          ...erroParaCtx(erro),
        }),
      );
    }
  }

  private aoMudarEstado() {
    this.carimbarDiaSazonal();
    this.rastreadorTopCatch.aoEstado(
      this.d.estado.topCatchBruto,
      this.ultimaMensagemEm ?? (this.d.agora ?? Date.now)(),
    );
    const j = this.d.estado.jogador();
    if (j) {
      const slug = j.noCentro ? null : j.huntSlug;
      this.rastreador.definirHunt(slug, undefined, this.ultimaMensagemEm ?? undefined);
      this.registrarPokemonAtivo();
    }
    this.cacheRanking = null;
    this.notificar();
  }

  private registrarPokemonAtivo() {
    const p = this.d.estado.parametrosCombate;
    this.rastreador.registrarSazonal({ tipo: p.tipoSazonal, escudo: p.escudoSazonal });
    this.rastreador.registrarBicicleta(this.d.estado.jogador()?.bicicleta ?? null);
    const agora = this.ultimaMensagemEm ?? (this.d.agora ?? Date.now)();
    const m = calcularMultiplicadores({ agora, ...this.d.estado.bonus(agora) });
    this.rastreador.registrarBonus({
      xpTreinador: m.xpTreinador,
      xpPokemon: m.xpPokemon,
      lootPct: m.bonusLootPct,
      ativos: m.ativos.map(textoBonus),
    });
    const pk = this.d.estado.pokemonAtivo();
    if (!pk) return;
    if (!this.ativosLogados.has(String(pk.id))) {
      this.ativosLogados.add(String(pk.id));
      this.log.info(
        'Dados de combate do ativo',
        dadosDeCombate(pk, this.d.especies.obter(pk.speciesId)),
      );
    }
    this.rastreador.registrarPokemon({
      id: String(pk.id),
      ...(pk.speciesId !== undefined ? { speciesId: pk.speciesId } : {}),
      ...(pk.level !== undefined ? { level: pk.level } : {}),
    });
    this.rastreador.registrarFicha(fichaDe(pk));
  }

  private salvarSessao(s: Sessao) {
    this.sessoes.set(s.id, s);
    this.cacheRanking = null;
    if (!s.aberta) {
      this.logarResumo(s);
      this.d.aoFecharSessao?.();
    }
    this.d.repositorio.salvar(s).catch((erro: unknown) => {
      this.avisar('Falha ao salvar uma sessão no navegador. Exporte seus dados por segurança.');
      this.log.error('Falha ao persistir sessão', { id: s.id, ...erroParaCtx(erro) });
    });
  }

  private logarResumo(s: Sessao) {
    try {
      const estado = this.d.estado;
      const hunt = estado.huntPorSlug(s.huntSlug);
      const agora = (this.d.agora ?? Date.now)();
      const calibracao = this.simulacao.calibracao([...this.sessoes.values()]);
      const pk = s.pokemon
        ? {
            ...(estado.jogador()?.pokemons.find((p) => String(p.id) === s.pokemon?.id) ?? {
              id: s.pokemon.id,
            }),
            ...(s.pokemon.speciesId !== undefined ? { speciesId: s.pokemon.speciesId } : {}),
            ...(s.pokemon.level !== undefined
              ? {
                  level: Math.round(
                    (s.pokemon.level + (s.pokemon.levelFinal ?? s.pokemon.level)) / 2,
                  ),
                }
              : {}),
            stats: undefined,
            maxHp: undefined,
          }
        : null;
      const simulado =
        pk && hunt ? (this.simulacao.simuladorPara(pk, calibracao?.ajustes)?.(hunt) ?? null) : null;
      this.log.info(
        'Resumo da sessão',
        montarResumoSessao({
          sessao: s,
          huntNivel: hunt?.nivel ?? null,
          especie: this.d.especies.obter(s.pokemon?.speciesId),
          taxas: taxasDe(s, this.precos()),
          simulado,
          calibracao,
          parametros: estado.parametrosCombate,
          multiplicadores: calcularMultiplicadores({ agora, ...estado.bonus(agora) }),
        }),
      );
    } catch (erro) {
      this.log.error('Falha ao montar o resumo da sessão', erroParaCtx(erro));
    }
  }

  checkpoint(): void {
    this.rastreador.checkpoint();
  }

  definirVersaoJogo(versao: string | null): void {
    this.versaoJogo = versao;
    if (versao === null) {
      this.log.warn('Versão do jogo não identificada na página', {
        validada: VERSAO_JOGO_VALIDADA,
      });
    } else if (versao !== VERSAO_JOGO_VALIDADA) {
      this.log.warn('Jogo em versão diferente da validada', {
        versaoJogo: versao,
        validada: VERSAO_JOGO_VALIDADA,
      });
    } else {
      this.log.info('Versão do jogo confere com a validada', { versaoJogo: versao });
    }
    this.notificar();
  }

  precos(): Precos {
    return {
      bola: (id) => this.d.estado.bolas.get(id)?.priceGold ?? 0,
      item: (id) =>
        this.d.itens.obter(id)?.npcPrice ?? this.d.estado.itensJogo.get(id)?.npcPrice ?? 0,
    };
  }

  melhoresHuntsPara(pokemonId: string, criterio: 'xp' | 'gold', limite = 10) {
    const estado = this.d.estado;
    const pk = estado.jogador()?.pokemons.find((p) => String(p.id) === pokemonId);
    if (!pk) return [];
    const agora = (this.d.agora ?? Date.now)();
    const nivelTreinador = estado.jogador()?.level;
    return this.simulacao.melhoresHunts(
      pk,
      estado.hunts.filter((h) => nivelTreinador === undefined || h.nivel <= nivelTreinador),
      criterio,
      limite,
      this.cacheRanking?.calibracao ?? this.simulacao.calibracao([...this.sessoes.values()]),
      calcularMultiplicadores({ agora, ...estado.bonus(agora) }),
    );
  }

  private referenciaDaHunt(slug: string, idAtual: string, precos: Precos): ReferenciaHunt {
    const nivelTreinador = this.d.estado.jogador()?.level;
    const outras = (this.cacheRanking?.linhas ?? []).filter(
      (l) => l.slug !== slug && (nivelTreinador === undefined || l.nivel <= nivelTreinador),
    );
    const anteriores = [...this.sessoes.values()].filter(
      (s) => s.huntSlug === slug && s.id !== idAtual && s.msAtivo > 0,
    );
    const t = anteriores.length ? taxasDe(agregar(anteriores), precos) : null;
    return {
      outras: {
        xp: outras.map((l) => l.xpH),
        lucro: outras.map((l) => l.lucroH ?? l.goldH),
        gold: outras.map((l) => l.goldH),
        abates: outras.map((l) => l.abatesH),
      },
      historico: t
        ? { xp: t.xpPokemonH, lucro: t.lucroLiquidoH, gold: t.goldH, abates: t.abatesH }
        : null,
    };
  }

  private sessaoAoVivo(): Sessao | null {
    return this.rastreador.sessaoAoVivo((this.d.agora ?? Date.now)());
  }

  private montarEconomiaAtual(): Economia | null {
    const estado = this.d.estado;
    const jogador = estado.jogador();
    const atual = this.sessaoAoVivo();
    const hunt = estado.huntPorSlug(atual?.huntSlug ?? jogador?.huntSlug);
    if (!hunt || !jogador) return null;
    const taxas = atual && atual.msAtivo >= AMOSTRA_RITMO_MS ? taxasDe(atual, this.precos()) : null;
    const ativoId = jogador.activeId;
    const simulado = this.cacheTime?.linhas.find((l) => String(l.pokemon.id) === ativoId);
    const idFragmento = this.d.itens.porNome(NOME_FRAGMENTO_OVO)?.id;
    const economia = montarEconomia({
      hunt,
      todasHunts: estado.hunts,
      especies: this.d.especies,
      bolas: [...estado.bolas.values()],
      inventarioBolas: jogador.bolas,
      captura: estado.captura,
      chanceShiny: estado.chanceShiny,
      abatesH: taxas?.abatesH ?? simulado?.abatesH ?? 0,
      fonteRitmo: taxas ? 'sessao' : simulado ? 'simulado' : 'nenhum',
      sessao: atual
        ? {
            capturas: atual.capturas,
            fugas: atual.fugas,
            bolasUsadas: Object.values(atual.bolas).reduce((a, b) => a + b, 0),
            msAtivo: atual.msAtivo,
          }
        : null,
      fragmentosOvo: idFragmento !== undefined ? (jogador.itens[String(idFragmento)] ?? 0) : 0,
    });
    const calibracao = this.calibracaoCaptura(atual);
    const fator = calibracao.fator.fator;
    const chancesNaHunt: ChanceDaBola[] = [...estado.bolas.values()]
      .filter((b) => (b.catchRate ?? 0) > 0)
      .map((b) => ({
        bolaId: b.id,
        nome: b.name ?? b.nome ?? `Bola ${b.id}`,
        preco: b.priceGold ?? 0,
        ...calibrarChance(
          chanceMediaDaBola(economia.capturas, b.id),
          calibracao.amostras.find((a) => a.huntSlug === hunt.slug && a.bolaId === b.id),
          fator,
        ),
      }));
    const comCalibracao = { ...economia, chancesNaHunt, fatorCaptura: calibracao.fator };
    return { ...comCalibracao, autocatch: this.autocatchDaHunt(hunt, atual, comCalibracao) };
  }

  private formulaDeCaptura(slug: string, bolaId: number): number | null {
    const estado = this.d.estado;
    if (this.cacheFormulaCaptura.hunts !== estado.hunts)
      this.cacheFormulaCaptura = { hunts: estado.hunts, valores: new Map() };
    const chave = `${slug}|${bolaId}`;
    const valores = this.cacheFormulaCaptura.valores;
    if (!valores.has(chave)) {
      const hunt = estado.huntPorSlug(slug);
      valores.set(
        chave,
        hunt
          ? chanceMediaDaBola(
              analisarCaptura(
                hunt,
                this.d.especies,
                [...estado.bolas.values()],
                estado.captura,
                estado.hunts,
              ),
              bolaId,
            )
          : null,
      );
    }
    return valores.get(chave) ?? null;
  }

  private calibracaoCaptura(atual: Sessao | null) {
    const sessoes = [...this.sessoes.values()].filter((s) => s.id !== atual?.id);
    if (atual) sessoes.push(atual);
    const amostras = amostrasDeCaptura(sessoes);
    return { amostras, fator: fatorGlobalCaptura(amostras, (h, b) => this.formulaDeCaptura(h, b)) };
  }

  private autocatchDaHunt(
    hunt: Hunt,
    atual: Sessao | null,
    economia: Economia,
  ): AnaliseAutocatch | null {
    const estado = this.d.estado;
    const jogador = estado.jogador();
    const ativo = estado.pokemonAtivo();
    const sessoes = [...this.sessoes.values()].filter(
      (s) => s.huntSlug === hunt.slug && s.id !== atual?.id,
    );
    if (atual?.huntSlug === hunt.slug) sessoes.push(atual);
    const curva = ativo ? this.curvaDaHunt(hunt, ativo, atual, jogador?.level) : null;
    const abatesHSem = curva?.projecao.atual.abatesH ?? economia.abatesH;
    if (!(abatesHSem > 0)) return null;
    const agora = (this.d.agora ?? Date.now)();
    const mult = calcularMultiplicadores({ agora, ...estado.bonus(agora) });
    const usadas = new Map<number, number>();
    for (const s of sessoes)
      for (const [id, q] of Object.entries(s.bolas))
        usadas.set(Number(id), (usadas.get(Number(id)) ?? 0) + q);
    const maisUsada = [...usadas].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const precos = this.precos();
    return analisarAutocatch({
      sessoes,
      precoBola: precos.bola,
      xpPorAbate: curva?.curva.xpPorAbate ?? xpDoNivel(hunt.nivel) * mult.xpPokemon,
      ouroPorAbate: curva?.curva.ouroPorAbate ?? ouroPorAbate(hunt.nivel, mult.bonusLootPct),
      abatesHSem,
      chanceCalibrada:
        economia.chancesNaHunt.find((c) => c.bolaId === maisUsada)?.calibrada ??
        chanceMediaDaBola(economia.capturas, maisUsada),
      pokemonId: ativo ? String(ativo.id) : undefined,
    });
  }

  private montarProgresso(): ModeloProgresso | null {
    const estado = this.d.estado;
    const jogador = estado.jogador();
    if (!jogador) return null;
    const ativo = estado.pokemonAtivo() ?? null;
    const atual = this.sessaoAoVivo();
    const taxas = atual && atual.msAtivo >= AMOSTRA_RITMO_MS ? taxasDe(atual, this.precos()) : null;
    const simulado = this.cacheTime?.linhas.find(
      (l) => ativo && String(l.pokemon.id) === String(ativo.id),
    );
    const ritmo = taxas ? 'sessao' : simulado ? 'simulado' : 'nenhum';
    const hunt = estado.huntPorSlug(atual?.huntSlug ?? jogador.huntSlug);
    const ritmos = this.ritmosDeXp(hunt, taxas?.abatesH ?? simulado?.abatesH ?? 0, {
      xpTreinador: taxas?.xpTreinadorH ?? simulado?.xpTreinadorH ?? 0,
      xpPokemon: taxas?.xpPokemonH ?? simulado?.xpPokemonH ?? 0,
    });
    const xpTreinadorH = xpHAgora(ritmos.treinador);
    const xpPokemonH = xpHAgora(ritmos.pokemon);
    const especie = this.d.especies.obter(ativo?.speciesId);
    const xpPorAbate = ritmos.bonus.xpBasePorAbate * ritmos.mult.xpPokemon;
    return {
      treinador: { level: jogador.level ?? null, xp: jogador.xp ?? null, xpH: xpTreinadorH },
      ativo: ativo
        ? {
            pokemon: ativo,
            xpH: xpPokemonH,
            evolucao: especie
              ? progressoEvolucao(ativo, especie, xpPorAbate, ritmos.pokemon)
              : null,
            refino: Object.entries(ativo.refino ?? {}).map(([stat, pontos]) => ({
              stat,
              pontos,
              proximo: custoRefino(pontos).proximo,
            })),
          }
        : null,
      travados: pokemonsTravados(jogador.pokemons, jogador, ritmos.treinador),
      xpShare: receptoresXp(jogador).map((receptor) => {
        const pokemon = jogador.pokemons.find((p) => String(p.id) === receptor.pokemonId) ?? null;
        const ritmo = { ...ritmos.pokemon, xpHBase: ritmos.pokemon.xpHBase * receptor.pct };
        return {
          receptor,
          pokemon,
          xpH: xpPokemonH * receptor.pct,
          previsao: pokemon ? previsaoDeNivel(pokemon, ritmo) : null,
        };
      }),
      ritmo,
      ritmoTreinador: ritmos.treinador,
      ritmoPokemon: ritmos.pokemon,
      bonus: { agora: ritmos.agora, ativos: ritmos.mult.ativos },
      curvaNivel: ativo && hunt ? this.curvaDaHunt(hunt, ativo, atual, jogador.level) : null,
    };
  }

  private curvaDaHunt(
    hunt: Hunt,
    ativo: PokemonJogador,
    atual: Sessao | null,
    nivelTreinador: number | undefined,
  ): CurvaDaHunt | null {
    if (ativo.level === undefined) return null;
    const tipoSazonal = this.d.estado.parametrosCombate.tipoSazonal ?? null;
    const trechos = trechosDaHunt(this.sessoes.values(), atual, {
      huntSlug: hunt.slug,
      pokemonId: String(ativo.id),
      tipoSazonal,
    });
    const ajustada = ajustarCurvaNivel(trechos);
    if (!ajustada) return null;
    const { bonus, mult } = this.ritmosDeXp(hunt, 0, { xpTreinador: 0, xpPokemon: 0 });
    const curva = { ...ajustada, xpPorAbate: bonus.xpBasePorAbate * mult.xpPokemon };
    const limite = nivelTreinador !== undefined ? nivelTreinador + FOLGA_NIVEL_POKEMON : null;
    return {
      huntNome: hunt.nome || hunt.slug,
      tipoSazonal,
      curva,
      projecao: projetarProgressao(curva, { nivel: ativo.level, xp: ativo.xp }, limite, bonus),
      bonus,
    };
  }

  private ritmosDeXp(
    hunt: Hunt | undefined,
    abatesH: number,
    medido: Record<QuemGanhaXp, number>,
  ): RitmosDeXp {
    const agora = (this.d.agora ?? Date.now)();
    const entrada = { agora, ...this.d.estado.bonus(agora) };
    const mult = calcularMultiplicadores(entrada);
    const faixas = faixasDeBonus(entrada);
    const xpBasePorAbate = hunt ? xpDoNivel(hunt.nivel) : 0;
    const xpHBase = abatesH > 0 ? abatesH * xpBasePorAbate : 0;
    const ritmo = (quem: QuemGanhaXp): RitmoXp =>
      xpHBase > 0
        ? { xpHBase, faixas, quem }
        : { xpHBase: Math.max(0, medido[quem]), faixas: [FAIXA_NEUTRA], quem };
    return {
      agora,
      mult,
      bonus: { xpBasePorAbate, faixas },
      treinador: ritmo('xpTreinador'),
      pokemon: ritmo('xpPokemon'),
    };
  }

  private recalcularAnalises(precos: Precos): void {
    const estado = this.d.estado;
    const jogador = estado.jogador();
    const ativo = estado.pokemonAtivo();
    const agora = (this.d.agora ?? Date.now)();
    const sessoes = [...this.sessoes.values()];
    const entradaBonus = { agora, ...estado.bonus(agora) };
    const multiplicadores = calcularMultiplicadores(entradaBonus);
    this.analisesValidasAte = agora + (faixasDeBonus(entradaBonus)[0]?.horas ?? Infinity) * MS_HORA;
    const calibracao = this.simulacao.calibracao(sessoes);
    const projecoes = this.calcularProjecoes(sessoes, calibracao, ativo);
    const simular = ativo ? this.simulacao.simuladorPara(ativo, calibracao?.ajustes) : null;
    const simularCru = ativo
      ? this.simulacao.simuladorPara(ativo, {
          ...calibracao?.ajustes,
          tipoSazonal: null,
          escudoSazonal: false,
        })
      : null;
    this.cacheRanking = montarRanking({
      hunts: estado.hunts,
      sessoes,
      catalogo: this.d.especies,
      tabela: estado.tabelaTipos,
      ...(ativo ? { ativo } : {}),
      time: jogador?.pokemons ?? [],
      precos,
      amostraMinimaMs: this.d.config.amostraMinimaMs,
      multiplicadores,
      ...(simular ? { simular } : {}),
      ...(simularCru ? { simularCru } : {}),
      preferirSimulacao: true,
      projecoes,
      calibracao,
      ...(estado.parametrosCombate.tipoSazonal
        ? { tipoSazonal: estado.parametrosCombate.tipoSazonal }
        : {}),
      ...(jogador
        ? {
            fatorBikeAtual: this.simulacao.fatorBikeAtual(),
            fatorXpTime: fatorXpTime(receptoresXp(jogador)),
          }
        : {}),
    });
    const slug = this.rastreador.sessaoAtual?.huntSlug ?? jogador?.huntSlug ?? null;
    const hunt = estado.huntPorSlug(slug);
    this.cacheTime =
      hunt && jogador
        ? {
            huntNome: hunt.nome || hunt.slug,
            huntNivel: hunt.nivel,
            ativoId: jogador.activeId ?? null,
            linhas: this.simulacao.analisarTime(
              hunt,
              this.simulacao.equipe(jogador),
              calibracao,
              multiplicadores,
            ),
            calibracao,
          }
        : null;
    this.cacheDoTipo = jogador
      ? this.melhorDoTipoDoDia(jogador, ativo ?? null, calibracao, multiplicadores)
      : null;
  }

  private calcularProjecoes(
    sessoes: readonly Sessao[],
    calibracao: Calibracao | null,
    ativo: PokemonJogador | undefined,
  ): Map<string, ProjecaoHunt> {
    this.cacheProjecoes = new Map();
    const porHunt = new Map<string, { msAtivo: number; fim: number; projecao: ProjecaoSessao }[]>();
    for (const s of sessoes) {
      const propria = this.simulacao.projetar(s, calibracao);
      if (propria) this.cacheProjecoes.set(s.id, propria);
      const mesmoPokemon = !ativo || s.pokemon?.id === String(ativo.id);
      const projecao = mesmoPokemon ? propria : this.simulacao.projetar(s, calibracao, ativo);
      if (!projecao) continue;
      const lista = porHunt.get(s.huntSlug) ?? [];
      lista.push({ msAtivo: s.msAtivo, fim: s.fim, projecao });
      porHunt.set(s.huntSlug, lista);
    }
    const saida = new Map<string, ProjecaoHunt>();
    for (const [slug, lista] of porHunt) {
      const p = agregarProjecoes(lista, (this.d.agora ?? Date.now)());
      if (p) saida.set(slug, p);
    }
    return saida;
  }

  private melhorDoTipoDoDia(
    jogador: Jogador,
    ativo: PokemonJogador | null,
    calibracao: Calibracao | null,
    mult: Multiplicadores,
  ): DoTipoDoDia | null {
    const estado = this.d.estado;
    const tipo = estado.parametrosCombate.tipoSazonal;
    if (!tipo) return null;
    const nivel = jogador.level;
    const hunts = estado.hunts.filter((h) => nivel === undefined || h.nivel <= nivel);
    const limitePokemon = nivel !== undefined ? nivel + FOLGA_NIVEL_POKEMON : Infinity;
    const candidatos = jogador.pokemons
      .filter((p) => String(p.id) !== String(ativo?.id))
      .filter((p) => (p.level ?? 0) <= limitePokemon)
      .filter((p) => tiposDoPokemon(p, this.d.especies)?.defesa.includes(tipo) ?? false)
      .toSorted((a, b) => (b.level ?? 0) - (a.level ?? 0))
      .slice(0, MAX_CANDIDATOS_DO_DIA);
    let melhor: Omit<DoTipoDoDia, 'ativoXpH' | 'ativoHuntNome'> | null = null;
    for (const pokemon of candidatos) {
      const [top] = this.simulacao.melhoresHunts(pokemon, hunts, 'xp', 1, calibracao, mult);
      if (top && (!melhor || top.xpPokemonH > melhor.xpH))
        melhor = { pokemon, huntSlug: top.slug, huntNome: top.nome, xpH: top.xpPokemonH };
    }
    if (!melhor) return null;
    const doAtivo = ativo
      ? this.simulacao.melhoresHunts(ativo, hunts, 'xp', 1, calibracao, mult)[0]
      : undefined;
    return {
      ...melhor,
      ativoXpH: doAtivo?.xpPokemonH ?? null,
      ativoHuntNome: doAtivo?.nome ?? null,
    };
  }

  private montarSazonal(ativo: PokemonJogador | null): ModeloSazonal | null {
    const tipo = this.d.estado.parametrosCombate.tipoSazonal;
    if (!tipo) return null;
    const fim = this.d.estado.fimDiaSazonal;
    const tipos = tiposDoPokemon(ativo ?? undefined, this.d.especies)?.defesa ?? [];
    const mudanca = mudancaSazonal([...this.sessoes.values()], tipo, fim);
    return {
      tipo,
      fim,
      ativoDoTipo: tipos.includes(tipo),
      mudanca,
      efeitoAtivo: mudanca ? efeitoNoAtivo(tipos, mudanca) : null,
      doTipo: this.cacheDoTipo,
    };
  }

  modelo(): Modelo {
    const estado = this.d.estado;
    const jogador = estado.jogador();
    const ativo = estado.pokemonAtivo() ?? null;
    const precos = this.precos();
    const atual = this.sessaoAoVivo();
    if ((this.d.agora ?? Date.now)() >= this.analisesValidasAte) this.cacheRanking = null;
    if (estado.recebeuWelcome && !this.cacheRanking) this.recalcularAnalises(precos);
    const melhorSimulado = this.cacheTime?.linhas[0]?.pokemon ?? null;
    let sessao: ModeloSessao | null = null;
    if (atual) {
      const hunt = estado.huntPorSlug(atual.huntSlug);
      const tipo = hunt
        ? avaliarHunt(
            hunt,
            tiposDoPokemon(ativo ?? undefined, this.d.especies),
            this.d.especies,
            estado.tabelaTipos,
          )
        : null;
      const sugestao = hunt
        ? melhorDoTime(hunt, jogador?.pokemons ?? [], this.d.especies, estado.tabelaTipos)
        : null;
      const consumidos = (
        mapa: Record<string, number>,
        preco: (id: number) => number,
        rotulo: (id: string) => string,
      ) =>
        Object.entries(mapa).map(([id, qtd]) => ({
          nome: rotulo(id),
          qtd,
          custo: preco(Number(id)) * qtd,
        }));
      const taxas = taxasDe(atual, precos);
      const ritmos = this.ritmosDeXp(hunt, taxas.abatesH, {
        xpTreinador: taxas.xpTreinadorH,
        xpPokemon: taxas.xpPokemonH,
      });
      sessao = {
        huntSlug: atual.huntSlug,
        huntNome: atual.huntNome,
        taxas,
        abates: atual.abates,
        capturas: atual.capturas,
        fugas: atual.fugas,
        desmaios: atual.desmaios,
        xpPerdido: atual.xpPerdido,
        metas: {
          treinador: previsaoDeNivel(jogador ?? undefined, ritmos.treinador),
          pokemon: previsaoDeNivel(ativo ?? undefined, ritmos.pokemon),
        },
        consumidos: [
          ...consumidos(atual.pocoes, precos.item, (id) => this.d.itens.nome(id)),
          ...consumidos(atual.revives, precos.item, (id) => this.d.itens.nome(id)),
          ...consumidos(
            atual.bolas,
            precos.bola,
            (id) => estado.bolas.get(Number(id))?.name ?? `Bola ${id}`,
          ),
        ],
        drops: Object.entries(atual.drops)
          .map(([chave, d]) => ({
            nome: d.nome ?? this.d.itens.nome(chave),
            qtd: d.qtd,
            aCadaAbates: d.qtd > 0 ? atual.abates / d.qtd : null,
          }))
          .toSorted((a, b) => b.qtd - a.qtd),
        autonomia: calcularAutonomia({
          msAtivo: atual.msAtivo,
          consumo: atual,
          estoque: { itens: jogador?.itens ?? {}, bolas: jogador?.bolas ?? {} },
          reservas: reservasDoAuto(
            jogador?.itens ?? {},
            jogador?.automacao,
            (id) =>
              estado.itensJogo.get(Number(id))?.category ??
              this.d.itens.obter(Number(id))?.category,
          ),
          nome: (categoria, id) =>
            categoria === 'bola'
              ? (estado.bolas.get(Number(id))?.name ?? `Bola ${id}`)
              : this.d.itens.nome(id),
        }),
        tipo,
        dano: avaliarDanoRecebido(atual),
        referencia: this.referenciaDaHunt(atual.huntSlug, atual.id, precos),
        fases: atual.fases,
        golpesDados: atual.golpesDados,
        danoCausado: atual.danoCausado,
        sugestao: this.cacheTime?.linhas.length
          ? melhorSimulado && ativo && String(melhorSimulado.id) !== String(ativo.id)
            ? melhorSimulado
            : null
          : sugestao &&
              ativo &&
              hunt &&
              String(sugestao.pokemon.id) !== String(ativo.id) &&
              sugestao.pontuacao > (tipo ? (pontuarParaHunt(tipo, ativo.level, hunt) ?? 0) : 0)
            ? sugestao.pokemon
            : null,
        ativo,
      };
    }
    return {
      status: estado.recebeuWelcome ? 'pronto' : 'aguardando-login',
      time: estado.recebeuWelcome ? this.cacheTime : null,
      progresso: estado.recebeuWelcome ? this.montarProgresso() : null,
      economia: estado.recebeuWelcome ? this.montarEconomiaAtual() : null,
      sessao,
      ranking: estado.recebeuWelcome ? this.cacheRanking : null,
      nivelAtivo: ativo?.level ?? null,
      nivelTreinador: jogador?.level ?? null,
      avisos: [...this.avisos],
      sazonal: this.montarSazonal(ativo),
      farm: jogador ? montarFarm(jogador) : null,
      diagnostico: {
        versao: this.d.versao,
        versaoJogo: this.versaoJogo,
        versaoValidada: VERSAO_JOGO_VALIDADA,
        welcome: estado.recebeuWelcome,
        especies: this.d.especies.tamanho,
        sessoesSalvas: this.sessoes.size,
        eventosInvalidos: this.rastreador.eventosInvalidos,
        captura: this.capturaStats,
        ultimaMensagemEm: this.ultimaMensagemEm,
        dadosAtivo: ativo
          ? {
              ivs: !!ativo.ivs,
              qualidade: ativo.quality !== undefined,
              stats: !!ativo.stats,
              golpes: this.d.especies.obter(ativo.speciesId)?.golpes.length ?? 0,
            }
          : null,
      },
    };
  }

  private rankingAtual(): ResultadoRanking | null {
    if ((this.d.agora ?? Date.now)() >= this.analisesValidasAte) this.cacheRanking = null;
    if (this.d.estado.recebeuWelcome && !this.cacheRanking) this.recalcularAnalises(this.precos());
    return this.cacheRanking;
  }

  private itemPorNome(nome: string): { id: number; name: string } | undefined {
    const doCatalogo = this.d.itens.porNome(nome);
    if (doCatalogo) return doCatalogo;
    const alvo = nome.trim().toLowerCase();
    for (const i of this.d.estado.itensJogo.values()) if (i.name.toLowerCase() === alvo) return i;
    return undefined;
  }

  drops(escolha: EscolhaTier): ModeloDrops {
    const estado = this.d.estado;
    const nivel = estado.jogador()?.level;
    const { tiers, bosses } = estado.drops;
    const tier = tierEfetivo(tiers, escolha, nivel);
    const abates = new Map(
      (this.rankingAtual()?.linhas ?? []).map((l) => [l.slug, l.abatesH] as const),
    );
    const linhas = mapaPorHunt(estado.hunts, abates, nivel, {
      especies: this.d.especies,
      itemPorNome: (n) => this.itemPorNome(n),
      parametros: estado.drops,
      tier,
    });
    return {
      tier,
      tiers,
      nivelTreinador: nivel ?? null,
      linhas,
      bosses,
      itens: itensDoMapa(linhas, bosses),
    };
  }

  semanaTopCatch(): string | null {
    return this.rastreadorTopCatch.situacao()?.semana ?? null;
  }

  alvosTopCatch(pulados: ReadonlySet<string> = new Set()): AlvoTopCatch[] | null {
    const s = this.rastreadorTopCatch.situacao();
    if (!s?.especies) return null;
    return alvosTopCatch(
      this.d.estado.hunts,
      this.d.estado.jogador()?.level ?? null,
      s.especies,
      pulados,
    );
  }

  topCatch(): ModeloTopCatch | null {
    this.rastreadorTopCatch.verificarVirada((this.d.agora ?? Date.now)());
    const s = this.rastreadorTopCatch.situacao();
    if (!s) return null;
    const j = this.d.estado.jogador();
    const nivel = j?.level ?? null;
    const marco = proximoMarco(s.n);
    const ranking = s.ranking?.semana === s.semana ? s.ranking : null;
    return {
      semana: s.semana,
      n: s.n,
      estreia: s.estreia,
      fimMs: fimDaSemana(s.semana),
      proximo: marco
        ? { marco: marco.marco, faltam: marco.marco - s.n, premios: marco.premios }
        : null,
      posicao:
        ranking && s.n > 0 ? posicaoNoRanking(s.n, ranking.linhas, j?.nick, nivel ?? 0) : null,
      rankingEm: ranking?.em ?? null,
      listaConhecida: s.especies !== null,
      alvos: alvosTopCatch(this.d.estado.hunts, nivel, s.especies ?? new Set()).map((a) => ({
        ...a,
        nomes: a.faltam.map((id) => this.d.especies.obter(id)?.nome ?? `#${id}`),
      })),
      alcancaveis: especiesAlcancaveis(this.d.estado.hunts, nivel),
      nivelTreinador: nivel,
    };
  }

  shinies(): ModeloShinies {
    const estado = this.d.estado;
    const todas = new Map(this.sessoes);
    const viva = this.sessaoAoVivo();
    if (viva) todas.set(viva.id, viva);
    const nome = (id: number) => this.d.especies.obter(id)?.nome ?? `#${id}`;
    return {
      sessoes: shiniesDasSessoes(todas.values()).map((s) => ({
        ...s,
        especies: (estado.huntPorSlug(s.huntSlug)?.especies ?? []).map((e) => nome(e.pokeId)),
      })),
      nuncaCapturados: shiniesNuncaCapturados(lerShinyDex(estado.pokedexBruto)).map((d) => ({
        speciesId: d.speciesId,
        nome: nome(d.speciesId),
        vistos: d.vistos,
      })),
    };
  }

  destinoFarm(item: string, escolha: EscolhaTier): DestinoFarm | null {
    const m = this.drops(escolha);
    const melhor = melhorHuntParaItem(item, m.linhas);
    if (!melhor) return null;
    return { slug: melhor.linha.slug, tier: melhor.linha.outland ? (m.tier?.tier ?? null) : null };
  }

  timeElementos(nivelMinimo = 0): TimeElementos | null {
    const estado = this.d.estado;
    const j = estado.jogador();
    if (!j || !estado.recebeuWelcome) return null;
    return montarTimeElementos({
      pokemons: j.pokemons,
      activeId: j.activeId,
      catalogo: this.d.especies,
      tabela: estado.tabelaTipos,
      hunts: estado.hunts,
      nivelTreinador: j.level ?? null,
      nivelMinimo,
    });
  }

  bestiario(): Bestiario | null {
    const estado = this.d.estado;
    if (!estado.recebeuWelcome) return null;
    const sessoes = new Map(this.sessoes);
    const viva = this.sessaoAoVivo();
    if (viva) sessoes.set(viva.id, viva);
    return montarBestiario({
      hunts: estado.hunts,
      catalogo: this.d.especies,
      pokedex: estado.pokedexBruto,
      sessoes: sessoes.values(),
    });
  }

  nomeEspecie(id: number | undefined): string {
    return this.d.especies.obter(id)?.nome ?? (id === undefined ? '?' : `#${id}`);
  }

  detalheSessao(id: string): DetalheSessao | null {
    const viva = this.sessaoAoVivo();
    const s = viva?.id === id ? viva : this.sessoes.get(id);
    if (!s) return null;
    const estado = this.d.estado;
    return detalharSessao(s, this.precos(), {
      bola: (b) => {
        const bola = estado.bolas.get(b);
        return bola?.nome ?? bola?.name ?? `Bola ${b}`;
      },
      item: (i) => this.d.itens.nome(String(i)),
      especie: (e) => this.d.especies.obter(e)?.nome ?? `#${e}`,
    });
  }

  historico(filtroSlug?: string, limite?: number): Historico {
    this.rankingAtual();
    return montarHistorico([...this.sessoes.values()], this.precos(), filtroSlug, limite, (s) => {
      const p = this.cacheProjecoes.get(s.id);
      const hunt = this.d.estado.huntPorSlug(s.huntSlug);
      if (!p || !hunt) return null;
      return {
        xpCruH: p.abatesHAgora * xpDoNivel(hunt.nivel),
        nivelEpoca: p.nivelEpoca,
        nivelAgora: p.nivelAgora,
        reconstruida: p.reconstruida,
      };
    });
  }

  async importarSessoes(json: unknown): Promise<ResultadoImportacao> {
    const leitura = lerBackup(json);
    if (!leitura.formatoValido)
      return { formatoValido: false, novas: 0, atualizadas: 0, mantidas: 0, invalidas: 0 };
    const antes = new Map(this.sessoes);
    const r = mesclarSessoes(this.sessoes, leitura.sessoes);
    const mudaram = [...this.sessoes.values()].filter((s) => antes.get(s.id) !== s);
    for (const s of mudaram) await this.d.repositorio.salvar(s);
    this.cacheRanking = null;
    this.log.info('Backup importado', { ...r, invalidas: leitura.invalidas });
    this.notificar();
    return { formatoValido: true, ...r, invalidas: leitura.invalidas };
  }

  backupCompleto(): Backup {
    return montarBackup(
      [...this.sessoes.values()].toSorted((a, b) => a.inicio - b.inicio),
      this.d.versao,
      (this.d.agora ?? Date.now)(),
    );
  }

  exportarDados(): { versao: string; exportadoEm: number; sessoes: Sessao[] } {
    return {
      versao: this.d.versao,
      exportadoEm: (this.d.agora ?? Date.now)(),
      sessoes: [...this.sessoes.values()],
    };
  }

  async limparHistorico(): Promise<void> {
    await this.d.repositorio.limpar();
    this.sessoes.clear();
    this.cacheRanking = null;
    this.log.info('Histórico apagado pelo usuário');
    this.notificar();
  }

  avisar(msg: string): void {
    this.avisos.add(msg);
    this.notificar();
  }

  inscrever(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private notificar() {
    for (const fn of this.ouvintes) {
      try {
        fn();
      } catch (erro) {
        this.log.error('Falha ao atualizar a interface', erroParaCtx(erro));
      }
    }
  }
}

function montarFarm(j: Jogador): ModeloFarm {
  const receptores = receptoresXp(j);
  return {
    bicicleta: j.bicicleta,
    fatorBike: fatorBike(j.bicicleta),
    postos: receptores.filter((r) => r.fonte === 'casa').length,
    comItem: receptores.filter((r) => r.fonte === 'item').length,
    pctXpShare: fatorXpTime(receptores) - 1,
  };
}
