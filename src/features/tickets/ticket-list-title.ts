type Translate = (key: string, fallback?: string) => string;

const replaceValues = (template: string, values: Record<string, string>): string =>
  Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template
  );

export const getTicketListTitle = (title: string, t: Translate): string => {
  if (title === 'Onboarding') return t('ticket.template.onboardingTitle');

  const onboardingName = /^Onboarding:\s*(.+)$/.exec(title)?.[1];
  if (onboardingName) {
    return replaceValues(t('ticket.template.onboardingTitleWithName'), { name: onboardingName });
  }

  const resignationName = /^Nghỉ việc:\s*(.+)$/.exec(title)?.[1];
  if (resignationName) {
    return replaceValues(t('ticket.template.resignTitle'), { name: resignationName });
  }

  if (title === 'Thêm email thành viên vào mailing list') return t('ticket.template.mailingMemberAddTitle');
  if (title === 'Xóa email thành viên khỏi mailing list') return t('ticket.template.mailingMemberRemoveTitle');

  const deleteMailingName = /^Yêu cầu xóa mailing list:\s*(.+)$/.exec(title)?.[1];
  if (deleteMailingName) {
    return replaceValues(t('ticket.template.mailingListDeleteTitle'), { name: deleteMailingName });
  }

  return title;
};
