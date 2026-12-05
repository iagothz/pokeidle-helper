# Changelog

Todas as mudanças relevantes deste projeto ficam registradas aqui.
O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto usa [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- Aba **Mercado** (só leitura): o botão **Varrer** lê os anúncios em ouro do Mercado da Comunidade e a Tabela de preços de cada espécie anunciada, guarda tudo no banco local (sem nicks) e lista as oportunidades de revenda com preço justo, fonte, amostras e margem líquida (comissão de 15% e diária de anúncio), além dos anúncios que sumiram. A varredura faz um pedido por vez, a cada 1,5 s no mínimo, com teto de páginas, e pausa na Torre Eterna. Navegar no RMT do jogo também alimenta o banco. A ficha do anúncio não diz se o pokémon é lendário ou mítico, então esses seguem a regra comum de reanúncio (nível ≥ 50 e nota ≥ 3,5).
- Automação **Arremessar sem parar**: clica sem parar nos pokémons da janela "Proximidade para capturar" do jogo, em qualquer espécie e sem limite de tentativas, um clique a cada 1,1 s, revezando entre os caídos. Funciona com ou sem VIP e não liga o "Lançar sem Parar".
- Captura nos caídos no modo economia: o helper monta a lista de caídos pelo aviso de derrota do servidor e envia o arremesso direto (`ball.throw`), sem depender da janela "Proximidade para capturar". Vale para a captura de espécies fora da pokédex sem VIP e para o "Arremessar sem parar". A nova opção **Bola dos caídos** escolhe a bola; no padrão usa a mais barata que você tiver.
- Banco local na versão 2, com as stores do Mercado; sessões e logs são preservados na migração. Se outra aba do jogo ainda estiver com a versão anterior do helper aberta, o painel avisa para recarregá-la em vez de travar.

### Corrigido

- Mercado: preço máximo acima de 15 dígitos fica no teto que o jogo aceita, em vez de encerrar a varredura; o formulário mostra o valor já limitado e ganhou "Amostras mínimas" e "Dias de vendas".
- Mercado: o progresso conta só vendas novas; o pedido da Tabela de preços usa um `seq` longe do que o jogo usa, para não misturar com a tabela aberta à mão; quando a busca traz outras espécies ("Mew" → Mewtwo), pede até 3 páginas da mesma espécie.
- Mercado: revendas do mesmo pokémon contam como uma amostra só; sem o nick do jogador a aba espera em vez de gravar anúncios (que poderiam ser seus); anúncio visto no RMT durante a varredura não ganha falta; respostas avulsas seguidas recalculam a tabela no máximo a cada 2 s.
- Backup: a chave em Opções agora diz "Baixar backup automaticamente (a cada 5 min e ao fechar cada sessão)". O rótulo antigo falava só no fim da sessão e escondia que ela também desliga o backup de 5 em 5 minutos, o que pede um download a cada vez no PokeIdle Deck.
- Backup: cada conta grava em `Downloads\pokeidle-helper\<nick>\`. Antes todas usavam o mesmo arquivo, e uma conta (ou o PokeIdle Deck) sobrescrevia as partes do backup da outra.

- Bônus de XP: a extensão calculava o XP só com VIP, boosts da loja, guild e evento, e ignorava o Boost dos Atrasados, o Boost do Sacrifício, os bônus da Twitch e da Kick e a Raid. Agora usa o bônus que o próprio servidor manda (o mesmo do selo "Bônus de XP" do jogo), com o vencimento de cada parte. A conta local fica só para quando o servidor não manda o bônus e também passou a contar os Atrasados.
- Boost dos Atrasados (jogo 1.511): o ×500 vale até o nível 3.000 e dali até o alvo vale ×10. O tempo até a meta do treinador segue esses degraus e para de contar o boost ao chegar no alvo.
- Nomes de itens renomeados no jogo: Bronze Boss Token agora é Boss Token, e Shiny Lure agora é Shiny Boost.

## [0.21.2] - 2026-12-02

### Corrigido

- Torre Eterna (jogo 1.510): sair do andar encerra a subida e queima os Boss Tokens. Enquanto você estiver na Torre, a automação não viaja (rotação, caça do Top Catch, farm de item e o botão Ir agora), não repõe itens (poção e revive não funcionam lá dentro) e não troca o ativo (a equipe fica travada). A bola automática continua, porque os pokémon comuns do andar se capturam como na hunt.
- Shield do Novato: o jogo (1.503) passou a valer o escudo até a mediana do servidor (o nível do meio dos veteranos ativos), não mais até o nível do Boost dos Atrasados. A simulação agora usa a mediana para decidir se os selvagens do tipo do dia ficam 2× mais fortes contra você.

## [0.21.1] - 2026-11-30

### Corrigido

- A sugestão de hunt usava o histórico como se o pokémon das sessões antigas ainda estivesse caçando: com o Milotic ativo, as horas medidas com o Charizard eram projetadas para o Charizard e pesavam cerca de 60% na recomendação. Agora cada sessão é refeita para o pokémon ativo (o que ele mataria por hora naquela hunt, nas mesmas condições medidas). O Histórico continua mostrando a projeção de cada sessão para o próprio pokémon dela.

## [0.21.0] - 2026-11-30

### Adicionado

- **Aba Top Catch** (menu Mais): espécies capturadas com bola na semana, próximo marco e prêmio, tempo até a virada de domingo 00:00 (Brasília) e a sua posição no placar, com o corte do Top 100 e quantas espécies faltam para entrar. O botão **Atualizar** busca o ranking no jogo.
- **Onde pegar:** as hunts liberadas pelo seu nível, da de menor nível para a maior, com as espécies que você ainda não pegou nesta semana. Uma espécie que aparece em várias hunts só entra uma vez.
- **Caçar espécies novas** (automação): vai para a primeira hunt da lista, fica até capturar a espécie e segue para a próxima. Se passar do tempo-limite sem captura (padrão de 20 min; 0 desliga o limite) ou não conseguir chegar à hunt em duas tentativas, pula para a próxima; também dá para pular à mão. Enquanto houver espécie a pegar, a rotação de hunts e o farm de item ficam pausados; ligar a caça desliga o farm. Se a bola automática estiver desligada, liga o "Lançar sem Parar" do jogo. Precisa de VIP.
- **Shinies vistos:** as sessões gravadas em que apareceu shiny, com a hunt, o horário, as bolas arremessadas e se escapou, mais as espécies com shiny visto e nunca capturado, tiradas da sua Pokedex.
- **Time por elementos** (aba Time): para cada elemento do jogo, o seu pokémon mais forte com golpe super efetivo contra ele (contando o TM elemental), procurando na equipe, no depot e na coleção; um time sugerido de 5 que soma a força do melhor membro contra cada elemento (força = fator de nível da fórmula de dano × o maior entre Atk e SpAtk, então um pokémon forte cobrindo menos elementos vence um fraco cobrindo mais); e, para os elementos sem cobertura, espécies das hunts liberadas que vale capturar. Dá para considerar só pokémon a partir de um nível.
- **Selo de shiny no Histórico:** "✨ shiny capturado" (verde) ou "✨ shiny avistado" (amarelo, apareceu e escapou) na linha da sessão.
- **Detalhes da sessão no Histórico:** clique numa sessão para ver os totais e o por hora de XP, gold, gasto e lucro, além de abates, capturas, fugas, desmaios, shiny, combate, ativo, dia sazonal, bike, bônus, consumo, drops e os pokémon que apareceram.
- **Aba Bestiário** (menu Mais), para o Bestiário que o jogo lançou na 1.498: o bônus de dano de cada elemento e quantas espécies dele já têm bônus, e as espécies mais perto do próximo degrau (25 mil, 50 mil e 100 mil abates), com quanto falta, o ritmo de abates por hora na hunt onde você mais abate cada uma (pelas sessões gravadas) e o tempo estimado. Dá para filtrar por elemento. Os abates vêm da Pokédex.

### Corrigido

- A faixa de resumo dizia "Melhor hunt Spinarak +218,6 mil%" enquanto a caça do Top Catch rodava numa hunt nv 1. Agora, durante a caça, ela mostra "Top Catch · caçando X", e ganhos de 10 vezes ou mais aparecem como multiplicador (×2.187).
- As formas regionais (Alolan, Galarian, Hisuian etc., do `creatures-formas.json` do jogo) não estavam no catálogo da extensão, por isso ficavam sem tipagem e stats no time por elementos, no cálculo de dano e na contagem do Bestiário. Agora o catálogo carrega esse arquivo.

### Técnico

- A captura passa a repassar as mensagens `topCatch` e `ranking` do jogo. O helper pode pedir ao jogo a lista da semana (`topcatch.pedir`) e o ranking de capturas (`ranking.pedir`), os mesmos pedidos que o jogo faz ao abrir o Top Catch. São só leituras, por isso valem mesmo com as automações desligadas.

## [0.20.2] - 2026-11-28

### Corrigido

- A rotação trocava de hunt só pelo desempate de lucro, mesmo com a atual entre as melhores: saiu da Spinarak (35,9 mi/h medidos) para a Pineco, cuja estimativa (35,3 mi) vinha de sessões antigas e na prática rendeu 32,6 mi/h. Agora, se a hunt atual está no empate (até a margem), ela fica; e hunts com confiança baixa só viram destino se não houver alternativa medida, exceto quando o nível acabou de liberar uma hunt nova.
- No empate, o card da aba Hunts dizia "Não vale trocar: X rende só +3%". Agora diz "Você está numa das melhores hunts: empate com X (+3%)" e mostra os valores da hunt atual.

## [0.20.1] - 2026-11-28

### Corrigido

- A estimativa de uma hunt era dominada por sessões longas e antigas: 8h48 de Sunkern num dia FIRE, com o pokémon mais fraco, pesavam mais que as sessões de hoje e inflavam a recomendação em uns 12%. Agora, dentro da projeção, cada sessão pesa `tempo × ½^(idade ÷ 6h)`, então as sessões recentes mandam. O tempo medido total continua decidindo quanto a projeção pesa contra a simulação, porque mesmo uma sessão antiga mostra o quanto a simulação erra naquela hunt.
- O lucro simulado usava o consumo médio das outras hunts: a Scizor nv 470 aparecia com +510 mil/h quando o real era −319 mil/h (126 Hyper Potions em 7 min). Agora, se a hunt tem sessões medidas, o custo de consumíveis por abate vem dela.

## [0.20.0] - 2026-11-28

O helper passa a dizer onde farmar, em vez de deixar a decisão com você.

### Adicionado

- **Recomendação de hunt** no topo da aba Hunts: "Vá para X: ~36 mi XP/h, +9% sobre a sua hunt atual", com o motivo (golpes por abate, horas medidas, se o histórico e a simulação concordam), a confiança e o botão **Ir agora**. Se você já está na melhor hunt, ou se a diferença é menor que a margem da rotação, o card diz isso.
- **Estimativa única por hunt:** junta a simulação de agora com a projeção do seu histórico, pesando pelo tempo medido (projeção com peso `tempo ÷ (tempo + 2h)`), e mostra a confiança (alta, média ou baixa). A rotação automática usa a mesma estimativa.
- **Faixa de resumo** fixa abaixo do cabeçalho, em todas as abas e com o painel minimizado: XP/h, lucro/h, autonomia, tempo até a meta do treinador e a hunt recomendada quando vale trocar. Clicar nela abre a aba Sessão.
- **Card "Meta do treinador"** na aba Sessão, com o nível-alvo editável ali mesmo (o mesmo da aba Progresso).

### Alterado

- Aba Hunts: cada hunt ocupa duas linhas, com o valor, a diferença para a sua hunt atual e a confiança; as fontes (simulado, medido, projeção) aparecem ao passar o mouse no valor. O seletor de base, a caixa de bônus e as explicações ficam em **Avançado**, recolhido.
- Aba Sessão: os quatro cards principais ficam no topo e o resto (métricas, tempo, consumíveis, autonomia por item, drops) vai para **Detalhes da sessão**, recolhível. O estado fica salvo.
- Navegação: Sessão, Hunts, Progresso e Time ficam visíveis; Economia, Drops, Histórico, Automação e Opções vão para o menu **Mais ▾**.
- Drops: na visão por item, as hunts da Outland viram um grupo que abre, com a melhor delas no resumo; as hunts liberadas aparecem primeiro.

## [0.19.0] - 2026-11-28

### Conferido

- Jogo na versão 1.496.0: o `app.js` mudou só no PvP e num aviso de Twitch/Kick, e os módulos `shared/` que o helper usa estão iguais, exceto `golpes-planilhas.mjs`. Nesse arquivo o formato continua o mesmo (1.129 espécies, 12.098 golpes) e só mudaram os golpes de 28 espécies; o helper já baixa a tabela do jogo ao carregar. `VERSAO_JOGO_VALIDADA` passa para 1.496.0.

### Adicionado

- **Projeção do histórico:** para cada sessão medida, estima o que ela renderia hoje: `medido × simulação(pokémon de hoje, dia de hoje) ÷ simulação(pokémon da época, dia da época)`. O medido carrega o seu ritmo real (andar, ondas, poções) e a razão desconta o quanto você ficou mais forte ou o bônus do dia que tinha. Fica num cálculo à parte, sem mexer na simulação nem na calibração.
  - Cada sessão passa a gravar a ficha de combate do pokémon (stats, IVs, qualidade, refino, HP, TMs). Sessões antigas usam a ficha reconstruída a partir do pokémon de hoje no nível da época, com o refino e os TMs de hoje (marcadas como "reconstruída").
  - Histórico: cada sessão mostra "hoje ~X (nv 207 → 468)" em XP cru.
  - Hunts: seletor **Base** com "Simulação de agora", "Medido (histórico)" e "Projeção do histórico". As outras referências aparecem embaixo de cada hunt.
- No dia sazonal de um tipo que algum pokémon seu tem (time ou coleção, liberado pelo nível do treinador), a aba Sessão avisa que ele causa dano ×2 e recebe ¼ do dano, mostra a melhor hunt dele hoje com o XP/h e compara com a melhor do seu ativo. O botão "Ver na aba Time" abre a simulação dele.

### Alterado

- A aba Hunts usa a **simulação de agora** em todas as hunts, inclusive nas que você já caçou: nível e força atuais do ativo, dia sazonal e Shield do Novato. O que você mediu aparece embaixo como referência ("medido: X em 2h 10min") e continua calibrando o simulador, já que cada sessão é simulada no nível e no dia em que foi caçada. Assim, sessões de quando você era mais fraco ou tinha o bônus do dia não distorcem a comparação de agora. A rotação automática segue essa mesma ordem.
- A aba Hunts mostra valores **crus** por padrão: sem VIP, boosts, guild e eventos, e sem o efeito do dia sazonal nas hunts simuladas, para que os bônus não distorçam a comparação entre hunts. A caixa **"simular com bônus ativos atualmente"** aplica os bônus de agora. A rotação automática continua usando os bônus de agora.
- Cada sessão grava os bônus ativos (multiplicadores de XP, bônus de loot e a lista de bônus) e se divide quando eles mudam, como já fazia com o dia sazonal e a bike. Nas linhas reais, o XP cru é o XP medido dividido pelos bônus da sessão, então entra o que o jogo paga de verdade por abate. Sessões antigas, sem bônus gravados, usam a fórmula do XP base.
- O Histórico mostra os bônus de cada sessão, o XP cru e o ícone do dia sazonal.

### Corrigido

- O bônus de XP dos eventos do jogo (por exemplo "EVENTO! +10% XP") era ignorado: só o +% de farm entrava. Agora entra em todas as estimativas de XP (ranking, Progresso, metas) até o evento terminar e aparece na lista de bônus ativos.

## [0.18.0] - 2026-11-28

### Alterado

- O aviso de versão do jogo diferente da conferida saiu do topo do painel e fica só em **Opções → Versão do jogo**. O registro no log continua.

### Adicionado

- Aba **Drops** com o mapa de drops do jogo:
  - **por item:** em quais hunts e bosses cai, chance por abate, quantos abates leva em média para cair um e quanto rende por hora na sua conta;
  - **por hunt:** tudo o que cai nela, por abate e por hora.
  - Fontes: loot de cada espécie ponderado pelos pontos da hunt (média de mínimo e máximo), exclusivos da Outland (Bronze Boss Token e fragmentos de chave, shiny stone e bike, osso de sacrifício) com o multiplicador do tier, fragmento de ovo shiny pelos degraus de nível e drops dos bosses, inclusive os que mudam com o prêmio do dia.
- Seletor de tier da Outland: "meu maior liberado", que acompanha o nível do treinador, ou qualquer tier de 1 a 40 para simular. A escolha fica salva.
- **Farmar item** (aba Drops, precisa das automações ligadas): vai para a hunt liberada com mais unidades por hora do item e, na Outland, ajusta o tier com o comando novo `outland.tier`. Reavalia no intervalo da rotação, que fica pausada enquanto isso. Não entra em boss sozinho.

### Corrigido

- O filtro da aba Hunts usava o nível do pokémon ativo, que o jogo atualiza com atraso. Agora usa o nível do treinador, que é o que libera as hunts no jogo ("só as liberadas").

## [0.17.0] - 2026-11-28

### Adicionado

- Casas (XP Share) e Exp. Share segurado entram nos cálculos:
  - o ranking em XP/h mostra também o XP do **time**, que é o XP do ativo somado ao que vai para os postos das casas em uso (comum 25%, incomum 40%, rara 75%, mítica e lendária 100%, no máximo 5 casas) e para quem segura o Exp. Share (5%); a ordem continua pelo XP do ativo;
  - a aba Progresso lista quem recebe XP Share, com XP/h e tempo até o próximo nível.
  - O XP Share é tratado como XP extra, que não sai do ativo; o desconto é calculado no servidor e não foi confirmado.
- Bike equipada entra nos cálculos: cada sessão grava a bike (e se divide quando você troca), a calibração converte o deslocamento medido para a bike atual (comum 2×, incomum 2,2×, rara 2,6×, mítica 3×, lendária 3,5× mais rápida no passo) e as linhas "real" do ranking reescalam só o tempo de deslocamento. Sessões antigas, sem a bike registrada, contam como feitas com a bike atual.
- A aba Sessão mostra a bike e os postos de XP Share ativos.
- Ranking em XP/h mostra o XP **cru** de cada hunt: a simulação do ativo sem VIP, boosts, guild, evento e sem o efeito do dia sazonal, no seu ritmo calibrado, para comparar hunts em qualquer dia.
- Ícones de tipo do jogo no lugar do nome em "medido em dia" (aba Hunts) e no dia sazonal (aba Sessão).

## [0.16.0] - 2026-11-28

### Adicionado

- Aviso no topo do painel quando o dia sazonal muda em relação ao dia anterior, dizendo se o pokémon ativo perdeu ou ganhou o bônus do dia (dano ×2 e dano recebido ÷4). Fica até você clicar em "Entendi", e a bolinha do botão PH acende enquanto isso.
- A aba Sessão mostra o tipo do dia sazonal e quanto falta para trocar.
- Rotação de hunts configurável: além de trocar quando o nível libera uma hunt nova, reavalia a cada N minutos (padrão 15; 0 desliga) e vai para a melhor liberada. Hunts a até X% da melhor (padrão 5%) contam como empate e vence a de maior lucro/h (ou maior XP/h quando o critério é lucro). Não reavalia durante uma viagem, e o relógio recomeça quando a hunt muda.

### Corrigido

- As linhas "real" do ranking repetiam o XP/h medido com os bônus da época: uma hunt caçada com boost continuava aparecendo com o XP/h do boost depois que ele vencia. Agora o XP/h usa os abates/h medidos × XP base da hunt × bônus de agora.
- A autonomia olhava cada poção e cada revive separadamente: com 0 Ultimate Potions e 10 mil Hyper Potions, dava 0 s. Agora soma o estoque de todas as poções e de todos os revives que o auto do jogo pode usar (a lista configurada no auto ou, sem lista, todos os itens da categoria) e mostra as linhas "Poções somadas" e "Revives somados". A soma conta unidades, sem pesar quanto cada poção cura.
- As linhas "real" usam só as sessões do dia sazonal atual quando elas somam a amostra mínima; senão usam todas e indicam "medido em dia X".

## [0.15.0] - 2026-11-27

### Adicionado

- Aba **Automação**, com chave geral desligada por padrão e uma chave por automação:
  - viagem com nova tentativa a cada 1 s ao clicar numa hunt da aba Hunts (para ao chegar, em 60 s, na troca manual ou ao cancelar);
  - captura de espécies fora da pokédex: com VIP liga o "lançar até capturar" do jogo; sem VIP, arremessa bola pelo painel de caídos;
  - reposição de balls, poções e revives (mínimo 200, alvo 1000, reserva de gold opcional, uma compra por item a cada 30 s);
  - troca do ativo pelo melhor da hunt ao chegar;
  - rotação de hunts quando o nível do treinador libera uma nova (por lucro/h, XP/h ou maior nível).
- Canal de comandos do content script para o script da página, com lista branca (`hunt.select`, `auto.set`, `shop.buy`, `team.active`), validação Zod dos dois lados e limite de 1 msg/s por tipo e 90/min.
- Estado do jogador com pokédex (espécies capturadas), automações nativas e VIP.

### Alterado

- O selo do painel mostra "automação ligada" quando a chave geral está ativa; a descrição da extensão deixa de dizer "somente leitura".

### Documentação

- `docs/plano-automacoes.md`: plano, critérios de aceite e riscos das automações.
- `docs/mensagens-cliente.md`: mapa dos 240 tipos de mensagem que o cliente do jogo (v1.495.6) envia pelo WebSocket, com campos e função de origem.

## [0.14.0] - 2026-11-27

### Adicionado

- O painel lembra os filtros entre uma visita e outra: ordenação e "até o nível do ativo" em Hunts, pokémon e critério do simulador em Time, hunt filtrada em Histórico e os níveis-alvo das metas em Progresso. Ficam junto das outras preferências do painel no armazenamento da extensão.

### Corrigido

- Teste da curva com boost dependia do relógio real e falhava de vez em quando; agora usa um relógio fixo.

## [0.13.1] - 2026-11-27

### Corrigido

- O backup automático grava em silêncio: a barra de downloads do navegador fica escondida enquanto o arquivo é gravado e o download sai do histórico logo depois (o arquivo continua em Downloads). Pede a permissão `downloads.ui`, que o Chrome dá a partir da versão 115; nas anteriores o comportamento continua o de antes.

## [0.13.0] - 2026-11-27

### Corrigido

- As projeções de nível acompanham os bônus de XP ativos. A curva da hunt usava o XP por abate do último trecho, com o bônus que estava ativo naquela época; agora usa o XP base da hunt vezes os bônus de cada momento, separados para treinador e pokémon.
- Os tempos até o nível (metas, progressão por nível, evolução, pokémons travados e o próximo nível da sessão) contam o vencimento de cada bônus: o XP/h cai quando o VIP, um boost da loja ou o boost da guild acaba.
- O XP/h do treinador e do ativo na aba Progresso é o ritmo de abates da sessão (ou o simulado) com os bônus de agora, e não mais a média da sessão, que misturava os períodos com e sem boost.
- O ranking e a análise do time são recalculados quando um bônus vence.

### Adicionado

- Aba Progresso: linha com os bônus ativos e quanto falta para cada um vencer.

## [0.12.0] - 2026-11-27

### Adicionado

- Aba Economia: "Chance real de captura nesta hunt", por bola, com a chance da fórmula, a medida nas suas sessões (com faixa de 95%) e a usada nas contas, que combina as duas e converge para a medida conforme a amostra cresce. Um fator global (capturas observadas ÷ esperadas pela fórmula em todas as hunts) corrige a fórmula onde ainda não há medida.
- Aba Progresso: as metas de nível do treinador e do ativo usam a curva da hunt atual quando ela existe, com o XP/h mudando a cada nível do ativo e o ativo subindo junto com o treinador até treinador + 5.
- Botões para aumentar e diminuir o painel (quatro tamanhos), salvos nas preferências.
- `scripts/exportar-powerbi.mjs`: exporta o backup para CSVs em esquema estrela (sessões, trechos, abates, consumo, drops e dimensões de hunt, bola, item e tempo) para análise no Power BI; guia com relacionamentos, medidas DAX e páginas sugeridas em `docs/powerbi.md`.

### Alterado

- O autocatch usa a chance de captura calibrada para estimar bolas por captura.

## [0.11.0] - 2026-11-27

### Adicionado

- Aba Economia: "Vale ligar o autocatch e vender?", com gold líquido por hora (vendas − bolas − gold dos abates perdidos) e a variação de XP/h. Usa bolas por captura e por abate medidas nas suas sessões da hunt (ou a fórmula do jogo até juntar 3 capturas), o gold médio da Auto Venda do Depot e o atraso por abate dos trechos com bola contra o ciclo sem bola do ativo. Diz o que ainda falta medir.
- Cada captura na linha do tempo de consumo guarda espécie (`sp`), nível (`lv`), qualidade (`q`) e o gold da venda automática (`v`).

## [0.10.0] - 2026-11-27

### Adicionado

- Aba Progresso: "Progressão por nível" do ativo na hunt atual, ajustada pelos trechos de todas as sessões do mesmo pokémon, hunt e dia sazonal. Mostra golpes por abate, abates/h e XP/h de agora, a fração do teto da hunt (1 golpe por abate) e, para os próximos níveis, golpes, XP/h, gold/h e tempo até chegar, parando no limite de treinador + 5.
- `curvaNivel` no "Resumo da sessão" com os coeficientes do ajuste e o teto de abates/h.

### Corrigido

- Aba Time: "Melhores hunts" indicava hunts acima do nível do treinador; agora só lista hunts que você pode entrar.

## [0.9.0] - 2026-11-26

### Adicionado

- Coleta detalhada na sessão (formato v5): `trechos` por nível do pokémon (abates, golpes, dano, XP, gold, fases e tempo de cada nível), `abatesDetalhe` com golpes, dano, duração da luta, XP e ouro de cada abate, e `consumo` com horário de cada poção, revive, bola, captura e desmaio.
- Log "Nível do pokémon mudou" com o resumo do nível que terminou, e `porNivel` no "Resumo da sessão".
- Backup automático em arquivo a cada 5 min enquanto houver sessão aberta, para não perder uma madrugada se o navegador fechar.

### Alterado

- Quando o dia sazonal muda com a sessão aberta, a sessão é encerrada e outra começa na mesma hunt, para que nenhuma sessão misture dois dias na calibração.

## [0.8.3] - 2026-11-26

### Alterado

- Sessão ao vivo: o tempo desde o último evento de combate (até a pausa máxima) entra no tempo ativo e na fase em andamento a cada segundo, então XP/h, gold/h e "Onde vai o tempo" caem em tempo real enquanto o pokémon anda ou espera onda.

### Corrigido

- A sessão guardava só o nível do pokémon no início; agora guarda também o nível final (`levelFinal`), e a calibração e o "Resumo da sessão" simulam no nível médio.

## [0.8.2] - 2026-11-26

### Corrigido

- Calibração: cada sessão passa a ser simulada com o dia sazonal em que foi caçada (tipo do dia e Shield do Novato gravados na sessão). Antes, todas eram simuladas com o dia atual, e o fator de dano ficava ~2× errado quando o tipo do dia mudava.
- Sessões antigas sem esse registro só entram na calibração se forem do dia atual; ao saber o dia, o helper grava o tipo de hoje nas sessões salvas de hoje para não perdê-las quando o dia virar.

## [0.8.1] - 2026-11-26

### Corrigido

- Calibração: o deslocamento por abate era diluído pelos abates de sessões antigas, sem fases medidas (2,65 s viravam ~0,86 s). Agora só entram as sessões que mediram fases. Conferido com sessões reais: Sunkern 737/h calibrado contra 737–764/h real.

## [0.8.0] - 2026-11-26

### Adicionado

- Backup automático em arquivo: ao fechar cada sessão, todas as sessões são gravadas em `Downloadspokeidle-helperpokeidle-helper-backup.json` (sobrescreve; acima de ~1,4 MB divide em `-parte-N.json`). Interruptor e botão "Fazer backup agora" em Opções.
- Importar backup (um ou vários arquivos, inclusive a exportação manual): valida cada sessão, descarta as inválidas e mescla sem duplicar, mantendo a versão mais completa.
- Service worker (`background.js`) que grava os arquivos com `chrome.downloads`; aceita só mensagens da própria extensão e usa nomes de arquivo fixos.

### Alterado

- Histórico mostra todas as sessões em páginas de 50 ("Mostrar mais").
- Nova permissão: `downloads`.

## [0.7.0] - 2026-11-26

### Adicionado

- Medidor de fases pelos horários dos eventos de batalha: **lutando** (seu ataque até a morte do mob), **andando** (morte ou spawn até o próximo ataque seu) e **esperando onda** (campo vazio até o próximo spawn). Aparece na Sessão como "Onde vai o tempo".
- Golpes dados e dano causado pelo seu pokémon na sessão (golpes reais por abate).
- Calibração por componente: o dano do simulador é ajustado pela razão golpes simulados ÷ reais, e os 2,6 s fixos de deslocamento e de onda são trocados pelos medidos; o que sobra vira o ajuste final (agora entre ×0,05 e ×20).
- Dia sazonal no simulador (`diaSazonal.tipo`): pokémon do tipo do dia bate ×2 e apanha ÷4; selvagens do tipo idem, exceto com o Shield do Novato (`level < loja.alvoAtrasados`).
- Logs: "Dados de combate do ativo" uma vez por pokémon e "Resumo da sessão" ao fechar cada sessão, com taxas, fases, golpes, previsão do simulador, calibração, dia sazonal e bônus.

### Corrigido

- A fase em andamento (por exemplo a espera da última onda) passa a contar até o fim da sessão.

## [0.6.0] - 2026-11-26

### Alterado

- Visual novo com **escala contínua de cor**: cada número tem uma nota de 0 a 1 que vai do vermelho (0) ao branco (0,5) e ao verde (1). Os limites aprovados (ex.: autonomia de 15 min e 1 h, golpes por abate 3 e 15) são os pontos de 1/3 e 2/3 da rampa. Regras em `src/ui/tons.ts` (testadas).
- Cores dinâmicas na hunt atual: XP/h, lucro, gold e abates comparados com as outras hunts liberadas pelo nível do treinador (a nota é o percentil entre elas) e ajustados pela sua média histórica na mesma hunt (até ±1/3 da escala, proporcional à diferença; ±10% já dá o deslocamento cheio). O motivo aparece embaixo do número.
- Placar no topo da Sessão (Lucro/h, XP/h, Autonomia), barras proporcionais no ranking e no Time, bolinha de estado no botão PH.
- Números e tempos curtos ("11,5 mil", "21s", "16min", "6d 03h"); o valor exato fica no tooltip.

## [0.5.0] - 2026-11-26

### Adicionado

- Simulador de combate com as fórmulas do jogo: stats (IV, qualidade, potência, shiny, refino ou stats prontos do servidor), dano, efetividade ampliada na hunt, HP dos selvagens, recargas por poder e speed, intervalo global, Investida, Z-Move e TM de área. Estima golpes, segundos por abate, abates/h, XP/h e gold/h do seu pokémon em cada hunt.
- Calibração da simulação pelas sessões reais (cada sessão passa a registrar o pokémon ativo).
- Ranking: hunts não visitadas com selo `simulado`, segundos e golpes por abate.
- Aba **Time**: o time na hunt atual e as melhores hunts simuladas por pokémon. A sugestão do melhor pokémon vem da simulação.
- Aba **Progresso**: meta de nível com tempo estimado (curva de XP do jogo), evolução do ativo, pokémons travados pelo nível do treinador, custo de refino.
- Aba **Economia**: chance de captura por bola e espécie, bolas e gold por captura, melhor bola, shiny por arremessos, pedras/h e ovo shiny.
- Lucro real/h somando as capturas vendidas automaticamente (`vendidoAuto`), que o painel do jogo não soma.
- Golpes reais das espécies: `creatures-audit-overrides.json` e `golpes-planilhas.mjs` (lido como texto), mais os golpes 600 das formas finais.
- Diagnóstico em Opções dos dados de combate do ativo.

### Alterado

- Drops especiais mostram a frequência ("1 a cada N abates") em vez do valor NPC.
- Sessões em `schemaVersion` 3 com `vendasAuto` e `pokemon`.

### Corrigido

- O valor NPC dos drops era enganoso: desde 15/10/2026 o loot não vira gold e o NPC não compra tokens e fragmentos.
- Parser de golpes: uma tabela vazia engolia a seguinte (achado em teste).

## [0.4.0] - 2026-11-26

### Adicionado

- Aba **Histórico**: últimas 50 sessões salvas (hunt, data, duração, XP/h, lucro/h, desmaios), com filtro por hunt e resumo do filtro.
- Previsão do **próximo nível** do treinador e do pokémon ativo (progresso, XP restante e tempo no ritmo da sessão), com os campos `xp`, `xpNivel` e `xpProximo` do estado.
- Sessão conta desmaios do seu pokémon (`morte` com `quem: 'jogador'`), XP perdido (`xpPerdido`) e fugas (`fugiu`), com a taxa de captura.
- Painel arrastável pelo cabeçalho e minimizável; posição, estado minimizado e última aba ficam salvos em `chrome.storage.local` (`pokeidleHelper.ui`), validados ao carregar.

### Alterado

- Sessões salvas passam para `schemaVersion` 3; as anteriores são completadas ao carregar.

## [0.3.0] - 2026-11-26

### Adicionado

- Alerta com o dano real recebido: fração de golpes super efetivos (`ef >= 2`) e dano médio dos selvagens, a partir de 20 golpes; antes disso continua o alerta teórico por tipos.
- Valor NPC dos drops especiais por hora e lista de drops da sessão, fora do lucro líquido. Drops sem `itemId` são avaliados pelo nome no catálogo.
- Autonomia: tempo até acabar cada poção, revive e bola no ritmo da sessão, com o item que acaba primeiro.
- Estimativas do ranking com VIP, boosts da loja, bônus e boost da guild e evento de farm ativos, como no `hunt-analyser.mjs` do jogo, com a lista de bônus aplicados.
- Registro do `bossEntrou` (tokens gastos para entrar num boss), como o jogo.
- Inventário (`items`, `balls`) lido do estado do jogador.

### Alterado

- A sugestão do melhor pokémon do time agora pesa o dano recebido e o nível do pokémon em relação ao da hunt.
- Sessões salvas passam para `schemaVersion` 2; as da versão 1 são completadas ao carregar.

### Corrigido

- O estado do jogador era lido de um envelope `estado.eu` que o jogo não manda: o `estado` já é o jogador, com parciais `cheio`/`pkMud`/`pkFora`. Com isso o helper não achava o pokémon ativo, o filtro "até o nível do ativo" não filtrava nada e os tipos apareciam como `?`. O estado agora é reconstruído com a mesma lógica do `shared/estado-delta.mjs` do jogo.
- O filtro por nível avisa quando o nível do ativo ainda não é conhecido e mostra o nível usado.

## [0.2.0] - 2026-11-26

### Adicionado

- Aviso no painel e `WARN` no log quando a versão do jogo (lida de `app.js?v=`) difere da versão em que o protocolo foi validado.
- Linha **Versão do jogo** no diagnóstico da aba Opções.
- Roteiro para validar uma versão nova do jogo em `docs/protocolo.md`.

### Alterado

- Protocolo conferido na versão 1.492.0 do jogo: a contagem da sessão continua idêntica (`VERSAO_JOGO_VALIDADA = 1.492.0`).
- README: instalação com Corepack ou `npx pnpm`, aviso de que o Brave precisa da pasta compilada e uso da `dist/` no desenvolvimento.

## [0.1.0] - 2026-11-26

### Adicionado

- Captura passiva do WebSocket do jogo em `world: MAIN`, com fila assíncrona, limite de 2000 mensagens e remoção de dados sensíveis antes de publicar.
- Ponte `postMessage` com validação de origem, `source` e envelope versionado.
- Reconstrução do estado do jogo a partir do `welcome` e dos deltas de `estado`.
- Rastreador de sessões por hunt com a mesma contagem do painel SESSÃO do jogo, tempo ativo com pausa máxima, checkpoint a cada 30 s e no `pagehide`.
- Persistência em IndexedDB (sessões com upsert, logs com rotação por segmento, migrações versionadas).
- Análise: fórmulas de XP, gold e abates/h do jogo, tabela de tipos do servidor, taxas por hora, custo de consumíveis, lucro líquido e ranking de hunts real, com pouca amostra, estimado ou teto teórico.
- Dicas de tipo: classificação do pokémon ativo, alerta de dano super efetivo recebido e sugestão do melhor pokémon do time.
- Painel Preact em Shadow DOM com abas Sessão, Hunts e Opções; exportação de dados e logs em JSON.
- Logger estruturado com níveis DEBUG, INFO, WARN e ERROR, saída no console e no IndexedDB.
- Testes unitários, de integração por replay e ponta a ponta com a extensão carregada num Chromium real; CI no GitHub Actions.

### Alterado em relação ao plano

- Build com esbuild em vez de Vite + CRXJS, porque o CRXJS não lida bem com content scripts em `world: MAIN`.
- Estimativas de hunts não visitadas usam as fórmulas oficiais do jogo calibradas pelo seu ritmo, em vez de um modelo genérico.
- O lucro líquido usa só o gold do evento `morte`, que já inclui o `ouroLoot`. Drops especiais aparecem à parte.
- A tabela de tipos vem do próprio servidor (`welcome.tabelaTipos`), então não precisa de calibração pelo campo `ef`.
