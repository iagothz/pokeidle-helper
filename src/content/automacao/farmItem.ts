import type { ContextoAutomacao } from './contexto';

export const ESPERA_REENVIO_TIER_MS = 5_000;

export interface DestinoFarm {
  slug: string;
  tier: number | null;
}

export interface OpcoesFarmItem {
  item: () => string | null;
  destino: (item: string) => DestinoFarm | null;
  intervaloMs: () => number;
  viajar: (slug: string) => void;
  ocupada: () => boolean;
}

export class FarmItem {
  private itemVisto: string | null = null;
  private avaliadoEm: number | null = null;
  private alvo: DestinoFarm | null = null;
  private tierEnviadoEm: number | null = null;
  private avisado = false;

  constructor(
    private readonly ctx: ContextoAutomacao,
    private readonly o: OpcoesFarmItem,
  ) {}

  get destino(): DestinoFarm | null {
    return this.alvo;
  }

  reiniciar(): void {
    this.itemVisto = null;
    this.avaliadoEm = null;
    this.alvo = null;
    this.tierEnviadoEm = null;
    this.avisado = false;
  }

  tique(): void {
    const j = this.ctx.jogador();
    const item = this.o.item();
    if (!j || item === null) {
      this.reiniciar();
      return;
    }
    const agora = this.ctx.agora();
    if (item !== this.itemVisto) {
      this.reiniciar();
      this.itemVisto = item;
    }
    if (this.o.ocupada()) return;
    const intervalo = this.o.intervaloMs();
    const vencido =
      this.avaliadoEm === null || (intervalo > 0 && agora - this.avaliadoEm >= intervalo);
    if (vencido) this.avaliar(item, j.huntSlug, agora);
    this.ajustarTier(j.outlandTier, agora);
  }

  private avaliar(item: string, huntAtual: string | null, agora: number): void {
    this.avaliadoEm = agora;
    this.alvo = this.o.destino(item);
    if (!this.alvo) {
      if (!this.avisado) this.ctx.log.warn('Nenhuma hunt liberada dropa o item', { item });
      this.avisado = true;
      return;
    }
    this.avisado = false;
    if (this.alvo.slug === huntAtual) return;
    this.ctx.log.info('Farm: indo para a melhor hunt do item', {
      item,
      origem: huntAtual,
      destino: this.alvo.slug,
      tier: this.alvo.tier,
    });
    this.o.viajar(this.alvo.slug);
  }

  private ajustarTier(tierAtual: number | undefined, agora: number): void {
    const tier = this.alvo?.tier ?? null;
    if (tier === null || tierAtual === tier) return;
    if (this.tierEnviadoEm !== null && agora - this.tierEnviadoEm < ESPERA_REENVIO_TIER_MS) return;
    if (this.ctx.enviar({ t: 'outland.tier', tier }, 'farm')) this.tierEnviadoEm = agora;
  }
}
