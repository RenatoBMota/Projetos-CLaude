# Base de Conhecimento — Projetos Renato

> Gerado automaticamente. Atualizado em 2027-01-02.
> Fonte: CATALOGO_110_IAS.xlsx + repositórios do projeto.

---

## 1. Catálogo de 110 Ferramentas Open Source

**Fonte:** CATALOGO_110_IAS.xlsx — levantamento atualizado em 13/08/2026  
**Foco:** CRM, Vendas, Automação e IA para operação comercial

### Resumo por categoria

| Categoria | Qtd |
|---|---|
| CRM / ERP | 14 |
| Low-code / Dados / Web | 12 |
| Marketing / Captação | 12 |
| WhatsApp / Bots | 11 |
| Automação / Integrações | 10 |
| Helpdesk / Omnichannel | 10 |
| Analytics / BI | 9 |
| Infra / Segurança | 9 |
| Agendamento / Documentos | 8 |
| Projetos / Colaboração | 8 |
| IA local / RAG | 7 |
| **Total** | **110** |

### Tipos de licença

| Tipo | Qtd | Descrição |
|---|---|---|
| OSS tradicional | 61 | Licença open source reconhecida |
| Open-core | 34 | Núcleo aberto, módulos Enterprise pagos |
| Source-available | 6 | Código visível mas com restrições |
| OSS não oficial | 6 | Automatiza plataformas por caminho não oficial (risco) |
| Legado/arquivado | 3 | Projeto encerrado ou sem manutenção suficiente |

---

### Stack recomendada (Vendas + Leads Internet/Seguro)

| Camada | Principal | Alternativa | Função |
|---|---|---|---|
| CRM | **Frappe CRM** | Evo CRM / Twenty | Pipeline, contatos, tarefas e histórico |
| Atendimento | **Chatwoot** | Frappe Helpdesk | Caixa omnichannel e distribuição por agente |
| WhatsApp (oficial) | **Meta Cloud API** | — | Canal oficial e estável |
| WhatsApp (experimental) | **Evolution API** | WAHA | Integrações rápidas e testes |
| Automação | **Activepieces** | n8n | Follow-up, roteamento, alertas e sincronização |
| Qualificação | **Typebot** | HeyForm | Captura ZIP, financiamento, trade-in e agenda |
| Marketing | **Mautic** | listmonk | Nutrição, segmentação e reativação |
| Redes sociais | **Postiz** | Mixpost | Calendário e publicação social |
| Analytics | **Matomo + Metabase** | Umami | Origem, conversão, dashboards e gestão |
| IA | **Ollama + LibreChat** | AnythingLLM | IA local, scripts, busca e conhecimento |
| RAG | **Qdrant + Langflow** | Weaviate | Base vetorial e agentes com documentos |
| Infraestrutura | **Coolify** | CapRover / Dokploy | Deploy e gestão dos serviços |
| Segurança | **Authentik + Vaultwarden** | Keycloak | SSO, acessos e senhas |
| Monitoramento | **Uptime Kuma + Grafana** | Prometheus | Disponibilidade, métricas e alertas |
| Documentos | **DocuSeal / Documenso** | OpenSign | Assinatura e trilha de documentos |

> ⚠️ **Alerta WhatsApp:** Evolution API, WAHA, WPPConnect, whatsapp-web.js e Baileys operam por caminhos não oficiais. Para número principal de empresa, use **Meta WhatsApp Cloud API**.

---

### Destaques por categoria

#### CRM / ERP (14 ferramentas)
| # | Ferramenta | Prioridade | Licença | Complexidade |
|---|---|---|---|---|
| 1 | Evo CRM Community | 5 | OSS | Média/Alta |
| 2 | Twenty | 5 | AGPL-3.0 | Média |
| 3 | Frappe CRM | 5 | AGPL-3.0 | Média |
| 4 | EspoCRM | 4 | Open-core | Média |
| 5 | SuiteCRM | 4 | AGPL-3.0 | Alta |
| 6 | ERPNext | 4 | GPL-3.0 | Alta |
| 7 | Odoo Community | 4 | Open-core | Alta |
| 8 | Relaticle | 4 | AGPL-3.0 | Alta |
| 9 | Krayin CRM | 3 | MIT | Média |
| 10 | Dolibarr | 3 | GPL-3.0 | Média |
| 11 | Corteza | 3 | Apache-2.0 | Alta |
| 12 | Axelor Open Suite | 3 | Open-core | Alta |
| 13 | erxes | 3 | Open-core | Alta |
| 14 | CiviCRM | 2 | AGPL-3.0 | Alta |

#### WhatsApp / Bots (11 ferramentas)
- Evolution API, WAHA, WPPConnect, Typebot, Botpress, FlowiseAI, Rasa, BotMan, Chatwoot (bot), n8n (bot), Make (bot)

