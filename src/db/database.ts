import Dexie, { type Table } from 'dexie';
import type { 
  Transaction, 
  Category, 
  PaymentMethod, 
  BudgetItem, 
  BudgetReallocation,
  PassiveIncomeSource,
  CurrencyRate,
  FreedomSettings,
  UtilityProperty,
  UtilityPaymentType,
  UtilityRecord
} from '../types';

/**
 * ========================================================================================
 * ЛОКАЛЬНАЯ БАЗА ДАННЫХ (LOCAL-FIRST НА INDEXEDDB С ИСПОЛЬЗОВАНИЕМ DEXIE.JS)
 * ========================================================================================
 * 
 * ПОЧЕМУ ЭТО НАДЕЖНО ПРИ ДЕПЛОЕ НА VERCEL:
 * 1. IndexedDB привязана к домену (Origin) в браузере пользователя, а не к версии кода.
 * 2. При обновлении приложения на Vercel (новый деплой фронтенда) данные в IndexedDB
 *    остаются нетронутыми в браузере клиента.
 * 3. Версионирование Dexie (.version(N).stores({...})) автоматически и плавно накатывает
 *    изменения схемы без удаления существующих записей пользователей.
 * 4. Данные на 100% приватны и никогда не передаются на сторонние серверы.
 */

export interface BackupDataSchema {
  app: string;
  version: number;
  exportDate: string;
  expenses: Transaction[];
  categories: Category[];
  methods: PaymentMethod[];
  budgets: BudgetItem[];
  reallocations: BudgetReallocation[];
  freedomSources?: PassiveIncomeSource[];
  freedomCurrencies?: CurrencyRate[];
  freedomSettings?: FreedomSettings;
  utilityProperties?: UtilityProperty[];
  utilityPaymentTypes?: UtilityPaymentType[];
  utilityRecords?: UtilityRecord[];
}

export class FinanceDatabase extends Dexie {
  expenses!: Table<Transaction, number>;
  categories!: Table<Category, number>;
  methods!: Table<PaymentMethod, number>;
  budgets!: Table<BudgetItem, number>;
  reallocations!: Table<BudgetReallocation, number>;
  freedomSources!: Table<PassiveIncomeSource, number>;
  freedomCurrencies!: Table<CurrencyRate, number>;
  freedomSettings!: Table<FreedomSettings, number>;
  utilityProperties!: Table<UtilityProperty, number>;
  utilityPaymentTypes!: Table<UtilityPaymentType, number>;
  utilityRecords!: Table<UtilityRecord, number>;

