import { listarOportunidades, type Oportunidade } from '../analysis/oportunidadesMercado';
import { lerRespostaMercado, type RespostaMercado } from '../domain/mercado';
import type { RegistroAnuncio, RepositorioMercado } from '../persistence/repositorioMercado';
import type { ResultadoComando } from '../shared/comandos';
import { erroParaCtx, type Logger } from '../shared/logger';
import type { PreferenciasMercado } from '../shared/preferenciasMercado';
import type { ProgressoVarredura, ResultadoVarredura, VarreduraMercado } from './varreduraMercado';

const DIA_MS = 86_400_000;
export const JANELA_SUMIDOS_MS = DIA_MS;
export const MAXIMO_SUMIDOS = 50;
export const JANELA_SEM_VARREDURA_MS = DIA_MS;
export const INTERVALO_RECALCULO_MS = 2_000;
export const AVISO_SEM_NICK =
  'Aguardando os dados do jogador para saber quais anúncios são seus; o Mercado começa em seguida.';
export const AVISO_BANCO =
  'Falha ao gravar o Mercado no banco local; os dados desta varredura podem estar incompletos.';
export const AVISO_SEM_CRITERIOS =
  'A tabela de preços não trouxe refino/IV de algumas vendas; esses preços ignoram o critério.';

export interface ModeloMercado {
  progresso: ProgressoVarredura;
  oportunidades: Oportunidade[];
  sumidos: RegistroAnuncio[];
  ultimaVarreduraEm: number | null;
  totais: { anunciosAtivos: number; vendas: number };
  aviso: string | null;
  prefs: PreferenciasMercado;
}

export interface DepsServicoMercado {
  repo: RepositorioMercado;
  varredura: VarreduraMercado;
  nick(): string | undefined;
  agora(): number;
  prefs(): PreferenciasMercado;
  log: Logger;
}

export class ServicoMercado {
  private oportunidades: Oportunidade[] = [];
  private sumidos: RegistroAnuncio[] = [];
  private ultimaVarreduraEm: number | null = null;
  private inicioVarredura: number | null = null;
  private inicioUltimaVarredura: number | null = null;
  private totais = { anunciosAtivos: 0, vendas: 0 };
  private falhaBanco = false;
  private faseAnterior: ProgressoVarredura['fase'] = 'parada';
  private vistosAvulsos = new Set<string>();
  private sujo = false;
  private ultimoRecalculoEm = -Infinity;
  private readonly ouvintes = new Set<() => void>();

  constructor(private readonly d: DepsServicoMercado) {}

  get modelo(): ModeloMercado {
    return {
      progresso: this.d.varredura.progresso,
      oportunidades: this.oportunidades,
      sumidos: this.sumidos,
      ultimaVarreduraEm: this.ultimaVarreduraEm,
      totais: this.totais,
      aviso: this.aviso(),
      prefs: this.d.prefs(),
    };
  }

