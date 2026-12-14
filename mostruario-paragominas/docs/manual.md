# Manual do usuário — Mostruário Paragominas

O sistema controla as amostras de pisos enviadas ao mostruário das lojas,
**da requisição até a devolução**. O estoque do depósito continua no ERP.

## Acesso

- Entre com seu **e-mail** e **senha**.
- No primeiro acesso, o sistema pede para trocar a senha temporária que o
  administrador passou.
- Para trocar a senha depois: menu lateral › **Trocar senha**.
- Esqueceu a senha? Peça ao administrador para redefinir.

### Instalar como aplicativo

O sistema pode ser instalado no celular e no computador, com ícone próprio e
abrindo em tela cheia:

- **Android (Chrome):** menu ⋮ › **Instalar aplicativo** (ou o aviso que aparece na tela).
- **iPhone/iPad (Safari):** botão **Compartilhar** › **Adicionar à Tela de Início**.
- **Computador (Chrome/Edge):** ícone de instalar na barra de endereço, ou
  menu do sistema › **Instalar aplicativo**.

Quando houver versão nova, aparece o aviso **"Nova versão disponível — Atualizar"**.
O tema claro/escuro segue o do aparelho; dá para trocar no menu (ícone de tela/lua/sol).

No celular, o menu fica embaixo: **Início, Requisições, Nova** (requisitante),
**Exposição** e **Mais** (relatórios, configuração, tema, senha, sair).

O menu mostra só o que o seu perfil pode usar. A tela **Início** mostra as
suas filas de trabalho (o que está esperando por você).

### Buscar produto e ficha do produto

