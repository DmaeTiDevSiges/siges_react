

export interface ContractManager {
  id: string;
  contractId: string;
  managerId: string;
  isDeleted: boolean;
  role?: string;
  versionMode?: string;
  createdUserId?: string;
  createdAt?: string;
  deletedUserId?: string;
  deletedAt?: string;

  // UI helpers
  managerName?: string;
  managerAvatarUrl?: string;
  managerEmail?: string;
  isAdminSuper?: boolean;
}

export interface Contract {
  id: string;
  clientCompanyId?: string;
  clientDepartmentId?: string;
  providerCompanyId?: string;
  providerDepartmentId?: string;
  clientId?: string;
  description?: string;
  /** Descrição como está no banco, sem o sufixo "(empresa)" das listas; é a que se edita. */
  rawDescription?: string;
  object?: string; // New field
  isAvailable?: boolean;
  isDeleted?: boolean;
  code?: string;
  statusId?: number;
  createdUserId?: string;
  createdDate?: string;
  updatedUserId?: string;
  updatedDate?: string;
  deletedUserId?: string;
  deletedDate?: string;
  isDev?: boolean;
  version?: string;
  defaultOvAssetId?: string;
  defaultActivityId?: string;
  dateStart?: string;
  dateEnd?: string;
  totalValue?: number;
  isUseManus?: boolean; // Integration with Manus system
  isManualVisitStartEnd?: boolean; // Exige apontamento manual de início/fim da visita
  adServicesFactor?: number; // A/D padrão de serviços
  adMaterialsFactor?: number; // A/D padrão de materiais
  adKmFactor?: number; // A/D padrão do Km rodado

  // UI helpers
  clientCompanyName?: string;
  providerCompanyName?: string;
  clientDepartmentName?: string;
  providerDepartmentName?: string;
  clientName?: string;
  logoUrl?: string;
  providerCompanyCode?: string;
}

/** A/D padrão do contrato (fator multiplicador; 1 = sem ajuste). */
export interface ContractAdFactors {
  services: number;
  materials: number;
  km: number;
}

export interface Company {
  id: string;

  // Mapped from cfg_companies
  name: string; // description
  code: string; // code
  providerCompanyCode?: string; // provider_company_code (from v_companies)
  emailSuffix: string; // email_sufix
  logoPath: string; // img_file_path
  logoName: string; // img_file_name
  status: 'active' | 'inactive'; // is_available

  // UI helpers
  logoUrl: string; // Derived/Mapped

  // Virtual / Mock fields for UI compatibility until schema expansion
  category: string;
  phone: string;
  location: string;
  cnpj: string;

  contractCount: number;

  /** Processo de compra de materiais (cfg_companies.purchase_flow). */
  purchaseFlow?: 'approval' | 'direct';
}

export interface Client {
  id: string;
  name: string;
  code: string; // Used for CPF/CNPJ
  email?: string;
  mobile?: string;
  address?: string;
  logoPath: string;
  logoName: string;
  status: 'active' | 'inactive';
  logoUrl: string;
  category: string;
  contractCount: number;
  companyId?: string;
}


export interface ServiceHistoryItem {
  id: string;
  title: string;
  date: string;
  type: 'created' | 'status_change' | 'visit_started' | 'visit_ended' | 'intervention' | 'material' | 'observation';
  description?: string;
  userName?: string;
  userAvatarUrl?: string;
  assetCode?: string;
  assetDescription?: string;
  visitMask?: string;
  statusName?: string;
  statusColor?: string;
}

/**
 * Linha de orders_statuses_logs (Parte 1 — log global de situação).
 * Cada linha guarda o estado resultante (semântica NEW): statusId/statusAt
 * são o estado APÓS a mudança; createdAt (created_date) é quando a linha foi gravada.
 */
export interface OrderStatusLogItem {
  id: string;
  statusId: number;
  statusAt?: string | null;
  createdAt?: string | null;
  userId?: string | null;
  userName?: string;
  statusName?: string;
  statusIcon?: string;
  statusIconColor?: string;
  statusBgColor?: string;
  orderParentId?: string | null;
}

export interface Department {
  id: string;
  companyId: string;

  // Mapped from cfg_departments
  name: string; // description
  code: string; // code
  status: 'active' | 'inactive'; // is_available
  parentId?: string; // parent_id

  // UI helpers
  companyName?: string;
  parentName?: string;
}

export interface Team {
  id: string;
  departmentId: string;
  parentId?: string;

  // Mapped from cfg_teams
  name: string; // description
  code: string; // code
  status: 'active' | 'inactive'; // is_available
  sortOrder?: number; // sort_order
  isEvaluable?: boolean; // is_evaluable - controls if team can be evaluated

  // UI helpers
  departmentName?: string;
  companyName?: string;
  companyId?: string;
}

export interface UserStatus {
  id: number;
  description: string;
}

export interface SuspendedReason {
  id: number;
  description: string;
  departmentId?: string;
  isAvailable?: boolean;
}

export interface CauseReason {
  id: number;
  description: string;
}

// Tipos de custo veicular (rateio de aluguel) — cfg_vehicles_costs_types
export interface VehicleCostType {
  id: string;
  code: string;
  description: string;
  color?: string;
  isAvailable?: boolean;
}

/** users.work_regime: segunda a sexta ou dia sim, dia não. */
export type WorkRegime = 'SEG_SEX' | '12X36';

export interface User {
  id: string; // BigInt (Internal ID)
  uuid: string; // UUID (Auth ID)
  email: string;

  // Personal
  nameFull?: string;
  nameShort?: string;
  mobile?: string;
  mobileMask?: string;
  mobileFull?: string;
  mobileWhatsapp?: string;
  phone?: string;
  imgFilePath?: string;
  imgFileName?: string;
  latitude?: number;
  longitude?: number;
  trackerIntervalSeconds?: number;
  trackerHeartbeatAt?: string;
  /** Precisão horizontal da última posição, em metros (users_tracker.tracker_accuracy). */
  trackerAccuracy?: number;

  // Organization
  statusId?: number;
  teamId?: string;
  companyId?: string;
  departmentId?: string;
  profileId?: string;
  /** Só na gravação do perfil: '' remove o cargo. O cargo atual vem do diretório de cargos. */
  companyJobId?: string;
  teamIsEvaluable?: boolean;

  // Signature
  signatureImagePath?: string;
  signatureImageName?: string;
  signatureImageDataUrl?: string; // Used for upload flow only

  // Flags & Permissions
  isAdmin?: boolean;
  isAdminSuper?: boolean;
  isTeamLeader?: boolean;
  isAvailable?: boolean;
  isLoggedOutWithVisit?: boolean;
  shiftStart?: string;
  shiftEnd?: string;
  workRegime?: WorkRegime | null;
  /** Escala 12x36: um dia trabalhado (YYYY-MM-DD). */
  shiftReferenceDate?: string | null;

  // Operational
  isOvInProgress?: boolean;
  ovIdInProgress?: string;
  oIdInProgress?: string;
  opIdInProgress?: string;
  ovIdInProgressMask?: string;
  ovInProgressLeaderId?: number;
  oContractIdInProgress?: number;
  oTypeIdInProgress?: number;
  oTypeSubIdInProgress?: number;
  oPlanIdInProgress?: number;
  oAssetTagIdInProgress?: number;
  oUnitIdInProgress?: number;
  oSystemIdInProgress?: number;
  oSystemParentIdInProgress?: number;
  oUnitTypeIdInProgress?: number;
  oUnitTypeParentIdInProgress?: number;
  oObjectIdInProgress?: number;
  ovIdInProgressBigInt?: number;
  oIdInProgressBigInt?: number;
  opIdInProgressBigInt?: number;

  // Metadata
  createdAt: string;
  updatedAt?: string;

  // UI helpers
  statusName?: string;
  teamName?: string;
  companyName?: string;
  profileName?: string;
  avatarUrl?: string; // Derived
  /** Foto própria (não a imagem genérica). */
  hasPhoto?: boolean;
  /** Foto em tamanho suficiente para o detector de rosto (revisão de fotos). */
  avatarCheckUrl?: string;
  /** users.img_face_verified: null = não verificada, false = recusada. */
  imgFaceVerified?: boolean | null;
  imgFaceReason?: string | null;
  /** Entrada do updateProfile: a nova foto passou na verificação de rosto. */
  avatarFaceVerified?: boolean;
  companyLogoUrl?: string; // Derived
  notificationsAmount?: number;
  vehicleId?: string;
  permissions?: Permission[];
}

export interface Route {
  id: string;
  routeKey: string;
  routePath: string;
  description: string;
  icon?: string;
  parentId?: string;
  orderIndex: number;
  isAvailable: boolean;
  isVisibleToAdmin?: boolean;
}

export interface Permission {
  id: string;
  profileId: string;
  routeId: string;
  routeKey?: string; // Helper field from view/join
  routePath?: string; // Helper field from view/join
  routeDescription?: string; // Helper field from view/join
  resource?: string; // Helper for Profile management
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canSearch: boolean;
}

export interface Profile {
  id: string;
  companyId: string;
  departmentId?: string;
  description: string;
  isAvailable: boolean;
  createdAt: string;
  permissions?: Permission[];
}

