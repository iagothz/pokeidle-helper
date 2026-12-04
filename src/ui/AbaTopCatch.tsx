import { useState } from 'preact/hooks';
import type { Aplicacao, ModeloShinies, ModeloTopCatch } from '../content/aplicacao';
import type { FaseCaca, StatusCaca } from '../content/automacao/cacaTopCatch';
import { premioDaPosicao, type PremioMarco } from '../domain/topCatch';
import type { PreferenciasAutomacao } from '../shared/preferenciasAutomacao';
import { usarModeloAutomacao, type AcoesAutomacao } from './AbaAutomacao';
import { duracao, numero } from './formatar';

const MAX_LINHAS_ALVOS = 40;
const MAX_LINHAS_SHINY = 20;

const ROTULO_BOOST: Record<string, string> = {
  xp: 'XP Boost Trainer',
  pokexp: 'XP Boost Pokémon',
  shiny: 'Shiny Boost',
};

export function textoPremio(premios: readonly PremioMarco[]): string {
  return premios
    .map((p) =>
      p.tipo === 'boost'
        ? `${ROTULO_BOOST[p.boost] ?? p.boost} ${p.horas < 1 ? `${numero(p.horas * 60)}min` : `${numero(p.horas)}h`}`
        : `${numero(p.qtd)} Beast Ball`,
    )
    .join(' + ');
}

const TEXTO_FASE: Record<FaseCaca, string> = {
  'aguardando-lista': 'Esperando a lista de espécies da semana chegar do jogo…',
  indo: 'Indo para',
  cacando: 'Caçando em',
  concluido: 'Nenhuma espécie nova ao seu alcance nesta semana. A rotação de hunts voltou a valer.',
  'sem-vip': 'Precisa de VIP: a captura automática do jogo é benefício VIP.',
};

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function Placar({
  m,
  agora,
  aoAtualizar,
}: {
  m: ModeloTopCatch;
  agora: number;
  aoAtualizar: () => void;
}) {
  const p = m.posicao;
  const diamantes = p ? premioDaPosicao(p.pos) : null;
  return (
    <>
      <div class="cartao-topcatch">
        <div>
          <b class="grande">{numero(m.n)}</b> espécies na semana
          {m.estreia ? (
            <span class="muted"> · semana de estreia (a Pokedex inteira conta)</span>
          ) : null}
        </div>
        <div class="muted">fecha em {duracao(Math.max(0, m.fimMs - agora))} (domingo 00:00)</div>
      </div>
      {m.proximo ? (
        <p>
          Próximo marco: <b>{numero(m.proximo.marco)}</b> (faltam {numero(m.proximo.faltam)}) ·{' '}
          {textoPremio(m.proximo.premios)}
        </p>
      ) : (
        <p>Todos os marcos da semana alcançados.</p>
      )}
      <p>
        {p ? (
          p.dentro ? (
            <>
              <b>{numero(p.pos)}º</b> lugar · prêmio de {numero(diamantes ?? 0)} 💎
              {p.acima ? (
                <span class="muted">
                  {' '}
                  · {numero(p.acima.valor - m.n + 1)} para passar {p.acima.nick}
                </span>
              ) : null}
            </>
          ) : (
            <>
              <b>{numero(p.pos)}º</b> · fora do Top 100: o corte está em {numero(p.corte)}, faltam{' '}
              <b>{numero(p.faltaParaEntrar)}</b> espécies para entrar
            </>
          )
        ) : m.n > 0 ? (
          <span class="muted">Posição ainda não carregada.</span>
        ) : (
          <span class="muted">Capture uma espécie para entrar no placar.</span>
        )}{' '}
        {m.rankingEm ? (
          <span class="muted">(ranking de {duracao(Math.max(0, agora - m.rankingEm))} atrás) </span>
        ) : null}
        <button class="acao" onClick={aoAtualizar}>
          Atualizar
        </button>
      </p>
    </>
  );
}

