import { multAtrasados } from './atrasados';

export const VIP_MULT_XP = 1.5;
export const BOOST_GUILD_MULT = 1.1;

export interface TipoBoost {
  chave: string;
  mult: number;
}

export interface EntradaMultiplicadores {
  agora: number;
  tiposBoost: readonly TipoBoost[];
  loja?: { vipAte?: number | undefined; boosts?: Readonly<Record<string, number>> | undefined };
  guildBonusPct?: number | undefined;
  guildBoostAte?: number | undefined;
  farmEventoPct?: number | undefined;
  evento?: EventoXp | undefined;
  bonusXp?: BonusXpServidor | undefined;
  atrasadosAlvo?: number | undefined;
  nivelTreinador?: number | undefined;
}

export interface ParteBonusXp {
  id: string;
  tr: number;
  pk: number;
  ate?: number | undefined;
}

export interface BonusXpServidor {
  tr: number;
  pk: number;
  partes: readonly ParteBonusXp[];
}

export interface AtrasadosNaFaixa {
  alvo: number;
  mult: number;
}

export interface EventoXp {
  xpTreinadorPct?: number | undefined;
  xpPokemonPct?: number | undefined;
  ate?: number | undefined;
}

export type BonusAtivo =
  { rotulo: string; mult: number; ate?: number } | { rotulo: string; pct: number; ate?: number };

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export function textoBonus(b: BonusAtivo): string {
  return 'mult' in b
    ? `${b.rotulo} ×${decimal.format(b.mult)}`
    : `${b.rotulo} +${decimal.format(b.pct)}%`;
}

export interface Multiplicadores {
  xpTreinador: number;
  xpPokemon: number;
  bonusLootPct: number;
  ativos: BonusAtivo[];
  atrasados?: AtrasadosNaFaixa;
}

export const MULTIPLICADORES_NEUTROS: Readonly<Multiplicadores> = Object.freeze({
  xpTreinador: 1,
  xpPokemon: 1,
  bonusLootPct: 0,
  ativos: [],
});

export interface FaixaBonus {
  horas: number;
  xpTreinador: number;
  xpPokemon: number;
  atrasados?: AtrasadosNaFaixa;
}

export const FAIXA_NEUTRA: Readonly<FaixaBonus> = Object.freeze({
  horas: Infinity,
  xpTreinador: 1,
  xpPokemon: 1,
});

const MS_HORA = 3_600_000;

const ROTULOS_BOOST: Record<string, string> = {
  xp: 'boost XP treinador',
  pokexp: 'boost XP pokémon',
  loot: 'boost loot',
};

const ROTULOS_BONUS_XP: Record<string, string> = {
  vip: 'VIP',
  boostXp: 'XP Boost',
  boostPokexp: 'XP Boost Pokemon',
  guildBoost: 'Boost da Guild',
  twitch: 'Bônus Twitch',
  kick: 'Bônus na Kick',
  atrasados: 'Boost dos Atrasados',
  sacrificio: 'Boost do Sacrifício',
  sacrificioShiny: 'Boost do Sacrifício Shiny',
  guild: 'Guild no ranking',
  evento: 'Evento',
  raid: 'Raid Gigantamax',
  outros: 'Outro bônus',
};

interface ParteXp {
  xpTreinador: number;
  xpPokemon: number;
  ativos: BonusAtivo[];
  atrasados?: AtrasadosNaFaixa;
}

const fatorValido = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

function ativosDaParte(p: ParteBonusXp): BonusAtivo[] {
  const rotulo = ROTULOS_BONUS_XP[p.id] ?? p.id;
  const ate = Number(p.ate) > 0 ? { ate: Number(p.ate) } : {};
  const tr = fatorValido(p.tr);
  const pk = fatorValido(p.pk);
  if (tr === pk) return tr === 1 ? [] : [{ rotulo, mult: tr, ...ate }];
  if (tr === 1 || pk === 1) return [{ rotulo, mult: tr === 1 ? pk : tr, ...ate }];
  return [
    { rotulo: `${rotulo} treinador`, mult: tr, ...ate },
    { rotulo: `${rotulo} pokémon`, mult: pk, ...ate },
  ];
}