export interface System {
  id: string;
  parentId?: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

export interface UnitDocumentType {
  id: string;
  description: string;
  isDeleted: boolean;
}

export interface UnitDocumentFields {
  typeId: string;
  title: string;
  /** YYYY-MM-DD */
  documentDate: string;
  /** YYYY-MM-DD */
  expiresAt?: string | null;
}

export interface UnitDocument extends UnitDocumentFields {
  id: string;
  unitId: string;
  typeDescription: string;
  /** Pasta no R2; o caminho completo é `filePath/fileName`. */
  filePath: string;
  fileName: string;
  originalFileName: string;
  fileSizeBytes: number;
  createdAt: string;
}

/** Manual de uso do SIGES (tela Ajuda). Não é o manual de equipamento (TechnicalManual). */
export interface HelpGuideFields {
  title: string;
  description: string;
  topic: string;
  /** Telas em que o "?" do topo abre este manual. */
  screens: string[];
  /** route_key: só vê quem pode criar nesta rota. `null` = todos. */
  permissionKey: string | null;
  isAvailable: boolean;
}

export interface HelpGuide extends HelpGuideFields {
  id: string;
  /** Pasta no R2; o caminho completo é `filePath/fileName`. */
  filePath: string;
  fileName: string;
  originalFileName: string;
  fileSizeBytes: number;
}

export type OrderBudgetStatus = 'draft' | 'waiting' | 'approved' | 'rejected' | 'cancelled';

/** O que foi aprovado: o orçamento enviado ou um novo, anexado na aprovação. */
export type OrderBudgetFinalSource = 'initial' | 'new';

export interface OrderBudgetValues {
  services: number;
  materials: number;
  vehicles: number;
}

export interface OrderBudgetFields {
  description: string;
  number: string;
  /** YYYY-MM-DD */
  budgetDate: string;
  /** YYYY-MM-DD */
  expiresAt: string | null;
  notes: string;
  initial: OrderBudgetValues;
}

export interface OrderBudgetDocument {
  id: string;
  title: string;
  /** Pasta no R2; o caminho completo é `filePath/fileName`. */
  filePath: string;
  fileName: string;
  originalFileName: string;
  fileSizeBytes: number;
  /** `initial` = anexado no rascunho; `final` = novo orçamento anexado na aprovação. */
  stage: 'initial' | 'final';
}

/** Orçamento da OS. `final` só existe depois de aprovado. */
export interface OrderBudget extends OrderBudgetFields {
  id: string;
  orderId: string;
  companyId: string;
  companyDescription: string;
  status: OrderBudgetStatus;
  final: OrderBudgetValues | null;
  /** Só no aprovado. */
  finalSource: OrderBudgetFinalSource | null;
  /** Última inclusão/alteração do orçamento final, em análise ou depois de rejeitado. */
  finalProposedAt?: string;
  /** Último aviso aos gestores sobre o orçamento final. */
  finalNotifiedAt?: string;
  decisionComments: string;
  submittedAt?: string;
  submittedBy?: string;
  decidedAt?: string;
  decidedBy?: string;
  /** Só no cancelado (rejeitado que não será mais corrigido). */
  cancelComments?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  documents: OrderBudgetDocument[];
}

/** Orçamento na aba Orçamentos de Gestão: com a OS e o contrato. */
export interface OrderBudgetOverview extends OrderBudget {
  orderMask: string;
  /** Códigos da OS para o selo (vazios quando a OS não está em v_orders para o usuário). */
  orderTypeCode: string;
  orderTypeSubCode: string;
  orderObjectCode: string;
  orderPriorityCode: string;
  contractId: string | null;
  contractDescription: string;
}

export interface UnitType {
  id: string;
  parentId?: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

export interface Unit {
  id: string;
  /** Legado derivado: clientes_ids[0] quando disponível */
  clientId?: string;
  /** Fonte autoritativa do app novo (Fase 1B). Array com 1 cliente em modo single-client. */
  clientsIds: string[];
  description: string;
  code: string;
  installationCodePowerSupply: string;
  addressFull: string;
  latitude?: number;
  longitude?: number;
  unitTypeParentId: string;
  unitTypeId: string;
  typeName?: string;
  subTypeName?: string;
  systemParentId: string;
  systemId: string;
  systemParentName?: string;
  systemName?: string;
  imgFilePath?: string;
  imgFileName?: string;
  statusId: string;
  statusName?: string;
  logoUrl?: string;
  descriptionFull?: string;
  clientName?: string;
}

export interface Vehicle {
  id: string;
  description: string;
  plates: string;
  model: string;
  brand: string;
  color: string;
  year: string;
  isAvailable: boolean;
  /** Fator multiplicador de desconto do veículo (1 = sem desconto). */
  discount?: number;
  /** Company dona do veículo (avatar da empresa nos cards de contratos/apuração). */
  companyId?: string;
}

/** Company de cada veículo — usada para exibir o avatar da empresa nos cards. */
export interface VehicleCompanyInfo {
  vehicleId: string;
  companyId?: string;
  companyName?: string;
  companyLogoUrl?: string;
}

export interface Activity {
  id: string;
  companyId?: string;
  departmentId?: string;
  code: string;
  description: string;
  isAvailable: boolean;
  isDeleted?: boolean;
  linkedOrderTypeIds?: string[]; // IDs of order types linked to this activity
  linkedOrderSubTypeIds?: string[]; // IDs of order sub-types linked to this activity
}

export interface OrderTypeActivity {
  id: string;
  orderTypeId: string;
  activityId: string;
  isAvailable: boolean;
}

export interface OrderVisitAssetActivity {
  id: string;
  orderVisitAssetId: string;
  activityId: string;
  isDeleted: boolean;
  createdUserId?: string;
  createdAt?: string;
  maintenancePlanId?: string;
  status?: 'OK' | 'NOK' | 'NA' | null;
  imgFilePath?: string;
  imgFilesNames?: any; // JSONB
  comments?: string;

  // View fields
  activityDescription?: string;
  activityCode?: string;
}

export interface MaintenancePlan {
  id: string;
  code: string;
  description: string;
  assetTypeId?: string;
  isAvailable: boolean;
  isDeleted: boolean;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  deletedUserId?: string;
  deletedAt?: string;
}

export interface MaintenancePlanSection {
  id: string;
  maintenancePlanId: string;
  description: string;
  isAvailable: boolean;
  isDeleted: boolean;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  deletedUserId?: string;
  deletedAt?: string;
  orderIndex?: number;
}

export interface MaintenancePlanSectionActivity {
  id: string;
  maintenancePlanSectionId: string;
  activityId: string;
  isAvailable: boolean;
  isDeleted: boolean;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  deletedUserId?: string;
  deletedAt?: string;
  orderIndex?: number;
  description?: string;
  commentsDefault?: string;
  // view fields
  activityDescription?: string;
  activityCode?: string;
}

export interface Service {
  id: string;
  code: string;
  description: string;
  unit: string;
  isAvailable: boolean;
}

export interface Material {
  id: string;
  code: string;
  description: string;
  unit: string;
  priceUnit: number;
  companyId?: string;
  balance?: number;
  fingerPrint?: string;
  isAvailable: boolean;
  statusId?: number;
  statusDescription?: string;
  typeId?: number;
  typeDescription?: string;
  warehouseId?: string;
  initialQuantity?: number;
  minStock?: number;
  costAvg?: number;
  /** Saldo somado dos almoxarifados (v_materials.total_stock). */
  totalStock?: number;
}

export interface OrderVisitAssetMaterial {
  id: string;
  ovaId: string;
  orderVisitAssetId?: string; // alias returned by dataService (ova_id)
  materialId: string;
  amount: number;
  valueUnit: number;
  valueTotal: number;
  discount: number; // 0 = Addition, 1 = Discount
  comments?: string; // detalhes do lançamento (ex.: NF e fornecedor)
  /** Quantidade aguardando nota fiscal (compra direta). */
  stockPendingQty?: number;
  /** Valor digitado por alguém: a baixa por nota não o sobrescreve. */
  isPriceManual?: boolean;
  isDeleted: boolean;
  createdUserId?: string;
  createdAt?: string;

  // View fields
  materialDescription?: string;
  materialCode?: string;
  materialUnit?: string;
}

export interface ContractService {
  id: string;
  contractId: string;
  serviceId: string;
  valueUnit: number;
  discount: number;
  amount: number;
  valueTotal: number;
  isAvailable: boolean;
  isDeleted: boolean;
  versionMode: string;

  // UI helpers
  serviceDescription?: string;
  serviceCode?: string;
  serviceUnit?: string;
}
export interface Priority {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
  color?: string; // e.g., hex code for high/medium/low visual cues
}
export interface OrderType {
  id: string;
  departmentId: string;
  code: string;
  description: string;
  isAvailable: boolean;
  color?: string;

