import { useEffect, useRef, useState } from 'preact/hooks';
import type { RespostaBackup } from '../background/gravadorBackup';
import type { Aplicacao, Modelo, ModeloSazonal, ResultadoImportacao } from '../content/aplicacao';
import {
  ordenar,
  valorDaLinha,
  valoresDaLinha,
  type BaseRanking,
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
import { AbaAutomacao, usarModeloAutomacao, type AcoesAutomacao } from './AbaAutomacao';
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
          Backup automático ao fechar cada sessão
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
        {['Downloads', 'pokeidle-helper', 'pokeidle-helper-backup.json'].join(BARRA)} (sobrescreve o
        anterior). Importar mescla sem duplicar.
      </p>
      {mensagem ? <p class="dica">{mensagem}</p> : null}
    </>
  );
}

type Aba = AbaPainel;

const ABAS: readonly (readonly [Aba, string])[] = [
  ['sessao', 'Sessão'],
  ['time', 'Time'],
  ['progresso', 'Progresso'],
  ['economia', 'Economia'],
  ['hunts', 'Hunts'],
  ['drops', 'Drops'],
  ['historico', 'Histórico'],
  ['automacao', 'Automação'],
  ['opcoes', 'Opções'],
];

const PAGINA_HISTORICO = 50;

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const ROTULO_FONTE: Record<LinhaRanking['fonte'], string> = {
  real: 'real',
  'real-pouca-amostra': 'pouca amostra',
  simulado: 'simulado',
  estimado: 'estimado',
  teorico: 'teto teórico',
};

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

