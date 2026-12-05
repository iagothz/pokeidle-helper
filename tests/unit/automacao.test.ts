import { describe, expect, it } from 'vitest';
import type { Jogador } from '../../src/domain/estadoJogo';
import { lerAutomacao } from '../../src/domain/schemas';
import type { Comando, EnvelopeComando } from '../../src/shared/comandos';
import {
  PREFERENCIAS_AUTOMACAO_PADRAO,
  lerPreferenciasAutomacao,
  regraPadrao,
  type PreferenciasAutomacao,
} from '../../src/shared/preferenciasAutomacao';
import { AutoBallDex, pacoteAutoSet } from '../../src/content/automacao/autoBallDex';
import {
  CapturaCaidos,
  INTERVALO_CLIQUE_MS,
  MAXIMO_CLIQUES_POR_CAIDO,
  TEMPO_NO_CHAO_MS,
  escolherBolaCaidos,
} from '../../src/content/automacao/capturaCaidos';
import type { ContextoAutomacao } from '../../src/content/automacao/contexto';
import { Emissor } from '../../src/content/automacao/emissor';
import { MelhorAtivo } from '../../src/content/automacao/melhorAtivo';
import { Reposicao } from '../../src/content/automacao/reposicao';
import { Rotacao, escolherHunt, type CandidataRotacao } from '../../src/content/automacao/rotacao';
import { ServicoAutomacao } from '../../src/content/automacao/servicoAutomacao';
import { Viagem } from '../../src/content/automacao/viagem';
import { FarmItem } from '../../src/content/automacao/farmItem';
import { logDeTeste } from '../helpers/log';

function jogador(parcial: Partial<Jogador> = {}): Jogador {
  return {
    level: 100,
    gold: 1_000_000,
    activeId: '1',
    huntSlug: 'a',
    noCentro: false,
    pokemons: [],
    itens: {},
    bolas: { '1': 50 },
    especiesCapturadas: new Set([10]),
    automacao: lerAutomacao({}),
    vip: true,
    casas: [],
    bicicleta: null,
    ...parcial,
  };
}

function contexto(j: Jogador | null = jogador()) {
  const { log, memoria } = logDeTeste();
  const enviados: Comando[] = [];
  const estado = { agora: 0, jogador: j, aceitar: true };
  const ctx: ContextoAutomacao = {
    agora: () => estado.agora,
    jogador: () => estado.jogador,
    enviar: (c) => {
      if (!estado.aceitar) return false;
      enviados.push(c);
      return true;
    },
    log,
  };
  return { ctx, enviados, estado, memoria };
}

describe('preferências de automação', () => {
  it('limite do Top Catch aceita zero (nunca desistir)', () => {
    expect(lerPreferenciasAutomacao({ topCatch: { ligado: true, limiteMin: 0 } }).topCatch).toEqual(
      {
        ligado: true,
        limiteMin: 0,
      },
    );
    expect(
      lerPreferenciasAutomacao({ topCatch: { ligado: true, limiteMin: -1 } }).topCatch.limiteMin,
    ).toBe(20);
  });

  it('arremessar sem parar vem desligado e aceita true', () => {
    expect(PREFERENCIAS_AUTOMACAO_PADRAO.bolaSemParar).toBe(false);
    expect(lerPreferenciasAutomacao({ bolaSemParar: true }).bolaSemParar).toBe(true);
    expect(lerPreferenciasAutomacao({ bolaSemParar: 'x' }).bolaSemParar).toBe(false);
  });

  it('vêm desligadas por padrão e descartam regras inválidas', () => {
    expect(lerPreferenciasAutomacao(undefined)).toEqual(PREFERENCIAS_AUTOMACAO_PADRAO);
    const p = lerPreferenciasAutomacao({
      ligada: true,
      reposicao: {
        ligada: true,
        reservaGold: -5,
        regras: [regraPadrao('ball', 3), { kind: 'ball', id: 4, minimo: 500, alvo: 100 }, 'x'],
      },
      rotacao: { ligada: true, criterio: 'outro' },
    });
    expect(p.ligada).toBe(true);
    expect(p.viagem).toBe(true);
    expect(p.reposicao.reservaGold).toBe(0);
    expect(p.reposicao.regras).toEqual([{ kind: 'ball', id: 3, minimo: 200, alvo: 1000 }]);
    expect(p.rotacao.criterio).toBe('lucro');
    expect(p.rotacao).toMatchObject({ reavaliarMin: 15, margemPct: 5 });
  });

  it('valida intervalo e margem da rotação', () => {
    const p = lerPreferenciasAutomacao({
      rotacao: { ligada: true, criterio: 'xp', reavaliarMin: 30, margemPct: 2.5 },
    });
    expect(p.rotacao).toEqual({ ligada: true, criterio: 'xp', reavaliarMin: 30, margemPct: 2.5 });
    const q = lerPreferenciasAutomacao({
      rotacao: { ligada: true, reavaliarMin: -1, margemPct: 90 },
    });
    expect(q.rotacao).toMatchObject({ reavaliarMin: 15, margemPct: 5 });
  });
});

