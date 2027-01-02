# TransferLog — Documentação completa do projeto

> Documento vivo com tudo sobre o sistema: o que ele faz, como foi construído,
> como os dados se relacionam e como operar/atualizar em produção. Complementa
> (sem substituir) o [README.md](./README.md), o [PRD.md](./PRD.md) original e
> o [DEPLOY.md](./DEPLOY.md).

## 1. O que é o TransferLog

Torre de controle de transferências de mercadoria entre unidades (matriz e
filiais) de uma rede de lojas (Paragominas Home Center). Cobre dois momentos
do processo:

1. **O que foi pedido/planejado** — via o módulo de **Protocolo**: uma
   solicitação de transferência (sugestão de compra/reposição) ou um ajuste
   gerencial de estoque, com itens e quantidades.
2. **O que de fato aconteceu fisicamente** — via o módulo de
   **Transferência**: a nota fiscal (NF-e) que sai da origem, passa por
   separação, carregamento, trânsito, recebimento e conferência na unidade de
   destino, com medição de prazo (SLA) e taxa de atendimento perfeito (OTIF).

Os dois módulos se conectam: ao importar a NF de uma transferência, o usuário
pode vincular essa NF a um protocolo em aberto, e o sistema concilia
automaticamente quanto daquele pedido já foi atendido.

## 2. Stack técnica

| Camada | Tecnologia |
|---|---|
| Backend | Node.js + TypeScript, Express, Prisma ORM, JWT |
| Banco de dados | PostgreSQL 16 |
| Frontend | React + TypeScript, Vite, React Router |
| Leitura de NF-e | Parser de XML nativo + OCR para DANFE em PDF (com revisão manual obrigatória) |
| Deploy | Docker Compose, atrás de um Traefik já existente no VPS (roteamento/TLS) |
| Testes | Vitest (backend) |

## 3. Arquitetura e deploy

```
Internet → Traefik (rede Docker n8n_default, já existe no VPS)
             │  TLS automático (mytlschallenge), roteia por Host()
             ▼
         container "web"  (Caddy servindo o build do frontend
                            + proxy reverso interno /api → backend)
             │
             ▼
         container "backend" (Express na porta 3333)
             │
             ▼
         container "db" (Postgres 16, volume persistente)
```

- O container `web` **não expõe porta nenhuma ao host** — só é alcançado pelo
  Traefik através da rede `n8n_default`.
- O backend roda `prisma migrate deploy` automaticamente ao iniciar.
- Uploads (XML/PDF de NF, DANFEs gerados) ficam em um volume Docker
  (`backend-uploads`), não no banco.
- Procedimento completo de deploy do zero: [DEPLOY.md](./DEPLOY.md).

### Atualizando em produção

Depois de qualquer mudança no código enviada para a branch
`claude/transferlog-project-a9ez5s`:

```bash
cd /root/Projetos-CLaude/transferlog
git pull origin claude/transferlog-project-a9ez5s

# só rodar se alguma mudança mexeu no schema do banco (Prisma):
docker compose exec backend npx prisma migrate deploy

docker compose build backend web   # só o que mudou (backend e/ou web)
docker compose up -d
docker restart n8n-traefik-1        # evita 504 por IP de container em cache
```

## 4. Perfis de acesso

| Perfil | Papel típico |
|---|---|
| `ADMINISTRADOR` | Acesso total a tudo (bypass de qualquer restrição de perfil) |
| `SUPERVISOR` | Gestão operacional + acesso gerencial (dashboards, relatórios, liberar Ajuste gerencial, fechar tratativas) |
| `AUDITORIA` | Acesso de leitura ao que é gerencial, sem operar o fluxo |
| `LIDER_LOJA` | Liderança de uma unidade/filial |
| `ANALISTA` | Faz upload de NF, cria transferências e protocolos |
| `OPERADOR` | Operação geral do fluxo físico |
| `SEPARADOR` | Executa a separação da mercadoria |
| `CONFERENTE` | Executa a conferência no recebimento |

Cada usuário pode estar vinculado a uma ou mais unidades (`UsuarioUnidade`),
o que restringe o que ele enxerga nas filas.

## 5. Módulo Transferência (fluxo físico)

