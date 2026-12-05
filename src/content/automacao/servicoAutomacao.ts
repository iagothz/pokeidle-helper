import type { Jogador } from '../../domain/estadoJogo';
import type { EnvelopeComando, ResultadoComando } from '../../shared/comandos';
import type { Logger } from '../../shared/logger';
import type { PreferenciasAutomacao, RegraReposicao } from '../../shared/preferenciasAutomacao';
import type { AlvoTopCatch } from '../../analysis/topCatch';
import { AutoBallDex } from './autoBallDex';
import { CacaTopCatch, type StatusCaca } from './cacaTopCatch';
import { CapturaCaidos, escolherBolaCaidos } from './capturaCaidos';
import type { ContextoAutomacao } from './contexto';
import { Emissor, type RegistroComando } from './emissor';
import { FarmItem, type DestinoFarm } from './farmItem';
import { MelhorAtivo } from './melhorAtivo';
import { Reposicao } from './reposicao';
import { Rotacao, type CandidataRotacao } from './rotacao';
import { Viagem, type ResultadoViagem, type StatusViagem } from './viagem';

export interface DependenciasAutomacao {
  preferencias: () => PreferenciasAutomacao;
  jogador: () => Jogador | null;
  postar: (envelope: EnvelopeComando) => void;
  preco: (kind: RegraReposicao['kind'], id: number) => number | undefined;
  melhorDaHunt: (slug: string) => string | null;
  candidatasRotacao: () => readonly CandidataRotacao[];
  especiePorNome: (nome: string) => number | undefined;
  destinoFarm?: (item: string) => DestinoFarm | null;
  semanaTopCatch?: () => string | null;
  alvosTopCatch?: (pulados: ReadonlySet<string>) => AlvoTopCatch[] | null;
  agora?: () => number;
  log: Logger;
}

export interface ModeloAutomacao {
  ligada: boolean;
  vip: boolean;
  viagem: StatusViagem | null;
  ultimaViagem: ResultadoViagem | null;
  comandos: readonly RegistroComando[];
  farm: DestinoFarm | null;
  topCatch: StatusCaca | null;
}

export class ServicoAutomacao {
  private readonly ctx: ContextoAutomacao;
  readonly emissor: Emissor;
  private readonly viagem: Viagem;
  private readonly autoBall: AutoBallDex;
  private readonly caidos: CapturaCaidos;
  private readonly reposicao: Reposicao;
  private readonly melhorAtivo: MelhorAtivo;
  private readonly rotacao: Rotacao;
  private readonly farm: FarmItem;
  private readonly caca: CacaTopCatch;
  private avisouTorre = false;

  constructor(private readonly d: DependenciasAutomacao) {
    const agora = d.agora ?? Date.now;
    const p = () => d.preferencias();
    this.emissor = new Emissor({ postar: d.postar, ligado: () => p().ligada, agora, log: d.log });
    this.ctx = {
      agora,
      jogador: d.jogador,
      enviar: (c, origem) => this.emissor.enviar(c, origem),
      log: d.log,
    };
    this.viagem = new Viagem(this.ctx);
    this.autoBall = new AutoBallDex(this.ctx);
    this.caidos = new CapturaCaidos(this.ctx, d.especiePorNome, () => {
      const j = d.jogador();
      return j ? escolherBolaCaidos(j, p().bolaCaidos, (k, id) => d.preco(k, id)) : null;
    });
    this.reposicao = new Reposicao(this.ctx, {
      regras: () => p().reposicao.regras,
      reservaGold: () => p().reposicao.reservaGold,
      preco: d.preco,
    });
    this.melhorAtivo = new MelhorAtivo(this.ctx, d.melhorDaHunt);
    this.rotacao = new Rotacao(this.ctx, {
      criterio: () => p().rotacao.criterio,
      candidatas: d.candidatasRotacao,
      viajar: (slug) => this.viagem.iniciar(slug),
      ocupada: () => this.viagem.status !== null,
      intervaloMs: () => p().rotacao.reavaliarMin * 60_000,
      margem: () => p().rotacao.margemPct / 100,
    });
    this.farm = new FarmItem(this.ctx, {
      item: () => p().farm.item,
      destino: (item) => d.destinoFarm?.(item) ?? null,
      intervaloMs: () => p().rotacao.reavaliarMin * 60_000,
      viajar: (slug) => this.viagem.iniciar(slug),
      ocupada: () => this.viagem.status !== null,
    });
    this.caca = new CacaTopCatch(this.ctx, {
      semana: () => d.semanaTopCatch?.() ?? null,
      alvos: (pulados) => d.alvosTopCatch?.(pulados) ?? null,
      limiteMs: () => p().topCatch.limiteMin * 60_000,
      viajar: (slug) => this.viagem.iniciar(slug),
      ocupada: () => this.viagem.status !== null,
      ultimaViagem: () => this.viagem.ultimo,
    });
  }

