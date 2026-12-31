export function isTicketApprovedForAutomation(status: string): boolean {
  return status === 'IN_PROGRESS' || status === 'APPROVED';
}

export function isTicketTaskScheduleDue(
  scheduledAt: string | null | undefined,
  now: number = Date.now()
): boolean {
  if (!scheduledAt) return true;
  const scheduledTime = Date.parse(scheduledAt);
  return Number.isFinite(scheduledTime) && scheduledTime <= now;
}

export function isResignationAccountActionAllowed(
  ticketTitle: string,
  lastWorkingDate: string | null | undefined,
  action: string | null | undefined
): boolean {
  const accountActions = ['delete_email', 'delete_username', 'delete_domain_user', 'update_user_status'];
  const parsedLastWorkingDate = lastWorkingDate ? Date.parse(lastWorkingDate) : NaN;
  return !ticketTitle.startsWith('Nghỉ việc:') ||
    !accountActions.includes(action || '') ||
    Number.isFinite(parsedLastWorkingDate);
}

export function canFinalizeResignationUserStatus(
  tasks: Array<{
    title?: string;
    taskType?: string;
    action?: string | null;
    status?: string;
    params?: Record<string, any> | null;
    result?: Record<string, any> | null;
  }>,
  task: { action?: string | null; params?: Record<string, any> | null }
): boolean {
  if (task.action !== 'update_user_status' || task.params?.status !== 'INACTIVE') {
    return false;
  }
  const deviceReturnTask = tasks.find(item =>
    item.taskType !== 'AUTO' && /thu hồi thiết bị/i.test(item.title || '')
  );
  const mailingTasks = tasks.filter(item =>
    item.action === 'update_mailing_membership' &&
    item.params?.operation === 'REMOVE' &&
    item.params?.employeeOffboarding === true
  );
  const legacyMailingTasks = tasks.filter(item =>
    item.action === 'sync_mailing_membership' &&
    item.params?.operation === 'REMOVE'
  );
  const accountDeletionTasks = tasks.filter(item =>
    ['delete_email', 'delete_username', 'delete_domain_user'].includes(item.action || '')
  );
  if (deviceReturnTask && deviceReturnTask.status !== 'DONE') return false;
  if (mailingTasks.some(item => item.status !== 'DONE' || item.result?.success === false)) return false;
  if (legacyMailingTasks.some(item => item.status !== 'DONE')) return false;
  if (accountDeletionTasks.some(item => item.status !== 'DONE' || item.result?.success === false)) return false;
  return true;
}
