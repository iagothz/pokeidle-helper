import type { Hunt } from '../domain/schemas';

export interface AlvoTopCatch {
  slug: string;
  nome: string;
  nivel: number;
  faltam: number[];
}

export function alvosTopCatch(
  hunts: readonly Hunt[],
  nivelTreinador: number | null,
  capturadasNaSemana: ReadonlySet<string>,
  ignorar: ReadonlySet<string> = new Set(),
): AlvoTopCatch[] {
  const liberadas = hunts
    .filter((h) => nivelTreinador !== null && h.nivel <= nivelTreinador && !ignorar.has(h.slug))
    .toSorted((a, b) => a.nivel - b.nivel || a.slug.localeCompare(b.slug));
  const cobertas = new Set<number>();
  const alvos: AlvoTopCatch[] = [];
  for (const h of liberadas) {
    const faltam = [...new Set(h.especies.map((e) => e.pokeId))].filter(
      (id) => id > 0 && !capturadasNaSemana.has(String(id)) && !cobertas.has(id),
    );
    if (!faltam.length) continue;
    for (const id of faltam) cobertas.add(id);
    alvos.push({ slug: h.slug, nome: h.nome || h.slug, nivel: h.nivel, faltam });
  }
  return alvos;
}

export function especiesAlcancaveis(hunts: readonly Hunt[], nivelTreinador: number | null): number {
  const ids = new Set<number>();
  for (const h of hunts)
    if (nivelTreinador !== null && h.nivel <= nivelTreinador)
      for (const e of h.especies) if (e.pokeId > 0) ids.add(e.pokeId);
  return ids.size;
}
