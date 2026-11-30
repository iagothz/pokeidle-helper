import type { AlvoTopCatch } from '../../analysis/topCatch';
import type { ContextoAutomacao } from './contexto';
import { pacoteAutoSet } from './autoBallDex';
import type { ResultadoViagem } from './viagem';

export const ESPERA_REENVIO_BOLA_MS = 5_000;
export const FALHAS_PARA_PULAR = 2;

export type FaseCaca = 'aguardando-lista' | 'indo' | 'cacando' | 'concluido' | 'sem-vip';

export interface StatusCaca {
  fase: FaseCaca;
  alvo: AlvoTopCatch | null;
  desde: number | null;
  restantes: number;
  pulados: readonly string[];
}

export interface OpcoesCaca {
  semana: () => string | null;
  alvos: (pulados: ReadonlySet<string>) => AlvoTopCatch[] | null;
  limiteMs: () => number;
  viajar: (slug: string) => void;
  ocupada: () => boolean;
  ultimaViagem: () => ResultadoViagem | null;
}

export class CacaTopCatch {
  private readonly pulados = new Set<string>();
  private semanaVista: string | null = null;
  private alvoSlug: string | null = null;
  private desde: number | null = null;
  private falhas = 0;
  private viagemVista: ResultadoViagem | null = null;
  private bolaEnviadaEm = -Infinity;
  private _status: StatusCaca | null = null;

  constructor(
    private readonly ctx: ContextoAutomacao,
    private readonly o: OpcoesCaca,
  ) {}

  get status(): StatusCaca | null {
    return this._status;
  }

  ativa(): boolean {
    const f = this._status?.fase;
    return f === 'aguardando-lista' || f === 'indo' || f === 'cacando';
  }

  reiniciar(): void {
    this.pulados.clear();
    this.semanaVista = null;
    this.alvoSlug = null;
    this.desde = null;
    this.falhas = 0;
    this._status = null;
  }

  pular(slug: string): void {
    this.pulados.add(slug);
    if (this.alvoSlug === slug) this.trocarAlvo(null);
  }

  tique(): void {
    const j = this.ctx.jogador();
    if (!j) return;
    const semana = this.o.semana();
    if (semana !== this.semanaVista) {
      if (this.semanaVista !== null) this.reiniciar();
      this.semanaVista = semana;
    }
    if (!j.vip) {
      this.definir('sem-vip', null);
      return;
    }
    if (this.alvoSlug !== null) this.contarFalhaDeViagem(this.alvoSlug);
    const alvos = this.o.alvos(this.pulados);
    if (alvos === null) {
      this.definir('aguardando-lista', null, 0);
      return;
    }
    const alvo = alvos[0];
    if (!alvo) {
      if (this._status?.fase !== 'concluido')
        this.ctx.log.info('Top Catch: nenhuma espécie nova ao alcance', {
          pulados: this.pulados.size,
        });
      this.trocarAlvo(null);
      this.definir('concluido', null, 0);
      return;
    }
    if (alvo.slug !== this.alvoSlug) this.trocarAlvo(alvo.slug);
    const agora = this.ctx.agora();
    if (j.huntSlug === alvo.slug && !j.noCentro) {
      this.desde ??= agora;
      this.garantirBola();
      const limite = this.o.limiteMs();
      if (limite > 0 && agora - this.desde >= limite) {
        this.ctx.log.warn('Top Catch: tempo esgotado sem captura, pulando a hunt', {
          slug: alvo.slug,
          faltam: alvo.faltam,
        });
        this.pular(alvo.slug);
        return;
      }
      this.definir('cacando', alvo, alvos.length);
      return;
    }
    this.definir('indo', alvo, alvos.length);
    if (this.o.ocupada()) return;
    this.ctx.log.info('Top Catch: indo para a próxima espécie', {
      origem: j.huntSlug,
      destino: alvo.slug,
      faltam: alvo.faltam,
    });
    this.o.viajar(alvo.slug);
  }

  private trocarAlvo(slug: string | null): void {
    this.alvoSlug = slug;
    this.desde = null;
    this.falhas = 0;
  }

  private contarFalhaDeViagem(slug: string): void {
    const v = this.o.ultimaViagem();
    if (!v || v === this.viagemVista) return;
    this.viagemVista = v;
    if (v.alvo !== slug || v.fim !== 'tempo-esgotado') return;
    this.falhas++;
    if (this.falhas < FALHAS_PARA_PULAR) return;
    this.ctx.log.warn('Top Catch: não consegui chegar na hunt, pulando', { slug });
    this.pular(slug);
  }

  private garantirBola(): void {
    const j = this.ctx.jogador();
    if (!j) return;
    const a = j.automacao;
    if (a.autoBallSemParar || (a.autoBall && !a.autoBallAteCapturar)) return;
    const agora = this.ctx.agora();
    if (agora - this.bolaEnviadaEm < ESPERA_REENVIO_BOLA_MS) return;
    const ballIds = a.ballIds.length
      ? a.ballIds
      : Object.entries(j.bolas)
          .filter(([, q]) => q > 0)
          .map(([id]) => Number(id))
          .sort((x, y) => x - y);
    if (!ballIds.length) return;
    if (
      !this.ctx.enviar(
        pacoteAutoSet(a, { autoBallSemParar: true, autoBallAteCapturar: false, ballIds }),
        'top-catch',
      )
    )
      return;
    this.bolaEnviadaEm = agora;
    this.ctx.log.info('Top Catch: lançar sem parar ligado para capturar');
  }

  private definir(fase: FaseCaca, alvo: AlvoTopCatch | null, restantes = 0): void {
    this._status = {
      fase,
      alvo,
      desde: alvo ? this.desde : null,
      restantes,
      pulados: [...this.pulados],
    };
  }
}
