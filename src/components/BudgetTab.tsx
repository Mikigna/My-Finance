import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db/database';
import type { 
  Transaction, 
  Category, 
  BudgetItem, 
  BudgetReallocation,
  TransactionType 
} from '../types';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  ArrowRightLeft,
  Copy,
  Edit2,
  X,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  PiggyBank,
  History,
  BarChart3,
  Sparkles
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';

export const BudgetTab: React.FC = () => {
  // Navigation / Period
  const [periodType, setPeriodType] = useState<'month' | 'custom'>('month');
  
  const currentDate = new Date();
  const currentMonthStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
  
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [customStartDate, setCustomStartDate] = useState<string>(
    new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).toISOString().split('T')[0]
  );
  const [customEndDate, setCustomEndDate] = useState<string>(
    new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).toISOString().split('T')[0]
  );

  // Active sub-tab in Budget: Expense Budget or Income Budget
  const [budgetType, setBudgetType] = useState<TransactionType>('expense');

  // DB Data
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);
  const [reallocations, setReallocations] = useState<BudgetReallocation[]>([]);
  const [autoFillInfo, setAutoFillInfo] = useState<{ monthsCount: number; appliedCount: number } | null>(null);

  // Modals & Forms
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<string>('');
  const [editingPlanAmount, setEditingPlanAmount] = useState<string>('');

  const [isReallocateModalOpen, setIsReallocateModalOpen] = useState<boolean>(false);
  const [reallocateFrom, setReallocateFrom] = useState<string>('');
  const [reallocateTo, setReallocateTo] = useState<string>('');
  const [reallocateAmount, setReallocateAmount] = useState<string>('');
  const [reallocateReason, setReallocateReason] = useState<string>('');
  const [reallocError, setReallocError] = useState<string | null>(null);

  const [statusNotice, setStatusNotice] = useState<{ text: string; type: 'info' | 'error' } | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);

  const showStatusNotice = (text: string, type: 'info' | 'error' = 'info') => {
    setStatusNotice({ text, type });
    setTimeout(() => setStatusNotice(null), 4000);
  };

  // Compute Active Period Strings & Bounds
  const activePeriodKey = periodType === 'month' ? selectedMonth : `custom_${customStartDate}_${customEndDate}`;

  const { periodStartDate, periodEndDate, daysInPeriod } = useMemo(() => {
    if (periodType === 'month') {
      const [yearStr, monthStr] = selectedMonth.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const start = new Date(year, month - 1, 1);
      const end = new Date(year, month, 0);
      return {
        periodStartDate: start.toISOString().split('T')[0],
        periodEndDate: end.toISOString().split('T')[0],
        daysInPeriod: end.getDate()
      };
    } else {
      const start = new Date(customStartDate);
      const end = new Date(customEndDate);
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      return {
        periodStartDate: customStartDate,
        periodEndDate: customEndDate,
        daysInPeriod: diffDays > 0 ? diffDays : 30
      };
    }
  }, [periodType, selectedMonth, customStartDate, customEndDate]);

  const isFutureMonth = periodType === 'month' && selectedMonth > currentMonthStr;

  // Compute historical monthly averages per category from past periods (< selectedMonth)
  const computeHistoricalAverages = (
    allCats: Category[],
    allTxs: Transaction[],
    targetMonth: string
  ) => {
    const pastExpenseMonths = new Set<string>();
    const pastIncomeMonths = new Set<string>();

    allTxs.forEach(t => {
      if (!t.date) return;
      const mKey = t.date.substring(0, 7);
      if (mKey < targetMonth && mKey <= currentMonthStr) {
        if (t.type === 'income') pastIncomeMonths.add(mKey);
        else pastExpenseMonths.add(mKey);
      }
    });

    const expMonthsCount = pastExpenseMonths.size;
    const incMonthsCount = pastIncomeMonths.size;
    const avgMap: Record<string, { avg: number; monthsCount: number; type: TransactionType }> = {};

    const seen = new Set<string>();
    allCats.forEach(c => {
      const catName = (c.name || '').trim();
      const tType: TransactionType = c.type === 'income' ? 'income' : 'expense';
      const key = `${tType}::${catName}`;
      if (!catName || seen.has(key)) return;
      seen.add(key);

      const monthsCount = tType === 'income' ? incMonthsCount : expMonthsCount;
      if (monthsCount === 0) {
        avgMap[key] = { avg: 0, monthsCount: 0, type: tType };
        return;
      }

      const sum = allTxs
        .filter(t => {
          if (!t.date) return false;
          const mKey = t.date.substring(0, 7);
          const txType: TransactionType = t.type === 'income' ? 'income' : 'expense';
          return mKey < targetMonth && mKey <= currentMonthStr && txType === tType && t.category === catName;
        })
        .reduce((acc, t) => acc + t.amount, 0);

      avgMap[key] = {
        avg: Math.round(sum / monthsCount),
        monthsCount,
        type: tType
      };
    });

    return { avgMap, expMonthsCount, incMonthsCount };
  };

  // Load Data from Database (with automatic averaging for unconfigured future months)
  const loadData = async () => {
    const cats = await db.categories.toArray();
    const txs = await db.expenses.toArray();
    let budgets = await db.budgets.where('period').equals(activePeriodKey).toArray();
    const reallocs = await db.reallocations.where('period').equals(activePeriodKey).toArray();

    // Для бюджетирования будущего месяца автоматически рассчитываем среднее за прошедшие периоды
    if (periodType === 'month' && selectedMonth > currentMonthStr) {
      const { avgMap, expMonthsCount, incMonthsCount } = computeHistoricalAverages(cats, txs, selectedMonth);
      let applied = 0;

      for (const cat of cats) {
        const catName = (cat.name || '').trim();
        const tType: TransactionType = cat.type === 'income' ? 'income' : 'expense';
        if (!catName) continue;

        const exists = budgets.some(b => b.category === catName && b.type === tType);
        if (!exists) {
          const hist = avgMap[`${tType}::${catName}`];
          if (hist && hist.avg > 0) {
            await db.budgets.add({
              period: activePeriodKey,
              category: catName,
              type: tType,
              plannedAmount: hist.avg,
              carriedOverAmount: 0,
              reallocatedAmount: 0,
              note: `Авторасчет: среднее за ${hist.monthsCount} мес.`,
              updatedAt: new Date().toISOString()
            });
            applied += 1;
          }
        }
      }

      if (applied > 0) {
        budgets = await db.budgets.where('period').equals(activePeriodKey).toArray();
      }
      const relevantMonths = budgetType === 'income' ? incMonthsCount : expMonthsCount;
      setAutoFillInfo(relevantMonths > 0 ? { monthsCount: relevantMonths, appliedCount: applied } : null);
    } else {
      setAutoFillInfo(null);
    }

    setCategories(cats);
    setTransactions(txs);
    setBudgetItems(budgets);
    setReallocations(reallocs);
  };

  useEffect(() => {
    loadData();
  }, [activePeriodKey]);

  // Month navigation helpers
  const handlePrevMonth = () => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    let year = parseInt(yearStr, 10);
    let month = parseInt(monthStr, 10) - 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    setSelectedMonth(`${year}-${String(month).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    let year = parseInt(yearStr, 10);
    let month = parseInt(monthStr, 10) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    setSelectedMonth(`${year}-${String(month).padStart(2, '0')}`);
  };

  const monthFormattedTitle = useMemo(() => {
    if (periodType === 'custom') {
      return `${customStartDate} — ${customEndDate}`;
    }
    const [yearStr, monthStr] = selectedMonth.split('-');
    const date = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
    return date.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  }, [periodType, selectedMonth, customStartDate, customEndDate]);

  // Filter transactions belonging to current period
  const periodTransactions = useMemo(() => {
    return transactions.filter(t => t.date >= periodStartDate && t.date <= periodEndDate);
  }, [transactions, periodStartDate, periodEndDate]);

  // Filter categories by active budget type (expense/income) and include categories from budgetItems or transactions
  const currentCategories = useMemo(() => {
    const seen = new Set<string>();
    const result: { id?: number; name: string; type: TransactionType; color?: string }[] = [];

    // 1. Categories from database table
    categories
      .filter(c => c.type === budgetType)
      .forEach(c => {
        const name = (c.name || '').trim();
        if (name && !seen.has(name)) {
          seen.add(name);
          result.push({ id: c.id, name, type: c.type, color: c.color });
        }
      });

    // 2. Categories that have planned budget items in this period (e.g., auto-created "Резерв: <Категория>")
    budgetItems
      .filter(b => b.type === budgetType)
      .forEach(b => {
        const name = (b.category || '').trim();
        if (name && !seen.has(name)) {
          seen.add(name);
          result.push({ name, type: b.type, color: name.startsWith('Резерв:') ? '#f59e0b' : '#6366f1' });
        }
      });

    // 3. Categories that have actual transactions in this period
    periodTransactions
      .filter(t => t.type === budgetType)
      .forEach(t => {
        const name = (t.category || '').trim();
        if (name && !seen.has(name)) {
          seen.add(name);
          result.push({ name, type: t.type, color: '#64748b' });
        }
      });

    return result;
  }, [categories, budgetType, budgetItems, periodTransactions]);

  // Calculate Plan, Fact, Deviation & % per Category (sorted descending)
  const categoryBudgetStats = useMemo(() => {
    return currentCategories
      .map(cat => {
        const budgetItem = budgetItems.find(b => b.category === cat.name && b.type === budgetType);
        const planned = budgetItem?.plannedAmount || 0;
        const carriedOver = budgetItem?.carriedOverAmount || 0;
        const reallocated = budgetItem?.reallocatedAmount || 0;
        const totalBudget = planned + carriedOver + reallocated;

        // Actual spent / received in period
        const fact = periodTransactions
          .filter(t => t.category === cat.name && t.type === budgetType)
          .reduce((sum, t) => sum + t.amount, 0);

        // Отклонение (Факт - План): + означает выше плана, - означает ниже плана
        const deviation = fact - totalBudget;

        // Благоприятность отклонения: для расходов <= 0 хорошо, для доходов >= 0 хорошо
        const isFavorable = budgetType === 'expense' ? deviation <= 0 : deviation >= 0;

        // Completion %
        const percent = totalBudget > 0 ? (fact / totalBudget) * 100 : (fact > 0 ? 100 : 0);

        return {
          category: cat.name,
          color: cat.color || '#3b82f6',
          planned,
          carriedOver,
          reallocated,
          totalBudget,
          fact,
          deviation,
          isFavorable,
          percent,
          budgetId: budgetItem?.id
        };
      })
      .sort((a, b) => {
        if (b.fact !== a.fact) return b.fact - a.fact;
        if (b.totalBudget !== a.totalBudget) return b.totalBudget - a.totalBudget;
        return a.category.localeCompare(b.category, 'ru');
      });
  }, [currentCategories, budgetItems, periodTransactions, budgetType]);

  // Overall Totals for the Budget Type
  const totalPlanned = categoryBudgetStats.reduce((sum, i) => sum + i.planned, 0);
  const grandTotalBudget = categoryBudgetStats.reduce((sum, i) => sum + i.totalBudget, 0);
  const grandTotalFact = categoryBudgetStats.reduce((sum, i) => sum + i.fact, 0);
  const grandTotalDeviation = grandTotalFact - grandTotalBudget;
  const grandTotalFavorable = budgetType === 'expense' ? grandTotalDeviation <= 0 : grandTotalDeviation >= 0;
  const grandTotalPercent = grandTotalBudget > 0 ? (grandTotalFact / grandTotalBudget) * 100 : 0;

  // Historical averages memo for current view & modal hints
  const historicalAverages = useMemo(() => {
    const targetMonth = periodType === 'month' ? selectedMonth : currentMonthStr;
    return computeHistoricalAverages(categories, transactions, targetMonth);
  }, [categories, transactions, periodType, selectedMonth, currentMonthStr]);

  // Recalculate all plans for active period using historical averages
  const handleRecalculateByAverage = async () => {
    if (periodType !== 'month') return;
    const { avgMap, expMonthsCount, incMonthsCount } = computeHistoricalAverages(categories, transactions, selectedMonth);
    const monthsUsed = budgetType === 'income' ? incMonthsCount : expMonthsCount;
    if (monthsUsed === 0) return;

    const existingList = await db.budgets.where('period').equals(activePeriodKey).toArray();
    const targetCats = categories.filter(c => c.type === budgetType);
    for (const cat of targetCats) {
      const catName = (cat.name || '').trim();
      const hist = avgMap[`${budgetType}::${catName}`];
      const avgVal = hist ? hist.avg : 0;
      const existing = existingList.find(b => b.category === catName && b.type === budgetType);
      if (existing && existing.id) {
        await db.budgets.update(existing.id, {
          plannedAmount: avgVal,
          note: `Авторасчет: среднее за ${monthsUsed} мес.`,
          updatedAt: new Date().toISOString()
        });
      } else if (avgVal > 0) {
        await db.budgets.add({
          period: activePeriodKey,
          category: catName,
          type: budgetType,
          plannedAmount: avgVal,
          carriedOverAmount: 0,
          reallocatedAmount: 0,
          note: `Авторасчет: среднее за ${monthsUsed} мес.`,
          updatedAt: new Date().toISOString()
        });
      }
    }
    showStatusNotice(`Планы заполнены по среднему за ${monthsUsed} мес.`);
    await loadData();
  };

  // Waterfall Chart Data: из каких факторов сложилось отклонение между бюджетом и фактом
  const waterfallData = useMemo(() => {
    if (grandTotalBudget === 0 && grandTotalFact === 0) return [];

    type WaterfallStep = {
      name: string;
      shortName: string;
      rangeBase: number;
      barValue: number;
      delta: number;
      planned: number;
      fact: number;
      runningStart: number;
      runningEnd: number;
      kind: 'start' | 'increase' | 'decrease' | 'end';
      fill: string;
      labelColor: string;
      meaning: string;
    };

    const variances = categoryBudgetStats
      .map(s => ({
        category: s.category,
        planned: s.totalBudget,
        fact: s.fact,
        delta: s.fact - s.totalBudget
      }))
      .filter(v => v.delta !== 0);

    // Classic bridge: all increases stepping up cleanly first, then all decreases stepping down to Fact
    const increases = variances.filter(v => v.delta > 0).sort((a, b) => b.delta - a.delta);
    const decreases = variances.filter(v => v.delta < 0).sort((a, b) => a.delta - b.delta);

    const compactFactors = (
      list: { category: string; planned: number; fact: number; delta: number }[],
      otherLabel: string,
      maxItems: number
    ) => {
      if (list.length <= maxItems) return list;
      const head = list.slice(0, maxItems - 1);
      const rest = list.slice(maxItems - 1);
      return [
        ...head,
        {
          category: otherLabel,
          planned: rest.reduce((s, x) => s + x.planned, 0),
          fact: rest.reduce((s, x) => s + x.fact, 0),
          delta: rest.reduce((s, x) => s + x.delta, 0)
        }
      ];
    };

    const topInc = compactFactors(increases, 'Прочие (+)', 4);
    const topDec = compactFactors(decreases, 'Прочие (-)', 4);
    const orderedFactors = [...topInc, ...topDec];

    const steps: WaterfallStep[] = [];
    const shorten = (s: string) => (s.length > 11 ? `${s.slice(0, 10)}…` : s);

    steps.push({
      name: 'План бюджета',
      shortName: 'План',
      rangeBase: 0,
      barValue: Math.max(0, grandTotalBudget),
      delta: grandTotalBudget,
      planned: grandTotalBudget,
      fact: grandTotalBudget,
      runningStart: 0,
      runningEnd: grandTotalBudget,
      kind: 'start',
      fill: '#2563eb',
      labelColor: '#1d4ed8',
      meaning: budgetType === 'expense' ? 'Стартовый лимит' : 'Целевой план'
    });

    let running = grandTotalBudget;

    orderedFactors.forEach(f => {
      const start = running;
      const end = running + f.delta;
      running = end;

      const isInc = f.delta > 0;
      const isFavorable = budgetType === 'expense' ? !isInc : isInc;
      const fill = isFavorable ? '#16a34a' : '#e11d48';
      const labelColor = isFavorable ? '#15803d' : '#be123c';
      const meaning = budgetType === 'expense'
        ? (isInc ? 'Перерасход сверх плана' : 'Экономия к плану')
        : (isInc ? 'Перевыполнение плана' : 'Недобор к плану');

      steps.push({
        name: f.category,
        shortName: shorten(f.category),
        rangeBase: Math.max(0, Math.min(start, end)),
        barValue: Math.abs(f.delta),
        delta: f.delta,
        planned: f.planned,
        fact: f.fact,
        runningStart: start,
        runningEnd: end,
        kind: isInc ? 'increase' : 'decrease',
        fill,
        labelColor,
        meaning
      });
    });

    steps.push({
      name: 'Факт (Итог)',
      shortName: 'Факт',
      rangeBase: 0,
      barValue: Math.max(0, grandTotalFact),
      delta: grandTotalFact,
      planned: grandTotalBudget,
      fact: grandTotalFact,
      runningStart: 0,
      runningEnd: grandTotalFact,
      kind: 'end',
      fill: '#334155',
      labelColor: '#1e293b',
      meaning: budgetType === 'expense' ? 'Фактический расход' : 'Фактический доход'
    });

    return steps;
  }, [categoryBudgetStats, grandTotalBudget, grandTotalFact, budgetType]);

  // Save / Update Budget Item
  const handleSaveBudgetItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const planned = parseFloat(editingPlanAmount.replace(/\s+/g, '').replace(',', '.')) || 0;

    const candidates = await db.budgets
      .where({ period: activePeriodKey, category: editingCategory })
      .toArray();
    const existing = candidates.find(b => b.type === budgetType);

    if (existing && existing.id) {
      await db.budgets.update(existing.id, {
        plannedAmount: planned,
        updatedAt: new Date().toISOString()
      });
    } else {
      await db.budgets.add({
        period: activePeriodKey,
        category: editingCategory,
        type: budgetType,
        plannedAmount: planned,
        carriedOverAmount: 0,
        reallocatedAmount: 0,
        updatedAt: new Date().toISOString()
      });
    }

    setIsEditModalOpen(false);
    loadData();
  };

  const openEditModal = (catName: string, currentPlan: number) => {
    setEditingCategory(catName);
    setEditingPlanAmount(currentPlan.toString());
    setIsEditModalOpen(true);
  };

  // Reallocate Budget between categories (Перераспределение)
  const handleReallocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReallocError(null);
    const amountNum = parseFloat(reallocateAmount.replace(/\s+/g, '').replace(',', '.'));
    if (!reallocateFrom || !reallocateTo) {
      setReallocError('Пожалуйста, выберите обе категории');
      return;
    }
    if (reallocateFrom === reallocateTo) {
      setReallocError('Категория-источник и категория-получатель должны быть разными');
      return;
    }
    if (isNaN(amountNum) || amountNum <= 0) {
      setReallocError('Введите корректную положительную сумму для перераспределения');
      return;
    }

    // Update 'from' category budget item (- amountNum)
    const fromCandidates = await db.budgets.where({ period: activePeriodKey, category: reallocateFrom }).toArray();
    const fromItem = fromCandidates.find(b => b.type === budgetType);
    if (!fromItem) {
      await db.budgets.add({
        period: activePeriodKey,
        category: reallocateFrom,
        type: budgetType,
        plannedAmount: 0,
        carriedOverAmount: 0,
        reallocatedAmount: -amountNum,
        updatedAt: new Date().toISOString()
      });
    } else if (fromItem.id) {
      await db.budgets.update(fromItem.id, {
        reallocatedAmount: (fromItem.reallocatedAmount || 0) - amountNum,
        updatedAt: new Date().toISOString()
      });
    }

    // Update 'to' category budget item (+ amountNum)
    const toCandidates = await db.budgets.where({ period: activePeriodKey, category: reallocateTo }).toArray();
    const toItem = toCandidates.find(b => b.type === budgetType);
    if (!toItem) {
      await db.budgets.add({
        period: activePeriodKey,
        category: reallocateTo,
        type: budgetType,
        plannedAmount: 0,
        carriedOverAmount: 0,
        reallocatedAmount: amountNum,
        updatedAt: new Date().toISOString()
      });
    } else if (toItem.id) {
      await db.budgets.update(toItem.id, {
        reallocatedAmount: (toItem.reallocatedAmount || 0) + amountNum,
        updatedAt: new Date().toISOString()
      });
    }

    // Log reallocation event
    await db.reallocations.add({
      period: activePeriodKey,
      fromCategory: reallocateFrom,
      toCategory: reallocateTo,
      amount: amountNum,
      date: new Date().toISOString().split('T')[0],
      reason: reallocateReason.trim() || undefined
    });

    setIsReallocateModalOpen(false);
    setReallocateAmount('');
    setReallocateReason('');
    showStatusNotice(`Перераспределено ${amountNum.toLocaleString('ru-RU')} ₸`);
    loadData();
  };

  // Copy Plan from Previous Month
  const handleCopyFromPreviousMonth = async () => {
    if (periodType !== 'month') return;
    const [yStr, mStr] = selectedMonth.split('-');
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10) - 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
    const prevPeriodKey = `${y}-${String(m).padStart(2, '0')}`;

    const prevBudgets = (await db.budgets.where('period').equals(prevPeriodKey).toArray()).filter(
      b => b.type === budgetType
    );
    if (prevBudgets.length === 0) {
      showStatusNotice(`В предыдущем месяце (${prevPeriodKey}) нет плановых данных`, 'error');
      return;
    }

    const currentBudgets = await db.budgets.where('period').equals(activePeriodKey).toArray();
    for (const item of prevBudgets) {
      const existing = currentBudgets.find(b => b.category === item.category && b.type === item.type);

      if (existing && existing.id) {
        await db.budgets.update(existing.id, {
          plannedAmount: item.plannedAmount,
          updatedAt: new Date().toISOString()
        });
      } else {
        await db.budgets.add({
          period: activePeriodKey,
          category: item.category,
          type: item.type,
          plannedAmount: item.plannedAmount,
          carriedOverAmount: 0,
          reallocatedAmount: 0,
          updatedAt: new Date().toISOString()
        });
      }
    }
    showStatusNotice(`Планы скопированы из месяца ${prevPeriodKey}`);
    loadData();
  };

  // Delete reallocation record
  const handleDeleteReallocation = async (id?: number) => {
    if (!id) return;
    const item = await db.reallocations.get(id);
    if (item) {
      const periodBudgets = await db.budgets.where('period').equals(item.period).toArray();
      const fromItem = periodBudgets.find(b => b.category === item.fromCategory && b.type === budgetType)
        || periodBudgets.find(b => b.category === item.fromCategory);
      if (fromItem && fromItem.id) {
        await db.budgets.update(fromItem.id, {
          reallocatedAmount: (fromItem.reallocatedAmount || 0) + item.amount
        });
      }
      const toItem = periodBudgets.find(b => b.category === item.toCategory && b.type === budgetType)
        || periodBudgets.find(b => b.category === item.toCategory);
      if (toItem && toItem.id) {
        await db.budgets.update(toItem.id, {
          reallocatedAmount: (toItem.reallocatedAmount || 0) - item.amount
        });
      }
      await db.reallocations.delete(id);
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. TOP HEADER & PERIOD CONTROLS */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <PiggyBank className="w-6 h-6 text-blue-600" />
              Бюджетирование и План-Факт
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Управление лимитами, каскадный анализ отклонений и перераспределение средств
            </p>
          </div>

          {/* Period Mode Toggle & Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-[#F3F4F6] p-1 rounded-xl flex text-xs font-semibold border border-slate-200/70">
              <button
                type="button"
                onClick={() => setPeriodType('month')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  periodType === 'month' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Помесячно
              </button>
              <button
                type="button"
                onClick={() => setPeriodType('custom')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  periodType === 'custom' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Любой период
              </button>
            </div>

            {periodType === 'month' ? (
              <div className="flex items-center bg-[#F3F4F6] border border-slate-200 rounded-xl px-2 py-1 gap-1">
                <button
                  onClick={handlePrevMonth}
                  className="p-1 text-slate-600 hover:text-blue-600 hover:bg-white rounded-lg transition-colors"
                  title="Предыдущий месяц"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="text-xs font-bold text-slate-800 capitalize px-2 min-w-[130px] text-center">
                  {monthFormattedTitle}
                </span>

                <button
                  onClick={handleNextMonth}
                  className="p-1 text-slate-600 hover:text-blue-600 hover:bg-white rounded-lg transition-colors"
                  title="Следующий месяц"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={e => setCustomStartDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                />
                <span className="text-slate-400">—</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={e => setCustomEndDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {/* Type Selector (Expenses vs Incomes) */}
          <div className="flex bg-[#F3F4F6] p-1 rounded-xl border border-slate-200/70">
            <button
              onClick={() => setBudgetType('expense')}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                budgetType === 'expense'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5" />
              Бюджет расходов
            </button>
            <button
              onClick={() => setBudgetType('income')}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                budgetType === 'income'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              План доходов
            </button>
          </div>

          {/* Quick Management Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (categoryBudgetStats.length > 0) {
                  setReallocateFrom(categoryBudgetStats[0].category);
                  setReallocateTo(categoryBudgetStats.length > 1 ? categoryBudgetStats[1].category : categoryBudgetStats[0].category);
                }
                setReallocError(null);
                setIsReallocateModalOpen(true);
              }}
              className="px-3.5 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all flex items-center gap-1.5 active:scale-95 shadow-xs whitespace-nowrap shrink-0"
              title="Перераспределить лимит между категориями"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Перераспределить</span>
            </button>

            {periodType === 'month' && (
              <button
                onClick={handleCopyFromPreviousMonth}
                className="px-3 py-1.5 text-xs font-semibold bg-[#F3F4F6] text-slate-800 hover:bg-slate-200 border border-slate-300 rounded-xl transition-all flex items-center gap-1.5 active:scale-95 whitespace-nowrap shrink-0"
                title="Скопировать базовый план из прошлого месяца"
              >
                <Copy className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden sm:inline">Копировать из пред. месяца</span>
              </button>
            )}

            {periodType === 'month' && (budgetType === 'income' ? historicalAverages.incMonthsCount : historicalAverages.expMonthsCount) > 0 && (
              <button
                onClick={handleRecalculateByAverage}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-all flex items-center gap-1.5 active:scale-95 shadow-xs whitespace-nowrap shrink-0"
                title="Рассчитать базовый план как среднее значение за прошлые периоды"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Заполнить средним</span>
              </button>
            )}

            {reallocations.length > 0 && (
              <button
                onClick={() => setIsHistoryModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-all flex items-center gap-1.5 shadow-xs whitespace-nowrap shrink-0"
                title="История перераспределений за период"
              >
                <History className="w-3.5 h-3.5" />
                <span>История ({reallocations.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Status notice banner */}
        {statusNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              statusNotice.type === 'error'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {statusNotice.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}

        {/* Future Month Auto-Budget Banner */}
        {isFutureMonth && (
          <div className="p-3 rounded-xl bg-[#F3F4F6] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                {autoFillInfo && autoFillInfo.monthsCount > 0
                  ? `Бюджет будущего месяца рассчитывается автоматически как среднее значение за прошедшие периоды (${autoFillInfo.monthsCount} мес.). Вы можете скорректировать любую статью вручную.`
                  : 'Это будущий период. После накопления истории операций за прошлые месяцы планы рассчитаются автоматически по среднему.'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 2. OVERVIEW SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        {/* Card 1: Итоговый бюджет */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200/90 space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {budgetType === 'expense' ? 'Выделенный бюджет' : 'Запланировано'}
          </span>
          <p className="text-xl font-bold text-slate-900">
            {grandTotalBudget.toLocaleString('ru-RU')} ₸
          </p>
          <div className="text-[11px] text-slate-400 pt-0.5">
            <span>Базовый план: {totalPlanned.toLocaleString('ru-RU')} ₸</span>
          </div>
        </div>

        {/* Card 2: Фактически израсходовано/получено */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200/90 space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {budgetType === 'expense' ? 'Фактический расход' : 'Фактический доход'}
          </span>
          <p className={`text-xl font-bold ${budgetType === 'expense' ? 'text-rose-600' : 'text-emerald-600'}`}>
            {grandTotalFact.toLocaleString('ru-RU')} ₸
          </p>
          <div className="text-[11px] text-slate-500 pt-0.5 flex items-center justify-between">
            <span>Исполнение плана:</span>
            <span className="font-bold text-slate-900">{grandTotalPercent.toFixed(1)}%</span>
          </div>
        </div>

        {/* Card 3: Отклонение (Факт - План) */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200/90 space-y-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Отклонение (Факт − План)
          </span>
          <p className={`text-xl font-bold ${
            grandTotalFavorable ? 'text-emerald-600' : 'text-rose-600'
          }`}>
            {grandTotalDeviation > 0 ? `+${grandTotalDeviation.toLocaleString('ru-RU')}` : `${grandTotalDeviation.toLocaleString('ru-RU')}`} ₸
          </p>
          <div className="text-[11px] pt-0.5">
            {budgetType === 'expense' ? (
              grandTotalFavorable ? (
                <span className="text-emerald-600 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Экономия / в рамках плана
                </span>
              ) : (
                <span className="text-rose-600 font-medium flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Перерасход сверх плана
                </span>
              )
            ) : (
              grandTotalFavorable ? (
                <span className="text-emerald-600 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> План доходов выполнен
                </span>
              ) : (
                <span className="text-amber-600 font-medium flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Ниже целевого плана
                </span>
              )
            )}
          </div>
        </div>

        {/* Card 4: Индикатор Светофор */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200/90 flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Статус бюджета
          </span>
          <div className="flex items-center gap-3 my-1">
            <div className="flex gap-1.5 bg-[#F3F4F6] border border-slate-200 p-1.5 rounded-full">
              <span className={`w-4 h-4 rounded-full transition-all ${
                grandTotalPercent <= 80 ? 'bg-emerald-500 ring-2 ring-emerald-300' : 'bg-slate-300 opacity-40'
              }`} />
              <span className={`w-4 h-4 rounded-full transition-all ${
                grandTotalPercent > 80 && grandTotalPercent <= 100 ? 'bg-amber-400 ring-2 ring-amber-200' : 'bg-slate-300 opacity-40'
              }`} />
              <span className={`w-4 h-4 rounded-full transition-all ${
                grandTotalPercent > 100 ? 'bg-rose-500 ring-2 ring-rose-300' : 'bg-slate-300 opacity-40'
              }`} />
            </div>
            <div>
              <p className={`text-xs font-bold ${
                grandTotalPercent <= 80
                  ? 'text-emerald-600'
                  : grandTotalPercent <= 100
                  ? 'text-amber-600'
                  : 'text-rose-600'
              }`}>
                {grandTotalPercent <= 80 && 'В пределах нормы'}
                {grandTotalPercent > 80 && grandTotalPercent <= 100 && 'Близко к лимиту'}
                {grandTotalPercent > 100 && 'Превышение лимита'}
              </p>
              <p className="text-[10px] text-slate-400">
                {daysInPeriod} дней в периоде
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. WATERFALL CHART (КАСКАДНЫЙ ГРАФИК): ПЛАН -> ФАКТОРЫ -> ФАКТ */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-600" />
              Каскадный график (Waterfall): отклонения плана и факта
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Пошаговый переход от планового бюджета к фактическому итогу за счёт категорий с отклонениями
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
            <span>План: <strong className="text-slate-900">{grandTotalBudget.toLocaleString('ru-RU')} ₸</strong></span>
            <span aria-hidden="true">→</span>
            <span>Факт: <strong className="text-slate-900">{grandTotalFact.toLocaleString('ru-RU')} ₸</strong></span>
            <span aria-hidden="true">·</span>
            <span>
              Отклонение:{' '}
              <strong className={grandTotalFavorable ? 'text-emerald-600' : 'text-rose-600'}>
                {grandTotalDeviation > 0
                  ? `+${grandTotalDeviation.toLocaleString('ru-RU')}`
                  : grandTotalDeviation.toLocaleString('ru-RU')} ₸
              </strong>
            </span>
          </div>
        </div>

        {waterfallData.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs bg-[#F3F4F6] border border-dashed border-slate-300 rounded-xl">
            Задайте плановые лимиты или добавьте операции за период, чтобы увидеть каскадный график
          </div>
        ) : (
          <>
            <div className="h-80 sm:h-96 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={waterfallData}
                  margin={{ top: 28, right: 12, left: 4, bottom: 12 }}
                  barCategoryGap="20%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                    interval={0}
                    angle={waterfallData.length > 6 ? -20 : 0}
                    textAnchor={waterfallData.length > 6 ? 'end' : 'middle'}
                    height={waterfallData.length > 6 ? 52 : 30}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    domain={[0, (dataMax: number) => Math.max(1000, Math.ceil(dataMax * 1.16))]}
                    tickFormatter={(val) => (val >= 1000 ? `${Math.round(val / 1000)}k` : `${val}`)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(241, 245, 249, 0.55)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0]?.payload;
                      if (!item) return null;
                      const deltaText =
                        item.kind === 'start' || item.kind === 'end'
                          ? `${item.delta.toLocaleString('ru-RU')} ₸`
                          : `${item.delta > 0 ? '+' : ''}${item.delta.toLocaleString('ru-RU')} ₸`;
                      return (
                        <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1.5 tabular-nums">
                          <div className="font-bold text-slate-900">{item.name}</div>
                          <div className="text-slate-500">{item.meaning}</div>
                          {item.kind !== 'start' && item.kind !== 'end' && (
                            <div className="text-[11px] text-slate-600 pt-0.5">
                              План: {item.planned.toLocaleString('ru-RU')} ₸ · Факт: {item.fact.toLocaleString('ru-RU')} ₸
                            </div>
                          )}
                          <div className="font-bold text-slate-900 pt-0.5 border-t border-slate-100">
                            {item.kind === 'start' || item.kind === 'end' ? 'Итого:' : 'Отклонение:'}{' '}
                            <span style={{ color: item.labelColor }}>{deltaText}</span>
                          </div>
                          {item.kind !== 'start' && item.kind !== 'end' && (
                            <div className="text-[11px] text-slate-500">
                              Ступень каскада: {item.runningStart.toLocaleString('ru-RU')} → {item.runningEnd.toLocaleString('ru-RU')} ₸
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="rangeBase" stackId="wf" fill="transparent" isAnimationActive={false} />
                  <Bar
                    dataKey="barValue"
                    stackId="wf"
                    isAnimationActive={false}
                    shape={(props: any) => {
                      const { x = 0, y = 0, width = 0, height = 0, payload } = props;
                      if (!payload) return <g />;
                      const safeH = Math.max(height, 3);
                      const stub = Math.max(6, Math.round(width * 0.24));
                      const entryY =
                        payload.kind === 'increase'
                          ? y + safeH
                          : y;
                      const exitY =
                        payload.kind === 'start' || payload.kind === 'increase'
                          ? y
                          : y + safeH;

                      return (
                        <g>
                          {/* Dashed left connector from previous step */}
                          {payload.kind !== 'start' && (
                            <line
                              x1={x - stub}
                              y1={entryY}
                              x2={x}
                              y2={entryY}
                              stroke="#94a3b8"
                              strokeWidth={1.25}
                              strokeDasharray="3 3"
                            />
                          )}
                          {/* Waterfall bar */}
                          <rect
                            x={x}
                            y={y}
                            width={width}
                            height={safeH}
                            rx={4}
                            ry={4}
                            fill={payload.fill}
                          />
                          {/* Dashed right connector to next step */}
                          {payload.kind !== 'end' && (
                            <line
                              x1={x + width}
                              y1={exitY}
                              x2={x + width + stub}
                              y2={exitY}
                              stroke="#94a3b8"
                              strokeWidth={1.25}
                              strokeDasharray="3 3"
                            />
                          )}
                        </g>
                      );
                    }}
                  >
                    <LabelList
                      dataKey="delta"
                      content={(props: any) => {
                        const { x = 0, y = 0, width = 0, index } = props;
                        const item = waterfallData[index];
                        if (!item) return null;
                        const num = item.delta;
                        const abs = Math.abs(num);
                        let formatted: string;
                        if (abs >= 1000000) {
                          formatted = `${(abs / 1000000).toFixed(1)}M`;
                        } else if (abs >= 1000) {
                          formatted = `${Math.round(abs / 100) / 10}k`;
                        } else {
                          formatted = `${Math.round(abs)}`;
                        }
                        const prefix =
                          item.kind === 'start' || item.kind === 'end'
                            ? (num < 0 ? '-' : '')
                            : (num >= 0 ? '+' : '-');
                        return (
                          <text
                            x={Number(x) + Number(width) / 2}
                            y={Number(y) - 7}
                            textAnchor="middle"
                            fill={item.labelColor}
                            fontSize={10.5}
                            fontWeight={700}
                          >
                            {`${prefix}${formatted}`}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Clean inline legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> План
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />{' '}
                  {budgetType === 'expense' ? 'Перерасход (+)' : 'Недобор (-)'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />{' '}
                  {budgetType === 'expense' ? 'Экономия (-)' : 'Сверх плана (+)'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-700 inline-block" /> Факт
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Пунктир соединяет ступени перехода от плана к факту
              </span>
            </div>
          </>
        )}
      </div>

      {/* 4. PLAN-FACT TABLE (ОТКЛОНЕНИЕ, БЕЗ СВЕТОФОРА, ПО УБЫВАНИЮ, В ШИРИНУ ЭКРАНА) */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600" />
              Таблица План-Факт по категориям
            </h3>
            <p className="text-xs text-slate-500">
              Сортировка по убыванию · План, Факт и Отклонение
            </p>
          </div>

          <div className="text-xs text-slate-400 tabular-nums">
            Категорий: {categoryBudgetStats.length}
          </div>
        </div>

        {/* Full-width compact responsive table (fits screen width without horizontal overflow) */}
        <div className="w-full overflow-hidden rounded-xl border border-slate-200/80">
          <table className="w-full table-fixed text-left text-xs sm:text-sm border-collapse tabular-nums">
            <thead>
              <tr className="border-b-2 border-slate-200 text-slate-700 font-bold text-[11px] sm:text-xs bg-[#F3F4F6]">
                <th className="py-3 px-1.5 sm:px-3 w-[31%]">Категория</th>
                <th className="py-3 px-1.5 sm:px-3 text-right w-[20%]">План</th>
                <th className="py-3 px-1.5 sm:px-3 text-right w-[20%]">Факт</th>
                <th className="py-3 px-1.5 sm:px-3 text-right w-[19%]">Отклонение</th>
                <th className="py-3 px-1 sm:px-2 text-right w-[10%]"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoryBudgetStats.map(item => (
                <tr key={item.category} className="hover:bg-[#F8F9FA] transition-colors">
                  {/* Category */}
                  <td className="py-3 px-1.5 sm:px-3">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-900 text-xs sm:text-sm truncate" title={item.category}>
                        {item.category}
                      </span>
                    </div>
                  </td>

                  {/* Plan */}
                  <td className="py-3 px-1.5 sm:px-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                    {item.totalBudget > 0 ? (
                      <span>{item.totalBudget.toLocaleString('ru-RU')} ₸</span>
                    ) : (
                      <span className="text-slate-400 font-normal">—</span>
                    )}
                  </td>

                  {/* Fact */}
                  <td className={`py-3 px-1.5 sm:px-3 text-right font-bold whitespace-nowrap ${
                    budgetType === 'expense' ? 'text-rose-600' : 'text-emerald-600'
                  }`}>
                    {item.fact.toLocaleString('ru-RU')} ₸
                  </td>

                  {/* Deviation (Факт - План) */}
                  <td className={`py-3 px-1.5 sm:px-3 text-right font-bold whitespace-nowrap ${
                    item.deviation === 0
                      ? 'text-slate-500'
                      : item.isFavorable
                      ? 'text-emerald-600'
                      : 'text-rose-600'
                  }`}>
                    {item.deviation > 0
                      ? `+${item.deviation.toLocaleString('ru-RU')}`
                      : item.deviation.toLocaleString('ru-RU')}{' '}
                    ₸
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 px-1 sm:px-2 text-right">
                    <div className="flex items-center justify-end gap-0.5 sm:gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item.category, item.planned)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-200/60 rounded-lg transition-colors"
                        title="Настроить план"
                      >
                        <Edit2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReallocateFrom(item.category);
                          const other = currentCategories.find(c => c.name !== item.category);
                          if (other) setReallocateTo(other.name);
                          setReallocError(null);
                          setIsReallocateModalOpen(true);
                        }}
                        className="hidden sm:inline-flex p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        title="Перераспределить из этой категории"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {categoryBudgetStats.length > 0 && (
              <tfoot className="bg-slate-50/90 border-t-2 border-slate-200">
                <tr className="font-bold text-gray-900 text-xs sm:text-sm">
                  <td className="py-3 px-1.5 sm:px-3">Итого</td>
                  <td className="py-3 px-1.5 sm:px-3 text-right whitespace-nowrap">
                    {grandTotalBudget.toLocaleString('ru-RU')} ₸
                  </td>
                  <td className={`py-3 px-1.5 sm:px-3 text-right whitespace-nowrap ${
                    budgetType === 'expense' ? 'text-rose-600' : 'text-emerald-600'
                  }`}>
                    {grandTotalFact.toLocaleString('ru-RU')} ₸
                  </td>
                  <td className={`py-3 px-1.5 sm:px-3 text-right whitespace-nowrap ${
                    grandTotalDeviation === 0
                      ? 'text-slate-600'
                      : grandTotalFavorable
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}>
                    {grandTotalDeviation > 0
                      ? `+${grandTotalDeviation.toLocaleString('ru-RU')}`
                      : grandTotalDeviation.toLocaleString('ru-RU')}{' '}
                    ₸
                  </td>
                  <td className="py-3 px-1 sm:px-2"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* 5. MODAL: EDIT PLAN / BUDGET ITEM */}
      {isEditModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-gray-100 p-6 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-blue-600" />
                Настройка бюджета: {editingCategory}
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBudgetItem} noValidate className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-gray-700">
                    Базовый план на период (₸)
                  </label>
                  {(() => {
                    const hist = historicalAverages.avgMap[`${budgetType}::${editingCategory}`];
                    if (!hist || hist.monthsCount === 0) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => setEditingPlanAmount(String(hist.avg))}
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Подставить среднее ({hist.avg.toLocaleString('ru-RU')} ₸)
                      </button>
                    );
                  })()}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={editingPlanAmount}
                  onChange={e => setEditingPlanAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-gray-900 tabular-nums"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. MODAL: REALLOCATE BUDGET (ПЕРЕРАСПРЕДЕЛЕНИЕ) */}
      {isReallocateModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-gray-100 p-6 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-indigo-600" />
                  Перераспределение бюджета
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Перенесите часть лимита из одной категории в другую
                </p>
              </div>
              <button
                onClick={() => setIsReallocateModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReallocateSubmit} noValidate className="space-y-4">
              {reallocError && (
                <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold">
                  {reallocError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* From Category */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Откуда забрать (Донор)
                  </label>
                  <select
                    value={reallocateFrom}
                    onChange={e => setReallocateFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white text-gray-900"
                    required
                  >
                    {categoryBudgetStats.map(s => (
                      <option key={s.category} value={s.category}>
                        {s.category} (Откл.: {s.deviation > 0 ? `+${s.deviation}` : s.deviation} ₸)
                      </option>
                    ))}
                  </select>
                </div>

                {/* To Category */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Куда добавить (Получатель)
                  </label>
                  <select
                    value={reallocateTo}
                    onChange={e => setReallocateTo(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white text-gray-900"
                    required
                  >
                    {categoryBudgetStats.map(s => (
                      <option key={s.category} value={s.category}>
                        {s.category} (Откл.: {s.deviation > 0 ? `+${s.deviation}` : s.deviation} ₸)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Amount */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Сумма перераспределения (₸)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={reallocateAmount}
                  onChange={e => {
                    setReallocateAmount(e.target.value);
                    if (reallocError) setReallocError(null);
                  }}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-bold text-gray-900 tabular-nums"
                />
              </div>

              {/* Reason */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Причина / Комментарий (необязательно)
                </label>
                <input
                  type="text"
                  placeholder="Например: Покрытие перерасхода на продукты за счет кафе"
                  value={reallocateReason}
                  onChange={e => setReallocateReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs text-gray-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsReallocateModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md flex items-center gap-1.5"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  Применить перераспределение
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. MODAL: REALLOCATION HISTORY */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-gray-100 p-6 space-y-4 animate-fade-in max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 flex-shrink-0">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <History className="w-5 h-5 text-amber-600" />
                История перераспределений за период
              </h3>
              <button
                onClick={() => setIsHistoryModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {reallocations.map(rec => (
                <div
                  key={rec.id}
                  className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-gray-800">
                      <span>{rec.fromCategory}</span>
                      <span className="text-gray-400">➔</span>
                      <span className="text-indigo-700">{rec.toCategory}</span>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      <span>{rec.date}</span>
                      {rec.reason && <span className="italic"> • {rec.reason}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-bold text-indigo-900 bg-indigo-50 px-2 py-1 rounded-md">
                      {rec.amount.toLocaleString('ru-RU')} ₸
                    </span>
                    <button
                      onClick={() => handleDeleteReallocation(rec.id)}
                      className="text-gray-400 hover:text-rose-600 p-1"
                      title="Отменить перераспределение"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-gray-100 text-right flex-shrink-0">
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