  // UI helpers
  departmentName?: string;
}

export interface OrderSubType {
  id: string;
  orderTypeId: string;
  departmentId?: string;
  parentId?: string;
  code: string;
  description: string;
  isAvailable: boolean;
  linkedActivityIds?: string[];
}

export interface OrderPlan {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
  color?: string;
}

export interface OrderObject {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

export interface AssetType {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
  namingPattern?: string;
}

export interface AssetStatus {
  id: string;
  code: string;
  description: string;
  color?: string;
  isAvailable: boolean;
}

export interface AssetPriority {
  id: string;
  code: string;
  description: string;
  color: string;
  isAvailable: boolean;
}

export interface AssetTag {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
  unit_id: number;
  /** Sistema (subsistema) da unidade (v_units_assets_tags.system_id → cfg_systems.id) */
  system_id?: number | null;
  /** Sistema pai da unidade (v_units_assets_tags.system_parent_id → cfg_systems.id) */
  system_parent_id?: number | null;
  asset_tag_id: number;
  asset_tag_sub_id?: number | null;
  unit_description?: string;
  client_name?: string;
  asset_tag_tag_sub_description?: string;
}

export interface AssetTagSub {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

/** Onde o ativo está dentro de uma posição (ex.: SUC, REC). */
export interface AssetTagSubLocation {
  id: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

/** Situação de um ativo no fim de um dia (hoje: até agora). */
export interface DailyAvailabilityDay {
  /** "2026-12-26" */
  day: string;
  /** null = ainda não havia informe. */
  isAvailable: boolean | null;
  /** Peso do ativo no setor naquele dia (0 a 1). */
  rate: number;
  /** false = ativo já excluído naquele dia. */
  isCountable: boolean;
  /** Informe que definiu a situação; anterior ao dia quando ela se repete. */
  reportedAt: string | null;
  /** Peso presumido: dia anterior ao registro das mudanças de peso. */
  isEstimated: boolean;
  /** Início da parada, quando indisponível. */
  since: string | null;
  reason: string | null;
  comments: string | null;
}

/** Um ativo com a situação de cada dia do mês. */
export interface DailyAvailabilityAsset {
  id: string;
  unitId: string;
  unitDescription: string;
  unitTypeParentId: string | null;
  subDescription: string;
  days: DailyAvailabilityDay[];
}

/** Informe de disponibilidade de um setor, montado no toque em "Salvar". */
export interface AvailabilityReport {
  /** Identifica o informe: reenviar não duplica. */
  offlineUuid: string;
  /** Texto que identifica o informe na tela de pendências. */
  label?: string;
  /** Passou pela fila do aparelho (marca `is_offline` no banco). */
  queued?: boolean;
  /** Horário do aparelho no toque, em São Paulo. */
  reportedAt: string;
  unitAssetTagId: string;
  unitId: number;
  assetTagId: number;
  assetTagSubId: number | null;
  isAvailable: boolean;
  reasonId?: string;
  comments?: string;
  reportedById: string;
  reportedLatitude: number | null;
  reportedLongitude: number | null;
  unitLatitude: number | null;
  unitLongitude: number | null;
  unitReportedDistance: number | null;
  providerCompanyId?: number;
  isWeb: boolean;
  /** Mensagem de WhatsApp; null quando não há o que avisar. */
  notification: { message: string; systemParentId: string | number | null } | null;
}

export interface AvailabilitySubmitResult {
  id: number;
  /** false = há informe mais recente: este ficou só no histórico. */
  applied: boolean;
  /** true = guardado no aparelho para envio posterior. */
  queued?: boolean;
}

export interface AssetAttribute {
  id: string;
  assetTypeId: string;
  fieldKey: string;
  label: string;
  dataType: 'text' | 'number' | 'date' | 'boolean' | 'select';
  unit?: string;
  decimals?: number;
  required: boolean;
  orderIndex: number;
  colSpan?: number;
  isAvailable: boolean;
  selectOptions?: { value: string; label: string }[];
  selectOptionsGroupId?: string | null;
}

/**
 * Nó do organograma de estrutura da unidade (setores).
 * Origem: cfg_units_assets_tags (com parent_id da migration 20260929).
 */
export interface UnitStructureNode {
  id: string;
  unitId: string;
  /** id de cfg_assets_tags (setor global) — null quando não atribuído */
  assetTagId: number | null;
  /** id de cfg_assets_tags_subs (posição) — null quando não atribuído */
  assetTagSubId: number | null;
  /** Nome exibido no organograma (asset_tag_tag_sub_description ou fallbacks) */
  name: string;
  code?: string | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  isAvailable: boolean | null;
  /** Raiz da cascata de disponibilidade que dirige este nó (quando sob cascata) */
  cascadeParentId?: string | null;
  /** Contagem de posições/itens abaixo do nó (preenchida opcionalmente pelo serviço) */
  childrenCount?: number;
  /** Vínculos secundários (pais além do primário) com ordenação para renderização */
  secondaryLinks?: Array<{ parentId: string; sortOrder: number }>;
  /** Lista de ids dos pais secundários (para navegação rápida) */
  secondaryParentIds?: string[];
}

export interface AssetAttributeGroup {
  id: string;
  group: string;
  description?: string;
  isAvailable: boolean;
  parentId?: string | null;
}

export interface AssetAttributeGroupOption {
  id: string;
  groupId: string;
  group: string;
  description?: string;
  isAvailable: boolean;
  parentId?: string | null;
}

export interface AssetAttributeValue {
  assetId: string;
  fieldKey: string;
  value: string;
}

export interface TypeAttributeConfig {
  id: string;
  attributeId: string;
  fieldKey: string;
  label: string;
  dataType: 'text' | 'number' | 'date' | 'boolean' | 'select';
  unit?: string;
  decimals?: number;
  isRequired: boolean;
  orderIndex: number;
  colSpan: number;
  isAvailable: boolean;
  selectOptions?: { value: string; label: string }[];
  selectOptionsGroupId?: string | null;
    /** Atributo excluído no catálogo, ainda vinculado ao tipo. */
    isDeleted?: boolean;
}

export interface AssetAlert {
  id: string;
  assetId: string;
  oTypeId?: string;
  priorityId?: string;
  description?: string;
  isDone: boolean;
  ovaId?: string;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  isDeleted: boolean;
  deletedUserId?: string;
  deletedAt?: string;

  // UI helpers
  orderTypeName?: string;
  priorityName?: string;
  priorityColor?: string;
  resolvedAt?: string;
  assetDescription?: string;
  assetCode?: string;
  assetStatusName?: string;
  assetStatusColor?: string;
  clientName?: string;
  unitDescription?: string;
  tagName?: string;
  tagSubName?: string;
  imgFilePath?: string;
  imgFileName?: string;
  systemParentName?: string;
  assetTypeName?: string;
  location?: string;

  // Link to OS
  orderId?: string;
  orderMask?: string;
}

export interface Asset {
  id: string;
  clientId?: string;
  clientName?: string;
  companyId?: string;
  unitId?: string;
  unitDescriptionFull?: string;
  code: string;
  description: string;
  statusId?: string;
  statusCode?: string;
  statusDescription?: string;
  statusColor?: string;
  tagId?: string;
  tagName?: string;
  tagSubId?: string;
  tagSubName?: string;
  /** O Setor / Posição da unidade exige a leitura do registrador (v_assets.unit_asset_tag_requires_recorder). */
  unitAssetTagRequiresRecorder?: boolean;
  tagSubLocationId?: string;
  tagSubLocationCode?: string;
  tagSubLocationDescription?: string;
  statusAt?: string;
  typeId?: string;
  searchable?: string;
  comments?: string;
  brand?: string;
  model?: string;
  serial?: string;
  power?: number;
  powerUnit?: string;
  voltage?: string;
  amperage?: string;
  poles?: number;
  voltageUnit?: string;
  amperageUnit?: string;
  polesUnit?: string;
  rotation?: number;
  rotationUnit?: string;
  serviceFactor?: number;
  pressureMax?: number;
  pressureMin?: number;
  pressureOperation?: number;
  pressureUnit?: string;
  flowRateMax?: number;
  flowRateMin?: number;
  flowRateOperation?: number;
  flowRateUnit?: string;
  rotorDiameter?: number;
  rotorDiameterUnit?: string;
  priorityId?: number;
  materialId?: string;
  materialCode?: string;
  materialDescription?: string;
  materialUnit?: string;
  acquisitionAt?: string;
  location?: string;
  weight?: number;
  weightUnit?: string;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  isDeleted?: boolean;
  deletedUserId?: string;
  deletedAt?: string;
  couplingModelId?: number;
  acquisitionValue?: number;
  versionMode?: string;
  imgFilePath?: string;
  imgFileName?: string;
  imgUrl?: string;
  unitAssetTagId?: string;
  companyOwnerId?: string;
  imgFileNameThumb?: string;
  attributeValues?: Record<string, string>;
}

export interface AssetMaterial {
  id: string;
  assetId: string;
  materialId: string;
  amount: number;
  brandModel?: string;
  serial?: string;
  location?: string;
  isOriginal: boolean;
  // Joined fields from v_assets_materials
  materialCode?: string;
  materialDescription?: string;
  materialUnit?: string;
}

export interface UserNotification {
  id: string;
  userIdTo: string;
  userIdFrom?: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
  tableId?: string;
  materialId?: string;
  imgUrl?: string;
  orderId?: string; // o_id
  ovId?: string; // ov_id
  activityId?: string;
  companyId?: string;
  tokenFcm?: string;
  imgFilePath?: string;
  imgFileName?: string;
  userFromNameShort?: string;
  pageTarget?: string;
  versionMode?: string;
  userToWhatsapp?: string;

  // UI helpers
  relatedUserName?: string;
  relatedUserAvatarUrl?: string;
  /** Remetente tem foto própria (sem ela, relatedUserAvatarUrl é a imagem genérica). */
  relatedUserHasPhoto?: boolean;
  relatedUserIsAvailable?: boolean;
  relatedUserOvIdInProgress?: number;
}

// Deprecated: Use Notification instead
export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  createdAt: string;
  isRead: boolean;
}

export interface Order {
  id: string;
  uid?: string;
  orderMask?: string; // order_mask

  // Relations
  clientId?: string;
  companyId?: string;
  unitId?: string;
  departmentId?: string;
  providerDepartmentId?: string;

  typeId?: string;
  typeCode?: string;
  typeSubId?: string;
  typeSubCode?: string;

  objectId?: string;
  objectCode?: string;
  objectDescription?: string;

  priorityId?: string;
  priorityCode?: string;
  teamId?: string;
  contractId?: string;
  planId?: string;
  statusId?: number;
  statusAt?: string;

  // Requester
  requesterName?: string;
  requesterNameShort?: string;
  requesterPhone?: string;
  requesterTeamId?: string;
  requesterTeamCode?: string;
  requestedAt?: string;

  // Details
  requestedServices?: string; // Description
  /** Documento externo / processo administrativo que originou a SS (herdado pelas OS filhas). */
  requestedServicesDoc?: string;

  // Values
  totalValue?: number;
  materialsValue?: number;
  servicesValue?: number;
  vehiclesValue?: number;

  // System/Assets
  systemId?: string;
  systemParentId?: string;
  assetTagId?: string; // Setor
  assetTagSubId?: string;

  // Location snapshot
  unitLatitude?: number;
  unitLongitude?: number;

  // Meta
  createdUserId?: string;
  createdAt?: string;
  updatedAt?: string;

  teamCode?: string;
  causeReasonDescription?: string;
  causeReasonId?: number | null;
  /** Motivo da suspensão, vindo da última visita que suspendeu a OS (ver services/orders/suspendedReasons.ts). */
  suspendedReasonDescription?: string;
  /** SS: empresas das OS geradas por ela (logos no cartão). */
  orderCompanies?: { id: string; name: string; logo?: string }[];
  cancelReasonId?: string;
  cancelReasonDescription?: string;
  cancelComments?: string;
  canceledTeamCode?: string;
  canceledUserNameShort?: string;

  imgFilePath?: string;
  imgFileName?: string;
  imgFilesNames?: string[];
  images?: string[]; // Array of image filenames to be saved (max 4)

