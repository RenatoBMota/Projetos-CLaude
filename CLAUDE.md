# CLAUDE.md — Mapa de Projetos do Renato

> Leia este arquivo no início de cada sessão. Ele contém o contexto completo de todos os projetos.
> Renato é Gerente de Logística do Grupo Paragominas (home center), baseado no Brasil.
> Linguagem: sempre em **português do Brasil**.

---

## Quem é o Renato

- Gerente de Logística — Grupo Paragominas (home center)
- Desenvolve sistemas próprios para automação, logística e operações comerciais
- Usa Node.js e Python como stacks principais
- Tem VPS com Docker/Traefik para deploy dos sistemas
- Usa n8n para automações
- Tem conta no Programa de Afiliados do Mercado Livre

---

## Repositórios e Projetos

### 1. Projetos-CLaude (este repositório)
**GitHub:** RenatoBMota/Projetos-CLaude  
**Função:** Repositório central de projetos construídos com Claude Code

#### Subprojetos:
- `mercado-livre-promo/` — Bot Node.js que busca promoções no ML e posta links de afiliado no WhatsApp
- `awesome-n8n-templates/` — Cópia local de 655 templates n8n prontos (17 categorias)
- `base-conhecimento.md` — Análise completa do catálogo de 110 ferramentas OSS

---

### 2. rbm-task
**GitHub:** RenatoBMota/rbm-task  
**Stack:** Python (FastAPI) + Alembic + PostgreSQL  
**O que é:** RBM Task Enterprise — plataforma de execução operacional (gestão de tarefas/projetos) que compete com Todoist/Jira, feita para rodar em VPS própria e evoluir para SaaS.

**Módulos implementados:**
- `tasks`, `projects`, `workspaces`, `users`, `auth`
- `labels`, `comments`, `attachments`, `checklist_items`
- `sla`, `automations`, `notifications`
- `resources`, `baselines` (Gantt)
- `okr` (OKRs / Objectives and Key Results)
- `analytics`, `reports`, `predictive` (IA de priorização)
- `whatsapp` (integração WhatsApp)
- `ai` (assistente autônomo)

**Status:** Em desenvolvimento ativo  
**Roadmap:** ver `ROADMAP.md` no repositório

---

### 3. LOGTRACK
**GitHub:** RenatoBMota/LOGTRACK  
**Stack:** Python Flask + SQLite + Docker + PWA  
**O que é:** Monitor de Separação — sistema de logística para R&J Logistics (Base44). Controla separação de pedidos no armazém.  
**Status:** Funcional, com instalador para Windows e Docker

---

### 4. Mentis
**GitHub:** RenatoBMota/Mentis  
**Stack:** Monorepo — NestJS + Prisma + PostgreSQL (API) + Next.js + Tailwind (Web)  
**O que é:** Sistema clínico SaaS multi-tenant para psicólogos, consultórios e clínicas multiprofissionais.

**Funcionalidades:**
- Agenda e prontuário eletrônico (LGPD + CFP)
- Cobrança automática via WhatsApp Business API
- Financeiro integrado (recebíveis, despesas, separação consultório/pessoal)
- Multi-tenant, referrals, notificações

**Fases concluídas:** Banco, Auth, RBAC/Multi-tenancy, Pipeline de Vendas & Financeiro  
**Status:** Em desenvolvimento

---

### 5. agente-da-Treinar
**GitHub:** RenatoBMota/agente-da-Treinar  
**Stack:** Node.js + SQLite + Express  
**O que é:** Training Hub — sistema web para gestão e agendamento de treinamentos de fornecedores. RH administra agenda; compradores agendam de forma autônoma; gera comprovante PDF.

**Usuários:** RH, Comprador  
**Deploy:** Docker + Traefik na VPS (mesmo servidor do n8n)  
**Status:** Funcional, com seed de demonstração

---

### 6. drp-intelligence-engine
**GitHub:** RenatoBMota/drp-intelligence-engine.  
**Stack:** Python + FastAPI + Alembic + PostgreSQL  
**O que é:** Motor de inteligência para DRP (Distribution Requirements Planning) — previsão de demanda, otimização de estoque, gestão de ordens de transferência, analytics e governança.

**Módulos:**
- `drp_engine` — decisão, necessidade, priorização, status, alertas
- `forecasting` — previsão de demanda
- `optimization` — otimização de estoque/rotas
- `analytics` — control tower, indicadores, snapshots, relatórios, exportação
- `connectors` — integração com sistemas externos

