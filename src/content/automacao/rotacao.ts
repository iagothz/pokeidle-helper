import type { CriterioRotacao } from '../../shared/preferenciasAutomacao';
import type { ContextoAutomacao } from './contexto';

export interface CandidataRotacao {
  slug: string;
  nivel: number;
  lucroH: number | null;
  xpH: number;
  goldH: number;
  confianca?: 'alta' | 'media' | 'baixa';
}

export interface OpcoesRotacao {
  criterio: () => CriterioRotacao;
  candidatas: () => readonly CandidataRotacao[];
  viajar: (slug: string) => void;
  ocupada?: () => boolean;
  intervaloMs?: () => number;
  margem?: () => number;
}

function valor(c: CandidataRotacao, criterio: CriterioRotacao): number {
  if (criterio === 'xp') return c.xpH;
  if (criterio === 'nivel') return c.nivel;
  return c.lucroH ?? c.goldH;
}

const DESEMPATE: Record<CriterioRotacao, CriterioRotacao> = {
  xp: 'lucro',
  lucro: 'xp',
  nivel: 'lucro',
};

function maiorPor(
  lista: readonly CandidataRotacao[],
  criterio: CriterioRotacao,
): CandidataRotacao | null {
  let melhor: CandidataRotacao | null = null;
  for (const c of lista) if (!melhor || valor(c, criterio) > valor(melhor, criterio)) melhor = c;
  return melhor;
}

export function escolherHunt(
  candidatas: readonly CandidataRotacao[],
  nivelTreinador: number,
  criterio: CriterioRotacao,
  margem = 0,
  atual: string | null = null,
  aceitarBaixa = false,
): CandidataRotacao | null {
  const liberadas = candidatas.filter((c) => c.nivel <= nivelTreinador);
  const confiaveis = aceitarBaixa
    ? liberadas
    : liberadas.filter((c) => c.confianca !== 'baixa' || c.slug === atual);
  const base = confiaveis.length ? confiaveis : liberadas;
  const topo = maiorPor(base, criterio);
  if (!topo) return null;
  const corte = criterio === 'nivel' ? valor(topo, criterio) : valor(topo, criterio) * (1 - margem);
  const empatadas = base.filter((c) => valor(c, criterio) >= corte);
  const ficar = empatadas.find((c) => c.slug === atual);
  return ficar ?? maiorPor(empatadas, DESEMPATE[criterio]);
}

export class Rotacao {
  private nivelVisto: number | null = null;
  private huntVista: string | null = null;
  private desde = 0;

  constructor(
    private readonly ctx: ContextoAutomacao,
    private readonly o: OpcoesRotacao,
  ) {}

  reiniciar(): void {
    this.nivelVisto = null;
    this.huntVista = null;
  }

  tique(): string | null {
    const j = this.ctx.jogador();
    const nivel = j?.level;
    if (!j || nivel === undefined) return null;
    const agora = this.ctx.agora();
    if (this.huntVista !== j.huntSlug) {
      this.huntVista = j.huntSlug;
      this.desde = agora;
    }
    const anterior = this.nivelVisto;
    this.nivelVisto = nivel;
    if (this.o.ocupada?.()) return null;
    const candidatas = this.o.candidatas();
    const liberouNova =
      anterior !== null &&
      nivel > anterior &&
      candidatas.some((c) => c.nivel > anterior && c.nivel <= nivel);
    const intervalo = this.o.intervaloMs?.() ?? 0;
    const venceu = intervalo > 0 && agora - this.desde >= intervalo;
    if (!liberouNova && !venceu) return null;
    this.desde = agora;
    const destino = escolherHunt(
      candidatas,
      nivel,
      this.o.criterio(),
      this.o.margem?.() ?? 0,
      j.huntSlug,
      liberouNova,
    );
    if (!destino || destino.slug === j.huntSlug) return null;
    this.ctx.log.info(liberouNova ? 'Rotação: hunt nova liberada' : 'Rotação: reavaliação', {
      nivel,
      origem: j.huntSlug,
      destino: destino.slug,
      criterio: this.o.criterio(),
    });
    this.o.viajar(destino.slug);
    return destino.slug;
  }
}
