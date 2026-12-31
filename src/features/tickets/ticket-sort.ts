export type TicketSortDirection = 'asc' | 'desc';

type TicketSortRow = {
  status: string;
  dueDate?: string;
};

export function getTicketStatusSortRank(status: string): number {
  if (status === 'DRAFT') return 0;
  if (['APPROVED', 'IN_PROGRESS'].includes(status)) return 1;
  if (status === 'COMPLETED') return 2;
  return 3;
}

export function sortTicketsByStatusAndDueDate<T extends TicketSortRow>(
  tickets: T[],
  sortDirection: TicketSortDirection
): T[] {
  return [...tickets].sort((a, b) => {
    const statusComparison = getTicketStatusSortRank(a.status) - getTicketStatusSortRank(b.status);
    if (statusComparison !== 0) return statusComparison;

    const aDueDate = a.dueDate ? new Date(a.dueDate).getTime() : null;
    const bDueDate = b.dueDate ? new Date(b.dueDate).getTime() : null;
    if (aDueDate === null || bDueDate === null) {
      if (aDueDate === null && bDueDate === null) return 0;
      return aDueDate === null ? 1 : -1;
    }

    const comparison = aDueDate - bDueDate;
    const direction = sortDirection === 'asc' ? 1 : -1;
    return a.status === 'COMPLETED' ? -direction * comparison : direction * comparison;
  });
}