**Status:** Em desenvolvimento ativo  
**Roadmap:** ver `DRP_INTELLIGENCE_ENGINE_ROADMAP.md`

---

### 7. Controle-de-Verba
**GitHub:** RenatoBMota/Controle-de-Verba (privado)  
**Stack:** Python Flask + SQLAlchemy + Alembic + PostgreSQL + HTMX + Alpine.js + Tailwind  
**O que é:** Sistema interno do Grupo Paragominas para gerenciar verbas a receber de fornecedores. Importa planilha do ERP, compara fotos, envia cobranças por e-mail.

**Regras críticas:**
- Valor principal: `Vlr.Saldo à Receber`
- Chave da verba: `Núm.Verba`; saldo guardado por foto (`verba_snapshot`)
- Dinheiro em `NUMERIC(14,2)` / `Decimal`, nunca float
- E-mail via SMTP Locaweb; todo e-mail salvo completo no banco
- `dados_exemplo/` nunca vai ao Git

**Status:** Em desenvolvimento (fases do ESCOPO.md)  
**Dono:** Renato (Gerente de Logística)

---

### 8. WhatsApp-automação / WhatsApp-
**GitHub:** RenatoBMota/WhatsApp-automa-o- e RenatoBMota/WhatsApp-  
**Stack:** Não explorado ainda  
**Status:** Repos mais antigos (jun/2026), possivelmente relacionados ao mercado-livre-promo

---

### 9. N8n-Renato / n8n
**GitHub:** RenatoBMota/N8n-Renato e RenatoBMota/n8n  
**Stack:** n8n  
**O que é:** Workflows n8n personalizados do Renato  
**Status:** Não explorados nesta sessão

---

### 10. Agenda-1
**GitHub:** RenatoBMota/Agenda-1 (privado)  
**Status:** Não explorado nesta sessão (mai/2026)

---

### 11. SCV / SCV-apk
**GitHub:** RenatoBMota/SCV e RenatoBMota/SCV-apk (privados)  
**Status:** Não explorados nesta sessão (mai/2026)

---

## Mapa de Conexões

```
Grupo Paragominas (home center)
├── Controle-de-Verba    → verbas de fornecedores, ERP, cobrança
└── LOGTRACK             → separação logística (R&J Logistics)

Plataformas SaaS / Comerciais
├── rbm-task             → gestão de tarefas/projetos (futuro SaaS)
├── Mentis               → sistema clínico para psicólogos (SaaS)
└── drp-intelligence-engine → DRP, forecasting, otimização

Automação / IA
├── mercado-livre-promo  → promoções ML → WhatsApp afiliado
├── agente-da-Treinar    → agendamento treinamentos fornecedores
├── N8n-Renato           → workflows n8n personalizados
└── awesome-n8n-templates → 655 templates n8n de referência

WhatsApp (aparece em múltiplos projetos)
├── rbm-task             → módulo whatsapp integrado
├── Mentis               → cobrança via WhatsApp Business API
├── mercado-livre-promo  → envio via whatsapp-web.js
└── WhatsApp-automa-o-   → projeto dedicado
```

---

## Preferências e Padrões

- **Linguagem:** sempre português do Brasil
- **Stack favorita:** Node.js ou Python (dependendo do projeto)
- **Infra:** VPS com Docker + Traefik
- **Automação:** n8n
- **WhatsApp:** tem experiência com whatsapp-web.js; catálogo recomenda migrar para Evolution API ou Meta Cloud API para uso em produção
- **CRM:** avaliando Frappe CRM / Twenty / Evo CRM (ver base-conhecimento.md)
- **Commits:** sempre em português, diretos ao ponto

---

## Arquivos importantes neste repo

- `base-conhecimento.md` — catálogo de 110 ferramentas OSS + análise dos repositórios + n8n templates
- `mercado-livre-promo/` — bot de promoções ML
- `awesome-n8n-templates/` — templates n8n para referência

---

## Tarefas em aberto (desta sessão)

- [ ] Explorar repos: WhatsApp-automação, WhatsApp-, N8n-Renato, n8n, Agenda-1, SCV, SCV-apk
- [ ] Decidir qual CRM adotar (Frappe CRM é o recomendado pelo catálogo)
- [ ] Migrar mercado-livre-promo de whatsapp-web.js para Evolution API
- [ ] Criar CLAUDE.md individual em cada repositório