  constructor() {
    super('FinanceDB');

    // Версия 1 (базовая)
    this.version(1).stores({
      expenses: '++id, amount, category, method, date, type',
      categories: '++id, name, type',
      methods: '++id, name'
    });

    // Версия 2 (расширенные признаки расходов)
    this.version(2).stores({
      expenses: '++id, amount, category, method, date, type, necessity, frequency, planning, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name'
    });

    // Версия 3 (модуль бюджетирования и перераспределения)
    this.version(3).stores({
      expenses: '++id, amount, category, method, date, type, necessity, frequency, planning, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date'
    }).upgrade(async (tx) => {
      // Миграция при переходе на v3: гарантируем корректные типы и поля
      const expensesTable = tx.table('expenses');
      await expensesTable.toCollection().modify((expense: any) => {
        if (expense.type === 'expense') {
          if (!expense.necessity) expense.necessity = 'mandatory';
          if (!expense.frequency) expense.frequency = 'regular';
          if (!expense.planning) expense.planning = 'planned';
        } else if (expense.type === 'income') {
          if (!expense.incomeFrequency) expense.incomeFrequency = 'regular';
        }
      });
    });

    // Версия 4 (актуальная версия схемы)
    this.version(4).stores({
      expenses: '++id, amount, category, method, date, type, necessity, frequency, planning, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date'
    });

    // Версия 5 (Модуль «Финансовая Свобода»)
    this.version(5).stores({
      expenses: '++id, amount, category, method, date, type, necessity, frequency, planning, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date',
      freedomSources: '++id, name, currency, incomeType',
      freedomCurrencies: '++id, code',
      freedomSettings: '++id'
    });

    // Версия 6 (Новые признаки расходов: Базовые обязательства / Инвестиции в рост / Утечки + Бюджетное распределение)
    this.version(6).stores({
      expenses: '++id, amount, category, method, date, type, expenseRole, budgetDestination, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date',
      freedomSources: '++id, name, currency, incomeType',
      freedomCurrencies: '++id, code',
      freedomSettings: '++id'
    }).upgrade(async (tx) => {
      const expensesTable = tx.table('expenses');
      await expensesTable.toCollection().modify((expense: any) => {
        if (expense.type === 'expense') {
          // Миграция существующих данных: обязательные -> базовые обязательства, необязательные -> утечки
          if (!expense.expenseRole) {
            if (expense.necessity === 'mandatory') {
              expense.expenseRole = 'basic';
            } else if (expense.necessity === 'optional') {
              expense.expenseRole = 'leak';
            } else {
              expense.expenseRole = 'basic';
            }
          }
          if (!expense.budgetDestination) {
            expense.budgetDestination = 'monthly';
          }
          // Удаляем старые признаки
          delete expense.necessity;
          delete expense.frequency;
          delete expense.planning;
        }
      });
    });

    // Версия 7 (Модуль учета и контроля коммунальных расходов по объектам недвижимости и видам платежей)
    this.version(7).stores({
      expenses: '++id, amount, category, method, date, type, expenseRole, budgetDestination, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date',
      freedomSources: '++id, name, currency, incomeType',
      freedomCurrencies: '++id, code',
      freedomSettings: '++id',
      utilityProperties: '++id, name',
      utilityPaymentTypes: '++id, name, hasMeter',
      utilityRecords: '++id, propertyId, paymentTypeId, period, date, isPaid, [propertyId+paymentTypeId]'
    });

    // Версия 8 (Трехуровневый тариф для электричества: до 400, 400–750, более 750 кВт·ч)
    this.version(8).stores({
      expenses: '++id, amount, category, method, date, type, expenseRole, budgetDestination, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date',
      freedomSources: '++id, name, currency, incomeType',
      freedomCurrencies: '++id, code',
      freedomSettings: '++id',
      utilityProperties: '++id, name',
      utilityPaymentTypes: '++id, name, hasMeter',
      utilityRecords: '++id, propertyId, paymentTypeId, period, date, isPaid, [propertyId+paymentTypeId]'
    }).upgrade(async (tx) => {
      const paymentTypesTable = tx.table('utilityPaymentTypes');
      await paymentTypesTable.toCollection().modify((pt: any) => {
        const lower = (pt.name || '').toLowerCase();
        if (!pt.tariffMode && (lower.includes('электр') || lower.includes('свет'))) {
          const base = Number(pt.currentTariff) || 25;
          pt.tariffMode = 'tiered';
          pt.tierConfig = {
            tier1Limit: 400,
            tier2Limit: 750,
            tier1Rate: base,
            tier2Rate: Math.round(base * 1.28 * 100) / 100,
            tier3Rate: Math.round(base * 1.6 * 100) / 100
          };
        } else if (!pt.tariffMode) {
          pt.tariffMode = 'flat';
        }
      });
    });

    // Версия 9 (Тарификация по количеству людей для мусора и электричества + учет долга за прошлые месяцы)
    this.version(9).stores({
      expenses: '++id, amount, category, method, date, type, expenseRole, budgetDestination, incomeFrequency',
      categories: '++id, name, type',
      methods: '++id, name',
      budgets: '++id, period, category, type, [period+category]',
      reallocations: '++id, period, date',
      freedomSources: '++id, name, currency, incomeType',
      freedomCurrencies: '++id, code',
      freedomSettings: '++id',
      utilityProperties: '++id, name',
      utilityPaymentTypes: '++id, name, hasMeter',
      utilityRecords: '++id, propertyId, paymentTypeId, period, date, isPaid, [propertyId+paymentTypeId]'
    }).upgrade(async (tx) => {
      const propsTable = tx.table('utilityProperties');
      await propsTable.toCollection().modify((prop: any) => {
        if (typeof prop.residentsCount !== 'number' || prop.residentsCount < 1) {
          prop.residentsCount = 1;
        }
      });

      const paymentTypesTable = tx.table('utilityPaymentTypes');
      await paymentTypesTable.toCollection().modify((pt: any) => {
        const lower = (pt.name || '').toLowerCase();
        if (pt.perPerson === undefined) {
          if (lower.includes('мусор') || lower.includes('электр') || lower.includes('свет')) {
            pt.perPerson = true;
            if (lower.includes('мусор') && (!pt.unit || pt.unit === 'мес')) {
              pt.unit = 'чел.';
            }
          } else {
            pt.perPerson = false;
          }
        }
      });

      const recordsTable = tx.table('utilityRecords');
      await recordsTable.toCollection().modify((rec: any) => {
        if (!rec.recordType) {
          rec.recordType = 'regular';
        }
      });
    });
  }
}

