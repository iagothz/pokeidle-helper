import type { AnuncioMercado, FichaMercado, VendaMercado } from '../domain/mercado';
import type { PreferenciasMercado } from '../shared/preferenciasMercado';
import { precoJusto, type PrecoJusto } from './precoJusto';

export const COMISSAO_OURO = 0.15;
export const DIARIA_POKEMON = 100_000;
export const NIVEL_MIN_ANUNCIO = 50;
export const NOTA_MIN_ANUNCIO = 3.5;

export interface Oportunidade {
  anuncio: AnuncioMercado;
  preco: PrecoJusto;
  margem: number;
  margemPct: number;
}

export function margemLiquida(precoJusto: number, preco: number, diasAnuncio: number): number {
  return (1 - COMISSAO_OURO) * precoJusto - preco - DIARIA_POKEMON * diasAnuncio;
}

export function podeReanunciar(f: FichaMercado): boolean {
  if (f.shiny || f.p5 || f.lendario || f.mitico) return true;
  return f.nivel >= NIVEL_MIN_ANUNCIO && f.nota !== null && f.nota >= NOTA_MIN_ANUNCIO;
}

function elegivel(a: AnuncioMercado, agora: number): boolean {
  if (a.moeda !== 'ouro' || a.qtd !== 1 || a.meu) return false;
  if (a.retidoAte !== null && a.retidoAte > agora) return false;
  return podeReanunciar(a);
}

const chaveGrupo = (f: FichaMercado) => `${f.especieId}|${f.forma}|${f.shiny}|${f.p5}`;

function agrupar<T extends FichaMercado>(lista: readonly T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const x of lista) {
    const chave = chaveGrupo(x);
    const grupo = grupos.get(chave);
    if (grupo) grupo.push(x);
    else grupos.set(chave, [x]);
  }
  return grupos;
}

export function listarOportunidades(
  ativos: readonly AnuncioMercado[],
  vendas: readonly VendaMercado[],
  p: PreferenciasMercado,
  agora: number,
): Oportunidade[] {
  const opcoes = { amostrasMinimas: p.amostrasMinimas, diasVendas: p.diasVendas, agora };
  const vendasPorGrupo = agrupar(vendas);
  const ativosPorGrupo = agrupar(ativos);
  const lista: Oportunidade[] = [];
  for (const anuncio of ativos) {
    if (!elegivel(anuncio, agora)) continue;
    const chave = chaveGrupo(anuncio);
    const preco = precoJusto(
      anuncio,
      vendasPorGrupo.get(chave) ?? [],
      ativosPorGrupo.get(chave) ?? [],
      opcoes,
    );
    if (!preco) continue;
    const margem = margemLiquida(preco.valor, anuncio.preco, p.diasAnuncio);
    const margemPct = (margem / anuncio.preco) * 100;
    if (margemPct < p.margemMinimaPct) continue;
    lista.push({ anuncio, preco, margem, margemPct });
  }
  return lista.sort((a, b) => b.margem - a.margem);
}