  // UI Helpers
  clientName?: string;
  unitDescription?: string;
  unitDescriptionFull?: string;
  typeName?: string;
  statusName?: string;
  statusDescription?: string;
  statusIcon?: string;
  statusColor?: string; // Renamed for internal use, but mapping will change
  iconColor?: string;
  statusBackgroundColor?: string;
  borderColor?: string;
  progress?: string;
  priorityName?: string;
  priorityDescription?: string;
  priorityColor?: string;
  typeColor?: string;
  typeIcon?: string;
  typeDescription?: string;
  typeSubDescription?: string;
  unitName?: string;
  unitCode?: string;
  assetId?: string;
  assetName?: string;
  assetTagDescription?: string;
  assetTagSubDescription?: string;
  createdDate?: string;
  updatedDate?: string;
  date?: string;
  parentId?: number | null;
  teamLeaderId?: string;
  ovCounter?: number;
  subInfo?: string;
  branch?: string;
  title?: string;
  category?: string;
  description?: string;
  team?: string;
  isNotifying?: boolean;
  teamDescription?: string;
  responsible?: string;
  responsibleAvatar?: string;
  phone?: string;
  status?: string;
  type?: string;
  systemDescription?: string;
  providerLogo?: string | null;
  providerCompanyName?: string;
  providerCompanyId?: string;
  contractDescription?: string;
  planDescription?: string;
  teamLeaderNameShort?: string;
  teamLeaderLatitude?: number;
  teamLeaderLongitude?: number;
  teamLeaderAvatarUrl?: string;
  teamLeaderIsAvailable?: boolean;
  teamLeaderOvIdInProgress?: number;
  unitAvatarUrl?: string;
  unitAssetTagDescription?: string;
  unitAssetTagSubDescription?: string;
  unitAssetTagId?: string;
  providerCompanyImgFilePath?: string;
  providerCompanyImgFileName?: string;
}

/** Último estorno da aprovação financeira da visita (orders_visits.ov_costs_reverted_*). */
export interface VisitCostsRevert {
  revertedAt: string;
  revertedUserId: string | null;
  reason: string | null;
}

export interface OrderVisit {
  id: string;
  oId: string;
  ovMask: string;
  ovStatusId: number;
  ovStatusAt?: string;
  ovCreatedAt: string;
  ovCreatedUserId: string;
  ovUpdatedAt?: string;
  ovUpdatedUserId?: string;
  ovStartedAt?: string;
  ovEndedAt?: string;
  ovTeamLeadId: string;
  isManualVisitStartEnd?: boolean; // Vem do contrato da OS
  ovComments?: string;
  ovProcessingId: number;
  ovOStatusId?: number;
  ovOStatusDescription?: string;
  ovOSuspendedReasonId?: number;
  ovOSuspendedReasonDescription?: string;

  // Mapped from cfg_orders_visits_processing (frontend-side join option)
  processingIcon?: string;
  processingIconColor?: string;
  processingBgColor?: string;

  // UI Helpers / View fields
  orderMask?: string;
  statusDescription?: string;
  processingDescription?: string;
  teamLeaderName?: string;
  teamLeadAvatarUrl?: string;
  unitDescription?: string;
  unitId?: string;
  systemDescription?: string;
  clientName?: string;
  clientAddress?: string;
  assetTagId?: string;
  assetTagSubId?: string;
  assetTagDescription?: string;
  assetTagSubDescription?: string;
  requestedServices?: string;
  progress?: number;
  ovDurationHours?: number;
  contractId?: string;
  servicesValue?: number;
  materialsValue?: number;
  vehiclesValue?: number;
  totalValue?: number;
  companyId?: string;
  providerCompanyId?: string;
  providerCompanyName?: string;
  providerLogo?: string | null;
  providerDepartmentId?: string;
  isFiled?: boolean;
  teamCode?: string;
  priorityId?: string;
  priorityCode?: string;
  priorityColor?: string;
  priorityDescription?: string;
  /** Tipo e subtipo da OS (códigos), ex.: COR / PRE. */
  typeCode?: string;
  typeSubCode?: string;
  /** Finalidade da OS (código), ex.: SRV. */
  objectCode?: string;
  oRequesterName?: string;
  oRequesterPhone?: string;
  contractDescription?: string;
  contractObject?: string;
  planDescription?: string;
  oReasonDescription?: string;
  oCauseDescription?: string;
  observation?: string;
  ovAssetsAmount?: number;
  ovAssetsReportedAmount?: number;
  ovAssetsDraftAmount?: number;
  ovAssetsRevisedAmount?: number;
  ovAssetsDisapprovedAmount?: number;
  ovAssetsApprovedNoFiledAmount?: number;
  ovAssetsApprovedFiledAmount?: number;
  ovAssetsApprovedAmount?: number;

  // Approval audit trail (from v_orders_visits)
  reportedAt?: string;
  reportedUserId?: string;
  reportedUserNameShort?: string;
  revisedAt?: string;
  revisedUserId?: string;
  revisedUserNameShort?: string;
  disapprovedAt?: string;
  disapprovedUserId?: string;
  disapprovedUserNameShort?: string;
  approvedAt?: string;
  approvedUserId?: string;
  approvedUserNameShort?: string;
  approvedFiledAt?: string;
  approvedFiledUserId?: string;
  approvedFiledUserNameShort?: string;

  // Signatures
  ovSignatureLeaderPath?: string;
  ovSignatureLeaderName?: string;
  ovSignatureLeaderAt?: string;
  ovSignatureRequesterPath?: string;
  ovSignatureRequesterName?: string;
  ovSignatureRequesterAt?: string;

  // Financial approval (costs)
  ovCostsStatus?: 'pending' | 'waiting' | 'approved' | 'rejected' | null;
  ovCostsWaitingAt?: string | null;
  ovCostsWaitingUserId?: string | null;
  ovCostsApprovedAt?: string | null;
  ovCostsApprovedUserId?: string | null;
  ovCostsApprovedUserNameShort?: string | null;
  ovCostsRejectedAt?: string | null;
  ovCostsRejectedUserId?: string | null;
  ovCostsRejectedUserNameShort?: string | null;
  ovCostsRejectionReason?: string | null;
  // Snapshot da aprovação financeira (20261025): valores no momento da decisão
  ovCostsApprovedTotal?: number | null;
  ovCostsApprovedServices?: number | null;
  ovCostsApprovedMaterials?: number | null;
  ovCostsApprovedVehicles?: number | null;
  ovCostsVehiclePending?: boolean | null;
  ovCostsVehicleEstimated?: number | null;

  // Chat status
  chatStatus?: 'open' | 'closed';
  chatClosedAt?: string;
  chatClosedUserId?: string;
  chatCreatedUserId?: string;
  hasOpenChat?: boolean;
}

/** Cargo de uma empresa (cfg_companies_jobs). */
export interface CompanyJob {
  id: string;
  companyId: string;
  code: string;
  description: string;
  isAvailable: boolean;
}

/** Cargos da época em cada etapa do quadro de aprovações da visita (id do cargo). */
export interface VisitApprovalJobs {
  reported: string | null;
  revised: string | null;
  disapproved: string | null;
  approved: string | null;
  approvedFiled: string | null;
}

/** Cargos cadastrados e o cargo atual de cada usuário (userId → jobId). */
export interface JobDirectory {
  jobs: CompanyJob[];
  userJobs: Record<string, string>;
}

export interface OrderVisitTeam {
  id: string;
  ovId: string;
  userId: string;
  isLeader: boolean;
  orderId: number;
  /** Cargo da época. Ausente em membro "tmp:" (incluído sem internet) ou em cópia antiga do aparelho. */
  companyJobId?: string | null;

  // UI Helpers
  userName?: string;
  userAvatarUrl?: string;
  userIsAvailable?: boolean;
}

export interface OrderVisitVehicle {
  id: string;
  ovId: string;
  vehicleId: string;
  recorderStart?: number;
  recorderEnd?: number;
  amount?: number;
  valueUnit?: number;
  discount?: number; // A/D (fator)
  valueTotal?: number;
  createdUserId?: string;
  createdAt: string;

  // Origem do valor: 'odometer' (Km × value_unit do contrato vigente),
  // 'rental' (rateio do aluguel mensal) e 'variable' (rateio das
  // despesas variáveis) — as duas últimas só leitura, geradas pela
  // apuração mensal. 'idle' = registro manual de ociosidade do veículo
  // parado (contrato só-aluguel): amount 1 × mensalidade, sem odômetro,
  // excluído do total produtivo da visita (extraível no financeiro).
  costType?: 'odometer' | 'rental' | 'variable' | 'rate' | 'idle';

  // Fotos do odômetro (comprovação da leitura de Km inicial e final)
  odometerStartImgPath?: string | null;
  odometerStartImgName?: string | null;
  odometerEndImgPath?: string | null;
  odometerEndImgName?: string | null;

  // UI Helpers
  description?: string;
  plates?: string;
  model?: string;
  unit?: string;
}
export interface OrderVisitService {
  id: string;
  ovId: string;
  serviceId?: string; // cfg_services.id
  valueUnit: number;
  amount: number;
  discount: number;
  valueTotal: number;
  comments?: string; // detalhes do lançamento (ex.: NF e prestador de serviço)
  versionMode: string;
  createdUserId?: string;
  createdAt?: string;

