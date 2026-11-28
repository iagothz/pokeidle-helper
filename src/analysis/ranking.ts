import type { CatalogoEspecies } from '../domain/catalogo';
import type { Hunt, PokemonJogador, TabelaTipos } from '../domain/schemas';
import type { Sessao } from '../domain/sessao';
import { ajustarSessaoABike } from './bicicleta';
import { avaliarHunt, melhorDoTime, tiposDoPokemon, type AvaliacaoTipo } from './dicasTipo';
import { abatesPorHoraTeorico, mediaPorAbate } from './formulasJogo';
import type { Calibracao } from './calibracao';
import { MULTIPLICADORES_NEUTROS, type Multiplicadores } from './multiplicadores';
import type { ResultadoSimulacao } from './simulador';
import { agregar, mediana, taxasDe, type Precos } from './taxas';

export type Fonte = 'real' | 'real-pouca-amostra' | 'simulado' | 'estimado' | 'teorico';

export interface ResumoSimulacao {
  tAbateS: number;
  acoesPorAbate: number;
  segundosParaDesmaiar: number | null;
}
export type Criterio = 'lucro' | 'xp';

export interface LinhaRanking {
  slug: string;
  nome: string;
  nivel: number;
  regiao?: string;
  fonte: Fonte;
  sessoes: number;
  msAtivo: number;
  xpH: number;
  xpTimeH: number;
  xpCruH: number | null;
  goldH: number;
  custoH: number | null;
  lucroH: number | null;
  abatesH: number;
  tipo: AvaliacaoTipo;
  melhorPokemon?: PokemonJogador;
  simulacao?: ResumoSimulacao;
  diaSazonalDiferente?: string[];
}

export interface EntradaRanking {
  hunts: readonly Hunt[];
  sessoes: readonly Sessao[];
  catalogo: CatalogoEspecies;
  tabela: TabelaTipos;
  ativo?: PokemonJogador;
  time: readonly PokemonJogador[];
  precos: Precos;
  amostraMinimaMs: number;
  multiplicadores?: Multiplicadores;
  simular?: (hunt: Hunt) => ResultadoSimulacao | null;
  simularCru?: (hunt: Hunt) => ResultadoSimulacao | null;
  calibracao?: Calibracao | null;
  tipoSazonal?: string | null;
  fatorBikeAtual?: number;
  fatorXpTime?: number;
}

export interface ResultadoRanking {
  linhas: LinhaRanking[];
  fatorEficiencia: number | null;
  custoPorAbate: number | null;
  multiplicadores: Multiplicadores;
  calibracao: Calibracao | null;
}

interface Medicao {
  sessoes: readonly Sessao[];
  diaSazonalDiferente?: string[];
}

function tipoDoDia(s: Sessao): string | null | undefined {
  return s.sazonal ? s.sazonal.tipo : undefined;
}

function sessoesDoDia(
  sessoes: readonly Sessao[],
  tipoSazonal: string | null | undefined,
  amostraMinimaMs: number,
): Medicao {
  if (tipoSazonal === undefined) return { sessoes };
  const doDia = sessoes.filter((s) => tipoDoDia(s) === tipoSazonal);
  const msDoDia = doDia.reduce((t, s) => t + s.msAtivo, 0);
  if (doDia.length && (msDoDia >= amostraMinimaMs || doDia.length === sessoes.length))
    return { sessoes: doDia };
  const outros = [
    ...new Set(
      sessoes.map(tipoDoDia).filter((t): t is string => typeof t === 'string' && t !== tipoSazonal),
    ),
  ];
  return outros.length ? { sessoes, diaSazonalDiferente: outros.sort() } : { sessoes };
}

