import type { CatalogoEspecies } from '../domain/catalogo';
import {
  CHANCE_OVO_SHINY_BASE,
  DEGRAUS_OVO_SHINY,
  FRAGMENTO_OVO_SHINY_ID,
  PASSO_RELATIVO_OVO_SHINY,
  type BossCatalogo,
  type ParametrosDrops,
  type TierOutland,
} from '../domain/drops';
import type { Hunt } from '../domain/schemas';

export type EscolhaTier = 'maximo' | number;
export type FonteDrop = 'especie' | 'outland' | 'ovo';

export interface ContextoDrops {
  especies: CatalogoEspecies;
  itemPorNome: (nome: string) => { id: number; name: string } | undefined;
  parametros: ParametrosDrops;
  tier: TierOutland | null;
}

export interface DropNaHunt {
  chave: string;
  itemId: number | null;
  nome: string;
  fonte: FonteDrop;
  chance: number;
  qtdPorAbate: number;
}

export interface DropPorHora extends DropNaHunt {
  porHora: number | null;
}

export interface LinhaMapaHunt {
  slug: string;
  nome: string;
  nivel: number;
  outland: boolean;
  liberada: boolean;
  abatesH: number | null;
  drops: DropPorHora[];
}

export type OndeCai =
  | {
      tipo: 'hunt';
      slug: string;
      nome: string;
      nivel: number;
      outland: boolean;
      liberada: boolean;
      fonte: FonteDrop;
      chance: number;
      qtdPorAbate: number;
      abatesAteUm: number | null;
      porHora: number | null;
    }
  | {
      tipo: 'boss';
      key: string;
      nome: string;
      chance: number | null;
      qtd: number;
      premio: string | null;
      entrada?: { itemId: number; qtd: number; nome: string };
    };

export const ehOutland = (h: Pick<Hunt, 'area'>) => h.area === 'outland';

export const chaveDoItem = (itemId: number | null, nome: string) =>
  itemId !== null ? String(itemId) : `nome:${nome}`;

export function chanceOvoShiny(h: Pick<Hunt, 'area' | 'nivel'>): number {
  if (ehOutland(h)) return 0;
  const degrau = DEGRAUS_OVO_SHINY.filter((n) => n <= h.nivel).length;
  return degrau > 0
    ? CHANCE_OVO_SHINY_BASE + (degrau - 1) * CHANCE_OVO_SHINY_BASE * PASSO_RELATIVO_OVO_SHINY
    : 0;
}

export function tierEfetivo(
  tiers: readonly TierOutland[],
  escolha: EscolhaTier,
  nivelTreinador: number | undefined,
): TierOutland | null {
  if (!tiers.length) return null;
  if (escolha !== 'maximo') return tiers.find((t) => t.tier === escolha) ?? null;
  const nivel = nivelTreinador ?? 0;
  return tiers.filter((t) => t.nivel <= nivel).at(-1) ?? tiers[0] ?? null;
}

export function dropsDaHunt(hunt: Hunt, c: ContextoDrops): DropNaHunt[] {
  const porChave = new Map<string, DropNaHunt>();
  const somar = (d: DropNaHunt) => {
    const atual = porChave.get(d.chave);
    if (!atual) porChave.set(d.chave, d);
    else
      porChave.set(d.chave, {
        ...atual,
        chance: atual.chance + d.chance,
        qtdPorAbate: atual.qtdPorAbate + d.qtdPorAbate,
      });
  };
  const total = hunt.especies.reduce((s, e) => s + Math.max(0, e.pontos), 0);
  if (total > 0)
    for (const e of hunt.especies) {
      const peso = Math.max(0, e.pontos) / total;
      for (const l of c.especies.obter(e.pokeId)?.loot ?? []) {
        const item = c.itemPorNome(l.nome);
        const itemId = item?.id ?? null;
        somar({
          chave: chaveDoItem(itemId, l.nome),
          itemId,
          nome: item?.name || l.nome,
          fonte: 'especie',
          chance: peso * l.chance,
          qtdPorAbate: peso * l.chance * ((l.min + l.max) / 2),
        });
      }
    }
  if (ehOutland(hunt)) {
    const mult = c.tier?.mult ?? 1;
    for (const f of c.parametros.outland) {
      const p = Math.min(1, f.chance * mult);
      const item = c.itemPorNome(f.nome);
      somar({
        chave: String(f.itemId),
        itemId: f.itemId,
        nome: item?.id === f.itemId ? item.name : f.nome,
        fonte: 'outland',
        chance: p,
        qtdPorAbate: p,
      });
    }
  }
  const ovo = chanceOvoShiny(hunt);
  if (ovo > 0)
    somar({
      chave: String(FRAGMENTO_OVO_SHINY_ID),
      itemId: FRAGMENTO_OVO_SHINY_ID,
      nome: 'Shiny Egg Fragment',
      fonte: 'ovo',
      chance: ovo,
      qtdPorAbate: ovo,
    });
  return [...porChave.values()].toSorted((a, b) => b.chance - a.chance);
}

