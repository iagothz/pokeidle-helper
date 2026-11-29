import { ID_TOTAL, type Autonomia } from '../analysis/autonomia';
import type { PrevisaoNivel } from '../analysis/metas';
import type { ModeloFarm, ModeloSazonal, ModeloSessao } from '../content/aplicacao';
import { ROTULO_RARIDADE } from '../domain/casasBikes';
import { comSinal, curto, duracao, fracao, numero } from './formatar';
import {
  notaAutonomia,
  notaContagem,
  notaDinamica,
  notaSuperEfetivos,
  type Nota,
  type NotaDinamica,
} from './tons';
import { IconeTipo, Kpi, Metrica, SeloTipo, Valor, explicar } from './visual';
import { comMeta, usarFiltros } from './filtros';
import type { MetaResumo } from './Resumo';

const AMOSTRA_PARA_COMPARAR_MS = 2 * 60_000;

function dinamico(
  sessao: ModeloSessao,
  valor: number,
  chave: 'xp' | 'lucro' | 'gold' | 'abates',
): NotaDinamica {
  if (sessao.taxas.msAtivo < AMOSTRA_PARA_COMPARAR_MS)
    return { nota: valor < 0 ? 0 : 0.5, percentil: null, vsHistorico: null };
  const ref = sessao.referencia;
  return notaDinamica(valor, ref.outras[chave], ref.historico?.[chave] ?? null);
}

function detalheDe(d: NotaDinamica, sessao: ModeloSessao): string {
  if (sessao.taxas.msAtivo < AMOSTRA_PARA_COMPARAR_MS) return 'medindo…';
  return explicar(d) || 'sem outras hunts para comparar';
}