export function montarRanking(e: EntradaRanking): ResultadoRanking {
  const porHunt = new Map<string, Sessao[]>();
  for (const s of e.sessoes) {
    const lista = porHunt.get(s.huntSlug) ?? [];
    lista.push(s);
    porHunt.set(s.huntSlug, lista);
  }

  const reais = new Map<
    string,
    ReturnType<typeof taxasDe> & { sessoes: number; diaSazonalDiferente?: string[] }
  >();
  const eficiencias: number[] = [];
  const custosPorAbate: number[] = [];
  for (const hunt of e.hunts) {
    const todas = porHunt.get(hunt.slug);
    if (!todas?.length) continue;
    const medicao = sessoesDoDia(todas, e.tipoSazonal, e.amostraMinimaMs);
    const fatorBike = e.fatorBikeAtual;
    const total = agregar(
      fatorBike === undefined
        ? medicao.sessoes
        : medicao.sessoes.map((s) => ajustarSessaoABike(s, fatorBike)),
    );
    const taxas = taxasDe(total, e.precos);
    const msMedido = medicao.sessoes.reduce((t, s) => t + s.msAtivo, 0);
    reais.set(hunt.slug, {
      ...taxas,
      msAtivo: msMedido,
      sessoes: total.sessoes,
      ...(medicao.diaSazonalDiferente ? { diaSazonalDiferente: medicao.diaSazonalDiferente } : {}),
    });
    if (msMedido >= e.amostraMinimaMs) {
      eficiencias.push(taxas.abatesH / abatesPorHoraTeorico(hunt));
      if (total.abates > 0) custosPorAbate.push(taxas.custoPorAbate);
    }
  }
  const fator = mediana(eficiencias);
  const custoPorAbate = mediana(custosPorAbate);
  const tiposAtivo = tiposDoPokemon(e.ativo, e.catalogo);
  const mult = e.multiplicadores ?? MULTIPLICADORES_NEUTROS;
  const fatorTime = e.fatorXpTime ?? 1;

  const linhas = e.hunts.map((hunt): LinhaRanking => {
    const tipo = avaliarHunt(hunt, tiposAtivo, e.catalogo, e.tabela);
    const sugestao = melhorDoTime(hunt, e.time, e.catalogo, e.tabela);
    const base = {
      slug: hunt.slug,
      nome: hunt.nome || hunt.slug,
      nivel: hunt.nivel,
      ...(hunt.regiao ? { regiao: hunt.regiao } : {}),
      tipo,
      ...(sugestao ? { melhorPokemon: sugestao.pokemon } : {}),
    };
    const real = reais.get(hunt.slug);
    const media = mediaPorAbate(hunt, mult.bonusLootPct);
    const cru = e.simularCru?.(hunt) ?? null;
    const xpCruH = cru ? cru.abatesH * (e.calibracao?.fator ?? 1) * media.xp : null;
    if (real) {
      const xpH = real.abatesH > 0 ? real.abatesH * media.xp * mult.xpPokemon : real.xpPokemonH;
      return {
        ...base,
        fonte: real.msAtivo >= e.amostraMinimaMs ? 'real' : 'real-pouca-amostra',
        sessoes: real.sessoes,
        msAtivo: real.msAtivo,
        xpH,
        xpTimeH: xpH * fatorTime,
        xpCruH,
        goldH: real.goldH,
        custoH: real.custoH,
        lucroH: real.lucroLiquidoH,
        abatesH: real.abatesH,
        ...(real.diaSazonalDiferente ? { diaSazonalDiferente: real.diaSazonalDiferente } : {}),
      };
    }
    const sim = e.simular?.(hunt) ?? null;
    const ajuste = e.calibracao?.fator ?? 1;
    const abatesH = sim ? sim.abatesH * ajuste : abatesPorHoraTeorico(hunt) * (fator ?? 1);
    const custoH = custoPorAbate !== null ? custoPorAbate * abatesH : null;
    const goldH = media.gold * abatesH;
    return {
      ...base,
      fonte: sim ? 'simulado' : fator !== null ? 'estimado' : 'teorico',
      sessoes: 0,
      msAtivo: 0,
      xpH: media.xp * abatesH * mult.xpPokemon,
      xpTimeH: media.xp * abatesH * mult.xpPokemon * fatorTime,
      xpCruH,
      goldH,
      custoH,
      lucroH: custoH !== null ? goldH - custoH : null,
      abatesH,
      ...(sim
        ? {
            simulacao: {
              tAbateS: sim.tAbateMedioS / ajuste,
              acoesPorAbate: sim.acoesPorAbateMedio,
              segundosParaDesmaiar: sim.segundosParaDesmaiar,
            },
          }
        : {}),
    };
  });

  return {
    linhas,
    fatorEficiencia: fator,
    custoPorAbate,
    multiplicadores: mult,
    calibracao: e.calibracao ?? null,
  };
}

const PESO_FONTE: Record<Fonte, number> = {
  real: 0,
  'real-pouca-amostra': 1,
  simulado: 2,
  estimado: 3,
  teorico: 4,
};

export function ordenar(
  linhas: readonly LinhaRanking[],
  criterio: Criterio,
  nivelMaximo?: number,
): LinhaRanking[] {
  const valor = (l: LinhaRanking) => (criterio === 'xp' ? l.xpH : (l.lucroH ?? l.goldH));
  return linhas
    .filter((l) => nivelMaximo === undefined || l.nivel <= nivelMaximo)
    .toSorted(
      (a, b) =>
        valor(b) - valor(a) || PESO_FONTE[a.fonte] - PESO_FONTE[b.fonte] || a.nivel - b.nivel,
    );
}
