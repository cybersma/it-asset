export interface TicketEmployeeInfo {
  employeeId?: string;
  fullName?: string;
  username?: string;
  email?: string;
  department?: string;
}

export interface TaskParamLike {
  action?: string | null;
  title?: string;
  params?: Record<string, any> | null;
}

const cleanString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

const cleanIdentity = (value: unknown): string | undefined => {
  const cleaned = cleanString(value);
  return cleaned ? cleaned.toLowerCase() : undefined;
};

/**
 * Derive updated email when username (ID) changes.
 * Only rewrites the local-part if email was empty or previously matched the old username.
 */
export function syncEmailWithUsername(
  nextUsername: string,
  previousUsername: string,
  currentEmail: string,
  fallbackDomain?: string
): string {
  const nextUser = nextUsername.trim().toLowerCase();
  const prevUser = previousUsername.trim().toLowerCase();
  const email = currentEmail.trim().toLowerCase();

  if (!nextUser) return currentEmail;

  const atIndex = email.indexOf('@');
  if (atIndex > 0) {
    const localPart = email.slice(0, atIndex);
    const domain = email.slice(atIndex + 1);
    if (!prevUser || localPart === prevUser) {
      return `${nextUser}@${domain}`;
    }
    return currentEmail;
  }

  const cleanDomain = cleanString(fallbackDomain)?.replace(/^@/, '').toLowerCase();
  if (cleanDomain) {
    return `${nextUser}@${cleanDomain}`;
  }
  return currentEmail;
}

/**
 * Actions whose identity/department fields are inherited from the ticket itself
 * rather than hardcoded independently on each task.
 */
export const TICKET_INHERITED_TASK_ACTIONS = new Set([
  'create_email',
  'create_domain_user',
  'check_domain_user',
  'update_user_info',
  'update_device_info',
  'delete_email',
  'delete_username',
  'delete_domain_user',
  'check_email_exists',
  'check_username_exists'
]);

export const HARDCODED_TASK_IDENTITY_KEYS = [
  'employeeId',
  'reservedEmployeeId',
  'fullName',
  'employeeName',
  'displayName',
  'cn',
  'givenName',
  'name',
  'username',
  'email_user',
  'sAMAccountName',
  'email',
  'userPrincipalName',
  'department'
] as const;

export function stripHardcodedTaskIdentityParams(
  action: string | null | undefined,
  params: Record<string, any> | null | undefined
): Record<string, any> | null {
  if (!params) return null;
  const isOnboardingMailingSync = action === 'update_mailing_membership' && params.onboardingMailingSync === true;
  if (!TICKET_INHERITED_TASK_ACTIONS.has(action || '') && !isOnboardingMailingSync) {
    return params;
  }

  const next: Record<string, any> = { ...params };
  const keysToRemove: readonly string[] = isOnboardingMailingSync
    ? ['email']
    : HARDCODED_TASK_IDENTITY_KEYS;
  for (const key of keysToRemove) {
    delete next[key];
  }
  return next;
}

/**
 * Resolve ticket basic employee information using ticket-level fields first,
 * falling back to legacy task params only when ticket fields are missing.
 */
