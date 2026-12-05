import { useEffect, useState } from 'preact/hooks';
import type { Oportunidade } from '../analysis/oportunidadesMercado';
import type { FontePreco, PrecoJusto } from '../analysis/precoJusto';
import type { ModeloMercado } from '../content/servicoMercado';
import type { ProgressoVarredura } from '../content/varreduraMercado';
import type { FichaMercado } from '../domain/mercado';
import type { RegistroAnuncio } from '../persistence/repositorioMercado';
import { lerPreferenciasMercado, type PreferenciasMercado } from '../shared/preferenciasMercado';
import { curto, fracao, numero } from './formatar';

export interface AcoesMercado {
  modelo(): ModeloMercado;
  assinar(fn: () => void): () => void;
  varrer(): boolean;
  parar(): void;
  salvar(p: PreferenciasMercado): void;
}

const MAX_LINHAS_OPORTUNIDADES = 100;
const ATUALIZAR_MS = 1000;

const ROTULO_FONTE: Record<FontePreco, string> = {
  'vendas-estrito': 'vendas',
  'vendas-grupo': 'vendas (grupo)',
  anuncios: 'anúncios',
};

const MOTIVO_FIM: Record<string, string> = {
  concluída: 'concluída',
  parada: 'interrompida',
  'tempo limite': 'encerrada: o jogo parou de responder',
  'respostas fora do esperado': 'encerrada: respostas do Mercado fora do esperado (RMT em uso?)',
};

const formatoHora = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function usarModeloMercado(acoes: AcoesMercado): ModeloMercado {
  const [modelo, definir] = useState(() => acoes.modelo());
  useEffect(() => {
    const atualizar = () => definir(acoes.modelo());
    const cancelar = acoes.assinar(atualizar);
    const relogio = setInterval(atualizar, ATUALIZAR_MS);
    return () => {
      cancelar();
      clearInterval(relogio);
    };
  }, [acoes]);
  return modelo;
}

export function textoFonte(p: PrecoJusto): string {
  const partes = [
    ROTULO_FONTE[p.fonte],
    `${numero(p.amostras)} ${p.amostras === 1 ? 'amostra' : 'amostras'}`,
  ];
  const sem = p.semCriterios.flatMap((c) =>
    c === 'refino' ? ['refino'] : c === 'iv' ? ['IV'] : [],
  );
  if (sem.length) partes.push(`sem ${sem.join('/')}`);
  return partes.join(' · ');
}

function nomeFicha(f: FichaMercado): string {
  const marcas = [f.shiny ? '✨' : '', f.p5 ? 'P5' : ''].filter(Boolean).join(' ');
  return marcas ? `${f.nome} ${marcas}` : f.nome;
}

function textoProgresso(p: ProgressoVarredura): string {
  if (p.fase === 'anuncios')
    return `Lendo anúncios: página ${numero(p.pagina + 1)} · ${numero(p.anuncios)} anúncios`;
  if (p.fase === 'vendas')
    return `Lendo preços: espécie ${numero(p.pagina + 1)} de ${numero(p.especies)} · ${numero(p.vendas)} vendas novas`;
  return p.motivoFim ? `Última varredura ${MOTIVO_FIM[p.motivoFim] ?? p.motivoFim}.` : '';
}

function numeroOuNulo(valor: string): number | null {
  const n = Number(valor);
  return valor.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
}

function Campo({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (v: string) => void;
}) {
  return (
    <label>
      {rotulo}
      <input
        class="campo-nivel"
        type="number"
        min={0}
        value={valor ?? ''}
        onChange={(e) => aoMudar((e.target as HTMLInputElement).value)}
      />
    </label>
  );
}

function Configuracao({ acoes, inicial }: { acoes: AcoesMercado; inicial: PreferenciasMercado }) {
  const [prefs, definir] = useState(inicial);
  const salvar = (parcial: Partial<PreferenciasMercado>) => {
    const novo = lerPreferenciasMercado({ ...prefs, ...parcial });
    definir(novo);
    acoes.salvar(novo);
  };
  const inteiro = (v: string, padrao: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : padrao;
  };
  return (
    <div class="controles">
      <Campo
        rotulo="Margem mínima (%)"
        valor={prefs.margemMinimaPct}
        aoMudar={(v) => salvar({ margemMinimaPct: Math.max(0, Number(v) || 0) })}
      />
      <Campo
        rotulo="Dias de anúncio"
        valor={prefs.diasAnuncio}
        aoMudar={(v) => salvar({ diasAnuncio: inteiro(v, prefs.diasAnuncio) })}
      />
      <Campo
        rotulo="Preço mín"
        valor={prefs.precoMin}
        aoMudar={(v) => salvar({ precoMin: numeroOuNulo(v) })}
      />
      <Campo
        rotulo="Preço máx"
        valor={prefs.precoMax}
        aoMudar={(v) => salvar({ precoMax: numeroOuNulo(v) })}
      />
      <Campo
        rotulo="Amostras mínimas"
        valor={prefs.amostrasMinimas}
        aoMudar={(v) => salvar({ amostrasMinimas: inteiro(v, prefs.amostrasMinimas) })}
      />
      <Campo
        rotulo="Dias de vendas"
        valor={prefs.diasVendas}
        aoMudar={(v) => salvar({ diasVendas: inteiro(v, prefs.diasVendas) })}
      />
      <Campo
        rotulo="Páginas por varredura"
        valor={prefs.paginasMax}
        aoMudar={(v) => salvar({ paginasMax: inteiro(v, prefs.paginasMax) })}
      />
    </div>
  );
}

