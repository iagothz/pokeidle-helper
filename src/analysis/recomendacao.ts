import { valoresDaLinha, type Criterio, type LinhaRanking, type ValoresHunt } from './ranking';

const MS_HORA = 3_600_000;
export const MEIA_VIDA_PROJECAO_MS = 2 * MS_HORA;
export const AMOSTRA_CONFIANCA_ALTA_MS = 2 * MS_HORA;
export const DIVERGENCIA_ALTA = 0.15;
export const DIVERGENCIA_MEDIA = 0.3;

export type Confianca = 'alta' | 'media' | 'baixa';

export interface Estimativa {
  valores: ValoresHunt;
  confianca: Confianca;
  pesoProjecao: number;
  divergencia: number | null;
  msMedido: number;
}

export interface Recomendacao {
  melhor: LinhaRanking;
  estimativa: Estimativa;
  atual: LinhaRanking | null;
  estimativaAtual: Estimativa | null;
  ganho: number | null;
  vale: boolean;
  jaEsta: boolean;
  motivos: string[];
}

function misturar(a: number, b: number, peso: number): number {
  return a * peso + b * (1 - peso);
}

function misturarValores(proj: ValoresHunt, sim: ValoresHunt, peso: number): ValoresHunt {
  return {
    xpH: misturar(proj.xpH, sim.xpH, peso),
    xpTimeH: misturar(proj.xpTimeH, sim.xpTimeH, peso),
    goldH: misturar(proj.goldH, sim.goldH, peso),
    lucroH:
      proj.lucroH !== null && sim.lucroH !== null
        ? misturar(proj.lucroH, sim.lucroH, peso)
        : (sim.lucroH ?? proj.lucroH),
  };
}

function valor(v: ValoresHunt, criterio: Criterio): number {
  return criterio === 'xp' ? v.xpH : (v.lucroH ?? v.goldH);
}

export function estimar(l: LinhaRanking, comBonus = true, criterio: Criterio = 'xp'): Estimativa {
  const sim = valoresDaLinha(l, comBonus, 'simulacao');
  const msMedido = l.medido?.msAtivo ?? 0;
  if (!l.projecao) {
    const soMedido = l.fonte === 'real' || l.fonte === 'real-pouca-amostra';
    return {
      valores: sim,
      confianca: soMedido && l.fonte === 'real' ? 'media' : 'baixa',
      pesoProjecao: 0,
      divergencia: null,
      msMedido,
    };
  }
  const proj = comBonus ? l.projecao.comBonus : l.projecao.cru;
  const ms = l.projecao.msAtivo;
  const peso = ms / (ms + MEIA_VIDA_PROJECAO_MS);
  const a = valor(proj, criterio);
  const b = valor(sim, criterio);
  const base = Math.max(Math.abs(a), Math.abs(b));
  const divergencia = base > 0 ? Math.abs(a - b) / base : 0;
  const confianca: Confianca =
    ms >= AMOSTRA_CONFIANCA_ALTA_MS && divergencia <= DIVERGENCIA_ALTA
      ? 'alta'
      : divergencia <= DIVERGENCIA_MEDIA
        ? 'media'
        : 'baixa';
  return {
    valores: misturarValores(proj, sim, peso),
    confianca,
    pesoProjecao: peso,
    divergencia,
    msMedido: Math.max(msMedido, ms),
  };
}

export function valorEstimado(l: LinhaRanking, criterio: Criterio, comBonus = true): number {
  return valor(estimar(l, comBonus, criterio).valores, criterio);
}

function motivosDe(l: LinhaRanking, e: Estimativa, criterio: Criterio): string[] {
  const motivos: string[] = [];
  const golpes = l.simulacao?.acoesPorAbate;
  if (golpes !== undefined)
    motivos.push(
      golpes <= 1.5
        ? 'mata em 1 golpe'
        : `${golpes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} golpes por abate`,
    );
  if (l.tipo.classificacao === 'vantagem') motivos.push('vantagem de tipo');
  if (e.msMedido > 0) {
    const horas = e.msMedido / MS_HORA;
    motivos.push(
      horas >= 1
        ? `${horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h medidas nela`
        : `${Math.round(e.msMedido / 60_000)} min medidos nela`,
    );
  } else motivos.push('ainda sem histórico, só simulação');
  if (e.divergencia !== null)
    motivos.push(
      e.divergencia <= DIVERGENCIA_ALTA
        ? 'histórico e simulação concordam'
        : `histórico e simulação diferem ${Math.round(e.divergencia * 100)}%`,
    );
  if (criterio === 'xp' && l.lucroH !== null && l.lucroH < 0) motivos.push('dá prejuízo em gold');
  return motivos;
}

export function recomendar(
  linhas: readonly LinhaRanking[],
  e: {
    huntAtual: string | null;
    criterio: Criterio;
    nivelTreinador: number | null;
    margem: number;
    comBonus?: boolean;
  },
): Recomendacao | null {
  const comBonus = e.comBonus ?? true;
  const liberadas = linhas.filter((l) => e.nivelTreinador === null || l.nivel <= e.nivelTreinador);
  let melhor: { linha: LinhaRanking; est: Estimativa; v: number } | null = null;
  for (const linha of liberadas) {
    const est = estimar(linha, comBonus, e.criterio);
    const v = valor(est.valores, e.criterio);
    if (!melhor || v > melhor.v) melhor = { linha, est, v };
  }
  if (!melhor) return null;
  const atual = linhas.find((l) => l.slug === e.huntAtual) ?? null;
  const estAtual = atual ? estimar(atual, comBonus, e.criterio) : null;
  const vAtual = estAtual ? valor(estAtual.valores, e.criterio) : null;
  const jaEsta = atual?.slug === melhor.linha.slug;
  const ganho = vAtual !== null && vAtual > 0 ? melhor.v / vAtual - 1 : null;
  return {
    melhor: melhor.linha,
    estimativa: melhor.est,
    atual,
    estimativaAtual: estAtual,
    ganho,
    vale: !jaEsta && (ganho === null || ganho > e.margem),
    jaEsta,
    motivos: motivosDe(melhor.linha, melhor.est, e.criterio),
  };
}
