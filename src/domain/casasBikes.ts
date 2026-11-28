export const RARIDADES = ['comum', 'incomum', 'rara', 'mitica', 'lendaria'] as const;
export type Raridade = (typeof RARIDADES)[number];

export const ROTULO_RARIDADE: Record<Raridade, string> = {
  comum: 'comum',
  incomum: 'incomum',
  rara: 'rara',
  mitica: 'mítica',
  lendaria: 'lendária',
};

export const XP_SHARE_CASA: Record<Raridade, number> = {
  comum: 0.25,
  incomum: 0.4,
  rara: 0.75,
  mitica: 1,
  lendaria: 1,
};

export const FATOR_PASSO_BIKE: Record<Raridade, number> = {
  comum: 2,
  incomum: 2.2,
  rara: 2.6,
  mitica: 3,
  lendaria: 3.5,
};

export const MAX_CASAS_EM_USO = 5;
export const EXP_SHARE_ITEM_ID = 70050;
export const EXP_SHARE_ITEM_PCT = 0.05;

export interface CasaJogo {
  id: string;
  raridade: Raridade;
  postos: (string | null)[];
}

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

export function raridadeValida(v: unknown): Raridade | null {
  return typeof v === 'string' && (RARIDADES as readonly string[]).includes(v)
    ? (v as Raridade)
    : null;
}

function idOuNulo(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return typeof v === 'string' && v.length > 0 ? v : null;
}

export function lerCasas(bruto: unknown): CasaJogo[] {
  const lista = ehObjeto(bruto) && Array.isArray(bruto.lista) ? bruto.lista : [];
  return lista.flatMap((c): CasaJogo[] => {
    if (!ehObjeto(c) || c.anunciada === true || c.emUso === false) return [];
    const raridade = raridadeValida(c.rar);
    const id = idOuNulo(c.id);
    if (!raridade || id === null) return [];
    const postos = Array.isArray(c.postos) ? c.postos.map(idOuNulo) : [];
    return [{ id, raridade, postos }];
  });
}

export function lerBicicleta(bruto: unknown): Raridade | null {
  return ehObjeto(bruto) ? raridadeValida(bruto.equipadaRar) : null;
}