// Экземпляр синглтона базы данных
export const db = new FinanceDatabase();

let seedPromise: Promise<void> | null = null;

/**
 * Первоначальное заполнение базовыми категориями с защитой от гонки потоков
 * и автоматической очисткой возможных дубликатов в существующих базах.
 */
export async function seedInitialData(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const catCount = await db.categories.count();
      if (catCount === 0) {
        await db.categories.bulkAdd([
          { name: 'Продукты', type: 'expense', color: '#ef4444', icon: 'ShoppingCart' },
          { name: 'Транспорт', type: 'expense', color: '#3b82f6', icon: 'Car' },
          { name: 'Жилье и КУ', type: 'expense', color: '#10b981', icon: 'Home' },
          { name: 'Развлечения', type: 'expense', color: '#8b5cf6', icon: 'Film' },
          { name: 'Здоровье', type: 'expense', color: '#ec4899', icon: 'HeartPulse' },
          { name: 'Кафе и Рестораны', type: 'expense', color: '#f59e0b', icon: 'Utensils' },
          { name: 'Одежда', type: 'expense', color: '#06b6d4', icon: 'ShoppingBag' },
          { name: 'Зарплата', type: 'income', color: '#10b981', icon: 'Wallet' },
          { name: 'Фриланс', type: 'income', color: '#6366f1', icon: 'Laptop' },
          { name: 'Инвестиции', type: 'income', color: '#84cc16', icon: 'TrendingUp' },
        ]);
      } else {
        // Автоматическая очистка дубликатов категорий по названию и типу
        const allCats = await db.categories.toArray();
        const seenCatKeys = new Set<string>();
        const dupCatIds: number[] = [];
        for (const cat of allCats) {
          const key = `${cat.type || 'expense'}-${(cat.name || '').trim().toLowerCase()}`;
          if (seenCatKeys.has(key)) {
            if (cat.id) dupCatIds.push(cat.id);
          } else {
            seenCatKeys.add(key);
          }
        }
        if (dupCatIds.length > 0) {
          await db.categories.bulkDelete(dupCatIds);
        }
      }

      const methodCount = await db.methods.count();
      if (methodCount === 0) {
        await db.methods.bulkAdd([
          { name: 'Карта' },
          { name: 'Наличные' },
          { name: 'СБП / Перевод' },
          { name: 'Сберегательный счет' }
        ]);
      } else {
        // Автоматическая очистка дубликатов способов оплаты
        const allMethods = await db.methods.toArray();
        const seenMethodNames = new Set<string>();
        const dupMethodIds: number[] = [];
        for (const m of allMethods) {
          const key = (m.name || '').trim().toLowerCase();
          if (seenMethodNames.has(key)) {
            if (m.id) dupMethodIds.push(m.id);
          } else {
            seenMethodNames.add(key);
          }
        }
        if (dupMethodIds.length > 0) {
          await db.methods.bulkDelete(dupMethodIds);
        }
      }

      // Инициализация валютных курсов по умолчанию
      const currencyCount = await db.freedomCurrencies.count();
      if (currencyCount === 0) {
        await db.freedomCurrencies.bulkAdd([
          { code: 'USD', name: 'Доллар США ($)', rate: 500, updatedAt: new Date().toISOString() },
          { code: 'EUR', name: 'Евро (€)', rate: 540, updatedAt: new Date().toISOString() },
          { code: 'RUB', name: 'Российский рубль (₽)', rate: 5.5, updatedAt: new Date().toISOString() },
          { code: 'CNY', name: 'Китайский юань (¥)', rate: 70, updatedAt: new Date().toISOString() }
        ]);
      }

      // Инициализация настроек модуля «Свобода» по умолчанию
      const settingsCount = await db.freedomSettings.count();
      if (settingsCount === 0) {
        await db.freedomSettings.add({
          inflation: 8.5,
          expensePeriod: 3,
          useInflation: true,
          excludeIncomplete: true
        });
      }

      // Инициализация справочников модуля «ЖКХ / Коммунальные расходы» (однократно)
      const utilitiesSeeded = typeof window !== 'undefined' && localStorage.getItem('utilities_seeded_v1') === '1';
      if (!utilitiesSeeded) {
        const [propCount, payTypeCount, recCount] = await Promise.all([
          db.utilityProperties.count(),
          db.utilityPaymentTypes.count(),
          db.utilityRecords.count()
        ]);

        if (propCount === 0 && recCount === 0) {
          await db.utilityProperties.add({
            name: 'Квартира',
            address: 'Основное жилье',
            residentsCount: 1,
            createdAt: new Date().toISOString()
          });
        }

        if (payTypeCount === 0 && recCount === 0) {
          const nowIso = new Date().toISOString();
          await db.utilityPaymentTypes.bulkAdd([
            {
              name: 'Электричество',
              hasMeter: true,
              unit: 'кВт·ч',
              currentTariff: 25,
              perPerson: true,
              tariffMode: 'tiered',
              tierConfig: {
                tier1Limit: 400,
                tier2Limit: 750,
                tier1Rate: 25,
                tier2Rate: 32,
                tier3Rate: 40
              },
              color: '#f59e0b',
              createdAt: nowIso
            },
            { name: 'Холодная вода', hasMeter: true, unit: 'м³', currentTariff: 120, perPerson: false, tariffMode: 'flat', color: '#0ea5e9', createdAt: nowIso },
            { name: 'Горячая вода', hasMeter: true, unit: 'м³', currentTariff: 450, perPerson: false, tariffMode: 'flat', color: '#ef4444', createdAt: nowIso },
            { name: 'Отопление', hasMeter: false, unit: 'мес', currentTariff: 5500, perPerson: false, tariffMode: 'flat', color: '#f97316', createdAt: nowIso },
            { name: 'Вывоз мусора', hasMeter: false, unit: 'чел.', currentTariff: 750, perPerson: true, tariffMode: 'flat', color: '#64748b', createdAt: nowIso },
            { name: 'Газ', hasMeter: true, unit: 'м³', currentTariff: 35, perPerson: false, tariffMode: 'flat', color: '#06b6d4', createdAt: nowIso },
            { name: 'КСК / ОСИ', hasMeter: false, unit: 'мес', currentTariff: 3500, perPerson: false, tariffMode: 'flat', color: '#8b5cf6', createdAt: nowIso },
            { name: 'Интернет и ТВ', hasMeter: false, unit: 'мес', currentTariff: 6500, perPerson: false, tariffMode: 'flat', color: '#3b82f6', createdAt: nowIso }
          ]);
        }

        if (typeof window !== 'undefined') {
          localStorage.setItem('utilities_seeded_v1', '1');
        }
      }
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

/**
 * ЭКСПОРТ ДАННЫХ В ФОРМАТ JSON (Резервная копия)
 * Собирает все таблицы локальной IndexedDB и возвращает JSON-строку.
 */
export async function exportAllDataToJSON(): Promise<string> {
  const [
    expenses, 
    categories, 
    methods, 
    budgets, 
    reallocations,
    freedomSources,
    freedomCurrencies,
    freedomSettingsArray,
    utilityProperties,
    utilityPaymentTypes,
    utilityRecords
  ] = await Promise.all([
    db.expenses.toArray(),
    db.categories.toArray(),
    db.methods.toArray(),
    db.budgets.toArray(),
    db.reallocations.toArray(),
    db.freedomSources.toArray(),
    db.freedomCurrencies.toArray(),
    db.freedomSettings.toArray(),
    db.utilityProperties.toArray(),
    db.utilityPaymentTypes.toArray(),
    db.utilityRecords.toArray()
  ]);

  const backup: BackupDataSchema = {
    app: 'LocalFirstFinance',
    version: 9,
    exportDate: new Date().toISOString(),
    expenses,
    categories,
    methods,
    budgets,
    reallocations,
    freedomSources,
    freedomCurrencies,
    freedomSettings: freedomSettingsArray[0],
    utilityProperties,
    utilityPaymentTypes,
    utilityRecords
  };

  return JSON.stringify(backup, null, 2);
}

/**
 * Скачивание файла резервной копии на устройство пользователя
 */
export async function downloadBackupFile(): Promise<void> {
  const jsonString = await exportAllDataToJSON();
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const today = new Date().toISOString().split('T')[0];
  const link = document.createElement('a');
  link.href = url;
  link.download = `finance_backup_${today}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * ИМПОРТ ДАННЫХ ИЗ JSON С АТОМАРНОЙ ТРАНЗАКЦИЕЙ И ПРОВЕРКОЙ ПОЛЕЙ
 * 
 * @param jsonString Содержимое загруженного .json файла
 * @returns Статистика по импортированным записям
 */
export async function importDataFromJSON(jsonString: string): Promise<{
  expensesCount: number;
  categoriesCount: number;
  methodsCount: number;
  budgetsCount: number;
  reallocationsCount: number;
  freedomSourcesCount: number;
}> {
  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    throw new Error('Файл поврежден или не является валидным JSON.');
  }

  // Базовая проверка структуры
  if (!parsed || (typeof parsed !== 'object')) {
    throw new Error('Некорректная структура файла резервной копии.');
  }

  // Безопасное извлечение и валидация массивов
  const rawExpenses: any[] = Array.isArray(parsed.expenses) ? parsed.expenses : [];
  const rawCategories: any[] = Array.isArray(parsed.categories) ? parsed.categories : [];
  const rawMethods: any[] = Array.isArray(parsed.methods) ? parsed.methods : [];
  const rawBudgets: any[] = Array.isArray(parsed.budgets) ? parsed.budgets : [];
  const rawReallocations: any[] = Array.isArray(parsed.reallocations) ? parsed.reallocations : [];
  const rawFreedomSources: any[] = Array.isArray(parsed.freedomSources) ? parsed.freedomSources : [];
  const rawFreedomCurrencies: any[] = Array.isArray(parsed.freedomCurrencies) ? parsed.freedomCurrencies : [];
  const rawFreedomSettings = parsed.freedomSettings && typeof parsed.freedomSettings === 'object' ? parsed.freedomSettings : null;
  const rawUtilityProperties: any[] = Array.isArray(parsed.utilityProperties) ? parsed.utilityProperties : [];
  const rawUtilityPaymentTypes: any[] = Array.isArray(parsed.utilityPaymentTypes) ? parsed.utilityPaymentTypes : [];
  const rawUtilityRecords: any[] = Array.isArray(parsed.utilityRecords) ? parsed.utilityRecords : [];

  // Нормализация и проверка записей транзакций (защита от сломанных полей и плавный маппинг старых полей)
  const cleanExpenses: Transaction[] = rawExpenses.map(item => {
    let expenseRole: 'basic' | 'growth' | 'leak' | undefined = undefined;
    let budgetDestination: 'monthly' | 'next_year' | 'next_month' | 'reserve' | undefined = undefined;

    if (item.type === 'expense' || !item.type) {
      if (item.expenseRole === 'growth') {
        expenseRole = 'growth';
      } else if (item.expenseRole === 'leak' || item.necessity === 'optional') {
        expenseRole = 'leak';
      } else {
        expenseRole = 'basic';
      }

      if (['monthly', 'next_year', 'next_month', 'reserve'].includes(item.budgetDestination)) {
        budgetDestination = item.budgetDestination;
      } else {
        budgetDestination = 'monthly';
      }
    }

    return {
      id: typeof item.id === 'number' ? item.id : undefined,
      amount: Number(item.amount) || 0,
      category: String(item.category || 'Без категории'),
      method: String(item.method || 'Карта'),
      date: String(item.date || new Date().toISOString().split('T')[0]),
      type: item.type === 'income' ? 'income' : 'expense',
      note: item.note ? String(item.note) : undefined,
      createdAt: item.createdAt ? String(item.createdAt) : undefined,
      expenseRole,
      budgetDestination,
      incomeFrequency: item.incomeFrequency === 'irregular' ? 'irregular' : 'regular',
      receiptImage: item.receiptImage ? String(item.receiptImage) : undefined
    };
  });

  // Нормализация категорий с дедупликацией
  const seenCategoryKeys = new Set<string>();
  const cleanCategories: Category[] = [];
  for (const item of rawCategories) {
    const name = String(item.name || 'Категория').trim();
    const type = item.type === 'income' ? 'income' : 'expense';
    const key = `${type}-${name.toLowerCase()}`;
    if (!seenCategoryKeys.has(key)) {
      seenCategoryKeys.add(key);
      cleanCategories.push({
        id: typeof item.id === 'number' ? item.id : undefined,
        name,
        type,
        color: item.color ? String(item.color) : undefined,
        icon: item.icon ? String(item.icon) : undefined
      });
    }
  }

  // Нормализация способов оплаты с дедупликацией
  const seenMethodNames = new Set<string>();
  const cleanMethods: PaymentMethod[] = [];
  for (const item of rawMethods) {
    const name = String(item.name || 'Оплата').trim();
    const key = name.toLowerCase();
    if (!seenMethodNames.has(key)) {
      seenMethodNames.add(key);
      cleanMethods.push({
        id: typeof item.id === 'number' ? item.id : undefined,
        name
      });
    }
  }

  // Нормализация бюджетов
  const cleanBudgets: BudgetItem[] = rawBudgets.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    period: String(item.period),
    category: String(item.category),
    type: item.type === 'income' ? 'income' : 'expense',
    plannedAmount: Number(item.plannedAmount) || 0,
    carriedOverAmount: Number(item.carriedOverAmount) || 0,
    reallocatedAmount: Number(item.reallocatedAmount) || 0,
    note: item.note ? String(item.note) : undefined
  }));

  // Нормализация перераспределений
  const cleanReallocations: BudgetReallocation[] = rawReallocations.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    period: String(item.period),
    fromCategory: String(item.fromCategory),
    toCategory: String(item.toCategory),
    amount: Number(item.amount) || 0,
    date: String(item.date),
    reason: item.reason ? String(item.reason) : undefined
  }));

  // Нормализация источников пассивного дохода
  const cleanFreedomSources: PassiveIncomeSource[] = rawFreedomSources.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    name: String(item.name || 'Источник дохода'),
    currency: String(item.currency || 'KZT').toUpperCase(),
    marketValue: Number(item.marketValue) || 0,
    incomeType: item.incomeType === 'ABSOLUTE' ? 'ABSOLUTE' : 'PERCENT',
    incomePercent: typeof item.incomePercent === 'number' ? item.incomePercent : undefined,
    incomeAbsolute: typeof item.incomeAbsolute === 'number' ? item.incomeAbsolute : undefined,
    expectedReturn: Number(item.expectedReturn) || 10,
    createdAt: item.createdAt ? String(item.createdAt) : undefined,
    updatedAt: item.updatedAt ? String(item.updatedAt) : undefined
  }));

  // Нормализация валют
  const cleanFreedomCurrencies: CurrencyRate[] = rawFreedomCurrencies.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    code: String(item.code || 'USD').toUpperCase(),
    name: item.name ? String(item.name) : undefined,
    rate: Number(item.rate) || 1,
    updatedAt: item.updatedAt ? String(item.updatedAt) : undefined
  }));

  // Нормализация объектов недвижимости ЖКХ
  const cleanUtilityProperties: UtilityProperty[] = rawUtilityProperties.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    name: String(item.name || 'Объект'),
    address: item.address ? String(item.address) : undefined,
    areaSqm: typeof item.areaSqm === 'number' ? item.areaSqm : undefined,
    residentsCount: typeof item.residentsCount === 'number' && item.residentsCount >= 1 ? item.residentsCount : 1,
    createdAt: item.createdAt ? String(item.createdAt) : undefined
  }));

  // Нормализация видов платежей ЖКХ
  const cleanUtilityPaymentTypes: UtilityPaymentType[] = rawUtilityPaymentTypes.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    name: String(item.name || 'Платеж'),
    hasMeter: Boolean(item.hasMeter),
    unit: String(item.unit || 'мес'),
    currentTariff: Number(item.currentTariff) || 0,
    perPerson: Boolean(item.perPerson),
    tariffMode: item.tariffMode === 'tiered' ? 'tiered' : 'flat',
    tierConfig: item.tierConfig && typeof item.tierConfig === 'object'
      ? {
          tier1Limit: Number(item.tierConfig.tier1Limit) || 400,
          tier2Limit: Number(item.tierConfig.tier2Limit) || 750,
          tier1Rate: Number(item.tierConfig.tier1Rate) || 0,
          tier2Rate: Number(item.tierConfig.tier2Rate) || 0,
          tier3Rate: Number(item.tierConfig.tier3Rate) || 0
        }
      : undefined,
    color: String(item.color || '#3b82f6'),
    createdAt: item.createdAt ? String(item.createdAt) : undefined
  }));

  // Нормализация записей показаний и платежей ЖКХ
  const cleanUtilityRecords: UtilityRecord[] = rawUtilityRecords.map(item => ({
    id: typeof item.id === 'number' ? item.id : undefined,
    propertyId: Number(item.propertyId) || 0,
    paymentTypeId: Number(item.paymentTypeId) || 0,
    period: String(item.period || new Date().toISOString().slice(0, 7)),
    date: String(item.date || new Date().toISOString().split('T')[0]),
    recordType: item.recordType === 'debt' ? 'debt' : 'regular',
    hasMeter: Boolean(item.hasMeter),
    residentsCount: typeof item.residentsCount === 'number' ? item.residentsCount : undefined,
    previousReading: typeof item.previousReading === 'number' ? item.previousReading : undefined,
    currentReading: typeof item.currentReading === 'number' ? item.currentReading : undefined,
    consumption: typeof item.consumption === 'number' ? item.consumption : undefined,
    tariff: Number(item.tariff) || 0,
    tariffMode: item.tariffMode === 'tiered' ? 'tiered' : 'flat',
    tierBreakdown: item.tierBreakdown && typeof item.tierBreakdown === 'object' ? item.tierBreakdown : undefined,
    amount: Number(item.amount) || 0,
    isPaid: Boolean(item.isPaid),
    note: item.note ? String(item.note) : undefined,
    createdAt: item.createdAt ? String(item.createdAt) : undefined
  }));

  // АТОМАРНАЯ ТРАНЗАКЦИЯ: очищаем и перезаписываем все таблицы за один проход
  await db.transaction('rw', [
    db.expenses, 
    db.categories, 
    db.methods, 
    db.budgets, 
    db.reallocations,
    db.freedomSources,
    db.freedomCurrencies,
    db.freedomSettings,
    db.utilityProperties,
    db.utilityPaymentTypes,
    db.utilityRecords
  ], async () => {
    await db.expenses.clear();
    await db.categories.clear();
    await db.methods.clear();
    await db.budgets.clear();
    await db.reallocations.clear();
    await db.freedomSources.clear();
    await db.freedomCurrencies.clear();
    await db.freedomSettings.clear();
    await db.utilityProperties.clear();
    await db.utilityPaymentTypes.clear();
    await db.utilityRecords.clear();

    if (cleanExpenses.length > 0) await db.expenses.bulkAdd(cleanExpenses);
    if (cleanCategories.length > 0) await db.categories.bulkAdd(cleanCategories);
    if (cleanMethods.length > 0) await db.methods.bulkAdd(cleanMethods);
    if (cleanBudgets.length > 0) await db.budgets.bulkAdd(cleanBudgets);
    if (cleanReallocations.length > 0) await db.reallocations.bulkAdd(cleanReallocations);
    if (cleanFreedomSources.length > 0) await db.freedomSources.bulkAdd(cleanFreedomSources);
    if (cleanUtilityProperties.length > 0) await db.utilityProperties.bulkAdd(cleanUtilityProperties);
    if (cleanUtilityPaymentTypes.length > 0) await db.utilityPaymentTypes.bulkAdd(cleanUtilityPaymentTypes);
    if (cleanUtilityRecords.length > 0) await db.utilityRecords.bulkAdd(cleanUtilityRecords);
    
    if (cleanFreedomCurrencies.length > 0) {
      await db.freedomCurrencies.bulkAdd(cleanFreedomCurrencies);
    } else {
      await db.freedomCurrencies.bulkAdd([
        { code: 'USD', name: 'Доллар США ($)', rate: 500, updatedAt: new Date().toISOString() },
        { code: 'EUR', name: 'Евро (€)', rate: 540, updatedAt: new Date().toISOString() },
        { code: 'RUB', name: 'Российский рубль (₽)', rate: 5.5, updatedAt: new Date().toISOString() },
        { code: 'CNY', name: 'Китайский юань (¥)', rate: 70, updatedAt: new Date().toISOString() }
      ]);
    }

    if (rawFreedomSettings) {
      await db.freedomSettings.add({
        inflation: Number(rawFreedomSettings.inflation) || 8.5,
        expensePeriod: Number(rawFreedomSettings.expensePeriod) || 3,
        useInflation: rawFreedomSettings.useInflation !== false,
        excludeIncomplete: rawFreedomSettings.excludeIncomplete !== false,
        expectedPortfolioReturn: Number(rawFreedomSettings.expectedPortfolioReturn) || 10,
        trinitySWR: Number(rawFreedomSettings.trinitySWR) || 4.0,
        calculationMethod: rawFreedomSettings.calculationMethod || 'PORTFOLIO_YIELD'
      });
    } else {
      await db.freedomSettings.add({
        inflation: 8.5,
        expensePeriod: 3,
        useInflation: true,
        excludeIncomplete: true,
        expectedPortfolioReturn: 10,
        trinitySWR: 4.0,
        calculationMethod: 'PORTFOLIO_YIELD'
      });
    }
  });

  if (typeof window !== 'undefined' && (cleanUtilityProperties.length > 0 || cleanUtilityPaymentTypes.length > 0)) {
    localStorage.setItem('utilities_seeded_v1', '1');
  }

  return {
    expensesCount: cleanExpenses.length,
    categoriesCount: cleanCategories.length,
    methodsCount: cleanMethods.length,
    budgetsCount: cleanBudgets.length,
    reallocationsCount: cleanReallocations.length,
    freedomSourcesCount: cleanFreedomSources.length
  };
}

/**
 * СБРОС БАЗЫ ДАННЫХ ДО НАЧАЛЬНОГО СОСТОЯНИЯ
 */
export async function resetDatabaseToDefault(): Promise<void> {
  await db.transaction('rw', [
    db.expenses, 
    db.categories, 
    db.methods, 
    db.budgets, 
    db.reallocations,
    db.freedomSources,
    db.freedomCurrencies,
    db.freedomSettings,
    db.utilityProperties,
    db.utilityPaymentTypes,
    db.utilityRecords
  ], async () => {
    await db.expenses.clear();
    await db.categories.clear();
    await db.methods.clear();
    await db.budgets.clear();
    await db.reallocations.clear();
    await db.freedomSources.clear();
    await db.freedomCurrencies.clear();
    await db.freedomSettings.clear();
    await db.utilityProperties.clear();
    await db.utilityPaymentTypes.clear();
    await db.utilityRecords.clear();
  });

  if (typeof window !== 'undefined') {
    localStorage.removeItem('utilities_seeded_v1');
  }

  // Заново наполняем базовыми справочниками
  await seedInitialData();
}
