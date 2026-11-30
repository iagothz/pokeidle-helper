import { useState } from 'preact/hooks';
import type { Aplicacao } from '../content/aplicacao';
import type { CandidatoTime, LocalPokemon } from '../analysis/timeElementos';
import { numero } from './formatar';
import { IconeTipo } from './visual';

const ROTULO_LOCAL: Record<LocalPokemon, string> = {
  equipe: 'na equipe',
  guardado: 'no depot/coleção',
};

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

function NomePokemon({ app, c, maxima }: { app: Aplicacao; c: CandidatoTime; maxima: number }) {
  const p = c.pokemon;
  const forca = maxima > 0 ? Math.max(1, Math.round((c.forca / maxima) * 100)) : null;
  return (
    <>
      {p.nome ?? p.nick ?? app.nomeEspecie(p.speciesId)}{' '}
      <span class="muted">
        nv {numero(p.level)}
        {forca !== null ? ` · força ${numero(forca)}` : ''} · {ROTULO_LOCAL[c.local]}
      </span>
    </>
  );
}

export function TimePorElementos({ app }: { app: Aplicacao }) {
  const [minimoTexto, definirMinimoTexto] = useState('');
  const minimo = Math.max(0, Math.floor(Number(minimoTexto)) || 0);
  const r = app.timeElementos(minimo);
  if (!r) return null;
  const semNinguem = r.cobertura.filter((c) => !c.melhor).map((c) => c.tipo);
  const tiposCaptura = Object.keys(r.capturasPorTipo).filter(
    (t) => (r.capturasPorTipo[t] ?? []).length > 0,
  );
  return (
    <>
      <h2 class="secao">Time por elementos</h2>
      <div class="controles">
        <label>
          Só pokémon a partir do nv
          <input
            class="campo-nivel"
            type="number"
            min={0}
            aria-label="Nível mínimo para o time por elementos"
            placeholder="0"
            value={minimoTexto}
            onInput={(e) => definirMinimoTexto((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>
      <p class="muted">
        Um pokémon cobre um elemento quando tem golpe super efetivo (×2 ou mais) contra ele,
        contando o TM elemental. Procura na equipe, no depot e na coleção. A força vem do nível e do
        maior entre Atk e SpAtk (com IV, qualidade, potência e refino), em escala de 100 para o seu
        mais forte; o time sugerido soma a força do melhor contra cada elemento.
      </p>

      <h3 class="subsecao">Time sugerido ({numero(r.sugerido.length)} de 5)</h3>
      {r.sugerido.length ? (
        <table>
          <thead>
            <tr>
              <th>Pokémon</th>
              <th>Cobre</th>
            </tr>
          </thead>
          <tbody>
            {r.sugerido.map((c) => (
              <tr key={String(c.pokemon.id)}>
                <td>
                  <NomePokemon app={app} c={c} maxima={r.forcaMaxima} />
                </td>
                <td>
                  <Tipos tipos={c.cobre} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p class="muted">Nenhum pokémon seu tem golpe super efetivo contra algum elemento.</p>
      )}
      {r.descobertosNoSugerido.length ? (
        <p>
          Fica sem cobertura: <Tipos tipos={r.descobertosNoSugerido} />
        </p>
      ) : (
        <p>Esse time cobre todos os {numero(r.tipos.length)} elementos.</p>
      )}

      <h3 class="subsecao">Cobertura por elemento</h3>
      <table>
        <thead>
          <tr>
            <th>Elemento</th>
            <th>Seu melhor contra ele</th>
            <th class="num">Opções</th>
          </tr>
        </thead>
        <tbody>
          {r.cobertura.map((c) => (
            <tr key={c.tipo}>
              <td>
                <IconeTipo tipo={c.tipo} /> {c.tipo}
              </td>
              <td>
                {c.melhor ? (
                  <NomePokemon app={app} c={c.melhor} maxima={r.forcaMaxima} />
                ) : (
                  <span class="selo perigo">sem cobertura</span>
                )}
              </td>
              <td class="num">{numero(c.opcoes)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {tiposCaptura.length ? (
        <>
          <h3 class="subsecao">Bom pra capturar</h3>
          <p class="muted">
            Espécies das hunts liberadas que batem forte nos elementos que faltam
            {semNinguem.length ? '' : ' no time sugerido'}. Quanto mais elementos uma cobre, antes
            ela aparece; no empate, a da hunt de nível mais alto.
          </p>
          <table>
            <thead>
              <tr>
                <th>Para cobrir</th>
                <th>Capture</th>
              </tr>
            </thead>
            <tbody>
              {tiposCaptura.map((t) => (
                <tr key={t}>
                  <td>
                    <IconeTipo tipo={t} /> {t}
                  </td>
                  <td>
                    {(r.capturasPorTipo[t] ?? []).map((c, i) => (
                      <span key={c.speciesId}>
                        {i ? ' · ' : ''}
                        <b>{app.nomeEspecie(c.speciesId)}</b>{' '}
                        <span class="muted">
                          em {c.hunt.nome} (nv {numero(c.hunt.nivel)})
                          {c.cobre.length > 1 ? ` · cobre ${numero(c.cobre.length)}` : ''}
                        </span>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </>
  );
}
