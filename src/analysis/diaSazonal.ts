export const DIA_MS = 86_400_000;

export interface MudancaSazonal {
  de: string;
  para: string;
  desde: number;
}

export type EfeitoSazonal = 'ganhou' | 'perdeu';

interface SessaoComDia {
  inicio: number;
  sazonal?: { tipo: string | null } | undefined;
}

function tipoDoDiaAnterior(sessoes: readonly SessaoComDia[], inicioDia: number): string | null {
  let ultima: SessaoComDia | null = null;
  for (const s of sessoes) {
    if (!s.sazonal?.tipo || s.inicio >= inicioDia || s.inicio < inicioDia - DIA_MS) continue;
    if (!ultima || s.inicio > ultima.inicio) ultima = s;
  }
  return ultima?.sazonal?.tipo ?? null;
}

export function mudancaSazonal(
  sessoes: readonly SessaoComDia[],
  tipoAtual: string | null,
  fimDia: number | null,
): MudancaSazonal | null {
  if (!tipoAtual || fimDia === null) return null;
  const desde = fimDia - DIA_MS;
  const anterior = tipoDoDiaAnterior(sessoes, desde);
  return anterior && anterior !== tipoAtual ? { de: anterior, para: tipoAtual, desde } : null;
}

export function efeitoNoAtivo(
  tipos: readonly string[],
  mudanca: MudancaSazonal,
): EfeitoSazonal | null {
  const antes = tipos.includes(mudanca.de);
  const agora = tipos.includes(mudanca.para);
  if (antes === agora) return null;
  return agora ? 'ganhou' : 'perdeu';
}
