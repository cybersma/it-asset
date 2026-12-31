import { UserEmployee } from '../types';

type AssignedAsset = {
  assignedUserId?: string;
  companyId?: string;
};

export function getAssignedEmployeeDepartment(asset: AssignedAsset, users: UserEmployee[]): string {
  if (!asset.assignedUserId) return '';

  const employee = users.find(user => user.id === asset.assignedUserId);
  if (!employee || (asset.companyId && employee.companyId && asset.companyId !== employee.companyId)) return '';

  return employee.department?.trim() || '';
}