  // UI Helpers (from view)
  serviceDescription?: string;
  serviceCode?: string;
  serviceUnit?: string;
  contractId?: string;
}


export interface OrderVisitAsset {
  id: string;
  ovId: string;
  assetId: string;
  isMoved?: boolean;
  beforeClientId?: string;
  afterClientId?: string;
  beforeUnitId?: string;
  afterUnitId?: string;
  beforeUnitAssetTagId?: string;
  afterUnitAssetTagId?: string;
  beforeStatusId?: string;
  afterStatusId?: string;
  beforeLocation?: string;
  afterLocation?: string;
  beforeTagId?: string;
  afterTagId?: string;
  beforeTagSubId?: string;
  afterTagSubId?: string;
  beforeTagSubLocationId?: string;
  afterTagSubLocationId?: string;
  beforePriorityId?: number;
  afterPriorityId?: number;
  isFiled?: boolean;
  movedComments?: string;
  clientId?: string;
  createdUserId?: string;
  createdAt?: string;
  maintenancePlanId?: string;
  maintenancePlanProgress?: number;
  hasRecorder?: boolean;
  beforeRecorder?: number | null;
  afterRecorder?: number | null;
  /** O Setor / Posição de origem, na unidade, exige a leitura do registrador. */
  recorderRequired?: boolean;
  /** Motivo de não informar a leitura exigida. */
  recorderWaiverReason?: string | null;
}

/** Última marcação do registrador de um Setor / Posição da unidade. */
export interface LastRecorderReading {
  value: number;
  at: string | null;
}

export interface OrderVisitAssetView extends OrderVisitAsset {
  /** Só no detalhe do relatório. null = nenhuma; undefined = não foi possível saber. */
  lastRecorderReading?: LastRecorderReading | null;
  /** Unidade de operação do setor de origem (h, km, m³); só no detalhe do relatório. */
  recorderUnit?: string | null;
  code?: string;
  description?: string;
  brand?: string;
  model?: string;
  serial?: string;
  assetTypeId?: string;
  location?: string;
  unitId?: string; // asset's current unit (from joined asset data)
  beforeUnitDescription?: string;
  afterUnitDescription?: string;
  beforeStatusDescription?: string;
  afterStatusDescription?: string;
  beforeTagDescription?: string;
  beforeTagSubDescription?: string;
  oTeamLeaderNameShort?: string;
  ovMask?: string;
  orderMask?: string;
  // UI Helpers
  imgUrl?: string;
  afterImgUrl?: string;
  initialPhotoUrls?: string[];
  finalPhotoUrls?: string[];
  beforeImgFilesNames?: string[];
  afterImgFilesNames?: string[];
  oCompanyId?: string;
  orderTypeId?: string;
  beforeComments?: string;
  afterComments?: string;
  afterTagDescription?: string;
  afterTagSubDescription?: string;
  beforeTagSubLocationCode?: string;
  afterTagSubLocationCode?: string;
  afterUnitAssetTagDescription?: string;
  afterStatusAt?: string;
  beforeStatusAt?: string;
  afterStatusColor?: string;
  clientName?: string;
  beforeClientName?: string;
  afterClientName?: string;
  processingId?: number;
  processingDescription?: string;
  reportedUserId?: string;
  reportedAt?: string;
  disapprovedUserId?: string;
  disapprovedAt?: string;
  disapprovedNotes?: string;
  approvedUserId?: string;
  approvedAt?: string;
  beforeStatusColor?: string;
  reportedUserNameShort?: string;
  activitiesDescription?: string;
  oContractId?: string;
  // Custos do ativo na visita: materiais são dele; serviços e transporte, rateio do banco.
  servicesValue?: number;
  materialsValue?: number;
  vehiclesValue?: number;
  totalValue?: number;
}

export interface AssetHistoryItem {
  processingId?: number; // etapa do ativo na visita (5 = aprovado)
  processingDescription?: string;
  id: string; // From v_orders_visits_assets.id (or ov_id if grouping)
  type: string; // o_type_description
  title: string; // o_type_sub_description || o_type_description
  description: string; // before_comments or after_comments or details
  date: string; // ov_ended_at || ov_started_at
  user?: string; // o_team_leader_name_short
  team?: string; // o_team_code
  color?: string;

  // Detailed fields from v_orders_visits_assets
  ovId: string;
  orderId: string; // o_id
  orderMask?: string;
  ovMask?: string;

  // Before State
  beforeStatus?: string; // before_status_description
  beforeUnit?: string; // before_unit_description
  beforeTag?: string; // before_tag_description (+ sub)
  beforePriority?: string;
  beforeComments?: string;
  beforeImg?: string;

  // After State
  afterStatus?: string; // after_status_description
  afterUnit?: string; // after_unit_description
  afterTag?: string; // after_tag_description (+ sub)
  afterPriority?: string;
  afterComments?: string;
  afterImg?: string;

  // Provider Company Info
  providerCompanyId?: string;
  providerCompanyName?: string;
  providerCompanyLogoUrl?: string;

  isMoved?: boolean;

  // Financial
  servicesValue?: number;
  materialsValue?: number;
  vehiclesValue?: number;
  totalValue?: number;
}

/**
 * Uma atividade executada em um ativo durante uma visita aprovada.
 * Alimenta a aba "Atividades" do Detalhe do Ativo.
 * Unidade/Setor/Posição vêm de `v_orders_visits_assets` (before_unit_description,
 * before_tag_description, before_tag_sub_description).
 */
export interface AssetActivityEntry {
  /** orders_visits_assets.id (linha da visita-ativo, `v_orders_visits_assets.id`) */
  ovAssetId: string;
  /** v_orders_visits_assets.ov_id */
  ovId: string;
  /** v_orders_visits_assets.before_unit_description */
  unitDescription: string;
  /** v_orders_visits_assets.before_tag_description */
  tagDescription: string;
  /** v_orders_visits_assets.before_tag_sub_description */
  tagSubDescription: string;
  activityId: string;
  activityDescription: string;
  /** ov_started_at (fallback ov_ended_at), em horário de São Paulo */
  date: string | null;
}

/** Linha da matriz Atividades x Meses: um conjunto Unidade+Setor+Posição+Atividade. */
export interface AssetActivityMatrixRow {
  key: string;
  unitDescription: string;
  tagDescription: string;
  tagSubDescription: string;
  activityId: string;
  activityDescription: string;
  /** 12 posições, índice 0 = Janeiro */
  months: number[];
  total: number;
}

/** Resultado agregado de um ano para a aba Atividades. */
export interface AssetActivityMatrix {
  rows: AssetActivityMatrixRow[];
  /** Soma de cada mês (índice 0 = Janeiro) em todas as linhas */
  monthTotals: number[];
  total: number;
}

export interface OrderFilters {
  id?: string | string[];
  systemParentId?: string | string[];
  systemId?: string | string[];
  unitTypeParentId?: string | string[];
  unitTypeId?: string | string[];
  unitId?: string | string[];
  unitAssetTagId?: string | string[];
  assetTagId?: string | string[];
  assetTagSubId?: string | string[];
  orderObjectId?: string | string[];
  orderTypeId?: string | string[];
  orderTypeSubId?: string | string[];
  contractId?: string | string[];
  useGeneralView?: boolean;
  orderPlanId?: string | string[];
  orderTeamId?: string | string[];
  responsibleTeamId?: string | string[];
  requesterTeamId?: string | string[];
  priorityId?: string | string[];
  search?: string;
  activeFilter?: string;
  sortAscending?: boolean;
  statusId?: number | null;
  parentId?: string | string[];
  period?: string | null;
  dateFrom?: string;
  dateTo?: string;
  orderMask?: string;
  /** Filtro de setor exclusivo do carrossel de OS abertas (dashboard admin). */
  osAssetTagId?: string | string[];
  /** Filtro por empresa provedora (provider_company_id). Usado para dashboards de company_id != 1. */
  providerCompanyId?: string | string[];
  /** Filtro por causa/reason (cause_reason_id). */
  causeReasonId?: string | string[];
  /** Filtro por Plano de Manutenção Preventiva associado à OS. */
  maintenancePlanId?: string | string[];
  /** Filtro por Documento (orders.requested_services_doc), busca parcial. */
  requestedServicesDoc?: string;
}

export interface OrderVisitChatMessage {
  id: string;
  ovId: string;
  userId: string;
  message: string;
  isActionItem: boolean;
  isResolved: boolean;
  infoRequested: boolean;
  createdAt: string;

  // UI Helpers
  userName?: string;
  userAvatarUrl?: string;
  readBy?: {
    userId: string;
    userName: string;
    userAvatarUrl?: string;
    readAt: string;
  }[];
}

export interface OrderVisitChatParticipant {
  id: string;
  ovId: string;
  userId: string;
  createdAt: string;

  // UI Helpers
  userName?: string;
  userAvatarUrl?: string;
  userEmail?: string;
}

// ----------------------------------------------------------------------------
// Modulo de Ferramentas (Tools / Inventory / Movements)
// ----------------------------------------------------------------------------

export interface Tool {
  id: number;
  code: string;
  brand: string;
  model: string;
  serial_number: string;
  status: 'DISPONIVEL' | 'EM_USO' | 'MANUTENCAO' | 'BAIXADA';
  created_at?: string;
  created_user_id?: number;
  material_id?: number;
  material_code?: string;
  material_description?: string;
  material_unit?: string;
  updated_at?: string;
  updated_user_id?: number;
  is_deleted?: boolean;
  deleted_at?: string;
  deleted_user_id?: number;
}

export interface UserTool {
  id: number;
  user_id: number;
  tool_id: number;
  amount: number;
  date_start: string;
  date_end?: string;
  status: 'USO' | 'BAIXADO' | 'TRANSFERIDO';
  created_at?: string;
  created_user_id?: number;
  
  // UI Helpers
  user_name?: string;
  user_avatar?: string;
  tool_code?: string;
  tool_brand?: string;
  tool_model?: string;
  tool_serial?: string;
  tool_material_code?: string;
  tool_material_description?: string;
  tool_material_unit?: string;
}

export interface ToolMovement {
  id: number;
  tool_id: number;
  from_user_id?: number;
  to_user_id?: number;
  movement_type: 'INCLUSAO' | 'TRANSFERENCIA' | 'BAIXA';
  amount: number;
  created_at: string;
  created_user_id?: number;
  
