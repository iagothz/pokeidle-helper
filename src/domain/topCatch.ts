const MINUTO_MS = 60_000;
const SEMANA_MS = 7 * 24 * 60 * MINUTO_MS;
export const FUSO_BRASILIA_MS = 3 * 60 * MINUTO_MS;
const SEMANA_RE = /^\d{4}-\d{2}-\d{2}$/;
const CHAVE_RE = /^[1-9]\d{0,6}$/;
export const MAX_ESPECIES_SEMANA = 3000;
export const MAX_LINHAS_RANKING = 500;

export type TipoBoostTopCatch = 'xp' | 'pokexp' | 'shiny';

export type PremioMarco =
  | { tipo: 'boost'; boost: TipoBoostTopCatch; horas: number }
  | { tipo: 'bola'; id: number; qtd: number };

const boost = (b: TipoBoostTopCatch, horas: number): PremioMarco => ({
  tipo: 'boost',
  boost: b,
  horas,
});
const tresBoosts = (horas: number) => [
  boost('xp', horas),
  boost('pokexp', horas),
  boost('shiny', horas),
];

export const MARCOS_TOP_CATCH: readonly { marco: number; premios: readonly PremioMarco[] }[] = [
  { marco: 10, premios: [boost('xp', 0.5)] },
  { marco: 25, premios: [boost('pokexp', 0.5)] },
  { marco: 50, premios: [boost('xp', 1), boost('pokexp', 1)] },
  { marco: 100, premios: [boost('shiny', 0.5)] },
  { marco: 150, premios: tresBoosts(0.5) },
  { marco: 200, premios: tresBoosts(1) },
  { marco: 300, premios: tresBoosts(2) },
  { marco: 400, premios: [boost('shiny', 12)] },
  { marco: 600, premios: [{ tipo: 'bola', id: 5, qtd: 1000 }, boost('shiny', 24)] },
];

export const FAIXAS_TOP_CATCH = [
  { ate: 1, diamantes: 50 },
  { ate: 10, diamantes: 20 },
  { ate: 100, diamantes: 5 },
] as const;

export const PREMIADOS_TOP_CATCH = 100;

export function semanaDe(t: number): string {
  const b = new Date(t - FUSO_BRASILIA_MS);
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - b.getUTCDay()))
    .toISOString()
    .slice(0, 10);
}

export const inicioDaSemana = (s: string): number =>
  Date.parse(`${s}T00:00:00Z`) + FUSO_BRASILIA_MS;
export const fimDaSemana = (s: string): number => inicioDaSemana(s) + SEMANA_MS;

export function ehSemana(s: unknown): s is string {
  if (typeof s !== 'string' || !SEMANA_RE.test(s)) return false;
  const dia = new Date(`${s}T12:00:00Z`);
  return (
    Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === s && dia.getUTCDay() === 0
  );
}

export function proximoMarco(n: number): { marco: number; premios: readonly PremioMarco[] } | null {
  return MARCOS_TOP_CATCH.find((m) => m.marco > n) ?? null;
}

export function premioDaPosicao(pos: number): number | null {
  if (!(pos >= 1)) return null;
  return FAIXAS_TOP_CATCH.find((f) => pos <= f.ate)?.diamantes ?? null;
}

export interface LinhaRankingCapturas {
  nick: string;
  valor: number;
  level: number;
}

export interface PosicaoTopCatch {
  pos: number;
  dentro: boolean;
  corte: number | null;
  faltaParaEntrar: number | null;
  acima: LinhaRankingCapturas | null;
}

export function posicaoNoRanking(
  n: number,
  linhas: readonly LinhaRankingCapturas[],
  nick: string | undefined,
  nivel: number,
): PosicaoTopCatch {
  const outros = linhas.filter((l) => l.nick !== nick);
  const acima = outros.filter((l) => l.valor > n || (l.valor === n && l.level >= nivel));
  const pos = acima.length + 1;
  const ultima = linhas.length >= PREMIADOS_TOP_CATCH ? linhas[PREMIADOS_TOP_CATCH - 1] : undefined;
  const corte = ultima ? ultima.valor : null;
  const dentro = pos <= PREMIADOS_TOP_CATCH;
  return {
    pos,
    dentro,
    corte,
    faltaParaEntrar: dentro || corte === null ? null : Math.max(1, corte - n + 1),
    acima: acima[acima.length - 1] ?? null,
  };
}

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function lerChaves(bruto: unknown): string[] {
  const chaves: string[] = [];
  const adicionar = (k: unknown) => {
    const s = String(k);
    if (CHAVE_RE.test(s) && chaves.length < MAX_ESPECIES_SEMANA) chaves.push(s);
  };
  if (Array.isArray(bruto)) {
    for (const item of bruto) adicionar(Array.isArray(item) ? item[0] : item);
  } else if (ehObjeto(bruto)) {
    for (const k of Object.keys(bruto)) adicionar(k);
  }
  return chaves;
}

