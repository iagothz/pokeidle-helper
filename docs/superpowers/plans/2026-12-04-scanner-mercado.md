# Scanner de Mercado (fase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba Mercado que varre, por botão, os anúncios de pokémon em ouro e a Tabela de preços do RMT, grava tudo no IndexedDB e lista oportunidades de revenda com margem líquida, sem nenhuma ação de compra.

**Architecture:** A captura passa a deixar `market` cruzar a ponte; `domain/mercado.ts` normaliza anúncios e vendas; funções puras em `analysis/` calculam preço justo e margem; `persistence/repositorioMercado.ts` guarda o histórico; `content/varreduraMercado.ts` envia os pedidos de leitura pelo `Emissor` existente; `content/servicoMercado.ts` amarra tudo e alimenta `ui/AbaMercado.tsx`.

**Tech Stack:** TypeScript, Zod (`import * as z`), Preact, idb (IndexedDB), Vitest + fake-indexeddb, esbuild.

**Spec:** `docs/superpowers/specs/2026-12-04-scanner-mercado-design.md`

## Global Constraints

- Sem comentários no código; respostas, logs e textos de UI em pt-BR.
- Nenhum commit, push, merge ou tag sem pedido expresso do usuário. Os passos "Checkpoint" abaixo só rodam a validação; o commit fica para quando o usuário pedir. Antes da Task 1, perguntar ao usuário se commita as mudanças pendentes do bônus de XP.
- Validação de cada task: `npx vitest run tests`, `npx tsc --noEmit -p .`, `npx eslint src tests scripts`, `npx prettier --check src tests CHANGELOG.md docs`.
- Só pokémon em ouro. Nada de Gemas, itens ou Leilão.
- Comissão 15% e diária `100_000` por dia de anúncio: `margem = 0.85 × precoJusto − preco − 100_000 × diasAnuncio`.
- Pedidos só `market.listar` e `market.historicoGlobal`, no máximo um a cada `1_500` ms, um por vez, tempo limite `8_000` ms, dois tempos limite seguidos encerram a varredura.
- Nick de vendedor ou comprador nunca é persistido nem logado.
- Grupo base de comparáveis: mesma espécie e forma, mesmo shiny, mesmo P5, mesmo refino, IV total a até ±15. Faixas de nível `[50, 100, 200, 300, 500]`. Nota a até ±0,5. `amostrasMinimas` 3, `diasVendas` 14.
- Padrões: `margemMinimaPct` 15, `diasAnuncio` 1 (1 a 30), `paginasMax` 60 por fase, `precoMin`/`precoMax` nulos.
- Retenção: anúncios 30 dias, vendas 60 dias.
- Versão alvo 0.22.0; CHANGELOG em `## [Não lançado]`.

## Review Focus

- Resposta `market` sem `linhas`, com `linhas` vazia ou página fora do total: a fase termina sem erro e sem pedido extra.
- Anúncio ou venda com preço zero, negativo ou não numérico, ou moeda diferente de ouro: descartado e contado em `invalidos`, nunca vira oportunidade.
- Clicar em Varrer com uma varredura em andamento: ignorado, sem pedidos duplicados.
- Banco existente na versão 1 com sessões e logs: a migração para a versão 2 preserva tudo e só cria as stores novas.
- WebSocket fechado ou entrada na Torre no meio da varredura: a varredura pausa e retoma da mesma página, sem contar tempo limite.

---

### Task 1: Amostras reais das mensagens do Mercado

**Files:**

- Create: `tests/fixtures/mercado-vitrine.json`, `tests/fixtures/mercado-historico-global.json`, `tests/fixtures/mercado-pedidos.json`
- Modify: `docs/protocolo.md`

**Interfaces:**

- Produces: fixtures com uma resposta `{t:'market', aba:'vitrine', ...}` de pokémon em ouro por menor preço, uma resposta `{t:'market', aba:'historicoGlobal', ...}` com `tipo:'pokemon'` e os dois pedidos exatos que o jogo envia (`market.listar` e `market.historicoGlobal`), com todos os nicks trocados por `vendedor1`, `comprador1` etc.