  // UI Helpers
  tool_code?: string;
  tool_serial?: string;
  tool_brand?: string;
  tool_model?: string;
  tool_material_code?: string;
  tool_material_description?: string;
  tool_material_unit?: string;
  from_user_name?: string;
  from_user_avatar?: string;
  to_user_name?: string;
  to_user_avatar?: string;
}

// ── Technical Manuals (Documentos Técnicos) ──────────────────────────────────

export interface TechnicalManual {
  id: string;
  code?: string;
  description: string;
  assetTypeId: string;
  assetTypeDescription?: string;
  companyId?: string;
  assetsAmount: number;
  docFilePath?: string;
  docFileName?: string;
  versionMode?: string;
}

export interface TechnicalManualCategory {
  id: string;
  description: string;
  versionMode?: string;
  createdUserId?: string;
  createdAt?: string;
  updatedUserId?: string;
  updatedAt?: string;
  deletedUserId?: string;
  deletedAt?: string;
  isDeleted?: boolean;
}

export interface TechnicalManualFile {
  id: string;
  tmId: string;
  tmCategoryId?: string;
  tmCategoryDescription?: string;
  docFilePath: string;
  docFileName: string;
  fileType: 'image' | 'pdf' | 'doc' | 'excel';
  createdAt?: string;
}

export interface TechnicalManualAsset {
  id: string;
  tmId: string;
  assetId: string;
  versionMode?: string;
  // UI helpers
  assetCode?: string;
  assetDescription?: string;
  assetStatusName?: string;
  assetTypeName?: string;
  clientName?: string;
  unitDescription?: string;
  tagDescription?: string;
  tagSubDescription?: string;
}

// ── System Notices (Avisos do Sistema) ──────────────────────────────────────

export interface SystemNoticeCategory {
  id: number;
  code: string;
  label: string;
  color: string;
  icon?: string;
  orderIndex: number;
  isActive: boolean;
  createdAt: string;
}

export interface SystemNoticeSeverity {
  id: number;
  code: string;
  label: string;
  color: string;
  icon?: string;
  orderIndex: number;
  isActive: boolean;
  createdAt: string;
}

export interface SystemNotice {
  id: number;
  title: string;
  message: string;
  categoryId: number;
  severityId: number;
  startDate: string;
  endDate: string;
  viewStartDate: string;
  viewEndDate: string;
  dashboards: string[];
  /** Sistemas pai do aviso (a MO Extra só considera unidades desses sistemas). */
  systemParentIds: number[];
  systemParentNames?: string[];
  createdBy?: number;
  viewCount?: number;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  // UI helpers (from view)
  categoryCode?: string;
  categoryLabel?: string;
  categoryColor?: string;
  categoryIcon?: string;
  severityCode?: string;
  severityLabel?: string;
  severityColor?: string;
  severityIcon?: string;
  creatorName?: string;
  creatorNameShort?: string;
  updatedBy?: number;
  updatedByName?: string;
  updatedByNameShort?: string;
}

export interface CreateSystemNoticeInput {
  title: string;
  message: string;
  categoryId: number;
  severityId: number;
  startDate: string;
  endDate: string;
  viewStartDate: string;
  viewEndDate: string;
  dashboards: string[];
  systemParentIds: number[];
}

export const DASHBOARD_OPTIONS = [
  { key: 'dashboard', label: 'Meu Painel' },
  { key: 'orders', label: 'Painel Serviços' },
  { key: 'units', label: 'Painel Unidades' },
] as const;

export type DashboardKey = typeof DASHBOARD_OPTIONS[number]['key'];

export interface NoticeFilters {
  /** Ativo = ligado e ainda não expirado (inclui os que vão começar). */
  status?: 'active' | 'inactive' | 'expired';
  categoryId?: number;
  severityId?: number;
  isActive?: boolean;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

// ── Trabalhadores Extras por Aviso ──────────────────────────────────────────

export interface NoticeWorker {
  id: number;
  noticeId: number;
  companyId: number;
  unitId: number;
  workersExtraAmount: number;
  workersPeriodId?: number;
  createdAt: string;
  updatedAt: string;
  // UI helpers (embed da unidade)
  unitDescription?: string;
  unitDescriptionFull?: string;
  unitCode?: string;
  unitAddressFull?: string;
  /** Sistema pai da unidade (units.system_parent_id) — escopo da MO Extra. */
  unitSystemParentId?: number | null;
  companyName?: string;
  companyCode?: string;
  companyLogoUrl?: string;
  // UI helpers (embed do período — modo consulta por data)
  periodLabel?: string;
  periodStartDate?: string;
  periodEndDate?: string | null;
}

/**
 * Período de disponibilidade de MO extra dentro da vigência de um aviso.
 * `endDate === null` indica período em aberto (vigente), que vale até a
 * `endDate` do aviso. Os períodos são contínuos: end(p) = start(p+1) e o
 * último termina na vigência (end_date da notice).
 */
export interface NoticeWorkerPeriod {
  id: number;
  noticeId: number;
  label: string;
  startDate: string;
  endDate: string | null;
  positionIndex: number;
  createdAt: string;
  updatedAt: string;
}

/** Opções de resumo de MO extra por aviso. */
export interface NoticeWorkersSummaryOptions {
  /** Agrega apenas o período vigente do momento (escala do momento). */
  onlyCurrent?: boolean;
  /**
   * Considera apenas unidades cujo `system_parent_id` está nos sistemas do aviso.
   * Use para exibição; verificações de exclusão devem manter o total bruto.
   */
  respectNoticeSystemScope?: boolean;
}

export interface NoticeWorkersSummaryItem {
  noticeId: number;
  companyId: number;
  companyName?: string;
  companyCode?: string;
  companyLogoUrl?: string;
  total: number;
}

// ============================================================================
// APP TIPS (Dicas do App)
// ============================================================================

export type AppTipTargetMode = 'all' | 'filtered';

export interface AppTip {
  id: number;
  title: string;
  body: string;
  icon: string;
  screenTarget: string;
  targetMode: AppTipTargetMode;
  priority: number;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  createdBy?: number;
  createdAt: string;
  updatedAt: string;
  companyIds?: number[];
  departmentIds?: number[];
  profileIds?: number[];
}

export interface AppTipDismissal {
  id: number;
  tipId: number;
  userId: number;
  dismissedAt: string;
}

export interface CreateAppTipInput {
  title: string;
  body: string;
  icon?: string;
  screenTarget: string;
  targetMode?: AppTipTargetMode;
  priority?: number;
  startDate?: string;
  endDate?: string;
  companyIds?: number[];
  departmentIds?: number[];
  profileIds?: number[];
}

export interface AppTipFilters {
  search?: string;
  screenTarget?: string;
  isActive?: boolean;
  targetMode?: AppTipTargetMode;
  page?: number;
  pageSize?: number;
}

// ============================================
// Auditoria de banco (audits_logs)
// ============================================

export type AuditOperation = 'INSERT' | 'UPDATE' | 'DELETE';

export interface AuditLogItem {
  id: number;
  createdAt: string;
  tableName: string;
  operation: AuditOperation;
  recordId: string | null;
  userId: number | null;
  userName: string | null;
  dataOld: Record<string, unknown> | null;
  dataNew: Record<string, unknown> | null;
}

export interface AuditLogFilters {
  tableName?: string;
  operation?: AuditOperation;
  userId?: number; // public.users.id
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;   // YYYY-MM-DD
  search?: string;   // record_id ou table_name
  page?: number;
  pageSize?: number;
}

export interface AuditTableConfig {
  table_name: string;
  is_enabled: boolean;
  table_exists: boolean;
}

export interface AuditTableConfigChange {
  table_name: string;
  enabled: boolean;
}

export const AUDIT_OPERATIONS: { key: AuditOperation; label: string; icon: string; color: string }[] = [
  { key: 'INSERT', label: 'Inclusão', icon: 'add_circle', color: 'text-green-600 dark:text-green-400' },
  { key: 'UPDATE', label: 'Alteração', icon: 'edit', color: 'text-blue-600 dark:text-blue-400' },
  { key: 'DELETE', label: 'Exclusão', icon: 'delete', color: 'text-red-600 dark:text-red-400' },
];

// Labels amigáveis das tabelas auditadas — deve ser mantida em sincronia
// com a lista `audited_tables` de 20261047_create_audit_triggers.sql.
export const AUDITED_TABLES: { key: string; label: string }[] = [
  { key: 'orders', label: 'Ordens de Serviço (OS)' },
  { key: 'orders_followers', label: 'Acompanhantes de OS' },
  { key: 'orders_visits', label: 'Visitas Técnicas' },
  { key: 'orders_visits_assets', label: 'Ativos da Visita' },
  { key: 'orders_visits_assets_activities', label: 'Atividades do Ativo da Visita' },
  { key: 'orders_visits_assets_materials', label: 'Materiais do Ativo da Visita' },
  { key: 'orders_visits_services', label: 'Serviços da Visita' },
  { key: 'orders_visits_services_invoices', label: 'NFs de Serviço da Visita' },
  { key: 'services_invoices', label: 'NFs de Serviço' },
  { key: 'orders_visits_teams', label: 'Equipes da Visita' },
  { key: 'orders_visits_vehicles', label: 'Veículos da Visita' },
  { key: 'orders_visits_evaluations', label: 'Avaliações de Visita' },
  { key: 'orders_visits_extras', label: 'Visitas Extras' },
  { key: 'orders_visits_extras_teams', label: 'Equipes da Visita Extra' },
  { key: 'orders_visits_extras_followers', label: 'Acompanhantes da Visita Extra' },
  { key: 'orders_visits_maintenance_plans', label: 'Planos de Manutenção da Visita' },
  { key: 'assets', label: 'Ativos' },
  { key: 'assets_alerts', label: 'Alertas de Ativos' },
  { key: 'assets_available', label: 'Disponibilidade de Ativos' },
  { key: 'assets_followers', label: 'Seguidores de Ativos' },
  { key: 'assets_loans', label: 'Empréstimos de Ativos' },
  { key: 'assets_loans_checklists', label: 'Checklists de Empréstimo' },
  { key: 'assets_loans_checklists_images', label: 'Imagens de Checklists' },
  { key: 'assets_materials', label: 'Materiais/Componentes do Ativo' },
  { key: 'assets_attributes_values', label: 'Valores de Atributos do Ativo' },
  { key: 'materials', label: 'Materiais' },
  { key: 'materials_purchases', label: 'Compras de Materiais' },
  { key: 'warehouses', label: 'Almoxarifados' },
  { key: 'warehouses_materials', label: 'Estoque (Almoxarifado x Material)' },
  { key: 'carts_materials', label: 'Carrinhos de Materiais' },
  { key: 'users', label: 'Usuários' },
  { key: 'users_tools', label: 'Ferramentas do Usuário' },
  { key: 'users_tools_movements', label: 'Movimentações de Ferramentas' },
  { key: 'tools', label: 'Ferramentas' },
  { key: 'units', label: 'Unidades/Locais' },
  { key: 'clients', label: 'Clientes' },
  { key: 'cfg_companies', label: 'Empresas' },
  { key: 'cfg_departments', label: 'Departamentos' },
  { key: 'cfg_teams', label: 'Equipes' },
  { key: 'contracts', label: 'Contratos' },
  { key: 'contracts_services', label: 'Serviços do Contrato' },
  { key: 'contracts_managers', label: 'Gestores do Contrato' },
  { key: 'vehicles', label: 'Veículos' },
  { key: 'vehicles_monthly_expenses', label: 'Despesas Mensais de Veículos' },
  { key: 'cfg_profiles', label: 'Perfis' },
  { key: 'cfg_profiles_access', label: 'Acessos de Perfis' },
  { key: 'cfg_profiles_permissions', label: 'Permissões de Perfis' },
  { key: 'cfg_users_statuses', label: 'Status de Usuários' },
  { key: 'cfg_routes', label: 'Rotas' },
  { key: 'cfg_systems', label: 'Sistemas' },
  { key: 'cfg_units_types', label: 'Tipos de Unidade' },
  { key: 'cfg_units_statuses', label: 'Status de Unidades' },
  { key: 'cfg_units_assets_tags', label: 'Setores (Asset Tags)' },
  { key: 'cfg_orders_types', label: 'Tipos de OS' },
  { key: 'cfg_orders_types_subs', label: 'Sub-tipos de OS' },
  { key: 'cfg_orders_types_activities', label: 'Atividades por Tipo de OS' },
  { key: 'cfg_orders_priorities', label: 'Prioridades de OS' },
  { key: 'cfg_orders_statuses', label: 'Status de OS' },
  { key: 'cfg_orders_plans', label: 'Planos de OS' },
  { key: 'cfg_orders_objects', label: 'Objetos de OS' },
  { key: 'cfg_orders_cancel_reasons', label: 'Motivos de Cancelamento' },
  { key: 'cfg_orders_suspended_reasons', label: 'Motivos de Suspensão' },
  { key: 'cfg_orders_causes_reasons', label: 'Motivos de Causa' },
  { key: 'cfg_assets_types', label: 'Tipos de Ativo' },
  { key: 'cfg_assets_statuses', label: 'Status de Ativos' },
  { key: 'cfg_assets_priorities', label: 'Prioridades de Ativos' },
  { key: 'cfg_assets_tags', label: 'Setores (Config)' },
  { key: 'cfg_assets_tags_subs', label: 'Posições' },
  { key: 'cfg_assets_attributes', label: 'Atributos de Ativos' },
  { key: 'cfg_assets_attributes_groups', label: 'Grupos de Atributos' },
  { key: 'cfg_materials_types', label: 'Tipos de Material' },
  { key: 'cfg_materials_statuses', label: 'Status de Materiais' },
  { key: 'cfg_services', label: 'Serviços (Config)' },
  { key: 'cfg_activities', label: 'Atividades (Config)' },
  { key: 'cfg_contracts_statuses', label: 'Status de Contratos' },
  { key: 'cfg_evaluation_requirements', label: 'Requisitos de Avaliação' },
];

export const APP_TIP_SCREEN_TARGETS = [
  { key: '*', label: 'Todas as telas' },
  { key: 'dashboard', label: 'Painel Principal' },
  { key: 'orders', label: 'Ordens de Serviço' },
  { key: 'visits', label: 'Visitas Técnicas' },
  { key: 'units', label: 'Unidades/Locais' },
  { key: 'assets', label: 'Ativos/Equipamentos' },
  { key: 'materials', label: 'Materiais' },
  { key: 'profile', label: 'Perfil do Usuário' },
  { key: 'reports', label: 'Relatórios' },
] as const;

export const APP_TIP_TARGET_MODES = [
  { key: 'all' as AppTipTargetMode, label: 'Todos os usuários', icon: 'people', description: 'A dica será exibida para todos os usuários do app' },
  { key: 'filtered' as AppTipTargetMode, label: 'Filtrar por...', icon: 'filter_list', description: 'A dica será exibida apenas para usuários de empresas, departamentos ou perfis específicos' },
];

// ============================================
// SISTEMA DE AVALIAÇÃO DE SERVIÇOS
// ============================================

export interface EvaluationRequirement {
  id: string;
  description: string;
  code?: string;
  isAvailable: boolean;
  isDeleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ContractEvaluationRequirement {
  id: string;
  contractId: string;
  evaluationId: string;
  weight: number;
  isAvailable: boolean;
  isDeleted?: boolean;
  createdAt?: string;
  // Dados do requisito (join)
  evaluationDescription?: string;
  evaluationCode?: string;
}

/** Resumo do chat de uma visita (só existe para visita com mensagens). */
export interface VisitChatSummary {
  messages: number;
}

/** Resumo da avaliação de uma visita (só existe para visita avaliada). */
export interface VisitEvaluationSummary {
  /** Requisitos avaliados. */
  total: number;
  /** Requisitos marcados como não cumpridos. */
  failed: number;
  /** Soma dos pesos dos não cumpridos. */
  points: number;
}

export interface OrderVisitEvaluation {
  id: string;
  ovId: string;
  contractEvaluationId: string;
  wasApplied: boolean;
  notes?: string;
  evaluatedByUserId: string;
  evaluatedAt: string;
  createdAt?: string;
  // Dados do requisito (join)
  requirementDescription?: string;
  requirementCode?: string;
  weight?: number;
  evaluatorName?: string;
  contractId?: string;
}

// ============================================
// SISTEMA DE GAMIFICAÇÃO DE LÍDERES
// ============================================

export interface LeaderMonthlyScore {
  id: string;
  leaderId: string;
  leaderName?: string;
  departmentId: string;
  departmentName?: string;
  scoreYear: number;
  scoreMonth: number;
  totalVisits: number;
  totalEvaluations: number;
  failedEvaluations: number;
  totalPenaltyScore: number;
  avgComplianceScore: number;
  bestComplianceScore: number;
  worstComplianceScore: number;
  rankingPosition?: number;
  createdAt?: string;
  updatedAt?: string;
  /** Mês sem avaliações: pontuação assumida como 100%. */
  withoutEvaluations?: boolean;
}

export interface LeaderScoreHistory {
  id: string;
  leaderId: string;
  ovId: string;
  orderId?: string;
  scoreYear: number;
  scoreMonth: number;
  totalEvaluations: number;
  failedEvaluations: number;
  penaltyScore: number;
  maxPossibleScore: number;
  complianceScore: number;
  evaluatedAt?: string;
  createdAt?: string;
}

export interface LeaderScoreBadge {
  id: string;
  leaderId: string;
  badgeCode: string;
  badgeName: string;
  badgeDescription?: string;
  scoreYear: number;
  scoreMonth: number;
  earnedAt?: string;
}

export interface LeaderRankingEntry {
  position: number;
  leaderId: string;
  leaderName: string;
  departmentId: string;
  departmentName?: string;
  teamName?: string;
  totalVisits: number;
  totalEvaluations: number;
  failedEvaluations: number;
  avgComplianceScore: number;
  bestComplianceScore: number;
  worstComplianceScore: number;
  trend: 'up' | 'down' | 'stable';
  positionChange?: number;
  badges: LeaderScoreBadge[];
  prevMonthCompliance?: number;
  prevRankingPosition?: number;
  avatarUrl?: string;
}

export interface TeamRankingEntry {
  position: number;
  teamId: string;
  teamName: string;
  departmentId: string;
  departmentName?: string;
  leaderCount: number;
  totalVisits: number;
  totalEvaluations: number;
  failedEvaluations: number;
  avgComplianceScore: number;
  bestComplianceScore: number;
  worstComplianceScore: number;
  trend: 'up' | 'down' | 'stable';
  positionChange?: number;
  bestLeader?: string;
  worstLeader?: string;
  /** Sem avaliações no mês: pontuação assumida como 100%. */
  withoutEvaluations?: boolean;
}

// ===== OCIOSIDADE / TURNOS DAS EQUIPES =====

/** Registro mensal de turnos lançado manualmente por equipe (teams_shifts_records). */
export interface TeamShiftsRecord {
  id?: string;
  teamId: string;
  /** Sempre o 1º dia do mês de competência: 'YYYY-MM-01'. */
  referenceMonth: string;
  normalShifts: number;
  extraShifts: number;
  note?: string | null;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

/** Entrada de um lançamento no save em lote. */
export interface TeamShiftsSaveEntry {
  teamId: string;
  normalShifts: number;
  extraShifts: number;
  note?: string | null;
}

/** Marcação individual de turno em um dia do calendário mensal. */
export interface TeamShiftsCalendarEntry {
  teamId: string;
  date: string;
  shiftType: 'TN' | 'TE';
}

/** Fechamento de competência por departamento (teams_shifts_months). */
export interface TeamShiftsMonthLock {
  referenceMonth: string;
  departmentId: string;
  lockedBy?: string;
  lockedAt?: string;
}

/** Ponto da série mensal de ociosidade (evolução). */
export interface TeamIdleEvolutionPoint {
  year: number;
  month: number;
  idlePercent: number;
}

/** Visita aprovada compõe o drill-down auditável do cálculo de ociosidade. */
export interface ApprovedVisitRow {
  id: string;
  teamId: string;
  orderMask?: string;
  unitDescription?: string;
  ovStartedAt?: string;
  ovEndedAt?: string;
  minutes?: number;
}

/** Linha mensal por equipe retornada pelo getTeamShiftsStats. */
export interface TeamShiftsMonthly {
  teamId: string;
  teamCode?: string;
  teamName: string;
  /** Presente quando já existe lançamento manual do mês para a equipe. */
  recordId?: string;
  normalShifts: number;
  extraShifts: number;
  note?: string | null;
  updatedBy?: string;
  updatedAt?: string;
  /** Dias úteis (seg–sex) do mês de competência. */
  businessDays: number;
  /** Minutos de visita aprovadas no mês (soma das durações). */
  approvedVisitMinutes: number;
  /** Minutos de turno disponíveis (dias úteis × duração do turno do líder). */
  shiftMinutesAvailable: number;
  /** 100 × (1 − visitas aprovadas ÷ disponíveis), limitado a 0–100. */
  idlePercent: number;
  /** Dias distintos com visita aprovada fora do turno (sugestão de turno extra). */
  suggestedExtraShifts: number;
  /** Ociosidade do mês imediatamente anterior (quando disponível na série). */
  idlePercentPrevious?: number | null;
  /** idlePercent − idlePercentPrevious (p.p.); negativo = melhora. */
  idleDelta?: number | null;
  /** Visitas aprovadas do mês de competência (drill-down). */
  visits?: ApprovedVisitRow[];
  /** Série da ociosidade dos últimos meses (evolução). */
  evolution?: TeamIdleEvolutionPoint[];
}

export interface OrderVisitScore {
  ovId: string;
  orderId?: string;
  leaderId: string;
  leaderName?: string;
  leaderTeamId?: string;
  teamName?: string;
  leaderDepartmentId?: string;
  departmentName?: string;
  ovStartedAt?: string;
  ovEndedAt?: string;
  scoreYear: number;
  scoreMonth: number;
  totalEvaluations: number;
  failedEvaluations: number;
  penaltyScore: number;
  maxPossibleScore: number;
  complianceScore: number;
}

// ===== ASSET LOANS =====

/** loan = Empréstimo (vistorias antes/depois); receipt = Recebimento; cedencia = Cedência (vistoria única). */
export type AssetLoanRecordType = 'loan' | 'receipt' | 'cedencia';

/** Fase do checklist: before/after (empréstimo) ou single (recebimento/cedência). */
export type AssetLoanChecklistPhase = 'before' | 'after' | 'single';

export interface AssetLoan {
  id: string;
  assetId: string;
  recordType: AssetLoanRecordType;
  /** Empréstimo: solicitante. Recebimento: entregue por. Cedência: cedido para. */
  borrowerName: string;
  lenderUserId: string;
  /** Obrigatória só para empréstimo. */
  expectedReturnDate?: string;
  actualReturnDate?: string;
  status: 'analysis' | 'pending' | 'closed' | 'overdue';
  notes?: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt?: string;
  createdUserId?: string;

