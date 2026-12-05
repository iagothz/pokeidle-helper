import type { AnuncioMercado, VendaMercado } from '../domain/mercado';
import type { Banco } from './banco';
import type { FaixaVarredura, FiltroAtivos, RegistroAnuncio } from './registrosMercado';

export type { FaixaVarredura, FiltroAtivos, RegistroAnuncio } from './registrosMercado';

const DIA_MS = 86_400_000;
export const RETENCAO_ANUNCIOS_DIAS = 30;
export const RETENCAO_VENDAS_DIAS = 60;
export const FALTAS_PARA_SUMIR = 2;
const CHAVE_INICIO_VARREDURA = 'mercado.inicioUltimaVarredura';

function dentroDaFaixa(preco: number, faixa: FaixaVarredura): boolean {
  return (faixa.min === null || preco >= faixa.min) && (faixa.max === null || preco <= faixa.max);
}

export class RepositorioMercado {
  constructor(private readonly banco: Banco) {}

  async gravarAnuncios(anuncios: readonly AnuncioMercado[]): Promise<void> {
    const tx = this.banco.transaction('anunciosMercado', 'readwrite');
    for (const a of anuncios) {
      const antigo = await tx.store.get(a.id);
      await tx.store.put({
        ...a,
        primeiraVez: antigo?.primeiraVez ?? a.vistoEm,
        ultimaVez: a.vistoEm,
        faltas: 0,
        primeiraFaltaEm: null,
        sumiuEm: null,
      });
    }
    await tx.done;
  }

  async gravarVendas(vendas: readonly VendaMercado[]): Promise<number> {
    const tx = this.banco.transaction('vendasMercado', 'readwrite');
    let novas = 0;
    for (const v of vendas) {
      if ((await tx.store.getKey(v.chave)) !== undefined) continue;
      await tx.store.put(v);
      novas++;
    }
    await tx.done;
    return novas;
  }

  async anunciosAtivos(filtro?: FiltroAtivos): Promise<RegistroAnuncio[]> {
    const todos = await this.banco.getAll('anunciosMercado');
    return todos.filter(
      (a) =>
        a.sumiuEm === null &&
        (!filtro ||
          (a.ultimaVez >= filtro.desde && (a.expiraEm === null || a.expiraEm > filtro.agora))),
    );
  }

  async gravarInicioVarredura(em: number): Promise<void> {
    await this.banco.put('meta', em, CHAVE_INICIO_VARREDURA);
  }

  async inicioUltimaVarredura(): Promise<number | null> {
    const valor = await this.banco.get('meta', CHAVE_INICIO_VARREDURA);
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
  }

  vendasDesde(em: number): Promise<VendaMercado[]> {
    return this.banco.getAllFromIndex('vendasMercado', 'porEm', IDBKeyRange.lowerBound(em));
  }

  async fecharVarredura(
    vistos: ReadonlySet<string>,
    faixa: FaixaVarredura,
    tetoLido: number,
    em: number,
  ): Promise<number> {
    const tx = this.banco.transaction('anunciosMercado', 'readwrite');
    let sumidos = 0;
    for await (const cursor of tx.store) {
      const a = cursor.value;
      if (a.sumiuEm !== null || vistos.has(a.id)) continue;
      if (a.preco > tetoLido || !dentroDaFaixa(a.preco, faixa)) continue;
      const faltas = a.faltas + 1;
      const primeiraFaltaEm = a.primeiraFaltaEm ?? em;
      const sumiu = faltas >= FALTAS_PARA_SUMIR;
      if (sumiu) sumidos++;
      await cursor.update({
        ...a,
        faltas,
        primeiraFaltaEm,
        sumiuEm: sumiu ? primeiraFaltaEm : null,
      });
    }
    await tx.done;
    return sumidos;
  }

  sumidosDesde(em: number): Promise<RegistroAnuncio[]> {
    return this.banco.getAllFromIndex('anunciosMercado', 'porSumiuEm', IDBKeyRange.lowerBound(em));
  }

  async podar(agora: number): Promise<void> {
    const tx = this.banco.transaction(['anunciosMercado', 'vendasMercado'], 'readwrite');
    const limiteAnuncios = IDBKeyRange.upperBound(agora - RETENCAO_ANUNCIOS_DIAS * DIA_MS, true);
    const limiteVendas = IDBKeyRange.upperBound(agora - RETENCAO_VENDAS_DIAS * DIA_MS, true);
    const indiceAnuncios = tx.objectStore('anunciosMercado').index('porUltimaVez');
    for await (const cursor of indiceAnuncios.iterate(limiteAnuncios)) await cursor.delete();
    const indiceVendas = tx.objectStore('vendasMercado').index('porEm');
    for await (const cursor of indiceVendas.iterate(limiteVendas)) await cursor.delete();
    await tx.done;
  }
}
