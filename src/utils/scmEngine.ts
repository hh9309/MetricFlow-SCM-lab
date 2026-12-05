import type {
  HeatmapCell,
  KpiKey,
  KpiSummary,
  KpiTargets,
  RootCauseContributor,
  ScmRecord,
  ScmWeights,
  SlicerState,
  SupplierScoreRow,
} from '../types/scm';

export function filterRecords(records: ScmRecord[], slicer: SlicerState): ScmRecord[] {
  return records.filter((r) => {
    if (slicer.period !== '全部周期' && r.period !== slicer.period) return false;
    if (slicer.region !== '全部区域' && r.region !== slicer.region) return false;
    if (slicer.category !== '全部品类' && r.category !== slicer.category) return false;
    if (slicer.supplier !== '全部供应商' && r.supplierName !== slicer.supplier) return false;
    return true;
  });
}

function clampScore(val: number): number {
  return Math.max(0, Math.min(100, val));
}

export function computeSubScores(
  metrics: { otif: number; dio: number; otd: number; ppm: number; costRatio: number },
  targets: KpiTargets
) {
  const otif = Number(clampScore(100 - Math.max(0, targets.otif - metrics.otif) * 2.0).toFixed(1));
  const dio = Number(clampScore(100 - Math.max(0, metrics.dio - targets.dio) * 2.4).toFixed(1));
  const otd = Number(clampScore(100 - Math.max(0, metrics.otd - targets.otd) * 7.5).toFixed(1));
  const ppm = Number(clampScore(100 - Math.max(0, metrics.ppm - targets.ppm) * 0.085).toFixed(1));
  const costRatio = Number(clampScore(100 - Math.max(0, metrics.costRatio - targets.costRatio) * 9.5).toFixed(1));
  return { otif, dio, otd, ppm, costRatio };
}

export function computeCompositeScore(
  metrics: { otif: number; dio: number; otd: number; ppm: number; costRatio: number },
  targets: KpiTargets,
  weights: ScmWeights
): number {
  const totalW = weights.otif + weights.dio + weights.otd + weights.ppm + weights.costRatio || 100;
  const sub = computeSubScores(metrics, targets);

  const weighted =
    (sub.otif * weights.otif +
      sub.dio * weights.dio +
      sub.otd * weights.otd +
      sub.ppm * weights.ppm +
      sub.costRatio * weights.costRatio) /
    totalW;

  return Number(weighted.toFixed(1));
}

export function computeKpiSummary(
  records: ScmRecord[],
  targets: KpiTargets,
  weights: ScmWeights,
  waiverMode: 'net' | 'raw'
): KpiSummary {
  if (records.length === 0) {
    return {
      otif: 0,
      otifRaw: 0,
      dio: 0,
      otd: 0,
      ppm: 0,
      costRatio: 0,
      compositeScore: 0,
      subScores: { otif: 0, dio: 0, otd: 0, ppm: 0, costRatio: 0 },
      recordCount: 0,
      waivedCount: 0,
      totalGmv: 0,
      totalCost: 0,
      momDelta: { otif: 0, dio: 0, otd: 0, ppm: 0, costRatio: 0 },
    };
  }

  let otifRawPass = 0;
  let otifNetPass = 0;
  let evaluableNetCount = 0;
  let waivedCount = 0;
  let sumDioWeighted = 0;
  let sumOtd = 0;
  let sumDefectUnits = 0;
  let sumOrderQty = 0;
  let totalCost = 0;
  let totalGmv = 0;

  for (const r of records) {
    const isRawPass = r.onTimeRaw && r.inFull;
    if (isRawPass) otifRawPass += 1;

    const isWaived = r.waiverStatus === 'approved';
    if (isWaived) {
      waivedCount += 1;
    } else {
      evaluableNetCount += 1;
      if (isRawPass) otifNetPass += 1;
    }

    const effectiveOtd =
      waiverMode === 'net' && isWaived && r.waiverDays
        ? Math.max(1, r.otdDays - r.waiverDays)
        : r.otdDays;

    sumOtd += effectiveOtd;
    sumDioWeighted += r.inventoryDaysDio * r.gmvRevenue;
    sumDefectUnits += (r.defectPpm / 1_000_000) * r.orderQty;
    sumOrderQty += r.orderQty;
    totalCost += r.fulfillmentCost;
    totalGmv += r.gmvRevenue;
  }

  const otifRaw = (otifRawPass / records.length) * 100;
  const otifNet = evaluableNetCount > 0 ? (otifNetPass / evaluableNetCount) * 100 : otifRaw;
  const otif = waiverMode === 'net' ? otifNet : otifRaw;
  const dio = totalGmv > 0 ? sumDioWeighted / totalGmv : 0;
  const otd = sumOtd / records.length;
  const ppm = sumOrderQty > 0 ? (sumDefectUnits / sumOrderQty) * 1_000_000 : 0;
  const costRatio = totalGmv > 0 ? (totalCost / totalGmv) * 100 : 0;

  const roundedMetrics = {
    otif: Number(otif.toFixed(1)),
    dio: Number(dio.toFixed(1)),
    otd: Number(otd.toFixed(1)),
    ppm: Math.round(ppm),
    costRatio: Number(costRatio.toFixed(2)),
  };

  const subScores = computeSubScores(roundedMetrics, targets);
  const compositeScore = computeCompositeScore(roundedMetrics, targets, weights);

  // Compute period-over-period delta using latest two periods present in dataset
  const periods = Array.from(new Set(records.map((r) => r.period))).sort();
  const momDelta = { otif: 0, dio: 0, otd: 0, ppm: 0, costRatio: 0 };
  if (periods.length >= 2) {
    const prevRecs = records.filter((r) => r.period === periods[periods.length - 2]);
    const currRecs = records.filter((r) => r.period === periods[periods.length - 1]);
    if (prevRecs.length > 0 && currRecs.length > 0) {
      const prev = computeSingleSliceMetrics(prevRecs, waiverMode);
      const curr = computeSingleSliceMetrics(currRecs, waiverMode);
      momDelta.otif = Number((curr.otif - prev.otif).toFixed(1));
      momDelta.dio = Number((curr.dio - prev.dio).toFixed(1));
      momDelta.otd = Number((curr.otd - prev.otd).toFixed(1));
      momDelta.ppm = Math.round(curr.ppm - prev.ppm);
      momDelta.costRatio = Number((curr.costRatio - prev.costRatio).toFixed(2));
    }
  }

  return {
    ...roundedMetrics,
    otifRaw: Number(otifRaw.toFixed(1)),
    compositeScore,
    subScores,
    recordCount: records.length,
    waivedCount,
    totalGmv,
    totalCost,
    momDelta,
  };
}