function PainelAutonomia({ autonomia }: { autonomia: Autonomia }) {
  if (autonomia.linhas.length === 0) return null;
  const limite = autonomia.limitante;
  return (
    <>
      <h2 class="secao">Autonomia</h2>
      {limite ? (
        <p class={limite.msRestante !== null && limite.msRestante < 15 * 60_000 ? 'aviso' : ''}>
          Dá para ficar ~{duracao(limite.msRestante ?? 0)} no ritmo atual (acaba primeiro:{' '}
          {limite.nome.toLowerCase()}). Soma todas as poções e revives que o auto do jogo pode usar,
          contando por unidade.
        </p>
      ) : (
        <p class="muted">Medindo o consumo: precisa de 5 min ativos e 3 usos.</p>
      )}
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th class="num">Estoque</th>
            <th class="num">Uso/h</th>
            <th class="num">Acaba em</th>
          </tr>
        </thead>
        <tbody>
          {[...autonomia.linhas, ...autonomia.totais].map((l) => (
            <tr
              key={`${l.categoria}-${l.id}`}
              class={l.id === ID_TOTAL ? 'linha-total' : undefined}
            >
              <td>{l.id === ID_TOTAL ? <strong>{l.nome}</strong> : l.nome}</td>
              <td class="num">{numero(l.estoque)}</td>
              <td class="num">{l.suficiente ? numero(Math.round(l.porHora)) : '—'}</td>
              <td class="num">
                {l.msRestante !== null ? (
                  <Valor nota={l.categoria === 'bola' ? 0.5 : notaAutonomia(l.msRestante)}>
                    {duracao(l.msRestante)}
                  </Valor>
                ) : (
                  <span class="muted">medindo</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function LinhaMeta({ rotulo, p }: { rotulo: string; p: PrevisaoNivel }) {
  return (
    <tr>
      <td>
        {rotulo}
        {p.nivelAlvo !== null ? ` nv ${numero(p.nivelAlvo)}` : ''}
      </td>
      <td class="num">{numero(Math.floor(p.progresso * 100))}%</td>
      <td class="num">{numero(p.faltam)}</td>
      <td class="num">{p.msAte !== null ? `~${duracao(p.msAte)}` : '—'}</td>
    </tr>
  );
}

function PainelMetas({ metas, nomeAtivo }: { metas: ModeloSessao['metas']; nomeAtivo: string }) {
  if (!metas.treinador && !metas.pokemon) return null;
  return (
    <>
      <h2 class="secao">Próximo nível</h2>
      <table>
        <thead>
          <tr>
            <th>Alvo</th>
            <th class="num">Feito</th>
            <th class="num">Faltam</th>
            <th class="num">No ritmo</th>
          </tr>
        </thead>
        <tbody>
          {metas.treinador ? <LinhaMeta rotulo="Treinador" p={metas.treinador} /> : null}
          {metas.pokemon ? <LinhaMeta rotulo={nomeAtivo} p={metas.pokemon} /> : null}
        </tbody>
      </table>
    </>
  );
}

function Alertas({ sessao, nomeAtivo }: { sessao: ModeloSessao; nomeAtivo: string }) {
  return (
    <>
      {sessao.tipo && sessao.tipo.classificacao === 'desvantagem' ? (
        <div class="aviso">
          {nomeAtivo} está em desvantagem de tipo aqui (dano médio ×{fracao(sessao.tipo.ofensiva)}).
        </div>
      ) : null}
      {sessao.dano.suficiente ? (
        <div class={sessao.dano.perigo ? 'aviso' : 'dica'}>
          {numero(Math.round(sessao.dano.fracaoSuperEfetivos * 100))}% dos golpes recebidos foram
          super efetivos ({numero(sessao.dano.golpes)} golpes, dano médio{' '}
          {numero(Math.round(sessao.dano.danoMedio))}).
          {sessao.dano.perigo ? ' Atenção às poções.' : ''}
        </div>
      ) : sessao.tipo?.perigo ? (
        <div class="aviso">
          Os pokémon desta hunt acertam {nomeAtivo} com super efetivo; atenção às poções.
        </div>
      ) : null}
      {sessao.sugestao ? (
        <div class="dica">
          Dica: {sessao.sugestao.nome ?? sessao.sugestao.nick ?? 'outro pokémon'} do seu time rende
          mais nesta hunt.
        </div>
      ) : null}
    </>
  );
}

function CardMeta({ meta }: { meta: MetaResumo | null }) {
  const { filtros, definir } = usarFiltros();
  const salvo = filtros.metas['Treinador'];
  const definirAlvo = (texto: string) => {
    const n = Number(texto);
    const valido = texto !== '' && Number.isInteger(n) && n > 0 && n <= 1_000_000;
    definir({ metas: comMeta(filtros.metas, 'Treinador', valido ? n : null) });
  };
  return (
    <div class="kpi kpi-meta">
      <span class="kpi-rotulo">Meta do treinador</span>
      <strong class="kpi-valor">{meta?.msAte != null ? `~${duracao(meta.msAte)}` : '—'}</strong>
      <span class="kpi-detalhe">
        até o nv{' '}
        <input
          class="campo-meta"
          type="number"
          min={1}
          aria-label="Nível-alvo do treinador"
          placeholder={meta ? String(meta.nivel) : 'nível'}
          value={salvo !== undefined ? String(salvo) : ''}
          onChange={(e) => definirAlvo((e.target as HTMLInputElement).value)}
        />
        {meta && !meta.definida ? ' (próximo)' : ''}
      </span>
    </div>
  );
}

function Placar({ sessao, meta }: { sessao: ModeloSessao; meta: MetaResumo | null }) {
  const t = sessao.taxas;
  const lucro = dinamico(sessao, t.lucroLiquidoH, 'lucro');
  const xp = dinamico(sessao, t.xpPokemonH, 'xp');
  const limite = sessao.autonomia.limitante;
  const notaAuto: Nota | null = limite ? notaAutonomia(limite.msRestante) : null;
  return (
    <div class="placar">
      <Kpi
        rotulo="Lucro/h"
        valor={comSinal(t.lucroRealH)}
        nota={t.lucroRealH < 0 ? 0 : lucro.nota}
        detalhe={detalheDe(lucro, sessao)}
        titulo={`Real (com vendas automáticas): ${numero(t.lucroRealH)} · líquido como o jogo: ${numero(t.lucroLiquidoH)}`}
      />
      <Kpi
        rotulo="XP/h"
        valor={curto(t.xpPokemonH)}
        nota={xp.nota}
        detalhe={detalheDe(xp, sessao)}
        titulo={`${numero(t.xpPokemonH)} XP de pokémon por hora`}
      />
      <Kpi
        rotulo="Autonomia"
        valor={limite?.msRestante != null ? `~${duracao(limite.msRestante)}` : '—'}
        nota={notaAuto}
        detalhe={limite ? `acaba: ${limite.nome}` : 'medindo consumo'}
      />
      <CardMeta meta={meta} />
    </div>
  );
}

function Grade({ sessao }: { sessao: ModeloSessao }) {
  const t = sessao.taxas;
  const gold = dinamico(sessao, t.goldH, 'gold');
  const abates = dinamico(sessao, t.abatesH, 'abates');
  const tentativas = sessao.capturas + sessao.fugas;
  return (
    <div class="grade">
      <Metrica rotulo="Gold/h" valor={curto(t.goldH)} nota={gold.nota} titulo={explicar(gold)} />
      <Metrica
        rotulo="Abates/min"
        valor={fracao(t.abatesMin)}
        nota={abates.nota}
        titulo={explicar(abates)}
      />
      <Metrica rotulo="XP treinador/h" valor={curto(t.xpTreinadorH)} />
      <Metrica rotulo="Consumíveis/h" valor={curto(t.custoH)} />
      <Metrica
        rotulo="Lucro líquido/h"
        valor={comSinal(t.lucroLiquidoH)}
        nota={t.lucroLiquidoH < 0 ? 0 : 0.5}
      />
      <Metrica
        rotulo="Vendas auto/h"
        valor={curto(t.vendasAutoH)}
        nota={t.vendasAutoH > 0 ? 1 : 0.5}
      />
      <Metrica
        rotulo="Lucro real/h"
        valor={comSinal(t.lucroRealH)}
        nota={t.lucroRealH < 0 ? 0 : 0.5}
      />
      <Metrica
        rotulo="Desmaios"
        valor={numero(sessao.desmaios)}
        nota={notaContagem(sessao.desmaios)}
      />
      <Metrica
        rotulo="XP perdido"
        valor={numero(sessao.xpPerdido)}
        nota={notaContagem(sessao.xpPerdido)}
      />
      <Metrica
        rotulo="Captura"
        valor={
          tentativas > 0 ? `${numero(Math.round((sessao.capturas / tentativas) * 100))}%` : '—'
        }
      />
      {sessao.dano.suficiente ? (
        <Metrica
          rotulo="Super efetivos recebidos"
          valor={`${numero(Math.round(sessao.dano.fracaoSuperEfetivos * 100))}%`}
          nota={notaSuperEfetivos(sessao.dano.fracaoSuperEfetivos)}
        />
      ) : null}
    </div>
  );
}

function PainelTempo({ sessao }: { sessao: ModeloSessao }) {
  const f = sessao.fases;
  const total = f.lutaMs + f.deslocamentoMs + f.esperaMs;
  if (total <= 0) return null;
  const abates = Math.max(1, sessao.abates);
  const partes = [
    {
      chave: 'luta',
      rotulo: 'Lutando',
      ms: f.lutaMs,
      por: `${fracao(f.lutaMs / 1000 / abates)} s/abate`,
    },
    {
      chave: 'deslocamento',
      rotulo: 'Andando',
      ms: f.deslocamentoMs,
      por: `${fracao(f.deslocamentoMs / 1000 / abates)} s/abate`,
    },
    {
      chave: 'espera',
      rotulo: 'Esperando onda',
      ms: f.esperaMs,
      por: f.ondas > 0 ? `${fracao(f.esperaMs / 1000 / f.ondas)} s/onda` : '—',
    },
  ];
  const pct = (ms: number) => Math.round((ms / total) * 100);
  return (
    <>
      <h2 class="secao">Onde vai o tempo</h2>
      <div class="barra-fases" aria-hidden="true">
        {partes.map((p) => (
          <span
            key={p.chave}
            class={`fase-${p.chave}`}
            style={{ width: `${(p.ms / total) * 100}%` }}
          />
        ))}
      </div>
      <div class="legenda-fases">
        {partes.map((p) => (
          <span key={p.chave}>
            <i class={`fase-${p.chave}`} />
            {p.rotulo} <strong>{numero(pct(p.ms))}%</strong> <span class="muted">{p.por}</span>
          </span>
        ))}
      </div>
      {sessao.golpesDados > 0 ? (
        <p class="muted">
          {fracao(sessao.golpesDados / abates)} golpes por abate · dano médio{' '}
          {numero(Math.round(sessao.danoCausado / sessao.golpesDados))}
        </p>
      ) : null}
    </>
  );
}

function DicaDoTipo({
  sazonal,
  aoVerNoTime,
}: {
  sazonal: ModeloSazonal;
  aoVerNoTime?: ((id: string) => void) | undefined;
}) {
  const d = sazonal.doTipo;
  if (!d) return null;
  const nome = d.pokemon.nome ?? d.pokemon.nick ?? `Pokémon ${d.pokemon.id}`;
  return (
    <p class="dica">
      Hoje é dia <IconeTipo tipo={sazonal.tipo} /> {sazonal.tipo}: o seu {nome}
      {d.pokemon.level !== undefined ? ` (nv ${numero(d.pokemon.level)})` : ''} causa dano ×2 e
      recebe ¼ do dano. Melhor hunt para ele: {d.huntNome}, com {curto(d.xpH)} XP/h
      {d.ativoXpH !== null
        ? ` (seu ativo faz ${curto(d.ativoXpH)} na melhor hunt dele${d.ativoHuntNome ? `, ${d.ativoHuntNome}` : ''})`
        : ''}
      .{' '}
      {aoVerNoTime ? (
        <button onClick={() => aoVerNoTime(String(d.pokemon.id))}>Ver na aba Time</button>
      ) : null}
    </p>
  );
}

function LinhaSazonal({ sazonal }: { sazonal: ModeloSazonal | null }) {
  if (!sazonal) return null;
  const restante = sazonal.fim !== null ? sazonal.fim - Date.now() : null;
  return (
    <p class="muted">
      Dia sazonal: <strong>{sazonal.tipo}</strong> <IconeTipo tipo={sazonal.tipo} />
      {sazonal.ativoDoTipo ? ' (seu ativo é do tipo: dano ×2 e recebe ÷4)' : ''}
      {restante !== null && restante > 0 ? ` · troca em ${duracao(restante)}` : ''}
    </p>
  );
}

function LinhaFarm({ farm }: { farm: ModeloFarm | null }) {
  if (!farm) return null;
  const bike = farm.bicicleta
    ? `Bike ${ROTULO_RARIDADE[farm.bicicleta]} (passo ${fracao(farm.fatorBike)}× mais rápido)`
    : 'A pé';
  const partes = [
    farm.postos ? `${numero(farm.postos)} ${farm.postos === 1 ? 'posto' : 'postos'}` : null,
    farm.comItem ? `${numero(farm.comItem)} com Exp. Share` : null,
  ].filter(Boolean);
  return (
    <p class="muted">
      {bike}
      {partes.length
        ? ` · XP Share: ${partes.join(', ')}, +${numero(Math.round(farm.pctXpShare * 100))}% do XP do ativo`
        : ''}
    </p>
  );
}

export function AbaSessao({
  sessao,
  sazonal = null,
  farm = null,
  meta = null,
  aoVerNoTime,
}: {
  sessao: ModeloSessao | null;
  sazonal?: ModeloSazonal | null;
  farm?: ModeloFarm | null;
  meta?: MetaResumo | null;
  aoVerNoTime?: (id: string) => void;
}) {
  const { filtros, definir } = usarFiltros();
  const dica = sazonal ? <DicaDoTipo sazonal={sazonal} aoVerNoTime={aoVerNoTime} /> : null;
  if (!sessao)
    return (
      <>
        <LinhaSazonal sazonal={sazonal} />
        {dica}
        <LinhaFarm farm={farm} />
        <p class="muted">Nenhuma hunt ativa. Entre numa hunt para começar a medir.</p>
      </>
    );
  const nomeAtivo = sessao.ativo?.nome ?? sessao.ativo?.nick ?? 'seu pokémon ativo';
  return (
    <>
      <p>
        <strong>{sessao.huntNome}</strong>{' '}
        <span class="muted">
          · {duracao(sessao.taxas.msAtivo)} ativo · {numero(sessao.abates)} abates
        </span>
      </p>
      <LinhaSazonal sazonal={sazonal} />
      {dica}
      <LinhaFarm farm={farm} />
      <Alertas sessao={sessao} nomeAtivo={nomeAtivo} />
      <Placar sessao={sessao} meta={meta} />
      <details
        class="detalhes-sessao"
        open={filtros.sessaoDetalhes}
        onToggle={(e) => {
          const aberto = (e.currentTarget as HTMLDetailsElement).open;
          if (aberto !== filtros.sessaoDetalhes) definir({ sessaoDetalhes: aberto });
        }}
      >
        <summary>Detalhes da sessão</summary>
        <Grade sessao={sessao} />
        <PainelTempo sessao={sessao} />
        <PainelMetas
          metas={sessao.metas}
          nomeAtivo={sessao.ativo?.nome ?? sessao.ativo?.nick ?? 'Pokémon ativo'}
        />
        {sessao.tipo ? (
          <p>
            Tipo do ativo nesta hunt:{' '}
            <SeloTipo c={sessao.tipo.classificacao} perigo={sessao.tipo.perigo} />
          </p>
        ) : null}
        {sessao.consumidos.length ? (
          <table>
            <thead>
              <tr>
                <th>Consumível</th>
                <th class="num">Qtd</th>
                <th class="num">Custo</th>
              </tr>
            </thead>
            <tbody>
              {sessao.consumidos.map((c) => (
                <tr key={c.nome}>
                  <td>{c.nome}</td>
                  <td class="num">{numero(c.qtd)}</td>
                  <td class="num">{numero(c.custo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p class="muted">Nenhum consumível usado nesta sessão.</p>
        )}
        <PainelAutonomia autonomia={sessao.autonomia} />
        {sessao.drops.length ? (
          <>
            <table>
              <thead>
                <tr>
                  <th>Drop</th>
                  <th class="num">Qtd</th>
                  <th class="num">1 a cada</th>
                </tr>
              </thead>
              <tbody>
                {sessao.drops.map((d) => (
                  <tr key={d.nome}>
                    <td>{d.nome}</td>
                    <td class="num">{numero(d.qtd)}</td>
                    <td class="num">
                      {d.aCadaAbates !== null ? `${numero(Math.round(d.aCadaAbates))} abates` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p class="muted">
              Desde 15/10/2026 o NPC não compra esses itens: só valem no Mercado da comunidade.
            </p>
          </>
        ) : null}
      </details>
    </>
  );
}
