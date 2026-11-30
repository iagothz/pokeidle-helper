import { describe, expect, it } from 'vitest';
import type { Jogador } from '../../src/domain/estadoJogo';
import { lerAutomacao } from '../../src/domain/schemas';
import type { Comando } from '../../src/shared/comandos';
import type { ContextoAutomacao } from '../../src/content/automacao/contexto';
import { CacaTopCatch } from '../../src/content/automacao/cacaTopCatch';
import type { ResultadoViagem } from '../../src/content/automacao/viagem';
import { alvosTopCatch } from '../../src/analysis/topCatch';
import type { Hunt } from '../../src/domain/schemas';
import { logDeTeste } from '../helpers/log';

function jogador(parcial: Partial<Jogador> = {}): Jogador {
  return {
    level: 100,
    gold: 1_000_000,
    activeId: '1',
    huntSlug: 'longe',
    noCentro: false,
    pokemons: [],
    itens: {},
    bolas: { '1': 50 },
    especiesCapturadas: new Set(),
    automacao: lerAutomacao({ autoBallSemParar: true, ballIds: [1] }),
    vip: true,
    casas: [],
    bicicleta: null,
    ...parcial,
  };
}

const hunt = (slug: string, nivel: number, ...ids: number[]): Hunt => ({
  slug,
  nome: slug,
  nivel,
  especies: ids.map((pokeId) => ({ pokeId, pontos: 1 })),
});

const HUNTS = [hunt('geodude', 1, 74), hunt('pidgey', 2, 16), hunt('onix', 30, 95)];

function preparar(j: Jogador = jogador()) {
  const { log } = logDeTeste();
  const enviados: Comando[] = [];
  const estado = {
    agora: 0,
    jogador: j,
    semana: '2026-11-29' as string | null,
    capturadas: new Set<string>() as Set<string> | null,
    viagens: [] as string[],
    ocupada: false,
    ultima: null as ResultadoViagem | null,
    limiteMs: 20 * 60_000,
  };
  const ctx: ContextoAutomacao = {
    agora: () => estado.agora,
    jogador: () => estado.jogador,
    enviar: (c) => {
      enviados.push(c);
      return true;
    },
    log,
  };
  const caca = new CacaTopCatch(ctx, {
    semana: () => estado.semana,
    alvos: (pulados) =>
      estado.capturadas ? alvosTopCatch(HUNTS, 100, estado.capturadas, pulados) : null,
    limiteMs: () => estado.limiteMs,
    viajar: (slug) => estado.viagens.push(slug),
    ocupada: () => estado.ocupada,
    ultimaViagem: () => estado.ultima,
  });
  return { caca, estado, enviados };
}

describe('caça do Top Catch', () => {
  it('vai para a primeira hunt com espécie que falta', () => {
    const { caca, estado } = preparar();
    caca.tique();
    expect(estado.viagens).toEqual(['geodude']);
    expect(caca.status).toMatchObject({ fase: 'indo', restantes: 3 });
    expect(caca.ativa()).toBe(true);
  });

  it('fica na hunt até capturar e então segue para a próxima', () => {
    const { caca, estado } = preparar(jogador({ huntSlug: 'geodude' }));
    caca.tique();
    expect(estado.viagens).toEqual([]);
    expect(caca.status).toMatchObject({ fase: 'cacando', desde: 0 });
    estado.agora = 60_000;
    caca.tique();
    expect(estado.viagens).toEqual([]);
    estado.capturadas?.add('74');
    caca.tique();
    expect(estado.viagens).toEqual(['pidgey']);
  });

  it('pula a hunt quando o tempo esgota sem captura', () => {
    const { caca, estado } = preparar(jogador({ huntSlug: 'geodude' }));
    caca.tique();
    estado.agora = 20 * 60_000;
    caca.tique();
    caca.tique();
    expect(estado.viagens).toEqual(['pidgey']);
    expect(caca.status?.pulados).toEqual(['geodude']);
  });

  it('limite zero nunca desiste da hunt', () => {
    const { caca, estado } = preparar(jogador({ huntSlug: 'geodude' }));
    estado.limiteMs = 0;
    caca.tique();
    estado.agora = 10 * 3_600_000;
    caca.tique();
    expect(estado.viagens).toEqual([]);
    expect(caca.status).toMatchObject({ fase: 'cacando', pulados: [] });
  });

  it('pula a hunt depois de duas viagens que não chegaram', () => {
    const { caca, estado } = preparar();
    caca.tique();
    estado.ultima = { alvo: 'geodude', fim: 'tempo-esgotado', em: 1, tentativas: 3 };
    caca.tique();
    expect(caca.status?.pulados).toEqual([]);
    estado.ultima = { alvo: 'geodude', fim: 'tempo-esgotado', em: 2, tentativas: 3 };
    caca.tique();
    expect(caca.status?.pulados).toEqual(['geodude']);
    caca.tique();
    expect(estado.viagens.at(-1)).toBe('pidgey');
  });

  it('espera a lista da semana e conclui quando não falta nada', () => {
    const { caca, estado } = preparar();
    estado.capturadas = null;
    caca.tique();
    expect(caca.status?.fase).toBe('aguardando-lista');
    estado.capturadas = new Set(['74', '16', '95']);
    caca.tique();
    expect(caca.status?.fase).toBe('concluido');
    expect(caca.ativa()).toBe(false);
  });

  it('não viaja enquanto outra viagem está em curso', () => {
    const { caca, estado } = preparar();
    estado.ocupada = true;
    caca.tique();
    expect(estado.viagens).toEqual([]);
    expect(caca.status?.fase).toBe('indo');
  });

  it('liga lançar sem parar quando chega sem bola automática', () => {
    const { caca, enviados } = preparar(
      jogador({ huntSlug: 'geodude', automacao: lerAutomacao({ autoBallAteCapturar: true }) }),
    );
    caca.tique();
    expect(enviados).toEqual([
      expect.objectContaining({
        t: 'auto.set',
        autoBallSemParar: true,
        autoBallAteCapturar: false,
        ballIds: [1],
      }),
    ]);
    caca.tique();
    expect(enviados).toHaveLength(1);
  });

  it('sem VIP não caça e a virada da semana limpa as puladas', () => {
    const sem = preparar(jogador({ vip: false }));
    sem.caca.tique();
    expect(sem.caca.status?.fase).toBe('sem-vip');
    expect(sem.estado.viagens).toEqual([]);
    const { caca, estado } = preparar(jogador({ huntSlug: 'geodude' }));
    caca.pular('geodude');
    caca.tique();
    expect(caca.status?.pulados).toEqual(['geodude']);
    estado.semana = '2026-12-06';
    caca.tique();
    expect(caca.status?.pulados).toEqual([]);
  });
});
