import type { CatalogoEspecies } from '../domain/catalogo';
import type { Hunt, PokemonJogador, TabelaTipos } from '../domain/schemas';
import type { Sessao } from '../domain/sessao';
import { ajustarSessaoABike } from './bicicleta';
import type { ProjecaoHunt } from './projecao';
import { avaliarHunt, melhorDoTime, tiposDoPokemon, type AvaliacaoTipo } from './dicasTipo';
import { abatesPorHoraTeorico, mediaPorAbate, ouroPorAbate, xpDoNivel } from './formulasJogo';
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

export interface ValoresHunt {
  xpH: number;
  xpTimeH: number;
  goldH: number;
  lucroH: number | null;
}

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
  cru: ValoresHunt;
  goldH: number;
  custoH: number | null;
  lucroH: number | null;
  abatesH: number;
  tipo: AvaliacaoTipo;
  melhorPokemon?: PokemonJogador;
  simulacao?: ResumoSimulacao;
  diaSazonalDiferente?: string[];
  medido?: Medido;
  projecao?: ProjecaoLinha;
}

export interface Medido {
  fonte: 'real' | 'real-pouca-amostra';
  sessoes: number;
  msAtivo: number;
  abatesH: number;
  comBonus: ValoresHunt;
  cru: ValoresHunt;
  diaSazonalDiferente?: string[];
}

export interface ProjecaoLinha {
  sessoes: number;
  msAtivo: number;
  msEfetivo: number;
  reconstruidas: number;
  abatesH: number;
  comBonus: ValoresHunt;
  cru: ValoresHunt;
}

