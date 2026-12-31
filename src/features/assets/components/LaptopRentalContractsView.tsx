import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileSignature, Pencil, Plus, Search, X } from 'lucide-react';
import { Laptop, LaptopRentalContract, LaptopRentalModelRate, LaptopRentalPriceOverride } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { isValidDateOnly } from '../../../lib/date-utils';

type ContractTerms = Pick<LaptopRentalContract, 'monthlyRentalCost' | 'rentalStartDate' | 'rentalEndDate'>;
type ContractPayload = ContractTerms & {
  modelRates: LaptopRentalModelRate[];
  laptopPriceOverrides: LaptopRentalPriceOverride[];
};
type ContractUpdatePayload = ContractPayload & {
  addLaptopIds: string[];
  removeLaptopIds: string[];
};
type ContractForm = ContractTerms & {
  contractNo: string;
  laptopIds: string[];
  initialContractLaptopIds: string[];
  modelRates: LaptopRentalModelRate[];
  selectedModelKeys: string[];
  laptopPriceOverrides: Record<string, string>;
  selectedLaptopOverrideIds: string[];
  modelRatesEnabled: boolean;
  laptopOverridesEnabled: boolean;
};

interface Props {
  contracts: LaptopRentalContract[];
  laptops: Laptop[];
  canEdit: boolean;
  onCreate: (data: ContractPayload & { contractNo: string; laptopIds: string[] }) => Promise<void>;
  onUpdate: (id: string, data: ContractUpdatePayload) => Promise<void>;
}

function dateInputValue(value?: string) {
  return value ? String(value).slice(0, 10) : '';
}

function rentalModelKey(model: string) {
  return model.trim().replace(/\s+/g, ' ').toLowerCase();
}

function localDateValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultTerm() {
  const start = new Date();
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  end.setDate(end.getDate() - 1);
  return {
    rentalStartDate: localDateValue(start),
    rentalEndDate: localDateValue(end)
  };
}

function formatDate(value: string, language: 'vi' | 'en') {
  const date = dateInputValue(value);
  if (!date) return '--';
  return new Date(`${date}T00:00:00`).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-US');
}

