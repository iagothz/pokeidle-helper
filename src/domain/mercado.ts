import * as z from 'zod';

export type Moeda = 'ouro' | 'outra';

export interface FichaMercado {
  especieId: number;
  nome: string;
  forma: string;
  nivel: number;
  nota: number | null;
  ivTotal: number | null;
  qualidade: number | null;
  shiny: boolean;
  p5: boolean;
  refino: number | null;
  lendario: boolean;
  mitico: boolean;
}

export interface AnuncioMercado extends FichaMercado {
  id: string;
  preco: number;
  moeda: Moeda;
  qtd: number;
  retidoAte: number | null;
  expiraEm: number | null;
  meu: boolean;
  vistoEm: number;
}

export interface VendaMercado extends FichaMercado {
  chave: string;
  pokemonId: string | null;
  preco: number;
  moeda: Moeda;
  em: number;
}

export type RespostaMercado =
  | {
      aba: 'vitrine';
      pagina: number;
      totalPaginas: number | null;
      anuncios: AnuncioMercado[];
      invalidos: number;
      linhas: number;
      ordem: string | null;
    }
  | {
      aba: 'historicoGlobal';
      pagina: number;
      temMais: boolean;
      seq: number | null;
      vendas: VendaMercado[];
      invalidos: number;
    };

const MOEDA_OURO = 'gold';
const POTENCIA_P5 = 5;

const numeroOuNulo = z.number().finite().nullable().optional().catch(null);
const positivo = z.number().finite().positive();

const esquemaFicha = z.object({
  id: z
    .union([z.number().int(), z.string().min(1).max(40)])
    .optional()
    .catch(undefined),
  speciesId: z.number().int().positive(),
  nome: z.string().max(60).catch(''),
  level: z.number().int().positive(),
  nota: numeroOuNulo,
  ivTotal: numeroOuNulo,
  ivs: z.record(z.string(), z.number()).optional().catch(undefined),
  quality: numeroOuNulo,
  shiny: z.boolean().catch(false),
  potencia: z.number().int().optional().catch(undefined),
  refinoTotal: numeroOuNulo,
});

const esquemaAnuncio = z.object({
  id: z.union([z.number().int(), z.string().min(1).max(40)]),
  tipo: z.literal('pokemon'),
  moeda: z.literal(MOEDA_OURO),
  preco: positivo,
  qtd: z.number().int().positive().catch(1),
  compravelEm: z.number().finite().nullable().optional().catch(null),
  expiraEm: z.number().finite().nullable().optional().catch(null),
  vendedor: z.string().nullable().optional().catch(null),
  ficha: esquemaFicha,
});

const esquemaVenda = z.object({
  id: z
    .union([z.number().int(), z.string().min(1).max(40)])
    .optional()
    .catch(undefined),
  tipo: z.literal('pokemon'),
  moeda: z.literal(MOEDA_OURO),
  bruto: positivo,
  em: z.number().finite().positive(),
  ficha: esquemaFicha,
});

const esquemaResposta = z.object({
  t: z.literal('market'),
  aba: z.enum(['vitrine', 'historicoGlobal']),
  pagina: z.number().int().min(0).catch(0),
  total: z.number().int().min(0).optional().catch(undefined),
  porPagina: z.number().int().positive().optional().catch(undefined),
  temMais: z.boolean().catch(false),
  ordem: z.string().max(40).optional().catch(undefined),
  seq: z.number().int().nullable().optional().catch(null),
  linhas: z.array(z.unknown()).catch([]),
});

type FichaBruta = z.infer<typeof esquemaFicha>;

function totalDeIvs(f: FichaBruta): number | null {
  if (typeof f.ivTotal === 'number') return f.ivTotal;
  const valores = f.ivs ? Object.values(f.ivs) : [];
  return valores.length ? valores.reduce((s, v) => s + v, 0) : null;
}

function lerFicha(f: FichaBruta): FichaMercado {
  return {
    especieId: f.speciesId,
    nome: f.nome,
    forma: '',
    nivel: f.level,
    nota: f.nota ?? null,
    ivTotal: totalDeIvs(f),
    qualidade: f.quality ?? null,
    shiny: f.shiny,
    p5: f.potencia === POTENCIA_P5,
    refino: f.refinoTotal ?? null,
    lendario: false,
    mitico: false,
  };
}

function lerLinhas<T, R>(
  linhas: unknown[],
  esquema: z.ZodType<T>,
  converter: (dado: T) => R,
): { validos: R[]; invalidos: number } {
  const validos: R[] = [];
  let invalidos = 0;
  for (const linha of linhas) {
    const res = esquema.safeParse(linha);
    if (res.success) validos.push(converter(res.data));
    else invalidos++;
  }
  return { validos, invalidos };
}

export function lerRespostaMercado(
  dados: unknown,
  agora: number,
  meuNick: string | undefined,
): RespostaMercado | null {
  const res = esquemaResposta.safeParse(dados);
  if (!res.success) return null;
  const r = res.data;
  if (r.aba === 'vitrine') {
    const { validos, invalidos } = lerLinhas(r.linhas, esquemaAnuncio, (a) => ({
      ...lerFicha(a.ficha),
      id: String(a.id),
      preco: a.preco,
      moeda: 'ouro' as const,
      qtd: a.qtd,
      retidoAte: a.compravelEm ?? null,
      expiraEm: a.expiraEm ?? null,
      meu: meuNick !== undefined && a.vendedor === meuNick,
      vistoEm: agora,
    }));
    const totalPaginas =
      r.total !== undefined && r.porPagina !== undefined
        ? Math.max(1, Math.ceil(r.total / r.porPagina))
        : null;
    return {
      aba: 'vitrine',
      pagina: r.pagina,
      totalPaginas,
      anuncios: validos,
      invalidos,
      linhas: r.linhas.length,
      ordem: r.ordem ?? null,
    };
  }
  const { validos, invalidos } = lerLinhas(r.linhas, esquemaVenda, (v) => {
    const ficha = lerFicha(v.ficha);
    return {
      ...ficha,
      chave:
        v.id !== undefined ? String(v.id) : `${ficha.especieId}:${v.bruto}:${v.em}:${ficha.nivel}`,
      pokemonId: v.ficha.id !== undefined ? String(v.ficha.id) : null,
      preco: v.bruto,
      moeda: 'ouro' as const,
      em: v.em,
    };
  });
  return {
    aba: 'historicoGlobal',
    pagina: r.pagina,
    temMais: r.temMais,
    seq: r.seq ?? null,
    vendas: validos,
    invalidos,
  };
}
