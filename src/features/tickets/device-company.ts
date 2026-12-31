type TicketCompany = {
  id: string;
  code?: string;
  emailDomain?: string;
};

type TicketDeviceCompanyContext = {
  relatedEmployeeCompanyId?: string | null;
  onboardingCompanyId?: string | null;
  ticketCompanyId?: string | null;
  employeeId?: string | null;
  taskCompanyId?: string | null;
  emailDomain?: string | null;
  companies: TicketCompany[];
};

export function resolveTicketDeviceCompanyId(context: TicketDeviceCompanyContext): string {
  const {
    relatedEmployeeCompanyId,
    onboardingCompanyId,
    ticketCompanyId,
    employeeId,
    taskCompanyId,
    emailDomain,
    companies
  } = context;
  if (relatedEmployeeCompanyId) return relatedEmployeeCompanyId;
  if (onboardingCompanyId) return onboardingCompanyId;
  if (ticketCompanyId) return ticketCompanyId;

  const employeeCompany = companies.find(company =>
    company.code?.toLowerCase() === employeeId?.split('-')[0]?.toLowerCase()
  );
  if (employeeCompany) return employeeCompany.id;
  if (taskCompanyId) return taskCompanyId;

  const normalizedDomain = String(emailDomain || '').replace(/^@/, '').toLowerCase();
  return companies.find(company =>
    String(company.emailDomain || '').replace(/^@/, '').toLowerCase() === normalizedDomain
  )?.id || '';
}

type TicketDevice = {
  id: string;
  code: string;
  companyId?: string | null;
  ticketLock?: unknown;
  extension?: string;
  brand?: string;
  model?: string;
};

export function filterTicketDevicesByCompany<T extends TicketDevice>(devices: T[], companyId: string): T[] {
  if (!companyId) return [];
  return devices.filter(device => !device.ticketLock && device.companyId === companyId);
}
