import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db/database';
import type {
  UtilityProperty,
  UtilityPaymentType,
  UtilityRecord,
  UtilityRecordType,
  TariffMode,
  UtilityTierConfig,
  UtilityTierBreakdown
} from '../types';
import {
  Building2,
  Plus,
  Trash2,
  Pencil,
  Gauge,
  CheckCircle2,
  Clock,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Layers,
  ListChecks,
  SlidersHorizontal,
  Download,
  X,
  AlertTriangle,
  ArrowRight,
  Droplets,
  Zap,
  Flame,
  Receipt
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';

type UtilitiesSubTab = 'analytics' | 'records' | 'directory';
type PeriodHorizon = '6m' | '12m' | 'all';

const SERVICE_COLORS = [
  '#f59e0b', // amber
  '#0ea5e9', // sky
  '#ef4444', // red
  '#f97316', // orange
  '#64748b', // slate
  '#06b6d4', // cyan
  '#8b5cf6', // violet
  '#3b82f6', // blue
  '#10b981', // emerald
  '#ec4899'  // pink
];

const UNIT_PRESETS = ['кВт·ч', 'м³', 'Гкал', 'мес', 'чел.', 'м²', 'ед.'];

function formatMonthLabel(period: string): string {
  const [y, m] = period.split('-');
  if (!y || !m) return period;
  const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  return d.toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' });
}

function formatMonthFull(period: string): string {
  const [y, m] = period.split('-');
  if (!y || !m) return period;
  const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  const str = d.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function generateRecentPeriods(count: number): string[] {
  const res: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    res.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return res;
}

const DEFAULT_TIER1_LIMIT = 400;
const DEFAULT_TIER2_LIMIT = 750;

function getDefaultTierConfig(pt?: UtilityPaymentType, baseRateOverride?: number): UtilityTierConfig {
  if (pt?.tierConfig) {
    const l1 = pt.tierConfig.tier1Limit > 0 ? pt.tierConfig.tier1Limit : DEFAULT_TIER1_LIMIT;
    const l2 = pt.tierConfig.tier2Limit >= l1 ? pt.tierConfig.tier2Limit : Math.max(l1, DEFAULT_TIER2_LIMIT);
    const r1 = pt.tierConfig.tier1Rate ?? pt.currentTariff ?? 25;
    return {
      tier1Limit: l1,
      tier2Limit: l2,
      tier1Rate: r1,
      tier2Rate: pt.tierConfig.tier2Rate ?? Math.round(r1 * 1.28 * 100) / 100,
      tier3Rate: pt.tierConfig.tier3Rate ?? Math.round(r1 * 1.6 * 100) / 100
    };
  }
  const base = baseRateOverride ?? pt?.currentTariff ?? 25;
  return {
    tier1Limit: DEFAULT_TIER1_LIMIT,
    tier2Limit: DEFAULT_TIER2_LIMIT,
    tier1Rate: base,
    tier2Rate: Math.round(base * 1.28 * 100) / 100,
    tier3Rate: Math.round(base * 1.6 * 100) / 100
  };
}

function getPreviousPeriod(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function computeTierBreakdown(
  consumption: number,
  config: UtilityTierConfig,
  options?: { perPerson?: boolean; residentsCount?: number }
): { breakdown: UtilityTierBreakdown; totalAmount: number; effectiveTariff: number } {
  const safeCons = Math.max(0, consumption);
  const perPerson = Boolean(options?.perPerson);
  const residents = Math.max(1, Math.round(options?.residentsCount ?? 1));
  const multiplier = perPerson ? residents : 1;

  const baseL1 = Math.max(0, config.tier1Limit);
  const baseL2 = Math.max(baseL1, config.tier2Limit);
  const l1 = Math.round(baseL1 * multiplier * 1000) / 1000;
  const l2 = Math.round(baseL2 * multiplier * 1000) / 1000;

  const t1Units = Math.round(Math.min(safeCons, l1) * 1000) / 1000;
  const t2Units = Math.round(Math.max(0, Math.min(safeCons, l2) - l1) * 1000) / 1000;
  const t3Units = Math.round(Math.max(0, safeCons - l2) * 1000) / 1000;

  const t1Amt = Math.round(t1Units * config.tier1Rate * 100) / 100;
  const t2Amt = Math.round(t2Units * config.tier2Rate * 100) / 100;
  const t3Amt = Math.round(t3Units * config.tier3Rate * 100) / 100;
  const totalAmount = Math.round((t1Amt + t2Amt + t3Amt) * 100) / 100;
  const effectiveTariff = safeCons > 0 ? Math.round((totalAmount / safeCons) * 100) / 100 : config.tier1Rate;

  return {
    breakdown: {
      tier1Limit: l1,
      tier2Limit: l2,
      perPerson,
      residentsCount: residents,
      perPersonTier1Limit: baseL1,
      perPersonTier2Limit: baseL2,
      tier1Units: t1Units,
      tier1Rate: config.tier1Rate,
      tier1Amount: t1Amt,
      tier2Units: t2Units,
      tier2Rate: config.tier2Rate,
      tier2Amount: t2Amt,
      tier3Units: t3Units,
      tier3Rate: config.tier3Rate,
      tier3Amount: t3Amt
    },
    totalAmount,
    effectiveTariff
  };
}

export const UtilitiesTab: React.FC = () => {
  const [properties, setProperties] = useState<UtilityProperty[]>([]);
  const [paymentTypes, setPaymentTypes] = useState<UtilityPaymentType[]>([]);
  const [records, setRecords] = useState<UtilityRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Navigation & Global Filters
  const [subTab, setSubTab] = useState<UtilitiesSubTab>('analytics');
  const [selectedPropertyId, setSelectedPropertyId] = useState<number | 'all'>('all');
  const [chartHorizon, setChartHorizon] = useState<PeriodHorizon>('6m');
  const [combinedChartMode, setCombinedChartMode] = useState<'line' | 'bar'>('line');
  const [hiddenServiceIds, setHiddenServiceIds] = useState<number[]>([]);

  // Ledger filters
  const [filterServiceId, setFilterServiceId] = useState<number | 'all'>('all');
  const [filterPeriod, setFilterPeriod] = useState<string>('all');
  const [filterPaidStatus, setFilterPaidStatus] = useState<'all' | 'paid' | 'unpaid' | 'debt'>('all');

  // Toast notification
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Record Entry / Edit Modal State
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<UtilityRecord | null>(null);

  const currentPeriod = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [formPropertyId, setFormPropertyId] = useState<number>(0);
  const [formPaymentTypeId, setFormPaymentTypeId] = useState<number>(0);
  const [formRecordType, setFormRecordType] = useState<UtilityRecordType>('regular');
  const [debtIncludeReadings, setDebtIncludeReadings] = useState<boolean>(false);
  const [formPeriod, setFormPeriod] = useState<string>(currentPeriod);
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [formPerPerson, setFormPerPerson] = useState<boolean>(false);
  const [formResidentsCount, setFormResidentsCount] = useState<string>('1');
  const [formPrevReading, setFormPrevReading] = useState<string>('0');
  const [formCurrReading, setFormCurrReading] = useState<string>('');
  const [formTariff, setFormTariff] = useState<string>('0');
  const [formTariffMode, setFormTariffMode] = useState<TariffMode>('flat');
  const [formTier1Limit, setFormTier1Limit] = useState<string>(String(DEFAULT_TIER1_LIMIT));
  const [formTier2Limit, setFormTier2Limit] = useState<string>(String(DEFAULT_TIER2_LIMIT));
  const [formTier1Rate, setFormTier1Rate] = useState<string>('25');
  const [formTier2Rate, setFormTier2Rate] = useState<string>('32');
  const [formTier3Rate, setFormTier3Rate] = useState<string>('40');
  const [formAmountOverride, setFormAmountOverride] = useState<string>('');
  const [isAmountManual, setIsAmountManual] = useState<boolean>(false);
  const [formIsPaid, setFormIsPaid] = useState<boolean>(true);
  const [formNote, setFormNote] = useState<string>('');
  const [formUpdateDefaultTariff, setFormUpdateDefaultTariff] = useState<boolean>(true);
  const [formSyncToExpenses, setFormSyncToExpenses] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Property Add / Edit State (Directory sub-tab)
  const [propName, setPropName] = useState('');
  const [propAddress, setPropAddress] = useState('');
  const [propArea, setPropArea] = useState('');
  const [propResidents, setPropResidents] = useState('1');
  const [editingProperty, setEditingProperty] = useState<UtilityProperty | null>(null);

  // Payment Type Add / Edit State (Directory sub-tab)
  const [ptName, setPtName] = useState('');
  const [ptHasMeter, setPtHasMeter] = useState<boolean>(true);
  const [ptPerPerson, setPtPerPerson] = useState<boolean>(false);
  const [ptUnit, setPtUnit] = useState('кВт·ч');
  const [ptTariff, setPtTariff] = useState('');
  const [ptTariffMode, setPtTariffMode] = useState<TariffMode>('flat');
  const [ptTier1Limit, setPtTier1Limit] = useState<string>(String(DEFAULT_TIER1_LIMIT));
  const [ptTier2Limit, setPtTier2Limit] = useState<string>(String(DEFAULT_TIER2_LIMIT));
  const [ptTier1Rate, setPtTier1Rate] = useState<string>('25');
  const [ptTier2Rate, setPtTier2Rate] = useState<string>('32');
  const [ptTier3Rate, setPtTier3Rate] = useState<string>('40');
  const [ptColor, setPtColor] = useState(SERVICE_COLORS[0]);
  const [editingPaymentType, setEditingPaymentType] = useState<UtilityPaymentType | null>(null);

  // Inline Tariff Quick Edit State
  const [inlineTariffEditId, setInlineTariffEditId] = useState<number | null>(null);
  const [inlineTariffValue, setInlineTariffValue] = useState<string>('');
  const [inlineTier1Rate, setInlineTier1Rate] = useState<string>('');
  const [inlineTier2Rate, setInlineTier2Rate] = useState<string>('');
  const [inlineTier3Rate, setInlineTier3Rate] = useState<string>('');

  // Inline Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'property'; item: UtilityProperty; linkedCount: number }
    | { kind: 'paymentType'; item: UtilityPaymentType; linkedCount: number }
    | { kind: 'record'; item: UtilityRecord }
    | null
  >(null);

  const loadData = async () => {
    try {
      const [props, pTypes, recs] = await Promise.all([
        db.utilityProperties.toArray(),
        db.utilityPaymentTypes.toArray(),
        db.utilityRecords.toArray()
      ]);
      setProperties(props);
      setPaymentTypes(pTypes);
      // Sort records newest period & date first
      recs.sort((a, b) => {
        if (b.period !== a.period) return b.period.localeCompare(a.period);
        return b.date.localeCompare(a.date);
      });
      setRecords(recs);
    } catch (err) {
      console.error('Ошибка загрузки коммунальных данных:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Lookup maps
  const propertyMap = useMemo(() => {
    const map = new Map<number, UtilityProperty>();
    properties.forEach(p => {
      if (p.id !== undefined) map.set(p.id, p);
    });
    return map;
  }, [properties]);

  const paymentTypeMap = useMemo(() => {
    const map = new Map<number, UtilityPaymentType>();
    paymentTypes.forEach(pt => {
      if (pt.id !== undefined) map.set(pt.id, pt);
    });
    return map;
  }, [paymentTypes]);

  // Helper: pre-fill previous reading, residents count and tariff when adding a record
  const prefillForSelection = (
    propId: number,
    ptId: number,
    targetPeriod: string,
    allRecords: UtilityRecord[],
    allPaymentTypes: UtilityPaymentType[],
    allProperties: UtilityProperty[] = properties,
    recTypeOverride?: UtilityRecordType
  ) => {
    const pt = allPaymentTypes.find(p => p.id === ptId);
    if (!pt) return;
    const prop = allProperties.find(p => p.id === propId);
    const activeRecType = recTypeOverride ?? formRecordType;

    // Find latest prior regular record for this (propertyId, paymentTypeId)
    const matching = allRecords
      .filter(r => r.propertyId === propId && r.paymentTypeId === ptId && r.recordType !== 'debt')
      .sort((a, b) => {
        if (b.period !== a.period) return b.period.localeCompare(a.period);
        return b.date.localeCompare(a.date);
      });

    const prior = matching.find(r => r.period < targetPeriod) || matching[0];

    const isPerPerson = Boolean(pt.perPerson);
    setFormPerPerson(isPerPerson);
    const defaultResidents = prop?.residentsCount && prop.residentsCount >= 1
      ? prop.residentsCount
      : prior?.residentsCount && prior.residentsCount >= 1
        ? prior.residentsCount
        : 1;
    setFormResidentsCount(String(defaultResidents));

    const isTiered = pt.hasMeter && (pt.tariffMode === 'tiered' || prior?.tariffMode === 'tiered');
    setFormTariffMode(isTiered ? 'tiered' : 'flat');

    const fallbackConfig = prior?.tierBreakdown
      ? {
          tier1Limit: prior.tierBreakdown.perPersonTier1Limit ?? pt.tierConfig?.tier1Limit ?? prior.tierBreakdown.tier1Limit,
          tier2Limit: prior.tierBreakdown.perPersonTier2Limit ?? pt.tierConfig?.tier2Limit ?? prior.tierBreakdown.tier2Limit,
          tier1Rate: prior.tierBreakdown.tier1Rate,
          tier2Rate: prior.tierBreakdown.tier2Rate,
          tier3Rate: prior.tierBreakdown.tier3Rate
        }
      : getDefaultTierConfig(pt, prior?.tariff);

    setFormTier1Limit(String(fallbackConfig.tier1Limit));
    setFormTier2Limit(String(fallbackConfig.tier2Limit));
    setFormTier1Rate(String(fallbackConfig.tier1Rate));
    setFormTier2Rate(String(fallbackConfig.tier2Rate));
    setFormTier3Rate(String(fallbackConfig.tier3Rate));

    const suggestedTariff = isTiered
      ? fallbackConfig.tier1Rate
      : prior
        ? prior.tariff
        : pt.currentTariff;
    setFormTariff(String(suggestedTariff ?? 0));

    if (activeRecType === 'debt') {
      setFormPrevReading(String(prior?.currentReading ?? 0));
      setFormCurrReading('');
      setFormAmountOverride('');
      setIsAmountManual(true);
      return;
    }

    if (pt.hasMeter) {
      const prevVal = prior?.currentReading ?? 0;
      setFormPrevReading(String(prevVal));
      setFormCurrReading('');
      setFormAmountOverride('');
      setIsAmountManual(false);
    } else {
      setFormPrevReading('0');
      setFormCurrReading('');
      const computedFixed = isPerPerson
        ? Math.round((suggestedTariff ?? 0) * defaultResidents * 100) / 100
        : suggestedTariff ?? 0;
      setFormAmountOverride(String(computedFixed));
      setIsAmountManual(!isPerPerson);
    }
  };

  const openAddRecordModal = (
    presetPropertyId?: number,
    presetPaymentTypeId?: number,
    recordType: UtilityRecordType = 'regular'
  ) => {
    if (properties.length === 0 || paymentTypes.length === 0) {
      setSubTab('directory');
      showToast('Сначала добавьте хотя бы один объект недвижимости и вид платежа', 'error');
      return;
    }

    const defaultPropId =
      presetPropertyId ??
      (selectedPropertyId !== 'all' ? selectedPropertyId : properties[0].id ?? 0);
    const defaultPtId = presetPaymentTypeId ?? (paymentTypes[0].id ?? 0);
    const targetPeriod = recordType === 'debt' ? getPreviousPeriod() : currentPeriod;

    setEditingRecord(null);
    setFormRecordType(recordType);
    setDebtIncludeReadings(false);
    setFormPropertyId(defaultPropId);
    setFormPaymentTypeId(defaultPtId);
    setFormPeriod(targetPeriod);
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormIsPaid(recordType !== 'debt');
    setFormNote('');
    setFormUpdateDefaultTariff(recordType !== 'debt');
    setFormSyncToExpenses(false);
    setFormError(null);

    prefillForSelection(
      defaultPropId,
      defaultPtId,
      targetPeriod,
      records,
      paymentTypes,
      properties,
      recordType
    );
    setIsRecordModalOpen(true);
  };

  const openEditRecordModal = (rec: UtilityRecord) => {
    const pt = paymentTypeMap.get(rec.paymentTypeId);
    const prop = propertyMap.get(rec.propertyId);
    const recType: UtilityRecordType = rec.recordType === 'debt' ? 'debt' : 'regular';
    const isTiered = rec.hasMeter && (rec.tariffMode === 'tiered' || Boolean(rec.tierBreakdown));
    const perPersonFlag = rec.tierBreakdown?.perPerson ?? pt?.perPerson ?? false;
    const resCount = rec.residentsCount ?? rec.tierBreakdown?.residentsCount ?? prop?.residentsCount ?? 1;
    const tierCfg = rec.tierBreakdown
      ? {
          tier1Limit: rec.tierBreakdown.perPersonTier1Limit ?? rec.tierBreakdown.tier1Limit,
          tier2Limit: rec.tierBreakdown.perPersonTier2Limit ?? rec.tierBreakdown.tier2Limit,
          tier1Rate: rec.tierBreakdown.tier1Rate,
          tier2Rate: rec.tierBreakdown.tier2Rate,
          tier3Rate: rec.tierBreakdown.tier3Rate
        }
      : getDefaultTierConfig(pt, rec.tariff);

    setEditingRecord(rec);
    setFormRecordType(recType);
    setDebtIncludeReadings(recType === 'debt' ? Boolean(rec.hasMeter && rec.currentReading !== undefined) : false);
    setFormPropertyId(rec.propertyId);
    setFormPaymentTypeId(rec.paymentTypeId);
    setFormPeriod(rec.period);
    setFormDate(rec.date);
    setFormPerPerson(perPersonFlag);
    setFormResidentsCount(String(resCount));
    setFormPrevReading(String(rec.previousReading ?? 0));
    setFormCurrReading(rec.currentReading !== undefined ? String(rec.currentReading) : '');
    setFormTariff(String(rec.tariff));
    setFormTariffMode(isTiered ? 'tiered' : 'flat');
    setFormTier1Limit(String(tierCfg.tier1Limit));
    setFormTier2Limit(String(tierCfg.tier2Limit));
    setFormTier1Rate(String(tierCfg.tier1Rate));
    setFormTier2Rate(String(tierCfg.tier2Rate));
    setFormTier3Rate(String(tierCfg.tier3Rate));
    setFormAmountOverride(String(rec.amount));
    setIsAmountManual(recType === 'debt' || !rec.hasMeter);
    setFormIsPaid(rec.isPaid);
    setFormNote(rec.note || '');
    setFormUpdateDefaultTariff(false);
    setFormSyncToExpenses(false);
    setFormError(null);
    setIsRecordModalOpen(true);
  };

  const activeFormPaymentType = paymentTypeMap.get(formPaymentTypeId);
  const activeFormBaseHasMeter = editingRecord
    ? editingRecord.hasMeter
    : activeFormPaymentType?.hasMeter ?? true;
  const activeFormHasMeter =
    formRecordType === 'debt'
      ? debtIncludeReadings && Boolean(activeFormPaymentType?.hasMeter ?? activeFormBaseHasMeter)
      : activeFormBaseHasMeter;

  const parsedFormResidents = Math.max(1, parseInt(formResidentsCount, 10) || 1);

  // Computed consumption and total inside record modal
  const computedConsumption = useMemo(() => {
    if (!activeFormHasMeter) return 0;
    const prev = parseFloat(formPrevReading) || 0;
    const curr = parseFloat(formCurrReading);
    if (isNaN(curr)) return 0;
    return Math.round((curr - prev) * 1000) / 1000;
  }, [activeFormHasMeter, formPrevReading, formCurrReading]);

  const computedTierPreview = useMemo(() => {
    if (!activeFormHasMeter || formTariffMode !== 'tiered') return null;
    const l1 = Math.max(0, parseFloat(formTier1Limit) || 0);
    const rawL2 = parseFloat(formTier2Limit);
    const l2 = Math.max(l1, isNaN(rawL2) ? l1 : rawL2);
    const r1 = Math.max(0, parseFloat(formTier1Rate) || 0);
    const r2 = Math.max(0, parseFloat(formTier2Rate) || 0);
    const r3 = Math.max(0, parseFloat(formTier3Rate) || 0);

    return computeTierBreakdown(
      computedConsumption,
      {
        tier1Limit: l1,
        tier2Limit: l2,
        tier1Rate: r1,
        tier2Rate: r2,
        tier3Rate: r3
      },
      { perPerson: formPerPerson, residentsCount: parsedFormResidents }
    );
  }, [
    activeFormHasMeter,
    formTariffMode,
    computedConsumption,
    formTier1Limit,
    formTier2Limit,
    formTier1Rate,
    formTier2Rate,
    formTier3Rate,
    formPerPerson,
    parsedFormResidents
  ]);

  const computedAutoAmount = useMemo(() => {
    if (formRecordType === 'debt' && !debtIncludeReadings) {
      return Math.max(0, parseFloat(formAmountOverride) || 0);
    }
    if (!activeFormHasMeter) {
      const tariffNum = parseFloat(formTariff) || 0;
      const mult = formPerPerson ? parsedFormResidents : 1;
      return Math.round(tariffNum * mult * 100) / 100;
    }
    if (formTariffMode === 'tiered' && computedTierPreview) {
      return computedTierPreview.totalAmount;
    }
    const tariffNum = parseFloat(formTariff) || 0;
    if (computedConsumption <= 0) return 0;
    return Math.round(computedConsumption * tariffNum * 100) / 100;
  }, [
    formRecordType,
    debtIncludeReadings,
    formAmountOverride,
    activeFormHasMeter,
    formTariffMode,
    computedTierPreview,
    computedConsumption,
    formTariff,
    formPerPerson,
    parsedFormResidents
  ]);

  const effectiveAmount =
    formRecordType === 'debt' && !debtIncludeReadings
      ? parseFloat(formAmountOverride) || 0
      : isAmountManual
        ? parseFloat(formAmountOverride) || 0
        : computedAutoAmount;

  const handleSaveRecord = async (e: React.FormEvent, advanceNextService = false) => {
    e.preventDefault();
    setFormError(null);

    if (!formPropertyId || !formPaymentTypeId) {
      setFormError('Выберите объект недвижимости и вид платежа');
      return;
    }

    const isDebtOnlyAmount = formRecordType === 'debt' && !debtIncludeReadings;
    const isTieredActive = !isDebtOnlyAmount && activeFormHasMeter && formTariffMode === 'tiered';
    const residentsVal = formPerPerson ? Math.max(1, parseInt(formResidentsCount, 10) || 1) : undefined;
    if (formPerPerson && (isNaN(parseInt(formResidentsCount, 10)) || parseInt(formResidentsCount, 10) < 1)) {
      setFormError('Укажите корректное количество людей (не менее 1)');
      return;
    }

    let tariffNum = parseFloat(formTariff);
    let tierCfgToSave: UtilityTierConfig | undefined;

    if (isDebtOnlyAmount) {
      tariffNum = isNaN(tariffNum) || tariffNum < 0 ? 0 : tariffNum;
    } else if (isTieredActive) {
      const l1 = parseFloat(formTier1Limit);
      const l2 = parseFloat(formTier2Limit);
      const r1 = parseFloat(formTier1Rate);
      const r2 = parseFloat(formTier2Rate);
      const r3 = parseFloat(formTier3Rate);

      if (isNaN(l1) || l1 <= 0 || isNaN(l2) || l2 < l1) {
        setFormError('Порог 2-го уровня должен быть больше или равен порогу 1-го уровня');
        return;
      }
      if (isNaN(r1) || r1 < 0 || isNaN(r2) || r2 < 0 || isNaN(r3) || r3 < 0) {
        setFormError('Укажите корректные тарифы для всех 3 уровней');
        return;
      }
      tierCfgToSave = {
        tier1Limit: l1,
        tier2Limit: l2,
        tier1Rate: r1,
        tier2Rate: r2,
        tier3Rate: r3
      };
      tariffNum = r1;
    } else {
      if (isNaN(tariffNum) || tariffNum < 0) {
        setFormError('Укажите корректный тариф');
        return;
      }
    }

    let prevNum: number | undefined;
    let currNum: number | undefined;
    let consNum: number | undefined;

    if (!isDebtOnlyAmount && activeFormHasMeter) {
      prevNum = parseFloat(formPrevReading);
      currNum = parseFloat(formCurrReading);
      if (isNaN(prevNum) || prevNum < 0) {
        setFormError('Укажите корректное предыдущее показание');
        return;
      }
      if (isNaN(currNum) || currNum < 0) {
        setFormError('Введите текущее показание счетчика');
        return;
      }
      if (currNum < prevNum) {
        setFormError('Текущее показание не может быть меньше предыдущего');
        return;
      }
      consNum = Math.round((currNum - prevNum) * 1000) / 1000;
    }

    let computedBreakdown: UtilityTierBreakdown | undefined;
    if (isTieredActive && tierCfgToSave) {
      const res = computeTierBreakdown(consNum ?? 0, tierCfgToSave, {
        perPerson: formPerPerson,
        residentsCount: residentsVal ?? 1
      });
      computedBreakdown = res.breakdown;
      tariffNum = res.effectiveTariff;
    }

    const finalAmount = Math.round(effectiveAmount * 100) / 100;
    if (isNaN(finalAmount) || finalAmount < 0 || (isDebtOnlyAmount && finalAmount <= 0)) {
      setFormError(isDebtOnlyAmount ? 'Введите сумму долга больше 0' : 'Сумма платежа должна быть неотрицательной');
      return;
    }

    const payload: UtilityRecord = {
      propertyId: formPropertyId,
      paymentTypeId: formPaymentTypeId,
      period: formPeriod,
      date: formDate,
      recordType: formRecordType,
      hasMeter: isDebtOnlyAmount ? false : activeFormHasMeter,
      residentsCount: residentsVal,
      previousReading: prevNum,
      currentReading: currNum,
      consumption: consNum,
      tariff: tariffNum,
      tariffMode: isTieredActive ? 'tiered' : 'flat',
      tierBreakdown: computedBreakdown,
      amount: finalAmount,
      isPaid: formIsPaid,
      note: formNote.trim() || undefined,
      createdAt: editingRecord?.createdAt || new Date().toISOString()
    };

    try {
      if (editingRecord?.id) {
        await db.utilityRecords.update(editingRecord.id, payload);
        showToast('Запись обновлена');
      } else {
        await db.utilityRecords.add(payload);

        // Optional sync to main expenses tab
        if (formSyncToExpenses && finalAmount > 0) {
          const methods = await db.methods.toArray();
          const defaultMethod = methods[0]?.name || 'Карта';
          const propNameStr = propertyMap.get(formPropertyId)?.name || 'Недвижимость';
          const ptNameStr = paymentTypeMap.get(formPaymentTypeId)?.name || 'Коммунальные услуги';
          const debtPrefix = formRecordType === 'debt' ? 'Долг: ' : '';
          await db.expenses.add({
            amount: finalAmount,
            category: 'Жилье и КУ',
            method: defaultMethod,
            date: formDate,
            type: 'expense',
            expenseRole: 'basic',
            budgetDestination: 'none',
            note: `${debtPrefix}${propNameStr}: ${ptNameStr}${consNum !== undefined ? ` (${consNum} ${activeFormPaymentType?.unit || ''})` : ''}`,
            createdAt: new Date().toISOString()
          });
        }
        showToast(formRecordType === 'debt' ? 'Долг за прошлый период сохранен' : 'Показания и начисление сохранены');
      }

      // Update default tariff if changed & requested (for regular records)
      if (formRecordType !== 'debt' && formUpdateDefaultTariff && activeFormPaymentType?.id) {
        if (isTieredActive && tierCfgToSave) {
          await db.utilityPaymentTypes.update(activeFormPaymentType.id, {
            perPerson: formPerPerson,
            tariffMode: 'tiered',
            currentTariff: tierCfgToSave.tier1Rate,
            tierConfig: tierCfgToSave
          });
        } else {
          await db.utilityPaymentTypes.update(activeFormPaymentType.id, {
            perPerson: formPerPerson,
            tariffMode: 'flat',
            currentTariff: tariffNum,
            tierConfig: undefined
          });
        }
      }

      await loadData();
      const updatedRecords = await db.utilityRecords.toArray();
      const updatedTypes = await db.utilityPaymentTypes.toArray();
      const updatedProps = await db.utilityProperties.toArray();

      if (advanceNextService && !editingRecord) {
        const currentIndex = updatedTypes.findIndex(pt => pt.id === formPaymentTypeId);
        const nextIndex = (currentIndex + 1) % updatedTypes.length;
        const nextPt = updatedTypes[nextIndex];
        if (nextPt?.id) {
          setFormPaymentTypeId(nextPt.id);
          setFormNote('');
          prefillForSelection(
            formPropertyId,
            nextPt.id,
            formPeriod,
            updatedRecords,
            updatedTypes,
            updatedProps,
            formRecordType
          );
        } else {
          setIsRecordModalOpen(false);
        }
      } else {
        setIsRecordModalOpen(false);
        setEditingRecord(null);
      }
    } catch (err) {
      console.error(err);
      setFormError('Не удалось сохранить запись');
    }
  };

  // Toggle Paid status directly in table
  const handleTogglePaid = async (rec: UtilityRecord) => {
    if (!rec.id) return;
    await db.utilityRecords.update(rec.id, { isPaid: !rec.isPaid });
    loadData();
  };

  // Property CRUD
  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = propName.trim();
    if (!trimmed) {
      showToast('Введите название объекта недвижимости', 'error');
      return;
    }

    const areaVal = propArea.trim() ? parseFloat(propArea) : undefined;
    const resParsed = parseInt(propResidents, 10);
    const residentsVal = !isNaN(resParsed) && resParsed >= 1 ? resParsed : 1;

    if (editingProperty?.id) {
      await db.utilityProperties.update(editingProperty.id, {
        name: trimmed,
        address: propAddress.trim() || undefined,
        areaSqm: areaVal && !isNaN(areaVal) ? areaVal : undefined,
        residentsCount: residentsVal
      });
      showToast(`Объект «${trimmed}» обновлен`);
      setEditingProperty(null);
    } else {
      await db.utilityProperties.add({
        name: trimmed,
        address: propAddress.trim() || undefined,
        areaSqm: areaVal && !isNaN(areaVal) ? areaVal : undefined,
        residentsCount: residentsVal,
        createdAt: new Date().toISOString()
      });
      showToast(`Объект «${trimmed}» добавлен`);
    }

    setPropName('');
    setPropAddress('');
    setPropArea('');
    setPropResidents('1');
    loadData();
  };

  const startEditProperty = (prop: UtilityProperty) => {
    setEditingProperty(prop);
    setPropName(prop.name);
    setPropAddress(prop.address || '');
    setPropArea(prop.areaSqm !== undefined ? String(prop.areaSqm) : '');
    setPropResidents(String(prop.residentsCount && prop.residentsCount >= 1 ? prop.residentsCount : 1));
  };

  // Payment Type CRUD
  const handleSavePaymentType = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ptName.trim();
    if (!trimmed) {
      showToast('Введите название вида платежа', 'error');
      return;
    }

    const isTiered = ptHasMeter && ptTariffMode === 'tiered';
    let tariffVal = parseFloat(ptTariff);
    let tierCfg: UtilityTierConfig | undefined;

    if (isTiered) {
      const l1 = parseFloat(ptTier1Limit);
      const l2 = parseFloat(ptTier2Limit);
      const r1 = parseFloat(ptTier1Rate);
      const r2 = parseFloat(ptTier2Rate);
      const r3 = parseFloat(ptTier3Rate);

      if (isNaN(l1) || l1 <= 0 || isNaN(l2) || l2 < l1) {
        showToast('Порог 2-го уровня должен быть >= порогу 1-го уровня', 'error');
        return;
      }
      if (isNaN(r1) || r1 < 0 || isNaN(r2) || r2 < 0 || isNaN(r3) || r3 < 0) {
        showToast('Укажите корректные тарифы для всех 3 уровней', 'error');
        return;
      }
      tierCfg = {
        tier1Limit: l1,
        tier2Limit: l2,
        tier1Rate: r1,
        tier2Rate: r2,
        tier3Rate: r3
      };
      tariffVal = r1;
    } else {
      if (isNaN(tariffVal) || tariffVal < 0) {
        showToast('Укажите корректный тариф', 'error');
        return;
      }
    }

    const payload: Omit<UtilityPaymentType, 'id' | 'createdAt'> = {
      name: trimmed,
      hasMeter: ptHasMeter,
      unit: ptUnit.trim() || (ptHasMeter ? 'ед.' : ptPerPerson ? 'чел.' : 'мес'),
      currentTariff: tariffVal,
      perPerson: ptPerPerson,
      tariffMode: isTiered ? 'tiered' : 'flat',
      tierConfig: tierCfg,
      color: ptColor
    };

    if (editingPaymentType?.id) {
      await db.utilityPaymentTypes.update(editingPaymentType.id, payload);
      showToast(`Услуга «${trimmed}» обновлена`);
      setEditingPaymentType(null);
    } else {
      await db.utilityPaymentTypes.add({
        ...payload,
        createdAt: new Date().toISOString()
      });
      showToast(`Вид платежа «${trimmed}» добавлен`);
    }

    setPtName('');
    setPtTariff('');
    setPtHasMeter(true);
    setPtPerPerson(false);
    setPtTariffMode('flat');
    setPtTier1Limit(String(DEFAULT_TIER1_LIMIT));
    setPtTier2Limit(String(DEFAULT_TIER2_LIMIT));
    setPtTier1Rate('25');
    setPtTier2Rate('32');
    setPtTier3Rate('40');
    setPtUnit('кВт·ч');
    setPtColor(SERVICE_COLORS[(paymentTypes.length + 1) % SERVICE_COLORS.length]);
    loadData();
  };

  const startEditPaymentType = (pt: UtilityPaymentType) => {
    const isTiered = pt.hasMeter && pt.tariffMode === 'tiered';
    const cfg = getDefaultTierConfig(pt);
    setEditingPaymentType(pt);
    setPtName(pt.name);
    setPtHasMeter(pt.hasMeter);
    setPtPerPerson(Boolean(pt.perPerson));
    setPtUnit(pt.unit);
    setPtTariff(String(pt.currentTariff));
    setPtTariffMode(isTiered ? 'tiered' : 'flat');
    setPtTier1Limit(String(cfg.tier1Limit));
    setPtTier2Limit(String(cfg.tier2Limit));
    setPtTier1Rate(String(cfg.tier1Rate));
    setPtTier2Rate(String(cfg.tier2Rate));
    setPtTier3Rate(String(cfg.tier3Rate));
    setPtColor(pt.color || SERVICE_COLORS[0]);
  };

  const handleSaveInlineTariff = async (pt: UtilityPaymentType) => {
    if (!pt.id) return;
    if (pt.hasMeter && pt.tariffMode === 'tiered') {
      const r1 = parseFloat(inlineTier1Rate);
      const r2 = parseFloat(inlineTier2Rate);
      const r3 = parseFloat(inlineTier3Rate);
      if (isNaN(r1) || r1 < 0 || isNaN(r2) || r2 < 0 || isNaN(r3) || r3 < 0) {
        showToast('Некорректные значения тарифов', 'error');
        return;
      }
      const baseCfg = getDefaultTierConfig(pt);
      await db.utilityPaymentTypes.update(pt.id, {
        currentTariff: r1,
        tariffMode: 'tiered',
        tierConfig: {
          ...baseCfg,
          tier1Rate: r1,
          tier2Rate: r2,
          tier3Rate: r3
        }
      });
    } else {
      const val = parseFloat(inlineTariffValue);
      if (isNaN(val) || val < 0) {
        showToast('Некорректное значение тарифа', 'error');
        return;
      }
      await db.utilityPaymentTypes.update(pt.id, { currentTariff: val });
    }
    setInlineTariffEditId(null);
    showToast('Тариф обновлен');
    loadData();
  };

  // Unified Delete Execution (from confirmation modal)
  const executeDelete = async () => {
    if (!deleteTarget) return;

    try {
      if (deleteTarget.kind === 'property' && deleteTarget.item.id) {
        const propId = deleteTarget.item.id;
        await db.transaction('rw', [db.utilityProperties, db.utilityRecords], async () => {
          await db.utilityRecords.where('propertyId').equals(propId).delete();
          await db.utilityProperties.delete(propId);
        });
        if (selectedPropertyId === propId) {
          setSelectedPropertyId('all');
        }
        showToast(`Объект «${deleteTarget.item.name}» удален`);
      } else if (deleteTarget.kind === 'paymentType' && deleteTarget.item.id) {
        const ptId = deleteTarget.item.id;
        await db.transaction('rw', [db.utilityPaymentTypes, db.utilityRecords], async () => {
          await db.utilityRecords.where('paymentTypeId').equals(ptId).delete();
          await db.utilityPaymentTypes.delete(ptId);
        });
        if (filterServiceId === ptId) {
          setFilterServiceId('all');
        }
        showToast(`Вид платежа «${deleteTarget.item.name}» удален`);
      } else if (deleteTarget.kind === 'record' && deleteTarget.item.id) {
        await db.utilityRecords.delete(deleteTarget.item.id);
        showToast('Запись удалена');
      }
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      console.error(err);
      showToast('Ошибка при удалении', 'error');
    }
  };

  // Filtered records by selected Property
  const propertyFilteredRecords = useMemo(() => {
    if (selectedPropertyId === 'all') return records;
    return records.filter(r => r.propertyId === selectedPropertyId);
  }, [records, selectedPropertyId]);

  // Available periods across property records
  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    propertyFilteredRecords.forEach(r => set.add(r.period));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [propertyFilteredRecords]);

  // KPI metrics
  const kpiStats = useMemo(() => {
    // Latest active month with records, or currentPeriod
    const targetMonth = availablePeriods[0] || currentPeriod;
    const prevMonthDate = new Date(
      parseInt(targetMonth.split('-')[0], 10),
      parseInt(targetMonth.split('-')[1], 10) - 2,
      1
    );
    const prevMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

    const monthRecs = propertyFilteredRecords.filter(r => r.period === targetMonth);
    const prevMonthRecs = propertyFilteredRecords.filter(r => r.period === prevMonth);

    const monthTotal = monthRecs.reduce((s, r) => s + r.amount, 0);
    const monthPaid = monthRecs.filter(r => r.isPaid).reduce((s, r) => s + r.amount, 0);
    const monthUnpaid = monthRecs.filter(r => !r.isPaid).reduce((s, r) => s + r.amount, 0);
    const prevMonthTotal = prevMonthRecs.reduce((s, r) => s + r.amount, 0);

    // Average monthly across all recorded months
    const byMonth = new Map<string, number>();
    propertyFilteredRecords.forEach(r => {
      byMonth.set(r.period, (byMonth.get(r.period) || 0) + r.amount);
    });
    const monthCount = byMonth.size;
    const allTimeTotal = Array.from(byMonth.values()).reduce((s, v) => s + v, 0);
    const avgMonthly = monthCount > 0 ? Math.round(allTimeTotal / monthCount) : 0;

    const diff = monthTotal - prevMonthTotal;
    const diffPercent =
      prevMonthTotal > 0 ? Math.round((diff / prevMonthTotal) * 1000) / 10 : 0;

    // Total unpaid across all periods & past-month debt stats
    const totalAllUnpaid = propertyFilteredRecords
      .filter(r => !r.isPaid)
      .reduce((s, r) => s + r.amount, 0);

    const unpaidDebtRecords = propertyFilteredRecords.filter(
      r => !r.isPaid && r.recordType === 'debt'
    );
    const unpaidDebtTotal = unpaidDebtRecords.reduce((s, r) => s + r.amount, 0);

    return {
      targetMonth,
      monthTotal,
      monthPaid,
      monthUnpaid,
      monthCountItems: monthRecs.length,
      prevMonthTotal,
      diff,
      diffPercent,
      avgMonthly,
      totalAllUnpaid,
      unpaidDebtTotal,
      unpaidDebtCount: unpaidDebtRecords.length
    };
  }, [propertyFilteredRecords, availablePeriods, currentPeriod]);

  // Chart periods array based on horizon ('6m' | '12m' | 'all')
  const chartPeriods = useMemo(() => {
    if (chartHorizon === '6m') {
      return generateRecentPeriods(6);
    }
    if (chartHorizon === '12m') {
      return generateRecentPeriods(12);
    }
    // 'all' -> from earliest record to latest (or recent 6 if empty)
    if (propertyFilteredRecords.length === 0) {
      return generateRecentPeriods(6);
    }
    const sorted: string[] = Array.from<string>(new Set(propertyFilteredRecords.map(r => r.period))).sort();
    const minP = sorted[0];
    const maxP = sorted[sorted.length - 1] > currentPeriod ? sorted[sorted.length - 1] : currentPeriod;

    const [startY, startM] = minP.split('-').map(Number);
    const [endY, endM] = maxP.split('-').map(Number);
    const list: string[] = [];
    let cy = startY;
    let cm = startM;
    let guard = 0;
    while ((cy < endY || (cy === endY && cm <= endM)) && guard < 120) {
      list.push(`${cy}-${String(cm).padStart(2, '0')}`);
      cm++;
      if (cm > 12) {
        cm = 1;
        cy++;
      }
      guard++;
    }
    return list;
  }, [chartHorizon, propertyFilteredRecords, currentPeriod]);

  // Combined Monthly Data across all services (for the multi-line / multi-bar comparison chart)
  const combinedChartData = useMemo(() => {
    return chartPeriods.map(period => {
      const point: Record<string, any> = {
        period,
        monthLabel: formatMonthLabel(period),
        total: 0
      };

      const monthRecs = propertyFilteredRecords.filter(r => r.period === period);
      paymentTypes.forEach(pt => {
        if (!pt.id) return;
        const key = `svc_${pt.id}`;
        const recsForSvc = monthRecs.filter(r => r.paymentTypeId === pt.id);
        const sumAmt = recsForSvc.reduce((s, r) => s + r.amount, 0);
        const sumCons = recsForSvc.reduce((s, r) => s + (r.consumption || 0), 0);
        point[key] = Math.round(sumAmt * 100) / 100;
        point[`${key}_cons`] = Math.round(sumCons * 100) / 100;
        point.total += sumAmt;
      });

      point.total = Math.round(point.total * 100) / 100;
      return point;
    });
  }, [chartPeriods, propertyFilteredRecords, paymentTypes]);

  // Per-Service Separate Monthly Dynamics Cards (Электричество, Вода, Мусор и т.д.)
  const perServiceAnalytics = useMemo(() => {
    return paymentTypes.map(pt => {
      const ptId = pt.id!;
      const svcRecords = propertyFilteredRecords.filter(r => r.paymentTypeId === ptId);

      const monthlySeries = chartPeriods.map(period => {
        const monthRecs = svcRecords.filter(r => r.period === period);
        const amount = monthRecs.reduce((s, r) => s + r.amount, 0);
        const consumption = monthRecs.reduce((s, r) => s + (r.consumption || 0), 0);
        const avgTariff =
          monthRecs.length > 0
            ? Math.round((monthRecs.reduce((s, r) => s + r.tariff, 0) / monthRecs.length) * 100) / 100
            : pt.currentTariff;

        return {
          period,
          monthLabel: formatMonthLabel(period),
          amount: Math.round(amount * 100) / 100,
          consumption: Math.round(consumption * 100) / 100,
          tariff: avgTariff
        };
      });

      const nonZeroMonths = monthlySeries.filter(m => m.amount > 0);
      const totalPeriod = monthlySeries.reduce((s, m) => s + m.amount, 0);
      const totalConsumption = monthlySeries.reduce((s, m) => s + m.consumption, 0);
      const avgMonthly =
        nonZeroMonths.length > 0 ? Math.round(totalPeriod / nonZeroMonths.length) : 0;

      // Latest vs previous recorded month
      const lastRecorded = nonZeroMonths[nonZeroMonths.length - 1];
      const prevRecorded = nonZeroMonths[nonZeroMonths.length - 2];
      const latestAmount = lastRecorded ? lastRecorded.amount : 0;
      const latestPeriodLabel = lastRecorded ? formatMonthLabel(lastRecorded.period) : '';
      let momDiffPercent = 0;
      if (lastRecorded && prevRecorded && prevRecorded.amount > 0) {
        momDiffPercent =
          Math.round(((lastRecorded.amount - prevRecorded.amount) / prevRecorded.amount) * 1000) / 10;
      }

      return {
        paymentType: pt,
        recordsCount: svcRecords.length,
        monthlySeries,
        totalPeriod,
        totalConsumption,
        avgMonthly,
        latestAmount,
        latestPeriodLabel,
        momDiffPercent,
        hasComparison: Boolean(lastRecorded && prevRecorded)
      };
    });
  }, [paymentTypes, propertyFilteredRecords, chartPeriods]);

  // Filtered Ledger Records
  const ledgerRecords = useMemo(() => {
    return propertyFilteredRecords.filter(r => {
      if (filterServiceId !== 'all' && r.paymentTypeId !== filterServiceId) return false;
      if (filterPeriod !== 'all' && r.period !== filterPeriod) return false;
      if (filterPaidStatus === 'paid' && !r.isPaid) return false;
      if (filterPaidStatus === 'unpaid' && r.isPaid) return false;
      if (filterPaidStatus === 'debt' && r.recordType !== 'debt') return false;
      return true;
    });
  }, [propertyFilteredRecords, filterServiceId, filterPeriod, filterPaidStatus]);

  const toggleServiceVisibility = (ptId: number) => {
    setHiddenServiceIds(prev =>
      prev.includes(ptId) ? prev.filter(id => id !== ptId) : [...prev, ptId]
    );
  };

  // CSV Export of Utilities Ledger
  const exportUtilitiesCSV = () => {
    let csv = '\uFEFFМесяц;Дата;Тип;Объект недвижимости;Вид платежа;Чел.;Пред. показания;Тек. показания;Расход;Ед. изм.;Тариф / Ср. тариф (₸);Уровни тарифа;Сумма (₸);Статус;Заметка\n';
    ledgerRecords.forEach(r => {
      const propNameStr = propertyMap.get(r.propertyId)?.name || 'Объект';
      const pt = paymentTypeMap.get(r.paymentTypeId);
      const ptNameStr = pt?.name || 'Услуга';
      const unitStr = pt?.unit || '';
      const recTypeStr = r.recordType === 'debt' ? 'Долг' : 'Начисление';
      const statusStr = r.isPaid ? 'Оплачено' : 'К оплате';
      const noteClean = (r.note || '').replace(/;/g, ',');
      let tierDesc = '';
      if (r.tariffMode === 'tiered' && r.tierBreakdown) {
        const b = r.tierBreakdown;
        const parts: string[] = [];
        if (b.tier1Units > 0) parts.push(`1 ур (до ${b.tier1Limit}): ${b.tier1Units}x${b.tier1Rate}=${b.tier1Amount}`);
        if (b.tier2Units > 0) parts.push(`2 ур (${b.tier1Limit}-${b.tier2Limit}): ${b.tier2Units}x${b.tier2Rate}=${b.tier2Amount}`);
        if (b.tier3Units > 0) parts.push(`3 ур (>${b.tier2Limit}): ${b.tier3Units}x${b.tier3Rate}=${b.tier3Amount}`);
        tierDesc = parts.join(' | ');
      }
      csv += `${r.period};${r.date};${recTypeStr};${propNameStr};${ptNameStr};${r.residentsCount ?? ''};${r.previousReading ?? ''};${r.currentReading ?? ''};${r.consumption ?? ''};${unitStr};${r.tariff};${tierDesc};${r.amount};${statusStr};${noteClean}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `utilities_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderServiceIcon = (name: string, color: string) => {
    const lower = name.toLowerCase();
    const style = { color };
    if (lower.includes('электр') || lower.includes('свет')) return <Zap className="w-4 h-4 shrink-0" style={style} />;
    if (lower.includes('вод')) return <Droplets className="w-4 h-4 shrink-0" style={style} />;
    if (lower.includes('газ') || lower.includes('отопл')) return <Flame className="w-4 h-4 shrink-0" style={style} />;
    return <Receipt className="w-4 h-4 shrink-0" style={style} />;
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-sm text-slate-500">Загрузка данных коммунальных платежей...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Inline Toast Banner */}
      {toast && (
        <div
          className={`fixed top-16 right-4 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2 transition-all ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Section Header + Primary CTA */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Коммунальные расходы и счетчики
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Учет показаний, тарифов и ежемесячных начислений по объектам недвижимости
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAddRecordModal(undefined, undefined, 'debt')}
              className="min-h-[44px] px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-sm font-semibold rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Clock className="w-4 h-4" />
              <span>Внести долг</span>
            </button>
            <button
              type="button"
              onClick={() => openAddRecordModal(undefined, undefined, 'regular')}
              className="min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-sm font-semibold rounded-xl shadow-xs transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Внести показания</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation + Property Selector */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          {/* Sub-tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setSubTab('analytics')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                subTab === 'analytics'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Динамика и графики</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('records')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                subTab === 'records'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Журнал ({propertyFilteredRecords.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                subTab === 'directory'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Объекты и тарифы</span>
            </button>
          </div>

          {/* Property filter segmented bar */}
          {subTab !== 'directory' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedPropertyId('all')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                  selectedPropertyId === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                Все объекты
              </button>
              {properties.map(prop => (
                <button
                  key={prop.id}
                  type="button"
                  onClick={() => prop.id && setSelectedPropertyId(prop.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    selectedPropertyId === prop.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span className="max-w-[140px] truncate">{prop.name}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSubTab('directory')}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
                title="Добавить или удалить объекты недвижимости"
              >
                + Объект
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================
          SUB-TAB 1: ANALYTICS & SEPARATE PER-ARTICLE MONTHLY CHARTS
         ======================================================================== */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
              <div className="text-xs font-medium text-slate-500">
                Начислено ({formatMonthLabel(kpiStats.targetMonth)})
              </div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpiStats.monthTotal.toLocaleString('ru-RU')} ₸
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {kpiStats.monthCountItems} {kpiStats.monthCountItems === 1 ? 'запись' : 'записей'}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
              <div className="text-xs font-medium text-slate-500">Среднемесячно</div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpiStats.avgMonthly.toLocaleString('ru-RU')} ₸
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {selectedPropertyId === 'all'
                  ? `Объектов: ${properties.length}`
                  : propertyMap.get(selectedPropertyId)?.name}
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
              <div className="text-xs font-medium text-slate-500">Статус оплаты и долг</div>
              {kpiStats.totalAllUnpaid > 0 ? (
                <>
                  <div className="text-xl sm:text-2xl font-bold text-amber-600 mt-1 tabular-nums">
                    {kpiStats.totalAllUnpaid.toLocaleString('ru-RU')} ₸
                  </div>
                  <div className="text-xs text-amber-700 mt-1 flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {kpiStats.unpaidDebtTotal > 0
                        ? `В т.ч. долг: ${kpiStats.unpaidDebtTotal.toLocaleString('ru-RU')} ₸`
                        : 'Ожидает оплаты'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xl sm:text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                    0 ₸
                  </div>
                  <div className="text-xs text-emerald-700 mt-1 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Все счета оплачены</span>
                  </div>
                </>
              )}
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
              <div className="text-xs font-medium text-slate-500">К прошлому месяцу</div>
              {kpiStats.prevMonthTotal > 0 ? (
                <>
                  <div
                    className={`text-xl sm:text-2xl font-bold mt-1 tabular-nums ${
                      kpiStats.diff > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {kpiStats.diff > 0 ? `+${kpiStats.diffPercent}%` : `${kpiStats.diffPercent}%`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {kpiStats.diff >= 0 ? '+' : ''}
                    {kpiStats.diff.toLocaleString('ru-RU')} ₸
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xl sm:text-2xl font-bold text-slate-400 mt-1 tabular-nums">
                    —
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Нужно 2 месяца данных</div>
                </>
              )}
            </div>
          </div>

          {/* Empty State if no records yet */}
          {propertyFilteredRecords.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <Gauge className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">
                  Показания и платежи еще не добавлены
                </h3>
                <p className="text-sm text-slate-500">
                  Внесите первые показания счетчиков или фиксированные платежи (электричество, вода, мусор, отопление), чтобы увидеть ежемесячную динамику по каждой статье расходов.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => openAddRecordModal()}
                  className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Внести первые показания</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('directory')}
                  className="min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl transition-colors"
                >
                  Настроить объекты и тарифы
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Combined Comparison Chart by Month & Expense Item */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Сравнительная динамика расходов по месяцам
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Динамика начислений в ₸ с разбивкой по каждой коммунальной статье
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Chart Mode */}
                    <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => setCombinedChartMode('line')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                          combinedChartMode === 'line'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Линии
                      </button>
                      <button
                        type="button"
                        onClick={() => setCombinedChartMode('bar')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                          combinedChartMode === 'bar'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Столбцы
                      </button>
                    </div>

                    {/* Horizon selector */}
                    <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                      {(['6m', '12m', 'all'] as PeriodHorizon[]).map(h => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setChartHorizon(h)}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                            chartHorizon === h
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {h === '6m' ? '6 мес' : h === '12m' ? '12 мес' : 'Все время'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Interactive service toggle buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {paymentTypes.map(pt => {
                    if (!pt.id) return null;
                    const isHidden = hiddenServiceIds.includes(pt.id);
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => toggleServiceVisibility(pt.id!)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all flex items-center gap-1.5 whitespace-nowrap ${
                          isHidden
                            ? 'bg-slate-50 text-slate-400 border-slate-200 line-through'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300 shadow-2xs'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: isHidden ? '#cbd5e1' : pt.color }}
                        />
                        <span>{pt.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="h-72 sm:h-80 w-full pt-1">
                  <ResponsiveContainer width="100%" height="100%">
                    {combinedChartMode === 'line' ? (
                      <LineChart data={combinedChartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          tickFormatter={val => (val >= 1000 ? `${(val / 1000).toFixed(0)}k` : `${val}`)}
                        />
                        <Tooltip
                          formatter={(value: number, name: string) => [
                            `${Number(value).toLocaleString('ru-RU')} ₸`,
                            name
                          ]}
                          labelFormatter={label => `Месяц: ${label}`}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        {paymentTypes
                          .filter(pt => pt.id && !hiddenServiceIds.includes(pt.id))
                          .map(pt => (
                            <Line
                              key={pt.id}
                              type="monotone"
                              dataKey={`svc_${pt.id}`}
                              name={pt.name}
                              stroke={pt.color}
                              strokeWidth={2.5}
                              dot={{ r: 3.5, strokeWidth: 2 }}
                              activeDot={{ r: 5 }}
                            />
                          ))}
                      </LineChart>
                    ) : (
                      <BarChart data={combinedChartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          tickFormatter={val => (val >= 1000 ? `${(val / 1000).toFixed(0)}k` : `${val}`)}
                        />
                        <Tooltip
                          formatter={(value: number, name: string) => [
                            `${Number(value).toLocaleString('ru-RU')} ₸`,
                            name
                          ]}
                          labelFormatter={label => `Месяц: ${label}`}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        {paymentTypes
                          .filter(pt => pt.id && !hiddenServiceIds.includes(pt.id))
                          .map(pt => (
                            <Bar
                              key={pt.id}
                              dataKey={`svc_${pt.id}`}
                              name={pt.name}
                              stackId="utilities"
                              fill={pt.color}
                              radius={[2, 2, 0, 0]}
                            />
                          ))}
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Dedicated Per-Article Charts Grid */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Графики динамики отдельно по каждой статье расходов
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ежемесячные затраты и объем потребления для каждой услуги (электричество, вода, мусор и т.д.)
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {perServiceAnalytics.map(item => {
                    const { paymentType: pt } = item;
                    return (
                      <div
                        key={pt.id}
                        className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 flex flex-col justify-between space-y-3"
                      >
                        {/* Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {renderServiceIcon(pt.name, pt.color)}
                              <h4 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                                {pt.name}
                              </h4>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 mt-1 tabular-nums">
                              <span>{pt.hasMeter ? 'По счетчику' : 'Фиксированный'}</span>
                              {pt.perPerson && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>от кол-ва чел.</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              {pt.hasMeter && pt.tariffMode === 'tiered' && pt.tierConfig ? (
                                <span
                                  title={`1 ур. до ${pt.tierConfig.tier1Limit}${pt.perPerson ? '/чел.' : ''}: ${pt.tierConfig.tier1Rate} ₸ · 2 ур. ${pt.tierConfig.tier1Limit}–${pt.tierConfig.tier2Limit}: ${pt.tierConfig.tier2Rate} ₸ · 3 ур. >${pt.tierConfig.tier2Limit}: ${pt.tierConfig.tier3Rate} ₸`}
                                >
                                  3 ур.: {pt.tierConfig.tier1Rate}/{pt.tierConfig.tier2Rate}/{pt.tierConfig.tier3Rate} ₸/{pt.unit}
                                </span>
                              ) : (
                                <span>
                                  Тариф: {pt.currentTariff.toLocaleString('ru-RU')} ₸/{pt.unit}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-base font-bold text-slate-900 tabular-nums">
                              {item.latestAmount > 0
                                ? `${item.latestAmount.toLocaleString('ru-RU')} ₸`
                                : '0 ₸'}
                            </div>
                            <div className="text-xs text-slate-500 flex items-center justify-end gap-1 mt-0.5 tabular-nums">
                              {item.latestPeriodLabel ? (
                                <>
                                  <span>{item.latestPeriodLabel}</span>
                                  {item.hasComparison && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={`font-semibold inline-flex items-center ${
                                          item.momDiffPercent > 0
                                            ? 'text-rose-600'
                                            : item.momDiffPercent < 0
                                              ? 'text-emerald-600'
                                              : 'text-slate-500'
                                        }`}
                                      >
                                        {item.momDiffPercent > 0 ? (
                                          <TrendingUp className="w-3 h-3 mr-0.5" />
                                        ) : item.momDiffPercent < 0 ? (
                                          <TrendingDown className="w-3 h-3 mr-0.5" />
                                        ) : null}
                                        {item.momDiffPercent > 0
                                          ? `+${item.momDiffPercent}%`
                                          : `${item.momDiffPercent}%`}
                                      </span>
                                    </>
                                  )}
                                </>
                              ) : (
                                <span>Нет записей</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Chart or prompt */}
                        {item.recordsCount === 0 ? (
                          <div className="h-44 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center p-4 text-center gap-2">
                            <p className="text-xs text-slate-500">
                              Нет показаний по статье «{pt.name}»
                            </p>
                            <button
                              type="button"
                              onClick={() => openAddRecordModal(undefined, pt.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            >
                              + Внести показания
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="h-48 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={item.monthlySeries}>
                                  <CartesianGrid
                                    strokeDasharray="3 3"
                                    vertical={false}
                                    stroke="#f1f5f9"
                                  />
                                  <XAxis
                                    dataKey="monthLabel"
                                    tick={{ fontSize: 10, fill: '#64748b' }}
                                  />
                                  <YAxis
                                    tick={{ fontSize: 10, fill: '#64748b' }}
                                    width={40}
                                    tickFormatter={val =>
                                      val >= 1000 ? `${(val / 1000).toFixed(0)}k` : `${val}`
                                    }
                                  />
                                  <Tooltip
                                    content={({ active, payload }) => {
                                      if (!active || !payload || payload.length === 0) return null;
                                      const row = payload[0].payload;
                                      return (
                                        <div className="bg-white border border-slate-200 rounded-xl shadow-md px-3 py-2 text-xs space-y-1">
                                          <div className="font-bold text-slate-900">
                                            {formatMonthFull(row.period)}
                                          </div>
                                          <div className="text-slate-700 tabular-nums">
                                            Сумма:{' '}
                                            <span className="font-bold">
                                              {Number(row.amount).toLocaleString('ru-RU')} ₸
                                            </span>
                                          </div>
                                          {pt.hasMeter && row.consumption > 0 && (
                                            <div className="text-slate-600 tabular-nums">
                                              Расход: {row.consumption} {pt.unit}
                                            </div>
                                          )}
                                          <div className="text-slate-500 tabular-nums">
                                            {pt.hasMeter && pt.tariffMode === 'tiered' ? 'Ср. тариф' : 'Тариф'}: {row.tariff} ₸/{pt.unit}
                                          </div>
                                        </div>
                                      );
                                    }}
                                  />
                                  <Bar
                                    dataKey="amount"
                                    name={pt.name}
                                    fill={pt.color}
                                    fillOpacity={0.85}
                                    radius={[5, 5, 0, 0]}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="amount"
                                    stroke={pt.color}
                                    strokeWidth={2}
                                    dot={{ r: 3, fill: '#fff', strokeWidth: 2 }}
                                  />
                                </ComposedChart>
                              </ResponsiveContainer>
                            </div>

                            {/* Clean unboxed bottom stats row */}
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                              <span>
                                Всего: <strong className="text-slate-900">{item.totalPeriod.toLocaleString('ru-RU')} ₸</strong>
                              </span>
                              <span>
                                Среднее: <strong className="text-slate-900">{item.avgMonthly.toLocaleString('ru-RU')} ₸/мес</strong>
                              </span>
                              {pt.hasMeter && item.totalConsumption > 0 && (
                                <span>
                                  Объем: <strong className="text-slate-900">{item.totalConsumption} {pt.unit}</strong>
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ========================================================================
          SUB-TAB 2: METER READINGS & PAYMENTS LEDGER
         ======================================================================== */}
      {subTab === 'records' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Журнал показаний счетчиков и платежей
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                История начислений, использованных тарифов и статусов оплаты
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterServiceId === 'all' ? 'all' : String(filterServiceId)}
                onChange={e =>
                  setFilterServiceId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800"
              >
                <option value="all">Все виды платежей</option>
                {paymentTypes.map(pt => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name}
                  </option>
                ))}
              </select>

              <select
                value={filterPeriod}
                onChange={e => setFilterPeriod(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800"
              >
                <option value="all">Все месяцы</option>
                {availablePeriods.map(p => (
                  <option key={p} value={p}>
                    {formatMonthFull(p)}
                  </option>
                ))}
              </select>

              <select
                value={filterPaidStatus}
                onChange={e => setFilterPaidStatus(e.target.value as any)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800"
              >
                <option value="all">Все статусы</option>
                <option value="paid">Оплачено</option>
                <option value="unpaid">К оплате (все)</option>
                <option value="debt">Долг за прошлые мес.</option>
              </select>

              {ledgerRecords.length > 0 && (
                <button
                  type="button"
                  onClick={exportUtilitiesCSV}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              )}
            </div>
          </div>

          {ledgerRecords.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl space-y-3">
              <p className="text-sm text-slate-500">Записей по выбранным фильтрам нет</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddRecordModal(undefined, undefined, 'regular')}
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Добавить запись</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddRecordModal(undefined, undefined, 'debt')}
                  className="min-h-[40px] px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5"
                >
                  <Clock className="w-4 h-4" />
                  <span>Внести долг</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {ledgerRecords.map(rec => {
                const prop = propertyMap.get(rec.propertyId);
                const pt = paymentTypeMap.get(rec.paymentTypeId);
                const serviceName = pt?.name || 'Услуга';
                const unit = pt?.unit || '';
                const color = pt?.color || '#3b82f6';
                const isDebtRecord = rec.recordType === 'debt';

                return (
                  <div
                    key={rec.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0 mt-0.5">
                        {renderServiceIcon(serviceName, color)}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold text-slate-900 text-sm">{serviceName}</span>
                          {isDebtRecord && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-xs font-semibold text-amber-700">
                                Долг за прошлые мес.
                              </span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-xs text-slate-500">
                            {prop?.name || 'Объект'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {formatMonthFull(rec.period)}
                          </span>
                        </div>

                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          {rec.residentsCount !== undefined && rec.residentsCount > 0 && (
                            <>
                              <span>{rec.residentsCount} чел.</span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                            </>
                          )}
                          {rec.hasMeter ? (
                            <>
                              <span>
                                Показания: {rec.previousReading ?? 0} → {rec.currentReading ?? 0} {unit}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-medium text-slate-800">
                                Расход: {rec.consumption ?? 0} {unit}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                            </>
                          ) : null}
                          {(!isDebtRecord || rec.tariff > 0) && (
                            <span>
                              {rec.tariffMode === 'tiered' && rec.tierBreakdown
                                ? `Ср. тариф: ${rec.tariff.toLocaleString('ru-RU')} ₸${unit ? `/${unit}` : ''}`
                                : `Тариф: ${rec.tariff.toLocaleString('ru-RU')} ₸${unit ? `/${unit}` : ''}`}
                            </span>
                          )}
                          {rec.note && (
                            <>
                              {(!isDebtRecord || rec.tariff > 0 || rec.hasMeter || (rec.residentsCount ?? 0) > 0) && (
                                <span aria-hidden="true" className="text-slate-300">·</span>
                              )}
                              <span className="text-slate-500 truncate max-w-[240px]">
                                {rec.note}
                              </span>
                            </>
                          )}
                        </div>

                        {rec.tariffMode === 'tiered' && rec.tierBreakdown && (
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            {rec.tierBreakdown.tier1Units > 0 && (
                              <span>
                                1 ур. (до {rec.tierBreakdown.tier1Limit}): {rec.tierBreakdown.tier1Units} × {rec.tierBreakdown.tier1Rate} ₸ = {rec.tierBreakdown.tier1Amount.toLocaleString('ru-RU')} ₸
                              </span>
                            )}
                            {rec.tierBreakdown.tier2Units > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <span>
                                  2 ур. ({rec.tierBreakdown.tier1Limit}–{rec.tierBreakdown.tier2Limit}): {rec.tierBreakdown.tier2Units} × {rec.tierBreakdown.tier2Rate} ₸ = {rec.tierBreakdown.tier2Amount.toLocaleString('ru-RU')} ₸
                                </span>
                              </>
                            )}
                            {rec.tierBreakdown.tier3Units > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <span>
                                  3 ур. (&gt;{rec.tierBreakdown.tier2Limit}): {rec.tierBreakdown.tier3Units} × {rec.tierBreakdown.tier3Rate} ₸ = {rec.tierBreakdown.tier3Amount.toLocaleString('ru-RU')} ₸
                                </span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0 pl-12 sm:pl-0">
                      <div className="text-left sm:text-right">
                        <div className="text-base font-bold text-slate-900 tabular-nums">
                          {rec.amount.toLocaleString('ru-RU')} ₸
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTogglePaid(rec)}
                          className={`text-xs font-medium inline-flex items-center gap-1 mt-0.5 ${
                            rec.isPaid
                              ? 'text-emerald-700 hover:text-emerald-800'
                              : 'text-amber-700 hover:text-amber-800'
                          }`}
                          title="Нажмите, чтобы переключить статус оплаты"
                        >
                          {rec.isPaid ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Оплачено</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              <span>К оплате</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditRecordModal(rec)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Редактировать"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'record', item: rec })}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Удалить"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================
          SUB-TAB 3: REAL ESTATE OBJECTS, PAYMENT TYPES & TARIFFS DIRECTORY
         ======================================================================== */}
      {subTab === 'directory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left: Real Estate Properties CRUD */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>Объекты недвижимости</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Добавляйте квартиры, дома, гаражи или коммерческие помещения для раздельного учета
              </p>
            </div>

            <form onSubmit={handleSaveProperty} className="space-y-3 pb-4 border-b border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Название объекта *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Например: Квартира на Абая"
                    value={propName}
                    onChange={e => setPropName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Проживает (чел.)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="1"
                    value={propResidents}
                    onChange={e => setPropResidents(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Площадь (м²)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="64.5"
                    value={propArea}
                    onChange={e => setPropArea(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Адрес или примечание (необязательно)
                </label>
                <input
                  type="text"
                  placeholder="ул. Абая 15, кв. 42"
                  value={propAddress}
                  onChange={e => setPropAddress(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingProperty ? 'Сохранить изменения' : 'Добавить объект'}</span>
                </button>
                {editingProperty && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProperty(null);
                      setPropName('');
                      setPropAddress('');
                      setPropArea('');
                      setPropResidents('1');
                    }}
                    className="min-h-[42px] px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Отмена
                  </button>
                )}
              </div>
            </form>

            {properties.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-4">
                Список объектов пуст. Добавьте первый объект выше.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {properties.map(prop => {
                  const linkedRecs = records.filter(r => r.propertyId === prop.id);
                  const totalSpent = linkedRecs.reduce((s, r) => s + r.amount, 0);
                  const resCount = prop.residentsCount && prop.residentsCount >= 1 ? prop.residentsCount : 1;
                  return (
                    <div
                      key={prop.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {prop.name}
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                          <span>{resCount} чел.</span>
                          <span aria-hidden="true">·</span>
                          {prop.address && (
                            <>
                              <span className="truncate max-w-[160px]">{prop.address}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          {prop.areaSqm !== undefined && (
                            <>
                              <span>{prop.areaSqm} м²</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>Записей: {linkedRecs.length}</span>
                          {totalSpent > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{totalSpent.toLocaleString('ru-RU')} ₸</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditProperty(prop)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Редактировать объект"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'property',
                              item: prop,
                              linkedCount: linkedRecs.length
                            })
                          }
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Удалить объект"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Payment Types & Tariffs CRUD */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600" />
                <span>Виды платежей и тарифы</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Добавляйте услуги и регулярно обновляйте актуальные тарифы
              </p>
            </div>

            <form onSubmit={handleSavePaymentType} className="space-y-3 pb-4 border-b border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Название статьи расхода *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Например: Электричество"
                    value={ptName}
                    onChange={e => setPtName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Тип расчета
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl min-h-[42px]">
                    <button
                      type="button"
                      onClick={() => {
                        setPtHasMeter(true);
                        if (ptUnit === 'мес' || ptUnit === 'чел.') setPtUnit('кВт·ч');
                      }}
                      className={`text-xs font-semibold rounded-lg transition-colors ${
                        ptHasMeter
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      По счетчику
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPtHasMeter(false);
                        setPtTariffMode('flat');
                        setPtUnit(ptPerPerson ? 'чел.' : 'мес');
                      }}
                      className={`text-xs font-semibold rounded-lg transition-colors ${
                        !ptHasMeter
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Фикс / квитанция
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ед. измерения
                  </label>
                  <select
                    value={UNIT_PRESETS.includes(ptUnit) ? ptUnit : 'custom'}
                    onChange={e => {
                      if (e.target.value !== 'custom') setPtUnit(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {UNIT_PRESETS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                {ptHasMeter && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Схема тарифа
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl min-h-[42px]">
                      <button
                        type="button"
                        onClick={() => setPtTariffMode('flat')}
                        className={`text-xs font-semibold rounded-lg transition-colors ${
                          ptTariffMode === 'flat'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Единый
                      </button>
                      <button
                        type="button"
                        onClick={() => setPtTariffMode('tiered')}
                        className={`text-xs font-semibold rounded-lg transition-colors ${
                          ptTariffMode === 'tiered'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        3 уровня
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none py-0.5">
                <input
                  type="checkbox"
                  checked={ptPerPerson}
                  onChange={e => {
                    const checked = e.target.checked;
                    setPtPerPerson(checked);
                    if (!ptHasMeter) {
                      setPtUnit(checked ? 'чел.' : 'мес');
                    }
                  }}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  {ptHasMeter
                    ? 'Тарификация зависит от количества людей (нормы на 1 чел.)'
                    : 'Тарифицируется от количества людей (тариф × чел.)'}
                </span>
              </label>

              {ptHasMeter && ptTariffMode === 'tiered' ? (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Трехуровневая шкала тарифов ({ptPerPerson ? `${ptUnit} на 1 чел.` : ptUnit})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        1 ур. до{ptPerPerson ? ' /чел' : ''}
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        required
                        value={ptTier1Limit}
                        onChange={e => setPtTier1Limit(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Тариф 1 ур. (₸)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={ptTier1Rate}
                        onChange={e => setPtTier1Rate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        2 ур. до{ptPerPerson ? ' /чел' : ''}
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        required
                        value={ptTier2Limit}
                        onChange={e => setPtTier2Limit(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Тариф 2 ур. (₸)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={ptTier2Rate}
                        onChange={e => setPtTier2Rate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Тариф 3 (&gt;{ptTier2Limit})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={ptTier3Rate}
                        onChange={e => setPtTier3Rate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {ptHasMeter
                      ? 'Тариф (₸ / ед.) *'
                      : ptPerPerson
                        ? 'Тариф за 1 человека (₸) *'
                        : 'Сумма / тариф (₸) *'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="25"
                    value={ptTariff}
                    onChange={e => setPtTariff(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Цвет графика
                </label>
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {SERVICE_COLORS.slice(0, 6).map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPtColor(c)}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        ptColor === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Цвет ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingPaymentType ? 'Сохранить услугу' : 'Добавить вид платежа'}</span>
                </button>
                {editingPaymentType && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPaymentType(null);
                      setPtName('');
                      setPtTariff('');
                      setPtHasMeter(true);
                      setPtPerPerson(false);
                      setPtTariffMode('flat');
                      setPtTier1Limit(String(DEFAULT_TIER1_LIMIT));
                      setPtTier2Limit(String(DEFAULT_TIER2_LIMIT));
                      setPtTier1Rate('25');
                      setPtTier2Rate('32');
                      setPtTier3Rate('40');
                      setPtUnit('кВт·ч');
                    }}
                    className="min-h-[42px] px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Отмена
                  </button>
                )}
              </div>
            </form>

            {paymentTypes.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-4">
                Виды платежей не добавлены.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {paymentTypes.map(pt => {
                  const linkedCount = records.filter(r => r.paymentTypeId === pt.id).length;
                  const isEditingInline = inlineTariffEditId === pt.id;
                  const isTieredPt = pt.hasMeter && pt.tariffMode === 'tiered';
                  const tierCfg = getDefaultTierConfig(pt);

                  return (
                    <div
                      key={pt.id}
                      className="py-3 flex flex-col gap-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-xs shrink-0"
                            style={{ backgroundColor: pt.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {pt.name}
                            </div>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                              <span>
                                {pt.hasMeter
                                  ? isTieredPt
                                    ? 'По счетчику (3 уровня)'
                                    : 'По счетчику'
                                  : 'Фиксированный'}
                              </span>
                              {pt.perPerson && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>от кол-ва чел.</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{pt.unit}</span>
                              <span aria-hidden="true">·</span>
                              <span>Записей: {linkedCount}</span>
                            </div>
                            {isTieredPt && !isEditingInline && (
                              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                до {tierCfg.tier1Limit}{pt.perPerson ? '/чел' : ''}: <strong className="text-slate-700">{tierCfg.tier1Rate} ₸</strong>
                                {' · '}
                                {tierCfg.tier1Limit}–{tierCfg.tier2Limit}: <strong className="text-slate-700">{tierCfg.tier2Rate} ₸</strong>
                                {' · '}
                                &gt;{tierCfg.tier2Limit}: <strong className="text-slate-700">{tierCfg.tier3Rate} ₸</strong>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          {isEditingInline && !isTieredPt ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={inlineTariffValue}
                                onChange={e => setInlineTariffValue(e.target.value)}
                                className="w-24 px-2.5 py-1.5 text-xs font-semibold border border-blue-400 rounded-lg tabular-nums"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveInlineTariff(pt)}
                                className="px-2.5 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                              >
                                ОК
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineTariffEditId(null)}
                                className="px-2 py-1.5 text-slate-500 text-xs rounded-lg hover:bg-slate-100"
                              >
                                Отмена
                              </button>
                            </div>
                          ) : !isEditingInline ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (!pt.id) return;
                                setInlineTariffEditId(pt.id);
                                if (isTieredPt) {
                                  setInlineTier1Rate(String(tierCfg.tier1Rate));
                                  setInlineTier2Rate(String(tierCfg.tier2Rate));
                                  setInlineTier3Rate(String(tierCfg.tier3Rate));
                                } else {
                                  setInlineTariffValue(String(pt.currentTariff));
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors tabular-nums whitespace-nowrap"
                              title="Нажмите для быстрого обновления тарифа"
                            >
                              {isTieredPt
                                ? `${tierCfg.tier1Rate} / ${tierCfg.tier2Rate} / ${tierCfg.tier3Rate} ₸`
                                : `${pt.currentTariff.toLocaleString('ru-RU')} ₸/${pt.unit}`}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => startEditPaymentType(pt)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="Редактировать услугу"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'paymentType',
                                item: pt,
                                linkedCount
                              })
                            }
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="Удалить услугу"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isEditingInline && isTieredPt && (
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-blue-200 flex flex-wrap items-end gap-2">
                          <div className="flex-1 min-w-[80px]">
                            <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                              до {tierCfg.tier1Limit} {pt.unit}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlineTier1Rate}
                              onChange={e => setInlineTier1Rate(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white tabular-nums"
                              autoFocus
                            />
                          </div>
                          <div className="flex-1 min-w-[80px]">
                            <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                              {tierCfg.tier1Limit}–{tierCfg.tier2Limit} {pt.unit}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlineTier2Rate}
                              onChange={e => setInlineTier2Rate(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                          <div className="flex-1 min-w-[80px]">
                            <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                              &gt;{tierCfg.tier2Limit} {pt.unit}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlineTier3Rate}
                              onChange={e => setInlineTier3Rate(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSaveInlineTariff(pt)}
                              className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                            >
                              ОК
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineTariffEditId(null)}
                              className="px-2.5 py-1.5 text-slate-600 text-xs rounded-lg hover:bg-slate-200"
                            >
                              Отмена
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================
          MODAL: ADD / EDIT METER READING & PAYMENT
         ======================================================================== */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingRecord
                  ? 'Редактировать запись'
                  : formRecordType === 'debt'
                    ? 'Внести долг за прошлые месяцы'
                    : 'Внести показания и тариф'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsRecordModalOpen(false);
                  setEditingRecord(null);
                }}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={e => handleSaveRecord(e, false)}
              className="p-5 space-y-4 overflow-y-auto"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Record Kind Switcher: Regular vs Past Debt */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setFormRecordType('regular');
                    setFormPeriod(currentPeriod);
                    setFormIsPaid(true);
                    setFormUpdateDefaultTariff(true);
                    if (!editingRecord) {
                      prefillForSelection(
                        formPropertyId,
                        formPaymentTypeId,
                        currentPeriod,
                        records,
                        paymentTypes,
                        properties,
                        'regular'
                      );
                    }
                  }}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    formRecordType === 'regular'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Показания / начисление
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const prevP = getPreviousPeriod();
                    setFormRecordType('debt');
                    setFormPeriod(prevP);
                    setFormIsPaid(false);
                    setFormUpdateDefaultTariff(false);
                    setIsAmountManual(true);
                    if (!editingRecord) {
                      prefillForSelection(
                        formPropertyId,
                        formPaymentTypeId,
                        prevP,
                        records,
                        paymentTypes,
                        properties,
                        'debt'
                      );
                    }
                  }}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    formRecordType === 'debt'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Долг за прошлые месяцы
                </button>
              </div>

              {/* Property & Service selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Объект недвижимости
                  </label>
                  <select
                    value={formPropertyId}
                    onChange={e => {
                      const nextPropId = Number(e.target.value);
                      setFormPropertyId(nextPropId);
                      if (!editingRecord) {
                        prefillForSelection(
                          nextPropId,
                          formPaymentTypeId,
                          formPeriod,
                          records,
                          paymentTypes,
                          properties,
                          formRecordType
                        );
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {properties.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.residentsCount || 1} чел.)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Вид платежа
                  </label>
                  <select
                    value={formPaymentTypeId}
                    disabled={Boolean(editingRecord)}
                    onChange={e => {
                      const nextPtId = Number(e.target.value);
                      setFormPaymentTypeId(nextPtId);
                      if (!editingRecord) {
                        prefillForSelection(
                          formPropertyId,
                          nextPtId,
                          formPeriod,
                          records,
                          paymentTypes,
                          properties,
                          formRecordType
                        );
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                  >
                    {paymentTypes.map(pt => (
                      <option key={pt.id} value={pt.id}>
                        {pt.name} ({pt.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Period & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {formRecordType === 'debt' ? 'Месяц задолженности' : 'Расчетный месяц'}
                  </label>
                  <input
                    type="month"
                    required
                    value={formPeriod}
                    onChange={e => {
                      const nextPeriod = e.target.value;
                      setFormPeriod(nextPeriod);
                      if (!editingRecord) {
                        prefillForSelection(
                          formPropertyId,
                          formPaymentTypeId,
                          nextPeriod,
                          records,
                          paymentTypes,
                          properties,
                          formRecordType
                        );
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {formRecordType === 'debt' ? 'Дата фиксации долга' : 'Дата внесения / оплаты'}
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
              </div>

              {/* Debt Mode Quick Amount + Optional Readings Toggle */}
              {formRecordType === 'debt' && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-amber-900 mb-1">
                      Сумма долга за прошлый период (₸) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="Например: 12500"
                      value={
                        debtIncludeReadings && !isAmountManual
                          ? String(computedAutoAmount)
                          : formAmountOverride
                      }
                      onChange={e => {
                        setIsAmountManual(true);
                        setFormAmountOverride(e.target.value);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-base font-bold text-slate-900 bg-white border border-amber-300 rounded-xl tabular-nums focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  {(activeFormPaymentType?.hasMeter ?? activeFormBaseHasMeter) && (
                    <label className="flex items-center gap-2 text-xs font-medium text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={debtIncludeReadings}
                        onChange={e => {
                          const checked = e.target.checked;
                          setDebtIncludeReadings(checked);
                          if (checked) {
                            setIsAmountManual(false);
                          } else {
                            setIsAmountManual(true);
                          }
                        }}
                        className="rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                      />
                      <span>Также указать показания счетчика и тариф (необязательно)</span>
                    </label>
                  )}
                </div>
              )}

              {/* Meter Readings Block (if metered and either regular or debt-with-readings) */}
              {activeFormHasMeter && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Пред. показания ({activeFormPaymentType?.unit || 'ед.'})
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      value={formPrevReading}
                      onChange={e => setFormPrevReading(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold border border-slate-200 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Текущие показания ({activeFormPaymentType?.unit || 'ед.'}) *
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      placeholder="Введите показание"
                      value={formCurrReading}
                      onChange={e => {
                        setFormCurrReading(e.target.value);
                        setIsAmountManual(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-bold border border-blue-300 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}

              {/* Per-Person Toggle & Residents Count (for regular records OR debt with readings) */}
              {(formRecordType === 'regular' || debtIncludeReadings) && (
                <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-3 bg-slate-50 rounded-xl border border-slate-200/70">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formPerPerson}
                      onChange={e => {
                        setFormPerPerson(e.target.checked);
                        setIsAmountManual(false);
                      }}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Учитывать кол-во людей</span>
                  </label>

                  {formPerPerson && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-600">
                        Человек:
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        required
                        value={formResidentsCount}
                        onChange={e => {
                          setFormResidentsCount(e.target.value);
                          setIsAmountManual(false);
                        }}
                        className="w-20 min-h-[36px] px-2.5 py-1 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg tabular-nums focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Tariff & Final Amount (shown for regular records or debt with readings) */}
              {(formRecordType === 'regular' || debtIncludeReadings) && (
                <>
                  {activeFormHasMeter && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs font-medium text-slate-700">Схема тарифа</span>
                      <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => {
                            setFormTariffMode('flat');
                            setIsAmountManual(false);
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                            formTariffMode === 'flat'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Единый тариф
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormTariffMode('tiered');
                            setIsAmountManual(false);
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                            formTariffMode === 'tiered'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          3 уровня (по объему)
                        </button>
                      </div>
                    </div>
                  )}

                  {activeFormHasMeter && formTariffMode === 'tiered' ? (
                    <div className="space-y-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
                      <div className="text-[11px] font-medium text-slate-600">
                        Пороги {formPerPerson ? `(на 1 чел., для ${parsedFormResidents} чел. умножаются автоматически)` : '(общие)'} и тарифы:
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            1 ур. до{formPerPerson ? ' /чел' : ''}
                          </label>
                          <input
                            type="number"
                            step="1"
                            min="1"
                            required
                            value={formTier1Limit}
                            onChange={e => {
                              setFormTier1Limit(e.target.value);
                              setIsAmountManual(false);
                            }}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Тариф 1 (₸)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={formTier1Rate}
                            onChange={e => {
                              setFormTier1Rate(e.target.value);
                              setIsAmountManual(false);
                            }}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            2 ур. до{formPerPerson ? ' /чел' : ''}
                          </label>
                          <input
                            type="number"
                            step="1"
                            min="1"
                            required
                            value={formTier2Limit}
                            onChange={e => {
                              setFormTier2Limit(e.target.value);
                              setIsAmountManual(false);
                            }}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Тариф 2 (₸)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={formTier2Rate}
                            onChange={e => {
                              setFormTier2Rate(e.target.value);
                              setIsAmountManual(false);
                            }}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Тариф 3 (₸)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={formTier3Rate}
                            onChange={e => {
                              setFormTier3Rate(e.target.value);
                              setIsAmountManual(false);
                            }}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {/* Live 3-tier breakdown */}
                      {computedTierPreview && (
                        <div className="pt-2 border-t border-slate-200/80 space-y-1 text-xs text-slate-700 tabular-nums">
                          {formPerPerson && (
                            <div className="text-[11px] text-slate-500 pb-0.5">
                              Итоговые лимиты для {parsedFormResidents} чел.: до {computedTierPreview.breakdown.tier1Limit} · {computedTierPreview.breakdown.tier1Limit}–{computedTierPreview.breakdown.tier2Limit} · &gt;{computedTierPreview.breakdown.tier2Limit} {activeFormPaymentType?.unit}
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              1 уровень (до {computedTierPreview.breakdown.tier1Limit}):{' '}
                              {computedTierPreview.breakdown.tier1Units} × {computedTierPreview.breakdown.tier1Rate} ₸
                            </span>
                            <span className="font-semibold text-slate-900">
                              {computedTierPreview.breakdown.tier1Amount.toLocaleString('ru-RU')} ₸
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              2 уровень ({computedTierPreview.breakdown.tier1Limit}–{computedTierPreview.breakdown.tier2Limit}):{' '}
                              {computedTierPreview.breakdown.tier2Units} × {computedTierPreview.breakdown.tier2Rate} ₸
                            </span>
                            <span className="font-semibold text-slate-900">
                              {computedTierPreview.breakdown.tier2Amount.toLocaleString('ru-RU')} ₸
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              3 уровень (более {computedTierPreview.breakdown.tier2Limit}):{' '}
                              {computedTierPreview.breakdown.tier3Units} × {computedTierPreview.breakdown.tier3Rate} ₸
                            </span>
                            <span className="font-semibold text-slate-900">
                              {computedTierPreview.breakdown.tier3Amount.toLocaleString('ru-RU')} ₸
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Расход ({activeFormPaymentType?.unit || 'кВт·ч'})
                          </label>
                          <div className="min-h-[42px] px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl flex items-center tabular-nums">
                            {computedConsumption} {activeFormPaymentType?.unit}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Итого к оплате (₸)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={
                              isAmountManual
                                ? formAmountOverride
                                : String(computedAutoAmount)
                            }
                            onChange={e => {
                              setIsAmountManual(true);
                              setFormAmountOverride(e.target.value);
                            }}
                            className="w-full min-h-[42px] px-3 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-200 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            {!activeFormHasMeter && formPerPerson
                              ? 'Тариф за 1 чел. (₸)'
                              : `Тариф (₸${activeFormPaymentType?.unit ? ` / ${activeFormPaymentType.unit}` : ''})`}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={formTariff}
                            onChange={e => {
                              setFormTariff(e.target.value);
                              if (!activeFormHasMeter) {
                                setIsAmountManual(false);
                              }
                            }}
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold border border-slate-200 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Итого к оплате (₸)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={
                              isAmountManual
                                ? formAmountOverride
                                : String(computedAutoAmount)
                            }
                            onChange={e => {
                              setIsAmountManual(true);
                              setFormAmountOverride(e.target.value);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-xl tabular-nums focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {/* Clean Calculation Summary Line */}
                      {activeFormHasMeter ? (
                        <div className="py-2.5 px-3.5 bg-slate-50 rounded-xl flex items-center justify-between text-xs text-slate-700 tabular-nums">
                          <span>
                            Расход:{' '}
                            <strong className={computedConsumption < 0 ? 'text-rose-600' : 'text-slate-900'}>
                              {computedConsumption} {activeFormPaymentType?.unit}
                            </strong>
                          </span>
                          <span>
                            К начислению: <strong className="text-slate-900">{effectiveAmount.toLocaleString('ru-RU')} ₸</strong>
                          </span>
                        </div>
                      ) : formPerPerson ? (
                        <div className="py-2.5 px-3.5 bg-slate-50 rounded-xl flex items-center justify-between text-xs text-slate-700 tabular-nums">
                          <span>
                            Расчет: <strong>{parsedFormResidents} чел. × {(parseFloat(formTariff) || 0).toLocaleString('ru-RU')} ₸</strong>
                          </span>
                          <span>
                            Итого: <strong className="text-slate-900">{effectiveAmount.toLocaleString('ru-RU')} ₸</strong>
                          </span>
                        </div>
                      ) : null}
                    </>
                  )}
                </>
              )}

              {/* Payment Status & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Статус оплаты
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl min-h-[42px]">
                    <button
                      type="button"
                      onClick={() => setFormIsPaid(true)}
                      className={`text-xs font-semibold rounded-lg transition-colors ${
                        formIsPaid
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Оплачено
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormIsPaid(false)}
                      className={`text-xs font-semibold rounded-lg transition-colors ${
                        !formIsPaid
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      К оплате
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Заметка (необязательно)
                  </label>
                  <input
                    type="text"
                    placeholder={formRecordType === 'debt' ? 'Например: Долг за прошлые месяцы...' : 'Лицевой счет, квитанция...'}
                    value={formNote}
                    onChange={e => setFormNote(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Checkboxes */}
              <div className="space-y-2 pt-1">
                {formRecordType !== 'debt' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formUpdateDefaultTariff}
                      onChange={e => setFormUpdateDefaultTariff(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Сохранить этот тариф как текущий по умолчанию</span>
                  </label>
                )}

                {!editingRecord && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formSyncToExpenses}
                      onChange={e => setFormSyncToExpenses(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Отразить сумму в общих Затратах (категория «Жилье и КУ»)</span>
                  </label>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsRecordModalOpen(false);
                    setEditingRecord(null);
                  }}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Отмена
                </button>

                {!editingRecord && paymentTypes.length > 1 && (
                  <button
                    type="button"
                    onClick={e => handleSaveRecord(e, true)}
                    className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Сохранить и далее</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
                >
                  {editingRecord ? 'Сохранить изменения' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================
          INLINE DELETE CONFIRMATION MODAL (No window.confirm)
         ======================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-slate-900">Подтвердите удаление</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {deleteTarget.kind === 'property' && (
                    <>
                      Удалить объект <strong>«{deleteTarget.item.name}»</strong>?
                      {deleteTarget.linkedCount > 0 &&
                        ` Все связанные показания (${deleteTarget.linkedCount} записей) также будут удалены.`}
                    </>
                  )}
                  {deleteTarget.kind === 'paymentType' && (
                    <>
                      Удалить вид платежа <strong>«{deleteTarget.item.name}»</strong>?
                      {deleteTarget.linkedCount > 0 &&
                        ` Все связанные записи (${deleteTarget.linkedCount} шт.) также будут удалены.`}
                    </>
                  )}
                  {deleteTarget.kind === 'record' && (
                    <>
                      Удалить запись за <strong>{formatMonthFull(deleteTarget.item.period)}</strong> на сумму{' '}
                      <strong>{deleteTarget.item.amount.toLocaleString('ru-RU')} ₸</strong>?
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
