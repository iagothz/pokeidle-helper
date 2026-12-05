import type { ContextoAutomacao } from './contexto';

export const SELETOR_CAIDOS = '#caidos-lista .caido';
const SELETOR_JANELA = '#caidos';
const CLASSE_ESCONDIDA = 'hidden';
export const INTERVALO_CLIQUE_MS = 1_100;
export const MAXIMO_CLIQUES_POR_CAIDO = 15;

export interface RaizDom {
  querySelectorAll(seletor: string): Iterable<Element>;
}

export function nomeDoCaido(linha: Element): string | null {
  const quem = linha.querySelector('.caido-quem');
  const texto = quem?.firstChild?.textContent ?? '';
  const nome = texto.replace(/\s+/g, ' ').trim();
  return nome || null;
}

export class CapturaCaidos {
  private ultimoClique = -Infinity;
  private readonly cliques = new Map<string, number>();

  constructor(
    private readonly ctx: ContextoAutomacao,
    private readonly raiz: RaizDom,
    private readonly especiePorNome: (nome: string) => number | undefined,
  ) {}

  tique(opcoes: { todas?: boolean } = {}): string | null {
    const j = this.ctx.jogador();
    if (!j) return null;
    const todas = opcoes.todas ?? false;
    const vistos = new Set<string>();
    let escolhido: {
      linha: HTMLElement;
      slot: string;
      nome: string | null;
      feitos: number;
    } | null = null;
    for (const linha of this.raiz.querySelectorAll(SELETOR_CAIDOS)) {
      if (linha.closest(SELETOR_JANELA)?.classList.contains(CLASSE_ESCONDIDA)) continue;
      const slot = (linha as HTMLElement).dataset?.slot ?? '';
      vistos.add(slot);
      const nome = nomeDoCaido(linha);
      const feitos = this.cliques.get(slot) ?? 0;
      if (!todas) {
        const especie = nome ? this.especiePorNome(nome) : undefined;
        if (especie === undefined || j.especiesCapturadas.has(especie)) continue;
        if (feitos >= MAXIMO_CLIQUES_POR_CAIDO) continue;
      }
      if (!escolhido || feitos < escolhido.feitos)
        escolhido = { linha: linha as HTMLElement, slot, nome, feitos };
    }
    for (const slot of this.cliques.keys()) if (!vistos.has(slot)) this.cliques.delete(slot);
    const agora = this.ctx.agora();
    if (!escolhido || agora - this.ultimoClique < INTERVALO_CLIQUE_MS) return null;
    escolhido.linha.click();
    this.cliques.set(escolhido.slot, escolhido.feitos + 1);
    this.ultimoClique = agora;
    this.ctx.log.info(
      todas ? 'Bola arremessada em caído' : 'Bola arremessada em caído fora da pokédex',
      {
        slot: escolhido.slot,
        tentativa: escolhido.feitos + 1,
      },
    );
    return escolhido.nome;
  }
}
