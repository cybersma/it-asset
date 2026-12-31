import type { TicketEmployeeInfo } from '../../lib/ticket-employee-info';

type Translate = (key: string, fallback?: string) => string;

interface TaskLabelInput {
  title: string;
  action?: string;
  params?: Record<string, any>;
}

interface TicketPresentationInput {
  title: string;
  description?: string;
  employeeId?: string;
  fullName?: string;
  username?: string;
  email?: string;
  department?: string;
  tasks: TaskLabelInput[];
}

const replaceValues = (template: string, values: Record<string, string>): string =>
  Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template
  );

const deviceTypeLabelKeys: Record<string, string> = {
  laptop: 'ticket.deviceType.laptop',
  pc: 'ticket.deviceType.pc',
  monitor: 'ticket.deviceType.monitor',
  desk_phone: 'ticket.deviceType.deskPhone'
};

export const getTicketDeviceTypeLabel = (type: string, t: Translate): string => {
  const key = deviceTypeLabelKeys[type];
  return key ? t(key, type) : type;
};

export const getTicketPresentation = (
  ticket: TicketPresentationInput,
  t: Translate
): { title: string; description?: string } => {
  const actions = new Set(ticket.tasks.map(task => task.action));
  const isResign = actions.has('update_user_status');
  const isOnboarding = actions.has('update_user_info') && actions.has('update_device_info');
  const mailingTask = ticket.tasks.find(task => task.action === 'sync_mailing_membership');

  if (mailingTask && !isResign && !isOnboarding) {
    const email = String(mailingTask.params?.email || '');
    const operation = mailingTask.params?.operation;
    const isAdd = operation === 'ADD';
    const originalTitle = `${isAdd ? 'Thêm' : 'Xóa'} ${email} ${isAdd ? 'vào' : 'khỏi'} mailing list`;
    const generatedTitle = isAdd
      ? 'Thêm email thành viên vào mailing list'
      : 'Xóa email thành viên khỏi mailing list';
    const originalDescription = isAdd
      ? `Thêm email ${email} vào các mailing list công ty và phòng ban.`
      : `Xóa email ${email} khỏi tất cả mailing list.`;
    const titleKey = isAdd ? 'ticket.template.mailingAddTitle' : 'ticket.template.mailingRemoveTitle';
    const descriptionKey = isAdd ? 'ticket.template.mailingAddDescription' : 'ticket.template.mailingRemoveDescription';

    return {
      title: ticket.title === generatedTitle
        ? t(isAdd ? 'ticket.template.mailingMemberAddTitle' : 'ticket.template.mailingMemberRemoveTitle')
        : ticket.title === originalTitle
          ? replaceValues(t(titleKey), { email })
          : ticket.title,
      description: ticket.description === originalDescription
        ? replaceValues(t(descriptionKey), { email })
        : ticket.description
    };
  }

  if (isResign) {
    const titleName = /^Nghỉ việc:\s*(.+)$/.exec(ticket.title)?.[1] || '';
    const descriptionName = /^Thu hồi thiết bị và xóa tài khoản cho nhân viên nghỉ (.+)\.$/.exec(ticket.description || '')?.[1] || '';
    const employeeName = ticket.fullName
      || ticket.tasks.find(task => task.params?.employeeName)?.params?.employeeName
      || titleName
      || descriptionName;
    const originalDescription = employeeName
      ? `Thu hồi thiết bị và xóa tài khoản cho nhân viên nghỉ ${employeeName}.`
      : '';
    const isGeneratedDescription = ticket.description === originalDescription
      || (!ticket.fullName && !ticket.tasks.some(task => task.params?.employeeName) && Boolean(descriptionName));
    const originalTitle = employeeName ? `Nghỉ việc: ${employeeName}` : '';
    const isGeneratedTitle = ticket.title === 'Nghỉ việc'
      || ticket.title === originalTitle
      || (!ticket.fullName && !ticket.tasks.some(task => task.params?.employeeName) && Boolean(titleName));

    return {
      title: isGeneratedTitle
        ? replaceValues(t('ticket.template.resignTitle'), { name: employeeName || ticket.title.replace(/^Nghỉ việc:\s*/, '') })
        : ticket.title,
      description: isGeneratedDescription
        ? replaceValues(t('ticket.template.resignDescription'), { name: employeeName })
        : ticket.description
    };
  }

  if (isOnboarding) {
    const userInfo = ticket.tasks.find(task => task.action === 'update_user_info')?.params || {};
    const emailTask = ticket.tasks.find(task => task.action === 'create_email');
    const domainTask = ticket.tasks.find(task => task.action === 'create_domain_user');
    const email = ticket.email || userInfo.email || emailTask?.params?.email || '';
    const username = ticket.username || userInfo.username || domainTask?.params?.sAMAccountName || domainTask?.params?.username || '';
    const fullName = ticket.fullName || userInfo.fullName || emailTask?.params?.fullName || '';
    const titleName = /^Onboarding:\s*(.+)$/.exec(ticket.title)?.[1] || fullName;
    const originalDescription = fullName && email && username
      ? `Cài đặt thiết bị và tạo tài khoản cho nhân viên mới ${fullName}. Email: ${email}, Username: ${username}`
      : '';
    const isGeneratedDescription = ticket.description === originalDescription;
    const isGeneratedTitle = ticket.title === 'Onboarding' || /^Onboarding:\s*.+$/.test(ticket.title);

    return {
      title: isGeneratedTitle
        ? titleName
          ? replaceValues(t('ticket.template.onboardingTitleWithName'), { name: titleName })
          : t('ticket.template.onboardingTitle')
        : ticket.title,
      description: isGeneratedDescription
        ? replaceValues(t('ticket.template.onboardingDescription'), { name: fullName, email, username })
        : ticket.description
    };
  }

  return { title: ticket.title, description: ticket.description };
};

