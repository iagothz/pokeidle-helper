import { useState } from 'preact/hooks';
import type { Aplicacao } from '../content/aplicacao';
import { mapaPorItem, type EscolhaTier, type FonteDrop, type OndeCai } from '../analysis/drops';
import type { TierOutland } from '../domain/drops';
import type { PreferenciasAutomacao } from '../shared/preferenciasAutomacao';
import type { AcoesAutomacao } from './AbaAutomacao';
import { usarFiltros } from './filtros';
import { chance, curto, numero, quantidade } from './formatar';

const ROTULO_FONTE: Record<FonteDrop, string> = {
  especie: 'loot',
  outland: 'Outland',
  ovo: 'ovo shiny',
};

const ROTULO_PREMIO: Record<string, string> = {
  tm: 'dia de TM',
  mega: 'dia de Mega',
  tickets: 'dia de tickets',
};

const mult = (t: TierOutland) => `×${t.mult.toLocaleString('pt-BR')}`;

function SeletorTier({
  escolha,
  aoMudar,
  tiers,
  nivelTreinador,
  maximo,
}: {
  escolha: EscolhaTier;
  aoMudar: (e: EscolhaTier) => void;
  tiers: readonly TierOutland[];
  nivelTreinador: number | null;
  maximo: TierOutland | null;
}) {
  return (
    <label>
      Tier da Outland
      <select
        aria-label="Tier da Outland"
        value={String(escolha)}
        onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          aoMudar(v === 'maximo' ? 'maximo' : Number(v));
        }}
      >
        <option value="maximo">
          Meu maior liberado{maximo ? ` (${maximo.rotulo}, ${mult(maximo)})` : ''}
        </option>
        {tiers.map((t) => (
          <option key={t.tier} value={String(t.tier)}>
            {t.rotulo} · nv {numero(t.nivel)} · {mult(t)}
            {nivelTreinador !== null && t.nivel > nivelTreinador ? ' · travado' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

function LinhaOnde({ o }: { o: OndeCai }) {
  if (o.tipo === 'boss')
    return (
      <tr>
        <td>
          {o.nome} <span class="selo neutro">boss</span>
          {o.premio ? <span class="muted"> · {ROTULO_PREMIO[o.premio] ?? o.premio}</span> : null}
          {o.entrada ? (
            <>
              <br />
              <span class="muted">
                entrada: {numero(o.entrada.qtd)}× {o.entrada.nome}
              </span>
            </>
          ) : null}
        </td>
        <td class="num">{o.chance === null ? 'sempre' : chance(o.chance)}</td>
        <td class="num">{o.chance ? `${curto(1 / o.chance)} entradas` : '1 entrada'}</td>
        <td class="num">{numero(o.qtd)} por drop</td>
      </tr>
    );
  return (
    <tr>
      <td>
        {o.nome} <span class="muted">nv {numero(o.nivel)}</span>{' '}
        <span class="selo neutro">{ROTULO_FONTE[o.fonte]}</span>
        {o.liberada ? null : <span class="muted"> · travada</span>}
      </td>
      <td class="num">{chance(o.chance)}</td>
      <td class="num">{o.abatesAteUm !== null ? `${curto(o.abatesAteUm)} abates` : '—'}</td>
      <td class="num">{o.porHora !== null ? `${quantidade(o.porHora)}/h` : '—'}</td>
    </tr>
  );
}

type OndeHunt = Extract<OndeCai, { tipo: 'hunt' }>;

const porHoraDe = (o: OndeHunt) => o.porHora ?? -1;

export function ordenarOnde(hunts: readonly OndeHunt[]): OndeHunt[] {
  return hunts.toSorted(
    (a, b) => Number(b.liberada) - Number(a.liberada) || porHoraDe(b) - porHoraDe(a),
  );
}

function LinhasOnde({ onde }: { onde: readonly OndeCai[] }) {
  const hunts = onde.filter((o): o is OndeHunt => o.tipo === 'hunt');
  const bosses = onde.filter((o) => o.tipo === 'boss');
  const outland = ordenarOnde(hunts.filter((o) => o.outland));
  const normais = ordenarOnde(hunts.filter((o) => !o.outland));
  const agrupar = outland.length > 1;
  const melhorOutland = outland[0];
  return (
    <>
      {normais.map((o) => (
        <LinhaOnde key={o.slug} o={o} />
      ))}
      {agrupar && melhorOutland ? (
        <tr class="grupo-outland">
          <td colSpan={4}>
            <details>
              <summary>
                <b>Outland</b> <span class="muted">({numero(outland.length)} hunts)</span> · melhor:{' '}
                {melhorOutland.nome}
                {melhorOutland.porHora !== null
                  ? ` com ${quantidade(melhorOutland.porHora)}/h`
                  : ''}{' '}
                · {chance(melhorOutland.chance)} por abate
              </summary>
              <table>
                <tbody>
                  {outland.map((o) => (
                    <LinhaOnde key={o.slug} o={o} />
                  ))}
                </tbody>
              </table>
            </details>
          </td>
        </tr>
      ) : (
        outland.map((o) => <LinhaOnde key={o.slug} o={o} />)
      )}
      {bosses.map((o) =>
        o.tipo === 'boss' ? <LinhaOnde key={`${o.key}-${o.premio ?? ''}`} o={o} /> : null,
      )}
    </>
  );
}

export function AbaDrops({
  app,
  automacao,
  huntAtual,
}: {
  app: Aplicacao;
  automacao: AcoesAutomacao;
  huntAtual: string | null;
}) {
  const { filtros, definir } = usarFiltros();
  const [prefs, definirPrefs] = useState(() => automacao.preferencias());
  const salvar = (parcial: Partial<PreferenciasAutomacao>) => {
    const novo = { ...automacao.preferencias(), ...parcial };
    definirPrefs(novo);
    automacao.salvar(novo);
  };
  const m = app.drops(prefs.outlandTier);
  if (!m.linhas.length)
    return <p class="muted">O mapa de drops aparece depois do login no jogo.</p>;
  const maximo = prefs.outlandTier === 'maximo' ? m.tier : app.drops('maximo').tier;
  const item = filtros.dropsItem || m.itens[0]?.chave || '';
  const nomeItem = m.itens.find((i) => i.chave === item)?.nome ?? item;
  const slug = filtros.dropsHunt || huntAtual || m.linhas[0]?.slug || '';
  const hunt = m.linhas.find((l) => l.slug === slug);
  const farm = prefs.farm;
  const destino = automacao.modelo().farm;
  const nomeDestino = destino
    ? (m.linhas.find((l) => l.slug === destino.slug)?.nome ?? destino.slug)
    : null;
  return (
    <>
      <div class="controles">
        <div class="seg" role="group" aria-label="Visão">
          <button
            aria-pressed={filtros.dropsVisao === 'item'}
            onClick={() => definir({ dropsVisao: 'item' })}
          >
            Por item
          </button>
          <button
            aria-pressed={filtros.dropsVisao === 'hunt'}
            onClick={() => definir({ dropsVisao: 'hunt' })}
          >
            Por hunt
          </button>
        </div>
        <SeletorTier
          escolha={prefs.outlandTier}
          aoMudar={(outlandTier) => salvar({ outlandTier })}
          tiers={m.tiers}
          nivelTreinador={m.nivelTreinador}
          maximo={maximo}
        />
      </div>
      {m.tier ? (
        <p class="dica">
          Exclusivos da Outland calculados no {m.tier.rotulo} ({mult(m.tier)}). O por hora usa os
          abates/h do ranking para a sua conta; o tier não muda esses abates/h.
        </p>
      ) : null}
      {filtros.dropsVisao === 'item' ? (
        <>
          <div class="controles">
            <label>
              Item
              <select
                aria-label="Item"
                value={item}
                onChange={(e) => definir({ dropsItem: (e.target as HTMLSelectElement).value })}
              >
                {m.itens.map((i) => (
                  <option key={i.chave} value={i.chave}>
                    {i.nome}
                  </option>
                ))}
              </select>
            </label>
            {farm.ligado && farm.item === item ? (
              <button onClick={() => salvar({ farm: { ...farm, ligado: false } })}>
                Parar de farmar
              </button>
            ) : (
              <button
                disabled={!prefs.ligada}
                title={prefs.ligada ? undefined : 'Ligue as automações na aba Automação'}
                onClick={() => salvar({ farm: { ligado: true, item, nome: nomeItem } })}
              >
                Farmar este item
              </button>
            )}
          </div>
          {farm.ligado && farm.item ? (
            <p class="aviso">
              Farmando {farm.nome ?? farm.item}
              {nomeDestino ? ` · destino: ${nomeDestino}` : ''}. A rotação de hunts fica pausada e o
              destino é reavaliado a cada {numero(prefs.rotacao.reavaliarMin)} min.
            </p>
          ) : null}
          {prefs.ligada ? null : (
            <p class="muted">Para farmar um item, ligue as automações na aba Automação.</p>
          )}
          <table>
            <thead>
              <tr>
                <th>Onde cai</th>
                <th class="num">Chance/abate</th>
                <th class="num">1 a cada</th>
                <th class="num">Por hora</th>
              </tr>
            </thead>
            <tbody>
              <LinhasOnde onde={mapaPorItem(item, m.linhas, m.bosses)} />
            </tbody>
          </table>
        </>
      ) : (
        <>
          <div class="controles">
            <label>
              Hunt
              <select
                aria-label="Hunt"
                value={slug}
                onChange={(e) => definir({ dropsHunt: (e.target as HTMLSelectElement).value })}
              >
                {m.linhas.map((l) => (
                  <option key={l.slug} value={l.slug}>
                    {l.nome} · nv {numero(l.nivel)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {hunt ? (
            <>
              <p class="muted">
                {hunt.abatesH !== null
                  ? `${curto(hunt.abatesH)} abates/h para a sua conta`
                  : 'Sem abates/h estimados para esta hunt'}
                {hunt.liberada ? '' : ' · travada para o seu nível'}
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th class="num">Chance/abate</th>
                    <th class="num">Qtd/abate</th>
                    <th class="num">Por hora</th>
                  </tr>
                </thead>
                <tbody>
                  {hunt.drops.map((d) => (
                    <tr key={d.chave}>
                      <td>
                        {d.nome} <span class="selo neutro">{ROTULO_FONTE[d.fonte]}</span>
                      </td>
                      <td class="num">{chance(d.chance)}</td>
                      <td class="num">{quantidade(d.qtdPorAbate)}</td>
                      <td class="num">{d.porHora !== null ? quantidade(d.porHora) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </>
      )}
    </>
  );
}
