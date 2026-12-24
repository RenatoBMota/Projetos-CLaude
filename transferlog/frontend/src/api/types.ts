export type Perfil =
  | "ADMINISTRADOR"
  | "SUPERVISOR"
  | "LIDER_LOJA"
  | "OPERADOR"
  | "SEPARADOR"
  | "CONFERENTE"
  | "ANALISTA"
  | "AUDITORIA";

export function ehPerfilGerencial(perfil: Perfil | undefined): boolean {
  return perfil === "ADMINISTRADOR" || perfil === "SUPERVISOR" || perfil === "AUDITORIA";
}

export type StatusTransferencia =
  | "PENDENTE_SEPARACAO"
  | "EM_SEPARACAO"
  | "CARREGADO"
  | "EM_TRANSITO"
  | "RECEBIDO"
  | "CONFERIDO_OK"
  | "CONFERIDO_DIVERGENTE"
  | "FINALIZADO"
  | "CANCELADO";

export type TipoDivergencia = "FALTOU" | "SOBROU" | "QUEBRADO" | "PRODUTO_ERRADO";

export type TipoEvento =
  | "UPLOAD"
  | "SEPARACAO"
  | "CARREGAMENTO"
  | "RECEBIMENTO"
  | "CONFERENCIA"
  | "CANCELAMENTO"
  | "PONTO_CONTROLE";

export type Prioridade = "NORMAL" | "URGENTE";

export type StatusTratativa = "ABERTA" | "EM_ANDAMENTO" | "RESOLVIDA";

export interface Transportadora {
  id: string;
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  ativa: boolean;
}

export interface EventoAuditoria {
  id: string;
  tipo: TipoEvento;
  dataHora: string;
  observacao: string | null;
  usuario: { nome: string };
}

export interface Unidade {
  id: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnpj: string;
  tipo: "MATRIZ" | "FILIAL";
  ativa: boolean;
}

export function nomeUnidade(unidade: Pick<Unidade, "razaoSocial" | "nomeFantasia">): string {
  return unidade.nomeFantasia || unidade.razaoSocial;
}

export interface ItemTransferencia {
  id: string;
  codigoInterno: string;
  descricao: string;
  ncm: string;
  cfop: string;
  quantidade: number;
  separado: boolean;
  quantidadeConferida: number | null;
  divergenciaTipo: TipoDivergencia | null;
  divergenciaQtd: number | null;
  divergenciaObs: string | null;
  divergenciaFotos: string[];
}

export interface Transferencia {
  id: string;
  numeroNF: string;
  serie: string;
  numeroPedido: string;
  origemId: string;
  destinoId: string;
  origem: Unidade;
  destino: Unidade;
  dataPedido: string;
  dataEmissao: string;
  dataEmissaoConfiavel: boolean;
  valorTotal: string;
  qtdVolumes: number;
  pesoBruto: string;
  qtdSku: number;
  qtdItensTotal: number;
  status: StatusTransferencia;
  prioridade: Prioridade;
  transportadoraId: string | null;
  transportadora: Transportadora | null;
  valorFrete: string | null;
  veiculo: string | null;
  motorista: string | null;
  viagemNumero: string | null;
  numeroBonus: string | null;
  prazoPrevisto: string;
  tratativaStatus: StatusTratativa | null;
  tratativaResponsavelId: string | null;
  tratativaResponsavel: { id: string; nome: string } | null;
  tratativaPrazo: string | null;
  tratativaObservacao: string | null;
  transferenciaOrigemId: string | null;
  transferenciaOrigem: Transferencia | null;
  devolucoes: Transferencia[];
  protocolo: { id: string; numero: string } | null;
  itens: ItemTransferencia[];
  eventos: EventoAuditoria[];
  createdAt: string;
  otif?: { onTime: boolean | null; inFull: boolean | null; otif: boolean | null };
  causaAtraso?: string | null;
}

export interface UsuarioAutenticado {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  unidadeIds: string[];
}

export interface UsuarioListado {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  unidades: Array<{ unidadeId: string; unidade: Unidade }>;
}

export type TipoProtocolo = "PEDIDO" | "AJUSTE_GERENCIAL";

