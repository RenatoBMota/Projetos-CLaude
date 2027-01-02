# Mostruário Paragominas: documento do projeto

Tudo sobre o sistema em um só lugar: o que ele faz, quem usa, como está
construído, como instalar e manter, as decisões tomadas e o que falta.

> Documentos de apoio: [manual do usuário](manual.md) (passo a passo por
> perfil) · [escopo e regras de negócio](escopo.md) ·
> [modelo de dados](../db/schema.sql) · [README](../README.md) (instalação
> rápida) · manual de vendas de piso (Claude Doc):
> https://claude.ai/artifact/1ecq1fcXRgGjNDP3skEhvZ

---

## 1. O que é

Sistema web (e aplicativo instalável no celular) para controlar as **amostras
de pisos e revestimentos expostas nas lojas**, da requisição até a devolução.
Ele responde a quatro perguntas:

1. **O que foi pedido, por quem e quem aprovou?**
2. **O que está hoje exposto em cada loja, desde quando e quanto vale?**
3. **O que voltou e qual foi o destino** (estoque, descarte ou perda)?
4. **O que tem estoque e deveria estar exposto, mas não está?** (módulo
   Armazenado não exposto)

O estoque oficial continua no ERP (Winthor). O sistema recebe a planilha de
estoque do Winthor para as análises, mas não faz baixa nem controle contábil.

---

## 2. Situação atual

| Item | Situação |
|---|---|
| Código | Repositório `renatobmota/projetos-claude`, pasta `mostruario-paragominas/`, branch `ccr-7ccc277d-hy1c9p` |
| Testes automáticos | 59 testes do backend passando |
| Produção | VPS Hostinger (KVM 2, `srv1742915.hstgr.cloud`), Docker, endereço `https://mostruario.renatomota.online` |
| DNS | Domínio `renatomota.online` ativo até 2027-06-09; registros A de `mostruario`, `task`, `logtrack`, `transferlog`, `log`, `rma` e `evolution` apontam para o IP da VPS |
| Versão na VPS | **Desatualizada**: as últimas mudanças (consulta de produto, estoque que substitui tudo, menu Usuários etc.) só entram depois de rodar `scripts/atualizar.sh` |
| Acesso pela rede da empresa | **Bloqueado pelo firewall corporativo** (fora da empresa, como no 4G, abre normal). É preciso pedir à TI a liberação de `*.renatomota.online` e do IP da VPS nas portas 80/443 (ver seção 13) |

---

## 3. Módulos e funcionalidades

### 3.1 Mostruário (requisições de amostra)

- **Requisição** com vários produtos, rascunho e envio. Protocolo único e
  histórico de situação.
- **Aprovação em duas etapas**: primeiro a comercial, depois a logística. Cada
  aprovação pode reduzir a quantidade (com justificativa), e 0 significa que o
  item não será atendido. A reprovação e o cancelamento exigem motivo.
- **Depósito**: expedição parcial ou total, cancelamento do saldo pendente,
  devolução classificada em **Estoque**, **Descarte** ou **Perda** (com
  motivo) e anexos (fotos e PDF, inclusive pela câmera do celular).
- **Estorno** pelo gestor: nenhuma movimentação é apagada, a correção gera um
  lançamento contrário com histórico.
- **Em exposição**: o que cada loja tem hoje, desde quando e quanto vale.
- **Requisitante geral**: conta compartilhada do computador da loja, em que o
  promotor informa nome e empresa em cada requisição.

### 3.2 Consultar produto

Tela feita para o vendedor andando pela loja (menu **Consultar** no celular).

1. Digita o código e toca em **Avançar**.
2. O sistema responde com uma faixa colorida:
   - **Verde, "Já está no mostruário"**: mostra a quantidade e desde quando.
   - **Azul, "Já foi pedido"**: há requisição em andamento.
   - **Laranja, "Não está no mostruário"**: mostra o botão **Adicionar à
     requisição**.