- [ ] **Step 1:** Na aba do jogo (grupo "pokehelper" do Chrome; nunca fechar a aba), instalar via `javascript_tool` um ouvinte temporário que guarda em `window.__amostrasMercado` as mensagens recebidas com `t === 'market'` e as enviadas com `t` começando em `market.` (envolvendo `WebSocket.prototype.send` só durante a coleta e restaurando depois).
- [ ] **Step 2:** Abrir o RMT, filtrar moeda ouro, ordenar por menor preço, ir à página 2; abrir a Tabela de preços com filtro pokémon e ir à página 2. Ler `window.__amostrasMercado`, remover o ouvinte e recarregar nada.
- [ ] **Step 3:** Gravar as fixtures com nicks substituídos e no máximo 5 linhas por resposta. Registrar em `docs/protocolo.md` (seção nova "Mercado da Comunidade"): campos dos pedidos, valores de `moeda` e `ordem` para ouro/menor preço, campo do total de páginas, tamanho da página, campos de `ficha` usados (espécie, forma, nível, nota, IVs, qualidade, shiny, P5, refino, lendário/mítico se houver) e campos da linha de venda (preço, moeda, instante, ficha ou parte dela, id se houver). Anotar o que não vier (ex.: venda sem IV) — isso alimenta `semCriterios` na Task 4.
- [ ] **Step 4: Checkpoint:** `npx prettier --check docs tests/fixtures`.

### Task 2: Protocolo — capturar `market` e permitir os dois pedidos de leitura

**Files:**

- Modify: `src/shared/protocolo.ts` (`TIPOS_CAPTURADOS`), `src/shared/comandos.ts`, `src/content/automacao/emissor.ts` (`resumir`)
- Test: `tests/unit/comandos.test.ts`, `tests/unit/capture.test.ts`

**Interfaces:**

- Consumes: `tests/fixtures/mercado-pedidos.json`.
- Produces: `esquemaMarketListar`, `esquemaMarketHistoricoGlobal` em `src/shared/comandos.ts`, os dois em `esquemaComando`, `TIPOS_COMANDO` e `COMANDOS_DE_LEITURA`; tipos `ComandoMarketListar`, `ComandoMarketHistoricoGlobal`; `'market'` em `TIPOS_CAPTURADOS`.

- [ ] **Step 1: Testes que falham** em `comandos.test.ts`:
  - `'aceita market.listar e market.historicoGlobal exatamente como o jogo envia'`: os dois pedidos da fixture passam em `esquemaComando`.
  - `'recusa market.listar com tipo diferente de pokemon, moeda de gemas, campo extra ou página fora de 0..500'`: cada variação falha.
  - `'pedidos do mercado são de leitura'`: `COMANDOS_DE_LEITURA.has('market.listar') && COMANDOS_DE_LEITURA.has('market.historicoGlobal')`.
  - Em `capture.test.ts`, `'deixa passar market e continua barrando chat'`.
- [ ] **Step 2:** Rodar `npx vitest run tests/unit/comandos.test.ts tests/unit/capture.test.ts` — FAIL.
- [ ] **Step 3:** Implementar os esquemas com `z.strictObject`, espelhando campo a campo os pedidos da fixture: `tipo: z.literal('pokemon')`, `moeda` literal do ouro, `ordem` literal(s) observados, `pagina: z.number().int().min(0).max(500)`, `busca: z.string().max(40)`, booleanos e listas com os mesmos tipos e limites; `seq` inteiro não negativo no histórico. `resumir` devolve `mercado p.N` e `preços p.N`.
- [ ] **Step 4:** Rodar os testes — PASS.
- [ ] **Step 5: Checkpoint:** validação completa.

### Task 3: Domínio — normalizar anúncios e vendas

**Files:**

- Create: `src/domain/mercado.ts`
- Test: `tests/unit/mercado.test.ts`

**Interfaces:**

