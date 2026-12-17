import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db/database';
import type { FinancialGoal, GoalContribution } from '../types';
import {
  Target,
  Plus,
  Calendar,
  TrendingUp,
  CheckCircle2,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
  X,
  PiggyBank,
  Layers,
  Wallet
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';

const GOAL_COLORS = [
  '#557187',
  '#588276',
  '#786E8E',
  '#AE8C58',
  '#AD6A6A',
  '#57828C',
  '#9E707D'
];

function getCurrentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function parseAmountInput(raw: string): number {
  const normalized = (raw || '').replace(/\s+/g, '').replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function addMonths(monthStr: string, offset: number): string {
  const [yStr, mStr] = monthStr.split('-');
  let y = parseInt(yStr, 10) || new Date().getFullYear();
  let m = (parseInt(mStr, 10) || 1) + offset;
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

function getMonthRangeInclusive(startMonth: string, endMonth: string): string[] {
  if (!startMonth || !endMonth) return [];
  if (endMonth < startMonth) return [startMonth];
  const result: string[] = [];
  let cur = startMonth;
  let guard = 0;
  while (cur <= endMonth && guard < 120) {
    result.push(cur);
    cur = addMonths(cur, 1);
    guard += 1;
  }
  return result;
}

function formatMonthLabel(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (!y || !m) return monthStr;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });
}

interface MonthScheduleRow {
  month: string;
  monthLabel: string;
  plannedContribution: number;
  actualContribution: number;
  plannedCumulative: number;
  actualCumulative: number;
  progressPercent: number;
  status: 'done' | 'in_progress' | 'upcoming' | 'behind';
  contributionsInMonth: GoalContribution[];
}

function buildGoalDecomposition(goal: FinancialGoal, currentMonth: string) {
  const months = getMonthRangeInclusive(goal.startDate, goal.targetDate);
  const contributions = goal.contributions || [];
  const totalLoggedContributions = contributions.reduce((s, c) => s + (c.amount || 0), 0);
  const initialSaved = Math.max(0, (goal.currentAmount || 0) - totalLoggedContributions);

  const remainingFromStart = Math.max(0, (goal.targetAmount || 0) - initialSaved);
  const totalMonths = Math.max(1, months.length);
  const baseMonthly = Math.floor(remainingFromStart / totalMonths);
  const remainder = remainingFromStart - baseMonthly * totalMonths;

  let runningPlanned = initialSaved;
  let runningActual = initialSaved;

  const rows: MonthScheduleRow[] = months.map((mKey, idx) => {
    // Distribute remainder across last month so total plan matches targetAmount accurately
    const plannedContribution = idx === totalMonths - 1 ? baseMonthly + remainder : baseMonthly;
    const monthContribs = contributions.filter(c => c.month === mKey);
    const actualContribution = monthContribs.reduce((s, c) => s + (c.amount || 0), 0);

    runningPlanned += plannedContribution;
    runningActual += actualContribution;

    const progressPercent = goal.targetAmount > 0
      ? Math.min(100, Math.round((runningActual / goal.targetAmount) * 1000) / 10)
      : 100;

    let status: MonthScheduleRow['status'] = 'upcoming';
    if (runningActual >= runningPlanned && (actualContribution > 0 || plannedContribution === 0)) {
      status = 'done';
    } else if (mKey < currentMonth) {
      status = actualContribution >= plannedContribution ? 'done' : 'behind';
    } else if (mKey === currentMonth) {
      status = actualContribution >= plannedContribution ? 'done' : 'in_progress';
    } else {
      status = 'upcoming';
    }

    return {
      month: mKey,
      monthLabel: formatMonthLabel(mKey),
      plannedContribution,
      actualContribution,
      plannedCumulative: Math.min(goal.targetAmount, runningPlanned),
      actualCumulative: runningActual,
      progressPercent,
      status,
      contributionsInMonth: monthContribs
    };
  });

  // Dynamic remaining months recommendation from currentMonth onward
  const remainingAmount = Math.max(0, (goal.targetAmount || 0) - (goal.currentAmount || 0));
  const futureMonthsCount = Math.max(
    1,
    months.filter(m => m >= currentMonth).length
  );
  const adaptiveMonthlyNeeded = remainingAmount > 0 ? Math.ceil(remainingAmount / futureMonthsCount) : 0;

  return {
    months,
    totalMonths,
    baseMonthlyPlan: totalMonths > 0 ? Math.ceil(remainingFromStart / totalMonths) : 0,
    adaptiveMonthlyNeeded,
    remainingAmount,
    initialSaved,
    rows
  };
}

export const GoalsTab: React.FC = () => {
  const currentMonth = getCurrentMonthStr();
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [expandedGoalId, setExpandedGoalId] = useState<number | null>(null);
  const [showConsolidated, setShowConsolidated] = useState<boolean>(true);

  // Add / Edit Goal Modal
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formTargetAmount, setFormTargetAmount] = useState('');
  const [formCurrentAmount, setFormCurrentAmount] = useState('0');
  const [formStartDate, setFormStartDate] = useState(currentMonth);
  const [formTargetDate, setFormTargetDate] = useState(addMonths(currentMonth, 11));
  const [formColor, setFormColor] = useState(GOAL_COLORS[0]);
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Add Contribution Modal
  const [contribGoal, setContribGoal] = useState<FinancialGoal | null>(null);
  const [contribMonth, setContribMonth] = useState(currentMonth);
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribError, setContribError] = useState<string | null>(null);

  // Delete Confirm Modal
  const [deleteGoalTarget, setDeleteGoalTarget] = useState<FinancialGoal | null>(null);

  const loadGoals = async () => {
    const list = await db.goals.toArray();
    setGoals(list);
    if (list.length > 0 && expandedGoalId === null && list[0].id) {
      setExpandedGoalId(list[0].id);
    }
  };

  useEffect(() => {
    loadGoals();
  }, []);

  // Precompute decompositions
  const goalsWithSchedule = useMemo(() => {
    return goals.map(g => ({
      goal: g,
      schedule: buildGoalDecomposition(g, currentMonth)
    }));
  }, [goals, currentMonth]);

  // Overall KPIs
  const kpiStats = useMemo(() => {
    const totalTarget = goals.reduce((s, g) => s + (g.targetAmount || 0), 0);
    const totalSaved = goals.reduce((s, g) => s + (g.currentAmount || 0), 0);
    const totalRemaining = Math.max(0, totalTarget - totalSaved);
    const completedCount = goals.filter(g => g.currentAmount >= g.targetAmount && g.targetAmount > 0).length;
    const monthlyCommitment = goalsWithSchedule.reduce((s, item) => {
      if (item.goal.currentAmount >= item.goal.targetAmount) return s;
      return s + item.schedule.adaptiveMonthlyNeeded;
    }, 0);
    const overallProgress = totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0;

    return {
      totalCount: goals.length,
      completedCount,
      totalTarget,
      totalSaved,
      totalRemaining,
      monthlyCommitment,
      overallProgress
    };
  }, [goals, goalsWithSchedule]);

  // Consolidated Monthly Decomposition across all goals
  const consolidatedSchedule = useMemo(() => {
    if (goalsWithSchedule.length === 0) return [];
    const monthSet = new Set<string>();
    goalsWithSchedule.forEach(item => {
      item.schedule.rows.forEach(r => monthSet.add(r.month));
    });
    const sortedMonths = Array.from(monthSet).sort();

    return sortedMonths.map(mKey => {
      let totalPlanned = 0;
      let totalActual = 0;
      const byGoal: { goalId?: number; title: string; color: string; planned: number; actual: number }[] = [];

      goalsWithSchedule.forEach(({ goal, schedule }) => {
        const row = schedule.rows.find(r => r.month === mKey);
        if (row) {
          totalPlanned += row.plannedContribution;
          totalActual += row.actualContribution;
          byGoal.push({
            goalId: goal.id,
            title: goal.title,
            color: goal.color || GOAL_COLORS[0],
            planned: row.plannedContribution,
            actual: row.actualContribution
          });
        }
      });

      return {
        month: mKey,
        monthLabel: formatMonthLabel(mKey),
        totalPlanned,
        totalActual,
        byGoal
      };
    });
  }, [goalsWithSchedule]);

  // Live preview in Add/Edit Modal
  const modalPreview = useMemo(() => {
    const parsedTarget = parseAmountInput(formTargetAmount);
    const parsedCurrent = parseAmountInput(formCurrentAmount);
    const target = Number.isNaN(parsedTarget) ? 0 : parsedTarget;
    const current = Number.isNaN(parsedCurrent) ? 0 : parsedCurrent;
    const remaining = Math.max(0, target - current);
    const months = getMonthRangeInclusive(formStartDate, formTargetDate);
    const count = Math.max(1, months.length);
    const monthly = remaining > 0 ? Math.ceil(remaining / count) : 0;
    return { remaining, count, monthly, isValidRange: formTargetDate >= formStartDate };
  }, [formTargetAmount, formCurrentAmount, formStartDate, formTargetDate]);

  const openCreateModal = () => {
    setEditingGoal(null);
    setFormTitle('');
    setFormTargetAmount('');
    setFormCurrentAmount('0');
    setFormStartDate(currentMonth);
    setFormTargetDate(addMonths(currentMonth, 11));
    setFormColor(GOAL_COLORS[goals.length % GOAL_COLORS.length]);
    setFormNote('');
    setFormError(null);
    setIsGoalModalOpen(true);
  };

  const openEditModal = (goal: FinancialGoal) => {
    setEditingGoal(goal);
    setFormTitle(goal.title);
    setFormTargetAmount(String(goal.targetAmount));
    setFormCurrentAmount(String(goal.currentAmount || 0));
    setFormStartDate(goal.startDate);
    setFormTargetDate(goal.targetDate);
    setFormColor(goal.color || GOAL_COLORS[0]);
    setFormNote(goal.note || '');
    setFormError(null);
    setIsGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = formTitle.trim();
    const target = parseAmountInput(formTargetAmount);
    const parsedCurrent = formCurrentAmount.trim() === '' ? 0 : parseAmountInput(formCurrentAmount);

    if (!title) {
      setFormError('Введите название цели');
      return;
    }
    if (isNaN(target) || target <= 0) {
      setFormError('Бюджет цели должен быть больше 0');
      return;
    }
    if (isNaN(parsedCurrent) || parsedCurrent < 0) {
      setFormError('Накопленная сумма должна быть неотрицательным числом');
      return;
    }
    const current = parsedCurrent;
    if (!formStartDate || !formTargetDate || formTargetDate < formStartDate) {
      setFormError('Срок достижения должен быть не раньше даты начала');
      return;
    }

    const nowIso = new Date().toISOString();
    if (editingGoal && editingGoal.id) {
      await db.goals.update(editingGoal.id, {
        title,
        targetAmount: target,
        currentAmount: current,
        startDate: formStartDate,
        targetDate: formTargetDate,
        color: formColor,
        note: formNote.trim() || undefined,
        updatedAt: nowIso
      });
    } else {
      const newId = await db.goals.add({
        title,
        targetAmount: target,
        currentAmount: current,
        startDate: formStartDate,
        targetDate: formTargetDate,
        color: formColor,
        note: formNote.trim() || undefined,
        contributions: [],
        createdAt: nowIso,
        updatedAt: nowIso
      });
      setExpandedGoalId(newId);
    }

    setIsGoalModalOpen(false);
    await loadGoals();
  };

  const openContribModal = (goal: FinancialGoal, defaultMonth?: string, suggestedAmount?: number) => {
    setContribGoal(goal);
    setContribMonth(defaultMonth || currentMonth);
    setContribAmount(suggestedAmount && suggestedAmount > 0 ? String(suggestedAmount) : '');
    setContribNote('');
    setContribError(null);
  };

  const handleSaveContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal || !contribGoal.id) return;
    const amt = parseAmountInput(contribAmount);
    if (isNaN(amt) || amt <= 0) {
      setContribError('Введите корректную положительную сумму пополнения');
      return;
    }

    const newEntry: GoalContribution = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      month: contribMonth,
      amount: amt,
      date: new Date().toISOString().split('T')[0],
      note: contribNote.trim() || undefined
    };

    const nextContribs = [...(contribGoal.contributions || []), newEntry];
    const nextCurrent = (contribGoal.currentAmount || 0) + amt;

    await db.goals.update(contribGoal.id, {
      contributions: nextContribs,
      currentAmount: nextCurrent,
      updatedAt: new Date().toISOString()
    });

    setContribGoal(null);
    await loadGoals();
  };

  const handleDeleteContribution = async (goal: FinancialGoal, contrib: GoalContribution) => {
    if (!goal.id) return;
    const nextContribs = (goal.contributions || []).filter(c => c.id !== contrib.id);
    const nextCurrent = Math.max(0, (goal.currentAmount || 0) - contrib.amount);

    await db.goals.update(goal.id, {
      contributions: nextContribs,
      currentAmount: nextCurrent,
      updatedAt: new Date().toISOString()
    });
    await loadGoals();
  };

  const handleConfirmDeleteGoal = async () => {
    if (!deleteGoalTarget || !deleteGoalTarget.id) return;
    await db.goals.delete(deleteGoalTarget.id);
    if (expandedGoalId === deleteGoalTarget.id) {
      setExpandedGoalId(null);
    }
    setDeleteGoalTarget(null);
    await loadGoals();
  };

  return (
    <div className="space-y-6">
      {/* 1. HEADER & ACTION */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Target className="w-6 h-6 text-[#4E6A85]" />
            Финансовые цели и декомпозиция по месяцам
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Задайте бюджет и срок достижения цели — приложение разобьёт план накоплений по месяцам и отследит прогресс
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 min-h-[44px] bg-[#4A627A] hover:bg-[#3D5268] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Новая цель</span>
        </button>
      </div>

      {/* 2. OVERVIEW KPI STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/80 space-y-1">
          <span className="text-xs font-medium text-slate-500">Общий бюджет целей</span>
          <p className="text-xl font-bold text-slate-900">{kpiStats.totalTarget.toLocaleString('ru-RU')} ₸</p>
          <div className="text-xs text-slate-400">
            Активных целей: {kpiStats.totalCount - kpiStats.completedCount} · Достигнуто: {kpiStats.completedCount}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/80 space-y-1">
          <span className="text-xs font-medium text-slate-500">Накоплено по целям</span>
          <p className="text-xl font-bold text-[#3D6B5E]">{kpiStats.totalSaved.toLocaleString('ru-RU')} ₸</p>
          <div className="text-xs text-slate-500">
            Прогресс: <strong className="text-slate-900">{kpiStats.overallProgress.toFixed(1)}%</strong>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/80 space-y-1">
          <span className="text-xs font-medium text-slate-500">Осталось накопить</span>
          <p className="text-xl font-bold text-slate-900">{kpiStats.totalRemaining.toLocaleString('ru-RU')} ₸</p>
          <div className="text-xs text-slate-400">До выполнения всех планов</div>
        </div>

        <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/80 space-y-1">
          <span className="text-xs font-medium text-slate-500">План отчислений в месяц</span>
          <p className="text-xl font-bold text-[#4E6A85]">{kpiStats.monthlyCommitment.toLocaleString('ru-RU')} ₸/мес</p>
          <div className="text-xs text-slate-400">Суммарно по активным целям</div>
        </div>
      </div>

      {/* 3. GOALS LIST WITH EXPANDABLE MONTHLY DECOMPOSITION */}
      {goalsWithSchedule.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 sm:p-12 border border-dashed border-gray-300 text-center space-y-4">
          <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
            <Target className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-base font-bold text-gray-900">Добавьте первую финансовую цель</h3>
            <p className="text-xs sm:text-sm text-gray-500">
              Укажите бюджет и желаемый срок, чтобы получить пошаговую декомпозицию накоплений по месяцам.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-5 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Создать цель</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {goalsWithSchedule.map(({ goal, schedule }) => {
            const isExpanded = expandedGoalId === goal.id;
            const progressPct = goal.targetAmount > 0
              ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100)
              : 100;
            const isDone = goal.currentAmount >= goal.targetAmount && goal.targetAmount > 0;
            const accentColor = goal.color || GOAL_COLORS[0];

            return (
              <div
                key={goal.id}
                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden"
              >
                {/* Goal Summary Header */}
                <div className="p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: accentColor }}
                        />
                        <h3 className="text-base sm:text-lg font-bold text-gray-900 truncate">
                          {goal.title}
                        </h3>
                        {isDone && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Достигнута
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                        <span>Бюджет: <strong className="text-slate-800">{goal.targetAmount.toLocaleString('ru-RU')} ₸</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>Срок: <strong className="text-slate-800">{formatMonthLabel(goal.startDate)} — {formatMonthLabel(goal.targetDate)}</strong> ({schedule.totalMonths} мес.)</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Взнос/мес: <strong className="text-blue-700">{schedule.adaptiveMonthlyNeeded.toLocaleString('ru-RU')} ₸</strong>
                        </span>
                      </div>

                      {goal.note && (
                        <p className="text-xs text-slate-500">{goal.note}</p>
                      )}
                    </div>

                    {/* Goal Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openContribModal(goal, currentMonth, schedule.adaptiveMonthlyNeeded)}
                        className="px-3.5 py-2 min-h-[40px] bg-[#4B7F71] hover:bg-[#3F6B5F] text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <PiggyBank className="w-3.5 h-3.5" />
                        <span>Пополнить</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedGoalId(isExpanded ? null : (goal.id ?? null))}
                        className="px-3 py-2 min-h-[40px] bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#4E6A85]" />
                        <span>Декомпозиция</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(goal)}
                        className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-[#4E6A85] hover:bg-slate-100 rounded-xl transition-colors"
                        title="Редактировать цель"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteGoalTarget(goal)}
                        className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-[#944B4B] hover:bg-[#F8EFEF] rounded-xl transition-colors"
                        title="Удалить цель"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5 tabular-nums">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600">
                        Накоплено: <strong className="text-slate-900">{goal.currentAmount.toLocaleString('ru-RU')} ₸</strong>
                        {schedule.remainingAmount > 0 && (
                          <span className="text-slate-400"> · осталось {schedule.remainingAmount.toLocaleString('ru-RU')} ₸</span>
                        )}
                      </span>
                      <span className="font-bold text-slate-900">{progressPct.toFixed(1)}%</span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor: isDone ? '#588276' : accentColor
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded Monthly Decomposition Panel */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-5 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-[#4E6A85]" />
                          Декомпозиция цели по месяцам
                        </h4>
                        <p className="text-xs text-slate-500">
                          Базовый ежемесячный план: <strong className="text-slate-800 tabular-nums">{schedule.baseMonthlyPlan.toLocaleString('ru-RU')} ₸/мес</strong>
                          {schedule.initialSaved > 0 && (
                            <> · Начальный капитал: <strong className="text-slate-800 tabular-nums">{schedule.initialSaved.toLocaleString('ru-RU')} ₸</strong></>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Visual Decomposition Chart */}
                    {schedule.rows.length > 0 && (
                      <div className="bg-white p-4 rounded-xl border border-slate-200/80">
                        <div className="h-60 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={schedule.rows}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef0f3" />
                              <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(val) => `${Math.round(val / 1000)}k`} />
                              <Tooltip
                                formatter={(val: any, name: string) => [`${Number(val || 0).toLocaleString('ru-RU')} ₸`, name]}
                              />
                              <Legend verticalAlign="top" height={32} wrapperStyle={{ fontSize: '12px' }} />
                              <Bar
                                dataKey="plannedContribution"
                                name="План взноса в месяц"
                                fill="#cbd5e1"
                                radius={[4, 4, 0, 0]}
                              />
                              <Bar
                                dataKey="actualContribution"
                                name="Факт внесено в месяц"
                                fill="#588276"
                                radius={[4, 4, 0, 0]}
                              />
                              <Line
                                type="monotone"
                                dataKey="plannedCumulative"
                                name="Плановый итог"
                                stroke="#557187"
                                strokeWidth={2}
                                dot={false}
                              />
                              <Line
                                type="monotone"
                                dataKey="actualCumulative"
                                name="Фактический итог"
                                stroke="#334155"
                                strokeWidth={2.5}
                                dot={{ r: 3 }}
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* Month-by-Month Schedule Table */}
                    <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm border-collapse tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold text-xs">
                              <th className="py-3 px-4">Месяц</th>
                              <th className="py-3 px-4">План на месяц</th>
                              <th className="py-3 px-4">Факт внесено</th>
                              <th className="py-3 px-4">Итого (План / Факт)</th>
                              <th className="py-3 px-4">Статус</th>
                              <th className="py-3 px-4 text-right">Действие</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {schedule.rows.map(row => (
                              <tr key={row.month} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-3 px-4 font-semibold text-slate-900 capitalize">
                                  {row.monthLabel}
                                  {row.month === currentMonth && (
                                    <span className="ml-1.5 text-[11px] font-medium text-blue-600">· текущий</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 font-semibold text-slate-800">
                                  {row.plannedContribution.toLocaleString('ru-RU')} ₸
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-bold text-emerald-700">
                                    {row.actualContribution.toLocaleString('ru-RU')} ₸
                                  </div>
                                  {row.contributionsInMonth.length > 0 && (
                                    <div className="space-y-0.5 mt-1">
                                      {row.contributionsInMonth.map(c => (
                                        <div key={c.id} className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                          <span>+{c.amount.toLocaleString('ru-RU')} ₸</span>
                                          {c.note && <span>({c.note})</span>}
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteContribution(goal, c)}
                                            className="text-slate-400 hover:text-rose-600"
                                            title="Удалить пополнение"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-xs">
                                  <span className="text-slate-500">{row.plannedCumulative.toLocaleString('ru-RU')} ₸</span>
                                  <span className="text-slate-300 mx-1">/</span>
                                  <span className="font-bold text-slate-900">{row.actualCumulative.toLocaleString('ru-RU')} ₸</span>
                                  <span className="text-slate-400 ml-1">({row.progressPercent}%)</span>
                                </td>
                                <td className="py-3 px-4 text-xs font-semibold">
                                  {row.status === 'done' && <span className="text-emerald-700">Выполнен</span>}
                                  {row.status === 'in_progress' && <span className="text-blue-700">В работе</span>}
                                  {row.status === 'behind' && <span className="text-rose-700">Отставание</span>}
                                  {row.status === 'upcoming' && <span className="text-slate-500">Запланирован</span>}
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openContribModal(
                                        goal,
                                        row.month,
                                        Math.max(0, row.plannedContribution - row.actualContribution)
                                      )
                                    }
                                    className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
                                  >
                                    + Внести
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. CONSOLIDATED MONTHLY DECOMPOSITION ACROSS ALL GOALS */}
      {consolidatedSchedule.length > 0 && (
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-indigo-600" />
                Сводный ежемесячный план по всем целям
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Сколько суммарно требуется откладывать каждый месяц на все активные цели
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowConsolidated(!showConsolidated)}
              className="text-xs font-semibold text-blue-600 hover:underline self-start sm:self-auto"
            >
              {showConsolidated ? 'Свернуть таблицу' : 'Показать таблицу'}
            </button>
          </div>

          {showConsolidated && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50/70 text-gray-600 font-semibold text-xs">
                    <th className="py-3 px-4">Месяц</th>
                    <th className="py-3 px-4">Разбивка по целям</th>
                    <th className="py-3 px-4">Итого план в месяц</th>
                    <th className="py-3 px-4 text-right">Факт внесено</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {consolidatedSchedule.map(row => (
                    <tr key={row.month} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-bold text-gray-900 capitalize whitespace-nowrap">
                        {row.monthLabel}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {row.byGoal.map((bg, i) => (
                            <span key={`${row.month}-${bg.goalId || i}`} className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: bg.color }}
                              />
                              <span>{bg.title}:</span>
                              <strong className="text-slate-900">{bg.planned.toLocaleString('ru-RU')} ₸</strong>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-blue-700 whitespace-nowrap">
                        {row.totalPlanned.toLocaleString('ru-RU')} ₸
                      </td>
                      <td className="py-3 px-4 font-bold text-emerald-700 text-right whitespace-nowrap">
                        {row.totalActual.toLocaleString('ru-RU')} ₸
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE / EDIT GOAL */}
      {isGoalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Target className="w-5 h-5 text-blue-600" />
                {editingGoal ? 'Редактировать цель' : 'Новая финансовая цель'}
              </h3>
              <button
                type="button"
                onClick={() => setIsGoalModalOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGoal} noValidate className="space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Название цели *
                </label>
                <input
                  type="text"
                  placeholder="Например: Подушка безопасности, Отпуск, Автомобиль"
                  value={formTitle}
                  onChange={e => {
                    setFormTitle(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Бюджет цели (₸) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="1 000 000"
                    value={formTargetAmount}
                    onChange={e => {
                      setFormTargetAmount(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm font-bold focus:ring-2 focus:ring-blue-500 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Уже накоплено (₸)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={formCurrentAmount}
                    onChange={e => {
                      setFormCurrentAmount(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-blue-500 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Начало накоплений *
                  </label>
                  <input
                    type="month"
                    value={formStartDate}
                    onChange={e => setFormStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Срок достижения *
                  </label>
                  <input
                    type="month"
                    value={formTargetDate}
                    onChange={e => setFormTargetDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>

              {/* Quick Term Presets */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-gray-500 mr-1">Быстрый срок:</span>
                {[3, 6, 12, 24, 36].map(mCount => (
                  <button
                    key={mCount}
                    type="button"
                    onClick={() => setFormTargetDate(addMonths(formStartDate, mCount - 1))}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors"
                  >
                    {mCount} мес.
                  </button>
                ))}
              </div>

              {/* Color & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Цвет</label>
                  <div className="flex items-center gap-2 py-1.5">
                    {GOAL_COLORS.map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFormColor(c)}
                        className={`w-6 h-6 rounded-full transition-transform ${
                          formColor === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Выбрать цвет ${c}`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Заметка</label>
                  <input
                    type="text"
                    placeholder="Комментарий (необязательно)"
                    value={formNote}
                    onChange={e => setFormNote(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              {/* Live Monthly Decomposition Preview */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-xs tabular-nums">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  Предварительный расчёт декомпозиции
                </div>
                {modalPreview.isValidRange ? (
                  <div className="text-slate-600 flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                    <span>Осталось: <strong className="text-slate-900">{modalPreview.remaining.toLocaleString('ru-RU')} ₸</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Срок: <strong className="text-slate-900">{modalPreview.count} мес.</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>План в месяц: <strong className="text-blue-700">{modalPreview.monthly.toLocaleString('ru-RU')} ₸/мес</strong></span>
                  </div>
                ) : (
                  <div className="text-rose-600 font-medium">Дата достижения должна быть позже даты начала</div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(false)}
                  className="px-4 py-2 min-h-[44px] text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 min-h-[44px] text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm"
                >
                  {editingGoal ? 'Сохранить изменения' : 'Создать цель'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOG CONTRIBUTION */}
      {contribGoal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Пополнение цели</h3>
                <p className="text-xs text-gray-500">{contribGoal.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setContribGoal(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveContribution} noValidate className="space-y-4">
              {contribError && (
                <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold">
                  {contribError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Месяц взноса</label>
                <input
                  type="month"
                  value={contribMonth}
                  onChange={e => setContribMonth(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Сумма пополнения (₸) *</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="50 000"
                  value={contribAmount}
                  onChange={e => {
                    setContribAmount(e.target.value);
                    if (contribError) setContribError(null);
                  }}
                  className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Комментарий</label>
                <input
                  type="text"
                  placeholder="Например: Отложено с зарплаты"
                  value={contribNote}
                  onChange={e => setContribNote(e.target.value)}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setContribGoal(null)}
                  className="px-4 py-2 min-h-[44px] text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 min-h-[44px] text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm"
                >
                  Зачислить в цель
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE CONFIRMATION */}
      {deleteGoalTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="font-bold text-base text-gray-900">Удалить цель?</h3>
              <p className="text-xs text-gray-500">
                Вы действительно хотите удалить цель «{deleteGoalTarget.title}» и всю историю её пополнений?
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteGoalTarget(null)}
                className="flex-1 py-2.5 px-4 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteGoal}
                className="flex-1 py-2.5 px-4 min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs"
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
