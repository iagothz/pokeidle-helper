# PokeIdle Helper

Extensão para Brave (e outros navegadores Chromium) que acompanha suas hunts no [PokeIdle](https://pokeidle.io/app) e mostra, num painel sobre o jogo:

- **Sessão atual:** XP/h (pokémon e treinador), gold/h, abates/min, gasto com poções, revives e bolas, lucro líquido (como o jogo) e **lucro real** (somando as capturas vendidas automaticamente, que o jogo não soma), desmaios, XP perdido, taxa de captura e frequência dos drops especiais.
- **Autonomia:** quanto tempo dá para ficar na hunt com as poções e revives que você tem, no ritmo de consumo da sessão, e qual item acaba primeiro.
- **Simulador de combate:** reproduz as fórmulas do jogo (stats, dano, efetividade ampliada na hunt, HP dos selvagens, recargas por poder e speed, Investida, Z-Move, TM de área) para estimar quantos golpes e segundos o **seu** pokémon leva por abate em cada hunt. Pokémon fraco para a hunt mata devagar e o XP/h cai, como no jogo. A simulação é calibrada pelo seu ritmo real.
- **Time:** XP/h, abates/h, golpes por abate e quanto tempo cada pokémon do time aguenta na hunt atual, e as melhores hunts simuladas para qualquer pokémon seu.
- **Recomendação:** o topo da aba Hunts diz para qual hunt ir, com o ganho sobre a atual, o motivo, a confiança e um botão para viajar. Uma faixa fixa mostra XP/h, lucro/h, autonomia e o tempo até a meta em qualquer aba.
- **Ranking de hunts:** por lucro líquido/h ou XP/h, com filtro pelas hunts liberadas pelo nível do treinador. Por padrão mostra valores crus, sem bônus nem dia sazonal; a caixa "simular com bônus ativos atualmente" aplica os bônus de agora. Cada sessão grava os bônus que estavam ativos (visíveis no Histórico), e o XP cru das linhas reais é o medido dividido por esses bônus. O seletor **Base** troca entre a simulação de agora, o medido e a projeção do histórico (o que cada sessão renderia hoje com o pokémon no nível atual). Usa seus dados reais quando você já caçou na hunt (abates/h medidos, de preferência no mesmo dia sazonal, com o XP base da hunt e os bônus de agora) e a simulação do seu ativo (com VIP, boosts e bônus de guild ativos) quando ainda não caçou.
- **Casas e bike:** o XP Share das casas e do Exp. Share segurado aparece como XP do time no ranking e como previsão de nível na aba Progresso; a bike equipada ajusta o tempo de deslocamento das estimativas e das linhas reais.
- **Progresso:** tempo até qualquer nível-alvo (curva de XP do jogo), quanto falta para o ativo evoluir, pokémons travados pelo nível do treinador e quando liberam, custo do próximo refino.
- **Economia:** chance de captura por bola de cada espécie da hunt, bolas e gold por captura e a melhor bola, arremessos esperados por shiny, pedras de evolução por hora e tempo até o próximo ovo shiny.
- **Dicas de tipo:** vantagem ou desvantagem do pokémon ativo contra a hunt, alerta com a fração real de golpes super efetivos recebidos e qual pokémon do seu time rende mais ali.
- **Automações (opcionais, desligadas por padrão):** viajar para uma hunt com um clique (tenta de novo a cada segundo até o jogo deixar), capturar espécies que faltam na pokédex, repor balls, poções e revives, trocar o ativo pelo melhor da hunt, mudar de hunt quando o nível libera uma nova e farmar um item escolhido na aba Drops (vai para a hunt com mais unidades por hora e ajusta o tier da Outland).
- **Mercado (só leitura):** com um clique em **Varrer**, lê os anúncios em ouro do Mercado da Comunidade (RMT) e os preços das vendas recentes de cada espécie anunciada, estima o preço justo de cada anúncio (vendas parecidas primeiro, anúncios ativos como reserva) e lista os que dão lucro na revenda depois da comissão de 15% e da diária, além dos anúncios que sumiram (vendidos ou retirados). Comprar e anunciar continuam no jogo, pela sua mão.
- **Drops:** mapa por item e por hunt, com chance por abate, abates até cair um e quantidade por hora na sua conta. Inclui loot das espécies, exclusivos da Outland pelo tier escolhido, fragmento de ovo shiny e bosses.

Por padrão a extensão é **somente leitura**: observa as mensagens que o jogo já recebe e não envia nada ao servidor. Só envia algo com a chave **Ligar automações** ativa, e mesmo assim apenas as ações da lista branca abaixo.

## Conformidade com os Termos do PokeIdle

A seção 5 dos [Termos](https://pokeidle.io/terms) permite automações, desde que não explorem falhas, não burlem limites e não sobrecarreguem o servidor. O helper fica bem longe disso:

- com as automações desligadas (padrão), só envia pedidos de leitura que o próprio jogo também manda: a lista e o ranking do Top Catch e, **apenas quando você clica em Varrer** na aba Mercado, `market.listar` e `market.historicoGlobal`. A varredura faz um pedido por vez, nunca com menos de 1,5 s entre eles, com teto de páginas por varredura (padrão 60) e pausa na Torre Eterna e com o jogo sem conexão. Nenhum outro envio acontece sem a chave **Ligar automações** (há teste automatizado para isso);
- com as automações ligadas, envia só `hunt.select`, `auto.set`, `shop.buy`, `team.active` e `outland.tier`, as mesmas mensagens que os botões do jogo mandam. A lista branca e os campos são validados de novo no script da página, com no máximo uma mensagem de cada tipo por segundo e 90 por minuto. Cada envio fica no log e na aba **Automação**;
- não contorna nenhuma trava do jogo: o "lançar até capturar" só é ligado para quem tem VIP (como no jogo); sem VIP, o helper manda o mesmo arremesso que o clique no painel de caídos do jogo mandaria;
- não compra nada com moeda premium; não compra, não vende nem conversa com outros jogadores; só lê o Mercado quando você clica em Varrer;
- só baixa os arquivos estáticos que o próprio jogo já carrega: `/assets/creatures*.json`, `/assets/creatures-audit-overrides.json`, `/assets/items.json` e `/shared/golpes-planilhas.mjs`. Este último é **lido como texto** para extrair a tabela de golpes; o helper nunca executa código do jogo;

Não use VPN, VPS nem proxy para jogar; os Termos proíbem.

## Instalação no Brave

Pré-requisitos: Node.js 22 e pnpm 10. Se o `pnpm` não estiver instalado, ative-o pelo Corepack, que já vem com o Node (pode exigir terminal como administrador no Windows):

```bash
corepack enable
```

Sem permissão para isso, use `npx pnpm@10.28.0` no lugar de `pnpm` nos comandos abaixo.

```bash
pnpm install
pnpm package
```

> O Brave precisa da pasta **compilada**. Carregar a raiz do projeto ou a pasta `src/` não funciona: o manifesto aponta para `capture.js` e `content.js`, que só existem depois do build.

1. Descompacte `release/pokeidle-helper-vX.Y.Z.zip` numa pasta versionada, por exemplo `C:\pokeidle-helper\v0.1.0`.
2. Abra `brave://extensions` e ligue o **Modo de desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta.
4. Abra (ou recarregue) `https://pokeidle.io/app` e faça login. O botão **PH** aparece no canto inferior direito.

O helper precisa estar ativo **antes** do login, porque os dados de hunts chegam uma única vez ao conectar. Se o jogo já estava aberto, recarregue a página.

**Durante o desenvolvimento**, carregue direto a pasta `dist/` (gerada por `pnpm build` ou `pnpm dev`). Depois de cada build, clique no botão de recarregar do card da extensão em `brave://extensions` e recarregue o jogo.

## Uso

Cores: uma escala contínua do **vermelho** (ruim) ao **branco** (intermediário) e ao **verde** (bom); quanto mais forte a cor, mais longe do meio. Na hunt atual, XP/h, lucro, gold e abates são coloridos pela posição entre as outras hunts liberadas pelo nível do seu treinador, ajustada pela sua média histórica na mesma hunt; o motivo aparece embaixo do número. A bolinha no botão **PH** resume a sessão (vermelha com lucro negativo, desmaios, muito dano super efetivo ou consumíveis acabando).

- **PH** abre e fecha o painel. O botão fica laranja quando há um aviso, desvantagem de tipo ou muitos golpes super efetivos recebidos.
- Arraste o painel pelo cabeçalho, use **↙** / **↗** para diminuir e aumentar o tamanho e **–** / **+** para minimizar e restaurar. Posição, tamanho, estado, última aba e os filtros de cada aba (ordenação, "até o nível do ativo", pokémon simulado, hunt do histórico e níveis-alvo) ficam salvos.
- **Sessão:** métricas da hunt atual, onde vai o tempo (lutando, andando, esperando onda) e golpes reais por abate, desmaios, XP perdido, taxa de captura, próximo nível do treinador e do ativo, autonomia de consumíveis e drops. Só o tempo ativo conta: pausas maiores que 60 s entre eventos de batalha são descontadas.
- **Hunts:** o selo de cada linha diz de onde vem o número:
  - `real`: média das suas sessões, com pelo menos 15 min acumulados;
  - `pouca amostra`: real, mas com menos de 15 min;
  - `simulado`: simulação de combate do seu pokémon ativo naquela hunt, calibrada pelo seu ritmo real; mostra segundos e golpes por abate;
  - `estimado`: fórmulas do jogo ajustadas pelo seu ritmo médio nas hunts reais;
  - `teto teórico`: fórmulas do jogo sem ajuste (antes de você ter qualquer hunt medida).
- **Time:** simulação do seu time na hunt atual (XP/h, abates/h, golpes e segundos por abate, quanto aguenta sem poção) e as melhores hunts, liberadas pelo nível do treinador, para o pokémon que você escolher.
- **Progresso:** metas de nível com tempo estimado (pela curva da hunt atual quando há dados), progressão por nível na hunt atual (golpes, XP/h, gold/h e tempo para os próximos níveis, e quanto do teto da hunt você já atingiu), evolução do ativo, pokémons travados pelo nível do treinador e custo de refino.
- **Economia:** se vale ligar o autocatch e vender (gold líquido/h e variação de XP/h, calibrados pelas suas sessões e pela Auto Venda do Depot), chance real de captura por bola (fórmula, medida e calibrada), captura por bola e espécie, melhor bola, shiny, pedras/h e ovo shiny da hunt atual.
- **Histórico:** todas as sessões salvas (de 50 em 50, com "Mostrar mais"), filtro por hunt e resumo do período filtrado.
- **Automação:** chave geral e uma chave por automação.
  - **Viagem:** com ela ligada, clique numa linha da aba **Hunts**. O helper reenvia a troca a cada 1 s (o jogo só deixa trocar depois de 3 s sem receber dano) e para ao chegar, depois de 60 s, se você trocar de hunt manualmente ou clicar em **Cancelar**.
  - **Captura:** quando aparece uma espécie sem captura na pokédex, com VIP liga o "lançar até capturar" do jogo (que desliga sozinho depois da captura); sem VIP, arremessa nos pokémons caídos, só nessas espécies.
  - **Arremessar sem parar:** arremessa nos pokémons caídos, em qualquer espécie e sem limite de tentativas, um a cada 1,1 s, revezando entre eles (com ou sem VIP). Gasta bola em todo caído.
  - **Caídos no modo economia:** o helper monta a lista de caídos pelo aviso de derrota que o servidor manda (número do caído e nome, 30 s no chão) e envia o arremesso direto, sem depender da janela "Proximidade para capturar". Por isso funciona com o modo economia do jogo ligado, sem renderizar o mapa. A bola sai do campo **Bola dos caídos**; no padrão, ou quando a escolhida acaba, usa a mais barata que você tiver.
  - **Time:** ao chegar numa hunt, troca o ativo pelo "melhor" da aba Hunts.
  - **Rotação:** viaja para a melhor hunt liberada por lucro/h, XP/h ou maior nível quando o nível do treinador libera uma hunt nova e a cada N minutos (padrão 15). Hunts a até X% da melhor (padrão 5%) contam como empate e vence a de maior lucro/h (ou XP/h, se o critério for lucro).
  - **Reposição:** marque os itens da loja; quando o estoque cai abaixo do mínimo (padrão 200), compra até o alvo (padrão 1000), sem gastar a reserva de gold, no máximo uma compra por item a cada 30 s.
- **Mercado:** clique em **Varrer** e não use o RMT do jogo até a varredura terminar (as páginas se misturam). Primeiro lê os anúncios em ouro do mais barato ao mais caro, dentro da faixa de preço escolhida, depois pede a Tabela de preços de cada espécie vista, começando pelas que têm mais anúncios. A tabela mostra espécie, nível, nota, IV, refino, preço, preço justo (mediana de vendas da mesma espécie, shiny e P5, mesmo refino e mesma faixa de nível; primeiro com nota a até 0,5 e IV a até 15 pontos, e, se faltarem amostras, com nota a até 1 e qualquer IV) com a fonte e o número de amostras, e a margem `0,85 × justo − preço − 100.000 × dias de anúncio` em ouro e em %. Ficam de fora anúncios seus, em retenção, com mais de uma unidade e os que o jogo não deixa reanunciar (nível < 50 ou nota < 3,5, salvo shiny e P5). Revendas do mesmo pokémon contam como uma amostra só (a venda mais recente). "Amostras mínimas" e "Dias de vendas" ajustam quantas vendas o preço justo exige e até quantos dias atrás elas valem. Um anúncio só conta como sumido depois de faltar em duas varreduras seguidas; anúncio que você vê no RMT durante a varredura não ganha falta. Navegar no RMT sem varrer também alimenta o banco, com a tabela recalculada no máximo a cada 2 s. Até o helper saber o seu nick (logo após abrir o jogo), a aba espera e não grava anúncios, para não listar anúncio seu como oportunidade.
- **Opções:** backup em arquivo (automático a cada 5 min e ao fechar cada sessão, com chave para desligar, ou manual), importar backup, exportar seus dados e os logs em JSON, mudar o nível de log, limpar o histórico e conferir se o jogo manda os dados de combate do seu ativo.

Sessões com menos de 3 min ativos são descartadas. O custo dos consumíveis usa o preço de NPC (`npcPrice`) e o `priceGold` das bolas, o mesmo critério do painel SESSÃO do jogo.

## Configuração

Os valores padrão ficam em [`config.default.json`](config.default.json). Pelo painel, o nível de log pode ser trocado e fica salvo em `chrome.storage.local`. Os campos `logLevel`, `sessaoMinimaMs`, `pausaMaximaMs` e `amostraMinimaMs` aceitam override na chave `pokeidleHelper.config`. A origem do jogo e os caminhos dos assets não aceitam override, por segurança.

| Campo                                            | Padrão   | Significado                                       |
| ------------------------------------------------ | -------- | ------------------------------------------------- |
| `logLevel`                                       | `INFO`   | `DEBUG`, `INFO`, `WARN` ou `ERROR`                |
| `sessaoMinimaMs`                                 | 180000   | Tempo ativo mínimo para salvar uma sessão         |
| `pausaMaximaMs`                                  | 60000    | Intervalo máximo entre eventos contado como ativo |
| `amostraMinimaMs`                                | 900000   | Tempo acumulado para uma hunt valer como `real`   |
| `logs.maxBytesPorSegmento` / `logs.maxSegmentos` | 5 MB / 3 | Rotação dos logs no IndexedDB                     |

Nenhum segredo, token ou credencial é usado ou guardado.

## Desenvolvimento

| Comando                            | O que faz                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                         | Build em modo watch (recarregue a extensão em `brave://extensions`)                                           |
| `pnpm build`                       | Build de produção em `dist/`                                                                                  |
| `pnpm package`                     | Build + `.zip` em `release/`                                                                                  |
| `pnpm lint` / `pnpm format`        | ESLint e Prettier                                                                                             |
| `pnpm typecheck`                   | TypeScript em modo strict                                                                                     |
| `pnpm test` / `pnpm test:coverage` | Testes unitários e de integração (Vitest)                                                                     |
| `pnpm test:e2e`                    | Carrega a extensão num Chromium real contra um jogo simulado (defina `CHROME_PATH` para usar outro navegador) |
| `pnpm prints <pasta>`              | Tira prints de cada aba do painel num Chromium real contra o jogo simulado (defina `CHROME_PATH`)             |
| `pnpm check`                       | Lint, formatação, tipos, testes com cobertura e build                                                         |

O CI (GitHub Actions) roda tudo isso a cada push e PR e anexa o `.zip` como artefato.

## Estrutura

```
src/
  capture/       hook do WebSocket (world MAIN) e receptor de comandos com lista branca
  bridge/        recebe as mensagens da captura e valida o envelope
  domain/        schemas, estado do jogo, sessões, catálogos
  persistence/   IndexedDB: sessões e logs com rotação
  analysis/      fórmulas do jogo, tipos, taxas, ranking
  content/       orquestração (Aplicacao), automações e ponto de entrada
  ui/            painel Preact em Shadow DOM
tests/           unit, integration (replay), e2e (Chromium), fixtures
docs/            arquitetura, protocolo e roteiro de teste manual
```

Mais detalhes em [`docs/arquitetura.md`](docs/arquitetura.md) e [`docs/protocolo.md`](docs/protocolo.md).

## Atualizar e voltar versão (rollback)

- **Atualizar:** gere o novo `.zip`, descompacte numa pasta nova (`v0.1.1`), remova a versão antiga em `brave://extensions` e carregue a nova. Os dados ficam no IndexedDB do site e são mantidos.
- **Rollback:** remova a versão atual e carregue a pasta da versão anterior, que você manteve guardada. As migrações do banco são aditivas e versões anteriores ignoram campos novos.
- **Emergência:** se algo atrapalhar o jogo, desligue a extensão no toggle de `brave://extensions` e recarregue a página.

## Backup em arquivo

Com o backup automático ligado (padrão), a cada 5 minutos de sessão e em cada sessão encerrada o helper regrava `Downloads\pokeidle-helper\<nick da conta>\pokeidle-helper-backup.json` com **todas** as sessões. Cada conta grava na pasta com o seu nick, então duas contas (ou o navegador e o PokeIdle Deck) não sobrescrevem o backup uma da outra; sem o nick do jogador o arquivo vai direto em `Downloads\pokeidle-helper`. O navegador só permite gravar dentro da pasta Downloads. Para restaurar ou levar para outro PC, use **Opções → Importar backup** e escolha o arquivo (ou todas as partes, se o backup foi dividido). A importação mescla sem duplicar. A gravação é silenciosa: o navegador não abre a barra de downloads e o arquivo não fica no histórico de downloads. Em navegadores que mostram cada download mesmo assim (como o PokeIdle Deck), desmarque **Opções → Baixar backup automaticamente** para parar os downloads; o botão **Fazer backup agora** continua funcionando.

A permissão `downloads` existe só para isso; o service worker grava apenas esse nome de arquivo fixo e aceita mensagens só da própria extensão.

## Privacidade

Tudo fica no seu navegador: as sessões, os logs e os anúncios e vendas do Mercado (sem nick de vendedor ou comprador) no IndexedDB de `pokeidle.io` e a configuração e as preferências do painel (posição, minimizado, aba, filtros) no `chrome.storage.local`. Antes de qualquer processamento, a captura remove campos como `token`, `email`, `cpf`, `carteira` e `ip`. Nada é enviado a lugar nenhum.

## Limitações conhecidas

- O formato das mensagens foi conferido na versão 1.496.0 do jogo. Quando o jogo é atualizado, **Opções → Versão do jogo** mostra a versão nova e avisa que ela é diferente da conferida. Mudanças no protocolo podem fazer o helper ignorar dados; isso aparece em **Opções → Eventos ignorados** e nos logs.
- O simulador usa as fórmulas do código compartilhado do jogo, mas os IVs e a qualidade dos selvagens são sorteados no servidor: o helper usa a média (IV 16,5 e qualidade ≈ 1,18) e corrige pela calibração com as suas sessões (mediana de real ÷ simulado). O dia sazonal entra no dano; Prey, bestiário e pódio de ginásio não. A calibração usa os golpes reais por abate e os tempos medidos de deslocamento e espera de onda. Com TM de área, supõe metade da onda atingida por golpe.
- O XP Share é tratado como XP extra para quem está no posto ou segura o Exp. Share, sem descontar do ativo; o jogo calcula isso no servidor e o desconto não foi confirmado. Sessões gravadas antes da 0.17.0 não têm a bike registrada e contam como feitas com a bike atual.
- As estimativas aplicam os bônus ativos **agora** (VIP, boosts, guild, evento de farm); as linhas `real` ficam com os bônus que você tinha quando caçou.
- Os tempos até um nível partem do XP base da hunt e aplicam cada bônus só até ele vencer: com um boost de 43 min, a primeira parte da meta corre com o boost e o resto sem ele. A aba Progresso mostra os bônus ativos e quando cada um vence.
- Desde 15/10/2026 o loot de itens não vira gold e o NPC não compra os drops especiais (tokens, fragmentos): o helper mostra só a frequência deles.
- A chance de captura não inclui boosts aplicados pelo servidor (Capture Boost, Kick, Prey, Safari); compare com a sua taxa real mostrada na mesma aba.
- A autonomia supõe o ritmo de consumo atual e só aparece depois de 5 min ativos e 3 usos de cada item; bolas aparecem na tabela mas não limitam a permanência.
- A sugestão do melhor pokémon do time vem da simulação. Sem dados de espécie, cai para uma heurística por tipo (dano causado ÷ √dano recebido, com redutor de nível).
- O Mercado não sabe se um pokémon é lendário ou mítico (a ficha do anúncio não diz): esses só aparecem como oportunidade quando têm nível ≥ 50 e nota ≥ 3,5. As vendas de cada espécie vêm da Tabela de preços (30 por página); como a busca do jogo é por trecho do nome ("Mew" traz Mewtwo), quando menos da metade da página é da espécie o helper pede até 3 páginas; anúncios guardados somem do banco 30 dias depois da última vez vistos e vendas, depois de 60 dias.
- Em **Opções → Dados de combate do ativo** dá para ver se o jogo está mandando IVs, qualidade e stats do seu ativo; sem eles o simulador usa médias.