export type BaseRanking = 'simulacao' | 'medido' | 'projecao';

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
  preferirSimulacao?: boolean;
  projecoes?: ReadonlyMap<string, ProjecaoHunt>;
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
    ReturnType<typeof taxasDe> & {
      sessoes: number;
      xpCruH: number;
      goldCruH: number;
      diaSazonalDiferente?: string[];
    }
  >();
  const eficiencias: number[] = [];
  const custosPorAbate: number[] = [];
  for (const hunt of e.hunts) {
    const todas = porHunt.get(hunt.slug);
    if (!todas?.length) continue;
    const medicao = sessoesDoDia(todas, e.tipoSazonal, e.amostraMinimaMs);
    const fatorBike = e.fatorBikeAtual;
    const ajustadas =
      fatorBike === undefined
        ? medicao.sessoes
        : medicao.sessoes.map((s) => ajustarSessaoABike(s, fatorBike));
    const total = agregar(ajustadas);
    const taxas = taxasDe(total, e.precos);
    const msMedido = medicao.sessoes.reduce((t, s) => t + s.msAtivo, 0);
    const porHora = (v: number) => (total.msAtivo > 0 ? (v / total.msAtivo) * 3_600_000 : 0);
    const ouroSemBonus = ouroPorAbate(hunt.nivel, 0);
    reais.set(hunt.slug, {
      ...taxas,
      xpCruH: porHora(
        ajustadas.reduce(
          (t, s) =>
            t +
            (s.bonus && s.bonus.xpPokemon > 0
              ? s.xpPokemon / s.bonus.xpPokemon
              : s.abates * xpDoNivel(hunt.nivel)),
          0,
        ),
      ),
      goldCruH: porHora(
        ajustadas.reduce(
          (t, s) =>
            t +
            (s.bonus
              ? (s.gold * ouroSemBonus) / ouroPorAbate(hunt.nivel, s.bonus.lootPct)
              : s.gold),
          0,
        ),
      ),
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
    const mediaCru = mediaPorAbate(hunt, 0);
    const sim = e.simular?.(hunt) ?? null;
    const usarSimulacao = e.preferirSimulacao === true && sim !== null;
    let medido: Medido | undefined;
    if (real) {
      const xpH = real.xpCruH * mult.xpPokemon;
      const goldH =
        mediaCru.gold > 0 ? (real.goldCruH * media.gold) / mediaCru.gold : real.goldCruH;
      const outros = real.lucroLiquidoH - real.goldH;
      const fonteReal = real.msAtivo >= e.amostraMinimaMs ? 'real' : 'real-pouca-amostra';
      medido = {
        fonte: fonteReal,
        sessoes: real.sessoes,
        msAtivo: real.msAtivo,
        abatesH: real.abatesH,
        comBonus: { xpH, xpTimeH: xpH * fatorTime, goldH, lucroH: goldH + outros },
        cru: {
          xpH: real.xpCruH,
          xpTimeH: real.xpCruH * fatorTime,
          goldH: real.goldCruH,
          lucroH: real.goldCruH + outros,
        },
        ...(real.diaSazonalDiferente ? { diaSazonalDiferente: real.diaSazonalDiferente } : {}),
      };
    }
    const proj = e.projecoes?.get(hunt.slug);
    const custoPorAbateHunt = real && real.abatesH > 0 ? real.custoH / real.abatesH : custoPorAbate;
    const valores = (abatesH: number, m: { xp: number; gold: number }, multXp: number) => {
      const xpH = m.xp * abatesH * multXp;
      const goldH = m.gold * abatesH;
      return {
        xpH,
        xpTimeH: xpH * fatorTime,
        goldH,
        lucroH: custoPorAbateHunt !== null ? goldH - custoPorAbateHunt * abatesH : null,
      };
    };
    const projecao: ProjecaoLinha | undefined = proj
      ? {
          sessoes: proj.sessoes,
          msAtivo: proj.msAtivo,
          msEfetivo: proj.msEfetivo,
          reconstruidas: proj.reconstruidas,
          abatesH: proj.abatesH,
          comBonus: valores(proj.abatesH, media, mult.xpPokemon),
          cru: valores(proj.abatesH, mediaCru, 1),
        }
      : undefined;
    if (real && !usarSimulacao) {
      const xpH = real.xpCruH * mult.xpPokemon;
      const goldH =
        mediaCru.gold > 0 ? (real.goldCruH * media.gold) / mediaCru.gold : real.goldCruH;
      const outros = real.lucroLiquidoH - real.goldH;
      return {
        ...base,
        fonte: real.msAtivo >= e.amostraMinimaMs ? 'real' : 'real-pouca-amostra',
        sessoes: real.sessoes,
        msAtivo: real.msAtivo,
        xpH,
        xpTimeH: xpH * fatorTime,
        cru: {
          xpH: real.xpCruH,
          xpTimeH: real.xpCruH * fatorTime,
          goldH: real.goldCruH,
          lucroH: real.goldCruH + outros,
        },
        goldH,
        custoH: real.custoH,
        lucroH: goldH + outros,
        abatesH: real.abatesH,
        ...(real.diaSazonalDiferente ? { diaSazonalDiferente: real.diaSazonalDiferente } : {}),
        ...(medido ? { medido } : {}),
        ...(projecao ? { projecao } : {}),
      };
    }
    const ajuste = e.calibracao?.fator ?? 1;
    const abatesH = sim ? sim.abatesH * ajuste : abatesPorHoraTeorico(hunt) * (fator ?? 1);
    const custoH = custoPorAbateHunt !== null ? custoPorAbateHunt * abatesH : null;
    const goldH = media.gold * abatesH;
    const simCru = e.simularCru?.(hunt) ?? null;
    const abatesCru = simCru ? simCru.abatesH * ajuste : abatesH;
    const goldCru = mediaCru.gold * abatesCru;
    return {
      ...base,
      fonte: sim ? 'simulado' : fator !== null ? 'estimado' : 'teorico',
      sessoes: 0,
      msAtivo: 0,
      xpH: media.xp * abatesH * mult.xpPokemon,
      xpTimeH: media.xp * abatesH * mult.xpPokemon * fatorTime,
      cru: {
        xpH: mediaCru.xp * abatesCru,
        xpTimeH: mediaCru.xp * abatesCru * fatorTime,
        goldH: goldCru,
        lucroH: custoPorAbateHunt !== null ? goldCru - custoPorAbateHunt * abatesCru : null,
      },
      goldH,
      custoH,
      lucroH: custoH !== null ? goldH - custoH : null,
      abatesH,
      ...(medido ? { medido, sessoes: medido.sessoes, msAtivo: medido.msAtivo } : {}),
      ...(projecao ? { projecao } : {}),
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

export function valoresDaLinha(
  l: LinhaRanking,
  comBonus = true,
  base: BaseRanking = 'simulacao',
): ValoresHunt {
  const fonte = base === 'medido' ? l.medido : base === 'projecao' ? l.projecao : undefined;
  if (fonte) return comBonus ? fonte.comBonus : fonte.cru;
  return comBonus ? l : l.cru;
}

export function valorDaLinha(
  l: LinhaRanking,
  criterio: Criterio,
  comBonus = true,
  base: BaseRanking = 'simulacao',
): number {
  const v = valoresDaLinha(l, comBonus, base);
  return criterio === 'xp' ? v.xpH : (v.lucroH ?? v.goldH);
}

export function ordenar(
  linhas: readonly LinhaRanking[],
  criterio: Criterio,
  nivelMaximo?: number,
  comBonus = true,
  base: BaseRanking = 'simulacao',
): LinhaRanking[] {
  const valor = (l: LinhaRanking) => valorDaLinha(l, criterio, comBonus, base);
  return linhas
    .filter((l) => nivelMaximo === undefined || l.nivel <= nivelMaximo)
    .toSorted(
      (a, b) =>
        valor(b) - valor(a) || PESO_FONTE[a.fonte] - PESO_FONTE[b.fonte] || a.nivel - b.nivel,
    );
}
