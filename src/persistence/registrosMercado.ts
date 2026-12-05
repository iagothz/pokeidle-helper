import type { AnuncioMercado } from '../domain/mercado';

export interface RegistroAnuncio extends AnuncioMercado {
  primeiraVez: number;
  ultimaVez: number;
  faltas: number;
  primeiraFaltaEm: number | null;
  sumiuEm: number | null;
}

export interface FiltroAtivos {
  desde: number;
  agora: number;
}

export interface FaixaVarredura {
  min: number | null;
  max: number | null;
}