### 5.1 Ciclo de vida

```
PENDENTE_SEPARACAO → EM_SEPARACAO → CARREGADO → EM_TRANSITO → RECEBIDO
   → CONFERIDO_OK | CONFERIDO_DIVERGENTE → FINALIZADO
                                          ↘ CANCELADO (a qualquer momento)
```

- **Upload de Nota**: o XML da NF-e é lido automaticamente (emitente,
  destinatário, itens, NCM/CFOP, quantidades, valores). Se só houver o PDF
  (DANFE), o sistema faz **OCR** e obriga revisão manual dos campos antes de
  confirmar (fonte menos confiável que o XML).
- **Vínculo opcional a um Protocolo**: na tela de Upload, se houver
  protocolos em aberto com a mesma rota (origem/destino), o usuário pode
  escolher vincular a NF a um deles — aí a conciliação automática entra em
  ação (seção 6.4). O vínculo é sempre opcional ("Nenhum — transferência
  avulsa"), o fluxo sem protocolo continua funcionando exatamente como antes.
- **Separação / Carregamento**: marcação de itens separados, dados de
  transporte (transportadora, veículo, motorista, viagem) e carregamento.
- **Recebimento e Conferência**: quantidade conferida por item; divergência
  por item (`FALTOU`, `SOBROU`, `QUEBRADO`, `PRODUTO_ERRADO`) com observação e
  fotos.
- **Tratativa**: quando a conferência aponta divergência, abre-se uma
  tratativa (responsável + prazo) até ser fechada.
- **Devolução**: uma divergência (sobra/quebra) pode gerar uma transferência
  reversa, vinculada à original (`transferenciaOrigemId`).
- **Prioridade**: `NORMAL` ou `URGENTE`.
- **Cancelamento**: a qualquer momento antes de finalizar.

### 5.2 SLA / OTIF

Cada rota (origem → destino) tem um prazo em horas cadastrado
(`RotaSLA.prazoHoras`). O sistema compara o prazo previsto com o realizado e
calcula o **OTIF** (On Time In Full) — taxa de transferências entregues no
prazo **e** sem divergência.

## 6. Módulo Protocolo (solicitação/ajuste gerencial)

Camada de controle gerencial, **separada** do fluxo físico acima: controla
"o que foi pedido/ajustado" x "o que já foi atendido", com numeração
sequencial própria (`TRF-AAAA-NNNNNN`).

### 6.1 Dois tipos

- **PEDIDO** (sugestão de compra/reposição): o saldo só é atendido quando uma
  **NF real** é importada e conciliada contra ele (seção 6.4). Pode ser
  atendido por várias NFs parciais ao longo do tempo, mas **uma NF concilia
  no máximo um protocolo**.
- **AJUSTE_GERENCIAL**: não depende de NF — o recebimento é confirmado
  manualmente, item a item ou em lote, informando apenas o que teve
  divergência (ver 6.3). Pensado para correções de estoque que não passam
  pelo fluxo fiscal normal.

### 6.2 Ciclo de vida do protocolo

```
IMPORTADO → PENDENTE → EM_ATENDIMENTO → PARCIALMENTE_ATENDIDO → CONCLUIDO
                                                                ↘ CANCELADO
```

Status é recalculado automaticamente a partir do status de cada item
(`calcularStatusProtocolo`): itens cancelados não contam; se todos os itens
ativos estiverem `ATENDIDO`, o protocolo fica `CONCLUIDO`; se não sobrar
nenhum item ativo, o protocolo fica `CANCELADO`.

### 6.3 Importação e liberação

- **Importação da planilha**: Excel (.xlsx, com cabeçalho Código/Descrição/
  Quantidade, em qualquer ordem) ou **CSV posicional** (sem cabeçalho: 1ª
  coluna ignorada, 2ª = código, 3ª = quantidade — formato real usado pela
  empresa para gerar pedidos). A prévia valida e mostra erros (linha
  excluída) e avisos (linha entra mesmo assim, ex.: código sem descrição
  cadastrada).
- **Base de estoque (Cadastros → Base de estoque)**: catálogo código →
  descrição usado para completar a descrição quando a planilha do pedido só
  traz código (sem descrição). Aceita CSV (2 colunas, sem cabeçalho: código,
  descrição) ou Excel (.xlsx, com cabeçalho). **Cada importação substitui a
  base inteira** — mantém sempre atualizada com o último arquivo enviado.
- **Liberação (Ajuste gerencial)**: botão "Liberar todos os itens
  pendentes" marca como `ATENDIDO` tudo que não teve divergência informada.
  Por item, só se preenche algo quando há problema (tipo de divergência +
  quantidade + observação) — parte do princípio de que o normal é receber
  certo, então só o excepcional precisa ser digitado.
- **Divergência gera tratativa**: como na Transferência, fica pendente até
  ser fechada por Supervisor/Administrador/Auditoria, aparece na tela
  Atenção e entra nos relatórios gerenciais de divergência.

### 6.4 Conciliação automática NF × Protocolo (tipo PEDIDO)

Ao criar uma Transferência vinculada a um protocolo, o backend
(`conciliarProtocoloComNfe`) casa os itens da NF com os itens do protocolo
pelo código interno e:
- soma a quantidade da NF à `quantidadeAtendida` do item;
- recalcula `quantidadePendente` e o status do item (`PENDENTE` → `PARCIAL` →
  `ATENDIDO`);
- sinaliza excedente se a NF trouxer mais do que o solicitado;
- registra no histórico do protocolo qual NF conciliou quanto.

### 6.5 Cancelar saldo

Quando uma NF atende só parte da quantidade pedida, sobra um **saldo**
(`quantidadePendente`) que às vezes nunca será faturado (ex.: fornecedor sem
estoque do restante). O botão no item muda para **"Cancelar saldo"** quando
há quantidade já atendida e quantidade pendente ao mesmo tempo — cancela só o
que falta, preservando o que já foi recebido, com justificativa obrigatória.
O status do item fica `Cancelado (saldo)`, distinto visualmente de um
cancelamento total (nada recebido).

## 7. Relatórios e dashboards

| Tela | Rota | Quem vê | Conteúdo |
|---|---|---|---|
| Painel | `/` | Todos | KPIs operacionais do dia a dia; para Supervisor/Administrador/Auditoria, também o painel gerencial fundido (OTIF em destaque, backlog, gráficos) |
| Atenção | `/atencao` | Todos | Transferências e protocolos com tratativa pendente, separação/carregamento atrasados |
| Relatório | `/relatorio` | Todos | Relatório operacional de transferências (filtros, exportação) |
| Relatórios gerenciais | `/relatorios-gerenciais` | Supervisor/Administrador/Auditoria | Custo de frete, performance de transportadoras, divergências recorrentes, aging de tratativas em aberto, urgências, motivos de devolução |
| Backlog de produtos | `/protocolos/backlog` | Todos | Fila de produtos pendentes por rota origem→destino, tempo desde o mais antigo, SKUs pendentes x atendidos |

Os gráficos seguem uma paleta e componentes próprios (`TrendChart`,
`BarraSegmentada`, medidores/KPIs) pensados para leitura rápida em estilo
"BI": linha de tendência, segmentação por status, destaque de número-chave no
topo.

## 8. Modelo de dados (entidades principais)

- **Unidade** — matriz/filial, CNPJ, ativa/inativa.
- **Usuario** / **UsuarioUnidade** — login, perfil, vínculo com unidades.
- **Transportadora**, **RotaSLA** (prazo por rota origem→destino).
- **Transferencia** + **ItemTransferencia** + **EventoAuditoria** — o fluxo
  físico completo (seção 5), incluindo tratativa, devolução e vínculo opcional
  a um `Protocolo`.
- **Protocolo** + **ProtocoloItem** + **ProtocoloImportacao** +
  **ProtocoloRecebimento** + **ProtocoloHistorico** + **ProtocoloContador** —
  o módulo de protocolo completo (seção 6), com numeração sequencial por ano.
- **ProdutoCatalogo** + **EstoqueImportacao** — catálogo código→descrição
  usado na importação de protocolos (seção 6.3).

Schema completo e comentado: `backend/prisma/schema.prisma`.

## 9. API (principais rotas)

```
POST   /api/auth/login

GET    /api/transferencias
POST   /api/transferencias/resumo        (lê XML/PDF, monta prévia)
POST   /api/transferencias               (cria, aceita protocoloId opcional)
GET    /api/transferencias/:id
GET    /api/transferencias/:id/danfe
GET    /api/transferencias/relatorio
GET    /api/transferencias/atencao
PATCH  /api/transferencias/:id           (avança status/fluxo)
POST   /api/transferencias/:id/...       (separação, carregamento, conferência, tratativa, devolução, cancelamento)
DELETE /api/transferencias/:id           (admin)

GET    /api/protocolos
GET    /api/protocolos/abertos           (para vínculo na tela de Upload)
GET    /api/protocolos/backlog
GET    /api/protocolos/:id
POST   /api/protocolos                   (cria a partir da prévia de importação)
POST   /api/protocolos/previa            (upload + validação, não persiste)
POST   /api/protocolos/itens/:id/...     (liberar, divergência, cancelar saldo)
PATCH  /api/protocolos/:id               (tratativa)

GET    /api/dashboard/operacional
GET    /api/dashboard/gerencial          (Administrador/Supervisor/Auditoria)

GET    /api/relatorios-gerenciais/*      (Supervisor/Auditoria — Administrador tem bypass)

GET    /api/estoque/status
POST   /api/estoque/importar             (Analista/Supervisor)

GET/POST/PATCH/DELETE /api/unidades, /api/transportadoras, /api/usuarios
```

## 10. Segurança e decisões conscientes

- Autenticação via JWT; rotas protegidas por `requirePerfil(...)` onde faz
  sentido restringir (ex.: dados de custo/financeiro só para
  Supervisor/Administrador/Auditoria).
- **Formato `.xls` (Excel 97-2003 binário) não é suportado de propósito**: a
  biblioteca que lê esse formato (`xlsx`/SheetJS) tem vulnerabilidades
  conhecidas (ReDoS, prototype pollution) e foi deliberadamente deixada de
  fora — o caminho recomendado é exportar como `.xlsx` ou `.csv` antes de
  importar.
- Parser de CSV detecta e corrige automaticamente arquivos salvos em UTF-16
  (comum em exports do Windows/alguns ERPs), evitando erro de encoding no
  banco.

## 11. Histórico de construção (ordem real)

1. Núcleo do fluxo de Transferência: modelo de dados, parser de NF-e
   (XML e PDF/OCR), ciclo completo de separação→conferência, autenticação e
   perfis, cálculo de OTIF, dashboard operacional e gerencial.
2. Refino de UX: sistema de modal/toast (substituindo `window.prompt`/
   `confirm`), componente de botão com loading, navegação mobile (drawer),
   paginação nas filas, menu em seções.
3. Redesenho visual dos dashboards/relatórios em estilo "BI": paleta e
   componentes de gráfico (`TrendChart`, `BarraSegmentada`), dados
   segmentados, OTIF em destaque.
4. Módulo de **Protocolo** (solicitação/ajuste gerencial): schema, numeração
   sequencial, importação por planilha, fluxo de Ajuste gerencial com
   confirmação manual, fila e tela de detalhe.
5. Vínculo **NF ↔ Protocolo**: conciliação automática ao importar a nota,
   seleção do protocolo na tela de Upload, exibição do vínculo nos detalhes.
6. **Divergência no Ajuste gerencial**: liberação em lote, tratativa no
   protocolo (mesmo modelo da Transferência), inclusão nos relatórios
   gerenciais e na tela Atenção.
7. **Base de estoque** (catálogo código→descrição): cadastro com
   substituição total a cada importação, suporte a CSV e Excel,
   correção de encoding UTF-16.
8. **Cancelar saldo**: fechamento do saldo não faturado de um item
   parcialmente atendido, preservando o que já foi recebido.
9. Identidade visual: logo do app (tela de login e topo do menu), ícone de
   aba do navegador/favicon.
10. Melhorias contínuas de layout (aproveitamento de tela larga, variação de
    gráficos) e manual de uso em PDF para usuários finais.

---
*Última atualização: gerado a partir do estado do código na branch
`claude/transferlog-project-a9ez5s` em 2027-01-02.*