  // Signature fields
  signatureDeliveryPath?: string;
  signatureDeliveryName?: string;
  signatureDeliveryAt?: string;
  signatureDeliverySignerName?: string;
  signatureReturnPath?: string;
  signatureReturnName?: string;
  signatureReturnAt?: string;
  signatureReturnSignerName?: string;
  /** Cedência: quem recebe o ativo assina e se identifica (texto livre). */
  signatureRecipientPath?: string;
  signatureRecipientName?: string;
  signatureRecipientAt?: string;
  signatureRecipientSignerName?: string;
  recipientIdentification?: string;

  // Inspector fields
  inspectorDeliveryUserId?: string;
  inspectorReturnUserId?: string;
  itemsChecklistsDivergentCount?: number;

  // UI Helpers (from v_asset_loans)
  assetCode?: string;
  assetDescription?: string;
  assetSerial?: string;
  assetBrand?: string;
  assetModel?: string;
  assetImgUrl?: string;
  assetTypeName?: string;
  lenderName?: string;
  lenderNameShort?: string;
  inspectorDeliveryName?: string;
  inspectorReturnName?: string;
  computedStatus?: string;
}

export interface LoansChecklist {
  id: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;

  // UI Helpers
  assetTypeNames?: string[];
}

export interface AssetLoanChecklistType {
  id: string;
  assetTypeId: string;
  checklistId?: string;
  itemDescription: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;