describe('emissor', () => {
  it('só envia com a chave geral ligada e registra o resultado', () => {
    const { log, memoria } = logDeTeste();
    const postados: EnvelopeComando[] = [];
    let ligado = false;
    const e = new Emissor({
      postar: (x) => postados.push(x),
      ligado: () => ligado,
      agora: () => 5,
      log,
    });
    expect(e.enviar({ t: 'hunt.select', slug: 'a' }, 'teste')).toBe(false);
    ligado = true;
    expect(e.enviar({ t: 'hunt.select', slug: 'a' }, 'teste')).toBe(true);
    expect(e.enviar({ t: 'hunt.select', slug: '../x' } as Comando, 'teste')).toBe(false);
    expect(postados).toHaveLength(1);
    expect(postados[0]).toMatchObject({ origem: 'pokeidle-helper.comando', id: 1 });
    e.aoResultado({ id: 1, t: 'hunt.select', enviado: false, motivo: 'limite' });
    expect(e.historico()[0]).toMatchObject({ situacao: 'recusado', motivo: 'limite', resumo: 'a' });
    expect(memoria.entradas.some((x) => x.nivel === 'WARN')).toBe(true);
  });
});

describe('viagem', () => {
  it('tenta a cada segundo até chegar', () => {
    const c = contexto(jogador({ huntSlug: 'a' }));
    const v = new Viagem(c.ctx);
    v.iniciar('b');
    c.estado.agora = 500;
    v.tique();
    c.estado.agora = 1000;
    v.tique();
    expect(c.enviados).toEqual([
      { t: 'hunt.select', slug: 'b' },
      { t: 'hunt.select', slug: 'b' },
    ]);
    c.estado.jogador = jogador({ huntSlug: 'b' });
    v.tique();
    expect(v.status).toBeNull();
    expect(v.ultimo).toMatchObject({ alvo: 'b', fim: 'chegou', tentativas: 2 });
  });

  it('para no tempo máximo, ao cancelar e na troca manual', () => {
    const c = contexto(jogador({ huntSlug: 'a' }));
    const v = new Viagem(c.ctx, { intervaloMs: 1000, limiteMs: 3000 });
    v.iniciar('b');
    c.estado.agora = 3000;
    v.tique();
    expect(v.ultimo?.fim).toBe('tempo-esgotado');
    v.iniciar('b');
    v.cancelar();
    expect(v.ultimo?.fim).toBe('cancelada');
    v.iniciar('b');
    c.estado.jogador = jogador({ huntSlug: 'z' });
    v.tique();
    expect(v.ultimo?.fim).toBe('troca-manual');
  });

  it('não considera chegada enquanto está no centro e troca o alvo ao reiniciar', () => {
    const c = contexto(jogador({ huntSlug: 'b', noCentro: true }));
    const v = new Viagem(c.ctx);
    v.iniciar('b');
    expect(v.status?.alvo).toBe('b');
    v.iniciar('c');
    expect(v.status?.alvo).toBe('c');
  });
});

describe('auto-ball em espécie fora da pokédex', () => {
  it('liga "até capturar" com VIP preservando as outras automações', () => {
    const c = contexto(
      jogador({ automacao: lerAutomacao({ autoRevive: true, reviveIds: [7], hpLimiar: 0.3 }) }),
    );
    const a = new AutoBallDex(c.ctx);
    expect(a.aoSpawn(10)).toBe('ja-capturada');
    expect(a.aoSpawn(99)).toBe('ligou');
    expect(c.enviados[0]).toEqual({
      t: 'auto.set',
      autoBallAteCapturar: true,
      autoBallSemParar: false,
      autoBall: false,
      ballIds: [1],
      autoRevive: true,
      reviveIds: [7],
      autoPotion: false,
      potionIds: [],
      hpLimiar: 0.3,
      autoVoltarHunt: false,
      pvpAutoFila: false,
    });
    expect(a.aoSpawn(99)).toBe('espera');
    c.estado.agora = 6000;
    c.estado.jogador = jogador({ automacao: lerAutomacao({ autoBallAteCapturar: true }) });
    expect(a.aoSpawn(99)).toBe('ja-ligado');
  });

  it('não envia nada sem VIP ou sem bola', () => {
    const sem = contexto(jogador({ vip: false }));
    expect(new AutoBallDex(sem.ctx).aoSpawn(99)).toBe('sem-vip');
    const semBola = contexto(jogador({ bolas: {} }));
    expect(new AutoBallDex(semBola.ctx).aoSpawn(99)).toBe('sem-bola');
    expect([...sem.enviados, ...semBola.enviados]).toHaveLength(0);
  });

  it('monta o pacote igual ao do jogo', () => {
    expect(pacoteAutoSet(lerAutomacao({}), { autoPotion: true })).toMatchObject({
      t: 'auto.set',
      autoPotion: true,
    });
  });
});

