import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db/database';
import type { Transaction, Category } from '../types';
import {
  Download,
  Calendar,
  PieChart as PieIcon,
  BarChart3,
  TrendingUp,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownRight,
  Rocket,
  Flame,
  Coins
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
  ComposedChart
} from 'recharts';

const COLOR_PALETTE = [
  '#2563eb', '#10b981', '#e11d48', '#f59e0b', '#7c3aed',
  '#0891b2', '#ec4899', '#65a30d', '#4f46e5', '#475569'
];

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const ReportsTab: React.FC = () => {
  const [expenses, setExpenses] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Local date filters
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const firstDayOfMonth = toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastDayOfMonth = toLocalDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const [startDate, setStartDate] = useState<string>(firstDayOfMonth);
  const [endDate, setEndDate] = useState<string>(lastDayOfMonth);

  // Category multi-select dynamics state
  const [dynamicsType, setDynamicsType] = useState<'expense' | 'income'>('expense');
  const [selectedDynamicsCategories, setSelectedDynamicsCategories] = useState<string[]>([]);

  const loadData = async () => {
    const txs = await db.expenses.orderBy('date').toArray();
    const cats = await db.categories.toArray();
    setExpenses(txs);
    setCategories(cats);
  };

  useEffect(() => {
    loadData();
  }, []);

  const last30StartStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toLocalDateStr(d);
  }, []);
  const todayStr = useMemo(() => toLocalDateStr(new Date()), []);

  const activePreset = useMemo<'month' | 'last30' | 'all' | 'custom'>(() => {
    if (!startDate && !endDate) return 'all';
    if (startDate === firstDayOfMonth && endDate === lastDayOfMonth) return 'month';
    if (startDate === last30StartStr && endDate === todayStr) return 'last30';
    return 'custom';
  }, [startDate, endDate, firstDayOfMonth, lastDayOfMonth, last30StartStr, todayStr]);

  // Quick Preset Handlers
  const handlePresetMonth = () => {
    setStartDate(firstDayOfMonth);
    setEndDate(lastDayOfMonth);
  };

  const handlePresetAll = () => {
    setStartDate('');
    setEndDate('');
  };

  const handlePresetLast30 = () => {
    setStartDate(last30StartStr);
    setEndDate(todayStr);
  };

  // Filtered dataset for entire report tab
  const filteredTxs = useMemo(() => {
    return expenses.filter(e => {
      const txDate = e.date || '';
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;
      return true;
    });
  }, [expenses, startDate, endDate]);

  const expenseTxs = useMemo(
    () => filteredTxs.filter(t => t.type === 'expense' || !t.type),
    [filteredTxs]
  );
  const incomeTxs = useMemo(
    () => filteredTxs.filter(t => t.type === 'income'),
    [filteredTxs]
  );

  // Available categories for the selected dynamicsType (responding to filteredTxs)
  const availableDynamicsCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; color: string; total: number }[] = [];

    const totalsByCat: Record<string, number> = {};
    filteredTxs
      .filter(t => (t.type || 'expense') === dynamicsType)
      .forEach(t => {
        totalsByCat[t.category] = (totalsByCat[t.category] || 0) + t.amount;
      });

    categories
      .filter(c => (c.type || 'expense') === dynamicsType)
      .forEach((c, idx) => {
        const name = (c.name || '').trim();
        if (name && !seen.has(name)) {
          seen.add(name);
          list.push({
            name,
            color: COLOR_PALETTE[idx % COLOR_PALETTE.length],
            total: totalsByCat[name] || 0
          });
        }
      });

    Object.keys(totalsByCat).forEach(name => {
      if (name && !seen.has(name)) {
        seen.add(name);
        list.push({
          name,
          color: COLOR_PALETTE[list.length % COLOR_PALETTE.length],
          total: totalsByCat[name] || 0
        });
      }
    });

    return list.sort((a, b) => b.total - a.total);
  }, [categories, filteredTxs, dynamicsType]);

  // Auto-select top categories when dynamicsType or available categories initialize
  useEffect(() => {
    if (availableDynamicsCategories.length === 0) {
      setSelectedDynamicsCategories([]);
      return;
    }
    const validNames = new Set(availableDynamicsCategories.map(c => c.name));
    const kept = selectedDynamicsCategories.filter(name => validNames.has(name));
    if (kept.length === 0) {
      const nonZero = availableDynamicsCategories.filter(c => c.total > 0);
      const defaults = (nonZero.length > 0 ? nonZero : availableDynamicsCategories)
        .slice(0, 4)
        .map(c => c.name);
      setSelectedDynamicsCategories(defaults);
    } else if (kept.length !== selectedDynamicsCategories.length) {
      setSelectedDynamicsCategories(kept);
    }
  }, [dynamicsType, availableDynamicsCategories]);

  const toggleDynamicsCategory = (catName: string) => {
    setSelectedDynamicsCategories(prev =>
      prev.includes(catName) ? prev.filter(c => c !== catName) : [...prev, catName]
    );
  };

  // Calculate totals for selected period
  const totalExpense = expenseTxs.reduce((sum, t) => sum + t.amount, 0);

  // 1. Структура расходов: Базовые обязательства / Инвестиции в рост / Утечки
  const basicExpense = expenseTxs
    .filter(t => (t.expenseRole || 'basic') === 'basic')
    .reduce((sum, t) => sum + t.amount, 0);
  const growthExpense = expenseTxs
    .filter(t => t.expenseRole === 'growth')
    .reduce((sum, t) => sum + t.amount, 0);
  const leakExpense = expenseTxs
    .filter(t => t.expenseRole === 'leak')
    .reduce((sum, t) => sum + t.amount, 0);

  const basicPercent = totalExpense > 0 ? ((basicExpense / totalExpense) * 100).toFixed(1) : '0';
  const growthPercent = totalExpense > 0 ? ((growthExpense / totalExpense) * 100).toFixed(1) : '0';
  const leakPercent = totalExpense > 0 ? ((leakExpense / totalExpense) * 100).toFixed(1) : '0';

  // 2. Накопительный столбчатый график источников дохода по месяцам (по выбранному периоду)
  const { incomeSourcesMonthlyData, incomeSourceCategories } = useMemo(() => {
    const sourceTotals: Record<string, number> = {};
    const monthSet = new Set<string>();

    incomeTxs.forEach(t => {
      const mKey = (t.date || '').substring(0, 7);
      if (mKey) monthSet.add(mKey);
      const src = (t.category || 'Прочий доход').trim();
      sourceTotals[src] = (sourceTotals[src] || 0) + t.amount;
    });

    const sortedMonths = Array.from(monthSet).sort();
    const sourceList = Object.entries(sourceTotals)
      .sort((a, b) => b[1] - a[1])
      .map(([name, total], idx) => ({
        name,
        total,
        color: COLOR_PALETTE[(idx + 1) % COLOR_PALETTE.length]
      }));

    const data = sortedMonths.map(mKey => {
      const [y, m] = mKey.split('-');
      const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      const monthLabel = d.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });
      const row: Record<string, any> = { monthKey: mKey, monthLabel, total: 0 };

      sourceList.forEach(src => {
        row[src.name] = 0;
      });

      incomeTxs
        .filter(t => (t.date || '').startsWith(mKey))
        .forEach(t => {
          const src = (t.category || 'Прочий доход').trim();
          row[src] = (row[src] || 0) + t.amount;
          row.total += t.amount;
        });

      return row;
    });

    return { incomeSourcesMonthlyData: data, incomeSourceCategories: sourceList };
  }, [incomeTxs]);

  // Group by Category for Expenses Pie Chart
  const categoryMap: { [key: string]: number } = {};
  expenseTxs.forEach(t => {
    categoryMap[t.category] = (categoryMap[t.category] || 0) + t.amount;
  });

  const categoryChartData = Object.keys(categoryMap)
    .map(catName => ({
      name: catName,
      value: categoryMap[catName]
    }))
    .sort((a, b) => b.value - a.value);

  // -------------------------------------------------------------
  // ДИНАМИКА БАЛАНСА, ДОХОДОВ И РАСХОДОВ ПО МЕСЯЦАМ (реагирует на период)
  // -------------------------------------------------------------
  const monthlyFinancialDynamics = useMemo(() => {
    const monthsSet = new Set<string>();
    filteredTxs.forEach(t => {
      if (t.date) monthsSet.add(t.date.substring(0, 7));
    });

    if (monthsSet.size === 0) {
      if (startDate) {
        monthsSet.add(startDate.substring(0, 7));
      } else {
        monthsSet.add(currentMonthKey);
      }
    }

    const sortedMonths = Array.from(monthsSet).sort();

    return sortedMonths.map(mKey => {
      const monthTxs = filteredTxs.filter(t => t.date && t.date.startsWith(mKey));
      const inc = monthTxs.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
      const exp = monthTxs.filter(t => t.type === 'expense' || !t.type).reduce((sum, t) => sum + t.amount, 0);
      const bal = inc - exp;

      const [y, m] = mKey.split('-');
      const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      const monthLabel = d.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });

      return {
        monthKey: mKey,
        monthLabel,
        income: inc,
        expense: exp,
        balance: bal
      };
    });
  }, [filteredTxs, startDate, currentMonthKey]);

  // Group by Date/Month for Bar Chart within selected period
  const monthMap: { [key: string]: { month: string; income: number; expense: number } } = {};
  filteredTxs.forEach(t => {
    if (!t.date) return;
    const monthKey = t.date.substring(0, 7); // YYYY-MM
    if (!monthMap[monthKey]) {
      monthMap[monthKey] = { month: monthKey, income: 0, expense: 0 };
    }
    if (t.type === 'income') {
      monthMap[monthKey].income += t.amount;
    } else {
      monthMap[monthKey].expense += t.amount;
    }
  });

  const monthlyChartData = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));

  // --- MULTI-CATEGORY MONTHLY DYNAMICS (LINE CHART, responds to filteredTxs) ---
  const { categoryMonthlyData, categoryStats } = useMemo(() => {
    const monthsSet = new Set<string>();
    filteredTxs.forEach(t => {
      if (t.date) monthsSet.add(t.date.substring(0, 7));
    });

    if (monthsSet.size === 0) {
      if (startDate) {
        monthsSet.add(startDate.substring(0, 7));
      } else {
        monthsSet.add(currentMonthKey);
      }
    }

    const sortedMonths = Array.from(monthsSet).sort();

    let totalSelectedAmount = 0;
    let maxAmount = 0;
    let minAmount = Infinity;
    let activeMonthsCount = 0;

    const data = sortedMonths.map(mKey => {
      const monthTxs = filteredTxs.filter(
        t => Boolean(t.date) && t.date.startsWith(mKey) && (t.type || 'expense') === dynamicsType
      );

      const totalTypeMonth = monthTxs.reduce((sum, t) => sum + t.amount, 0);
      const [yStr, mStr] = mKey.split('-');
      const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1, 1);
      const monthLabel = d.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });

      const point: Record<string, any> = {
        monthKey: mKey,
        monthLabel,
        selectedTotal: 0,
        sharePercent: 0
      };

      selectedDynamicsCategories.forEach(catName => {
        const catSum = monthTxs
          .filter(t => t.category === catName)
          .reduce((sum, t) => sum + t.amount, 0);
        point[catName] = catSum;
        point.selectedTotal += catSum;
      });

      point.sharePercent = totalTypeMonth > 0
        ? parseFloat(((point.selectedTotal / totalTypeMonth) * 100).toFixed(1))
        : 0;

      if (point.selectedTotal > 0) {
        totalSelectedAmount += point.selectedTotal;
        activeMonthsCount += 1;
        if (point.selectedTotal > maxAmount) maxAmount = point.selectedTotal;
        if (point.selectedTotal < minAmount) minAmount = point.selectedTotal;
      }

      return point;
    });

    const avgAmount = activeMonthsCount > 0 ? Math.round(totalSelectedAmount / activeMonthsCount) : 0;
    if (minAmount === Infinity) minAmount = 0;

    const lastTwo = data.filter(d => d.selectedTotal > 0);
    let changeDiff = 0;
    let changePercent = 0;
    if (lastTwo.length >= 2) {
      const currentVal = lastTwo[lastTwo.length - 1].selectedTotal;
      const prevVal = lastTwo[lastTwo.length - 2].selectedTotal;
      changeDiff = currentVal - prevVal;
      changePercent = prevVal > 0 ? Math.round(((currentVal - prevVal) / prevVal) * 100) : 0;
    }

    return {
      categoryMonthlyData: data,
      categoryStats: {
        total: totalSelectedAmount,
        average: avgAmount,
        max: maxAmount,
        min: minAmount,
        changeDiff,
        changePercent
      }
    };
  }, [filteredTxs, dynamicsType, selectedDynamicsCategories, startDate, currentMonthKey]);

  // CSV Export logic
  const exportCSV = () => {
    let csv = "\uFEFFДата;Тип;Категория;Способ оплаты;Сумма;Категория расхода;Регулярность дохода;Заметка\n";
    filteredTxs.forEach(e => {
      const isInc = e.type === 'income';
      const typeLabel = isInc ? 'Доход' : 'Расход';

      let roleLabel = '';
      let incomeFreqLabel = '';

      if (!isInc) {
        const role = e.expenseRole || 'basic';
        roleLabel = role === 'basic' ? 'Базовые обязательства' : role === 'growth' ? 'Инвестиции в рост' : 'Утечки (лишнее/спонтанное)';
      } else {
        incomeFreqLabel = (e.incomeFrequency || 'regular') === 'regular' ? 'Регулярный' : 'Нерегулярный';
      }

      const noteClean = e.note ? e.note.replace(/;/g, ',') : '';
      csv += `${e.date};${typeLabel};${e.category};${e.method};${e.amount};${roleLabel};${incomeFreqLabel};${noteClean}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Отчет_Финансы_${new Date().toLocaleDateString('ru-RU')}.csv`;
    link.click();
  };

  return (
    <div className="space-y-6">
      {/* Date Range Selector Bar */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600" />
              Период отчета
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Операций за выбранный период: <strong className="text-slate-800">{filteredTxs.length}</strong>
            </p>
          </div>

          {/* Preset Buttons */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handlePresetMonth}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activePreset === 'month'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-[#F3F4F6] text-slate-700 hover:bg-slate-200'
              }`}
            >
              Текущий месяц
            </button>
            <button
              type="button"
              onClick={handlePresetLast30}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activePreset === 'last30'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-[#F3F4F6] text-slate-700 hover:bg-slate-200'
              }`}
            >
              За 30 дней
            </button>
            <button
              type="button"
              onClick={handlePresetAll}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activePreset === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-[#F3F4F6] text-slate-700 hover:bg-slate-200'
              }`}
            >
              Все время
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">С даты</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm text-slate-800 bg-[#F3F4F6]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">По дату</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm text-slate-800 bg-[#F3F4F6]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>
      </div>

      {/* ФИНАНСОВЫЕ ПОКАЗАТЕЛИ В ДИНАМИКЕ ПО МЕСЯЦАМ (Без всплывающего окна + Таблица на ширину страницы) */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-600" />
              Финансовые показатели в динамике по месяцам
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сравнение доходов, расходов и чистого баланса за выбранный период
            </p>
          </div>

          <div className="text-xs text-slate-500 tabular-nums">
            Охват: <strong className="text-slate-800">{monthlyFinancialDynamics.length} мес.</strong>
          </div>
        </div>

        {/* Dynamic Monthly Bar & Line Composed Chart (no Tooltip popup) */}
        <div className="h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthlyFinancialDynamics}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef0f3" />
              <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(val) => `${Math.round(val / 1000)}k`} />
              <Legend verticalAlign="top" height={34} wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="income" name="Доходы" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" name="Расходы" fill="#e11d48" radius={[4, 4, 0, 0]} />
              <Line
                type="monotone"
                dataKey="balance"
                name="Чистый баланс"
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#2563eb' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Показатели по каждому месяцу — табличная форма в ширину страницы */}
        <div className="pt-2 space-y-2">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Показатели по каждому месяцу
          </h4>

          <div className="w-full overflow-hidden rounded-xl border border-slate-200/80">
            <table className="w-full table-fixed text-left text-[11px] sm:text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F3F4F6] text-slate-600 font-semibold">
                  <th className="py-2.5 px-2 sm:px-3 w-[22%]">Месяц</th>
                  <th className="py-2.5 px-1.5 sm:px-3 text-right w-[20%]">Доходы, ₸</th>
                  <th className="py-2.5 px-1.5 sm:px-3 text-right w-[20%]">Расходы, ₸</th>
                  <th className="py-2.5 px-1.5 sm:px-3 text-right w-[20%]">Баланс, ₸</th>
                  <th className="py-2.5 px-2 sm:px-3 text-right w-[18%]">К пред., ₸</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyFinancialDynamics.map((m, idx) => {
                  const prev = idx > 0 ? monthlyFinancialDynamics[idx - 1] : null;
                  const balanceDiff = prev ? m.balance - prev.balance : null;

                  return (
                    <tr key={m.monthKey} className="hover:bg-[#F8F9FA] transition-colors">
                      <td className="py-2.5 px-2 sm:px-3 font-semibold text-slate-900 capitalize truncate">
                        {m.monthLabel}
                      </td>
                      <td className="py-2.5 px-1.5 sm:px-3 text-right font-semibold text-emerald-600 whitespace-nowrap">
                        +{m.income.toLocaleString('ru-RU')}
                      </td>
                      <td className="py-2.5 px-1.5 sm:px-3 text-right font-semibold text-rose-600 whitespace-nowrap">
                        -{m.expense.toLocaleString('ru-RU')}
                      </td>
                      <td
                        className={`py-2.5 px-1.5 sm:px-3 text-right font-bold whitespace-nowrap ${
                          m.balance >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {m.balance >= 0 ? `+${m.balance.toLocaleString('ru-RU')}` : m.balance.toLocaleString('ru-RU')}
                      </td>
                      <td className="py-2.5 px-2 sm:px-3 text-right whitespace-nowrap">
                        {balanceDiff === null ? (
                          <span className="text-slate-300">—</span>
                        ) : (
                          <span className={`font-semibold ${balanceDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {balanceDiff >= 0
                              ? `+${balanceDiff.toLocaleString('ru-RU')}`
                              : balanceDiff.toLocaleString('ru-RU')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ДИНАМИКА РАСХОДОВ/ДОХОДОВ ПО КАТЕГОРИЯМ: Вначале график и виджеты, ниже выбор категорий, без Помесячной сводки */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-600" />
              Динамика {dynamicsType === 'expense' ? 'расходов' : 'доходов'} по категориям
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Линейный график и ключевые показатели по выбранным категориям
            </p>
          </div>

          {/* Type selector */}
          <div className="flex bg-[#F3F4F6] p-1 rounded-xl text-xs font-semibold border border-slate-200/70 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setDynamicsType('expense')}
              className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap shrink-0 ${
                dynamicsType === 'expense'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Расходы
            </button>
            <button
              type="button"
              onClick={() => setDynamicsType('income')}
              className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap shrink-0 ${
                dynamicsType === 'income'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Доходы
            </button>
          </div>
        </div>

        {/* 1. Multi-Category Line Chart (FIRST) */}
        {selectedDynamicsCategories.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs bg-[#F3F4F6] border border-dashed border-slate-300 rounded-xl">
            Выберите хотя бы одну категорию ниже, чтобы построить линейный график динамики
          </div>
        ) : (
          <div className="h-72 sm:h-80 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={categoryMonthlyData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef0f3" />
                <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(val) => `${Math.round(val / 1000)}k`} />
                <Tooltip
                  formatter={(val: any, name: string) => [`${Number(val || 0).toLocaleString('ru-RU')} ₸`, name]}
                  labelFormatter={(label) => `Месяц: ${label}`}
                />
                <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: '12px' }} />
                {selectedDynamicsCategories.map((catName, idx) => {
                  const catObj = availableDynamicsCategories.find(c => c.name === catName);
                  const stroke = catObj?.color || COLOR_PALETTE[idx % COLOR_PALETTE.length];
                  return (
                    <Line
                      key={catName}
                      type="monotone"
                      dataKey={catName}
                      name={catName}
                      stroke={stroke}
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: stroke }}
                      activeDot={{ r: 5 }}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 2. Dynamics KPI Summary Widgets */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-[#F3F4F6] p-3 rounded-xl border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500">
              Всего (выбранные)
            </span>
            <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
              {categoryStats.total.toLocaleString('ru-RU')} ₸
            </p>
          </div>

          <div className="bg-[#F3F4F6] p-3 rounded-xl border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500">
              Среднемесячно
            </span>
            <p className="text-base font-bold text-blue-600 mt-0.5 tabular-nums">
              {categoryStats.average.toLocaleString('ru-RU')} ₸ / мес
            </p>
          </div>

          <div className="bg-[#F3F4F6] p-3 rounded-xl border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500">
              Пиковый месяц
            </span>
            <p className="text-base font-bold text-rose-600 mt-0.5 tabular-nums">
              {categoryStats.max.toLocaleString('ru-RU')} ₸
            </p>
          </div>

          <div className="bg-[#F3F4F6] p-3 rounded-xl border border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-500">
              К пред. месяцу
            </span>
            <div className="flex items-center gap-1 mt-0.5 tabular-nums">
              {categoryStats.changeDiff > 0 ? (
                <span className="text-xs font-bold text-rose-600 flex items-center">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  +{categoryStats.changePercent}% (+{categoryStats.changeDiff.toLocaleString('ru-RU')} ₸)
                </span>
              ) : categoryStats.changeDiff < 0 ? (
                <span className="text-xs font-bold text-emerald-600 flex items-center">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  {categoryStats.changePercent}% ({categoryStats.changeDiff.toLocaleString('ru-RU')} ₸)
                </span>
              ) : (
                <span className="text-xs font-bold text-slate-500">Без изменений</span>
              )}
            </div>
          </div>
        </div>

        {/* 3. Multi-select Category Toggle Bar (BELOW chart and widgets) */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">
              Выбор категорий: <strong className="text-slate-900 tabular-nums">{selectedDynamicsCategories.length}</strong> из {availableDynamicsCategories.length}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedDynamicsCategories(availableDynamicsCategories.map(c => c.name))}
                className="text-blue-600 hover:underline font-semibold"
              >
                Выбрать все
              </button>
              <button
                type="button"
                onClick={() => setSelectedDynamicsCategories([])}
                className="text-slate-500 hover:text-rose-600 hover:underline font-medium"
              >
                Сбросить
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {availableDynamicsCategories.map((cat, idx) => {
              const isSelected = selectedDynamicsCategories.includes(cat.name);
              const lineColor = cat.color || COLOR_PALETTE[idx % COLOR_PALETTE.length];
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => toggleDynamicsCategory(cat.name)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-[#F3F4F6] text-slate-700 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${isSelected ? 'ring-1 ring-white/80' : ''}`}
                    style={{ backgroundColor: lineColor }}
                  />
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ИСТОЧНИКИ ДОХОДА ПО МЕСЯЦАМ (без всплывающего окна) & СТРУКТУРА РАСХОДОВ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-600" />
                Источники дохода по месяцам (накопительный график)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Вклад каждого источника дохода в общий месячный приток средств
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              Источников: {incomeSourceCategories.length}
            </span>
          </div>

          {incomeSourcesMonthlyData.length === 0 || incomeSourceCategories.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 text-xs bg-[#F3F4F6] border border-dashed border-slate-300 rounded-xl">
              За выбранный период доходов нет
            </div>
          ) : (
            <div className="h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={incomeSourcesMonthlyData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef0f3" />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(val) => `${Math.round(val / 1000)}k`} />
                  <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: '12px' }} />
                  {incomeSourceCategories.map((src, idx) => (
                    <Bar
                      key={src.name}
                      dataKey={src.name}
                      name={src.name}
                      stackId="incomeSources"
                      fill={src.color}
                      radius={idx === incomeSourceCategories.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {incomeSourceCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600 tabular-nums">
              {incomeSourceCategories.map(src => (
                <span key={src.name} className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: src.color }} />
                  <span>{src.name}:</span>
                  <strong className="text-slate-900">{src.total.toLocaleString('ru-RU')} ₸</strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Категории расходов: Базовые / Рост / Утечки */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
          <div className="flex justify-between items-center">
            <span className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              Структура расходов
            </span>
            <span className="text-xs font-semibold text-blue-600 tabular-nums">{basicPercent}% базовые</span>
          </div>

          <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden flex">
            <div
              className="bg-blue-600 h-full transition-all duration-500"
              style={{ width: `${basicPercent}%` }}
              title={`Базовые: ${basicPercent}%`}
            />
            <div
              className="bg-emerald-500 h-full transition-all duration-500"
              style={{ width: `${growthPercent}%` }}
              title={`Рост: ${growthPercent}%`}
            />
            <div
              className="bg-rose-500 h-full transition-all duration-500"
              style={{ width: `${leakPercent}%` }}
              title={`Утечки: ${leakPercent}%`}
            />
          </div>

          <div className="space-y-2 text-xs pt-1 tabular-nums">
            <div className="bg-[#F3F4F6] p-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between">
              <span className="text-slate-700 flex items-center gap-1.5 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Базовые обязательства
              </span>
              <span className="font-bold text-slate-900">{basicExpense.toLocaleString('ru-RU')} ₸ ({basicPercent}%)</span>
            </div>
            <div className="bg-[#F3F4F6] p-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between">
              <span className="text-slate-700 flex items-center gap-1.5 font-medium">
                <Rocket className="w-3.5 h-3.5 text-emerald-600" /> Инвестиции в рост
              </span>
              <span className="font-bold text-emerald-600">{growthExpense.toLocaleString('ru-RU')} ₸ ({growthPercent}%)</span>
            </div>
            <div className="bg-[#F3F4F6] p-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between">
              <span className="text-slate-700 flex items-center gap-1.5 font-medium">
                <Flame className="w-3.5 h-3.5 text-rose-600" /> Утечки (лишнее)
              </span>
              <span className="font-bold text-rose-600">{leakExpense.toLocaleString('ru-RU')} ₸ ({leakPercent}%)</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Данные по структуре приведены за выбранный выше период отчета.
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Breakdown Pie Chart */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <PieIcon className="w-5 h-5 text-blue-600" />
            Структура расходов по категориям
          </h3>

          {categoryChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 text-sm bg-[#F3F4F6] border border-dashed border-slate-300 rounded-xl">
              За выбранный период расходов нет
            </div>
          ) : (
            <div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {categoryChartData.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLOR_PALETTE[index % COLOR_PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => [`${val.toLocaleString('ru-RU')} ₸`, 'Сумма']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Legend List */}
              <div className="space-y-1.5 mt-2 max-h-44 overflow-y-auto pr-1 tabular-nums">
                {categoryChartData.map((item, idx) => {
                  const percentage = totalExpense > 0 ? ((item.value / totalExpense) * 100).toFixed(1) : 0;
                  return (
                    <div key={`legend-${item.name}-${idx}`} className="flex items-center justify-between text-xs py-1 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: COLOR_PALETTE[idx % COLOR_PALETTE.length] }}
                        />
                        <span className="font-medium text-slate-800">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-400 font-mono">{percentage}%</span>
                        <span className="font-bold text-slate-900">{item.value.toLocaleString('ru-RU')} ₸</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Monthly Bar Chart */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            Динамика по месяцам (Доходы / Расходы)
          </h3>

          {monthlyChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 text-sm bg-[#F3F4F6] border border-dashed border-slate-300 rounded-xl">
              Нет данных для отображения графика
            </div>
          ) : (
            <div className="h-72 pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef0f3" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip formatter={(val: number) => [`${val.toLocaleString('ru-RU')} ₸`]} />
                  <Legend />
                  <Bar dataKey="income" name="Доходы" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Расходы" fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Export Button Section */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200/90 text-center space-y-3">
        <h3 className="font-bold text-slate-900">Выгрузка отчета</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Скачайте выбранные транзакции с категориями расходов и источниками доходов в формате CSV для сохранения на диске или открытия в Excel и Google Таблицах.
        </p>
        <button
          onClick={exportCSV}
          className="w-full sm:w-auto px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 mx-auto active:scale-95"
        >
          <Download className="w-4 h-4" />
          Скачать подробный отчет (CSV)
        </button>
      </div>
    </div>
  );
};