function computeSingleSliceMetrics(records: ScmRecord[], waiverMode: 'net' | 'raw') {
  let pass = 0;
  let evalCnt = 0;
  let sumDioW = 0;
  let sumOtd = 0;
  let sumDef = 0;
  let sumQty = 0;
  let sumCost = 0;
  let sumGmv = 0;

  for (const r of records) {
    const isWaived = waiverMode === 'net' && r.waiverStatus === 'approved';
    if (!isWaived) {
      evalCnt += 1;
      if (r.onTimeRaw && r.inFull) pass += 1;
    }
    const effOtd = isWaived && r.waiverDays ? Math.max(1, r.otdDays - r.waiverDays) : r.otdDays;
    sumOtd += effOtd;
    sumDioW += r.inventoryDaysDio * r.gmvRevenue;
    sumDef += (r.defectPpm / 1_000_000) * r.orderQty;
    sumQty += r.orderQty;
    sumCost += r.fulfillmentCost;
    sumGmv += r.gmvRevenue;
  }

  return {
    otif: evalCnt > 0 ? (pass / evalCnt) * 100 : 100,
    dio: sumGmv > 0 ? sumDioW / sumGmv : 0,
    otd: records.length > 0 ? sumOtd / records.length : 0,
    ppm: sumQty > 0 ? (sumDef / sumQty) * 1_000_000 : 0,
    costRatio: sumGmv > 0 ? (sumCost / sumGmv) * 100 : 0,
  };
}

export function computeSupplierScorecards(
  records: ScmRecord[],
  targets: KpiTargets,
  weights: ScmWeights,
  waiverMode: 'net' | 'raw'
): SupplierScoreRow[] {
  const bySupplier = new Map<string, ScmRecord[]>();
  for (const r of records) {
    const list = bySupplier.get(r.supplierId) ?? [];
    list.push(r);
    bySupplier.set(r.supplierId, list);
  }

  const rows: SupplierScoreRow[] = [];
  for (const [supplierId, list] of bySupplier.entries()) {
    const metrics = computeSingleSliceMetrics(list, waiverMode);
    const totalGmv = list.reduce((acc, r) => acc + r.gmvRevenue, 0);
    const compositeScore = computeCompositeScore(metrics, targets, weights);

    let grade: 'A' | 'B' | 'C' | 'D' = 'A';
    let quotaAdvice = '增配 +15% 核心份额';
    let finRate = 0.008;
    if (compositeScore < 70) {
      grade = 'D';
      quotaAdvice = '冻结新单 · 削减 30% 份额';
      finRate = -0.015;
    } else if (compositeScore < 80) {
      grade = 'C';
      quotaAdvice = '限额观察 · 削减 10% 份额';
      finRate = -0.006;
    } else if (compositeScore < 90) {
      grade = 'B';
      quotaAdvice = '维持基线份额';
      finRate = 0.002;
    }

    // Count consecutive misses across periods
    const periods = Array.from(new Set(list.map((r) => r.period))).sort();
    let consecutiveMisses = 0;
    for (let i = periods.length - 1; i >= 0; i--) {
      const pMetrics = computeSingleSliceMetrics(
        list.filter((r) => r.period === periods[i]),
        waiverMode
      );
      const pScore = computeCompositeScore(pMetrics, targets, weights);
      if (pScore < 82) {
        consecutiveMisses += 1;
      } else {
        break;
      }
    }

    const sortedIssues = list
      .filter((r) => !(r.onTimeRaw && r.inFull) || r.defectPpm > targets.ppm || r.inventoryDaysDio > targets.dio)
      .map((r) => r.rootCauseTag);

    rows.push({
      supplierId,
      supplierName: list[0].supplierName,
      category: list[0].category,
      region: list[0].region,
      orderCount: list.length,
      totalGmv,
      otif: Number(metrics.otif.toFixed(1)),
      dio: Number(metrics.dio.toFixed(1)),
      otd: Number(metrics.otd.toFixed(1)),
      ppm: Math.round(metrics.ppm),
      costRatio: Number(metrics.costRatio.toFixed(2)),
      compositeScore,
      grade,
      quotaAdvice,
      financialAdjustment: Math.round(totalGmv * finRate),
      consecutiveMisses,
      primaryIssue: sortedIssues[0] ?? '全指标运行平稳',
    });
  }

  return rows.sort((a, b) => a.compositeScore - b.compositeScore);
}

