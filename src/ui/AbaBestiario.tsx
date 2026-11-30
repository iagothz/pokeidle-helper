import { useState } from 'preact/hooks';
import type { Aplicacao } from '../content/aplicacao';
import {
  DEGRAUS_BESTIARIO,
  TIPOS_BESTIARIO,
  pctDoBp,
  type EspecieBestiario,
} from '../analysis/bestiario';
import { curto, duracao, numero } from './formatar';
import { IconeTipo } from './visual';

const MAX_PROXIMOS = 25;
const TODOS = 'todos';

const formatoPct = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function textoBp(bp: number): string {
  return `+${formatoPct.format(pctDoBp(bp))}%`;
}

function Tipos({ tipos }: { tipos: readonly string[] }) {
  return (
    <span class="tipos-linha">
      {tipos.map((t) => (
        <span key={t} title={t}>
          <IconeTipo tipo={t} />
        </span>
      ))}
    </span>
  );
}

function LinhaProximo({ app, e }: { app: Aplicacao; e: EspecieBestiario }) {
  return (
    <tr>
      <td>
        <Tipos tipos={e.tipos} /> {app.nomeEspecie(e.speciesId)}
      </td>
      <td class="num">{numero(e.abates)}</td>
      <td class="num">
        {e.proximo ? `${curto(e.proximo.abates)} → ${textoBp(e.proximo.bp)}` : '—'}
      </td>
      <td class="num">{numero(e.faltam)}</td>
      <td>
        {e.ritmo ? (
          <>
            {numero(e.ritmo.abatesH)}/h <span class="muted">em {e.ritmo.nome}</span>
          </>
        ) : (
          <span class="muted">sem sessão</span>
        )}
      </td>
      <td class="num">{e.etaMs !== null ? duracao(e.etaMs) : '—'}</td>
    </tr>
  );
}

export function AbaBestiario({ app }: { app: Aplicacao }) {
  const [filtro, definirFiltro] = useState<string>(TODOS);
  const b = app.bestiario();
  if (!b) {
    return (
      <>
        <h2 class="secao">Bestiário</h2>
        <p class="muted">Esperando o jogo carregar…</p>
      </>
    );
  }
  const proximos = b.proximos
    .filter((e) => filtro === TODOS || e.tipos.includes(filtro))
    .slice(0, MAX_PROXIMOS);
  return (
    <>
      <h2 class="secao">Bestiário</h2>
      <p class="muted">
        Cada espécie dá dano extra contra a tipagem dela ao atingir{' '}
        {DEGRAUS_BESTIARIO.map((g) => `${curto(g.abates)} abates (${textoBp(g.bp)})`).join(', ')}.
        Vale o maior degrau; espécies da mesma tipagem somam. Só conta contra selvagens das hunts do
        Mapa (sem PvP, Boss ou Ginásio). Os abates vêm da Pokédex.
      </p>

      <h3 class="subsecao">Bônus por elemento</h3>
      <table>
        <thead>
          <tr>
            <th>Elemento</th>
            <th class="num">Bônus</th>
            <th class="num">Espécies com bônus</th>
          </tr>
        </thead>
        <tbody>
          {b.tipos.map((t) => (
            <tr key={t.tipo}>
              <td>
                <IconeTipo tipo={t.tipo} /> {t.tipo}
              </td>
              <td class="num">{t.bp > 0 ? textoBp(t.bp) : '—'}</td>
              <td class="num">
                {numero(t.com)} / {numero(t.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 class="subsecao">Mais perto do próximo degrau</h3>
      <div class="controles">
        <label>
          Elemento{' '}
          <select
            aria-label="Filtrar o Bestiário por elemento"
            value={filtro}
            onChange={(ev) => definirFiltro((ev.target as HTMLSelectElement).value)}
          >
            <option value={TODOS}>Todos</option>
            {TIPOS_BESTIARIO.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p class="muted">
        O ritmo é o da hunt onde você mais abateu essa espécie por hora ativa, pelas suas sessões
        gravadas; o tempo estimado assume ficar nessa hunt.
      </p>
      {proximos.length ? (
        <table>
          <thead>
            <tr>
              <th>Espécie</th>
              <th class="num">Abates</th>
              <th class="num">Próximo degrau</th>
              <th class="num">Faltam</th>
              <th>Ritmo</th>
              <th class="num">Tempo</th>
            </tr>
          </thead>
          <tbody>
            {proximos.map((e) => (
              <LinhaProximo key={e.chave} app={app} e={e} />
            ))}
          </tbody>
        </table>
      ) : (
        <p class="muted">Nenhuma espécie desse elemento com degrau pela frente.</p>
      )}
    </>
  );
}
