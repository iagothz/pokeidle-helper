# Scanner de Mercado (fase 1, só leitura) — design

## Intenção

O usuário quer achar pokémons anunciados em ouro no Mercado da Comunidade (RMT) abaixo do preço que eles alcançam na venda, comprar manualmente e revender com lucro. A varredura manual (30M a 55M, 1.937 anúncios) mostrou que nível 300 a 411 sai pelo preço de nível 100 (ex.: Scizor Nv 411 por 37M), então existem distorções. A fase 1 só lê e calcula; compra e anúncio continuam no jogo, pela mão do usuário. Ela serve para provar se há lucro antes de pensar em qualquer automação de compra (fase 2, fora deste design).

## Objetivos

- Aba **Mercado** no painel do helper com um botão **Varrer** que pede ao jogo as páginas de anúncios de pokémon em ouro e as páginas de pokémon da Tabela de preços (vendas de todos os jogadores).
- Gravar anúncios e vendas no IndexedDB, inclusive os que passam pelo WebSocket enquanto o usuário navega no RMT (captura passiva).
- Estimar o **preço justo** de cada anúncio por vendas comparáveis, com anúncios comparáveis como reserva.
- Listar oportunidades com margem líquida acima de um mínimo configurável, mostrando de onde veio o preço e quantas amostras o sustentam.
- Medir, entre varreduras, quais anúncios sumiram e a que preço estavam (provável venda).

## Não objetivos

- Comprar, anunciar, mudar preço ou remover anúncio (fase 2, só com aprovação explícita).
- Gemas e itens: só pokémon em ouro.
- Leilão dos Banidos.
- Modelo de regressão de preço (fica para quando o histórico for grande).

## Antiobjetivos

- Mandar ao servidor qualquer mensagem que não seja um pedido de leitura igual ao que o próprio jogo manda.
- Sobrecarregar o servidor (seção 5 dos Termos): a varredura tem ritmo e teto de páginas.
- Persistir ou registrar em log nick de vendedor ou comprador.
- Mostrar oportunidade sem dizer em quantas amostras ela se apoia.

## Restrições

- Termos, seção 13: comissão de 15% na venda em ouro; diária de 100.000 Coins por dia de anúncio de pokémon (1 a 30 dias, à vista, sem devolução); retenção de 2 min antes da compra depois de anunciar ou mudar preço; só se anuncia pokémon com nível ≥ 50 e nota ≥ 3,5 (shiny, P5, lendário e mítico em qualquer nível).
- Margem líquida por unidade: `0,85 × preçoJusto − preçoAnúncio − 100.000 × diasAnunciado`.
- Limitador já existente no script da página: no máximo 1 mensagem de cada tipo por segundo e 90 por minuto.
- Padrão do projeto (CLAUDE.md global): camadas, TDD, sem comentários no código, logging estruturado sem dados sensíveis, Zod em toda entrada externa, CHANGELOG e semver (esta feature é a 0.22.0).
- As mudanças sem commit do bônus de XP (0.21.x → não lançado) devem ser commitadas antes de começar, por pedido do usuário.

## Protocolo do jogo (1.518.3)

Pedidos (cliente → servidor), os mesmos que `pedirLeiturasDoMercado` e `pedirHistoricoMercado` montam:

- `market.listar` com `{ tipo: 'pokemon', moeda, busca, ordem, criterios, elementos, tiposUnidos, categoria, soShiny, soP5, soMega, soLendario, soTmElemental, soTmAoe, semOutland, ...faixas, pagina, especieId }`.
- `market.historicoGlobal` com `{ pagina, seq, tipo: 'pokemon', moeda?, busca?, elemento?, soShiny?, soP5?, ordem? }`.

Respostas (servidor → cliente), todas `{ t: 'market', aba, ... }`:

- `aba: 'vitrine'` com `linhas` (anúncios: `id`, `ficha`, `preco`, `qtd`, `moeda`, `vendedor`, tipo), `pagina` e o total de páginas.
- `aba: 'historicoGlobal'` com `linhas` (vendas), `pagina`, `temMais` e `seq`.

Valores exatos de `moeda`, `ordem`, o campo do total de páginas, o tamanho da página e os campos de `ficha` e das linhas de venda **não estão confirmados**. O primeiro passo da implementação é capturar uma amostra real de cada mensagem na aba do jogo (grupo "pokehelper" do Chrome, sem fechar a aba) e gravá-la em `tests/fixtures/`, sem nicks reais (trocar por nomes fictícios).

## Abordagens consideradas