export function resolveTicketEmployeeInfo(
  ticket: TicketEmployeeInfo,
  tasks: TaskParamLike[] = [],
  relatedEmployee?: { employeeId?: string; fullName?: string; username?: string; email?: string; department?: string }
): TicketEmployeeInfo {
  const findTask = (action: string) => tasks.find(task => task.action === action)?.params || {};
  const userInfo = findTask('update_user_info');
  const emailTask = findTask('create_email');
  const domainTask = findTask('create_domain_user');
  const deviceTask = findTask('update_device_info');
  const deleteEmailTask = findTask('delete_email');
  const deleteUserTask = findTask('delete_username');
  const deleteDomainTask = findTask('delete_domain_user');
  const reclaimTask = tasks.find(task => /thu hồi thiết bị/i.test(task.title || ''))?.params || {};

  const employeeId = cleanString(ticket.employeeId)
    || cleanString(userInfo.employeeId)
    || cleanString(userInfo.reservedEmployeeId)
    || cleanString(relatedEmployee?.employeeId);

  const fullName = cleanString(ticket.fullName)
    || cleanString(userInfo.fullName)
    || cleanString(emailTask.fullName)
    || cleanString(domainTask.displayName)
    || cleanString(domainTask.fullName)
    || cleanString(deviceTask.employeeName)
    || cleanString(deleteUserTask.displayName)
    || cleanString(deleteDomainTask.displayName)
    || cleanString(reclaimTask.employeeName)
    || cleanString(relatedEmployee?.fullName);

  const username = cleanIdentity(ticket.username)
    || cleanIdentity(userInfo.username)
    || cleanIdentity(emailTask.username)
    || cleanIdentity(domainTask.sAMAccountName)
    || cleanIdentity(domainTask.username)
    || cleanIdentity(deviceTask.username)
    || cleanIdentity(deleteUserTask.sAMAccountName)
    || cleanIdentity(deleteUserTask.username)
    || cleanIdentity(deleteDomainTask.sAMAccountName)
    || cleanIdentity(deleteDomainTask.username)
    || cleanIdentity(relatedEmployee?.username);

  const email = cleanIdentity(ticket.email)
    || cleanIdentity(userInfo.email)
    || cleanIdentity(emailTask.email)
    || cleanIdentity(domainTask.userPrincipalName)
    || cleanIdentity(domainTask.email)
    || cleanIdentity(deviceTask.email)
    || cleanIdentity(deleteEmailTask.email)
    || cleanIdentity(deleteUserTask.userPrincipalName)
    || cleanIdentity(deleteDomainTask.userPrincipalName)
    || cleanIdentity(relatedEmployee?.email);

  const department = cleanString(ticket.department)
    || cleanString(userInfo.department)
    || cleanString(emailTask.department)
    || cleanString(domainTask.department)
    || cleanString(deviceTask.department)
    || cleanString(deleteUserTask.department)
    || cleanString(deleteDomainTask.department)
    || cleanString(relatedEmployee?.department);

  return { employeeId, fullName, username, email, department };
}

/**
 * Resolve runtime task parameters by applying ticket-level basic info on top of task params.
 * Ensures editing the ticket immediately governs task execution even for legacy tickets.
 */
export function mergeTicketEmployeeIntoTaskParams(
  action: string | null | undefined,
  rawParams: Record<string, any> | null | undefined,
  ticket: TicketEmployeeInfo
): Record<string, any> {
  const params: Record<string, any> = { ...(rawParams || {}) };
  const employeeId = cleanString(ticket.employeeId);
  const fullName = cleanString(ticket.fullName);
  const username = cleanIdentity(ticket.username);
  const email = cleanIdentity(ticket.email);
  const department = cleanString(ticket.department);
  const emailDomain = email && email.includes('@') ? email.split('@')[1] : undefined;

  switch (action) {
    case 'create_email': {
      if (username) params.username = username;
      if (email) params.email = email;
      if (emailDomain) params.domain = emailDomain;
      if (fullName) params.fullName = fullName;
      if (department) params.department = department;
      else if (ticket.department === '') delete params.department;
      break;
    }
    case 'create_domain_user':
    case 'check_domain_user': {
      if (fullName) {
        params.cn = fullName;
        params.givenName = fullName;
        params.name = fullName;
        params.displayName = fullName;
      }
      if (username) {
        params.sAMAccountName = username;
        params.username = username;
      }
      if (email) {
        params.userPrincipalName = email;
        params.email = email;
      }
      if (department) params.department = department;
      else if (ticket.department === '') delete params.department;
      if (!params.operation) params.operation = action === 'check_domain_user' ? 'check' : 'create';
      break;
    }
    case 'update_user_info': {
      if (employeeId) params.employeeId = employeeId;
      if (fullName) params.fullName = fullName;
      if (username) params.username = username;
      if (email) params.email = email;
      if (department) params.department = department;
      else if (ticket.department === '') delete params.department;
      break;
    }
    case 'update_device_info': {
      if (employeeId) params.employeeId = employeeId;
      if (fullName) {
        params.employeeName = fullName;
        params.fullName = fullName;
      }
      if (username) params.username = username;
      if (email) params.email = email;
      if (department) params.department = department;
      else if (ticket.department === '') delete params.department;
      break;
    }
    case 'delete_email': {
      if (email) params.email = email;
      break;
    }
    case 'delete_username':
    case 'delete_domain_user': {
      if (username) {
        params.username = username;
        params.sAMAccountName = username;
      }
      if (email) {
        params.userPrincipalName = email;
        params.email = email;
      }
      if (fullName) params.displayName = fullName;
      if (department) params.department = department;
      else if (ticket.department === '') delete params.department;
      break;
    }
    default:
      break;
  }

  return params;
}