describe('captura pelos caídos sem a tela do jogo', () => {
  const morte = (slot: number, nome: string) => ({ k: 'morte', quem: 'selvagem', slot, nome });
  const comandos = (c: ReturnType<typeof contexto>) =>
    c.enviados.map((x) => (x.t === 'ball.throw' ? `${x.slot}:${x.ballId}` : x.t));

  function preparar(
    j: Jogador,
    porNome: (n: string) => number | undefined = () => undefined,
    bola: () => number | null = () => 4,
  ) {
    const c = contexto(j);
    const cc = new CapturaCaidos(c.ctx, porNome, bola);
    return { c, cc };
  }

  it('arremessa pelo evento de morte, só em espécies fora da pokédex, uma por intervalo', () => {
    const porNome = new Map([
      ['pineco', 204],
      ['sunkern', 191],
    ]);
    const { c, cc } = preparar(jogador({ vip: false, especiesCapturadas: new Set([204]) }), (n) =>
      porNome.get(n.toLowerCase()),
    );
    cc.aoEventos([morte(1, 'Pineco'), morte(2, 'Sunkern'), morte(3, 'Desconhecido')]);
    expect(cc.tique()).toBe('Sunkern');
    expect(cc.tique()).toBeNull();
    c.estado.agora = INTERVALO_CLIQUE_MS;
    cc.tique();
    expect(comandos(c)).toEqual(['2:4', '2:4']);
  });

  it('ignora morte do seu pokémon, do safari e sem slot', () => {
    const { c, cc } = preparar(jogador());
    cc.aoEventos([
      { k: 'morte', quem: 'jogador' },
      { ...morte(5, 'Pineco'), safari: true },
      { k: 'morte', quem: 'selvagem', nome: 'Pineco' },
      null,
      'x',
    ]);
    expect(cc.tique({ todas: true })).toBeNull();
    expect(c.enviados).toEqual([]);
  });

  it('o caído some depois de 30 s no chão', () => {
    const { c, cc } = preparar(jogador());
    cc.aoEventos([morte(9, 'Pineco')]);
    c.estado.agora = TEMPO_NO_CHAO_MS;
    expect(cc.tique({ todas: true })).toBeNull();
  });

  it('tira o caído da lista quando é capturado, quando foge e ao trocar de hunt', () => {
    const { c, cc } = preparar(jogador());
    cc.aoEventos([morte(1, 'Pineco'), morte(2, 'Sunkern'), morte(3, 'Oddish')]);
    cc.tique({ todas: true });
    cc.aoEventos([{ k: 'bola', ballId: 4, slot: 3, sucesso: true }]);
    c.estado.agora = 2_000;
    cc.tique({ todas: true });
    cc.aoEventos([
      { k: 'bola', ballId: 4, slot: 2, sucesso: false },
      { k: 'fugiu', nome: 'Sunkern', level: 30 },
    ]);
    c.estado.agora = 4_000;
    cc.tique({ todas: true });
    cc.aoEventos([{ k: 'hunt', slug: 'b' }]);
    c.estado.agora = 6_000;
    expect(cc.tique({ todas: true })).toBeNull();
    expect(comandos(c)).toEqual(['3:4', '2:4', '1:4']);
  });

  it('desiste depois do máximo de arremessos no mesmo caído', () => {
    const { c, cc } = preparar(jogador({ vip: false, especiesCapturadas: new Set() }), () => 191);
    cc.aoEventos([morte(1, 'Sunkern')]);
    for (let i = 0; i < 30; i++) {
      c.estado.agora = i * 1_100;
      cc.tique();
    }
    expect(c.enviados).toHaveLength(MAXIMO_CLIQUES_POR_CAIDO);
  });

  it('sem parar: arremessa em qualquer caído, revezando entre eles', () => {
    const { c, cc } = preparar(jogador({ especiesCapturadas: new Set([204]) }), (n) =>
      n === 'Pineco' ? 204 : undefined,
    );
    cc.aoEventos([morte(1, 'Pineco'), morte(2, 'Desconhecido')]);
    for (let i = 0; i < 4; i++) {
      c.estado.agora = i * 1_100;
      cc.tique({ todas: true });
    }
    expect(comandos(c)).toEqual(['2:4', '1:4', '2:4', '1:4']);
  });

  it('sem bola não arremessa e avisa uma vez', () => {
    const { c, cc } = preparar(
      jogador(),
      () => undefined,
      () => null,
    );
    cc.aoEventos([morte(1, 'Pineco')]);
    cc.tique({ todas: true });
    c.estado.agora = 2_000;
    cc.tique({ todas: true });
    expect(c.enviados).toEqual([]);
    expect(c.memoria.entradas.filter((e) => e.nivel === 'WARN')).toHaveLength(1);
  });
});

