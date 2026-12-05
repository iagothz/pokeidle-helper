import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sessao } from '../domain/sessao';
import type { VendaMercado } from '../domain/mercado';
import type { RegistroAnuncio } from './registrosMercado';
import type { EntradaLog } from '../shared/logger';

export const NOME_BANCO = 'pokeidle-helper';
export const VERSAO_BANCO = 2;

export interface RegistroLog extends EntradaLog {
  id?: number;
  segmento: number;
}

export interface EsquemaBanco extends DBSchema {
  sessoes: { key: string; value: Sessao; indexes: { porHunt: string; porInicio: number } };
  logs: { key: number; value: RegistroLog; indexes: { porSegmento: number } };
  meta: { key: string; value: unknown };
  anunciosMercado: {
    key: string;
    value: RegistroAnuncio;
    indexes: { porUltimaVez: number; porSumiuEm: number };
  };
  vendasMercado: {
    key: string;
    value: VendaMercado;
    indexes: { porEm: number; porEspecie: number };
  };
}

export type Banco = IDBPDatabase<EsquemaBanco>;

type Migracao = (db: IDBPDatabase<EsquemaBanco>) => void;

export const MIGRACOES: Record<number, Migracao> = {
  1: (db) => {
    const sessoes = db.createObjectStore('sessoes', { keyPath: 'id' });
    sessoes.createIndex('porHunt', 'huntSlug');
    sessoes.createIndex('porInicio', 'inicio');
    const logs = db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
    logs.createIndex('porSegmento', 'segmento');
    db.createObjectStore('meta');
  },
  2: (db) => {
    const anuncios = db.createObjectStore('anunciosMercado', { keyPath: 'id' });
    anuncios.createIndex('porUltimaVez', 'ultimaVez');
    anuncios.createIndex('porSumiuEm', 'sumiuEm');
    const vendas = db.createObjectStore('vendasMercado', { keyPath: 'chave' });
    vendas.createIndex('porEm', 'em');
    vendas.createIndex('porEspecie', 'especieId');
  },
};

export const TEMPO_LIMITE_ABERTURA_MS = 10_000;

export interface OpcoesAbertura {
  tempoLimiteMs?: number;
}

export function abrirBanco(nome = NOME_BANCO, o: OpcoesAbertura = {}): Promise<Banco> {
  const tempoLimiteMs = o.tempoLimiteMs ?? TEMPO_LIMITE_ABERTURA_MS;
  let desistiu = false;
  const abertura = openDB<EsquemaBanco>(nome, VERSAO_BANCO, {
    upgrade(db, versaoAntiga) {
      for (let v = versaoAntiga + 1; v <= VERSAO_BANCO; v++) MIGRACOES[v]?.(db);
    },
    blocking() {
      void abertura.then((db) => db.close());
    },
  }).then((db) => {
    if (desistiu) db.close();
    return db;
  });
  return new Promise<Banco>((resolver, rejeitar) => {
    const relogio = setTimeout(() => {
      desistiu = true;
      rejeitar(
        new Error(
          'Banco bloqueado por outra aba do jogo com a versão anterior do helper; recarregue as outras abas.',
        ),
      );
    }, tempoLimiteMs);
    abertura.then(
      (db) => {
        clearTimeout(relogio);
        resolver(db);
      },
      (erro: unknown) => {
        clearTimeout(relogio);
        rejeitar(erro instanceof Error ? erro : new Error(String(erro)));
      },
    );
  });
}
