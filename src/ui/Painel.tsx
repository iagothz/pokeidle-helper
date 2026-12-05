import { useEffect, useRef, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import type { RespostaBackup } from '../background/gravadorBackup';
import type { Aplicacao, Modelo, ModeloSazonal, ResultadoImportacao } from '../content/aplicacao';
import {
  valorDaLinha,
  valoresDaLinha,
  type Criterio,
  type LinhaRanking,
} from '../analysis/ranking';
import { textoBonus } from '../analysis/multiplicadores';
import type { NivelLog } from '../shared/logger';
import { NIVEIS } from '../shared/logger';
import {
  TAMANHOS_PAINEL,
  type AbaPainel,
  type FiltrosUi,
  type PreferenciasUi,
} from '../shared/preferencias';
import { AbaEconomia } from './AbaEconomia';
import { AbaSessao } from './AbaSessao';
import { AbaProgresso } from './AbaProgresso';
import { AbaTime } from './AbaTime';
import { AbaDrops } from './AbaDrops';
import { AbaTopCatch } from './AbaTopCatch';
import { AbaBestiario } from './AbaBestiario';
import { DetalheDaSessao } from './DetalheSessao';
import {
  CardRecomendacao,
  FaixaResumo,
  ROTULO_CONFIANCA,
  metaDoTreinador,
  recomendacaoDo,
  textoGanho,
} from './Resumo';
import { estimar, recomendar, valorEstimado } from '../analysis/recomendacao';
import { AbaAutomacao, usarModeloAutomacao, type AcoesAutomacao } from './AbaAutomacao';
import { AbaMercado, type AcoesMercado } from './AbaMercado';
import { usarArraste } from './arraste';
import { FiltrosContexto, usarFiltros } from './filtros';
import { comSinal, curto, duracao, fracao, numero } from './formatar';
import { notaGeral, notaSinal, notaPercentil } from './tons';
import { Barra, IconeTipo, Metrica, Ponto, SeloTipo, Valor } from './visual';

export interface AcoesPainel {
  exportarDados(): void;
  exportarLogs(): void;
  limparHistorico(): Promise<void>;
  definirNivelLog(nivel: NivelLog): void;
  nivelLog(): NivelLog;
  preferencias(): PreferenciasUi;
  salvarPreferencias(p: PreferenciasUi): void;
  fazerBackup(): Promise<RespostaBackup>;
  importarBackup(textos: string[]): Promise<ResultadoImportacao>;
  automacao: AcoesAutomacao;
  mercado: AcoesMercado | null;
}

function textoImportacao(r: ResultadoImportacao): string {
  if (!r.formatoValido) return 'Arquivo não reconhecido como backup do helper.';
  const partes = [
    `${numero(r.novas)} novas`,
    `${numero(r.atualizadas)} ${r.atualizadas === 1 ? 'atualizada' : 'atualizadas'}`,
    `${numero(r.mantidas)} já existiam`,
  ];
  if (r.invalidas) partes.push(`${numero(r.invalidas)} inválidas ignoradas`);
  return `Importado: ${partes.join(' · ')}.`;
}

const BARRA = String.fromCharCode(92);

function SecaoBackup({
  acoes,
  automatico,
  definirAutomatico,
}: {
  acoes: AcoesPainel;
  automatico: boolean;
  definirAutomatico: (v: boolean) => void;
}) {
  const [mensagem, definirMensagem] = useState<string | null>(null);
  const backupAgora = async () => {
    const r = await acoes.fazerBackup();
    definirMensagem(
      r.ok
        ? `Backup gravado em Downloads${BARRA}${r.arquivos.map((a) => a.replaceAll('/', BARRA)).join(', ')}`
        : `Não foi possível gravar o backup: ${r.erro}`,
    );
  };
  const importar = async (arquivos: FileList | File[] | null) => {
    const lista = [...(arquivos ?? [])];
    if (lista.length === 0) return;
    try {
      const textos = await Promise.all(lista.map((a) => a.text()));
      definirMensagem(textoImportacao(await acoes.importarBackup(textos)));
    } catch (erro) {
      definirMensagem(
        `Falha ao ler o arquivo: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }
  };
  return (
    <>
      <h2 class="secao">Backup em arquivo</h2>
      <div class="controles">
        <label>
          <input
            type="checkbox"
            aria-label="Backup automático"
            checked={automatico}
            onChange={(e) => definirAutomatico((e.target as HTMLInputElement).checked)}
          />
          Baixar backup automaticamente (a cada 5 min e ao fechar cada sessão)
        </label>
      </div>
      <div class="controles">
        <button class="acao" onClick={() => void backupAgora()}>
          Fazer backup agora
        </button>
        <label class="acao">
          Importar backup
          <input
            type="file"
            accept=".json,application/json"
            multiple
            hidden
            onChange={(e) => void importar((e.target as HTMLInputElement).files)}
          />
        </label>
      </div>
      <p class="muted">
        Grava todas as sessões em{' '}
        {['Downloads', 'pokeidle-helper', '<nick da conta>', 'pokeidle-helper-backup.json'].join(
          BARRA,
        )}{' '}
        (sobrescreve o anterior da mesma conta; cada conta tem a sua pasta). Desmarque para parar os
        downloads automáticos; o botão continua funcionando. Importar mescla sem duplicar.
      </p>
      {mensagem ? <p class="dica">{mensagem}</p> : null}
    </>
  );
}

type Aba = AbaPainel;

const ABAS_PRINCIPAIS: readonly (readonly [Aba, string])[] = [
  ['sessao', 'Sessão'],
  ['hunts', 'Hunts'],
  ['progresso', 'Progresso'],
  ['time', 'Time'],
];

const ABAS_MAIS: readonly (readonly [Aba, string])[] = [
  ['economia', 'Economia'],
  ['drops', 'Drops'],
  ['topcatch', 'Top Catch'],
  ['bestiario', 'Bestiário'],
  ['historico', 'Histórico'],
  ['automacao', 'Automação'],
  ['mercado', 'Mercado'],
  ['opcoes', 'Opções'],
];

const PAGINA_HISTORICO = 50;

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function usarModelo(app: Aplicacao, intervaloMs = 1000): Modelo {
  const [modelo, definir] = useState(() => app.modelo());
  useEffect(() => {
    let pendente = false;
    const atualizar = () => {
      if (pendente) return;
      pendente = true;
      setTimeout(() => {
        pendente = false;
        definir(app.modelo());
      }, 250);
    };
    const parar = app.inscrever(atualizar);
    const relogio = setInterval(() => definir(app.modelo()), intervaloMs);
    return () => {
      parar();
      clearInterval(relogio);
    };
  }, [app, intervaloMs]);
  return modelo;
}

type FonteHunts = FiltrosUi['huntsFonte'];

const ROTULO_FONTE_HUNTS: Record<FonteHunts, string> = {
  estimativa: 'Estimativa combinada (recomendado)',
  simulacao: 'Simulação de agora',
  medido: 'Medido (histórico)',
  projecao: 'Projeção do histórico',
};

function AbaHunts({ modelo, automacao }: { modelo: Modelo; automacao: AcoesAutomacao }) {
  const auto = usarModeloAutomacao(automacao);
  const prefsAuto = automacao.preferencias();
  const clicavel = prefsAuto.ligada && prefsAuto.viagem;
  const { filtros, definir } = usarFiltros();
  const criterio: Criterio = filtros.huntsCriterio;
  const ocultarAltas = filtros.huntsAteNivelAtivo;
  const ranking = modelo.ranking;
  if (!ranking) return <p class="muted">O ranking aparece depois do login no jogo.</p>;
  const limite = ocultarAltas && modelo.nivelTreinador !== null ? modelo.nivelTreinador : undefined;
  const comBonus = filtros.huntsComBonus;
  const fonte = filtros.huntsFonte;
  const valorEm = (l: LinhaRanking, f: FonteHunts) =>
    f === 'estimativa'
      ? valorEstimado(l, criterio, comBonus)
      : valorDaLinha(l, criterio, comBonus, f);
  const valorDe = (l: LinhaRanking) => valorEm(l, fonte);
  const temFonte = (l: LinhaRanking) =>
    fonte === 'estimativa' ||
    fonte === 'simulacao' ||
    (fonte === 'medido' ? !!l.medido : !!l.projecao);
  const linhas = ranking.linhas
    .filter((l) => temFonte(l) && (limite === undefined || l.nivel <= limite))
    .toSorted((a, b) => valorDe(b) - valorDe(a) || a.nivel - b.nivel)
    .slice(0, 60);
  const huntAtual = modelo.sessao?.huntSlug ?? null;
  const atual = ranking.linhas.find((l) => l.slug === huntAtual) ?? null;
  const valorAtual = atual ? valorDe(atual) : null;
  const recomendacao = recomendar(ranking.linhas, {
    huntAtual,
    criterio,
    nivelTreinador: modelo.nivelTreinador,
    margem: prefsAuto.rotacao.margemPct / 100,
    comBonus,
  });
  const valoresDe = (l: LinhaRanking) =>
    fonte === 'estimativa'
      ? estimar(l, comBonus, criterio).valores
      : valoresDaLinha(l, comBonus, fonte);
  const fontesDe = (l: LinhaRanking) =>
    [
      `simulado ${curto(valorEm(l, 'simulacao'))}`,
      l.medido ? `medido ${curto(valorEm(l, 'medido'))} em ${duracao(l.medido.msAtivo)}` : null,
      l.projecao
        ? `projeção ${curto(valorEm(l, 'projecao'))}${l.projecao.reconstruidas ? ' (reconstruída)' : ''}`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const valores = linhas.map(valorDe);
  const maior = Math.max(1, ...valores);
  return (
    <>
      <CardRecomendacao
        recomendacao={recomendacao}
        criterio={criterio}
        podeViajar={clicavel}
        aoIr={(slug) => automacao.viajar(slug)}
      />
      <div class="controles">
        <div class="seg" role="group" aria-label="Ordenar por">
          <button aria-pressed={criterio === 'xp'} onClick={() => definir({ huntsCriterio: 'xp' })}>
            XP/h
          </button>
          <button
            aria-pressed={criterio === 'lucro'}
            onClick={() => definir({ huntsCriterio: 'lucro' })}
          >
            Lucro/h
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={ocultarAltas}
            onChange={(e) =>
              definir({ huntsAteNivelAtivo: (e.target as HTMLInputElement).checked })
            }
          />
          só as liberadas
          {modelo.nivelTreinador !== null ? ` (treinador nv ${numero(modelo.nivelTreinador)})` : ''}
        </label>
      </div>
      <details
        class="avancado"
        open={filtros.huntsAvancado}
        onToggle={(e) => {
          const aberto = (e.currentTarget as HTMLDetailsElement).open;
          if (aberto !== filtros.huntsAvancado) definir({ huntsAvancado: aberto });
        }}
      >
        <summary>
          Avançado · {ROTULO_FONTE_HUNTS[fonte].replace(' (recomendado)', '')} ·{' '}
          {comBonus ? 'com bônus de agora' : 'sem bônus'}
        </summary>
        <div class="controles">
          <label>
            Base
            <select
              aria-label="Base do ranking"
              value={fonte}
              onChange={(e) =>
                definir({ huntsFonte: (e.target as HTMLSelectElement).value as FonteHunts })
              }
            >
              {(Object.keys(ROTULO_FONTE_HUNTS) as FonteHunts[]).map((f) => (
                <option key={f} value={f}>
                  {ROTULO_FONTE_HUNTS[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={comBonus}
              onChange={(e) => definir({ huntsComBonus: (e.target as HTMLInputElement).checked })}
            />
            simular com bônus ativos atualmente
          </label>
        </div>
        <p class="muted">
          A estimativa combinada junta a simulação de agora com a projeção do seu histórico, pesando
          pelo tempo medido em cada hunt. Passe o mouse no valor para ver cada fonte.
        </p>
        {comBonus ? (
          <p class="muted">
            Com os bônus de agora
            {ranking.multiplicadores.ativos.length
              ? `: ${ranking.multiplicadores.ativos.map(textoBonus).join(' · ')}`
              : ' (nenhum ativo)'}
            , e o dia sazonal nas hunts simuladas.
          </p>
        ) : (
          <p class="muted">
            Valores crus: sem VIP, boosts, guild e eventos, e sem o efeito do dia sazonal nas hunts
            simuladas. Nas linhas reais, o XP medido é dividido pelos bônus que você tinha em cada
            sessão.
          </p>
        )}
        {criterio === 'xp' && modelo.farm && modelo.farm.pctXpShare > 0 ? (
          <p class="muted">
            XP Share ativo (+{numero(Math.round(modelo.farm.pctXpShare * 100))}%): &quot;time&quot;
            é o XP do ativo somado ao que vai para os postos das casas e para o Exp. Share.
          </p>
        ) : null}
        <p class="muted">
          {ranking.calibracao
            ? `Simulação ajustada pelo seu ritmo real (${numero(Math.round(ranking.calibracao.fator * 100))}% do simulado).`
            : 'Cace 5 min para calibrar a simulação com o seu ritmo real.'}
        </p>
      </details>
      {ocultarAltas && modelo.nivelTreinador === null ? (
        <p class="aviso">
          O nível do treinador ainda não foi identificado; mostrando todas as hunts.
        </p>
      ) : null}
      <table class="tabela-hunts">
        <thead>
          <tr>
            <th>Hunt</th>
            <th class="num">{criterio === 'xp' ? 'XP/h' : 'Lucro/h'}</th>
            <th>Tipo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const v = valorDe(l);
            const nota = v < 0 ? 0 : notaPercentil(v, valores);
            const est = estimar(l, comBonus, criterio);
            const delta =
              valorAtual !== null && valorAtual > 0 && l.slug !== huntAtual
                ? v / valorAtual - 1
                : null;
            const vals = valoresDe(l);
            return (
              <tr
                key={l.slug}
                class={[
                  l.slug === huntAtual ? 'linha-atual' : '',
                  auto.viagem?.alvo === l.slug ? 'linha-destino' : '',
                  clicavel ? 'linha-clicavel' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={clicavel ? 'Clique para viajar para esta hunt' : undefined}
                onClick={clicavel ? () => automacao.viajar(l.slug) : undefined}
              >
                <td>
                  <b>{l.nome}</b> <span class="muted">nv {numero(l.nivel)}</span>
                  {l.slug === huntAtual ? <span class="selo neutro">você está aqui</span> : null}
                  {auto.viagem?.alvo === l.slug ? (
                    <span class="selo-auto"> · indo ({numero(auto.viagem.tentativas)})</span>
                  ) : null}
                  <span class="muted linha-2">
                    {l.melhorPokemon ? (l.melhorPokemon.nome ?? l.melhorPokemon.nick ?? '') : ''}
                    {l.simulacao
                      ? ` · ${fracao(l.simulacao.acoesPorAbate)} ${l.simulacao.acoesPorAbate <= 1.5 ? 'golpe' : 'golpes'}`
                      : ''}
                    {est.msMedido > 0 ? ` · ${duracao(est.msMedido)} medidos` : ' · sem histórico'}
                    {l.medido?.diaSazonalDiferente ? (
                      <>
                        {' · em dia '}
                        {l.medido.diaSazonalDiferente.map((t) => (
                          <IconeTipo key={t} tipo={t} />
                        ))}
                      </>
                    ) : null}
                  </span>
                </td>
                <td class="num celula-valor" title={fontesDe(l)}>
                  <Valor nota={nota} titulo={`${numero(v)} · ${fontesDe(l)}`}>
                    {curto(v)}
                    {criterio === 'lucro' && vals.lucroH === null ? '*' : ''}
                  </Valor>
                  <Barra fracao={v / maior} nota={nota} />
                  <span class="muted sub-valor">
                    {delta !== null ? (
                      <span class={delta > 0 ? 'delta-mais' : 'delta-menos'}>
                        {textoGanho(delta)}
                      </span>
                    ) : null}
                    {delta !== null ? ' · ' : ''}
                    <span
                      class={`conf conf-${est.confianca}`}
                      title={ROTULO_CONFIANCA[est.confianca]}
                    >
                      {ROTULO_CONFIANCA[est.confianca].replace('confiança ', '')}
                    </span>
                    {criterio === 'xp' && vals.xpTimeH > v ? ` · time ${curto(vals.xpTimeH)}` : ''}
                  </span>
                </td>
                <td>
                  <SeloTipo c={l.tipo.classificacao} perigo={l.tipo.perigo} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {criterio === 'lucro' && linhas.some((l) => valoresDe(l).lucroH === null) ? (
        <p class="muted">* gold bruto: sem dados de consumo para descontar ainda.</p>
      ) : null}
    </>
  );
}

function AbaOpcoes({
  modelo,
  acoes,
  backupAutomatico,
  definirBackupAutomatico,
}: {
  modelo: Modelo;
  acoes: AcoesPainel;
  backupAutomatico: boolean;
  definirBackupAutomatico: (v: boolean) => void;
}) {
  const [confirmando, definirConfirmando] = useState(false);
  const [nivel, definirNivel] = useState<NivelLog>(acoes.nivelLog());
  const d = modelo.diagnostico;
  return (
    <>
      <div class="controles">
        <button class="acao" onClick={acoes.exportarDados}>
          Exportar dados (JSON)
        </button>
        <button class="acao" onClick={acoes.exportarLogs}>
          Exportar logs
        </button>
      </div>
      <SecaoBackup
        acoes={acoes}
        automatico={backupAutomatico}
        definirAutomatico={definirBackupAutomatico}
      />
      <div class="controles">
        <label>
          Nível de log
          <select
            value={nivel}
            onChange={(e) => {
              const v = (e.target as HTMLSelectElement).value as NivelLog;
              definirNivel(v);
              acoes.definirNivelLog(v);
            }}
          >
            {NIVEIS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="controles">
        {confirmando ? (
          <>
            <span>Apagar todas as sessões salvas?</span>
            <button
              class="acao perigo-btn"
              onClick={() => {
                definirConfirmando(false);
                void acoes.limparHistorico();
              }}
            >
              Sim, apagar
            </button>
            <button class="acao" onClick={() => definirConfirmando(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button class="acao perigo-btn" onClick={() => definirConfirmando(true)}>
            Limpar histórico
          </button>
        )}
      </div>
      <dl>
        <dt>Versão</dt>
        <dd>{d.versao}</dd>
        <dt>Versão do jogo</dt>
        <dd>
          {d.versaoJogo ?? 'desconhecida'}
          {d.versaoJogo !== null && d.versaoJogo !== d.versaoValidada ? (
            <span class="alerta-texto">
              {' '}
              · o jogo foi atualizado; o helper foi conferido na {d.versaoValidada}. Se algum número
              parecer errado, exporte os logs aqui.
            </span>
          ) : null}
        </dd>
        <dt>Login capturado</dt>
        <dd>{d.welcome ? 'sim' : 'não'}</dd>
        <dt>Espécies no catálogo</dt>
        <dd>{numero(d.especies)}</dd>
        <dt>Sessões salvas</dt>
        <dd>{numero(d.sessoesSalvas)}</dd>
        <dt>Dados de combate do ativo</dt>
        <dd>
          {d.dadosAtivo
            ? [
                'IVs ' + (d.dadosAtivo.ivs ? 'sim' : 'não'),
                'qualidade ' + (d.dadosAtivo.qualidade ? 'sim' : 'não'),
                'stats ' + (d.dadosAtivo.stats ? 'sim' : 'não'),
              ].join(' · ')
            : 'sem ativo'}
        </dd>
        <dt>Golpes da espécie do ativo</dt>
        <dd>{d.dadosAtivo ? numero(d.dadosAtivo.golpes) : '—'}</dd>
        <dt>Eventos ignorados</dt>
        <dd>{numero(d.eventosInvalidos)}</dd>
        <dt>Captura</dt>
        <dd>
          {d.captura
            ? `${numero(d.captura.publicadas)} publicadas · ${numero(d.captura.erros)} erros`
            : 'aguardando'}
        </dd>
      </dl>
    </>
  );
}

function AbaHistorico({ app }: { app: Aplicacao }) {
  const { filtros, definir } = usarFiltros();
  const filtro = filtros.historicoHunt;
  const definirFiltro = (slug: string) => definir({ historicoHunt: slug });
  const [limite, definirLimite] = useState(PAGINA_HISTORICO);
  const [aberta, definirAberta] = useState<string | null>(null);
  const h = app.historico(filtro || undefined, limite);
  const detalhe = aberta ? app.detalheSessao(aberta) : null;
  const restantes = h.total - h.linhas.length;
  const xpsHistorico = h.linhas.map((l) => l.xpPokemonH);
  if (h.hunts.length === 0)
    return (
      <p class="muted">
        Nenhuma sessão salva ainda. Uma sessão é salva ao trocar de hunt depois de 3 min ativos.
      </p>
    );
  return (
    <>
      <div class="controles">
        <select
          aria-label="Filtrar por hunt"
          value={filtro}
          onChange={(e) => {
            definirFiltro((e.target as HTMLSelectElement).value);
            definirLimite(PAGINA_HISTORICO);
          }}
        >
          <option value="">Todas as hunts</option>
          {h.hunts.map((hunt) => (
            <option key={hunt.slug} value={hunt.slug}>
              {hunt.nome}
            </option>
          ))}
        </select>
      </div>
      {h.resumo ? (
        <div class="grade">
          <Metrica
            rotulo={h.resumo.sessoes === 1 ? '1 sessão' : `${numero(h.resumo.sessoes)} sessões`}
            valor={duracao(h.resumo.msAtivo)}
          />
          <Metrica rotulo="XP pokémon/h" valor={curto(h.resumo.xpPokemonH)} />
          <Metrica
            rotulo="Lucro líquido/h"
            valor={comSinal(h.resumo.lucroH)}
            nota={notaSinal(h.resumo.lucroH)}
          />
          <Metrica rotulo="Vendas auto/h" valor={curto(h.resumo.vendasAutoH)} />
        </div>
      ) : null}
      <table>
        <thead>
          <tr>
            <th>Sessão</th>
            <th class="num">XP/h</th>
            <th class="num">Lucro/h</th>
          </tr>
        </thead>
        <tbody>
          {h.linhas.map((l) => (
            <Fragment key={l.id}>
              <tr
                class={`linha-sessao${aberta === l.id ? ' aberta' : ''}`}
                tabIndex={0}
                aria-expanded={aberta === l.id}
                title="Clique para ver os detalhes da sessão"
                onClick={() => definirAberta(aberta === l.id ? null : l.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    definirAberta(aberta === l.id ? null : l.id);
                  }
                }}
              >
                <td>
                  {l.huntNome}
                  <br />
                  <span class="muted">
                    {formatoData.format(l.inicio)} · {duracao(l.msAtivo)}
                    {l.desmaios ? ` · ${numero(l.desmaios)} desmaios` : ''}
                    {l.tipoSazonal ? (
                      <>
                        {' · dia '}
                        <IconeTipo tipo={l.tipoSazonal} />
                      </>
                    ) : null}
                  </span>
                  {l.shiny ? (
                    <>
                      {' '}
                      <span
                        class={`selo-shiny ${l.shiny}`}
                        title={
                          l.shiny === 'capturado'
                            ? 'Capturou shiny nesta sessão'
                            : 'Apareceu shiny nesta sessão, mas não foi capturado'
                        }
                      >
                        ✨ shiny {l.shiny}
                      </span>
                    </>
                  ) : null}
                  {l.bonus ? (
                    <>
                      <br />
                      <span class="muted bonus-sessao">
                        {l.bonus.length ? `bônus: ${l.bonus.join(' · ')}` : 'sem bônus'}
                      </span>
                    </>
                  ) : null}
                </td>
                <td class="num">
                  <Valor
                    nota={notaPercentil(l.xpPokemonH, xpsHistorico)}
                    titulo={numero(l.xpPokemonH)}
                  >
                    {curto(l.xpPokemonH)}
                  </Valor>
                  {l.xpCruH !== null && Math.abs(l.xpCruH - l.xpPokemonH) > 1 ? (
                    <span class="muted sub-valor" title="XP medido dividido pelos bônus da sessão">
                      cru {curto(l.xpCruH)}
                    </span>
                  ) : null}
                  {l.projecao ? (
                    <span
                      class="muted sub-valor"
                      title="O que essa sessão renderia hoje, em XP cru, com o pokémon no nível atual e o dia sazonal de hoje"
                    >
                      hoje ~{curto(l.projecao.xpCruH)}
                      {l.projecao.nivelEpoca !== null && l.projecao.nivelAgora !== null
                        ? ` (nv ${numero(l.projecao.nivelEpoca)} → ${numero(l.projecao.nivelAgora)})`
                        : ''}
                      {l.projecao.reconstruida ? ' · reconstruída' : ''}
                    </span>
                  ) : null}
                </td>
                <td class="num">
                  <Valor nota={notaSinal(l.lucroH)} titulo={numero(l.lucroH)}>
                    {comSinal(l.lucroH)}
                  </Valor>
                </td>
              </tr>
              {aberta === l.id && detalhe ? (
                <tr class="linha-detalhe">
                  <td colSpan={3}>
                    <DetalheDaSessao d={detalhe} />
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
      {restantes > 0 ? (
        <button class="acao mostrar-mais" onClick={() => definirLimite(limite + PAGINA_HISTORICO)}>
          Mostrar mais ({numero(restantes)} restantes)
        </button>
      ) : null}
    </>
  );
}

function AvisoSazonal({
  sazonal,
  nomeAtivo,
  aoConfirmar,
}: {
  sazonal: ModeloSazonal;
  nomeAtivo: string | null;
  aoConfirmar: (desde: number) => void;
}) {
  const m = sazonal.mudanca;
  if (!m) return null;
  const quem = nomeAtivo ?? 'Seu ativo';
  const efeito =
    sazonal.efeitoAtivo === 'perdeu'
      ? ` ${quem} (${m.de}) perdeu o bônus do dia: deixa de causar dano ×2 e de receber só ¼ do dano.`
      : sazonal.efeitoAtivo === 'ganhou'
        ? ` ${quem} é ${m.para} e ganhou o bônus do dia: causa dano ×2 e recebe só ¼ do dano.`
        : '';
  return (
    <div class="aviso aviso-sazonal">
      O dia sazonal mudou de {m.de} para {m.para}.{efeito} Sem o Shield do Novato, selvagens{' '}
      {m.para} também ficam mais fortes. O ranking passa a usar as sessões medidas em dia {m.para}{' '}
      quando houver.{' '}
      <button class="acao" onClick={() => aoConfirmar(m.desde)}>
        Entendi
      </button>
    </div>
  );
}

export function Painel({ app, acoes }: { app: Aplicacao; acoes: AcoesPainel }) {
  const modelo = usarModelo(app);
  const auto = usarModeloAutomacao(acoes.automacao);
  const caca = auto.topCatch;
  const cacandoTopCatch =
    caca && (caca.fase === 'indo' || caca.fase === 'cacando') ? (caca.alvo?.nome ?? null) : null;
  const [inicial] = useState(() => acoes.preferencias());
  const [aberto, definirAberto] = useState(false);
  const [menuMais, definirMenuMais] = useState(false);
  const [aba, definirAbaEstado] = useState<Aba>(inicial.aba);
  const [minimizado, definirMinimizadoEstado] = useState(inicial.minimizado);
  const [tamanho, definirTamanhoEstado] = useState(inicial.tamanho);
  const [backupAutomatico, definirBackupAutomaticoEstado] = useState(inicial.backupAutomatico);
  const [filtros, definirFiltrosEstado] = useState<FiltrosUi>(inicial.filtros);
  const [sazonalVisto, definirSazonalVistoEstado] = useState(inicial.sazonalVisto);
  const preferencias = useRef<PreferenciasUi>(inicial);
  const secao = useRef<HTMLElement>(null);
  const salvar = (parcial: Partial<PreferenciasUi>) => {
    preferencias.current = { ...preferencias.current, ...parcial };
    acoes.salvarPreferencias(preferencias.current);
  };
  const definirFiltros = (parcial: Partial<FiltrosUi>) => {
    const novos = { ...preferencias.current.filtros, ...parcial };
    definirFiltrosEstado(novos);
    salvar({ filtros: novos });
  };
  const { posicao, iniciar } = usarArraste(inicial.posicao, (p) => salvar({ posicao: p }));
  const definirAba = (a: Aba) => {
    definirAbaEstado(a);
    salvar({ aba: a });
  };
  const definirTamanho = (t: number) => {
    const limitado = Math.min(Math.max(0, t), TAMANHOS_PAINEL.length - 1);
    definirTamanhoEstado(limitado);
    salvar({ tamanho: limitado });
  };
  const dimensao = TAMANHOS_PAINEL[tamanho] ?? TAMANHOS_PAINEL[0];
  const definirMinimizado = (m: boolean) => {
    definirMinimizadoEstado(m);
    salvar({ minimizado: m });
  };
  const mudancaSazonal = modelo.sazonal?.mudanca ?? null;
  const avisarSazonal = mudancaSazonal !== null && mudancaSazonal.desde !== sazonalVisto;
  const alerta =
    avisarSazonal ||
    modelo.avisos.length > 0 ||
    modelo.sessao?.tipo?.classificacao === 'desvantagem' ||
    modelo.sessao?.dano.perigo === true;
  const s = modelo.sessao;
  const estadoGeral = notaGeral(
    s
      ? {
          lucroRealH: s.taxas.lucroRealH,
          autonomiaMs: s.autonomia.limitante?.msRestante ?? null,
          desmaios: s.desmaios,
          perigo: s.dano.perigo,
        }
      : null,
  );
  const estiloPainel = {
    ...(dimensao ? { width: `${dimensao.largura}px`, maxHeight: `${dimensao.alturaVh}vh` } : {}),
    ...(posicao
      ? { left: `${posicao.x}px`, top: `${posicao.y}px`, right: 'auto', bottom: 'auto' }
      : {}),
  };
  return (
    <FiltrosContexto.Provider value={{ filtros, definir: definirFiltros }}>
      <button
        class={`botao-flutuante${alerta ? ' alerta' : ''}`}
        title="PokeIdle Helper"
        aria-expanded={aberto}
        onClick={() => definirAberto(!aberto)}
      >
        PH
        <Ponto nota={estadoGeral} />
      </button>
      {aberto ? (
        <section
          ref={secao}
          class={`painel${minimizado ? ' minimizado' : ''}`}
          aria-label="PokeIdle Helper"
          style={estiloPainel}
        >
          <div
            class="cabecalho"
            title="Arraste para mover"
            onMouseDown={(e) => iniciar(e, secao.current)}
          >
            <h1>PokeIdle Helper</h1>
            {acoes.automacao.preferencias().ligada ? (
              <span class="selo-auto">automação ligada</span>
            ) : (
              <span class="muted">somente leitura</span>
            )}
            <button
              class="botao-janela"
              aria-label="Diminuir painel"
              title="Diminuir painel"
              disabled={tamanho <= 0}
              onClick={() => definirTamanho(tamanho - 1)}
            >
              ↙
            </button>
            <button
              class="botao-janela"
              aria-label="Aumentar painel"
              title="Aumentar painel"
              disabled={tamanho >= TAMANHOS_PAINEL.length - 1}
              onClick={() => definirTamanho(tamanho + 1)}
            >
              ↗
            </button>
            <button
              class="botao-janela"
              aria-label={minimizado ? 'Restaurar' : 'Minimizar'}
              title={minimizado ? 'Restaurar' : 'Minimizar'}
              onClick={() => definirMinimizado(!minimizado)}
            >
              {minimizado ? '+' : '–'}
            </button>
          </div>
          <FaixaResumo
            modelo={modelo}
            meta={metaDoTreinador(modelo, filtros.metas)}
            recomendacao={recomendacaoDo(modelo, acoes.automacao.preferencias())}
            cacandoTopCatch={cacandoTopCatch}
            aoAbrir={() => {
              definirMenuMais(false);
              if (minimizado) definirMinimizado(false);
              definirAba('sessao');
            }}
          />
          {minimizado ? null : (
            <>
              <div class="abas" role="tablist">
                {ABAS_PRINCIPAIS.map(([id, rotulo]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={aba === id}
                    onClick={() => definirAba(id)}
                  >
                    {rotulo}
                  </button>
                ))}
                <span class="mais">
                  <button
                    class="botao-mais"
                    aria-haspopup="true"
                    aria-expanded={menuMais}
                    aria-selected={ABAS_MAIS.some(([id]) => id === aba)}
                    onClick={() => definirMenuMais(!menuMais)}
                  >
                    {ABAS_MAIS.find(([id]) => id === aba)?.[1] ?? 'Mais'} ▾
                  </button>
                  <div class={`menu-mais${menuMais ? ' aberto' : ''}`} role="menu">
                    {ABAS_MAIS.map(([id, rotulo]) => (
                      <button
                        key={id}
                        role="tab"
                        aria-selected={aba === id}
                        onClick={() => {
                          definirAba(id);
                          definirMenuMais(false);
                        }}
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </span>
              </div>
              <div class="conteudo" onClick={() => definirMenuMais(false)}>
                {avisarSazonal && modelo.sazonal ? (
                  <AvisoSazonal
                    sazonal={modelo.sazonal}
                    nomeAtivo={modelo.sessao?.ativo?.nome ?? modelo.sessao?.ativo?.nick ?? null}
                    aoConfirmar={(desde) => {
                      definirSazonalVistoEstado(desde);
                      salvar({ sazonalVisto: desde });
                    }}
                  />
                ) : null}
                {modelo.avisos.map((a) => (
                  <div class="aviso" key={a}>
                    {a}
                  </div>
                ))}
                {modelo.status === 'aguardando-login' ? (
                  <div class="aviso">
                    Aguardando os dados de login do jogo. Se o jogo já estava aberto antes do helper
                    ser ativado, recarregue a página.
                  </div>
                ) : null}
                {aba === 'sessao' ? (
                  <AbaSessao
                    sessao={modelo.sessao}
                    sazonal={modelo.sazonal}
                    farm={modelo.farm}
                    meta={metaDoTreinador(modelo, filtros.metas)}
                    aoVerNoTime={(id) => {
                      definirFiltros({ timePokemon: id });
                      definirAba('time');
                    }}
                  />
                ) : null}
                {aba === 'hunts' ? <AbaHunts modelo={modelo} automacao={acoes.automacao} /> : null}
                {aba === 'drops' ? (
                  <AbaDrops
                    app={app}
                    automacao={acoes.automacao}
                    huntAtual={modelo.sessao?.huntSlug ?? null}
                  />
                ) : null}
                {aba === 'topcatch' ? <AbaTopCatch app={app} automacao={acoes.automacao} /> : null}
                {aba === 'bestiario' ? <AbaBestiario app={app} /> : null}
                {aba === 'automacao' ? <AbaAutomacao acoes={acoes.automacao} /> : null}
                {aba === 'mercado' ? <AbaMercado acoes={acoes.mercado} /> : null}
                {aba === 'time' ? <AbaTime app={app} modelo={modelo} /> : null}
                {aba === 'progresso' ? <AbaProgresso modelo={modelo} /> : null}
                {aba === 'economia' ? <AbaEconomia modelo={modelo} /> : null}
                {aba === 'historico' ? <AbaHistorico app={app} /> : null}
                {aba === 'opcoes' ? (
                  <AbaOpcoes
                    modelo={modelo}
                    acoes={acoes}
                    backupAutomatico={backupAutomatico}
                    definirBackupAutomatico={(v) => {
                      definirBackupAutomaticoEstado(v);
                      salvar({ backupAutomatico: v });
                    }}
                  />
                ) : null}
              </div>
            </>
          )}
        </section>
      ) : null}
    </FiltrosContexto.Provider>
  );
}