  // UI Helpers
  assetTypeName?: string;
}

export interface AssetLoanChecklist {
  id: string;
  loanId: string;
  checklistTypeId?: string;
  phase: AssetLoanChecklistPhase;
  status: 'pending' | 'ok' | 'damaged' | 'missing' | 'not_applicable';
  customItemDescription?: string;
  notes?: string;
  filledByUserId?: string;
  filledAt?: string;
  createdAt?: string;
  isDivergent?: boolean;

  // UI Helpers
  itemDescription?: string;
  filledByName?: string;
}

export interface AssetLoanChecklistImage {
  id: string;
  checklistId: string;
  imageUrl: string;
  imageType: 'photo' | 'document' | 'damage';
  uploadedByUserId?: string;
  createdAt?: string;

  // UI Helpers
  uploadedByName?: string;
}

// Input types for creating/updating
export interface CreateAssetLoanInput {
  assetId: string;
  recordType: AssetLoanRecordType;
  borrowerName: string;
  lenderUserId: string;
  /** Obrigatória só para empréstimo. */
  expectedReturnDate?: string;
  notes?: string;
}

export interface UpdateAssetLoanInput {
  borrowerName?: string;
  lenderUserId?: string;
  expectedReturnDate?: string;
  notes?: string;
}

export interface SaveChecklistItemInput {
  checklistTypeId?: string;
  customItemDescription?: string;
  status: 'pending' | 'ok' | 'damaged' | 'missing' | 'not_applicable';
  notes?: string;
}

export interface CreateChecklistTypeInput {
  assetTypeId: string;
  itemDescription: string;
  sortOrder?: number;
}

export interface CreateLoansChecklistInput {
  description: string;
  sortOrder?: number;
}

export interface UpdateLoansChecklistInput {
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export type ActiveTab =
  | 'ss'
  | 'dashboard'
  | 'orders'
  | 'units'
  | 'assets'
  | 'contracts'
  | 'companies'
  | 'profile'
  | 'settings'
  | 'dashboard-orders-admin'
  | 'visits'
  | 'maintenance-plans'
  | 'profile-permissions'
  | 'dashboard-units-assets-tags'
  | 'dashboard-units-power-electric'
  | 'dashboard-contracts-evaluations'
  | 'contracts-dashboard'
  | 'leader-ranking'
  | 'tools'
  | 'materials'
  | 'manuals'
  | 'app-notices'
  | 'community'
  | 'extra-workers'
  | 'grant-dashboard'
  | 'team-shifts';

// ── Modo offline: trava do relatório do ativo (migration 20261117) ──────────
/** `supported = false` → migration ainda não aplicada; o app segue sem trava. */
export interface OrderVisitAssetLockResult {
  supported: boolean;
  locked: boolean;
  lockedUserId?: string;
  lockedUserName?: string;
  lockedAt?: string;
  lockToken?: string;
}

export interface OrderVisitAssetUnlockResult {
  supported: boolean;
  unlocked: boolean;
  forced?: boolean;
}

export interface OrderVisitAssetLockInfo {
  userId: string;
  userName?: string;
  lockedAt?: string;
}

export interface OrderVisitAssetsLocks {
  supported: boolean;
  /** chave = id de orders_visits_assets */
  locks: Record<string, OrderVisitAssetLockInfo>;
}

// ── Estoque por nota fiscal (compra direta) ────────────────────────────────

export type SupplierType = 'supplier' | 'service' | 'both';

export interface Supplier {
  supplierType: SupplierType;
  id: string;
  providerCompanyId?: string;
  document: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  isAvailable: boolean;
}

export interface MaterialInvoiceItem {
  id?: string;
  materialId: string;
  materialDescription?: string;
  materialCode?: string;
  /** Unidade de medida do material. */
  unit?: string;
  quantity: number;
  unitPrice: number;
  /** Saldo ainda não consumido. */
  balance?: number;
  /** Item que sofreu ajuste de inventário. */
  isAdjusted?: boolean;
  invoiceNumber?: string;
  supplierName?: string;
  issuedAt?: string;
  warehouseId?: string;
  invoiceId?: string;
  warehouseName?: string;
}

export interface MaterialInvoice {
  id: string;
  providerCompanyId: string;
  supplierId: string;
  supplierName: string;
  number: string;
  series: string;
  issuedAt: string;
  warehouseId: string;
  warehouseName: string;
  isOpening: boolean;
  status: 'draft' | 'finalized' | 'cancelled';
  filePath?: string;
  fileName?: string;
  items: MaterialInvoiceItem[];
}

export interface MaterialInvoiceInput {
  supplierId: string;
  number: string;
  series: string;
  issuedAt: string;
  warehouseId: string;
  file?: File;
  filePath?: string;
  fileName?: string;
  items: MaterialInvoiceItem[];
}

export interface ServiceInvoice {
  id: string;
  providerCompanyId: string;
  supplierId: string;
  supplierName: string;
  number: string;
  issuedAt: string;
  description: string;
  amount: number;
  /** Soma de quantidade × valor unitário dos serviços de visita associados. */
  used: number;
  balance: number;
  status: 'draft' | 'finalized' | 'cancelled';
  filePath?: string;
  fileName?: string;
}

export interface ServiceInvoiceInput {
  supplierId: string;
  number: string;
  issuedAt: string;
  description: string;
  amount: number;
  file?: File;
  filePath?: string;
  fileName?: string;
}

/** NF associada a um serviço da visita (no máximo uma por serviço). */
export interface ServiceInvoiceLink {
  id: string;
  ovsId: string;
  invoiceId: string;
  invoiceNumber: string;
  supplierName: string;
}

export interface ServiceInvoiceUse {
  ovsId: string;
  visitId: string;
  visitMask: string;
  serviceDescription: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export type AdjustmentReason = 'loss' | 'breakage' | 'count' | 'typo' | 'supplier_return' | 'other';

export interface AdjustmentInput {
  /** Identifica a tentativa: o banco não grava duas vezes a mesma chave. */
  requestKey: string;
  type: 'out' | 'in' | 'price';
  warehouseId: string;
  materialId: string;
  quantity?: number;
  unitPrice?: number;
  invoiceItemId?: string;
  reason: AdjustmentReason;
  justification: string;
}

export interface StockStatementEntry {
  warehouseId?: string;
  /** Nota de origem, para abrir os detalhes. */
  invoiceId?: string;
  /** Uso: ativo na visita (para abrir), máscara da visita e código do ativo. */
  ovaId?: string;
  visitMask?: string;
  assetCode?: string;
  date: string;
  kind: 'entry' | 'use' | 'adjust_in' | 'adjust_out' | 'price';
  /** Ajustes: identificação, motivo, justificativa, autor e preço anterior. */
  id?: string;
  reason?: AdjustmentReason;
  justification?: string;
  userName?: string;
  oldPrice?: number;
  quantity: number;
  unitPrice: number;
  invoiceNumber: string;
  visitId?: string;
  assetDescription?: string;
}

export interface StockPending {
  ovamId: string;
  materialId: string;
  materialDescription: string;
  quantity: number;
  visitId: string;
  /** Ativo na visita (para abrir), máscara da visita e identificação do ativo. */
  ovaId?: string;
  visitMask?: string;
  assetCode?: string;
  assetDescription?: string;
  createdAt: string;
}

export interface LaunchOrigin {
  ovamId: string;
  /** Ausente em ajuste interno: não há nota para abrir. */
  invoiceId?: string;
  invoiceNumber: string;
  supplierName: string;
  quantity: number;
  unitPrice: number;
}