export const LaptopRentalContractsView: React.FC<Props> = ({
  contracts,
  laptops,
  canEdit,
  onCreate,
  onUpdate
}) => {
  const { t, language } = useLanguage();
  const [form, setForm] = useState<ContractForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [laptopSearch, setLaptopSearch] = useState('');
  const [pricingSearch, setPricingSearch] = useState('');
  const [currentContractFilter, setCurrentContractFilter] = useState('ALL');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const rentedLaptops = useMemo(
    () => laptops.filter(laptop => laptop.ownershipType === 'RENTED'),
    [laptops]
  );
  const currentContractNos = useMemo(
    () => [...new Set<string>(rentedLaptops
      .map(laptop => laptop.contractNo?.trim())
      .filter((value): value is string => Boolean(value)))]
      .sort((left, right) => left.localeCompare(right)),
    [rentedLaptops]
  );
  const availableLaptops = useMemo(() => {
    const query = laptopSearch.trim().toLowerCase();
    return rentedLaptops.filter(laptop => {
      const contractNo = laptop.contractNo?.trim() || '';
      if (currentContractFilter === 'UNASSIGNED' && (contractNo || laptop.rentalContractId)) return false;
      if (currentContractFilter.startsWith('CONTRACT:') && contractNo !== currentContractFilter.slice('CONTRACT:'.length)) return false;
      return !query || `${laptop.serialNumber} ${laptop.model} ${contractNo}`.toLowerCase().includes(query);
    }).sort((left, right) => left.serialNumber.localeCompare(right.serialNumber));
  }, [rentedLaptops, laptopSearch, currentContractFilter]);
  const membershipLaptops = useMemo(() => {
    if (!editingId || !form) return [];
    const currentIds = new Set(form.initialContractLaptopIds);
    const query = laptopSearch.trim().toLowerCase();
    return rentedLaptops.filter(laptop =>
      (currentIds.has(laptop.id) || !laptop.rentalContractId)
      && (!query || `${laptop.serialNumber} ${laptop.model}`.toLowerCase().includes(query))
    ).sort((left, right) => left.serialNumber.localeCompare(right.serialNumber));
  }, [editingId, form, laptopSearch, rentedLaptops]);
  const filteredContracts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return contracts.filter(contract =>
      !query || `${contract.contractNo} ${contract.laptops.map(laptop => laptop.serialNumber).join(' ')}`.toLowerCase().includes(query)
    );
  }, [contracts, search]);
  const pricingLaptops = useMemo(
    () => form ? laptops.filter(laptop => form.laptopIds.includes(laptop.id)) : [],
    [form, laptops]
  );
  const pricingModels = useMemo(() => {
    const models = new Map<string, string>();
    for (const rate of form?.modelRates || []) {
      const key = rate.model.trim().replace(/\s+/g, ' ').toLowerCase();
      if (key) models.set(key, rate.model.trim().replace(/\s+/g, ' '));
    }
    for (const laptop of pricingLaptops) {
      const model = laptop.model?.trim().replace(/\s+/g, ' ') || '';
      const key = model.toLowerCase();
      if (key && !models.has(key)) models.set(key, model);
    }
    return [...models.values()].sort((left, right) => left.localeCompare(right));
  }, [form?.modelRates, pricingLaptops]);
  const filteredPricingLaptops = useMemo(() => {
    const query = pricingSearch.trim().toLowerCase();
    return pricingLaptops.filter(laptop =>
      !query || `${laptop.serialNumber} ${laptop.model}`.toLowerCase().includes(query)
    ).sort((left, right) => left.serialNumber.localeCompare(right.serialNumber));
  }, [pricingLaptops, pricingSearch]);
  const configuredLaptopOverrides = useMemo(
    () => filteredPricingLaptops.filter(laptop => form?.selectedLaptopOverrideIds.includes(laptop.id)),
    [filteredPricingLaptops, form?.selectedLaptopOverrideIds]
  );
  const laptopOverrideCandidates = useMemo(
    () => pricingSearch.trim()
      ? filteredPricingLaptops.filter(laptop => !form?.selectedLaptopOverrideIds.includes(laptop.id))
      : [],
    [filteredPricingLaptops, form?.selectedLaptopOverrideIds, pricingSearch]
  );

  const openCreate = () => {
    setEditingId(null);
    setError('');
    setLaptopSearch('');
    setPricingSearch('');
    setCurrentContractFilter('ALL');
    setForm({
      contractNo: '',
      monthlyRentalCost: 0,
      ...getDefaultTerm(),
      laptopIds: [],
      initialContractLaptopIds: [],
      modelRates: [],
      selectedModelKeys: [],
      laptopPriceOverrides: {},
      selectedLaptopOverrideIds: [],
      modelRatesEnabled: false,
      laptopOverridesEnabled: false
    });
  };

  const openEdit = (contract: LaptopRentalContract) => {
    setEditingId(contract.id);
    setError('');
    setLaptopSearch('');
    setPricingSearch('');
    setCurrentContractFilter('ALL');
    const initialContractLaptopIds = contract.laptops.map(laptop => laptop.id);
    const modelRates = contract.modelRates || [];
    const selectedLaptopOverrideIds = contract.laptops
      .filter(laptop => {
        if (!laptop.rentalPriceOverride) return false;
        const modelRate = modelRates.find(rate => rentalModelKey(rate.model) === rentalModelKey(laptop.model || ''));
        return !modelRate || Number(laptop.monthlyRentalCost) !== Number(modelRate.monthlyRentalCost);
      })
      .map(laptop => laptop.id);
    setForm({
      contractNo: contract.contractNo,
      monthlyRentalCost: Number(contract.monthlyRentalCost) || 0,
      rentalStartDate: dateInputValue(contract.rentalStartDate),
      rentalEndDate: dateInputValue(contract.rentalEndDate),
      laptopIds: initialContractLaptopIds,
      initialContractLaptopIds,
      modelRates,
      selectedModelKeys: modelRates.map(rate => rentalModelKey(rate.model)),
      laptopPriceOverrides: Object.fromEntries(contract.laptops.map(laptop => [
        laptop.id,
        laptop.rentalPriceOverride ? String(Number(laptop.monthlyRentalCost) || '') : ''
      ])),
      selectedLaptopOverrideIds,
      modelRatesEnabled: Boolean(contract.modelRates?.length),
      laptopOverridesEnabled: selectedLaptopOverrideIds.length > 0
    });
  };

  const closeForm = () => {
    if (saving) return;
    setForm(null);
    setEditingId(null);
    setPricingSearch('');
    setError('');
  };

  const toggleLaptop = (laptopId: string) => {
    setForm(current => {
      if (!current) return current;
      const isSelected = current.laptopIds.includes(laptopId);
      const laptopIds = isSelected
        ? current.laptopIds.filter(id => id !== laptopId)
        : [...current.laptopIds, laptopId];
      if (isSelected) return { ...current, laptopIds };
      const laptop = laptops.find(item => item.id === laptopId);
      if (!laptop?.rentalPriceOverride) return { ...current, laptopIds };
      return {
        ...current,
        laptopIds,
        selectedLaptopOverrideIds: [...new Set([...current.selectedLaptopOverrideIds, laptopId])],
        laptopPriceOverrides: {
          ...current.laptopPriceOverrides,
          [laptopId]: String(Number(laptop.monthlyRentalCost) || '')
        }
      };
    });
  };

  const selectVisibleLaptops = () => {
    setForm(current => {
      if (!current) return current;
      return {
        ...current,
        laptopIds: [...new Set([...current.laptopIds, ...availableLaptops.map(laptop => laptop.id)])]
      };
    });
  };

  const clearLaptopSelection = () => {
    setForm(current => current ? { ...current, laptopIds: [] } : current);
  };

  const setModelRate = (model: string, value: string) => {
    const modelKey = rentalModelKey(model);
    const modelLaptopIds = new Set(pricingLaptops
      .filter(laptop => rentalModelKey(laptop.model || '') === modelKey)
      .map(laptop => laptop.id));
    setForm(current => {
      if (!current) return current;
      const modelRates = current.modelRates.filter(rate =>
        rentalModelKey(rate.model) !== modelKey
      );
      const rate = Number(value);
      if (value.trim()) modelRates.push({ model, monthlyRentalCost: rate });
      if (!value.trim() || !Number.isFinite(rate) || rate <= 0) {
        return { ...current, modelRates };
      }
      const laptopPriceOverrides = { ...current.laptopPriceOverrides };
      const selectedLaptopOverrideIds = current.selectedLaptopOverrideIds.filter(laptopId => {
        if (!modelLaptopIds.has(laptopId)
          || Number(laptopPriceOverrides[laptopId]) !== rate) return true;
        delete laptopPriceOverrides[laptopId];
        return false;
      });
      return {
        ...current,
        modelRates,
        laptopPriceOverrides,
        selectedLaptopOverrideIds,
        laptopOverridesEnabled: selectedLaptopOverrideIds.length > 0
          ? current.laptopOverridesEnabled
          : false
      };
    });
  };

  const toggleModelRate = (model: string, checked: boolean) => {
    const modelKey = model.trim().replace(/\s+/g, ' ').toLowerCase();
    setForm(current => {
      if (!current) return current;
      const selectedModelKeys = checked
        ? [...new Set([...current.selectedModelKeys, modelKey])]
        : current.selectedModelKeys.filter(key => key !== modelKey);
      return {
        ...current,
        selectedModelKeys,
        modelRates: checked
          ? current.modelRates
          : current.modelRates.filter(rate => rate.model.trim().replace(/\s+/g, ' ').toLowerCase() !== modelKey)
      };
    });
  };

  const toggleLaptopPriceOverride = (laptopId: string, checked: boolean) => {
    setForm(current => {
      if (!current) return current;
      const selectedLaptopOverrideIds = checked
        ? [...new Set([...current.selectedLaptopOverrideIds, laptopId])]
        : current.selectedLaptopOverrideIds.filter(id => id !== laptopId);
      const laptopPriceOverrides = { ...current.laptopPriceOverrides };
      if (!checked) delete laptopPriceOverrides[laptopId];
      return { ...current, selectedLaptopOverrideIds, laptopPriceOverrides };
    });
  };

  const useModelRateForAll = (model: string) => {
    const modelKey = model.trim().replace(/\s+/g, ' ').toLowerCase();
    setForm(current => {
      if (!current) return current;
      const laptopPriceOverrides = { ...current.laptopPriceOverrides };
      const selectedLaptopOverrideIds = new Set(current.selectedLaptopOverrideIds);
      for (const laptop of pricingLaptops) {
        if (laptop.model.trim().replace(/\s+/g, ' ').toLowerCase() === modelKey) {
          delete laptopPriceOverrides[laptop.id];
          selectedLaptopOverrideIds.delete(laptop.id);
        }
      }
      return {
        ...current,
        laptopPriceOverrides,
        selectedLaptopOverrideIds: [...selectedLaptopOverrideIds]
      };
    });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setError('');
    if (!isValidDateOnly(form.rentalStartDate)
      || !isValidDateOnly(form.rentalEndDate)
      || form.rentalStartDate > form.rentalEndDate) {
      setError(t('rentalContract.invalidDatesError'));
      return;
    }
    if (!Number.isFinite(Number(form.monthlyRentalCost)) || Number(form.monthlyRentalCost) <= 0) {
      setError(t('rentalContract.costError'));
      return;
    }
    if (!editingId && form.laptopIds.length === 0) {
      setError(t('rentalContract.selectLaptopError'));
      return;
    }
    const modelRates = form.modelRatesEnabled
      ? form.modelRates.filter(rate => Number(rate.monthlyRentalCost) > 0)
      : [];
    if (form.modelRatesEnabled && form.modelRates.some(rate =>
      !Number.isFinite(Number(rate.monthlyRentalCost)) || Number(rate.monthlyRentalCost) <= 0
    )) {
      setError(t('rentalContract.costError'));
      return;
    }
    if (form.modelRatesEnabled && form.selectedModelKeys.some(modelKey => !modelRates.some(rate =>
      rate.model.trim().replace(/\s+/g, ' ').toLowerCase() === modelKey
    ))) {
      setError(t('rentalContract.selectedPriceRequired'));
      return;
    }
    const hasMissingLaptopOverrideRate = form.laptopOverridesEnabled && form.selectedLaptopOverrideIds.some(laptopId => {
      if (!form.laptopIds.includes(laptopId)) return false;
      const value = form.laptopPriceOverrides[laptopId]?.trim() || '';
      return !value || !Number.isFinite(Number(value)) || Number(value) <= 0;
    });
    if (hasMissingLaptopOverrideRate) {
      setError(t('rentalContract.selectedPriceRequired'));
      return;
    }
    const laptopPriceOverrides = form.laptopIds.map(laptopId => {
      const value = form.laptopOverridesEnabled && form.selectedLaptopOverrideIds.includes(laptopId)
        ? form.laptopPriceOverrides[laptopId]?.trim() || ''
        : '';
      return {
        laptopId,
        monthlyRentalCost: value ? Number(value) : null
      };
    });
    if (laptopPriceOverrides.some(override =>
      override.monthlyRentalCost !== null
      && (!Number.isFinite(override.monthlyRentalCost) || override.monthlyRentalCost <= 0)
    )) {
      setError(t('rentalContract.costError'));
      return;
    }
    setSaving(true);
    try {
      const terms = {
        monthlyRentalCost: Number(form.monthlyRentalCost),
        rentalStartDate: form.rentalStartDate,
        rentalEndDate: form.rentalEndDate,
        modelRates,
        laptopPriceOverrides
      };
      if (editingId) {
        const initialIds = new Set(form.initialContractLaptopIds);
        await onUpdate(editingId, {
          ...terms,
          addLaptopIds: form.laptopIds.filter(laptopId => !initialIds.has(laptopId)),
          removeLaptopIds: form.initialContractLaptopIds.filter(laptopId => !form.laptopIds.includes(laptopId))
        });
      } else {
        await onCreate({ ...terms, contractNo: form.contractNo.trim(), laptopIds: form.laptopIds });
      }
      setForm(null);
      setEditingId(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSaving(false);
    }
  };

  const formatCurrency = (value: number) => new Intl.NumberFormat(
    language === 'vi' ? 'vi-VN' : 'en-US',
    { maximumFractionDigits: 0 }
  ).format(value || 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mt-1 text-xs text-slate-500">{t('rentalContract.description')}</p>
        </div>
        {canEdit && (
          <button onClick={openCreate} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700">
            <Plus className="h-4 w-4" /> {t('rentalContract.add')}
          </button>
        )}
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          [t('rentalContract.totalContracts'), contracts.length],
          [t('rentalContract.linkedLaptops'), contracts.reduce((total, contract) => total + contract.laptops.length, 0)],
          [t('rentalContract.unassignedLaptops'), rentedLaptops.filter(laptop => !laptop.rentalContractId).length]
        ].map(([label, count]) => (
          <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">{label}</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{count}</div>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 p-4">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('rentalContract.search')} className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{t('asset.form.contractNo')}</th>
                <th className="px-4 py-3">{t('rentalContract.monthlyCost')}</th>
                <th className="px-4 py-3">{t('rentalContract.term')}</th>
                <th className="px-4 py-3">{t('rentalContract.laptops')}</th>
                <th className="px-4 py-3 text-right">{t('asset.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredContracts.map(contract => (
                <tr key={contract.id} className="align-top hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                    {contract.contractNo}
                    {contract.hasInconsistentLaptopTerms && (
                      <div className="mt-1 flex items-center gap-1 font-sans text-[10px] font-medium text-amber-700">
                        <AlertTriangle className="h-3 w-3" /> {t('rentalContract.inconsistentTerms')}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatCurrency(Number(contract.monthlyRentalCost))} VND / {t('rentalContract.month')}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDate(contract.rentalStartDate, language)} – {formatDate(contract.rentalEndDate, language)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-700">{contract.laptops.length}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canEdit && (
                      <button onClick={() => openEdit(contract)} title={t('rentalContract.editTerms')} className="rounded p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700">
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filteredContracts.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-12 text-center text-slate-400">{t('rentalContract.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4">
          <div className="my-auto flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileSignature className="h-4 w-4 text-blue-600" />
                {editingId ? t('rentalContract.editTitle') : t('rentalContract.createTitle')}
              </h2>
              <button onClick={closeForm} disabled={saving} aria-label={t('common.close')} className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-50"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={save} className="space-y-4 overflow-y-auto p-5 text-xs">
              {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">{error}</div>}
              <div>
                <label className="mb-1 block font-semibold text-slate-700">{t('asset.form.contractNo')}</label>
                <input required disabled={!!editingId} value={form.contractNo} onChange={event => setForm({ ...form, contractNo: event.target.value })} className="w-full rounded-lg border border-slate-300 p-2 font-mono disabled:bg-slate-100" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">{t('rentalContract.monthlyCost')} (VND)</label>
                  <input required type="number" min="1" step="1" value={form.monthlyRentalCost || ''} onChange={event => setForm({ ...form, monthlyRentalCost: Number(event.target.value) })} className="w-full rounded-lg border border-slate-300 p-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">{t('rentalContract.startDate')}</label>
                  <input required type="date" value={form.rentalStartDate} onChange={event => setForm({ ...form, rentalStartDate: event.target.value })} className="w-full rounded-lg border border-slate-300 p-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">{t('rentalContract.endDate')}</label>
                  <input required type="date" value={form.rentalEndDate} onChange={event => setForm({ ...form, rentalEndDate: event.target.value })} className="w-full rounded-lg border border-slate-300 p-2" />
                </div>
              </div>
              <p className="rounded-lg bg-blue-50 px-3 py-2 text-[11px] text-blue-800">{t('rentalContract.prorationHint')}</p>

              {editingId ? (
                <div className="space-y-3">
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{t('rentalContract.updateHint')}</p>
                  <section className="rounded-lg border border-slate-200 p-3">
                    <label className="mb-2 block font-semibold text-slate-700">{t('rentalContract.manageContractLaptops')}</label>
                    <div className="relative mb-2">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        value={laptopSearch}
                        onChange={event => setLaptopSearch(event.target.value)}
                        placeholder={t('rentalContract.searchLaptopPrice')}
                        className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs"
                      />
                    </div>
                    {laptopSearch.trim() && (
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
                        {membershipLaptops.map(laptop => {
                          const checked = form.laptopIds.includes(laptop.id);
                          const isCurrentMember = form.initialContractLaptopIds.includes(laptop.id);
                          return (
                            <label key={laptop.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-50">
                              <input type="checkbox" checked={checked} onChange={() => toggleLaptop(laptop.id)} className="rounded border-slate-300 text-blue-600" />
                              <span className="min-w-0 flex-1">
                                <span className="block font-mono font-semibold text-slate-800">{laptop.serialNumber}</span>
                                <span className="block truncate text-[10px] text-slate-500">
                                  {laptop.model || '--'} · {isCurrentMember ? laptop.contractNo || form.contractNo : t('rentalContract.unassigned')}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                        {membershipLaptops.length === 0 && <div className="p-4 text-center text-slate-400">{t('rentalContract.noLaptops')}</div>}
                      </div>
                    )}
                  </section>
                </div>
              ) : (
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label className="font-semibold text-slate-700">{t('rentalContract.chooseLaptops')}</label>
                    <span className="text-slate-500">{t('rentalContract.selected').replace('{count}', String(form.laptopIds.length))}</span>
                  </div>
                  <div className="mb-2 grid gap-2 sm:grid-cols-2">
                    <label className="sr-only" htmlFor="rental-contract-current-filter">{t('rentalContract.filterCurrentContract')}</label>
                    <select
                      id="rental-contract-current-filter"
                      value={currentContractFilter}
                      onChange={event => setCurrentContractFilter(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="ALL">{t('rentalContract.allCurrentContracts')}</option>
                      <option value="UNASSIGNED">{t('rentalContract.noCurrentContract')}</option>
                      {currentContractNos.map(contractNo => <option key={contractNo} value={`CONTRACT:${contractNo}`}>{contractNo}</option>)}
                    </select>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input value={laptopSearch} onChange={event => setLaptopSearch(event.target.value)} placeholder={t('rentalContract.searchLaptops')} className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs" />
                    </div>
                  </div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">
                      {t('rentalContract.matchingLaptopsCount').replace('{count}', String(availableLaptops.length))}
                    </span>
                    <div className="flex gap-2">
                      <button type="button" onClick={selectVisibleLaptops} disabled={!availableLaptops.length} className="rounded border border-blue-200 px-2.5 py-1.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">
                        {t('rentalContract.selectAllMatching')}
                      </button>
                      <button type="button" onClick={clearLaptopSelection} disabled={!form.laptopIds.length} className="rounded border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                        {t('rentalContract.clearSelection')}
                      </button>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                    {availableLaptops.map((laptop: Laptop) => {
                      const checked = form.laptopIds.includes(laptop.id);
                      return (
                        <label key={laptop.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-50">
                          <input type="checkbox" checked={checked} onChange={() => toggleLaptop(laptop.id)} className="rounded border-slate-300 text-blue-600" />
                          <span className="min-w-0 flex-1">
                            <span className="block font-mono font-semibold text-slate-800">{laptop.serialNumber}</span>
                            <span className="block truncate text-[10px] text-slate-500">
                              {laptop.model || '--'} · {laptop.contractNo || t('rentalContract.unassigned')}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                    {availableLaptops.length === 0 && <div className="p-4 text-center text-slate-400">{t('rentalContract.noLaptops')}</div>}
                  </div>
                  <p className="mt-2 text-[10px] text-slate-500">{t('rentalContract.transferHint')}</p>
                </div>
              )}

              {pricingLaptops.length > 0 && (
                <section className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <div>
                    <h3 className="font-semibold text-slate-800">{t('rentalContract.priceOverridesTitle')}</h3>
                    <p className="mt-1 text-[10px] text-slate-500">{t('rentalContract.priceOverridesHint')}</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 p-2 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.modelRatesEnabled}
                        onChange={event => setForm(current => current ? { ...current, modelRatesEnabled: event.target.checked } : current)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="flex-1">{t('rentalContract.toggleModelRates')}</span>
                      <span className="text-[10px] text-slate-400">{form.modelRatesEnabled ? form.selectedModelKeys.length : 0}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 p-2 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.laptopOverridesEnabled}
                        onChange={event => setForm(current => current ? { ...current, laptopOverridesEnabled: event.target.checked } : current)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="flex-1">{t('rentalContract.toggleLaptopOverrides')}</span>
                      <span className="text-[10px] text-slate-400">
                        {form.laptopOverridesEnabled
                          ? pricingLaptops.filter(laptop => form.selectedLaptopOverrideIds.includes(laptop.id)).length
                          : 0}
                      </span>
                    </label>
                  </div>

                  {form.modelRatesEnabled && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-slate-700">{t('rentalContract.modelRates')}</h4>
                      {pricingModels.map(model => {
                        const modelKey = model.trim().replace(/\s+/g, ' ').toLowerCase();
                        const selected = form.selectedModelKeys.includes(modelKey);
                        const modelRate = form.modelRates.find(rate =>
                          rate.model.trim().replace(/\s+/g, ' ').toLowerCase() === modelKey
                        );
                        return (
                          <div key={modelKey} className="grid items-center gap-2 rounded-md bg-slate-50 p-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
                            <label className="flex min-w-0 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={event => toggleModelRate(model, event.target.checked)}
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span className="truncate font-medium text-slate-700" title={model}>{model}</span>
                            </label>
                            {selected ? (
                              <>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={modelRate ? String(modelRate.monthlyRentalCost) : ''}
                                  onChange={event => setModelRate(model, event.target.value)}
                                  placeholder={t('rentalContract.enterModelRate')}
                                  aria-label={`${t('rentalContract.modelRates')}: ${model}`}
                                  className="w-full rounded-md border border-slate-300 bg-white p-2"
                                />
                                <button
                                  type="button"
                                  onClick={() => useModelRateForAll(model)}
                                  className="text-left text-[10px] font-semibold text-blue-700 hover:underline sm:text-right"
                                >
                                  {t('rentalContract.useModelRateForAll')}
                                </button>
                              </>
                            ) : <span className="text-[10px] text-slate-400">{t('rentalContract.defaultModelRate')}</span>}
                          </div>
                        );
                      })}
                      {pricingModels.length === 0 && (
                        <p className="text-[10px] text-slate-400">{t('rentalContract.noModelRates')}</p>
                      )}
                    </div>
                  )}

                  {form.laptopOverridesEnabled && (
                    <div>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold text-slate-700">{t('rentalContract.laptopPriceOverrides')}</h4>
                        <span className="text-[10px] text-slate-500">
                          {configuredLaptopOverrides.length} / {form.selectedLaptopOverrideIds.filter(id => form.laptopIds.includes(id)).length}
                        </span>
                      </div>
                      <p className="mb-2 text-[10px] text-slate-500">{t('rentalContract.laptopOverridePickerHint')}</p>
                      <div className="relative mb-2">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <input
                          value={pricingSearch}
                          onChange={event => setPricingSearch(event.target.value)}
                          placeholder={t('rentalContract.searchLaptopPrice')}
                          className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
                        {configuredLaptopOverrides.map(laptop => (
                          <div key={laptop.id} className="grid items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_12rem]">
                            <label className="flex min-w-0 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked
                                onChange={() => toggleLaptopPriceOverride(laptop.id, false)}
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-mono font-semibold text-slate-800">{laptop.serialNumber}</span>
                                <span className="block truncate text-[10px] text-slate-500">{laptop.model || '--'}</span>
                              </span>
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={form.laptopPriceOverrides[laptop.id] || ''}
                              onChange={event => setForm(current => current ? {
                                ...current,
                                laptopPriceOverrides: {
                                  ...current.laptopPriceOverrides,
                                  [laptop.id]: event.target.value
                                }
                              } : current)}
                              placeholder={t('rentalContract.enterLaptopRate')}
                              aria-label={`${t('rentalContract.laptopPriceOverrides')}: ${laptop.serialNumber}`}
                              className="w-full rounded-md border border-slate-300 p-2"
                            />
                          </div>
                        ))}
                        {laptopOverrideCandidates.map(laptop => (
                          <label key={laptop.id} className="flex cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={false}
                              onChange={() => toggleLaptopPriceOverride(laptop.id, true)}
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-mono font-semibold text-slate-800">{laptop.serialNumber}</span>
                              <span className="block truncate text-[10px] text-slate-500">{laptop.model || '--'}</span>
                            </span>
                          </label>
                        ))}
                        {configuredLaptopOverrides.length === 0 && laptopOverrideCandidates.length === 0 && pricingSearch.trim() && (
                          <div className="p-4 text-center text-slate-400">{t('rentalContract.noLaptops')}</div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={closeForm} disabled={saving} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50">{t('common.cancel')}</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50">
                  {saving ? t('common.saving') : editingId ? t('rentalContract.saveTerms') : t('rentalContract.createAndAssign')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
