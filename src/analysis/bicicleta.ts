import { FATOR_PASSO_BIKE, type Raridade } from '../domain/casasBikes';
import type { Sessao } from '../domain/sessao';

export function fatorBike(raridade: Raridade | null): number {
  return raridade ? FATOR_PASSO_BIKE[raridade] : 1;
}

export function ajustarSessaoABike(s: Sessao, fatorAtual: number): Sessao {
  if (s.bicicleta === undefined) return s;
  const fatorSessao = fatorBike(s.bicicleta);
  const deslocamento = s.fases?.deslocamentoMs ?? 0;
  if (fatorSessao === fatorAtual || deslocamento <= 0 || fatorAtual <= 0) return s;
  const novo = (deslocamento * fatorSessao) / fatorAtual;
  return {
    ...s,
    msAtivo: Math.max(0, s.msAtivo - deslocamento + novo),
    fases: { ...s.fases, deslocamentoMs: novo },
  };
}