  pedirTopCatch(ranking = false): void {
    this.emissor.enviar({ t: 'topcatch.pedir' }, 'top-catch');
    if (ranking) this.emissor.enviar({ t: 'ranking.pedir', aba: 'capturas' }, 'top-catch');
  }

  pularHuntTopCatch(slug: string): void {
    this.caca.pular(slug);
  }

  private farmAtivo(p: PreferenciasAutomacao): boolean {
    return p.farm.ligado && p.farm.item !== null && this.d.destinoFarm !== undefined;
  }

  viajar(slug: string): boolean {
    const p = this.d.preferencias();
    if (!p.ligada || !p.viagem || this.naTorre()) return false;
    this.viagem.iniciar(slug);
    return true;
  }

  cancelarViagem(): void {
    this.viagem.cancelar();
  }

  private naTorre(): boolean {
    return this.d.jogador()?.naTorre === true;
  }

  private pausar(): void {
    this.viagem.cancelar();
    this.rotacao.reiniciar();
    this.farm.reiniciar();
    this.caca.reiniciar();
  }

  tique(): void {
    const p = this.d.preferencias();
    if (!p.ligada) {
      this.pausar();
      return;
    }
    if (this.naTorre()) {
      if (!this.avisouTorre)
        this.d.log.info('Na Torre Eterna: viagens, reposição e troca de ativo pausadas');
      this.avisouTorre = true;
      this.pausar();
      this.capturarCaidos(p);
      return;
    }
    this.avisouTorre = false;
    this.viagem.tique();
    this.capturarCaidos(p);
    if (p.reposicao.ligada) this.reposicao.tique();
    if (p.melhorAtivo && !this.viagem.status) this.melhorAtivo.tique();
    if (p.topCatch.ligado && this.d.alvosTopCatch) this.caca.tique();
    else this.caca.reiniciar();
    if (this.caca.ativa()) {
      this.rotacao.reiniciar();
      this.farm.reiniciar();
    } else if (this.farmAtivo(p)) {
      this.rotacao.reiniciar();
      this.farm.tique();
    } else {
      this.farm.reiniciar();
      if (p.rotacao.ligada) this.rotacao.tique();
      else this.rotacao.reiniciar();
    }
  }

  private capturarCaidos(p: PreferenciasAutomacao): void {
    if (p.bolaSemParar) this.caidos.tique({ todas: true });
    else if (p.autoBallDex && this.d.jogador()?.vip === false) this.caidos.tique();
  }

  aoEventosBatalha(eventos: readonly unknown[]): void {
    this.caidos.aoEventos(eventos);
    const p = this.d.preferencias();
    if (!p.ligada || !p.autoBallDex) return;
    for (const ev of eventos) {
      if (!ev || typeof ev !== 'object') continue;
      const e = ev as { k?: unknown; speciesId?: unknown };
      const especie = Number(e.speciesId);
      if (e.k === 'spawn' && Number.isInteger(especie) && especie > 0)
        this.autoBall.aoSpawn(especie);
    }
  }

  aoResultado(r: ResultadoComando): void {
    this.emissor.aoResultado(r);
  }

  modelo(): ModeloAutomacao {
    return {
      ligada: this.d.preferencias().ligada,
      vip: this.d.jogador()?.vip ?? false,
      viagem: this.viagem.status,
      ultimaViagem: this.viagem.ultimo,
      comandos: this.emissor.historico(),
      farm: this.farm.destino,
      topCatch: this.caca.status,
    };
  }
}
