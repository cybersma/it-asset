export interface ResignationSchedule {
  mailingScheduledAt: string;
  accountDeletionScheduledAt: string;
}

export function getResignationSchedule(
  lastWorkingDate?: string,
  requestedAccountDeletionAt?: string
): ResignationSchedule {
  if (!lastWorkingDate) {
    throw new Error('Vui lòng chọn ngày làm việc cuối cùng trước khi tạo Ticket nghỉ việc.');
  }

  const lastWorkingTime = Date.parse(lastWorkingDate);
  if (!Number.isFinite(lastWorkingTime)) {
    throw new Error('Ngày làm việc cuối cùng không hợp lệ.');
  }

  let accountDeletionTime = lastWorkingTime + 7 * 24 * 60 * 60 * 1000;
  if (requestedAccountDeletionAt) {
    accountDeletionTime = Date.parse(requestedAccountDeletionAt);
    if (!Number.isFinite(accountDeletionTime)) {
      throw new Error('Lịch chạy tự động không hợp lệ.');
    }
  }

  return {
    mailingScheduledAt: new Date(lastWorkingTime + 24 * 60 * 60 * 1000).toISOString(),
    accountDeletionScheduledAt: new Date(accountDeletionTime).toISOString()
  };
}
