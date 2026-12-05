import type { AnuncioMercado, RespostaMercado, VendaMercado } from '../domain/mercado';
import type {
  Comando,
  ComandoMarketHistoricoGlobal,
  ComandoMarketListar,
  MotivoRecusa,
} from '../shared/comandos';
import type { Logger } from '../shared/logger';
import type { PreferenciasMercado } from '../shared/preferenciasMercado';

export const INTERVALO_MIN_MS = 1_500;
export const TEMPO_LIMITE_MS = 8_000;
export const ESPERA_AVULSA_MS = 3_000;
export const TEMPOS_LIMITE_PARA_ENCERRAR = 2;
export const ESPERA_RECUSA_MS = 3_000;
export const AVULSAS_PARA_ENCERRAR = 5;
export const SEQ_INICIAL = 900_000_000;
export const PAGINAS_VENDAS_POR_ESPECIE = 3;
const ORDEM_VARREDURA = 'baratos';

export type FaseVarredura = 'parada' | 'vendas' | 'anuncios';

export interface ProgressoVarredura {
  fase: FaseVarredura;
  pagina: number;
  paginasLidas: number;
  anuncios: number;
  vendas: number;
  especies: number;
  pausada: boolean;
  motivoFim: string | null;
}

export interface ResultadoVarredura {
  vistos: ReadonlySet<string>;
  tetoLido: number;
  completa: boolean;
}

export interface DepsVarredura {
  enviar(c: Comando): boolean;
  agora(): number;
  prefs(): PreferenciasMercado;
  pausada(): boolean;
  log: Logger;
}

interface ContagemEspecie {
  nome: string;
  anuncios: number;
  menorPreco: number;
}

const FILTRO_VITRINE: Omit<ComandoMarketListar, 'pagina' | 'precoMin' | 'precoMax'> = {
  t: 'market.listar',
  tipo: 'pokemon',
  moeda: 'gold',
  busca: '',
  ordem: 'baratos',
  criterios: [],
  elementos: [],
  tiposUnidos: true,
  categoria: '',
  soShiny: false,
  soP5: false,
  soMega: false,
  soLendario: false,
  soTmElemental: false,
  soTmAoe: false,
  semOutland: false,
  nivelMin: '',
  nivelMax: '',
  potenciaMin: '',
  potenciaMax: '',
  qualidadeMin: '',
  qualidadeMax: '',
  notaMin: '',
  notaMax: '',
  bstMin: '',
  bstMax: '',
  ivHpMin: '',
  ivHpMax: '',
  ivAtkMin: '',
  ivAtkMax: '',
  ivDefMin: '',
  ivDefMax: '',
  ivSpAtkMin: '',
  ivSpAtkMax: '',
  ivSpDefMin: '',
  ivSpDefMax: '',
  ivSpdMin: '',
  ivSpdMax: '',
  especieId: 0,
};

const textoPreco = (n: number | null) => (n === null ? '' : String(Math.floor(n)));

export class VarreduraMercado {
  private fase: FaseVarredura = 'parada';
  private pagina = 0;
  private paginasLidas = 0;
  private totalAnuncios = 0;
  private totalVendas = 0;
  private motivoFim: string | null = null;
  private estaPausada = false;
  private aguardando = false;
  private enviadoEm = 0;
  private proximoEnvioEm = 0;
  private temposLimite = 0;
  private avulsasSeguidas = 0;
  private semConexaoAte = 0;
  private seq = SEQ_INICIAL - 1;
  private paginaVendas = 0;
  private seqEsperado = -1;
  private vistos = new Set<string>();
  private tetoLido = 0;
  private especies = new Map<number, ContagemEspecie>();
  private filaEspecies: string[] = [];
  private resultadoPendente: ResultadoVarredura | null = null;

  constructor(private readonly d: DepsVarredura) {}

  get progresso(): ProgressoVarredura {
    return {
      fase: this.fase,
      pagina: this.pagina,
      paginasLidas: this.paginasLidas,
      anuncios: this.totalAnuncios,
      vendas: this.totalVendas,
      especies: this.filaEspecies.length,
      pausada: this.estaPausada,
      motivoFim: this.motivoFim,
    };
  }

