import React, { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { useLanguage } from '../../../providers/LanguageProvider';

interface Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  compact?: boolean;
}

export const AdminAssigneeSelect: React.FC<Props> = ({
  value,
  onChange,
  className,
  compact = false
}) => {
  const { t } = useLanguage();
  const [accounts, setAccounts] = useState<Array<{ id: string; username: string; fullName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getTicketAssignees()
      .then(setAccounts)
      .catch((loadError: Error) => setError(loadError.message || t('ticket.assigneeLoadError')))
      .finally(() => setLoading(false));
  }, [t]);

  const hasCurrentAssignee = accounts.some(account => account.fullName === value);

  return (
    <div>
      <select
        value={value}
        onChange={event => onChange(event.target.value)}
        disabled={loading || Boolean(error)}
        className={className || (compact
          ? 'mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white'
          : 'mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white')}
      >
        <option value="">{loading ? t('ticket.assigneeLoading') : t('ticket.assigneePlaceholder')}</option>
        {value && !hasCurrentAssignee && (
          <option value={value}>{value} {t('ticket.assigneeInactive')}</option>
        )}
        {accounts.map(account => (
          <option key={account.id} value={account.fullName}>
            {account.fullName} (@{account.username})
          </option>
        ))}
      </select>
      {error && <div className="mt-1 text-[11px] text-red-600">{t('ticket.assigneeLoadError')}: {error}</div>}
      {!loading && !error && accounts.length === 0 && (
        <div className="mt-1 text-[11px] text-amber-700">{t('ticket.assigneeNoAccounts')}</div>
      )}
    </div>
  );
};
