export type LaptopRentalModelRate = {
  model: string;
  monthlyRentalCost: number;
};

export function normalizeRentalModelKey(model: unknown) {
  return String(model || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function areLaptopRentalManagedValuesEqual(field: string, current: unknown, next: unknown) {
  if (field === 'monthlyRentalCost') {
    const normalizeRate = (value: unknown) => {
      if (value == null || String(value).trim() === '') return null;
      const rate = Number(value);
      return Number.isFinite(rate) ? rate : String(value).trim();
    };
    return normalizeRate(current) === normalizeRate(next);
  }
  if (field === 'purchaseDate' || field === 'rentalEndDate') {
    const normalizeDate = (value: unknown) => {
      if (value == null || String(value).trim() === '') return '';
      const text = String(value);
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
      const parsed = value instanceof Date ? value : new Date(text);
      return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString().slice(0, 10);
    };
    return normalizeDate(current) === normalizeDate(next);
  }
  if (field === 'rentalPriceOverride') {
    const normalizeBoolean = (value: unknown) =>
      value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';
    return normalizeBoolean(current) === normalizeBoolean(next);
  }
  if (field === 'ownershipType') {
    return String(current ?? '').trim().toUpperCase() === String(next ?? '').trim().toUpperCase();
  }
  return String(current ?? '').trim() === String(next ?? '').trim();
}

export function resolveLaptopRentalPrice(
  model: unknown,
  contractMonthlyRate: number,
  modelRates: LaptopRentalModelRate[],
  laptopOverride?: number | null
) {
  if (laptopOverride != null) {
    return { monthlyRentalCost: laptopOverride, rentalPriceOverride: true };
  }
  const modelKey = normalizeRentalModelKey(model);
  const modelRate = modelRates.find(rate => normalizeRentalModelKey(rate.model) === modelKey);
  return {
    monthlyRentalCost: modelRate?.monthlyRentalCost ?? contractMonthlyRate,
    rentalPriceOverride: false
  };
}