function lerLinhas(bruto: unknown): LinhaRankingCapturas[] {
  if (!Array.isArray(bruto)) return [];
  const linhas: LinhaRankingCapturas[] = [];
  for (const l of bruto.slice(0, MAX_LINHAS_RANKING)) {
    if (!ehObjeto(l) || typeof l.nick !== 'string') continue;
    const valor = Number(l.valor);
    if (!Number.isFinite(valor)) continue;
    linhas.push({ nick: l.nick.slice(0, 40), valor, level: Number(l.level) || 0 });
  }
  return linhas;
}

export interface RankingTopCatch {
  semana: string;
  linhas: LinhaRankingCapturas[];
  em: number;
}

export interface SituacaoTopCatch {
  semana: string;
  n: number;
  marcoPago: number;
  estreia: boolean;
  especies: ReadonlySet<string> | null;
  ranking: RankingTopCatch | null;
  atualizadoEm: number | null;
}

export class RastreadorTopCatch {
  private semana: string | null = null;
  private n = 0;
  private marcoPago = 0;
  private estreia = false;
  private especies: Set<string> | null = null;
  private ranking: RankingTopCatch | null = null;
  private atualizadoEm: number | null = null;

  private virar(s: string): void {
    if (this.semana !== null && s <= this.semana) return;
    this.semana = s;
    this.n = 0;
    this.marcoPago = 0;
    this.estreia = false;
    this.especies = null;
    if (this.ranking && this.ranking.semana < s) this.ranking = null;
  }

  aoEstado(bruto: unknown, em: number): boolean {
    if (!ehObjeto(bruto) || !ehSemana(bruto.s)) return false;
    if (this.semana !== null && bruto.s < this.semana) return false;
    this.virar(bruto.s);
    this.n = Math.max(0, Number(bruto.n) || 0);
    this.marcoPago = Math.max(0, Number(bruto.r) || 0);
    this.estreia = bruto.ini === true;
    this.atualizadoEm = em;
    return true;
  }

  aoResposta(bruto: unknown, em: number): boolean {
    if (!ehObjeto(bruto) || !ehSemana(bruto.s)) return false;
    if (this.semana !== null && bruto.s < this.semana) return false;
    this.virar(bruto.s);
    const chaves = lerChaves(bruto.e);
    this.especies = new Set(chaves);
    const n = Number(bruto.n);
    if (Number.isFinite(n)) this.n = Math.max(0, n);
    if (bruto.ini !== undefined) this.estreia = bruto.ini === true;
    this.atualizadoEm = em;
    return true;
  }

  aoCapturaNova(bruto: unknown, em: number): boolean {
    if (!ehObjeto(bruto) || bruto.k !== 'topCatchNova') return false;
    const chave = String(bruto.chave ?? '');
    if (!CHAVE_RE.test(chave)) return false;
    const s = ehSemana(bruto.s) ? bruto.s : (this.semana ?? semanaDe(em));
    if (this.semana !== null && s < this.semana) return false;
    this.virar(s);
    if (this.especies && this.especies.size < MAX_ESPECIES_SEMANA) this.especies.add(chave);
    const n = Number(bruto.n);
    this.n = Number.isFinite(n) ? Math.max(this.n, n) : this.n + (bruto.pontua === false ? 0 : 1);
    this.atualizadoEm = em;
    return true;
  }

  aoRanking(bruto: unknown, em: number): boolean {
    if (!ehObjeto(bruto) || bruto.aba !== 'capturas') return false;
    const semana = ehSemana(bruto.semana) ? bruto.semana : (this.semana ?? semanaDe(em));
    if (this.semana !== null && semana < this.semana) return false;
    this.ranking = { semana, linhas: lerLinhas(bruto.linhas), em };
    return true;
  }

  verificarVirada(agora: number): boolean {
    const s = semanaDe(agora);
    if (this.semana === null || s <= this.semana) return false;
    this.virar(s);
    return true;
  }

  situacao(): SituacaoTopCatch | null {
    if (this.semana === null) return null;
    return {
      semana: this.semana,
      n: this.n,
      marcoPago: this.marcoPago,
      estreia: this.estreia,
      especies: this.especies,
      ranking: this.ranking,
      atualizadoEm: this.atualizadoEm,
    };
  }
}