- Produces:

  ```ts
  export type Moeda = 'ouro' | 'outra';
  export interface FichaMercado {
    especieId: number;
    forma: string;
    nivel: number;
    nota: number | null;
    ivTotal: number | null;
    qualidade: number | null;
    shiny: boolean;
    p5: boolean;
    refino: number | null;
    lendario: boolean;
    mitico: boolean;
  }
  export interface AnuncioMercado extends FichaMercado {
    id: string;
    preco: number;
    moeda: Moeda;
    qtd: number;
    retidoAte: number | null;
    meu: boolean;
    vistoEm: number;
  }
  export interface VendaMercado extends FichaMercado {
    chave: string;
    preco: number;
    moeda: Moeda;
    em: number;
  }
  export type RespostaMercado =
    | {
        aba: 'vitrine';
        pagina: number;
        totalPaginas: number | null;
        anuncios: AnuncioMercado[];
        invalidos: number;
      }
    | {
        aba: 'historicoGlobal';
        pagina: number;
        temMais: boolean;
        seq: number | null;
        vendas: VendaMercado[];
        invalidos: number;
      };
  export function lerRespostaMercado(
    dados: unknown,
    agora: number,
    meuNick: string | undefined,
  ): RespostaMercado | null;
  ```

  Outras abas (`especies`, `meus`, `favoritos`, `leilao`, `itens`...) devolvem `null`.

- [ ] **Step 1: Testes que falham** em `mercado.test.ts`, usando as fixtures:
  - `'lê a vitrine em ouro com ficha, preço e página'`: valores do primeiro anúncio da fixture.
  - `'lê a tabela de preços com instante e chave estável'`: duas leituras da mesma resposta geram as mesmas `chave`.
  - `'descarta preço inválido e moeda de gemas e conta inválidos'`.
  - `'marca o anúncio do próprio jogador sem guardar nick'`: `meu === true` para o nick passado; `JSON.stringify(resposta)` não contém nenhum nick da fixture.
  - `'campos ausentes viram null, não zero'` (ex.: venda sem IV → `ivTotal: null`).
  - `'outras abas devolvem null'`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar com esquemas Zod tolerantes (`.catch`), lendo cada linha com `safeParse` e somando `invalidos`. `chave` da venda: id da venda se vier; senão `${especieId}:${preco}:${em}:${nivel}`. `ivTotal` é a soma dos IVs quando todos vierem; senão o total que a ficha trouxer; senão `null`.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 4: Preço justo

**Files:**

- Create: `src/analysis/precoJusto.ts`
- Test: `tests/unit/precoJusto.test.ts`

**Interfaces:**

- Consumes: `AnuncioMercado`, `VendaMercado`, `FichaMercado` (Task 3).
- Produces:

  ```ts
  export const FAIXAS_NIVEL: readonly number[]; // [50, 100, 200, 300, 500]
  export const TOLERANCIA_IV = 15;
  export const TOLERANCIA_NOTA = 0.5;
  export type FontePreco = 'vendas-estrito' | 'vendas-grupo' | 'anuncios';
  export type CriterioComparavel = 'nivel' | 'nota' | 'refino' | 'iv';
  export interface PrecoJusto {
    valor: number;
    fonte: FontePreco;
    amostras: number;
    semCriterios: CriterioComparavel[];
  }
  export interface OpcoesPreco {
    amostrasMinimas: number;
    diasVendas: number;
    agora: number;
  }
  export function faixaDeNivel(nivel: number): number;
  export function mediana(valores: readonly number[]): number;
  export function precoJusto(
    alvo: AnuncioMercado,
    vendas: readonly VendaMercado[],
    ativos: readonly AnuncioMercado[],
    o: OpcoesPreco,
  ): PrecoJusto | null;
  ```

- [ ] **Step 1: Testes que falham:**
  - `'degrau 1: vendas do grupo base na mesma faixa de nível e nota ±0,5'` → `fonte 'vendas-estrito'`, `valor` = mediana de 3 vendas.
  - `'degrau 2 quando o estrito tem menos de 3'` → `'vendas-grupo'`.
  - `'degrau 3 com anúncios ativos, sem contar o próprio anúncio'` → `'anuncios'`.
  - `'refino diferente ou IV a mais de 15 pontos não é comparável'`.
  - `'Mega/forma e shiny e P5 separam grupos'`.
  - `'vendas mais antigas que diasVendas são ignoradas'`.
  - `'sem amostras suficientes em nenhum degrau devolve null'`.
  - `'critério nulo nas vendas sai da comparação e aparece em semCriterios'` (vendas com `ivTotal: null` → `semCriterios` contém `'iv'`).
  - `mediana([1, 3, 2]) === 2`, `mediana([1, 2, 3, 4]) === 2.5`; `faixaDeNivel(99) !== faixaDeNivel(100)`, `faixaDeNivel(411) === faixaDeNivel(300)`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar. Um critério entra em `semCriterios` quando o alvo ou a maioria das amostras candidatas não o tem; nesse caso o filtro daquele critério é ignorado em todos os degraus.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 5: Oportunidades e preferências do Mercado

