export type ModuleId =
  | 'cockpit'
  | 'cases'
  | 'caliber'
  | 'algebra'
  | 'rootcause'
  | 'scorecard'
  | 'capa'
  | 'python'
  | 'ai'
  | 'export';

export type KpiKey = 'otif' | 'dio' | 'otd' | 'ppm' | 'costRatio';

export type WaiverStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type CapaStatus =
  | 'pending_response'
  | 'root_cause_confirmed'
  | 'in_execution'
  | 'next_cycle_verify'
  | 'closed';

export interface ScmWeights {
  otif: number; // % e.g. 30
  dio: number; // % e.g. 20
  otd: number; // % e.g. 20
  ppm: number; // % e.g. 15
  costRatio: number; // % e.g. 15
}

export interface KpiTargets {
  otif: number; // >= 95%
  dio: number; // <= 32 days
  otd: number; // <= 5.5 days
  ppm: number; // <= 350 PPM
  costRatio: number; // <= 6.5%
}

export interface ScmRecord {
  id: string;
  period: string; // e.g. '2026-09' | '2026-10' | '2026-11'
  region: string;
  category: string;
  supplierId: string;
  supplierName: string;
  route: string;
  sku: string;
  orderQty: number;
  deliveredQty: number;
  onTimeRaw: boolean;
  inFull: boolean;
  otdDays: number;
  targetOtdDays: number;
  defectPpm: number;
  inventoryDaysDio: number;
  fulfillmentCost: number; // CNY
  gmvRevenue: number; // CNY
  rootCauseTag: string;
  waiverStatus: WaiverStatus;
  waiverReason?: string;
  waiverDays?: number;
}

export interface MonthlyPoint {
  period: string;
  otifRaw: number;
  otifNet: number;
  dio: number;
  otd: number;
  ppm: number;
  costRatio: number;
}

export interface CaliberRule {
  kpiKey: KpiKey;
  kpiName: string;
  unit: string;
  direction: 'higher_better' | 'lower_better';
  numeratorDef: string;
  denominatorDef: string;
  statNode: string;
  exclusionRule: string;
  dataSource: string;
  syncCycle: string;
  ownerDept: string;
  formulaLatexText: string;
}

export interface CapaItem {
  id: string;
  caseId: string;
  targetName: string;
  dimension: '供应商' | '物流线路' | '仓储节点';
  kpiKey: KpiKey;
  triggerReason: string;
  consecutiveMisses: number;
  owner: string;
  dueDate: string;
  status: CapaStatus;
  actionPlan: string;
  baselineValue: number;
  targetValue: number;
  verifiedNextCycleValue?: number;
  createdAt: string;
}

export interface ScmCaseStudy {
  id: string;
  code: string;
  title: string;
  industry: string;
  regionFocus: string;
  painPoint: string;
  objective: string;
  summary: string;
  targets: KpiTargets;
  defaultWeights: ScmWeights;
  monthlyTrend: MonthlyPoint[];
  records: ScmRecord[];
  initialCapas: CapaItem[];
}

export interface SlicerState {
  period: string; // '全部周期' | '2026-09' | '2026-10' | '2026-11'
  region: string; // '全部区域' | ...
  category: string; // '全部品类' | ...
  supplier: string; // '全部供应商' | ...
  waiverMode: 'net' | 'raw'; // 'net' = 豁免后净绩效, 'raw' = 原始毛绩效
}

export interface KpiSummary {
  otif: number;
  otifRaw: number;
  dio: number;
  otd: number;
  ppm: number;
  costRatio: number;
  compositeScore: number;
  subScores: {
    otif: number;
    dio: number;
    otd: number;
    ppm: number;
    costRatio: number;
  };
  recordCount: number;
  waivedCount: number;
  totalGmv: number;
  totalCost: number;
  momDelta: {
    otif: number;
    dio: number;
    otd: number;
    ppm: number;
    costRatio: number;
  };
}

export interface SupplierScoreRow {
  supplierId: string;
  supplierName: string;
  category: string;
  region: string;
  orderCount: number;
  totalGmv: number;
  otif: number;
  dio: number;
  otd: number;
  ppm: number;
  costRatio: number;
  compositeScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  quotaAdvice: string;
  financialAdjustment: number; // + incentive / - penalty in CNY
  consecutiveMisses: number;
  primaryIssue: string;
}

export interface RootCauseContributor {
  key: string;
  label: string;
  subLabel: string;
  recordCount: number;
  metricValue: number;
  targetValue: number;
  gapContributionPct: number; // % share of total negative gap
  impactMagnitude: number; // absolute drag
  primaryTag: string;
  suggestedAction: string;
}

export interface HeatmapCell {
  category: string;
  region: string;
  count: number;
  otif: number;
  dio: number;
  otd: number;
  ppm: number;
  costRatio: number;
  compositeScore: number;
}
