import type { DetalheSessao, LinhaQuantidade } from '../analysis/detalheSessao';
import { ROTULO_RARIDADE } from '../domain/casasBikes';
import { comSinal, curto, duracao, numero } from './formatar';
import { IconeTipo } from './visual';

const MAX_SPAWNS = 12;

const formatoHora = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function Par({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div class="par">
      <span class="muted">{rotulo}</span> <b>{valor}</b>
    </div>
  );
}

function Lista({
  titulo,
  itens,
  comValor,
}: {
  titulo: string;
  itens: LinhaQuantidade[];
  comValor: boolean;
}) {
  if (!itens.length) return null;
  return (
    <div class="bloco-detalhe">
      <h4>{titulo}</h4>
      <ul>
        {itens.map((i) => (
          <li key={i.nome}>
            {numero(i.qtd)}× {i.nome}
            {comValor && i.valor ? <span class="muted"> · {curto(i.valor)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DetalheDaSessao({ d }: { d: DetalheSessao }) {
  const t = d.taxas;
  const c = d.contagens;
  const k = d.combate;
  const pausado = Math.max(0, d.msTotal - d.msAtivo);
  return (
    <div class="detalhe-sessao" role="region" aria-label={`Detalhes da sessão em ${d.huntNome}`}>
      <p class="muted">
        {formatoHora.format(d.inicio)} → {formatoHora.format(d.fim)} · {duracao(d.msAtivo)} ativos
        {pausado > 60_000 ? ` · ${duracao(pausado)} parado` : ''}
      </p>
      <div class="grade-detalhe">
        <Par
          rotulo="XP treinador"
          valor={`${curto(d.totais.xpTreinador)} (${curto(t.xpTreinadorH)}/h)`}
        />
        <Par
          rotulo="XP pokémon"
          valor={`${curto(d.totais.xpPokemon)} (${curto(t.xpPokemonH)}/h)`}
        />
        <Par rotulo="Gold" valor={`${curto(d.totais.gold)} (${curto(t.goldH)}/h)`} />
        <Par rotulo="Gasto" valor={`${curto(d.totais.custo)} (${curto(t.custoH)}/h)`} />
        <Par
          rotulo="Lucro real"
          valor={`${comSinal(d.totais.lucro)} (${comSinal(t.lucroRealH)}/h)`}
        />
        {d.totais.vendasAuto ? (
          <Par rotulo="Vendas auto" valor={curto(d.totais.vendasAuto)} />
        ) : null}
        <Par rotulo="Abates" valor={`${numero(c.abates)} (${numero(Math.round(t.abatesH))}/h)`} />
        <Par rotulo="Capturas" valor={numero(c.capturas)} />
        {c.fugas ? <Par rotulo="Fugas" valor={numero(c.fugas)} /> : null}
        {c.desmaios ? <Par rotulo="Desmaios" valor={numero(c.desmaios)} /> : null}
        {c.xpPerdido ? <Par rotulo="XP perdido" valor={curto(c.xpPerdido)} /> : null}
        {c.shiniesVistos || c.shinies ? (
          <Par
            rotulo="Shiny"
            valor={`${numero(c.shiniesVistos)} bolas · ${numero(c.shinies)} capturado`}
          />
        ) : null}
      </div>
      {k.golpesDados || k.golpesRecebidos ? (
        <p class="muted">
          Combate: {numero(k.golpesDados)} golpes dados ({curto(k.danoCausado)} de dano) ·{' '}
          {numero(k.golpesRecebidos)} recebidos ({curto(k.danoRecebido)}
          {k.golpesSuperEfetivos ? `, ${numero(k.golpesSuperEfetivos)} super efetivos` : ''})
        </p>
      ) : null}
      <p class="muted">
        {d.pokemon ? (
          <>
            Ativo: {d.pokemon.nome}
            {d.pokemon.nivelInicial !== null
              ? ` nv ${numero(d.pokemon.nivelInicial)}${d.pokemon.nivelFinal !== null && d.pokemon.nivelFinal !== d.pokemon.nivelInicial ? ` → ${numero(d.pokemon.nivelFinal)}` : ''}`
              : ''}
          </>
        ) : (
          'Ativo não registrado'
        )}
        {d.sazonal ? (
          <>
            {' · dia '}
            <IconeTipo tipo={d.sazonal} />
          </>
        ) : null}
        {d.bicicleta ? ` · bike ${ROTULO_RARIDADE[d.bicicleta]}` : ''}
        {d.bonus ? ` · ${d.bonus.length ? `bônus: ${d.bonus.join(' · ')}` : 'sem bônus'}` : ''}
      </p>
      <div class="colunas-detalhe">
        <Lista titulo="Consumo" itens={d.consumo} comValor />
        <Lista titulo="Drops" itens={d.drops} comValor />
        <Lista titulo="Apareceram" itens={d.spawns.slice(0, MAX_SPAWNS)} comValor={false} />
      </div>
    </div>
  );
}