  assinar(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  async carregar(): Promise<void> {
    await this.protegido('carregar', async () => {
      await this.d.repo.podar(this.d.agora());
      this.inicioUltimaVarredura = await this.d.repo.inicioUltimaVarredura();
      await this.recalcular();
    });
    this.notificar();
  }

  varrer(): boolean {
    if (this.d.nick() === undefined) {
      this.notificar();
      return false;
    }
    const iniciou = this.d.varredura.iniciar();
    if (iniciou) {
      this.inicioVarredura = this.d.agora();
      this.vistosAvulsos = new Set();
    }
    this.faseAnterior = this.d.varredura.progresso.fase;
    this.notificar();
    return iniciou;
  }

  parar(): void {
    this.d.varredura.parar();
    this.notificar();
  }

  aoResultadoComando(r: ResultadoComando): void {
    if (r.enviado) return;
    this.d.varredura.aoRecusa(r.t, r.motivo);
    this.notificar();
  }

  async aoMudarPreferencias(): Promise<void> {
    await this.protegido('recalcular', () => this.recalcular());
    this.notificar();
  }

  async receber(dados: unknown): Promise<void> {
    const nick = this.d.nick();
    const r = lerRespostaMercado(dados, this.d.agora(), nick);
    if (!r || (r.aba === 'vitrine' && nick === undefined)) return;
    const origem = this.d.varredura.aoResposta(r);
    if (r.invalidos)
      this.d.log.warn('Linhas do Mercado fora do esperado', { invalidos: r.invalidos });
    if (r.aba === 'vitrine' && origem === 'avulsa' && this.inicioVarredura !== null)
      for (const a of r.anuncios) this.vistosAvulsos.add(a.id);
    await this.protegido('gravar', async () => {
      const novas = await this.gravar(r);
      if (origem === 'da-varredura') this.d.varredura.registrarVendasNovas(novas);
      if (this.d.varredura.progresso.fase === 'parada') this.sujo = true;
    });
    this.notificar();
  }

  async tique(): Promise<void> {
    const resultado = this.d.varredura.tique();
    const fase = this.d.varredura.progresso.fase;
    const terminou = fase === 'parada' && this.faseAnterior !== 'parada';
    this.faseAnterior = fase;
    if (resultado || terminou) {
      await this.protegido('fechar varredura', async () => {
        if (resultado) await this.fechar(resultado);
        await this.recalcular();
      });
      if (terminou) this.inicioVarredura = null;
      this.notificar();
      return;
    }
    const agora = this.d.agora();
    if (!this.sujo || agora - this.ultimoRecalculoEm < INTERVALO_RECALCULO_MS) return;
    this.sujo = false;
    this.ultimoRecalculoEm = agora;
    await this.protegido('recalcular', () => this.recalcular());
    this.notificar();
  }

  private async gravar(r: RespostaMercado): Promise<number> {
    if (r.aba === 'vitrine') {
      await this.d.repo.gravarAnuncios(r.anuncios);
      return 0;
    }
    const novas = await this.d.repo.gravarVendas(r.vendas);
    this.d.log.debug('Vendas do Mercado gravadas', { recebidas: r.vendas.length, novas });
    return novas;
  }

  private async fechar(r: ResultadoVarredura): Promise<void> {
    const p = this.d.prefs();
    const agora = this.d.agora();
    const sumidos = await this.d.repo.fecharVarredura(
      new Set([...r.vistos, ...this.vistosAvulsos]),
      { min: p.precoMin, max: p.precoMax },
      r.tetoLido,
      agora,
    );
    this.ultimaVarreduraEm = agora;
    const inicio = this.inicioVarredura ?? agora;
    await this.d.repo.gravarInicioVarredura(inicio);
    this.inicioUltimaVarredura = inicio;
    this.d.log.info('Varredura do Mercado fechada', {
      vistos: r.vistos.size,
      tetoLido: r.tetoLido,
      completa: r.completa,
      sumidos,
    });
  }

  private async recalcular(): Promise<void> {
    const p = this.d.prefs();
    const agora = this.d.agora();
    const [ativos, vendas, sumidos] = await Promise.all([
      this.d.repo.anunciosAtivos({
        desde: this.inicioUltimaVarredura ?? agora - JANELA_SEM_VARREDURA_MS,
        agora,
      }),
      this.d.repo.vendasDesde(agora - p.diasVendas * DIA_MS),
      this.d.repo.sumidosDesde(agora - JANELA_SUMIDOS_MS),
    ]);
    this.oportunidades = listarOportunidades(ativos, vendas, p, agora);
    this.sumidos = sumidos
      .toSorted((a, b) => (b.sumiuEm ?? 0) - (a.sumiuEm ?? 0))
      .slice(0, MAXIMO_SUMIDOS);
    this.totais = { anunciosAtivos: ativos.length, vendas: vendas.length };
  }

  private async protegido(etapa: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      this.falhaBanco = false;
    } catch (erro) {
      this.falhaBanco = true;
      this.d.log.error('Falha no banco do Mercado', { etapa, ...erroParaCtx(erro) });
    }
  }

  private aviso(): string | null {
    if (this.falhaBanco) return AVISO_BANCO;
    if (this.d.nick() === undefined) return AVISO_SEM_NICK;
    const semCriterio = this.oportunidades.some((o) =>
      o.preco.semCriterios.some((c) => c === 'refino' || c === 'iv'),
    );
    return semCriterio ? AVISO_SEM_CRITERIOS : null;
  }

  private notificar(): void {
    for (const fn of this.ouvintes) {
      try {
        fn();
      } catch (erro) {
        this.d.log.error('Falha ao atualizar a aba Mercado', erroParaCtx(erro));
      }
    }
  }
}
