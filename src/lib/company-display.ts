import { Company } from '../types';

export function getCompanyDisplayName(company: Pick<Company, 'name' | 'shortName'>, language: 'vi' | 'en'): string {
  const shortName = company.shortName?.trim();
  return language === 'en' && shortName
    ? shortName
    : company.name;
}