function TabelaOportunidades({ lista }: { lista: readonly Oportunidade[] }) {
  if (lista.length === 0)
    return <p class="muted">Nenhum anúncio com margem acima do mínimo nos dados atuais.</p>;
  return (
    <table class="oportunidades">
      <thead>
        <tr>
          <th>Espécie</th>
          <th>Nv</th>
          <th>Nota</th>
          <th>IV</th>
          <th>Refino</th>
          <th>Preço</th>
          <th>Justo</th>
          <th>Fonte</th>
          <th>Margem</th>
          <th>%</th>
        </tr>
      </thead>
      <tbody>
        {lista.slice(0, MAX_LINHAS_OPORTUNIDADES).map((o) => {
          const a = o.anuncio;
          return (
            <tr key={a.id}>
              <td>{nomeFicha(a)}</td>
              <td>{numero(a.nivel)}</td>
              <td>{fracao(a.nota)}</td>
              <td>{numero(a.ivTotal)}</td>
              <td>{a.refino === null ? '—' : `+${numero(a.refino)}`}</td>
              <td>{curto(a.preco)}</td>
              <td>{curto(o.preco.valor)}</td>
              <td class="muted">{textoFonte(o.preco)}</td>
              <td>{curto(o.margem)}</td>
              <td>{numero(o.margemPct)}%</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Sumidos({ lista }: { lista: readonly RegistroAnuncio[] }) {
  if (lista.length === 0) return null;
  return (
    <div class="sumidos">
      <h4>Sumidos nas últimas 24 h</h4>
      <ul>
        {lista.map((a) => (
          <li key={a.id}>
            {nomeFicha(a)} Nv {numero(a.nivel)} · {curto(a.preco)}
            {a.sumiuEm !== null ? (
              <span class="muted"> · {formatoHora.format(a.sumiuEm)}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AbaMercado({ acoes }: { acoes: AcoesMercado | null }) {
  if (!acoes)
    return <p class="aviso">O navegador bloqueou o armazenamento local; o Mercado precisa dele.</p>;
  return <ConteudoMercado acoes={acoes} />;
}

function ConteudoMercado({ acoes }: { acoes: AcoesMercado }) {
  const m = usarModeloMercado(acoes);
  const varrendo = m.progresso.fase !== 'parada';
  const semDados = m.totais.anunciosAtivos === 0 && m.oportunidades.length === 0;
  return (
    <>
      <div class="controles">
        {varrendo ? (
          <button onClick={() => acoes.parar()}>Parar</button>
        ) : (
          <button onClick={() => acoes.varrer()}>Varrer</button>
        )}
        <span>
          {textoProgresso(m.progresso)}
          {varrendo && m.progresso.pausada ? ' · pausada (Torre ou jogo sem conexão)' : ''}
        </span>
      </div>
      {varrendo ? (
        <p class="aviso">Não use o RMT do jogo durante a varredura: as páginas se misturam.</p>
      ) : null}
      {m.aviso ? <p class="aviso">{m.aviso}</p> : null}
      <Configuracao acoes={acoes} inicial={m.prefs} />
      {semDados ? (
        <p class="muted">
          Clique em Varrer para ler os anúncios em ouro do Mercado da Comunidade e os preços das
          vendas recentes. Só leitura: comprar e anunciar continuam no jogo, pela sua mão.
        </p>
      ) : (
        <>
          <p class="muted">
            {numero(m.totais.anunciosAtivos)} anúncios ativos · {numero(m.totais.vendas)} vendas
            recentes
            {m.ultimaVarreduraEm !== null
              ? ` · varrido em ${formatoHora.format(m.ultimaVarreduraEm)}`
              : ''}
          </p>
          <TabelaOportunidades lista={m.oportunidades} />
        </>
      )}
      <Sumidos lista={m.sumidos} />
    </>
  );
}