1. **Vendas reais com comparáveis, anúncios como reserva** — escolhida pelo usuário. Aproxima "quanto consigo vender" e mostra quando o dado é fraco.
2. **Só vendas reais** — mais confiável, mas espécies pouco vendidas ficam sem preço e somem oportunidades.
3. **Regressão sobre nível, nota, IV e qualidade** — pega relações finas, mas é difícil de auditar e instável com pouca amostra. Adiada.

Leitura dos dados, decidida pelo usuário: **pedidos por botão** (como o Atualizar do Top Catch) somados à captura passiva. Raspar o DOM foi descartado: o dado já chega completo pelo WebSocket.

## Preço justo

Grupo base de um anúncio (decidido pelo usuário: refino e IV pesam): mesma espécie e forma (Mega e formas regionais são grupos separados), mesmo shiny, mesmo P5, **mesmo refino** e **IV total a até ±15 pontos**.

Para cada anúncio, a escada de comparáveis dentro do grupo base, parando no primeiro degrau com pelo menos `amostrasMinimas` (padrão 3):

1. Vendas do grupo base, nível na mesma faixa e nota a até ±0,5.
2. Vendas do grupo base, nível na mesma faixa, nota a até ±1 e IV livre. O nível nunca é relaxado: no teste ao vivo, misturar faixas deu a um Tyranitar nível 100 o preço de vendas nos níveis 558 e 1441.
3. Anúncios em ouro do grupo base, nível na mesma faixa e nota a até ±0,5, excluindo o próprio anúncio. Entram só anúncios ativos: vistos na última varredura (ou depois dela, pela captura passiva) e sem `sumiuEm`, com o preço mais recente.

Faixas de nível: 50–99, 100–199, 200–299, 300–499, 500+. Vendas com mais de `diasVendas` (padrão 14) são ignoradas. O preço justo é a **mediana** do degrau. Cada resultado leva `fonte` (`vendas-estrito`, `vendas-especie`, `anuncios`), `amostras` e a mediana. Sem degrau válido, o anúncio fica sem preço e não vira oportunidade.

Se as linhas de venda não trouxerem nível, nota, refino ou IV, o critério que faltar sai do grupo base ou do degrau, e isso fica registrado no CHANGELOG e na aba (a fonte passa a dizer "vendas sem refino/IV", por exemplo).

## Oportunidade

Um anúncio é oportunidade quando:

- moeda ouro, tipo pokémon, `qtd` 1;
- não está em retenção (se o dado vier) e não é do próprio jogador;
- pode ser reanunciado pelas regras da seção 13;
- `margem = 0,85 × preçoJusto − preço − 100.000 × diasAnuncio` e `margem / preço ≥ margemMinimaPct`.

Configuração (preferências do helper em `chrome.storage.local`, com os padrões em `src/shared/preferenciasMercado.ts`, como as preferências de automação): `margemMinimaPct` (padrão 15), `diasAnuncio` (padrão 1), `amostrasMinimas` (3), `diasVendas` (14), `precoMin` e `precoMax` da varredura (opcionais), `paginasMax` por varredura (padrão 60).

## Varredura

- Botão **Varrer** na aba Mercado; botão **Parar** durante a varredura. Não precisa das automações ligadas (são comandos de leitura).
- `paginasMax` vale para cada fase separadamente. A faixa de preço vai no pedido se o servidor aceitar faixa de preço (conferir na amostra); senão, o filtro é no cliente e a fase de anúncios para ao passar de `precoMax`.
- Sequência: páginas de `market.historicoGlobal` com `tipo: 'pokemon'` e moeda ouro até `temMais` falso, vendas mais antigas que `diasVendas` ou `paginasMax`; depois páginas de `market.listar` em ouro por menor preço, dentro de `precoMin`/`precoMax`, até a última página ou `paginasMax`.
- Um pedido por vez: o próximo só sai depois da resposta da página anterior ou de um tempo limite (8 s), e nunca antes de 1,5 s do anterior. Tempo limite repetido 2 vezes encerra a varredura com aviso.
- Pausada na Torre Eterna e quando o WebSocket não está aberto.
- Cada resposta é casada com o pedido pela `aba` e pela `pagina`. Se chegar uma resposta `market` que não corresponde ao pedido em andamento (o usuário mexendo no RMT), ela é gravada como captura passiva, a varredura espera 3 s sem respostas avulsas e repete o pedido da página atual. A aba Mercado avisa para não usar o RMT durante a varredura.
- Barra de progresso com páginas lidas, anúncios e vendas novos.
- As respostas que o próprio jogo pede enquanto o usuário navega no RMT entram no banco do mesmo jeito.

