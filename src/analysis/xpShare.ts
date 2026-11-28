import {
  EXP_SHARE_ITEM_ID,
  EXP_SHARE_ITEM_PCT,
  MAX_CASAS_EM_USO,
  XP_SHARE_CASA,
  type CasaJogo,
  type Raridade,
} from '../domain/casasBikes';

export type ReceptorXp =
  | { pokemonId: string; fonte: 'casa'; raridade: Raridade; pct: number }
  | { pokemonId: string; fonte: 'item'; pct: number };

export interface FonteXpShare {
  activeId?: string | undefined;
  casas: readonly CasaJogo[];
  pokemons: readonly { id: string | number; heldItemId?: number | undefined }[];
}

export function receptoresXp(j: FonteXpShare): ReceptorXp[] {
  const ativo = j.activeId;
  const vistos = new Set<string>();
  const receptores: ReceptorXp[] = [];
  for (const casa of j.casas.slice(0, MAX_CASAS_EM_USO))
    for (const id of casa.postos) {
      if (id === null || id === ativo || vistos.has(id)) continue;
      vistos.add(id);
      receptores.push({
        pokemonId: id,
        fonte: 'casa',
        raridade: casa.raridade,
        pct: XP_SHARE_CASA[casa.raridade],
      });
    }
  for (const p of j.pokemons) {
    const id = String(p.id);
    if (p.heldItemId !== EXP_SHARE_ITEM_ID || id === ativo || vistos.has(id)) continue;
    vistos.add(id);
    receptores.push({ pokemonId: id, fonte: 'item', pct: EXP_SHARE_ITEM_PCT });
  }
  return receptores;
}

export function fatorXpTime(receptores: readonly ReceptorXp[]): number {
  return 1 + receptores.reduce((s, r) => s + r.pct, 0);
}