export function computeHeatmapMatrix(
  records: ScmRecord[],
  targets: KpiTargets,
  weights: ScmWeights,
  waiverMode: 'net' | 'raw'
): { categories: string[]; regions: string[]; cells: HeatmapCell[] } {
  const categories = Array.from(new Set(records.map((r) => r.category)));
  const regions = Array.from(new Set(records.map((r) => r.region)));
  const cells: HeatmapCell[] = [];

  for (const cat of categories) {
    for (const reg of regions) {
      const slice = records.filter((r) => r.category === cat && r.region === reg);
      if (slice.length === 0) continue;
      const m = computeSingleSliceMetrics(slice, waiverMode);
      const score = computeCompositeScore(m, targets, weights);
      cells.push({
        category: cat,
        region: reg,
        count: slice.length,
        otif: Number(m.otif.toFixed(1)),
        dio: Number(m.dio.toFixed(1)),
        otd: Number(m.otd.toFixed(1)),
        ppm: Math.round(m.ppm),
        costRatio: Number(m.costRatio.toFixed(2)),
        compositeScore: score,
      });
    }
  }

  return { categories, regions, cells };
}

export function computeRootCauseContributors(
  records: ScmRecord[],
  kpiKey: KpiKey,
  targets: KpiTargets,
  waiverMode: 'net' | 'raw',
  groupBy: 'supplierName' | 'route' | 'sku'
): RootCauseContributor[] {
  const groups = new Map<string, ScmRecord[]>();
  for (const r of records) {
    const k = r[groupBy];
    const arr = groups.get(k) ?? [];
    arr.push(r);
    groups.set(k, arr);
  }

  const targetVal = targets[kpiKey];
  const rawList: Array<{
    key: string;
    label: string;
    subLabel: string;
    recordCount: number;
    metricValue: number;
    impactMagnitude: number;
    primaryTag: string;
  }> = [];

  for (const [k, list] of groups.entries()) {
    const m = computeSingleSliceMetrics(list, waiverMode);
    const val = m[kpiKey];
    let drag = 0;
    if (kpiKey === 'otif') {
      drag = Math.max(0, targetVal - val) * list.length;
    } else {
      drag = Math.max(0, val - targetVal) * list.length;
    }

    const subLabel =
      groupBy === 'supplierName'
        ? `${list[0].category} · ${list[0].region}`
        : groupBy === 'route'
        ? `${list[0].supplierName}`
        : `${list[0].supplierName} · ${list[0].route}`;

    const badRecord =
      list.find((r) => !(r.onTimeRaw && r.inFull) || r.defectPpm > targets.ppm) ?? list[0];

    rawList.push({
      key: k,
      label: k,
      subLabel,
      recordCount: list.length,
      metricValue: Number(val.toFixed(kpiKey === 'ppm' ? 0 : kpiKey === 'costRatio' ? 2 : 1)),
      impactMagnitude: drag,
      primaryTag: badRecord.rootCauseTag,
    });
  }

  const totalDrag = rawList.reduce((acc, item) => acc + item.impactMagnitude, 0);

  return rawList
    .map((item) => {
      const share = totalDrag > 0 ? (item.impactMagnitude / totalDrag) * 100 : 0;
      const suggestedAction =
        kpiKey === 'otif'
          ? '锁定备选产能并设立前置 VMI 安全池'
          : kpiKey === 'dio'
          ? '切换动态补货并清理长库龄呆滞料'
          : kpiKey === 'otd'
          ? '优化干线甩挂班次与直发路由'
          : kpiKey === 'ppm'
          ? '派发 SQE 8D 整改并加严 IQC 全检'
          : '剥离加急空运溢价并重谈承运阶梯费率';

      return {
        ...item,
        targetValue: targetVal,
        gapContributionPct: Number(share.toFixed(1)),
        suggestedAction,
      };
    })
    .sort((a, b) => b.impactMagnitude - a.impactMagnitude);
}

export function formatCurrencyCNY(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000) {
    return `${sign}¥${(abs / 10000).toFixed(1)}万`;
  }
  return `${sign}¥${abs.toLocaleString('zh-CN')}`;
}