Em qualquer tela, use **Buscar produto** no topo do menu lateral (no celular,
a lupa no topo) ou tecle **Ctrl+K** (ou **/**). Digite parte do SKU, da
descrição ou do fornecedor, escolha com ↑ ↓ e **Enter**.

Abre a **ficha do produto**, com tudo numa tela:

- **Em exposição**: em quais lojas está no mostruário, quanto e desde quando;
- **Estoque no grupo**: saldo por filial (inclusive o atacado), curva e última
  entrada, pela última importação do Winthor;
- **Armazenado não exposto**: situação, prioridade e última conferência por filial;
- **Requisições recentes** do produto.

Quando o produto tem estoque e nenhuma loja o expõe, a ficha avisa. Nas listas
(Em exposição, itens da requisição, Armazenado › Produtos), clique no nome do
produto para abrir a ficha.

### Atualização automática e avisos

Todas as telas (Início, listas, requisição aberta, Em exposição, painel e
relatórios, cadastros) **se atualizam sozinhas** em poucos segundos quando
alguém inclui ou altera qualquer informação — não é preciso recarregar a página.

Quando chega uma requisição nova para você aprovar ou expedir:

- aparece o aviso **"Chegou 1 nova requisição para você" › Ver**;
- o número no menu **Requisições**, o título da aba — ex.: "(3) Mostruário" — e o
  ícone do aplicativo instalado mostram quantas estão esperando;
- clique em **Ativar avisos de pendências** (menu lateral, ou **Mais** no celular)
  para receber também o aviso do sistema quando o Mostruário estiver minimizado
  ou em outra aba.

Os avisos funcionam enquanto o Mostruário estiver aberto (mesmo em segundo plano
no computador). No celular, ao voltar para o aplicativo, tudo é atualizado na hora.

---

## Requisitante

**Consultar produto (andando pela loja)**

Menu **Consultar produto** (no celular, **Consultar** na barra de baixo).

1. Digite o código (SKU) ou parte da descrição e toque em **Avançar**.
2. A tela mostra na hora:
   - **verde — Já está no mostruário** da loja (quantidade e desde quando): não precisa pedir;
   - **azul — Já foi pedido**: há uma requisição em andamento para esse produto;
   - **laranja — Não está no mostruário**: toque em **Adicionar à requisição**.
3. O campo volta para o próximo código. Repita para cada produto.
4. No fim, a lista **Para pedir** mostra o que você separou: toque em **Criar
   requisição com N produtos**. A requisição abre com todos os produtos e a
   loja já preenchidos; ajuste as quantidades e envie.

A lista fica guardada no aparelho até você criar a requisição ou limpar.
A tela **Em exposição** continua no menu (no celular, em **Mais**).

**Criar uma requisição**

1. **Requisições › Nova requisição** (ou o botão na tela Início).
2. Escolha a filial e a prioridade; informe a finalidade e, se quiser, uma justificativa.
3. Em **Produtos**, digite parte do SKU ou da descrição e tecle **Enter** (ou
   clique no produto). O cursor vai para a quantidade: digite e tecle **Enter**
   de novo para voltar à busca e incluir o próximo. O Enter **não envia** a
   requisição — o envio é só pelo botão.
   - Para pisos e revestimentos, a quantidade é em **peças**. O sistema converte
     para m² pela caixa (ex.: "CERBRAS 33X46A CARIRI AZUL 2,23": caixa de 2,23 m²
     com 15 peças → 15 peças = 2,23 m²) e mostra a conversão ao lado.
   - Produtos sem medida na descrição continuam sendo pedidos na unidade deles (m², peça…).
4. **Enviar para aprovação** — ou **Salvar rascunho** para terminar depois.

**Pedir amostra**: na ficha do produto (busca ou clique no nome do produto),
o botão **Pedir amostra** abre a nova requisição com o produto já incluído —
é só ajustar a quantidade, a filial e enviar.

Rascunhos só você vê. Para continuar um rascunho: **Requisições › Minhas**,
abra a requisição e clique em **Editar**.

**Cancelar**: abra a requisição › **Cancelar requisição** (exige motivo).
Só é possível antes da primeira expedição.

---

## Requisitante geral (computador da loja)

Conta **compartilhada**, deixada aberta num computador da loja, para que os
**promotores** façam requisições sem precisar de login próprio.

1. O administrador cria um usuário (ex.: "Loja Paragominas") com o perfil
   **Requisitante geral** e a filial da loja, e deixa a sessão aberta no computador.
2. O promotor abre **Nova requisição**, preenche **Seu nome** (o sistema sugere
   os nomes já usados) e, se quiser, a **Empresa/marca**, escolhe os produtos e envia.
3. A tela confirma o protocolo e volta limpa para o próximo promotor.

O nome do promotor aparece nas listas, no detalhe, no histórico e nos relatórios
(rankings de requisitantes). O registro indica que foi feito pelo computador da loja.

---

## Aprovador comercial e aprovador logístico

1. **Início › Aprovação comercial** (ou logística) mostra o que espera você.
2. Abra a requisição e clique em **Aprovar** ou **Reprovar**.
   - **Aprovar com quantidade menor**: altere a quantidade do item e informe a
     **justificativa de cada item alterado** (0 = não atender o item).
   - **Reprovar**: escolha o motivo e escreva a **justificativa** (vale para a requisição inteira).
3. A logística só decide depois do comercial.

Ninguém aprova a própria requisição, **exceto o administrador**, que pode aprovar
qualquer etapa, inclusive das requisições que ele mesmo criou.

As justificativas aparecem embaixo de cada item na requisição
(ex.: "Aprovação logística: 10 → 6 — painel comporta só 6 peças").

---

## Depósito

**Expedição** — **Início › A expedir**, abra a requisição › **Registrar expedição**.
Informe o que saiu agora. Se sair **menos que o aprovado**, o sistema pede a
**justificativa do item** e pergunta se o restante **fica pendente** (sai depois)
ou é **cancelado**. Também é possível cancelar o saldo depois, em
**Cancelar saldo pendente** (com justificativa).

**Devolução (por produto)** — abra a requisição (**Início › Em loja**) e clique em
**Devolver** na linha do produto que voltou (ou em **Registrar devolução** e escolha
o produto). Dá para devolver só um produto da requisição; os outros continuam na loja.
Distribua a quantidade entre:

| Destino | Quando usar |
|---|---|
| **Estoque** | A peça voltou e pode ser usada de novo (reintegrada ao estoque) |
| **Descarte** | A peça voltou sem condição de uso — escolha o motivo |
| **Perda** | A peça não voltou — escolha o motivo |

A requisição é **encerrada automaticamente** quando tudo o que foi enviado
tem destino.

**Anexos** — na requisição, em **Anexos**, envie fotos ou PDF (comprovante de
coleta, foto da peça avariada). No celular, dá para tirar a foto na hora.

**Reintegrado ao estoque** — **Relatórios › Reintegrado ao estoque** lista, por SKU,
tudo o que voltou para o estoque no período (base para o lançamento no ERP).

---

## Gestor

- Vê todas as filiais, requisições e relatórios.
- **Estornar**: se um lançamento foi feito errado (expedição, devolução ou
  perda), abra a requisição › **Movimentações** › **Estornar**, com motivo.
  O lançamento original continua no histórico, riscado. Depois, o depósito
  lança o correto.
- Pode cancelar requisições que ainda não foram expedidas.

---

## Relatórios

Menu **Relatórios** (gestor, administrador, aprovadores, depósito e perfis do
Armazenado não exposto). No topo, escolha **Mostruário** ou **Armazenado não
exposto**. Filtre por período, filial e fornecedor.

| Aba | O que mostra |
|---|---|
| Painel gerencial | Indicadores e gráficos: evolução mensal, destino das devoluções por filial, idade das amostras, rankings de filiais, produtos e requisitantes, requisições por situação |
| Em exposição | Valor e quantidade nas lojas por filial, fornecedor, produto ou requisitante |
| Descarte e perda | Por filial e por motivo |
| Reintegrado ao estoque | Devoluções para estoque, somadas por SKU |
| Movimentações | Todas as saídas e retornos do período |
| Requisições | Cada requisição, com valores e dias até expedir |
| Aprovações pendentes | O que está esperando aprovação e há quantos dias |

As telas ocupam toda a largura do monitor. Nas tabelas, os textos longos
(produto, observação) quebram em linhas para evitar a rolagem lateral; só em
telas pequenas, com muitas colunas, a tabela ainda rola para o lado.

Quando um indicador ainda não tem base para cálculo, aparece **Sem dados
ainda**. A **Evolução mensal** mostra os valores em número enquanto houver só
um mês com movimento; o gráfico aparece a partir do segundo.

Cada tabela tem **Excel**, **CSV** e **Imprimir / PDF** (na janela de
impressão, escolha "Salvar como PDF").

A tela **Em exposição** (menu lateral) lista item a item o que está hoje em
cada loja e há quantos dias.

---

## Administrador

Menu **Configuração** (abas **Cadastros** e **Usuários** para o
administrador; **Estoque e políticas** para administrador e gestor). Para
enviar planilhas e anexos, clique na área tracejada ou **arraste o arquivo**
para ela.

- **Cadastros › Produtos, Fornecedores, Filiais, Motivos** — inclua e edite.
  Registros não são apagados: desmarque **Ativo** para tirá-los de uso.
- **Medidas da peça** (Produtos › Editar): largura e comprimento da peça (cm) e
  m² por caixa. São lidos automaticamente da descrição ("33X46A … 2,23"); corrija
  à mão se a descrição estiver fora do padrão. A tabela mostra a peça e quantas
  peças vêm na caixa.
- **Importar planilha** (aba Produtos) — envie a planilha exportada do ERP
  (.xlsx ou .csv). Baixe a planilha modelo para ver as colunas. Produtos já
  existentes são atualizados pelo SKU. Se alguma linha tiver erro, nada é
  gravado e o sistema mostra as linhas a corrigir.
- **Usuários** (também direto no menu lateral, em Gestão › Usuários; no celular, em Mais) — crie os usuários com uma senha temporária e marque os perfis:

| Perfil | Pode |
|---|---|
| Requisitante | Criar e acompanhar requisições (conta pessoal) |
| Requisitante geral | Conta compartilhada da loja: cada promotor informa o próprio nome |
| Aprovador comercial | Aprovar/reprovar a 1ª etapa |
| Aprovador logístico | Aprovar/reprovar a 2ª etapa |
| Depósito | Expedição, devolução, perda e anexos |
| Gestor | Ver tudo, relatórios e estornos |
| Administrador | Configuração (cadastros e usuários) |
| Gestor de filial | Armazenado não exposto: conferir, aprovar "não aplicável", atribuir/prorrogar/cancelar solicitações da sua filial |
| Conferente | Armazenado não exposto: conferir na loja se o produto está exposto |
| Responsável pela exposição | Armazenado não exposto: executar as solicitações de exposição (com foto) |
| Consulta | Armazenado não exposto: só painel, produtos e relatórios |

Um usuário pode ter vários perfis. A **filial de lotação** e a **abrangência**
definem quais filiais ele vê; deixe ambas em branco para um usuário
corporativo (vê todas). Para bloquear alguém, edite e desmarque **Ativo**.

---

## Inventário do Mostruário

Serve para acertar o que está exposto na loja. O que for contado **substitui**
o saldo do Mostruário, com a justificativa "Inventário INV-…". Menu
**Inventário**.

**Quem faz o quê**

- **Conferente**: lança contagens.
- **Depósito, gestor de filial, gestor e administrador**: lançam contagens
  e também abrem, fecham e cancelam inventários.

### Abrir

As opções (fornecedor, tamanho, tipo, departamento e produtos) mostram só o
que está **exposto hoje** na filial escolhida, com quantos produtos cada uma
tem. Produtos achados na loja que não constam no sistema também podem ser
lançados na contagem e entram no Mostruário no fechamento.

1. Clique em **Abrir inventário** e escolha a filial.
2. Defina o escopo com os filtros: **fornecedor**, **tamanho** (ex.: 60X60),
   **tipo** (A, B, C), **departamento** e/ou **produtos** específicos.
   - Dentro de um mesmo filtro, vale qualquer um dos valores marcados.
   - Entre filtros diferentes, o produto precisa atender a todos.
   - Sem nenhum filtro, entram todos os produtos.
3. A prévia mostra quantos produtos entram e o saldo atual do Mostruário.

Um produto só pode estar em **um inventário aberto por filial**. Se os escopos
se sobrepõem, o sistema avisa.

### Contar

1. Em **Lançar contagem**, busque o produto pelo SKU ou pela descrição.
2. Informe a quantidade. Se o produto tem medida da peça, você pode lançar em
   peças e o sistema converte para m².
3. **O mesmo produto pode ser lançado mais de uma vez**, uma vez para cada
   local de exposição (ex.: "Painel entrada", "Ambiente banheiro"). Quando o
   produto já tem um lançamento, o local passa a ser obrigatório.
4. Para corrigir ou excluir um lançamento, use o lápis ao lado dele.

Um produto que estava **zerado no Mostruário** também pode ser contado: basta
buscá-lo e lançar. Ele entra como sobra e passa a fazer parte do Mostruário no
fechamento. A busca só traz produtos cadastrados que estão dentro do escopo do
inventário. Uma peça fora do escopo (ex.: um 46X46 num inventário de 60X60)
fica para outro inventário ou para a conferência do Armazenado não exposto.

A tabela **Sistema x contado** mostra a diferença de cada produto. No celular
ela aparece em cartões, e o campo **Lançar contagem** fica no topo. Os filtros
são: todos, com diferença, não contados e local pendente.

### Fechar

O inventário só fecha quando:

- existe ao menos uma contagem;
- todo produto lançado mais de uma vez tem os lançamentos em **locais
  diferentes e preenchidos**. As pendências aparecem na tela de fechamento.

Ao fechar:

- **Falta** (contado menor que o sistema): a diferença é baixada das
  requisições mais antigas como perda, com motivo "Ajuste de inventário".
- **Sobra** (contado maior que o sistema): a diferença entra no Mostruário
  como uma requisição já aprovada e expedida, com os locais na observação.
- **Produto do escopo que não foi contado** é considerado zero e é baixado.
  Por isso, conte tudo antes de fechar. A tela avisa quantos não foram
  contados.

Depois de fechado, o inventário mostra o resultado por produto e o link da
requisição de sobras. **Cancelar** (com justificativa) encerra o inventário
sem mexer no Mostruário.

---

## Armazenado não exposto

Mostra os produtos que **têm estoque mas não estão expostos** na loja. Menu
**Armazenado não exposto**, com as abas **Painel**, **Conferência**,
**Solicitações** e **Produtos**. Quem só tem os perfis do módulo (conferente,
responsável pela exposição, gestor de filial, consulta) vê apenas esse menu.

### Como funciona

1. **Importar o estoque** (Configuração › Estoque e políticas › Estoque) — envie a planilha exportada
   do Winthor (.xlsx ou .csv). Colunas obrigatórias: **filial, sku, quantidade**;
   opcionais: unidade, curva, custo, última entrada, descrição, fornecedor,
   departamento. Aceita os nomes do Winthor
   (CODFILIAL, CODPROD, QTESTGER, CUSTOULT, DTULTENT…). O sistema mostra uma
   prévia com as linhas com erro, que são ignoradas, e só grava quando você
   confirma. O mesmo arquivo não pode ser importado duas vezes.
   **Cada importação substitui todo o estoque anterior**: produto ou filial que
   não estiver na planilha nova fica sem estoque e sai das pendências. Por isso,
   suba sempre a planilha completa, com todas as filiais. Se alguma filial que tem
   estoque hoje não estiver no arquivo, a prévia avisa antes de você confirmar.
2. **Políticas** (Configuração › Estoque e políticas › Políticas) — dizem quais produtos devem estar
   expostos. Dentro de um grupo todas as condições valem juntas (**E**); entre
   grupos basta um (**OU**). Exemplo: "curva A ou B **e** estoque acima de 10"
   **ou** "valor do estoque a partir de R$ 20.000".
   **A planilha traz a loja inteira, não só piso.** Para o mostruário analisar
   só o que é exposto, inclua em cada grupo a condição **Departamento › é um
   de** e marque os departamentos na lista (ex.: Revestimentos, Pisos). Os
   demais departamentos ficam fora: não entram na conferência nem nos
   indicadores. O **tamanho** e o **tipo**
   da peça são lidos do nome do produto: em "CERBRAS 46X46C IPANEMA BG 2,30" o
   tamanho é **46X46** e o tipo é **C**. Dá para filtrar por tamanho ("é um de
   46X46, 60X60"), por tipo ("é um de A, B") e pelo maior lado da peça em cm
   ("maior ou igual a 90"). Dá para forçar ou excluir
   SKUs. Uma política de filial substitui as globais naquela filial. Cada
   alteração gera uma nova versão (botão **Versões**). Depois de mudar
   políticas ou parâmetros, use **Reaplicar políticas** (aba Estoque).
3. O sistema cruza os elegíveis com o **Mostruário**: produto com amostra em
   exposição (expedida e não devolvida) já conta como exposto. O resto vai para
   a fila de **Conferência**, ordenada pela prioridade.
4. **Conferência** — uma lista enxuta, um produto por linha, com a bolinha de
   prioridade (legenda no topo) e quatro botões. O conferente responde na loja: **Está exposto**, **Não
   está exposto**, **Não localizado** ou **Não aplicável** (precisa de
   justificativa e aprovação do gestor de filial). A foto é obrigatória,
   opcional ou dispensada conforme a configuração.
   Em **Está exposto**, informe **quem está confirmando** (requisitante) e a
   **quantidade de peças** (o sistema converte em m² pela medida da peça). O
   produto entra no **Mostruário** como uma requisição normal, já aprovada e
   expedida, porque a peça já está na loja. Assim a conferência atualiza a
   base de exposição. Uma confirmação sem amostra no Mostruário (ou depois de
   devolvida) vale pelo prazo configurado (padrão 90 dias); depois o produto
   volta para **Revalidar**.
5. **Não está exposto** abre uma **solicitação de exposição** (EXP-2026-00001…)
   com prazo em dias úteis pela prioridade (feriados cadastrados não contam).
   O responsável **inicia** e **conclui** com foto, informando também o
   requisitante e a quantidade, e o produto entra no Mostruário; o gestor pode atribuir,
   prorrogar (com justificativa) ou cancelar. Só existe uma solicitação ativa
   por produto e filial. Abrir a solicitação não cria requisição no
   Mostruário: a requisição só é criada ao concluir, com a peça já exposta.

### Estoque do grupo

Aba **Produtos › Estoque do grupo sem exposição**. Mostra os produtos que têm estoque em **qualquer
filial do grupo** e não estão expostos. Inclui o atacado, que compra com
incentivo e depois abastece as lojas.

- **Sem exposição em nenhuma loja** (padrão): produtos que não estão expostos
  em lugar nenhum.
- **Não exposto em <loja>**: produtos que faltam naquela loja. A coluna
  **Exposto em** mostra se o produto está exposto em outra loja.
- **Onde tem estoque** lista a quantidade por filial (ex.: "ATC: 300 ·
  PGM: 20"). Quando a loja escolhida não tem estoque do produto, aparece
  **sem estoque na loja**, sinal de que a amostra precisa vir por transferência.
- Filtros: estoque em uma filial específica, tamanho, tipo, curva,
  departamento, fornecedor e busca. Exporta para Excel e CSV.

Para o atacado aparecer, cadastre-o como filial (ex.: código ATC) e inclua as
linhas dele na planilha de estoque do Winthor. A aba usa a última importação
de cada filial.

### Painel e relatórios

- **Painel**: % exposto (expostos ÷ validados; pendentes de conferência não
  entram), valor armazenado não exposto, metragem potencial × exposta, tempo
  médio até expor, índice de validação, divergências, e gráficos por filial,
  curva, prioridade, departamento e fornecedor. Todos os filtros valem para o
  painel inteiro.
- **Filtro de departamentos** (Painel, Conferência, Produtos, Estoque do
  grupo e relatórios): marque um ou vários departamentos para analisar só
  eles. A escolha fica guardada no aparelho e vale para todas as abas até você
  mudar ou clicar em **Limpar filtros**.
- **Produtos › Elegíveis pela política**: lista dos elegíveis com filtros (filial, situação, prioridade,
  curva, departamento, fornecedor, revalidação, sem metragem) e
  exportação Excel/CSV. Clique para ver histórico de conferências, fotos e
  solicitações.
- **Relatórios** (menu **Relatórios › Armazenado não exposto**): por filial, departamento, fornecedor e curva; lista de itens;
  solicitações e conferências por período. Todos exportam para Excel e CSV.

### Prioridade e prazos

Configuração › Estoque e políticas › Prioridade e prazos: pontos por curva, estoque acima de um
limite, entrada recente, valor alto e fornecedores estratégicos. A soma define
a faixa (Crítica, Alta, Média, Baixa) e o prazo da solicitação. A pontuação só
ordena a fila; quem decide se o produto entra é a política.

Cadastre em **Produtos** a **área de exposição (m²)** para os indicadores de
metragem.