export const getTicketTaskTitle = (
  { title, action, params }: TaskLabelInput,
  t: Translate,
  ticketInfo?: TicketEmployeeInfo
): string => {
  if (action) {
    if (action === 'add_email_to_group') {
      const mailing = Array.isArray(params?.mailingListNames) ? params.mailingListNames.join(', ') : '';
      return mailing ? `${t('ticket.taskAction.add_email_to_group')}: ${mailing}` : t('ticket.taskAction.add_email_to_group');
    }
    if (action === 'sync_mailing_membership') {
      const operation = params?.operation === 'ADD' ? 'ADD' : params?.operation === 'REMOVE' ? 'REMOVE' : '';
      const actionTitle = operation ? t(`ticket.mailing.operation.${operation}`, '') : '';
      const emails = Array.isArray(params?.email) ? params.email.join(', ') : params?.email;
      const mailing = Array.isArray(params?.mailing) ? params.mailing.join(', ') : '';
      return actionTitle && emails ? `${actionTitle} ${emails}${mailing ? ` → ${mailing}` : ''}` : title;
    }
    if (action === 'update_mailing_membership') {
      const mailing = Array.isArray(params?.mailing) ? params.mailing.join(', ') : '';
      return mailing ? `${t('ticket.taskAction.update_mailing_membership')} ${mailing}` : t('ticket.task.updateMailingMembership', title);
    }
    if (action === 'delete_mailing_list') {
      const mailingName = typeof params?.mailingName === 'string' ? params.mailingName : '';
      return mailingName ? `${t('ticket.taskAction.delete_mailing_list')} ${mailingName}` : t('ticket.taskAction.delete_mailing_list');
    }
    const actionTitle = t(`ticket.taskAction.${action}`, '');
    if (actionTitle) {
      const value = ['check_email_exists', 'create_email', 'delete_email'].includes(action)
        ? ticketInfo?.email || params?.email
        : ['check_domain_user', 'create_domain_user', 'delete_domain_user', 'check_username_exists', 'delete_username'].includes(action)
          ? ticketInfo?.username || params?.username || params?.sAMAccountName
          : undefined;
      return value ? `${actionTitle} ${value}` : actionTitle;
    }
  }

  const normalizedTitle = title.trim().toLocaleLowerCase();
  const standardTitles: Record<string, string> = {
    'thu hồi thiết bị': 'ticket.task.reclaimDevices',
    'cài đặt màn hình': 'ticket.task.installMonitor',
    'cài đặt điện thoại bàn': 'ticket.task.installDeskPhone',
    'cập nhật thông tin vào bảng user': 'ticket.task.updateUserInfo',
    'cập nhật bảng user: đã nghỉ việc': 'ticket.task.markEmployeeResigned',
    'cập nhật thông tin vào bảng thiết bị': 'ticket.task.updateDeviceInfo',
    'cập nhật thành viên mailing list': 'ticket.task.updateMailingMembership'
  };
  const standardKey = standardTitles[normalizedTitle];
  if (standardKey) return t(standardKey, title);

  const computerSetup = title.match(/^cài đặt máy tính \((laptop|pc)\)$/i);
  if (computerSetup) {
    const device = computerSetup[1].toLocaleLowerCase() === 'pc' ? 'PC' : 'Laptop';
    return `${t('ticket.task.installComputer')} (${device})`;
  }

  return title;
};

export const getTicketTaskAction = (action: string, t: Translate): string =>
  t(`ticket.taskAction.${action}`, action);
