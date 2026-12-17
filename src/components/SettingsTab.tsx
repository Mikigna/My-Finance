import React, { useState, useEffect } from 'react';
import { 
  db, 
  downloadBackupFile, 
  importDataFromJSON, 
  resetDatabaseToDefault 
} from '../db/database';
import type { Category, PaymentMethod } from '../types';
import { 
  FolderPlus, 
  Trash2, 
  CreditCard, 
  Download, 
  Upload, 
  Tag, 
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  HardDrive,
  RefreshCw,
  FileJson,
  Smartphone
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export const SettingsTab: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);

  // Category Inputs
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'expense' | 'income'>('expense');

  // Method Input
  const [newMethodName, setNewMethodName] = useState('');

  // Status message / toast
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<number | null>(null);
  const [confirmDeleteMethodId, setConfirmDeleteMethodId] = useState<number | null>(null);
  const [confirmResetDb, setConfirmResetDb] = useState(false);
  const [pendingImportFile, setPendingImportFile] = useState<{ name: string; content: string } | null>(null);

  const loadData = async () => {
    const cats = await db.categories.toArray();
    const meths = await db.methods.toArray();
    setCategories(cats);
    setMethods(meths);
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 4000);
  };

  // Add Category
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;

    const exists = categories.some(
      c => c.name.trim().toLowerCase() === trimmed.toLowerCase() && c.type === newCatType
    );
    if (exists) {
      showToast(`Категория "${trimmed}" уже существует`, 'error');
      return;
    }

    await db.categories.add({
      name: trimmed,
      type: newCatType
    });

    setNewCatName('');
    showToast(`Категория "${trimmed}" успешно добавлена`);
    loadData();
  };

  // Delete Category
  const handleDeleteCategory = async (id?: number, name?: string) => {
    if (!id) return;
    await db.categories.delete(id);
    setConfirmDeleteCatId(null);
    showToast(`Категория "${name}" удалена`);
    loadData();
  };

  // Add Payment Method
  const handleAddMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMethodName.trim();
    if (!trimmed) return;

    const exists = methods.some(
      m => m.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      showToast(`Способ оплаты "${trimmed}" уже существует`, 'error');
      return;
    }

    await db.methods.add({ name: trimmed });
    setNewMethodName('');
    showToast(`Способ оплаты "${trimmed}" добавлен`);
    loadData();
  };

  // Delete Method
  const handleDeleteMethod = async (id?: number, name?: string) => {
    if (!id) return;
    await db.methods.delete(id);
    setConfirmDeleteMethodId(null);
    showToast(`Способ оплаты "${name}" удален`);
    loadData();
  };

  // Резервная копия: Экспорт в JSON
  const handleExport = async () => {
    try {
      setIsProcessing(true);
      await downloadBackupFile();
      showToast('Резервная копия (.json) успешно сохранена на ваше устройство!');
    } catch (err: any) {
      showToast(err?.message || 'Ошибка при экспорте данных', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Восстановление из JSON
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    const reader = new FileReader();

    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        setPendingImportFile({ name: file.name, content });
      } catch (err: any) {
        showToast(err?.message || 'Ошибка при чтении файла', 'error');
      } finally {
        setIsProcessing(false);
        e.target.value = '';
      }
    };

    reader.onerror = () => {
      showToast('Не удалось прочитать выбранный файл', 'error');
      setIsProcessing(false);
      e.target.value = '';
    };

    reader.readAsText(file);
  };

  const confirmImportFile = async () => {
    if (!pendingImportFile) return;
    setIsProcessing(true);
    try {
      const stats = await importDataFromJSON(pendingImportFile.content);
      setPendingImportFile(null);
      showToast(
        `Данные успешно восстановлены! Загружено: ${stats.expensesCount} операций, ${stats.categoriesCount} категорий, ${stats.budgetsCount} бюджетов.`
      );
      loadData();
    } catch (err: any) {
      showToast(err?.message || 'Ошибка при восстановлении файла', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Сброс базы данных
  const handleReset = async () => {
    setIsProcessing(true);
    try {
      await resetDatabaseToDefault();
      setConfirmResetDb(false);
      showToast('База данных успешно сброшена до стандартных значений');
      loadData();
    } catch (err: any) {
      showToast('Ошибка при сбросе данных', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* PWA Mobile Install Banner */}
      <PWAInstallButton variant="card" />

      {/* Toast Alert */}
      {message && (
        <div 
          className={`p-3.5 rounded-xl text-sm font-medium flex items-center gap-2.5 transition-all shadow-sm ${
            message.type === 'success' 
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Local-First Architecture Badge */}
      <div className="bg-[#2B333E] text-white p-5 rounded-2xl shadow-sm border border-slate-700/60 space-y-2">
        <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="w-4 h-4" />
          100% Local-First Архитектура
        </div>
        <h3 className="text-base font-bold text-white">Ваши данные хранятся только на вашем устройстве</h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          Все операции, бюджеты и категории сохраняются в изолированной локальной базе данных браузера (IndexedDB).
          При развертывании новых версий интерфейса на Vercel ваши данные не удаляются и остаются в сохранности.
        </p>
      </div>

      {/* Backup & Data Management */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-blue-600" />
            Резервное копирование и перенос данных
          </h2>
          <span className="text-xs text-gray-400 font-medium hidden sm:inline">JSON Резервная копия</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Export Box */}
          <div className="p-4 border border-slate-200/80 rounded-xl bg-[#F3F4F6] flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FileJson className="w-4 h-4 text-blue-600" />
                <p className="font-bold text-gray-900 text-sm">Скачать резервную копию</p>
              </div>
              <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                Выгружает все транзакции, статьи бюджета, историю перераспределений и справочники в единый .json файл.
              </p>
            </div>
            <button
              onClick={handleExport}
              disabled={isProcessing}
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-white" />
              Скачать резервную копию (.json)
            </button>
          </div>

          {/* Import Box */}
          <div className="p-4 border border-slate-200/80 rounded-xl bg-[#F3F4F6] flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-emerald-600" />
                <p className="font-bold text-gray-900 text-sm">Восстановить из файла</p>
              </div>
              <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                Загрузите ранее экспортированный файл .json для переноса на новый телефон, планшет или другой браузер.
              </p>
            </div>
            <label className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-semibold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs">
              <Upload className="w-4 h-4 text-white" />
              Восстановить из файла (.json)
              <input 
                type="file" 
                accept=".json,application/json" 
                onChange={handleImport} 
                className="hidden" 
                disabled={isProcessing}
              />
            </label>
          </div>
        </div>

        {pendingImportFile && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-900">
              <p className="font-bold">Подтвердите восстановление из «{pendingImportFile.name}»</p>
              <p className="text-amber-800 mt-0.5">Импорт перезапишет текущие локальные данные в IndexedDB.</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={confirmImportFile}
                disabled={isProcessing}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                Восстановить
              </button>
              <button
                type="button"
                onClick={() => setPendingImportFile(null)}
                disabled={isProcessing}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-amber-900 text-xs font-semibold whitespace-nowrap"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-gray-100 flex flex-wrap justify-between items-center gap-2">
          {confirmResetDb ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-rose-700">Сбросить все операции и бюджеты?</span>
              <button
                type="button"
                onClick={handleReset}
                disabled={isProcessing}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                Да, сбросить
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetDb(false)}
                disabled={isProcessing}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold whitespace-nowrap"
              >
                Отмена
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetDb(true)}
              disabled={isProcessing}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1.5 py-1 disabled:opacity-50"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Сбросить локальную базу данных
            </button>
          )}
          <span className="text-[11px] text-gray-400">IndexedDB: FinanceDB (v4)</span>
        </div>
      </div>

      {/* Categories Section */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <Tag className="w-5 h-5 text-blue-600" />
          Управление Категориями
        </h2>

        {/* Add Form */}
        <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2">
          <select
            value={newCatType}
            onChange={e => setNewCatType(e.target.value as 'expense' | 'income')}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-[#F3F4F6] text-gray-700"
          >
            <option value="expense">Расход</option>
            <option value="income">Доход</option>
          </select>
          <input
            type="text"
            placeholder="Название новой категории..."
            value={newCatName}
            onChange={e => setNewCatName(e.target.value)}
            className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500"
            required
          />
          <button
            type="submit"
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm transition-all flex items-center justify-center gap-1 shadow-sm"
          >
            <FolderPlus className="w-4 h-4" /> Добавить
          </button>
        </form>

        {/* Categories List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <div>
            <p className="text-xs font-bold text-rose-600 uppercase mb-2">Категории расходов</p>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {categories
                .filter(c => c.type === 'expense' || !c.type)
                .map(c => (
                  <div
                    key={c.id}
                    className="flex justify-between items-center gap-2 p-2.5 bg-[#F3F4F6] rounded-xl border border-slate-200/70 text-sm font-medium"
                  >
                    <span className="text-gray-800 truncate">{c.name}</span>
                    {confirmDeleteCatId === c.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(c.id, c.name)}
                          className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Удалить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCatId(null)}
                          className="px-2 py-0.5 rounded-md bg-gray-200 text-gray-700 text-xs font-semibold whitespace-nowrap"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => c.id && setConfirmDeleteCatId(c.id)}
                        className="p-1 text-gray-400 hover:text-rose-600 transition-colors shrink-0"
                        title="Удалить категорию"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-emerald-600 uppercase mb-2">Категории доходов</p>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {categories
                .filter(c => c.type === 'income')
                .map(c => (
                  <div
                    key={c.id}
                    className="flex justify-between items-center gap-2 p-2.5 bg-[#F3F4F6] rounded-xl border border-slate-200/70 text-sm font-medium"
                  >
                    <span className="text-gray-800 truncate">{c.name}</span>
                    {confirmDeleteCatId === c.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(c.id, c.name)}
                          className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Удалить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCatId(null)}
                          className="px-2 py-0.5 rounded-md bg-gray-200 text-gray-700 text-xs font-semibold whitespace-nowrap"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => c.id && setConfirmDeleteCatId(c.id)}
                        className="p-1 text-gray-400 hover:text-rose-600 transition-colors shrink-0"
                        title="Удалить категорию"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Payment Methods Section */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200/90 space-y-4">
        <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-blue-600" />
          Виды платежей
        </h2>

        <form onSubmit={handleAddMethod} className="flex gap-2">
          <input
            type="text"
            placeholder="Новый способ оплаты (напр., Карта Kaspi Gold)..."
            value={newMethodName}
            onChange={e => setNewMethodName(e.target.value)}
            className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500"
            required
          />
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-all flex items-center gap-1 shadow-sm"
          >
            Добавить
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {methods.map(m => (
            <div
              key={m.id}
              className="flex justify-between items-center gap-2 p-2.5 bg-[#F3F4F6] rounded-xl border border-slate-200/70 text-sm font-medium"
            >
              <span className="text-gray-800 truncate">{m.name}</span>
              {confirmDeleteMethodId === m.id ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDeleteMethod(m.id, m.name)}
                    className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Удалить
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMethodId(null)}
                    className="px-2 py-0.5 rounded-md bg-gray-200 text-gray-700 text-xs font-semibold whitespace-nowrap"
                  >
                    Отмена
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => m.id && setConfirmDeleteMethodId(m.id)}
                  className="p-1 text-gray-400 hover:text-rose-600 transition-colors shrink-0"
                  title="Удалить способ оплаты"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