  iniciar(): boolean {
    if (this.fase !== 'parada') return false;
    this.fase = 'anuncios';
    this.pagina = 0;
    this.paginasLidas = 0;
    this.totalAnuncios = 0;
    this.totalVendas = 0;
    this.motivoFim = null;
    this.aguardando = false;
    this.temposLimite = 0;
    this.avulsasSeguidas = 0;
    this.semConexaoAte = 0;
    this.proximoEnvioEm = 0;
    this.enviadoEm = -Infinity;
    this.vistos = new Set();
    this.tetoLido = 0;
    this.especies = new Map();
    this.filaEspecies = [];
    this.paginaVendas = 0;
    this.resultadoPendente = null;
    this.d.log.info('Varredura do Mercado iniciada', { paginasMax: this.d.prefs().paginasMax });
    this.tique();
    return true;
  }

  parar(): void {
    if (this.fase === 'parada') return;
    this.resultadoPendente = null;
    this.encerrar('parada');
  }

  aoResposta(r: RespostaMercado): 'da-varredura' | 'avulsa' {
    if (!this.ehEsperada(r)) {
      if (this.fase !== 'parada') this.contarAvulsa(r);
      return 'avulsa';
    }
    this.aguardando = false;
    this.temposLimite = 0;
    this.avulsasSeguidas = 0;
    this.paginasLidas++;
    if (r.aba === 'vitrine') this.lerAnuncios(r.anuncios, r.linhas, r.totalPaginas);
    else this.lerVendas(r.vendas, r.temMais);
    return 'da-varredura';
  }

  registrarVendasNovas(quantidade: number): void {
    this.totalVendas += quantidade;
  }

  aoRecusa(t: string, motivo: MotivoRecusa | undefined): void {
    if (this.fase === 'parada' || !t.startsWith('market.')) return;
    this.aguardando = false;
    if (motivo === 'sem-conexao' || motivo === 'limite') {
      const agora = this.d.agora();
      if (motivo === 'sem-conexao') {
        this.semConexaoAte = agora + ESPERA_RECUSA_MS;
        this.estaPausada = true;
      }
      this.proximoEnvioEm = Math.max(this.proximoEnvioEm, agora + ESPERA_RECUSA_MS);
      this.d.log.info('Pedido do Mercado adiado', { motivo, fase: this.fase, pagina: this.pagina });
      return;
    }
    this.contarTempoLimite();
  }

  tique(): ResultadoVarredura | null {
    const resultado = this.resultadoPendente;
    this.resultadoPendente = null;
    if (this.fase === 'parada') return resultado;
    const agora = this.d.agora();
    this.estaPausada = this.d.pausada() || agora < this.semConexaoAte;
    if (this.estaPausada) {
      this.aguardando = false;
      return resultado;
    }
    if (this.aguardando) {
      if (agora - this.enviadoEm < TEMPO_LIMITE_MS) return resultado;
      this.aguardando = false;
      if (this.contarTempoLimite()) return resultado;
    }
    if (agora < this.proximoEnvioEm || agora - this.enviadoEm < INTERVALO_MIN_MS) return resultado;
    this.enviarAtual(agora);
    return resultado;
  }

  private ehEsperada(r: RespostaMercado): boolean {
    if (!this.aguardando) return false;
    if (this.fase === 'anuncios')
      return (
        r.aba === 'vitrine' &&
        r.pagina === this.pagina &&
        (r.ordem === null || r.ordem === ORDEM_VARREDURA) &&
        !(r.linhas > 0 && r.anuncios.length === 0)
      );
    if (this.fase === 'vendas') return r.aba === 'historicoGlobal' && r.seq === this.seqEsperado;
    return false;
  }

  private enviarAtual(agora: number): void {
    const comando = this.fase === 'anuncios' ? this.pedidoAnuncios() : this.pedidoVendas();
    this.enviadoEm = agora;
    if (!this.d.enviar(comando)) {
      this.d.log.warn('Pedido do Mercado recusado', { fase: this.fase, pagina: this.pagina });
      this.contarTempoLimite();
      return;
    }
    this.aguardando = true;
  }

  private pedidoAnuncios(): ComandoMarketListar {
    const p = this.d.prefs();
    return {
      ...FILTRO_VITRINE,
      precoMin: textoPreco(p.precoMin),
      precoMax: textoPreco(p.precoMax),
      pagina: this.pagina,
    };
  }