describe('escolha da bola dos caídos', () => {
  const preco = (_k: string, id: number) => ({ 1: 50, 2: 300, 4: 1_200 })[id];

  it('usa a bola escolhida enquanto houver estoque', () => {
    expect(escolherBolaCaidos(jogador({ bolas: { '2': 5, '4': 9 } }), 4, preco)).toBe(4);
  });

  it('sem escolha, ou sem estoque da escolhida, usa a mais barata que tiver', () => {
    const j = jogador({ bolas: { '1': 0, '2': 5, '4': 9 } });
    expect(escolherBolaCaidos(j, null, preco)).toBe(2);
    expect(escolherBolaCaidos(jogador({ bolas: { '2': 5, '4': 0 } }), 4, preco)).toBe(2);
    expect(escolherBolaCaidos(jogador({ bolas: { '9': 1, '7': 1 } }), null, () => undefined)).toBe(
      7,
    );
  });

  it('sem nenhuma bola devolve null', () => {
    expect(escolherBolaCaidos(jogador({ bolas: { '1': 0 } }), null, preco)).toBeNull();
  });

  it('a preferência da bola vem vazia e só aceita id positivo', () => {
    expect(PREFERENCIAS_AUTOMACAO_PADRAO.bolaCaidos).toBeNull();
    expect(lerPreferenciasAutomacao({ bolaCaidos: 4 }).bolaCaidos).toBe(4);
    expect(lerPreferenciasAutomacao({ bolaCaidos: -1 }).bolaCaidos).toBeNull();
    expect(lerPreferenciasAutomacao({ bolaCaidos: 'x' }).bolaCaidos).toBeNull();
  });
});

describe('reposição', () => {
  const precos: Record<string, number> = { 'ball:1': 100, 'item:5': 50 };
  function preparar(j: Jogador, reserva = 0) {
    const c = contexto(j);
    const r = new Reposicao(c.ctx, {
      regras: () => [regraPadrao('ball', 1), regraPadrao('item', 5), regraPadrao('ball', 9)],
      reservaGold: () => reserva,
      preco: (k, id) => precos[`${k}:${id}`],
    });
    return { c, r };
  }

  it('compra até o alvo quando o estoque fica abaixo do mínimo', () => {
    const { c, r } = preparar(jogador({ bolas: { '1': 150 }, itens: { '5': 999 } }));
    expect(r.tique()).toEqual({ kind: 'ball', id: 1, qty: 850, custo: 85_000 });
    expect(c.enviados).toEqual([{ t: 'shop.buy', kind: 'ball', id: 1, qty: 850 }]);
  });

  it('respeita a reserva de gold, a espera entre compras e itens sem preço', () => {
    const { c, r } = preparar(
      jogador({ gold: 30_000, bolas: { '1': 0 }, itens: { '5': 300 } }),
      10_000,
    );
    expect(r.tique()?.qty).toBe(200);
    expect(r.tique()).toBeNull();
    c.estado.agora = 30_000;
    expect(r.tique()?.qty).toBe(200);
    const pobre = preparar(jogador({ gold: 40, bolas: { '1': 0 } }));
    expect(pobre.r.tique()).toBeNull();
    expect(pobre.c.memoria.entradas.filter((e) => e.nivel === 'WARN')).toHaveLength(3);
  });
});