function xpDoServidor(b: BonusXpServidor, e: EntradaMultiplicadores): ParteXp {
  const produto = (lista: readonly ParteBonusXp[], k: 'tr' | 'pk') =>
    lista.reduce((m, x) => m * fatorValido(x[k]), 1);
  const resto = (k: 'tr' | 'pk') => {
    const r = fatorValido(b[k]) / produto(b.partes, k);
    return Math.abs(r - 1) < 1e-4 ? 1 : r;
  };
  const partes = b.partes.filter((p) => !(Number(p.ate) > 0) || Number(p.ate) > e.agora);
  const outros = { id: 'outros', tr: resto('tr'), pk: resto('pk') };
  if (outros.tr !== 1 || outros.pk !== 1) partes.push(outros);
  const parteAtrasados = partes.find((p) => p.id === 'atrasados');
  const multAtr = parteAtrasados ? fatorValido(parteAtrasados.tr) : 1;
  return {
    xpTreinador: produto(partes, 'tr'),
    xpPokemon: produto(partes, 'pk'),
    ativos: partes.flatMap(ativosDaParte),
    ...(multAtr > 1 && Number(e.atrasadosAlvo) > 0
      ? { atrasados: { alvo: Number(e.atrasadosAlvo), mult: multAtr } }
      : {}),
  };
}

function xpLocal(e: EntradaMultiplicadores, boost: (chave: string) => number): ParteXp {
  const ativos: BonusAtivo[] = [];
  const vigente = (ate: number | undefined) => (Number(ate) || 0) > e.agora;
  const vip = vigente(e.loja?.vipAte) ? VIP_MULT_XP : 1;
  if (vip !== 1) ativos.push({ rotulo: 'VIP', mult: vip, ate: Number(e.loja?.vipAte) });
  const boosts = { xp: boost('xp'), pokexp: boost('pokexp') };
  for (const [chave, mult] of Object.entries(boosts))
    if (mult !== 1)
      ativos.push({
        rotulo: ROTULOS_BOOST[chave] ?? chave,
        mult,
        ate: Number(e.loja?.boosts?.[chave]),
      });
  const guildPct = Math.max(0, Number(e.guildBonusPct) || 0);
  if (guildPct > 0) ativos.push({ rotulo: 'guild', pct: guildPct });
  const boostGuild = vigente(e.guildBoostAte) ? BOOST_GUILD_MULT : 1;
  if (boostGuild !== 1)
    ativos.push({ rotulo: 'boost da guild', mult: boostGuild, ate: Number(e.guildBoostAte) });
  const eventoVigente = vigente(e.evento?.ate);
  const pctEvento = (v: number | undefined) => (eventoVigente ? Math.max(0, Number(v) || 0) : 0);
  const evTreinador = pctEvento(e.evento?.xpTreinadorPct);
  const evPokemon = pctEvento(e.evento?.xpPokemonPct);
  const ateEvento = Number(e.evento?.ate);
  if (evTreinador > 0 && evTreinador === evPokemon)
    ativos.push({ rotulo: 'evento de XP', pct: evTreinador, ate: ateEvento });
  else {
    if (evTreinador > 0)
      ativos.push({ rotulo: 'evento de XP treinador', pct: evTreinador, ate: ateEvento });
    if (evPokemon > 0)
      ativos.push({ rotulo: 'evento de XP pokémon', pct: evPokemon, ate: ateEvento });
  }
  const multAtr =
    e.nivelTreinador !== undefined ? multAtrasados(e.atrasadosAlvo, e.nivelTreinador) : 1;
  if (multAtr !== 1)
    ativos.push({ rotulo: ROTULOS_BONUS_XP.atrasados ?? 'atrasados', mult: multAtr });
  const comum = vip * (1 + guildPct / 100) * boostGuild * multAtr;
  return {
    xpTreinador: boosts.xp * comum * (1 + evTreinador / 100),
    xpPokemon: boosts.pokexp * comum * (1 + evPokemon / 100),
    ativos,
    ...(multAtr > 1 ? { atrasados: { alvo: Number(e.atrasadosAlvo), mult: multAtr } } : {}),
  };
}

