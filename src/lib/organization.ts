import { Company, Site } from '../types';

export const organizationNames = (companies: Company[], sites: Site[]) => ({
  company: (id?: string) => companies.find(item => item.id === id)?.name || '--',
  site: (id?: string) => sites.find(item => item.id === id)?.name || '--'
});