function Automacao({
  prefs,
  salvar,
  status,
  limite,
  aoPular,
}: {
  prefs: PreferenciasAutomacao;
  salvar: (p: Partial<PreferenciasAutomacao>) => void;
  status: StatusCaca | null;
  limite: number;
  aoPular: (slug: string) => void;
}) {
  const [limiteTexto, definirLimiteTexto] = useState(String(prefs.topCatch.limiteMin));
  const tc = prefs.topCatch;
  return (
    <>
      <h2 class="secao">Caçar espécies novas</h2>
      <div class="controles">
        <label>
          <input
            type="checkbox"
            checked={tc.ligado}
            disabled={!prefs.ligada}
            onChange={(e) => {
              const ligado = (e.target as HTMLInputElement).checked;
              salvar({
                topCatch: { ...tc, ligado },
                ...(ligado ? { farm: { ...prefs.farm, ligado: false } } : {}),
              });
            }}
          />
          Rodar as hunts até pegar cada espécie
        </label>
        <label>
          Desistir após
          <input
            class="campo-nivel"
            type="number"
            min={0}
            max={240}
            aria-label="Minutos sem captura antes de pular a hunt"
            title="0 = nunca desistir"
            value={limiteTexto}
            onInput={(e) => {
              const texto = (e.target as HTMLInputElement).value;
              definirLimiteTexto(texto);
              const n = Math.floor(Number(texto));
              if (Number.isInteger(n) && n >= 0 && n <= 240)
                salvar({ topCatch: { ...tc, limiteMin: n } });
            }}
          />
          {tc.limiteMin === 0 ? 'min (0 = nunca desiste)' : 'min sem captura'}
        </label>
      </div>
      {prefs.ligada ? null : (
        <p class="muted">Para caçar sozinho, ligue as automações na aba Automação.</p>
      )}
      <p class="muted">
        Vai para a hunt liberada de menor nível com espécie que falta na semana, fica até capturar e
        segue para a próxima. Enquanto houver espécie a pegar, a rotação de hunts e o farm de item
        ficam pausados. Se a bola automática estiver desligada, liga o “Lançar sem Parar”.
      </p>
      {tc.ligado && status ? (
        <div class={status.fase === 'cacando' || status.fase === 'indo' ? 'dica' : 'aviso'}>
          {TEXTO_FASE[status.fase]}
          {status.alvo ? (
            <>
              {' '}
              <b>{status.alvo.nome}</b> (nv {numero(status.alvo.nivel)})
              {status.desde !== null ? (
                <span class="muted">
                  {' '}
                  · há {duracao(Math.max(0, limite))}
                  {tc.limiteMin > 0 ? ` de ${numero(tc.limiteMin)} min` : ''}
                </span>
              ) : null}{' '}
              · {numero(status.restantes)} hunts na fila{' '}
              <button class="acao" onClick={() => status.alvo && aoPular(status.alvo.slug)}>
                Pular esta
              </button>
            </>
          ) : null}
          {status.pulados.length ? (
            <div class="muted">Puladas: {status.pulados.join(', ')}</div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function OndePegar({ m, status }: { m: ModeloTopCatch; status: StatusCaca | null }) {
  if (!m.listaConhecida)
    return (
      <p class="muted">
        Carregando do jogo a lista de espécies que você já pegou nesta semana… Se demorar, abra o
        Top Catch na Pokedex do jogo uma vez.
      </p>
    );
  const faltam = m.alvos.reduce((t, a) => t + a.faltam.length, 0);
  const pulados = new Set(status?.pulados ?? []);
  return (
    <>
      <p class="muted">
        {numero(faltam)} espécies que você ainda não pegou nesta semana em {numero(m.alvos.length)}{' '}
        hunts liberadas ({numero(m.alcancaveis)} espécies ao seu alcance no nv{' '}
        {numero(m.nivelTreinador)}).
      </p>
      {m.alvos.length ? (
        <table>
          <thead>
            <tr>
              <th>Hunt</th>
              <th class="num">Nível</th>
              <th>Falta pegar</th>
            </tr>
          </thead>
          <tbody>
            {m.alvos.slice(0, MAX_LINHAS_ALVOS).map((a) => (
              <tr
                key={a.slug}
                class={status?.alvo?.slug === a.slug ? 'atual' : pulados.has(a.slug) ? 'muted' : ''}
              >
                <td>
                  {a.nome}{' '}
                  {status?.alvo?.slug === a.slug ? <span class="selo vantagem">alvo</span> : null}
                  {pulados.has(a.slug) ? <span class="selo neutro">pulada</span> : null}
                </td>
                <td class="num">{numero(a.nivel)}</td>
                <td>{a.nomes.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {m.alvos.length > MAX_LINHAS_ALVOS ? (
        <p class="muted">e mais {numero(m.alvos.length - MAX_LINHAS_ALVOS)} hunts</p>
      ) : null}
    </>
  );
}

function Shinies({ s }: { s: ModeloShinies }) {
  return (
    <>
      <h2 class="secao">Shinies vistos</h2>
      {s.sessoes.length ? (
        <table>
          <thead>
            <tr>
              <th>Quando</th>
              <th>Hunt</th>
              <th class="num">Bolas</th>
              <th>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {s.sessoes.slice(0, MAX_LINHAS_SHINY).map((x) => (
              <tr key={x.sessaoId}>
                <td>{formatoData.format(x.fim)}</td>
                <td>
                  {x.huntNome}
                  {x.especies.length ? <span class="muted"> · {x.especies.join(', ')}</span> : null}
                </td>
                <td class="num">{numero(x.lancamentos)}</td>
                <td>
                  {x.escapou ? (
                    <span class="selo perigo">escapou</span>
                  ) : (
                    <span class="selo vantagem">{numero(x.capturados)} capturado</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p class="muted">Nenhum shiny visto nas sessões gravadas.</p>
      )}
      <p class="muted">
        Por sessão gravada: “Bolas” conta os arremessos em shiny, como o contador “shiny vistos” do
        jogo.
      </p>
      {s.nuncaCapturados.length ? (
        <>
          <h2 class="secao">Shiny visto e nunca capturado</h2>
          <p>
            {s.nuncaCapturados.map((d, i) => (
              <span key={d.speciesId}>
                {i ? ', ' : ''}
                {d.nome} <span class="muted">({numero(d.vistos)}×)</span>
              </span>
            ))}
          </p>
        </>
      ) : null}
    </>
  );
}

export function AbaTopCatch({ app, automacao }: { app: Aplicacao; automacao: AcoesAutomacao }) {
  const auto = usarModeloAutomacao(automacao);
  const [prefs, definirPrefs] = useState(() => automacao.preferencias());
  const salvar = (parcial: Partial<PreferenciasAutomacao>) => {
    const novo = { ...automacao.preferencias(), ...parcial };
    definirPrefs(novo);
    automacao.salvar(novo);
  };
  const agora = Date.now();
  const m = app.topCatch();
  const status = auto.topCatch;
  return (
    <>
      <h2 class="secao">Top Catch da semana</h2>
      {m ? (
        <Placar m={m} agora={agora} aoAtualizar={() => automacao.pedirTopCatch(true)} />
      ) : (
        <p class="muted">O Top Catch aparece depois do login no jogo.</p>
      )}
      <Automacao
        prefs={prefs}
        salvar={salvar}
        status={status}
        limite={status?.desde != null ? agora - status.desde : 0}
        aoPular={(slug) => automacao.pularHuntTopCatch(slug)}
      />
      {m ? (
        <>
          <h2 class="secao">Onde pegar</h2>
          <OndePegar m={m} status={status} />
        </>
      ) : null}
      <Shinies s={app.shinies()} />
    </>
  );
}