export type StatusProtocolo =
  | "IMPORTADO"
  | "PENDENTE"
  | "EM_ATENDIMENTO"
  | "PARCIALMENTE_ATENDIDO"
  | "CONCLUIDO"
  | "CANCELADO";

export type StatusProtocoloItem = "PENDENTE" | "PARCIAL" | "ATENDIDO" | "DIVERGENTE" | "CANCELADO";

export type TipoEventoProtocolo =
  | "IMPORTACAO"
  | "CONFIRMACAO_RECEBIMENTO"
  | "CORRECAO"
  | "ESTORNO"
  | "CANCELAMENTO_PROTOCOLO"
  | "CANCELAMENTO_ITEM";

export interface ProtocoloRecebimento {
  id: string;
  quantidadeRecebida: number;
  estorno: boolean;
  justificativa: string | null;
  usuario: { id: string; nome: string };
  createdAt: string;
}

export interface ProtocoloItem {
  id: string;
  codigoInterno: string;
  descricao: string;
  quantidadeSolicitada: number;
  quantidadeAtendida: number;
  quantidadePendente: number;
  status: StatusProtocoloItem;
  divergenciaTipo: TipoDivergencia | null;
  divergenciaQtd: number | null;
  divergenciaObs: string | null;
  recebimentos?: ProtocoloRecebimento[];
}

export interface ProtocoloHistoricoEntry {
  id: string;
  tipo: TipoEventoProtocolo;
  observacao: string | null;
  dataHora: string;
  usuario: { id: string; nome: string };
  protocoloItemId: string | null;
}

export interface ProtocoloImportacao {
  nomeArquivoOriginal: string;
  totalLinhas: number;
  quantidadeTotalSolicitada: number;
  resultadoValidacao: string[];
  createdAt: string;
}

export interface Protocolo {
  id: string;
  numero: string;
  tipo: TipoProtocolo;
  origemId: string;
  destinoId: string;
  origem: Unidade;
  destino: Unidade;
  responsavelId: string;
  responsavel: { id: string; nome: string };
  status: StatusProtocolo;
  itens: ProtocoloItem[];
  importacao?: ProtocoloImportacao;
  historico?: ProtocoloHistoricoEntry[];
  transferenciasConciliadas?: { id: string; numeroNF: string; serie: string; status: StatusTransferencia }[];
  tratativaStatus: StatusTratativa | null;
  tratativaResponsavelId: string | null;
  tratativaResponsavel: { id: string; nome: string } | null;
  tratativaPrazo: string | null;
  tratativaObservacao: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResultadoConciliacao {
  protocoloId: string;
  protocoloNumero: string;
  protocoloStatus: StatusProtocolo;
  itensAtendidos: Array<{
    codigoInterno: string;
    descricao: string;
    quantidade: number;
    status: StatusProtocoloItem;
    excedente: boolean;
  }>;
  itensForaDoProtocolo: Array<{ codigoInterno: string; descricao: string; quantidade: number }>;
}

export interface PreviaImportacaoProtocolo {
  linhas: { linha: number; codigoInterno: string; descricao: string; quantidade: number }[];
  totalLinhas: number;
  quantidadeTotalSolicitada: number;
  erros: string[];
  avisos: string[];
  arquivoPath: string;
  arquivoNomeOriginal: string;
}

export interface StatusCatalogoProdutos {
  totalProdutos: number;
  ultimaImportacao: { nomeArquivo: string; totalCodigos: number; usuarioNome: string; createdAt: string } | null;
}

export interface ResultadoImportacaoEstoque {
  totalCodigos: number;
  erros: string[];
}

export interface BacklogRota {
  origem: string;
  destino: string;
  protocolosAbertos: number;
  skusPendentes: number;
  quantidadePendente: number;
  maisAntigoDias: number;
}

export interface BacklogProtocolos {
  skusPendentes: number;
  skusAtendidos: number;
  protocolosAbertos: number;
  maisAntigo: { data: string; dias: number } | null;
  maisRecente: { data: string; dias: number } | null;
  porRota: BacklogRota[];
}

export interface DashboardOperacional {
  aguardandoSeparacao: number;
  carregadas: number;
  emTransito: number;
  aguardandoConferencia: number;
  comDivergencia: number;
  otifPercentual: number | null;
}