export function mapaPorHunt(
  hunts: readonly Hunt[],
  abatesPorSlug: ReadonlyMap<string, number>,
  nivelTreinador: number | undefined,
  c: ContextoDrops,
): LinhaMapaHunt[] {
  return hunts.map((h) => {
    const abatesH = abatesPorSlug.get(h.slug) ?? null;
    const outland = ehOutland(h);
    const nivelAcesso = outland ? (c.tier?.nivel ?? h.nivel) : h.nivel;
    return {
      slug: h.slug,
      nome: h.nome || h.slug,
      nivel: h.nivel,
      outland,
      liberada:
        nivelTreinador !== undefined && nivelAcesso <= nivelTreinador && h.nivel <= nivelTreinador,
      abatesH,
      drops: dropsDaHunt(h, c).map((d) => ({
        ...d,
        porHora: abatesH !== null ? d.qtdPorAbate * abatesH : null,
      })),
    };
  });
}

function dropsDoBoss(b: BossCatalogo): { premio: string | null; drops: BossCatalogo['drops'] }[] {
  return [
    { premio: null, drops: b.drops },
    ...Object.entries(b.dropsPorPremio).map(([premio, drops]) => ({ premio, drops })),
  ];
}

export function mapaPorItem(
  chave: string,
  linhas: readonly LinhaMapaHunt[],
  bosses: readonly BossCatalogo[],
): OndeCai[] {
  const hunts: OndeCai[] = linhas.flatMap((l) => {
    const d = l.drops.find((x) => x.chave === chave);
    if (!d) return [];
    return [
      {
        tipo: 'hunt' as const,
        slug: l.slug,
        nome: l.nome,
        nivel: l.nivel,
        outland: l.outland,
        liberada: l.liberada,
        fonte: d.fonte,
        chance: d.chance,
        qtdPorAbate: d.qtdPorAbate,
        abatesAteUm: d.qtdPorAbate > 0 ? 1 / d.qtdPorAbate : null,
        porHora: d.porHora,
      },
    ];
  });
  const deBoss: OndeCai[] = bosses.flatMap((b) =>
    dropsDoBoss(b).flatMap(({ premio, drops }) =>
      drops
        .filter((d) => String(d.itemId) === chave)
        .map((d) => ({
          tipo: 'boss' as const,
          key: b.key,
          nome: b.nome,
          chance: d.chance,
          qtd: d.qtd,
          premio,
          ...(b.entrada ? { entrada: b.entrada } : {}),
        })),
    ),
  );
  const ordenadas = hunts.toSorted(
    (a, b) =>
      (b.tipo === 'hunt' ? (b.porHora ?? -1) : 0) - (a.tipo === 'hunt' ? (a.porHora ?? -1) : 0),
  );
  return [...ordenadas, ...deBoss];
}

export function itensDoMapa(
  linhas: readonly LinhaMapaHunt[],
  bosses: readonly BossCatalogo[],
): { chave: string; nome: string }[] {
  const nomes = new Map<string, string>();
  for (const l of linhas)
    for (const d of l.drops) if (!nomes.has(d.chave)) nomes.set(d.chave, d.nome);
  for (const b of bosses)
    for (const { drops } of dropsDoBoss(b))
      for (const d of drops) if (!nomes.has(String(d.itemId))) nomes.set(String(d.itemId), d.nome);
  return [...nomes]
    .map(([chave, nome]) => ({ chave, nome }))
    .toSorted((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function melhorHuntParaItem(
  chave: string,
  linhas: readonly LinhaMapaHunt[],
): { linha: LinhaMapaHunt; porHora: number } | null {
  let melhor: { linha: LinhaMapaHunt; porHora: number } | null = null;
  for (const l of linhas) {
    if (!l.liberada) continue;
    const porHora = l.drops.find((d) => d.chave === chave)?.porHora ?? null;
    if (porHora === null || porHora <= 0) continue;
    if (!melhor || porHora > melhor.porHora) melhor = { linha: l, porHora };
  }
  return melhor;
}
