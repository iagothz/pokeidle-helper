import type { Jogador } from '../../domain/estadoJogo';
import type { ContextoAutomacao } from './contexto';

export const INTERVALO_CLIQUE_MS = 1_100;
export const MAXIMO_CLIQUES_POR_CAIDO = 15;
export const TEMPO_NO_CHAO_MS = 30_000;

interface Caido {
  slot: number;
  nome: string;
  ate: number;
  feitos: number;
}

interface EventoBatalha {
  k?: unknown;
  quem?: unknown;
  slot?: unknown;
  nome?: unknown;
  safari?: unknown;
  sucesso?: unknown;
}

function slotValido(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

export function escolherBolaCaidos(
  j: Jogador,
  preferida: number | null,
  preco: (kind: 'ball', id: number) => number | undefined,
): number | null {
  const comEstoque = Object.entries(j.bolas)
    .filter(([, q]) => q > 0)
    .map(([id]) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (preferida !== null && comEstoque.includes(preferida)) return preferida;
  const custo = (id: number) => preco('ball', id) ?? Infinity;
  return comEstoque.toSorted((a, b) => custo(a) - custo(b) || a - b)[0] ?? null;
}

export class CapturaCaidos {
  private ultimoArremesso = -Infinity;
  private ultimoSlot: number | null = null;
  private avisouSemBola = false;
  private readonly caidos = new Map<number, Caido>();

  constructor(
    private readonly ctx: ContextoAutomacao,
    private readonly especiePorNome: (nome: string) => number | undefined,
    private readonly bola: () => number | null,
  ) {}

  aoEventos(eventos: readonly unknown[]): void {
    for (const ev of eventos) {
      if (!ev || typeof ev !== 'object') continue;
      this.aoEvento(ev as EventoBatalha);
    }
  }

  private aoEvento(e: EventoBatalha): void {
    if (e.k === 'hunt') {
      this.caidos.clear();
      this.ultimoSlot = null;
    } else if (e.k === 'morte' && e.quem === 'selvagem' && !e.safari && slotValido(e.slot)) {
      const nome = typeof e.nome === 'string' ? e.nome.trim() : '';
      this.caidos.set(e.slot, {
        slot: e.slot,
        nome,
        ate: this.ctx.agora() + TEMPO_NO_CHAO_MS,
        feitos: 0,
      });
    } else if (e.k === 'bola' && slotValido(e.slot)) {
      this.ultimoSlot = e.slot;
      if (e.sucesso === true) this.caidos.delete(e.slot);
    } else if (e.k === 'fugiu' && this.ultimoSlot !== null) {
      const alvo = this.caidos.get(this.ultimoSlot);
      if (alvo && (typeof e.nome !== 'string' || e.nome === alvo.nome))
        this.caidos.delete(this.ultimoSlot);
      this.ultimoSlot = null;
    }
  }

  tique(opcoes: { todas?: boolean } = {}): string | null {
    const j = this.ctx.jogador();
    if (!j) return null;
    const agora = this.ctx.agora();
    for (const [slot, c] of this.caidos) if (c.ate <= agora) this.caidos.delete(slot);
    const escolhido = this.escolher(j, opcoes.todas ?? false);
    if (!escolhido || agora - this.ultimoArremesso < INTERVALO_CLIQUE_MS) return null;
    const ballId = this.bola();
    if (ballId === null) {
      if (!this.avisouSemBola) this.ctx.log.warn('Sem bola para arremessar nos caídos');
      this.avisouSemBola = true;
      return null;
    }
    this.avisouSemBola = false;
    if (!this.ctx.enviar({ t: 'ball.throw', ballId, slot: escolhido.slot }, 'caidos')) return null;
    escolhido.feitos++;
    this.ultimoArremesso = agora;
    this.ctx.log.info(
      opcoes.todas ? 'Bola arremessada em caído' : 'Bola arremessada em caído fora da pokédex',
      { slot: escolhido.slot, ballId, tentativa: escolhido.feitos },
    );
    return escolhido.nome || null;
  }

  private escolher(j: Jogador, todas: boolean): Caido | null {
    let escolhido: Caido | null = null;
    for (const c of this.caidos.values()) {
      if (!todas) {
        const especie = c.nome ? this.especiePorNome(c.nome) : undefined;
        if (especie === undefined || j.especiesCapturadas.has(especie)) continue;
        if (c.feitos >= MAXIMO_CLIQUES_POR_CAIDO) continue;
      }
      if (
        !escolhido ||
        c.feitos < escolhido.feitos ||
        (c.feitos === escolhido.feitos && c.ate >= escolhido.ate)
      )
        escolhido = c;
    }
    return escolhido;
  }
}