## Histórico e "sumidos"

- Store `anuncios`: chave `id`; guarda a ficha normalizada, preço, `primeiraVez`, `ultimaVez` e `sumiuEm`. Retenção de 30 dias.
- Store `vendas`: chave derivada do conteúdo da linha (id da venda se existir; senão espécie + preço + instante), índice por espécie e por instante. Retenção de 60 dias.
- Sumidos: ao fim da fase de anúncios, seja por última página ou por `paginasMax`, vale o maior preço efetivamente lido (`tetoLido`). Anúncios ativos com preço ≤ `tetoLido` e dentro da faixa da varredura que não apareceram nesta varredura recebem `sumiuEm`. Anúncios acima de `tetoLido` não são julgados. Como novos anúncios empurram os outros entre páginas, um anúncio só é marcado como sumido se também faltar numa segunda varredura seguida (dois sumiços consecutivos); o instante é o da primeira falta. A aba mostra os sumidos recentes com o preço, como sinal de liquidez.
- Banco sobe para a versão 2 com migração que só cria as stores novas.

## Arquitetura

- `src/shared/protocolo.ts`: `'market'` em `TIPOS_CAPTURADOS`.
- `src/shared/comandos.ts`: `esquemaMarketListar` e `esquemaMarketHistoricoGlobal` (strict, com `tipo` fixo em `'pokemon'`), na união, em `TIPOS_COMANDO` e em `COMANDOS_DE_LEITURA`. Validados de novo no script da página como os demais.
- `src/domain/mercado.ts`: esquemas Zod tolerantes de anúncio e venda e a normalização para `AnuncioMercado` e `VendaMercado` (espécie, nível, nota, IV total, qualidade, shiny, P5, refino, preço, moeda, instante). Sem nick.
- `src/analysis/precoJusto.ts`: escada de comparáveis e mediana (função pura).
- `src/analysis/oportunidadesMercado.ts`: elegibilidade, margem e ordenação por margem absoluta (função pura).
- `src/persistence/repositorioMercado.ts`: stores `anuncios` e `vendas`, retenção e marcação de sumidos.
- `src/content/servicoMercado.ts`: recebe as mensagens `market`, grava, orquestra a varredura pelo `Emissor` e expõe o estado para a UI.
- `src/ui/AbaMercado.tsx`: configuração, Varrer/Parar com progresso, tabela de oportunidades (espécie, nível, nota, IV, preço, preço justo, fonte e amostras, margem em ouro e %) e lista de sumidos.
- Logs: início e fim de varredura, páginas, tempos limite e erros, com contagens; nunca nicks.

## Critérios de aceite

1. Com automações desligadas, clicar em Varrer envia só `market.historicoGlobal` e `market.listar`, nunca mais de um por 1,5 s, e cada envio aparece no registro de comandos.
2. O script da página recusa qualquer outra forma dessas mensagens (campos extras, `tipo` diferente de `pokemon`).
3. Anúncios e vendas da amostra real são lidos, normalizados e gravados; navegar no RMT sem clicar em Varrer também grava.
4. O preço justo segue a escada; os testes cobrem cada degrau, o mínimo de amostras e o descarte de vendas antigas.
5. A margem bate com `0,85 × justo − preço − 100.000 × dias` e respeita a margem mínima.
6. Nenhum nick é persistido nem registrado em log (teste).
7. Na aba do jogo, uma varredura real termina, lista oportunidades com fonte e amostras, e uma segunda varredura marca sumidos.
8. Testes, `tsc`, `eslint src tests scripts` e `prettier --check` passam; README (conformidade e uso), `docs/protocolo.md`, `docs/arquitetura.md` e CHANGELOG atualizados.

## Riscos

- Campos das mensagens diferentes do esperado: mitigado pela amostra real no primeiro passo e por esquemas tolerantes.
- Vendas sem nível ou nota reduzem a precisão: a aba mostra a fonte e as amostras.
- Preço justo por mediana pode ser puxado por poucas vendas fora da curva: o mínimo de amostras e a exibição das amostras deixam isso visível.
- Mudanças no protocolo do jogo quebram a leitura sem aviso: falhas de esquema são contadas e registradas em log.

## Deixado para o construtor

- Tamanho de página, nomes exatos de campos e valores de `moeda`/`ordem`, a partir da amostra.
- Layout fino da aba, seguindo os padrões das outras abas.
- Como derivar a chave de venda quando não houver id.