**Files:**

- Create: `src/analysis/oportunidadesMercado.ts`, `src/shared/preferenciasMercado.ts`
- Test: `tests/unit/oportunidadesMercado.test.ts`, `tests/unit/preferencias.test.ts`

**Interfaces:**

- Consumes: Task 3 e Task 4.
- Produces:

  ```ts
  export const COMISSAO_OURO = 0.15;
  export const DIARIA_POKEMON = 100_000;
  export function margemLiquida(precoJusto: number, preco: number, diasAnuncio: number): number;
  export function podeReanunciar(f: FichaMercado): boolean;
  export interface Oportunidade {
    anuncio: AnuncioMercado;
    preco: PrecoJusto;
    margem: number;
    margemPct: number;
  }
  export function listarOportunidades(
    ativos: readonly AnuncioMercado[],
    vendas: readonly VendaMercado[],
    p: PreferenciasMercado,
    agora: number,
  ): Oportunidade[];
  // src/shared/preferenciasMercado.ts
  export const CHAVE_PREFERENCIAS_MERCADO = 'pokeidleHelper.mercado';
  export interface PreferenciasMercado {
    margemMinimaPct: number;
    diasAnuncio: number;
    amostrasMinimas: number;
    diasVendas: number;
    precoMin: number | null;
    precoMax: number | null;
    paginasMax: number;
  }
  export const PREFERENCIAS_MERCADO_PADRAO: Readonly<PreferenciasMercado>;
  export function lerPreferenciasMercado(bruto: unknown): PreferenciasMercado;
  ```

- [ ] **Step 1: Testes que falham:**
  - `margemLiquida(100_000_000, 50_000_000, 1) === 34_900_000`.
  - `'podeReanunciar: nível ≥ 50 e nota ≥ 3,5, ou shiny, P5, lendário ou mítico em qualquer nível'` (nível 49 nota 4 → false; shiny nível 10 → true; nota 3,4 nível 300 → false).
  - `'lista só ouro, qtd 1, fora de retenção, não meu, reanunciável e com margem% ≥ mínima, ordenado por margem'`.
  - `'não lista anúncio sem preço justo'`.
  - Em `preferencias.test.ts`: `'preferências do mercado: padrão, limites e valores inválidos'` (`diasAnuncio` 0 → 1, 45 → 30, `paginasMax` limitado a 1..200, `margemMinimaPct` negativo → padrão).
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar. `margemPct = margem / preco × 100`. Retenção: `retidoAte !== null && retidoAte > agora` exclui.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 6: Persistência — banco v2 e repositório do Mercado

**Files:**

- Modify: `src/persistence/banco.ts` (`VERSAO_BANCO = 2`, `MIGRACOES[2]`, `EsquemaBanco`)
- Create: `src/persistence/repositorioMercado.ts`
- Test: `tests/unit/persistencia.test.ts`, `tests/unit/repositorioMercado.test.ts`

**Interfaces:**

- Produces:

  ```ts
  export interface RegistroAnuncio extends AnuncioMercado {
    primeiraVez: number;
    ultimaVez: number;
    faltas: number;
    primeiraFaltaEm: number | null;
    sumiuEm: number | null;
  }
  export interface FaixaVarredura {
    min: number | null;
    max: number | null;
  }
  export class RepositorioMercado {
    constructor(banco: Banco);
    gravarAnuncios(a: readonly AnuncioMercado[]): Promise<void>;
    gravarVendas(v: readonly VendaMercado[]): Promise<number>;
    anunciosAtivos(): Promise<RegistroAnuncio[]>;
    vendasDesde(em: number): Promise<VendaMercado[]>;
    fecharVarredura(
      vistos: ReadonlySet<string>,
      faixa: FaixaVarredura,
      tetoLido: number,
      em: number,
    ): Promise<number>;
    sumidosDesde(em: number): Promise<RegistroAnuncio[]>;
    podar(agora: number): Promise<void>;
  }
  ```

  Stores: `anunciosMercado` (keyPath `id`, índices `porUltimaVez`, `porSumiuEm`), `vendasMercado` (keyPath `chave`, índices `porEm`, `porEspecie`).

