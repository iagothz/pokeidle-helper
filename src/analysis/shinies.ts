import type { Sessao } from '../domain/sessao';

export interface ShinyDaSessao {
  sessaoId: string;
  inicio: number;
  fim: number;
  huntSlug: string;
  huntNome: string;
  lancamentos: number;
  capturados: number;
  escapou: boolean;
}

export interface ShinyNaDex {
  speciesId: number;
  vistos: number;
  capturados: number;
}

type SessaoShiny = Pick<
  Sessao,
  'id' | 'inicio' | 'fim' | 'huntSlug' | 'huntNome' | 'shiniesVistos' | 'shinies'
>;

export function shiniesDasSessoes(sessoes: Iterable<SessaoShiny>): ShinyDaSessao[] {
  const lista: ShinyDaSessao[] = [];
  for (const s of sessoes) {
    if (!(s.shiniesVistos > 0) && !(s.shinies > 0)) continue;
    lista.push({
      sessaoId: s.id,
      inicio: s.inicio,
      fim: s.fim,
      huntSlug: s.huntSlug,
      huntNome: s.huntNome,
      lancamentos: s.shiniesVistos,
      capturados: s.shinies,
      escapou: s.shiniesVistos > 0 && s.shinies === 0,
    });
  }
  return lista.sort((a, b) => b.fim - a.fim);
}

export function lerShinyDex(bruto: unknown): ShinyNaDex[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [];
  const lista: ShinyNaDex[] = [];
  for (const [chave, entrada] of Object.entries(bruto)) {
    const speciesId = Number(chave);
    if (!Number.isInteger(speciesId) || speciesId <= 0) continue;
    if (!entrada || typeof entrada !== 'object') continue;
    const e = entrada as { sv?: unknown; sc?: unknown };
    const vistos = Math.max(0, Number(e.sv) || 0);
    const capturados = Math.max(0, Number(e.sc) || 0);
    if (vistos > 0 || capturados > 0) lista.push({ speciesId, vistos, capturados });
  }
  return lista;
}

export function shiniesNuncaCapturados(dex: readonly ShinyNaDex[]): ShinyNaDex[] {
  return dex.filter((d) => d.vistos > 0 && d.capturados === 0).sort((a, b) => b.vistos - a.vistos);
}