export function calcularMultiplicadores(e: EntradaMultiplicadores): Multiplicadores {
  const vigente = (ate: number | undefined) => (Number(ate) || 0) > e.agora;
  const boost = (chave: string) => {
    if (!vigente(e.loja?.boosts?.[chave])) return 1;
    const mult = e.tiposBoost.find((b) => b.chave === chave)?.mult ?? 1;
    return Number.isFinite(mult) && mult > 0 ? mult : 1;
  };
  const xp = e.bonusXp ? xpDoServidor(e.bonusXp, e) : xpLocal(e, boost);
  const ativos = [...xp.ativos];
  const loot = boost('loot');
  if (loot !== 1)
    ativos.push({ rotulo: 'boost loot', mult: loot, ate: Number(e.loja?.boosts?.loot) });
  const guildPct = Math.max(0, Number(e.guildBonusPct) || 0);
  const farmPct = Math.max(0, Number(e.farmEventoPct) || 0);
  if (farmPct > 0) ativos.push({ rotulo: 'evento de farm', pct: farmPct });
  return {
    xpTreinador: xp.xpTreinador,
    xpPokemon: xp.xpPokemon,
    bonusLootPct: (loot - 1) * 100 + guildPct + farmPct,
    ativos,
    ...(xp.atrasados ? { atrasados: xp.atrasados } : {}),
  };
}

export function faixaNoNivel(f: FaixaBonus, nivelTreinador: number): FaixaBonus {
  if (!f.atrasados || !(f.atrasados.mult > 0)) return f;
  const fator = multAtrasados(f.atrasados.alvo, nivelTreinador) / f.atrasados.mult;
  if (fator === 1) return f;
  return { ...f, xpTreinador: f.xpTreinador * fator, xpPokemon: f.xpPokemon * fator };
}

function vencimentosFuturos(e: EntradaMultiplicadores): number[] {
  const candidatos = [
    e.loja?.vipAte,
    e.guildBoostAte,
    e.evento?.ate,
    ...Object.values(e.loja?.boosts ?? {}),
    ...(e.bonusXp?.partes ?? []).map((p) => p.ate),
  ];
  const futuros = candidatos.map(Number).filter((t) => Number.isFinite(t) && t > e.agora);
  return [...new Set(futuros)].toSorted((a, b) => a - b);
}

export function faixasDeBonus(e: EntradaMultiplicadores): FaixaBonus[] {
  const inicios = [e.agora, ...vencimentosFuturos(e)];
  return inicios.map((inicio, i) => {
    const m = calcularMultiplicadores({ ...e, agora: inicio });
    const fim = inicios[i + 1];
    return {
      horas: fim === undefined ? Infinity : (fim - inicio) / MS_HORA,
      xpTreinador: m.xpTreinador,
      xpPokemon: m.xpPokemon,
      ...(m.atrasados ? { atrasados: m.atrasados } : {}),
    };
  });
}

export function faixaEm(
  faixas: readonly FaixaBonus[],
  horas: number,
): { faixa: FaixaBonus; restante: number } {
  let inicio = 0;
  for (const faixa of faixas) {
    const fim = inicio + faixa.horas;
    if (horas < fim) return { faixa, restante: fim - horas };
    inicio = fim;
  }
  return { faixa: faixas.at(-1) ?? FAIXA_NEUTRA, restante: Infinity };
}