  private pedidoVendas(): ComandoMarketHistoricoGlobal {
    this.seqEsperado = ++this.seq;
    return {
      t: 'market.historicoGlobal',
      pagina: this.paginaVendas,
      seq: this.seqEsperado,
      tipo: 'pokemon',
      moeda: 'gold',
      busca: this.filaEspecies[this.pagina] ?? '',
    };
  }

  private contarAvulsa(r: RespostaMercado): void {
    this.aguardando = false;
    this.proximoEnvioEm = Math.max(this.proximoEnvioEm, this.d.agora() + ESPERA_AVULSA_MS);
    this.avulsasSeguidas++;
    this.d.log.debug('Resposta do Mercado fora da varredura', {
      aba: r.aba,
      pagina: r.pagina,
      seguidas: this.avulsasSeguidas,
    });
    if (this.avulsasSeguidas >= AVULSAS_PARA_ENCERRAR) this.encerrar('respostas fora do esperado');
  }

  private contarTempoLimite(): boolean {
    this.temposLimite++;
    this.d.log.warn('Mercado sem resposta', { fase: this.fase, pagina: this.pagina });
    if (this.temposLimite < TEMPOS_LIMITE_PARA_ENCERRAR) return false;
    this.encerrar('tempo limite');
    return true;
  }

  private lerAnuncios(
    anuncios: readonly AnuncioMercado[],
    linhas: number,
    totalPaginas: number | null,
  ): void {
    const p = this.d.prefs();
    this.totalAnuncios += anuncios.length;
    let passouDoTeto = false;
    for (const a of anuncios) {
      this.vistos.add(a.id);
      this.tetoLido = Math.max(this.tetoLido, a.preco);
      if (p.precoMax !== null && a.preco > p.precoMax) passouDoTeto = true;
      this.contarEspecie(a);
    }
    const ultima = linhas === 0 || (totalPaginas !== null && this.pagina + 1 >= totalPaginas);
    if (ultima || passouDoTeto || this.paginasLidas >= p.paginasMax) {
      this.fecharAnuncios(ultima && !passouDoTeto);
      return;
    }
    this.pagina++;
  }

  private contarEspecie(a: AnuncioMercado): void {
    const atual = this.especies.get(a.especieId);
    if (!atual) {
      this.especies.set(a.especieId, { nome: a.nome, anuncios: 1, menorPreco: a.preco });
      return;
    }
    atual.anuncios++;
    atual.menorPreco = Math.min(atual.menorPreco, a.preco);
  }

  private fecharAnuncios(completa: boolean): void {
    this.resultadoPendente = { vistos: this.vistos, tetoLido: this.tetoLido, completa };
    const nomes = new Set<string>();
    this.filaEspecies = [...this.especies.values()]
      .filter((e) => e.nome !== '')
      .sort((a, b) => b.anuncios - a.anuncios || a.menorPreco - b.menorPreco)
      .map((e) => e.nome)
      .filter((nome) => !nomes.has(nome) && nomes.add(nome))
      .slice(0, this.d.prefs().paginasMax);
    this.d.log.info('Anúncios do Mercado lidos', {
      paginas: this.paginasLidas,
      anuncios: this.totalAnuncios,
      completa,
      especies: this.filaEspecies.length,
    });
    if (this.filaEspecies.length === 0) {
      this.encerrar('concluída');
      return;
    }
    this.fase = 'vendas';
    this.pagina = 0;
  }

  private lerVendas(vendas: readonly VendaMercado[], temMais: boolean): void {
    const nome = this.filaEspecies[this.pagina];
    const daEspecie = vendas.filter((v) => v.nome === nome).length;
    const proximaPagina = this.paginaVendas + 1;
    if (temMais && daEspecie * 2 < vendas.length && proximaPagina < PAGINAS_VENDAS_POR_ESPECIE) {
      this.paginaVendas = proximaPagina;
      return;
    }
    this.paginaVendas = 0;
    this.pagina++;
    if (this.pagina >= this.filaEspecies.length) this.encerrar('concluída');
  }

  private encerrar(motivo: string): void {
    this.fase = 'parada';
    this.aguardando = false;
    this.motivoFim = motivo;
    this.d.log.info('Varredura do Mercado encerrada', {
      motivo,
      paginas: this.paginasLidas,
      anuncios: this.totalAnuncios,
      vendas: this.totalVendas,
    });
  }
}