#### Automação / Integrações (10 ferramentas)
- n8n, Activepieces, Huginn, Windmill, Temporal, Prefect, Apache Airflow, Pipedream, Mage AI, Node-RED

#### Helpdesk / Omnichannel (10 ferramentas)
- Chatwoot, Frappe Helpdesk, Zammad, FreeScout, Fredesk, Rocket.Chat, Mattermost, Papercups, Helpdesk OSS, Glovo Helpdesk

#### IA local / RAG (7 ferramentas)
- Ollama, AnythingLLM, LibreChat, Langflow, Flowise, Qdrant, Weaviate

---

## 2. Projeto: Mercado Livre Promo Bot

**Localização:** `mercado-livre-promo/`  
**Stack:** Node.js + whatsapp-web.js + SQLite + node-cron

### Funcionalidades
- Busca promoções via API oficial do Mercado Livre
- Filtra por desconto mínimo configurável (padrão: 30%)
- Gera links de afiliado automáticos
- Banco SQLite local evita repost por 7 dias
- Agendador configurável (padrão: a cada 30 min)
- Horário de silêncio configurável
- Envio formatado para grupos WhatsApp

### Arquivos principais
| Arquivo | Função |
|---|---|
| `src/index.js` | Ponto de entrada; `--list-groups` lista grupos WA |
| `src/mercadolivre.js` | Busca e filtra promoções na API |
| `src/whatsapp.js` | Conexão via QR Code e envio de mensagens |
| `src/scheduler.js` | Agendador com horário de silêncio |
| `src/database.js` | SQLite para controle de duplicatas |
| `src/config.js` | Centraliza todas as configurações do `.env` |

### Configuração necessária
- `ML_CLIENT_ID` + `ML_CLIENT_SECRET` — Mercado Developers
- `ML_AFFILIATE_ID` — Programa de Afiliados ML
- `WHATSAPP_GROUP_IDS` — IDs dos grupos (descobrir com `--list-groups`)

---

## 3. Coleção: awesome-n8n-templates

**Localização:** `awesome-n8n-templates/`  
**Fonte:** github.com/enescingoz/awesome-n8n-templates  
**Total:** 655 workflows prontos para importar no n8n

### Categorias e quantidades

| Categoria | Workflows | Destaques |
|---|---|---|
| Sales & CRM | 85 | Lead qualification, enriquecimento, pipeline |
| Media | 73 | YouTube summary, vídeos UGC, imagens produto |
| Research | 51 | Web scraping, papers HuggingFace, Jina+OpenAI |
| Finance | 49 | Análise de ações, earnings, faturas, KYB |
| Knowledge Search | 41 | Chat com DB, RAG, busca em arquivos |
| AI Agents | 37 | Chatbots com memória, multi-LLM, Ollama |
| DevOps | 37 | Code review GitLab, GitHub digest, CI/CD |
| Recruiting | 32 | Triagem CVs, ATS signals, outreach |
| Messaging | 31 | Telegram bots, assistente pessoal, voz |
| Security | 29 | Email suspeito, DMARC, auditoria PDF |
| Email | 25 | Auto-resposta IA, triagem, aprovação humana |
| Productivity | 25 | Reuniões, Notion, Google Calendar |
| Customer Support | 20 | Sentimento, chatbot voz, roteamento |
| Documents | 19 | Markdown→PDF, extração, ETL |
| Data Sync | 14 | Airtable↔Sheets, Supabase, SQL |
| Ecommerce | 22 | WooCommerce, enriquecimento, leads |
| Marketing | 65 | Instagram DMs, blog posts, SEO, social |

### Workflows mais relevantes para CRM/Vendas
- `sales-crm/ai-inbound-lead-enrichment-icp-qualification-router`
- `sales-crm/ai-b2b-lead-qualifier-with-pre-ai-spam-gate`
- `sales-crm/ai-driven-lead-management-and-inquiry-automation-with-erpnext-n8n`
- `messaging/agentic-telegram-ai-bot-with-langchain-nodes-and-new-tools`
- `email/ai-powered-email-automation-for-business-summarize-respond-with-rag`
- `customer-support/ai-classify-and-route-incoming-messages`

---

## 4. Conexões entre projetos

```
Catálogo 110 ferramentas
    ├── CRM recomendado: Frappe CRM / Twenty / Evo CRM
    ├── Automação: n8n (655 templates disponíveis) / Activepieces
    └── WhatsApp: Evolution API / Meta Cloud API

Mercado Livre Promo Bot
    ├── Usa whatsapp-web.js (não oficial — risco de ban)
    ├── Pode migrar para Evolution API (catálogo recomenda)
    └── Pode integrar com n8n para workflows mais complexos

n8n Templates
    ├── Sales & CRM (85): conecta com Frappe CRM, EspoCRM, HubSpot
    ├── Messaging (31): Telegram, WhatsApp via n8n
    └── Marketing (65): Mautic, redes sociais, email
```