describe('melhor ativo', () => {
  it('troca uma vez ao entrar na hunt e respeita a espera', () => {
    const c = contexto(jogador({ huntSlug: 'a', activeId: '1' }));
    const m = new MelhorAtivo(c.ctx, (slug) => (slug === 'a' ? '2' : '1'));
    expect(m.tique()).toBe('2');
    expect(m.tique()).toBeNull();
    c.estado.jogador = jogador({ huntSlug: 'a', activeId: '2' });
    c.estado.agora = 5000;
    expect(m.tique()).toBeNull();
    c.estado.jogador = jogador({ huntSlug: 'b', activeId: '2' });
    expect(m.tique()).toBe('1');
    expect(c.enviados).toEqual([
      { t: 'team.active', pokemonId: '2' },
      { t: 'team.active', pokemonId: '1' },
    ]);
  });

  it('não troca no centro nem quando o melhor já é o ativo', () => {
    const c = contexto(jogador({ noCentro: true }));
    const m = new MelhorAtivo(c.ctx, () => '2');
    expect(m.tique()).toBeNull();
    const c2 = contexto(jogador({ activeId: '2' }));
    expect(new MelhorAtivo(c2.ctx, () => '2').tique()).toBeNull();
  });
});

describe('rotação de hunts', () => {
  const hunts: CandidataRotacao[] = [
    { slug: 'h100', nivel: 100, lucroH: 500, xpH: 10, goldH: 600 },
    { slug: 'h150', nivel: 150, lucroH: 900, xpH: 5, goldH: 900 },
    { slug: 'h200', nivel: 200, lucroH: 700, xpH: 30, goldH: 800 },
  ];

  it('escolhe pela regra entre as liberadas', () => {
    expect(escolherHunt(hunts, 199, 'lucro')?.slug).toBe('h150');
    expect(escolherHunt(hunts, 200, 'xp')?.slug).toBe('h200');
    expect(escolherHunt(hunts, 200, 'nivel')?.slug).toBe('h200');
    expect(escolherHunt(hunts, 50, 'lucro')).toBeNull();
  });

  it('só viaja quando o nível libera uma hunt nova', () => {
    const c = contexto(jogador({ level: 149, huntSlug: 'h100' }));
    const destinos: string[] = [];
    const r = new Rotacao(c.ctx, {
      criterio: () => 'lucro',
      candidatas: () => hunts,
      viajar: (s) => destinos.push(s),
    });
    expect(r.tique()).toBeNull();
    c.estado.jogador = jogador({ level: 150, huntSlug: 'h100' });
    expect(r.tique()).toBe('h150');
    c.estado.jogador = jogador({ level: 151, huntSlug: 'h150' });
    expect(r.tique()).toBeNull();
    expect(destinos).toEqual(['h150']);
  });

  it('com diferença de até 5% entre as melhores, desempata pelo gold/h', () => {
    const perto: CandidataRotacao[] = [
      { slug: 'a', nivel: 1, lucroH: 50, xpH: 100, goldH: 60 },
      { slug: 'b', nivel: 1, lucroH: 80, xpH: 95, goldH: 90 },
      { slug: 'c', nivel: 1, lucroH: 999, xpH: 94, goldH: 999 },
      { slug: 'd', nivel: 1, lucroH: null, xpH: 96, goldH: 70 },
    ];
    expect(escolherHunt(perto, 10, 'xp', 0.05)?.slug).toBe('b');
    expect(escolherHunt(perto, 10, 'xp')?.slug).toBe('a');
    expect(
      escolherHunt(
        [
          { slug: 'a', nivel: 1, lucroH: 100, xpH: 1, goldH: 0 },
          { slug: 'b', nivel: 1, lucroH: 96, xpH: 5, goldH: 0 },
        ],
        10,
        'lucro',
        0.05,
      )?.slug,
    ).toBe('b');
  });

  it('no empate, fica na hunt atual em vez de trocar só pelo desempate', () => {
    const empate: CandidataRotacao[] = [
      { slug: 'spinarak', nivel: 1, lucroH: 830, xpH: 35.9, goldH: 900, confianca: 'alta' },
      { slug: 'pineco', nivel: 1, lucroH: 1100, xpH: 35.3, goldH: 1200, confianca: 'alta' },
    ];
    expect(escolherHunt(empate, 10, 'xp', 0.05)?.slug).toBe('pineco');
    expect(escolherHunt(empate, 10, 'xp', 0.05, 'spinarak')?.slug).toBe('spinarak');
    expect(escolherHunt(empate, 10, 'xp', 0.05, 'outra')?.slug).toBe('pineco');
  });

  it('evita destino com confiança baixa quando há alternativa medida', () => {
    const lista: CandidataRotacao[] = [
      { slug: 'medida', nivel: 1, lucroH: 100, xpH: 100, goldH: 100, confianca: 'media' },
      { slug: 'chute', nivel: 1, lucroH: 100, xpH: 120, goldH: 100, confianca: 'baixa' },
    ];
    expect(escolherHunt(lista, 10, 'xp', 0.05)?.slug).toBe('medida');
    expect(escolherHunt([lista[1]!], 10, 'xp', 0.05)?.slug).toBe('chute');
    expect(escolherHunt(lista, 10, 'xp', 0.05, null, true)?.slug).toBe('chute');
  });

  describe('reavaliação periódica', () => {
    const MIN = 60_000;
    const candidatas: CandidataRotacao[] = [
      { slug: 'atual', nivel: 100, lucroH: 100, xpH: 32, goldH: 100 },
      { slug: 'melhor', nivel: 90, lucroH: 100, xpH: 37, goldH: 100 },
    ];

    function rotacao(ocupada = false, intervalo = 15 * MIN) {
      const c = contexto(jogador({ level: 100, huntSlug: 'atual' }));
      const destinos: string[] = [];
      const r = new Rotacao(c.ctx, {
        criterio: () => 'xp',
        candidatas: () => candidatas,
        viajar: (s) => destinos.push(s),
        ocupada: () => ocupada,
        intervaloMs: () => intervalo,
        margem: () => 0.05,
      });
      return { c, r, destinos };
    }

    it('a cada 15 min vai para a melhor hunt liberada', () => {
      const { c, r, destinos } = rotacao();
      expect(r.tique()).toBeNull();
      c.estado.agora = 15 * MIN - 1;
      expect(r.tique()).toBeNull();
      c.estado.agora = 15 * MIN;
      expect(r.tique()).toBe('melhor');
      expect(destinos).toEqual(['melhor']);
    });

    it('conta os 15 min de novo quando a hunt muda', () => {
      const { c, r, destinos } = rotacao();
      r.tique();
      c.estado.agora = 10 * MIN;
      c.estado.jogador = jogador({ level: 100, huntSlug: 'outra' });
      expect(r.tique()).toBeNull();
      c.estado.agora = 20 * MIN;
      expect(r.tique()).toBeNull();
      c.estado.agora = 25 * MIN;
      expect(r.tique()).toBe('melhor');
      expect(destinos).toEqual(['melhor']);
    });

    it('com intervalo 0 só troca quando libera hunt nova', () => {
      const { c, r, destinos } = rotacao(false, 0);
      r.tique();
      c.estado.agora = 120 * MIN;
      expect(r.tique()).toBeNull();
      expect(destinos).toEqual([]);
    });

    it('não reavalia durante uma viagem', () => {
      const { c, r, destinos } = rotacao(true);
      r.tique();
      c.estado.agora = 30 * MIN;
      expect(r.tique()).toBeNull();
      expect(destinos).toEqual([]);
    });

    it('fica onde está quando a atual já é a escolhida', () => {
      const c = contexto(jogador({ level: 100, huntSlug: 'melhor' }));
      const destinos: string[] = [];
      const r = new Rotacao(c.ctx, {
        criterio: () => 'xp',
        candidatas: () => candidatas,
        viajar: (s) => destinos.push(s),
        intervaloMs: () => 15 * MIN,
      });
      r.tique();
      c.estado.agora = 15 * MIN;
      expect(r.tique()).toBeNull();
      expect(destinos).toEqual([]);
    });
  });
});