- [ ] **Step 1: Testes que falham:**
  - Em `persistencia.test.ts`: `'migra da versão 1 para a 2 preservando sessões e logs'` (abre um banco v1 com `openDB` direto, grava sessão e log, abre com `abrirBanco` e confere).
  - `'gravar anúncio de novo atualiza preço e ultimaVez e zera faltas'`.
  - `'gravarVendas deduplica pela chave e devolve quantas eram novas'`.
  - `'fecharVarredura: falta uma vez não marca; falta duas seguidas marca sumiuEm com o instante da primeira falta'`.
  - `'fecharVarredura não julga anúncio acima do tetoLido nem fora da faixa'`.
  - `'podar remove anúncios com ultimaVez > 30 dias e vendas com em > 60 dias'`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar seguindo `RepositorioSessoes`. Toda escrita em lote numa transação.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 7: Varredura — máquina de estados dos pedidos

**Files:**

- Create: `src/content/varreduraMercado.ts`
- Test: `tests/unit/varreduraMercado.test.ts`

**Interfaces:**

- Consumes: `RespostaMercado` (Task 3), `PreferenciasMercado` (Task 5), `Comando` (Task 2).
- Produces:

  ```ts
  export const INTERVALO_MIN_MS = 1_500;
  export const TEMPO_LIMITE_MS = 8_000;
  export const ESPERA_AVULSA_MS = 3_000;
  export type FaseVarredura = 'parada' | 'vendas' | 'anuncios';
  export interface ProgressoVarredura {
    fase: FaseVarredura;
    pagina: number;
    paginasLidas: number;
    anuncios: number;
    vendas: number;
    pausada: boolean;
    motivoFim: string | null;
  }
  export interface ResultadoVarredura {
    vistos: ReadonlySet<string>;
    tetoLido: number;
    completa: boolean;
  }
  export interface DepsVarredura {
    enviar(c: Comando): boolean;
    agora(): number;
    prefs(): PreferenciasMercado;
    pausada(): boolean;
    log: Logger;
  }
  export class VarreduraMercado {
    constructor(d: DepsVarredura);
    get progresso(): ProgressoVarredura;
    iniciar(): boolean;
    parar(): void;
    aoResposta(r: RespostaMercado): 'da-varredura' | 'avulsa';
    tique(): ResultadoVarredura | null;
  }
  ```

- [ ] **Step 1: Testes que falham** (relógio falso):
  - `'iniciar pede a página 0 da tabela de preços; um segundo iniciar é ignorado'`.
  - `'só pede a próxima página depois da resposta e nunca antes de 1,5 s'`.
  - `'vendas param em temMais falso, em venda mais antiga que diasVendas ou em paginasMax; depois começam os anúncios'`.
  - `'anúncios param na última página, em paginasMax ou ao passar de precoMax; tique devolve vistos e tetoLido uma única vez'`.
  - `'resposta de outra página é avulsa: espera 3 s e repete a página atual'`.
  - `'tempo limite de 8 s repete; o segundo seguido encerra com motivoFim'`.
  - `'pausada (Torre ou WebSocket fechado) não envia nem conta tempo limite, e retoma da mesma página'`.
  - `'enviar recusado conta como tempo limite'`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar. Os pedidos copiam a forma exata da fixture da Task 1, trocando só `pagina` (e a faixa de preço, se o pedido do jogo tiver campo para isso).
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 8: Serviço do Mercado e ligação no content script

**Files:**

- Create: `src/content/servicoMercado.ts`
- Modify: `src/content/index.tsx` (criar o serviço, rotear `t === 'market'`, tique de 250 ms, carregar/salvar `CHAVE_PREFERENCIAS_MERCADO` em `chrome.storage.local`)
- Test: `tests/unit/servicoMercado.test.ts`

**Interfaces:**