/**
 * Update template-generated ticket title/description when basic employee info changes.
 * Custom titles or descriptions are preserved unchanged.
 */
export function syncTemplateTicketText(
  current: { title: string; description?: string },
  previous: TicketEmployeeInfo,
  next: TicketEmployeeInfo,
  tasks: TaskParamLike[]
): { title?: string; description?: string } {
  const actions = new Set(tasks.map(task => task.action));
  const isResign = actions.has('update_user_status') || /^Nghỉ việc:/.test(current.title);
  const isOnboarding = (actions.has('update_user_info') && actions.has('update_device_info')) || /^Onboarding:/.test(current.title);
  const patch: { title?: string; description?: string } = {};

  if (isOnboarding) {
    const prevName = cleanString(previous.fullName);
    const nextName = cleanString(next.fullName);
    const prevEmail = cleanIdentity(previous.email);
    const nextEmail = cleanIdentity(next.email);
    const prevUsername = cleanIdentity(previous.username);
    const nextUsername = cleanIdentity(next.username);

    const isGeneratedTitle = current.title === 'Onboarding'
      || /^Onboarding:\s*.+$/.test(current.title);
    if (isGeneratedTitle && nextName && current.title !== `Onboarding: ${nextName}`) {
      patch.title = `Onboarding: ${nextName}`;
    }

    const oldTemplateDesc = prevName && prevEmail && prevUsername
      ? `Cài đặt thiết bị và tạo tài khoản cho nhân viên mới ${prevName}. Email: ${prevEmail}, Username: ${prevUsername}`
      : '';
    const isGeneratedDesc = current.description === oldTemplateDesc
      || (current.description ? /^Cài đặt thiết bị và tạo tài khoản cho nhân viên mới .+ Email: .+, Username: .+$/.test(current.description) : false);
    if (isGeneratedDesc && nextName && nextEmail && nextUsername) {
      const nextDesc = `Cài đặt thiết bị và tạo tài khoản cho nhân viên mới ${nextName}. Email: ${nextEmail}, Username: ${nextUsername}`;
      if (current.description !== nextDesc) patch.description = nextDesc;
    }
  } else if (isResign) {
    const prevName = cleanString(previous.fullName);
    const nextName = cleanString(next.fullName);
    const isGeneratedTitle = current.title === 'Nghỉ việc'
      || (prevName ? current.title === `Nghỉ việc: ${prevName}` : /^Nghỉ việc:\s*.+$/.test(current.title));
    if (isGeneratedTitle && nextName && current.title !== `Nghỉ việc: ${nextName}`) {
      patch.title = `Nghỉ việc: ${nextName}`;
    }

    if (prevName && nextName && current.description) {
      const oldPrefix = `Thu hồi thiết bị và xóa tài khoản cho nhân viên nghỉ ${prevName}.`;
      if (current.description.startsWith(oldPrefix)) {
        patch.description = `Thu hồi thiết bị và xóa tài khoản cho nhân viên nghỉ ${nextName}.${current.description.slice(oldPrefix.length)}`;
      }
    }
  }

  return patch;
}