3. Mostra também se o produto está exposto em outras lojas e o estoque no
   grupo.
4. A lista **Para pedir** vai se acumulando (fica guardada no aparelho). No
   fim, **Criar requisição com N produtos** abre a requisição já preenchida.
5. Se a pessoa digitar parte do nome, o sistema pergunta "Qual destes?".

### 3.3 Busca global e ficha do produto

- **Busca** por SKU, descrição ou fornecedor. No computador fica no topo do
  menu, com atalho **Ctrl+K** ou **/**; no celular, na lupa do topo.
- **Ficha do produto** (`/produtos/:id`):
  - em quais lojas está exposto, quanto e desde quando;
  - estoque por filial, incluindo o atacado;
  - situação no Armazenado não exposto;
  - requisições recentes.
  - Avisa quando há estoque no grupo e nenhuma loja expõe o produto.
- **Pedir amostra**: botão na ficha (para perfis requisitantes) que abre a
  requisição com o produto já incluído.

### 3.4 Inventário do Mostruário

Serve para acertar o que está exposto na loja: **o contado passa a ser o
Mostruário**.

- **Abertura por filial.** As opções de fornecedor, tamanho, tipo,
  departamento e produtos mostram **só o que está exposto hoje** naquela
  filial, com quantos produtos tem cada opção.
- **Contagem pelo celular.** O mesmo produto pode ser contado em vários locais
  de exposição. Também dá para lançar peça achada na loja que não consta no
  sistema (entra como sobra).
- **Fechamento**:
  - as **faltas** são baixadas como perda "Ajuste de inventário";
  - as **sobras** entram como requisição já aprovada e expedida;
  - o produto do escopo que **não foi contado** é considerado zero.
- Um produto só pode estar em um inventário aberto por filial.

### 3.5 Armazenado não exposto

Mostra o que **tem estoque mas não está exposto**. Tem as abas Painel,
Conferência, Solicitações e Produtos.

1. **Importação do estoque** do Winthor (.xlsx/.csv), com prévia e validação.
   **Cada importação substitui todo o estoque anterior**: o que não estiver
   na planilha nova fica sem estoque. A prévia avisa se alguma filial que
   tem estoque hoje não está no arquivo.
2. **Políticas de elegibilidade**:
   - condições combinadas com E dentro de um grupo e OU entre grupos;
   - cada alteração gera uma versão;
   - uma política de filial substitui as globais naquela filial;
   - dá para forçar ou excluir SKUs.
   - Campos: curva, estoque, valor, departamento (lista de múltipla escolha),
     fornecedor, tamanho e tipo (lidos do nome do produto, ex.: "46X46C"),
     maior lado da peça, entrada recente etc.
3. **Cruzamento com o Mostruário**: produto com amostra exposta já conta como
   exposto. O resto vai para a **Conferência**, ordenada por prioridade.
4. **Conferência na loja**, com quatro respostas:
   - **Está exposto**: cria a entrada no Mostruário.
   - **Não está exposto**: abre uma solicitação.
   - **Não localizado**.
   - **Não aplicável**: exige justificativa e aprovação do gestor de filial.

   A foto pode ser obrigatória, opcional ou dispensada, conforme a
   configuração.
5. **Solicitação de exposição** (EXP-AAAA-NNNNN):
   - o prazo em dias úteis vem da prioridade, descontando os feriados
     cadastrados;
   - o responsável inicia e conclui com foto;
   - o gestor pode atribuir, prorrogar ou cancelar.
6. **Prioridade por pontos**: curva, estoque acima de um limite, entrada
   recente, valor alto e fornecedor estratégico. A soma define a faixa
   (Crítica, Alta, Média, Baixa) e o prazo.
7. **Estoque do grupo**: produtos com estoque em qualquer filial (inclusive o
   atacado) sem exposição em nenhuma loja, ou faltando em uma loja
   específica.
8. **Filtro de departamentos** de múltipla escolha, que fica guardado no
   aparelho e vale para todas as abas.

### 3.6 Relatórios e painel gerencial

- **Indicadores**:
  - valor em exposição;
  - taxas de aprovação;
  - tempos médios de aprovação e expedição;
  - % de reaproveitamento, descarte e perda;
  - idade das amostras.
- **Relatórios** por filial, fornecedor, produto, requisitante e motivo, mais
  "Reintegrado ao estoque", "Aprovações" e os relatórios do Armazenado.
- **Gráficos**: evolução mensal, destino das devoluções, idade das amostras e
  rankings. Com um item só, o card mostra o número direto em vez de um
  gráfico vazio.
- Exportação para Excel e CSV; impressão/PDF.

### 3.7 Configuração

- **Cadastros**: produtos (com importação da planilha do ERP), fornecedores,
  filiais e motivos.
- **Usuários** (também direto no menu, em Gestão › Usuários): perfis, filial
  de lotação, abrangência, inativação e redefinição de senha. Só o
  administrador vê.
- **Estoque e políticas**: importação do estoque, políticas, prioridade e
  prazos, feriados. Cada sub-aba tem seu próprio endereço, por exemplo
  `/configuracao/exposicao/politicas`.

### 3.8 Aplicativo e experiência de uso

- **PWA**: instalável no celular e no computador. Tem aviso de nova versão e
  funciona com conexão instável.
- **Celular**: menu inferior com Início, Consultar, Requisições e Mais. As
  tabelas viram cartões e não há rolagem lateral.
- **Aparência**: modo claro, escuro ou automático. As telas usam toda a
  largura.
- **Arquivos**: envio por arrastar e soltar.
- **Indicadores sem base**: mostram "Sem dados ainda" em vez de zero.

---

## 4. Perfis e permissões

Um usuário pode acumular vários perfis. Usuário sem filial (corporativo),
gestor e administrador veem todas as filiais. Os demais veem só a sua lotação
e abrangência.

| Perfil | O que faz | Menus |
|---|---|---|
| Requisitante | Cria e acompanha requisições da sua filial, consulta produto e pede amostra | Mostruário |
| Requisitante geral | Conta compartilhada da loja; o promotor se identifica em cada requisição | Mostruário |
| Aprovador comercial | Aprova ou reprova a 1ª etapa | Mostruário, Relatórios |
| Aprovador logístico | Aprova ou reprova a 2ª etapa | Mostruário, Relatórios |
| Depósito | Expedição, devolução, perda; abre e fecha inventário | Mostruário, Inventário, Armazenado, Relatórios |
| Gestor de filial | Inventário; aprova "Não aplicável"; acompanha o Armazenado da filial | Inventário, Armazenado |
| Conferente | Conferência na loja e contagem de inventário | Inventário, Armazenado |
| Responsável pela exposição | Executa as solicitações de exposição | Armazenado |
| Consulta | Só visualiza o Armazenado | Armazenado |
| Gestor | Vê tudo, relatórios, estornos, configuração do estoque e das políticas | Todos, exceto Usuários e Cadastros |
| Administrador | Tudo, incluindo cadastros e usuários; pode aprovar a própria requisição | Todos |

---

## 5. Fluxos principais

**Requisição de amostra**

```
Rascunho → Aguardando aprovação comercial → Aguardando aprovação logística
→ Aguardando expedição → Em exposição → Devolução parcial → Encerrada
(desvios: Reprovada, Cancelada)
```

Um item é encerrado quando: expedido = estoque + descarte + perda.

**Armazenado não exposto**

```
Importa estoque (Winthor) → motor aplica políticas → elegíveis
→ cruza com Mostruário → fila de Conferência
   ├─ Está exposto ........... entra no Mostruário (vale 90 dias se não houver amostra)
   ├─ Não está exposto ....... Solicitação EXP com prazo → concluída com foto → entra no Mostruário
   ├─ Não localizado
   └─ Não aplicável .......... aprovação do gestor de filial
```

**Inventário**

```
Abrir (filial + escopo entre os expostos) → Contar (celular, vários locais)
→ Fechar: faltas baixadas · sobras lançadas · não contado = zero
```

**Consulta na loja**

```
Digita código → Avançar → (exposto | já pedido | não está) → Adicionar
→ próximo código … → Criar requisição com N produtos
```

---

## 6. Regras de negócio

| Código | Regra |
|---|---|
| RN01 | Toda requisição tem protocolo único e histórico de situação. |
| RN02 | A aprovação comercial ocorre antes da logística. |
| RN03 | Requisição reprovada ou cancelada não pode ser expedida. |
| RN04 | A expedição não ultrapassa a quantidade aprovada do item. |
| RN05 | Devolução + descarte + perda não ultrapassam o expedido. |
| RN06 | Descarte e perda exigem motivo da lista; "Outro" exige observação. |
| RN07 | O custo unitário é gravado na expedição e não muda depois. |
| RN08 | Movimentações não são apagadas nem editadas; correção por estorno. |
| RN09 | Confirmações são idempotentes (duplo clique não duplica). |
| RN10 | Cada usuário vê e age só nas filiais da sua abrangência. |
| RN11 | Ninguém aprova a própria requisição (exceto o administrador). |
| RN12 | A importação de estoque substitui todo o estoque anterior. O mesmo arquivo não pode ser importado duas vezes. |
| RN13 | Só uma solicitação de exposição ativa por produto e filial. |
| RN14 | Só um inventário aberto por produto e filial. |
| RN15 | Toda alteração de política gera nova versão; a avaliação registra a versão usada. |
| RN16 | Toda alteração relevante é registrada na auditoria (quem, quando, antes e depois). |

---

## 7. Arquitetura e tecnologias

```
Navegador / app (PWA)
        │  HTTPS
        ▼
Traefik (o mesmo do n8n na VPS)  ──ou──  Caddy do projeto (se as portas 80/443 estiverem livres)
        │
        ▼
app (FastAPI + frontend já compilado)  ──►  db (PostgreSQL 16)
        │
        └─ volume "anexos" (fotos e PDFs)
```

| Camada | Tecnologia |
|---|---|
| Frontend | React 18, TypeScript, Vite, react-router 6, Recharts, lucide-react, vite-plugin-pwa, fonte Inter |
| Backend | Python 3.12+, FastAPI, psycopg 3 (pool), Pydantic 2, Argon2 (senhas), JWT (sessão), openpyxl (planilhas) |
| Banco | PostgreSQL 16, com triggers de validação e views (`vw_posicao_item`, `vw_exposicao_situacao`) |
| Infra | Docker Compose; HTTPS automático via Traefik ou Caddy |
| Testes | pytest com PostgreSQL real (bancos temporários) |

**Pontos de projeto importantes**

- **Migrações automáticas**: `db/schema.sql` cria o banco na primeira
  instalação, e `backend/app/migracoes/*.sql` é aplicado sozinho quando o
  sistema inicia (a tabela `migracoes` registra o que já foi aplicado).
- **Motor de exposição** (`backend/app/motor_exposicao.py`): avalia as
  políticas sobre o estoque atual de cada filial e grava
  `exposicao_avaliacoes` e `exposicao_elegiveis`.
- **Medidas da peça** (`backend/app/medidas.py`): extrai do nome do produto o
  tamanho (ex.: 60X60), o tipo (A, B, C) e a área da peça, para converter
  peças em m².
- **Mostruário direto** (`backend/app/mostruario_direto.py`): cria a
  requisição "já aprovada e expedida" usada pela conferência, pela solicitação
  concluída e pelas sobras do inventário.
- **Segurança**:
  - senha com Argon2;
  - limite de tentativas de login;
  - troca de senha obrigatória no primeiro acesso;
  - escopo de filiais verificado no servidor em toda consulta;
  - cabeçalhos de segurança no proxy.

---

## 8. Estrutura de pastas

```
mostruario-paragominas/
├─ db/schema.sql                  banco completo (tabelas, views, triggers, motivos iniciais)
├─ backend/
│  ├─ app/
│  │  ├─ main.py                  aplicação FastAPI, serve também o frontend
│  │  ├─ config.py, db.py         configuração e pool de conexões
│  │  ├─ seguranca.py             senha, JWT, perfis e escopo de filiais
│  │  ├─ limite_login.py          bloqueio por tentativas
│  │  ├─ migracoes.py + migracoes/ 001…007 (aplicadas na inicialização)
│  │  ├─ motor_exposicao.py       políticas, pontuação, prazos em dias úteis
│  │  ├─ medidas.py               leitura de tamanho/tipo/área pelo nome
│  │  ├─ mostruario_direto.py     requisição já expedida (conferência, inventário)
│  │  ├─ criar_admin.py, redefinir_senha.py   comandos de linha
│  │  └─ rotas/                   auth, usuarios, cadastros, solicitacoes, anexos,
│  │                              relatorios, exposicao, inventario, produtos, atualizacoes
│  └─ tests/                      12 arquivos de teste (fluxo, exposição, inventário…)
├─ frontend/src/
│  ├─ main.tsx, sessao.tsx, api.ts, formato.ts, estilo.css
│  ├─ componentes/                Layout (menus), BuscaProduto, MultiSelecao,
│  │                              SeletorArquivo, TabelaDados, Modal, ui, atualizacao
│  └─ paginas/                    Inicio, Consulta, Produto, Requisicoes, NovaRequisicao,
│                                 DetalheRequisicao, Amostras, Inventario, Relatorios,
│                                 Graficos, Configuracao, Cadastros, Usuarios, Login,
│                                 TrocarSenha, exposicao/ (Painel, Conferencia,
│                                 Solicitacoes, Produtos, Grupo, RelatoriosExposicao,
│                                 ConfiguracaoExposicao)
├─ scripts/                       instalar_vps.sh, atualizar.sh, backup.sh, restaurar.sh
├─ docs/                          PROJETO.md (este), manual.md, escopo.md
├─ Dockerfile, docker-compose.yml, docker-compose.traefik.yml, Caddyfile
└─ README.md
```

---

## 9. Modelo de dados

| Grupo | Tabelas |
|---|---|
| Acesso | `usuarios`, `usuario_perfis`, `usuario_filiais` |
| Cadastros | `filiais`, `fornecedores`, `produtos` (com medidas da peça, departamento, área de exposição), `motivos` |
| Mostruário | `solicitacoes` (requisições), `itens_solicitacao`, `aprovacoes`, `ajustes_item`, `movimentacoes` (expedição, devolução, perda, estorno; imutáveis), `anexos` |
| Posição | view `vw_posicao_item`: expedido, devolvido, descartado, perdido e saldo em loja por item |
| Estoque | `estoque_importacoes` (histórico de cada planilha: arquivo, hash, quem, quando), `estoque_posicoes` (quantidades da planilha atual) |
| Exposição | `exposicao_config`, `feriados`, `exposicao_politicas`, `exposicao_politica_versoes`, `exposicao_avaliacoes`, `exposicao_elegiveis`, `exposicao_conferencias`, `exposicao_solicitacoes`, `exposicao_eventos`, `exposicao_evidencias` (fotos); view `vw_exposicao_situacao` |
| Inventário | `inventarios`, `inventario_contagens`, `inventario_resultados` |
| Controle | `auditoria`, `migracoes` |

---

## 10. API (resumo)

Todas as rotas ficam em `/api` e exigem login, exceto `/api/auth/login` e
`/api/versao`.

| Área | Rotas principais |
|---|---|
| Acesso | `POST /auth/login`, `GET /auth/eu`, `POST /auth/trocar-senha` |
| Usuários | `GET/POST /usuarios`, `PUT /usuarios/{id}`, `POST /usuarios/{id}/redefinir-senha` |
| Cadastros | `GET/POST/PUT /cadastros/{entidade}`, `POST /cadastros/produtos/importar`, `GET /cadastros/produtos/modelo` |
| Requisições | `GET/POST/PUT /solicitacoes`, `…/enviar`, `…/cancelar`, `…/decisao`, `…/expedir`, `…/devolver`, `…/itens/{id}/cancelar-pendente`, `POST /movimentacoes/{id}/estornar`, `GET /amostras`, anexos em `/solicitacoes/{id}/anexos` |
| Produto | `GET /produtos/{id}/ficha` |
| Relatórios | `GET /relatorios/indicadores`, `/relatorios/gerencial`, `/relatorios/{nome}` |
| Exposição | config, feriados, políticas (e versões), `POST /exposicao/processar`, estoque (`importar`, `modelo`, `importacoes`), `itens`, `opcoes`, conferências e aprovações, solicitações (atribuir, iniciar, prorrogar, cancelar, concluir), `resumo`, `painel`, `relatorios/{nome}`, `grupo` |
| Inventário | `GET/POST /inventarios`, `GET /inventarios/opcoes`, `POST /inventarios/previa`, contagens (`POST/PUT/DELETE`), `…/fechar`, `…/cancelar` |
| Versão | `GET /versao` (usado no aviso de nova versão do app) |

---

## 11. Instalação, atualização e operação

**Instalar** (uma vez, na VPS como root):

```bash
git clone https://github.com/renatobmota/projetos-claude.git
cd projetos-claude/mostruario-paragominas
bash scripts/instalar_vps.sh
```

O script:

- instala o Docker;
- gera as senhas no `.env`;
- detecta se já existe um Traefik (o do n8n) e entra por ele, ou usa o Caddy;
- sobe o sistema com HTTPS;
- cria o administrador;
- agenda o backup diário (02:30).

**Atualizar** (sempre que houver versão nova; faz backup antes):

```bash
cd ~/projetos-claude/mostruario-paragominas && bash scripts/atualizar.sh
```

Depois, aperte Ctrl+F5 no navegador.

**Comandos úteis** (dentro da pasta do projeto):

```bash
docker compose ps                                   # situação dos serviços
docker compose logs -f app                          # registros do sistema
docker compose restart app                          # reiniciar (libera bloqueio de login)
docker compose exec app python -m app.redefinir_senha --email voce@empresa.com.br
```

**Backup**:

- `scripts/backup.sh` gera o dump do banco e um .tar.gz dos anexos, e guarda
  os 30 últimos.
- `scripts/restaurar.sh` restaura.
- Copie a pasta `backups/` para fora da VPS de tempos em tempos.
- *Decisão: por enquanto não se mexe na rotina de backup.*

**Variáveis do `.env`**:

| Variável | Uso |
|---|---|
| `DB_SENHA` | senha do banco |
| `JWT_SECRET` | assinatura das sessões |
| `DOMINIO` | endereço do sistema |
| `JWT_HORAS` | duração da sessão (padrão 10 h) |
| `ANEXO_MAX_MB` | tamanho máximo de anexo (padrão 10 MB) |
| `COMPOSE_FILE`, `COMPOSE_PROFILES`, `TRAEFIK_*` | gravadas pelo instalador conforme o proxy |

---

## 12. Desenvolvimento e testes

```bash
# backend
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
DATABASE_URL=postgresql://postgres@localhost/mostruario JWT_SECRET=dev .venv/bin/uvicorn app.main:app --reload

# frontend (proxy de /api para a porta 8000)
cd frontend && npm install && npm run dev

# testes do backend (criam bancos temporários)
cd backend && TEST_PG_URL=postgresql://postgres@localhost:5432/postgres .venv/bin/pytest -q

# checagem do frontend
cd frontend && npx tsc --noEmit -p . && npm run build
```

Nova mudança no banco: crie `backend/app/migracoes/00N_nome.sql` e replique
em `db/schema.sql`.

---

## 13. Problema conhecido: acesso pela rede da empresa

Os sistemas estão no ar. Domínio, DNS e VPS foram conferidos, e pelo 4G tudo
abre. Na rede da empresa aparece `ERR_CONNECTION_TIMED_OUT`, o que indica
**bloqueio no firewall corporativo**. Filtros desse tipo costumam barrar
domínios `.online` ou IPs de VPS.

Para ver o que está sendo bloqueado, rode no PowerShell de um computador da
empresa:

```
nslookup mostruario.renatomota.online
Test-NetConnection <IP da VPS> -Port 443
```

- IP diferente do da VPS no `nslookup`: o bloqueio é no **DNS** (filtro por
  nome).
- IP certo, mas `TcpTestSucceeded : False`: o bloqueio é no **IP ou na
  porta**.

**Pedido à TI:** liberar `*.renatomota.online` e o IP da VPS nas portas 80 e
443.

**Se a TI não liberar:**

- usar um domínio `.com.br` (criar o registro A e trocar o `DOMINIO=` no
  `.env`); ou
- colocar o domínio atrás da Cloudflare.

---

## 14. Histórico de decisões

| Decisão | Motivo |
|---|---|
| O ERP continua sendo o dono do estoque; o sistema só importa a planilha | Evita duplicar controle contábil |
| Correção só por estorno, nada é apagado | Rastreabilidade e auditoria |
| Aprovação comercial sempre antes da logística | Regra da operação |
| Conferência "Está exposto" cria a entrada no Mostruário | A conferência também atualiza a base de exposição |
| Solicitação de exposição só cria requisição ao ser concluída | A peça só conta quando está de fato exposta |
| Política com filtro de departamento (múltipla escolha) | A planilha do Winthor traz a loja inteira, não só piso |
| Nova planilha de estoque substitui todo o estoque anterior | Ter sempre o estoque real; a prévia avisa filiais que ficariam zeradas |
| A verificação "está ou não no mostruário" virou a tela **Consultar produto** | O inventário estava sendo usado para isso; ficou mais simples separar |
| As opções do inventário mostram só o que está exposto | O inventário é para acertar o que já está na loja |
| Menu reorganizado, busca global e ficha do produto | Eficiência: o vendedor resolve em poucos toques |
| Item **Usuários** direto no menu do administrador | Estava escondido como aba de Configuração |
| Backup não será alterado agora | Decisão do responsável pelo projeto |

---

## 15. Pendências e próximos passos

1. **Rodar `scripts/atualizar.sh` na VPS** para publicar as últimas mudanças.
2. **Liberar o acesso na rede da empresa** com a TI (seção 13).
3. **Tela de contagem do inventário** (proposta, ainda não feita):
   - não mostrar "faltas" antes de contar;
   - contagem às cegas (quem conta não vê o saldo do sistema);
   - lista do que falta contar, com barra de progresso;
   - aviso em destaque de que produto não contado é zerado.

   Faltam duas respostas do responsável: se a contagem deve ser às cegas, e
   se quem conta e quem fecha são pessoas diferentes.
4. **Uso real por uma semana** com vendedores e conferentes, e com o volume
   de dados de verdade, para pegar os ajustes que a base de teste não mostra.
5. **Evoluções possíveis** (fora desta versão):
   - integração automática com o Winthor em vez de planilha;
   - notificações por e-mail;
   - leitura de código de barras ou QR Code na consulta, expedição e
     devolução.
