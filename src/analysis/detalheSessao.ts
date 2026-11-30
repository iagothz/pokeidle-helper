import type { Sessao } from '../domain/sessao';
import type { Raridade } from '../domain/casasBikes';
import { taxasDe, type Precos, type Taxas } from './taxas';

export interface NomesDetalhe {
  bola(id: number): string;
  item(id: number): string;
  especie(id: number): string;
}

export interface LinhaQuantidade {
  nome: string;
  qtd: number;
  valor: number | null;
}

export interface DetalheSessao {
  id: string;
  huntSlug: string;
  huntNome: string;
  inicio: number;
  fim: number;
  msAtivo: number;
  msTotal: number;
  taxas: Taxas;
  totais: {
    xpTreinador: number;
    xpPokemon: number;
    gold: number;
    lucro: number;
    custo: number;
    vendasAuto: number;
  };
  contagens: {
    abates: number;
    capturas: number;
    fugas: number;
    desmaios: number;
    xpPerdido: number;
    shiniesVistos: number;
    shinies: number;
  };
  combate: {
    golpesDados: number;
    danoCausado: number;
    golpesRecebidos: number;
    golpesSuperEfetivos: number;
    danoRecebido: number;
  };
  pokemon: { nome: string; nivelInicial: number | null; nivelFinal: number | null } | null;
  sazonal: string | null;
  bicicleta: Raridade | null;
  bonus: string[] | null;
  consumo: LinhaQuantidade[];
  drops: LinhaQuantidade[];
  spawns: LinhaQuantidade[];
}

const HORA_MS = 3_600_000;

function linhas(
  mapa: Record<string, number>,
  nome: (id: number) => string,
  preco: ((id: number) => number) | null,
): LinhaQuantidade[] {
  return Object.entries(mapa)
    .filter(([, qtd]) => qtd > 0)
    .map(([id, qtd]) => ({
      nome: nome(Number(id)),
      qtd,
      valor: preco ? Math.max(0, preco(Number(id)) || 0) * qtd : null,
    }))
    .sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0) || b.qtd - a.qtd);
}

export function detalharSessao(s: Sessao, precos: Precos, nomes: NomesDetalhe): DetalheSessao {
  const taxas = taxasDe(s, precos);
  const horas = s.msAtivo / HORA_MS;
  const ficha = s.pokemon;
  return {
    id: s.id,
    huntSlug: s.huntSlug,
    huntNome: s.huntNome,
    inicio: s.inicio,
    fim: s.fim,
    msAtivo: s.msAtivo,
    msTotal: Math.max(0, s.fim - s.inicio),
    taxas,
    totais: {
      xpTreinador: s.xpTreinador,
      xpPokemon: s.xpPokemon,
      gold: s.gold,
      lucro: taxas.lucroRealH * horas,
      custo: taxas.custoH * horas,
      vendasAuto: s.vendasAuto,
    },
    contagens: {
      abates: s.abates,
      capturas: s.capturas,
      fugas: s.fugas,
      desmaios: s.desmaios,
      xpPerdido: s.xpPerdido,
      shiniesVistos: s.shiniesVistos,
      shinies: s.shinies,
    },
    combate: {
      golpesDados: s.golpesDados,
      danoCausado: s.danoCausado,
      golpesRecebidos: s.golpesRecebidos,
      golpesSuperEfetivos: s.golpesSuperEfetivos,
      danoRecebido: s.danoRecebido,
    },
    pokemon: ficha
      ? {
          nome: ficha.speciesId !== undefined ? nomes.especie(ficha.speciesId) : `#${ficha.id}`,
          nivelInicial: ficha.level ?? null,
          nivelFinal: ficha.levelFinal ?? ficha.level ?? null,
        }
      : null,
    sazonal: s.sazonal?.tipo ?? null,
    bicicleta: s.bicicleta ?? null,
    bonus: s.bonus?.ativos ?? null,
    consumo: [
      ...linhas(s.bolas, nomes.bola, precos.bola),
      ...linhas(s.pocoes, nomes.item, precos.item),
      ...linhas(s.revives, nomes.item, precos.item),
      ...linhas(s.tokens, nomes.item, precos.item),
    ],
    drops: Object.entries(s.drops)
      .filter(([, d]) => d.qtd > 0)
      .map(([id, d]) => ({
        nome: d.nome ?? nomes.item(Number(id)),
        qtd: d.qtd,
        valor: Math.max(0, precos.item(Number(id)) || 0) * d.qtd,
      }))
      .sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0) || b.qtd - a.qtd),
    spawns: linhas(s.spawns, nomes.especie, null),
  };
}