describe('farmar item', () => {
  const MIN = 60_000;

  function farm(
    destino: { slug: string; tier: number | null } | null,
    item: string | null = '70013',
  ) {
    const c = contexto(jogador({ huntSlug: 'a', outlandTier: 101 }));
    const destinos: string[] = [];
    let alvo = destino;
    let ocupada = false;
    const f = new FarmItem(c.ctx, {
      item: () => item,
      destino: () => alvo,
      intervaloMs: () => 15 * MIN,
      viajar: (s) => destinos.push(s),
      ocupada: () => ocupada,
    });
    return {
      c,
      f,
      destinos,
      mudarDestino: (d: typeof destino) => (alvo = d),
      ocupar: (v: boolean) => (ocupada = v),
    };
  }

  it('vai já para a melhor hunt do item e ajusta o tier da Outland', () => {
    const { c, f, destinos } = farm({ slug: 'outland', tier: 140 });
    f.tique();
    expect(destinos).toEqual(['outland']);
    expect(c.enviados).toEqual([{ t: 'outland.tier', tier: 140 }]);
  });

  it('reavalia no intervalo e não repete enquanto está no lugar certo', () => {
    const { c, f, destinos, mudarDestino } = farm({ slug: 'a', tier: null });
    f.tique();
    expect(destinos).toEqual([]);
    mudarDestino({ slug: 'b', tier: null });
    c.estado.agora = 14 * MIN;
    f.tique();
    expect(destinos).toEqual([]);
    c.estado.agora = 15 * MIN;
    f.tique();
    expect(destinos).toEqual(['b']);
  });

  it('reavalia na hora quando o item muda e espera a viagem terminar', () => {
    let item = '1';
    const c = contexto(jogador({ huntSlug: 'a' }));
    const destinos: string[] = [];
    let ocupada = true;
    const f = new FarmItem(c.ctx, {
      item: () => item,
      destino: (i) => ({ slug: `h${i}`, tier: null }),
      intervaloMs: () => 15 * MIN,
      viajar: (s) => destinos.push(s),
      ocupada: () => ocupada,
    });
    f.tique();
    expect(destinos).toEqual([]);
    ocupada = false;
    f.tique();
    expect(destinos).toEqual(['h1']);
    item = '2';
    f.tique();
    expect(destinos).toEqual(['h1', 'h2']);
  });

  it('sem hunt para o item, avisa uma vez e não viaja', () => {
    const { c, f, destinos } = farm(null);
    f.tique();
    c.estado.agora = 15 * MIN;
    f.tique();
    expect(destinos).toEqual([]);
    expect(c.memoria.entradas.filter((l) => l.msg.includes('Nenhuma hunt liberada'))).toHaveLength(
      1,
    );
  });
});

