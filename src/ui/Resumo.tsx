import type { Modelo } from '../content/aplicacao';
import { etaComBonus, xpTotalDoNivel } from '../analysis/progressao';
import { recomendar, type Confianca, type Recomendacao } from '../analysis/recomendacao';
import type { Criterio } from '../analysis/ranking';
import type { PreferenciasAutomacao } from '../shared/preferenciasAutomacao';
import { comSinal, curto, duracao, numero } from './formatar';

export const AMOSTRA_FAIXA_MS = 2 * 60_000;

export const ROTULO_CONFIANCA: Record<Confianca, string> = {
  alta: 'confiança alta',
  media: 'confiança média',
  baixa: 'confiança baixa',
};

export interface MetaResumo {
  nivel: number;
  msAte: number | null;
  definida: boolean;
}

export function metaDoTreinador(
  modelo: Modelo,
  metas: Readonly<Record<string, number>>,
): MetaResumo | null {
  const p = modelo.progresso;
  const nivel = p?.treinador.level ?? null;
  if (!p || nivel === null) return null;
  const salvo = metas['Treinador'];
  const definida = salvo !== undefined && salvo > nivel;
  const alvo = definida ? salvo : nivel + 1;
  const eta = etaComBonus(p.treinador.xp ?? xpTotalDoNivel(nivel), alvo, p.ritmoTreinador);
  return { nivel: alvo, msAte: eta.msAte, definida };
}

export function criterioDaRotacao(prefs: PreferenciasAutomacao): Criterio {
  return prefs.rotacao.criterio === 'lucro' ? 'lucro' : 'xp';
}

export function recomendacaoDo(
  modelo: Modelo,
  prefs: PreferenciasAutomacao,
  criterio: Criterio = criterioDaRotacao(prefs),
): Recomendacao | null {
  const linhas = modelo.ranking?.linhas;
  if (!linhas?.length) return null;
  return recomendar(linhas, {
    huntAtual: modelo.sessao?.huntSlug ?? null,
    criterio,
    nivelTreinador: modelo.nivelTreinador,
    margem: prefs.rotacao.margemPct / 100,
  });
}

export function textoGanho(ganho: number | null): string {
  if (ganho === null) return '';
  if (ganho >= 9) return `×${numero(Math.round(1 + ganho))}`;
  const pct = Math.round(ganho * 100);
  return `${pct > 0 ? '+' : ''}${numero(pct)}%`;
}

export function FaixaResumo({
  modelo,
  meta,
  recomendacao,
  cacandoTopCatch = null,
  aoAbrir,
}: {
  modelo: Modelo;
  meta: MetaResumo | null;
  recomendacao: Recomendacao | null;
  cacandoTopCatch?: string | null;
  aoAbrir: () => void;
}) {
  const s = modelo.sessao;
  const medindo = s !== null && s.taxas.msAtivo < AMOSTRA_FAIXA_MS;
  const autonomia = s?.autonomia.limitante?.msRestante ?? null;
  const taxa = (v: string) => (s === null ? '—' : medindo ? 'medindo…' : v);
  return (
    <button class="faixa-resumo" title="Abrir a sessão" onClick={aoAbrir}>
      <span class="resumo-item">
        <small>XP/h</small>
        <b>{taxa(s ? curto(s.taxas.xpPokemonH) : '')}</b>
      </span>
      <span class="resumo-item">
        <small>Lucro/h</small>
        <b>{taxa(s ? comSinal(s.taxas.lucroRealH) : '')}</b>
      </span>
      <span class="resumo-item">
        <small>Autonomia</small>
        <b>{autonomia !== null ? `~${duracao(autonomia)}` : '—'}</b>
      </span>
      <span class="resumo-item">
        <small>{meta ? `nv ${numero(meta.nivel)}` : 'Meta'}</small>
        <b>{meta?.msAte != null ? `~${duracao(meta.msAte)}` : '—'}</b>
      </span>
      {cacandoTopCatch ? (
        <span class="resumo-item resumo-dica">
          <small>Top Catch</small>
          <b>caçando {cacandoTopCatch}</b>
        </span>
      ) : recomendacao?.vale ? (
        <span class="resumo-item resumo-dica">
          <small>Melhor hunt</small>
          <b>
            {recomendacao.melhor.nome} {textoGanho(recomendacao.ganho)}
          </b>
        </span>
      ) : null}
    </button>
  );
}

export function CardRecomendacao({
  recomendacao,
  criterio,
  podeViajar,
  aoIr,
}: {
  recomendacao: Recomendacao | null;
  criterio: Criterio;
  podeViajar: boolean;
  aoIr: (slug: string) => void;
}) {
  if (!recomendacao)
    return (
      <div class="card-rec vazio">
        Ainda sem dados para recomendar. Entre numa hunt e cace alguns minutos.
      </div>
    );
  const r = recomendacao;
  const empate = !r.vale && !r.jaEsta && r.atual !== null && r.estimativaAtual !== null;
  const v = empate && r.estimativaAtual ? r.estimativaAtual.valores : r.estimativa.valores;
  const principal = criterio === 'xp' ? v.xpH : (v.lucroH ?? v.goldH);
  const titulo = r.jaEsta
    ? `Você já está na melhor hunt: ${r.melhor.nome}`
    : r.vale
      ? `Vá para ${r.melhor.nome}`
      : `Você está numa das melhores hunts: empate com ${r.melhor.nome} (${textoGanho(r.ganho)})`;
  return (
    <div class={`card-rec ${r.vale ? 'trocar' : 'ficar'}`}>
      <div class="card-rec-topo">
        <div>
          <div class="card-rec-titulo">
            {r.vale ? '→ ' : '✓ '}
            {titulo}
          </div>
          <div class="card-rec-valores">
            <b>
              ~{curto(principal)} {criterio === 'xp' ? 'XP/h' : 'lucro/h'}
            </b>
            {r.vale && r.atual ? (
              <span>
                {' '}
                · {textoGanho(r.ganho)} sobre {r.atual.nome}
              </span>
            ) : null}
            {criterio === 'xp' && v.lucroH !== null ? (
              <span class="muted"> · lucro {comSinal(v.lucroH)}/h</span>
            ) : null}
            <span class={`selo conf-${r.estimativa.confianca}`}>
              {ROTULO_CONFIANCA[r.estimativa.confianca]}
            </span>
          </div>
        </div>
        {r.vale ? (
          <button
            class="acao primaria"
            disabled={!podeViajar}
            title={podeViajar ? undefined : 'Ligue as automações e a viagem na aba Automação'}
            onClick={() => aoIr(r.melhor.slug)}
          >
            Ir agora
          </button>
        ) : null}
      </div>
      <div class="card-rec-motivos">
        nv {numero(r.melhor.nivel)} · {r.motivos.join(' · ')}
      </div>
    </div>
  );
}
