export function getUserExcelHeaders(language: string) {
  const isVietnamese = language === 'vi';

  return {
    employeeId: isVietnamese ? 'Mã nhân viên' : 'Employee ID',
    companyId: isVietnamese ? 'Công ty (Company ID)' : 'Company ID',
    username: isVietnamese ? 'Tên tài khoản' : 'Username',
    fullName: isVietnamese ? 'Họ và tên' : 'Full Name',
    email: 'Email',
    phone: isVietnamese ? 'Số điện thoại' : 'Phone',
    jobTitle: isVietnamese ? 'Chức danh' : 'Job Title',
    department: isVietnamese ? 'Phòng ban' : 'Department',
    nationality: isVietnamese ? 'Quốc tịch' : 'Nationality',
    startDate: isVietnamese ? 'Ngày bắt đầu làm việc' : 'Start Date',
    status: isVietnamese ? 'Trạng thái' : 'Status',
    notes: isVietnamese ? 'Ghi chú' : 'Notes'
  };
}
