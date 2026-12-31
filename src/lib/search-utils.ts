export const normalizeSearchText = (value: unknown) => String(value ?? '')
  .toLowerCase()
  .replace(/đ/g, 'd')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/,/g, ' ');

export const matchesSearch = (value: unknown, query: unknown) => {
  const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  const text = normalizeSearchText(value);
  return terms.length === 0 || terms.every(term => text.includes(term));
};