- Consumes: Tasks 3 a 7; `Emissor.enviar` de `servicoAutomacao.emissor`; `EstadoJogo.jogador()` (`nick`, `naTorre`).
- Produces:

  ```ts
  export interface ModeloMercado {
    progresso: ProgressoVarredura;
    oportunidades: Oportunidade[];
    sumidos: RegistroAnuncio[];
    ultimaVarreduraEm: number | null;
    totais: { anunciosAtivos: number; vendas: number };
    aviso: string | null;
    prefs: PreferenciasMercado;
  }
  export class ServicoMercado {
    constructor(d: {
      repo: RepositorioMercado;
      varredura: VarreduraMercado;
      estado: EstadoJogo;
      agora(): number;
      prefs(): PreferenciasMercado;
      log: Logger;
    });
    receber(dados: unknown): Promise<void>;
    tique(): Promise<void>;
    varrer(): boolean;
    parar(): void;
    carregar(): Promise<void>;
    get modelo(): ModeloMercado;
    assinar(fn: () => void): () => void;
  }
  ```

- [ ] **Step 1: Testes que falham** (repositório real em fake-indexeddb, varredura real com relógio falso):
  - `'respostas que o jogo pede sozinho também são gravadas'`.
  - `'varredura completa grava, fecha a varredura e recalcula as oportunidades'`.
  - `'avisa quando a tabela de preços não traz refino ou IV'` (usa `semCriterios`).
  - `'log de varredura não contém nick'` (logger de teste em memória).
  - `'falha do banco vira aviso e log de erro, sem derrubar a varredura'`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar. `pausada()` = `!websocketAberto || jogador.naTorre`. Recalcular oportunidades no máximo a cada resposta gravada e ao fim da varredura; podar uma vez por carga.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 9: Aba Mercado na UI

**Files:**

- Create: `src/ui/AbaMercado.tsx`
- Modify: `src/shared/preferencias.ts` (`'mercado'` em `ABAS_PAINEL`), `src/ui/Painel.tsx` (aba `['mercado', 'Mercado']` e render), `src/ui/montar.tsx` (passar o serviço)
- Test: `tests/unit/ui.test.tsx`

**Interfaces:**

- Consumes: `ModeloMercado`, `ServicoMercado.varrer/parar`, `PreferenciasMercado` e a função de salvar preferências criada na Task 8.

- [ ] **Step 1: Testes que falham** em `ui.test.tsx`:
  - `'aba Mercado: Varrer chama o serviço e mostra progresso e o aviso de não usar o RMT'`.
  - `'tabela de oportunidades mostra espécie, nível, nota, IV, refino, preço, preço justo, fonte com amostras e margem em ouro e %'`.
  - `'configuração altera margem mínima, dias de anúncio e faixa de preço'`.
  - `'lista de sumidos recentes com preço'`.
  - `'sem dados mostra como começar'`.
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar seguindo `AbaTopCatch` e os estilos de `estilos.ts`. Rótulos da fonte: `vendas`, `vendas (grupo)`, `anúncios`, com `· N amostras` e `sem refino/IV` quando houver.
- [ ] **Step 4:** Rodar — PASS.
- [ ] **Step 5: Checkpoint.**

### Task 10: Documentação, CHANGELOG e verificação real

**Files:**

- Modify: `README.md` (conformidade: os dois pedidos de leitura do Mercado, só por botão, ritmo e teto; uso da aba Mercado), `docs/arquitetura.md` (camadas e banco v2), `CHANGELOG.md` (`### Adicionado` em Não lançado)

- [ ] **Step 1:** Atualizar os documentos. Na conformidade, trocar "não interage com outros jogadores" por "não compra, não vende nem conversa com outros jogadores; só lê o Mercado quando você clica em Varrer".
- [ ] **Step 2:** `node scripts/build.mjs` e copiar `dist/{background,capture,content}.js` e `dist/manifest.json` para `C:\Users\iagoz\Documents\pokeidle-helper`; pedir ao usuário para recarregar a extensão e o jogo.
- [ ] **Step 3:** Na aba do jogo, abrir a aba Mercado, rodar uma varredura até o fim e conferir: pedidos no registro de comandos com ≥ 1,5 s entre eles, oportunidades com fonte e amostras, nenhum nick no log. Conferir à mão 3 oportunidades contra a Tabela de preços do jogo.
- [ ] **Step 4:** Rodar uma segunda e uma terceira varredura e conferir que sumidos aparecem só após duas faltas.
- [ ] **Step 5: Checkpoint final:** validação completa e revisão contra o checklist do CLAUDE.md, listando pendências.