describe('serviço de automação', () => {
  function servico(prefs: Partial<PreferenciasAutomacao>, j = jogador()) {
    const { log } = logDeTeste();
    const postados: EnvelopeComando[] = [];
    let agora = 0;
    const s = new ServicoAutomacao({
      preferencias: () => ({ ...PREFERENCIAS_AUTOMACAO_PADRAO, ...prefs }),
      jogador: () => j,
      postar: (e) => postados.push(e),
      preco: () => 100,
      melhorDaHunt: () => null,
      candidatasRotacao: () => [],
      especiePorNome: () => undefined,
      agora: () => agora,
      log,
    });
    return { s, postados, avancar: (ms: number) => (agora += ms) };
  }

  it('com a chave geral desligada não envia nada', () => {
    const { s, postados } = servico({
      autoBallDex: true,
      reposicao: { ligada: true, reservaGold: 0, regras: [regraPadrao('ball', 1)] },
    });
    expect(s.viajar('b')).toBe(false);
    s.aoEventosBatalha([{ k: 'spawn', speciesId: 99 }]);
    s.tique();
    expect(postados).toHaveLength(0);
  });

  it('com a chave ligada viaja, liga a bola e repõe', () => {
    const { s, postados } = servico({
      ligada: true,
      autoBallDex: true,
      reposicao: { ligada: true, reservaGold: 0, regras: [regraPadrao('ball', 1)] },
    });
    expect(s.viajar('b')).toBe(true);
    s.aoEventosBatalha([{ k: 'spawn', speciesId: 99 }, { k: 'morte' }, null]);
    s.tique();
    expect(postados.map((p) => (p.comando as Comando).t)).toEqual([
      'hunt.select',
      'auto.set',
      'shop.buy',
    ]);
    expect(s.modelo()).toMatchObject({ ligada: true, viagem: { alvo: 'b' } });
    s.aoResultado({ id: 1, t: 'hunt.select', enviado: true });
    expect(s.modelo().comandos.at(-1)?.situacao).toBe('confirmado');
    s.cancelarViagem();
    expect(s.modelo().ultimaViagem?.fim).toBe('cancelada');
  });

  it('com "sem parar" arremessa nos caídos do evento de morte, mesmo com VIP, sem ligar o "Lançar sem Parar"', () => {
    const { log } = logDeTeste();
    const postados: EnvelopeComando[] = [];
    const s = new ServicoAutomacao({
      preferencias: () => ({ ...PREFERENCIAS_AUTOMACAO_PADRAO, ligada: true, bolaSemParar: true }),
      jogador: () => jogador({ especiesCapturadas: new Set([11]), bolas: { '2': 3, '4': 8 } }),
      postar: (e) => postados.push(e),
      preco: (_k, id) => id * 100,
      melhorDaHunt: () => null,
      candidatasRotacao: () => [],
      especiePorNome: () => 11,
      agora: () => 0,
      log,
    });
    s.aoEventosBatalha([{ k: 'morte', quem: 'selvagem', slot: 1318, nome: 'Metapod' }]);
    s.tique();
    expect(postados.map((p) => p.comando)).toEqual([{ t: 'ball.throw', ballId: 2, slot: 1318 }]);
  });

  it('com a chave geral desligada não arremessa nos caídos', () => {
    const { s, postados } = servico({ bolaSemParar: true });
    s.aoEventosBatalha([{ k: 'morte', quem: 'selvagem', slot: 1, nome: 'Metapod' }]);
    s.tique();
    expect(postados).toHaveLength(0);
  });

  it('na Torre Eterna não viaja, não repõe nem troca o ativo, mas segue com a bola', () => {
    const { log, memoria } = logDeTeste();
    const postados: EnvelopeComando[] = [];
    const j = jogador({ level: 300, huntSlug: 'torre_005', naTorre: true });
    const s = new ServicoAutomacao({
      preferencias: () => ({
        ...PREFERENCIAS_AUTOMACAO_PADRAO,
        ligada: true,
        autoBallDex: true,
        melhorAtivo: true,
        rotacao: { ...PREFERENCIAS_AUTOMACAO_PADRAO.rotacao, ligada: true, criterio: 'xp' },
        reposicao: { ligada: true, reservaGold: 0, regras: [regraPadrao('ball', 1)] },
      }),
      jogador: () => j,
      postar: (e) => postados.push(e),
      preco: () => 100,
      melhorDaHunt: () => '2',
      candidatasRotacao: () => [{ slug: 'h200', nivel: 200, lucroH: 1, xpH: 99, goldH: 1 }],
      especiePorNome: () => undefined,
      agora: () => 0,
      log,
    });
    expect(s.viajar('h200')).toBe(false);
    s.aoEventosBatalha([{ k: 'spawn', speciesId: 99 }]);
    s.tique();
    expect(postados.map((p) => (p.comando as Comando).t)).toEqual(['auto.set']);
    expect(memoria.entradas.filter((e) => e.msg.includes('Torre'))).toHaveLength(1);
  });
});