function AbaHunts({ modelo, automacao }: { modelo: Modelo; automacao: AcoesAutomacao }) {
  const auto = usarModeloAutomacao(automacao);
  const prefsAuto = automacao.preferencias();
  const clicavel = prefsAuto.ligada && prefsAuto.viagem;
  const { filtros, definir } = usarFiltros();
  const criterio: Criterio = filtros.huntsCriterio;
  const ocultarAltas = filtros.huntsAteNivelAtivo;
  const definirCriterio = (c: Criterio) => definir({ huntsCriterio: c });
  const definirOcultar = (v: boolean) => definir({ huntsAteNivelAtivo: v });
  const ranking = modelo.ranking;
  if (!ranking) return <p class="muted">O ranking aparece depois do login no jogo.</p>;
  const limite = ocultarAltas && modelo.nivelTreinador !== null ? modelo.nivelTreinador : undefined;
  const comBonus = filtros.huntsComBonus;
  const base = filtros.huntsBase;
  const temBase = (l: LinhaRanking) =>
    base === 'simulacao' || (base === 'medido' ? !!l.medido : !!l.projecao);
  const linhas = ordenar(ranking.linhas.filter(temBase), criterio, limite, comBonus, base).slice(
    0,
    60,
  );
  const valorDe = (l: LinhaRanking) => valorDaLinha(l, criterio, comBonus, base);
  const lucroDe = (l: LinhaRanking) => valoresDaLinha(l, comBonus, base).lucroH;
  const timeDe = (l: LinhaRanking) => valoresDaLinha(l, comBonus, base).xpTimeH;
  const valorEm = (l: LinhaRanking, b: BaseRanking) => valorDaLinha(l, criterio, comBonus, b);
  const valores = linhas.map(valorDe);
  const maior = Math.max(1, ...valores);
  return (
    <>
      <div class="controles">
        <div class="seg" role="group" aria-label="Ordenar por">
          <button aria-pressed={criterio === 'lucro'} onClick={() => definirCriterio('lucro')}>
            Lucro/h
          </button>
          <button aria-pressed={criterio === 'xp'} onClick={() => definirCriterio('xp')}>
            XP/h
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={ocultarAltas}
            onChange={(e) => definirOcultar((e.target as HTMLInputElement).checked)}
          />
          só as liberadas
          {modelo.nivelTreinador !== null ? ` (treinador nv ${numero(modelo.nivelTreinador)})` : ''}
        </label>
        <label>
          Base
          <select
            aria-label="Base do ranking"
            value={base}
            onChange={(e) =>
              definir({ huntsBase: (e.target as HTMLSelectElement).value as BaseRanking })
            }
          >
            <option value="simulacao">Simulação de agora</option>
            <option value="medido">Medido (histórico)</option>
            <option value="projecao">Projeção do histórico</option>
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
      {comBonus ? (
        <p class="dica">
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
        <p class="dica">
          XP Share ativo (+{numero(Math.round(modelo.farm.pctXpShare * 100))}%): &quot;time&quot; é
          o XP do ativo somado ao que vai para os postos das casas e para o Exp. Share. A ordem
          continua pelo XP do ativo.
        </p>
      ) : null}
      {ocultarAltas && modelo.nivelTreinador === null ? (
        <p class="aviso">
          O nível do treinador ainda não foi identificado; mostrando todas as hunts.
        </p>
      ) : null}
      {ranking.linhas.some((l) => l.fonte === 'simulado') ? (
        <p class="muted">
          Hunts simuladas para agora pela força do seu pokémon ativo (nível, stats, golpes, tipos,
          HP dos selvagens, dia sazonal e Shield do Novato)
          {ranking.calibracao
            ? `, ajustadas pelo seu ritmo real (${numero(Math.round(ranking.calibracao.fator * 100))}% do simulado).`
            : '. Cace 5 min para calibrar com o seu ritmo real.'}
        </p>
      ) : ranking.fatorEficiencia === null ? (
        <p class="muted">
          Sem hunts medidas ainda: os valores são o teto teórico do jogo. Cace pelo menos 15 min
          numa hunt para calibrar.
        </p>
      ) : (
        <p class="muted">
          Estimativas calibradas pelo seu ritmo real ({fracao(ranking.fatorEficiencia * 100)}% do
          teto teórico).
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Hunt</th>
            <th class="num">{criterio === 'xp' ? 'XP/h' : 'Lucro/h'}</th>
            <th>Tipo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr
              key={l.slug}
              class={[
                modelo.sessao?.huntSlug === l.slug ? 'linha-atual' : '',
                auto.viagem?.alvo === l.slug ? 'linha-destino' : '',
                clicavel ? 'linha-clicavel' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={clicavel ? 'Clique para viajar para esta hunt' : undefined}
              onClick={clicavel ? () => automacao.viajar(l.slug) : undefined}
            >
              <td>
                {l.nome} <span class="muted">nv {numero(l.nivel)}</span>
                {auto.viagem?.alvo === l.slug ? (
                  <span class="selo-auto"> · indo ({numero(auto.viagem.tentativas)})</span>
                ) : null}
                <br />
                <span class={`selo ${l.fonte}`}>{ROTULO_FONTE[l.fonte]}</span>
                {l.melhorPokemon ? (
                  <span class="muted">
                    {' '}
                    · melhor: {l.melhorPokemon.nome ?? l.melhorPokemon.nick}
                  </span>
                ) : null}
                {l.diaSazonalDiferente ? (
                  <span class="muted">
                    {' '}
                    · medido em dia{' '}
                    {l.diaSazonalDiferente.map((t) => (
                      <IconeTipo key={t} tipo={t} />
                    ))}
                  </span>
                ) : null}
                {l.simulacao ? (
                  <span class="muted">
                    {' '}
                    · {fracao(l.simulacao.tAbateS)} s/abate ({fracao(l.simulacao.acoesPorAbate)}{' '}
                    golpes)
                  </span>
                ) : null}
                {base !== 'simulacao' && l.fonte === 'simulado' ? (
                  <>
                    <br />
                    <span class="muted">simulado: {curto(valorEm(l, 'simulacao'))}</span>
                  </>
                ) : null}
                {base !== 'medido' && l.medido && l.fonte === 'simulado' ? (
                  <>
                    <br />
                    <span class="muted medido">
                      medido: {curto(valorEm(l, 'medido'))} em {duracao(l.medido.msAtivo)}
                      {l.medido.fonte === 'real-pouca-amostra' ? ' (pouca amostra)' : ''}
                      {l.medido.diaSazonalDiferente ? (
                        <>
                          {' · em dia '}
                          {l.medido.diaSazonalDiferente.map((t) => (
                            <IconeTipo key={t} tipo={t} />
                          ))}
                        </>
                      ) : null}
                    </span>
                  </>
                ) : null}
                {base !== 'projecao' && l.projecao ? (
                  <>
                    <br />
                    <span class="muted">
                      projeção do histórico: {curto(valorEm(l, 'projecao'))}
                      {l.projecao.reconstruidas ? ' (reconstruída)' : ''}
                    </span>
                  </>
                ) : null}
                {base === 'medido' && l.medido ? (
                  <>
                    <br />
                    <span class="muted">
                      {duracao(l.medido.msAtivo)} medidos
                      {l.medido.fonte === 'real-pouca-amostra' ? ' (pouca amostra)' : ''}
                    </span>
                  </>
                ) : null}
                {base === 'projecao' && l.projecao ? (
                  <>
                    <br />
                    <span class="muted">
                      de {numero(l.projecao.sessoes)}{' '}
                      {l.projecao.sessoes === 1 ? 'sessão' : 'sessões'} (
                      {duracao(l.projecao.msAtivo)})
                      {l.projecao.reconstruidas ? ', com ficha reconstruída' : ''}
                    </span>
                  </>
                ) : null}
              </td>
              <td class="num celula-valor">
                <Valor
                  nota={valorDe(l) < 0 ? 0 : notaPercentil(valorDe(l), valores)}
                  titulo={numero(valorDe(l))}
                >
                  {curto(valorDe(l))}
                  {criterio === 'lucro' && lucroDe(l) === null ? '*' : ''}
                </Valor>

                <Barra
                  fracao={valorDe(l) / maior}
                  nota={valorDe(l) < 0 ? 0 : notaPercentil(valorDe(l), valores)}
                />
                {criterio === 'xp' && timeDe(l) > valorDe(l) ? (
                  <span class="muted sub-valor" title="XP do ativo somado ao XP Share">
                    time {curto(timeDe(l))}
                  </span>
                ) : null}
              </td>
              <td>
                <SeloTipo c={l.tipo.classificacao} perigo={l.tipo.perigo} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {criterio === 'lucro' && linhas.some((l) => l.lucroH === null) ? (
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
  const h = app.historico(filtro || undefined, limite);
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
            <tr key={l.id}>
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
  const [inicial] = useState(() => acoes.preferencias());
  const [aberto, definirAberto] = useState(false);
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
          {minimizado ? null : (
            <>
              <div class="abas" role="tablist">
                {ABAS.map(([id, rotulo]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={aba === id}
                    onClick={() => definirAba(id)}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
              <div class="conteudo">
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
                {aba === 'automacao' ? <AbaAutomacao acoes={acoes.automacao} /> : null}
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