describe('itens compráveis e ações do painel', () => {
  it('lista bolas e itens de cura/revive com preço, com o estoque do jogador', async () => {
    const { EstadoJogo } = await import('../../src/domain/estadoJogo');
    const { CatalogoItens } = await import('../../src/domain/catalogo');
    const { itensCompraveis, montarAcoesAutomacao } =
      await import('../../src/content/automacao/acoesAutomacao');
    const { log } = logDeTeste();
    const estado = new EstadoJogo(log);
    estado.aplicarMensagem({
      t: 'welcome',
      estado: { cheio: true, nick: 'a', balls: { '2': 7 }, items: { '11': 3 } },
      catalogoBolas: [
        { id: 1, name: 'Poke Ball', priceGold: 50 },
        { id: 2, name: 'Great Ball', priceGold: 300 },
        { id: 3, name: 'Master', priceGold: 0 },
        { id: 4, name: 'Premium', priceGold: 10, compravel: false },
      ],
      itensNossos: [{ id: 11, name: 'Potion', category: 'heal', npcPrice: 20 }],
    });
    const catalogo = new CatalogoItens();
    catalogo.adicionar([
      { id: 11, name: 'Potion dup', category: 'heal', npcPrice: 99 },
      { id: 12, name: 'Revive', category: 'revive', npcPrice: 500 },
      { id: 13, name: 'Pedra', category: 'stone', npcPrice: 5 },
    ]);
    const lista = itensCompraveis(estado, catalogo);
    expect(lista.map((i) => `${i.kind}:${i.id}:${i.preco}:${i.estoque}`)).toEqual([
      'ball:1:50:0',
      'ball:2:300:7',
      'item:11:20:3',
      'item:12:500:0',
    ]);
    const servico = {
      modelo: () => ({ ligada: true }),
      viajar: (s: string) => s === 'ok',
      cancelarViagem: () => undefined,
    } as unknown as ServicoAutomacao;
    let salvo: PreferenciasAutomacao | null = null;
    const acoes = montarAcoesAutomacao({
      servico,
      estado,
      itens: catalogo,
      preferencias: () => PREFERENCIAS_AUTOMACAO_PADRAO,
      salvar: (p) => {
        salvo = p;
      },
    });
    expect(acoes.viajar('ok')).toBe(true);
    expect(acoes.modelo().ligada).toBe(true);
    acoes.cancelarViagem();
    acoes.salvar(PREFERENCIAS_AUTOMACAO_PADRAO);
    expect(salvo).toBe(PREFERENCIAS_AUTOMACAO_PADRAO);
    expect(acoes.itensCompraveis()).toHaveLength(4);
  });
});
