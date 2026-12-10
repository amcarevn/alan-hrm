import { managementApi } from '../utils/api';
import type { Department, Employee } from '../utils/api';

export interface SalaryFormulaConfig {
  employee_id: number;
  basic_salary: number;
  allowance: number;
  probation_rate?: string;
  salary_notes?: string;
  allowance_notes?: string;
  salary_adjustments?: Record<string, unknown>;
}

/** Một đoạn lương khi lương đổi giữa tháng — tiền đã làm tròn, cộng lại khớp tổng. */
export interface SalarySegment {
  tu_ngay: string;
  den_ngay: string;
  muc_luong: number;
  cong_thu_viec: number;
  cong_chinh_thuc: number;
  tien_thu_viec: number;
  tien_chinh_thuc: number;
}

export interface SalaryRecord {
  employee_id: number;
  ma_nv: string;
  ho_va_ten: string;
  phap_nhan_con?: string | null;
  phong_ban: string | null;
  /** Tên quản lý trực tiếp hiện tại; "" khi không có quản lý */
  quan_ly?: string;
  vi_tri: string | null;
  luong_co_ban: number;
  phu_cap: number;
  thu_nhap_khac?: number;
  ngay_cong: number;
  cong_thu_viec?: number;
  cong_chinh_thuc: number;
  probation_rate_percent?: number;
  luong_ngay_cong_thu_viec?: number;
  luong_ngay_cong_chinh_thuc?: number;
  luong_ngay_cong?: number;
  /** Chỉ có khi lương đổi giữa tháng: lương ngày công tách theo từng mức lương. */
  luong_theo_moc?: SalarySegment[] | null;
  tang_ca: number;
  truc_toi: number;
  lam_them_gio: number;
  phu_cap_gui_xe: number;
  phu_cap_khac: number;
  tong_cong: number;
  tong_phat: number;
  tong_phat_bienban: number;
  bh_deduction: number;
  so_gio_tang_ca: number;
  luong_tang_ca: number;
  cong_chuan?: number;
  standard_work_days?: number;
  standard_work_days_mode?: 'DEFAULT' | 'FULL_MONTH';
  standard_work_days_value?: number | null;
  contract_type?: string;
  contract_status?: 'CHINH_THUC' | 'THU_VIEC';
  phu_cap_an_trua?: number;
  tong_thu_nhap_chiu_thue?: number;
  thue_tncn?: number;
  tax_method?: 'PROGRESSIVE' | 'FLAT_10_PROBATION' | 'FLAT_10_NON_OFFICIAL' | 'FLAT_10_MIXED_LT14' | 'FLAT_10_OFFICIAL_NO_INSURANCE_BASE';
  so_nguoi_phu_thuoc?: number;
  thu_nhap_tinh_thue?: number;
  giam_tru_ban_than?: number;
  giam_tru_nguoi_phu_thuoc?: number;
  bao_hiem_bat_buoc?: number;
  cong_doan?: number;
  tam_ung: number;
  luong_thuc_linh: number;
  con_phai_thanh_toan?: number;
  year: number;
  month: number;
}

export interface SalaryListResponse {
  year: number;
  month: number;
  department_id: number | null;
  legal_entity?: string | null;
  department_name: string | null;
  /** true = đang trả bảng lương đã chốt, không phải số tính lại tại thời điểm gọi */
  is_finalized?: boolean;
  finalized_at?: string | null;
  employment_filter?: 'all' | 'working' | 'left';
  working_count?: number;
  left_count?: number;
  /** Số người đã nghỉ nhưng VẪN còn lương phải trả của những ngày đã làm trong tháng */
  left_payable_count?: number;
  left_payable_amount?: number;
  /**
   * Tháng đã chốt nhưng bản chốt thiếu những người này (bị sót lúc chốt hoặc mới phát sinh
   * sau khi chốt). Họ không hiện trong bảng lương đã chốt và không nhận được phiếu lương.
   */
  missing_from_snapshot?: MissingSnapshotEmployee[];
  total: number;
  results: SalaryRecord[];
}

/** Một người thuộc kỳ lương nhưng không có trong bản chốt. */
export interface MissingSnapshotEmployee {
  employee_id: number;
  employee_code: string;
  ho_va_ten: string;
  phong_ban: string;
  tong_cong: number | null;
  con_phai_thanh_toan: number | null;
  /** Lỗi khi tính lương người này — thường chính là lý do bị sót */
  error: string | null;
}

export interface SalaryFinalizeState {
  year: number;
  month: number;
  is_finalized: boolean;
  finalized_at: string | null;
  /** true = đã chốt nhưng số liệu tính lại bây giờ đã khác bản chốt */
  is_stale: boolean;
  changed_count: number;
  total_finalized: number;
  /** Người thuộc kỳ lương nhưng không có trong bản chốt (đã tính trong changed_count) */
  missing_employees?: MissingSnapshotEmployee[];
}

export interface FinalizeSalaryResponse {
  year: number;
  month: number;
  total_processed: number;
  total_errors: number;
  results: { employee_code: string; ho_va_ten: string; created: boolean }[];
  errors: { employee_code: string; ho_va_ten: string; error: string }[];
}

export interface SalaryFormulaUpdateData {
  basic_salary?: number;
  allowance?: number;
  standard_work_days_mode?: 'DEFAULT' | 'FULL_MONTH';
  salary_notes?: string;
  allowance_notes?: string;
  salary_adjustments?: Record<string, unknown>;
}

/** Cơ chế chi trả — dùng chung cho phụ cấp trưa, gửi xe, trách nhiệm (khớp PayoutMode ở backend) */
export type PayoutMode = 'none' | 'fixed' | 'actual_working_day' | 'daily' | 'monthly';

/** Các trường cấu hình lương, khớp 1-1 với cột của bảng salary_salaryemployeeconfig */
export interface EmployeeSalaryConfigValues {
  pay_type: 'monthly' | 'hourly' | 'daily';
  base_amount: string | number;
  salary_factor: string | number;
  region: 'I' | 'II' | 'III' | 'IV';
  regional_minimum: string | number | null;
  standard_work_days_mode: 'DEFAULT' | 'FULL_MONTH';
  allowance_transport: string | number;
  allowance_phone: string | number;
  allowance_housing: string | number;
  allowance_hazardous: string | number;
  allowance_other: string | number;
  lunch_mode: PayoutMode;
  lunch_fixed_amount: string | number;
  lunch_per_work_day: string | number;
  lunch_monthly_cap: string | number;
  /** '' = chưa khai báo, engine dùng số gửi xe đã lưu trên bảng công */
  parking_mode: PayoutMode | '';
  parking_daily_rate: string | number;
  parking_monthly_rate: string | number;
  responsibility_mode: PayoutMode;
  responsibility_monthly_max: string | number;
  /** null = tính tự động theo tỷ lệ công thử việc / chính thức */
  union_fee_override: string | number | null;
  union_fee_exempt: boolean;
}

export interface EmployeeSalaryConfig extends EmployeeSalaryConfigValues {
  id: number;
  /** false = mốc bị vô hiệu hoá, engine bỏ qua khi tính lương */
  is_active: boolean;
  employee: number;
  employee_name: string;
  employee_code: string;
  effective_from: string;
  effective_to: string | null;
  fixed_allowance_total: string;
  /**
   * Sửa đè mốc này có an toàn không — true khi chưa bảng lương chốt nào dựa vào nó.
   * Backend tự quyết định lại khi lưu, đây chỉ để form biết có cần hỏi chuyển mốc.
   */
  can_edit_in_place: boolean;
  /** Các kỳ lương đã chốt mà mốc này đã dùng để tính, dạng ['08/2026'] */
  finalized_periods: string[];
  /** Mọi kỳ lương đã chốt, để form chặn HR chọn tháng đó ngay khi nhập */
  all_finalized_periods: string[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface EmployeeSalaryConfigPayload extends Partial<EmployeeSalaryConfigValues> {
  employee: number;
  effective_from: string;
  /** Ngày kết thúc cho mốc liền trước; bỏ trống = kết thúc ngay hôm trước ngày hiệu lực mới */
  close_previous_on?: string | null;
  is_active?: boolean;
  notes?: string;
  /**
   * Lương đổi từ ĐÚNG ngày `effective_from`, không phải từ đầu tháng.
   *
   * Mặc định backend kéo mọi mốc về ngày 1 (kỳ lương tính theo tháng). Bật cờ này thì
   * giữ nguyên ngày, và tháng đó được tính lương cơ bản bình quân theo số công thực tế
   * trước/sau mốc — khỏi phải bù tay bằng truy tăng.
   */
  ap_dung_giua_thang?: boolean;
}

/** 7 khoản phụ cấp có thể bật/tắt riêng cho từng tháng */
export const ALLOWANCE_TOGGLES = [
  'transport', 'phone', 'housing', 'hazardous', 'lunch', 'parking', 'responsibility',
] as const;

export type AllowanceToggleKey = (typeof ALLOWANCE_TOGGLES)[number];

/**
 * Tuỳ chọn tính phụ cấp của một nhân viên trong một tháng.
 * Không có bản ghi = theo mặc định (có công thì tính, 0 công thì không).
 * Có bản ghi = HR quyết định rõ, khoản bật vẫn trả kể cả khi 0 công.
 */
export interface MonthlyAllowance extends Record<AllowanceToggleKey, boolean> {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  reason: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface MonthlyAllowancePayload extends Partial<Record<AllowanceToggleKey, boolean>> {
  employee: number;
  year: number;
  month: number;
  reason?: string;
}

export interface UpdateSalaryStandardWorkDaysPayload {
  standard_work_days_mode: 'DEFAULT' | 'FULL_MONTH';
}

export interface KPIRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  commission_amount: number;
  notes: string;
}

export interface PenaltyRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  reason: string;
  notes: string;
}

export interface BulkImportPenaltyRecord {
  employee_code: string;
  amount: number;
  reason: string;
}

export interface BulkImportPenaltySuccessItem {
  id: number;
  employee_code: string;
  employee_name: string;
  amount: number;
  reason: string;
}

export interface BulkImportPenaltyErrorItem {
  employee_code: string;
  error: string;
}

export interface BulkImportPenaltyResponse {
  success: BulkImportPenaltySuccessItem[];
  errors: BulkImportPenaltyErrorItem[];
}

export interface CommissionRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  notes: string;
}

export interface BulkImportCommissionRecord {
  employee_code: string;
  commission_amount: number;
}

export interface BulkImportCommissionResponse {
  success: { employee_code: string; employee_name: string; commission_amount: number; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface AdvanceRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  department_name: string | null;
  manager_name: string | null;
  start_date: string | null;
  basic_salary: string | number | null;
  region: string | null;
  bank_account: string | null;
  bank_name: string | null;
  year: number;
  month: number;
  amount: number;
  notes: string;
}

export interface BulkImportAdvanceRecord {
  employee_code: string;
  amount: number;
}

export interface BulkImportAdvanceResponse {
  success: { employee_code: string; employee_name: string; amount: number; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface OtherAllowanceRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  description: string;
  notes: string;
}

export interface BulkImportOtherAllowanceRecord {
  employee_code: string;
  amount: number;
  description: string;
}

export interface BulkImportOtherAllowanceResponse {
  success: { employee_code: string; employee_name: string; amount: number; description: string; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface MonthlyBonusRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  description: string;
  notes: string;
}

export interface BulkImportMonthlyBonusRecord {
  employee_code: string;
  amount: number;
  description: string;
}

export interface BulkImportMonthlyBonusResponse {
  success: { employee_code: string; employee_name: string; amount: number; description: string; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface ParkingAllowanceOverrideRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  notes: string;
}

export interface BulkImportParkingAllowanceRecord {
  employee_code: string;
  amount: number;
  notes: string;
}

export interface BulkImportParkingAllowanceResponse {
  success: { employee_code: string; employee_name: string; amount: number; notes: string; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface LunchAllowanceOverrideRecord {
  id: number;
  employee: number;
  employee_name: string;
  employee_code: string;
  year: number;
  month: number;
  amount: number;
  notes: string;
}

export interface BulkImportLunchAllowanceRecord {
  employee_code: string;
  amount: number;
  notes: string;
}

export interface BulkImportLunchAllowanceResponse {
  success: { employee_code: string; employee_name: string; amount: number; notes: string; created: boolean }[];
  errors:  { employee_code: string; error: string }[];
}

export interface SalaryDataMonthlySummary {
  year: number;
  month: number;
  department_id: number | null;
  legal_entity?: string | null;
  commission_total: number;
  penalty_total: number;
  advance_total: number;
  other_allowance_total: number;
  net_adjustment: number;
  commission_count: number;
  penalty_count: number;
  advance_count: number;
  other_allowance_count: number;
}

export interface OvertimeRateConfig {
  id: number;
  department_ids:    number[];
  department_names:  string[];
  position_ids:      number[];
  position_names:    string[];
  employee_ids:      number[];
  employee_names:    { id: number; name: string; code: string }[];
  apply_to_all:      boolean;
  calc_method:       'FIXED' | 'FROM_BASIC';
  rate_per_hour:     number;
  multiplier:        number;
  use_kpi:           boolean;
  kpi_multiplier:    number | null;
  kpi_rate_per_hour: number | null;
  kpi_threshold:     number;
  effective_from:    string;
  effective_to:      string | null;
  is_active:         boolean;
  notes:             string;
  created_at:        string;
  updated_at:        string;
}

export type OvertimeRateLevel = 'department' | 'position' | 'employee' | 'all';

export interface BulkSalaryConfigRecord {
  employee_code: string;
  effective_date: string;
  basic_salary?: number;
  salary_factor?: number;
  lunch_mode?: string;
  lunch_amount?: number;
  parking_mode?: string;
  parking_rate?: number;
  responsibility_mode?: string;
  responsibility_amount?: number;
  region?: string;
  insurance_mode?: string;
  insurance_override?: number;
  dependent_count?: number;
  union_fee?: number;
}

export interface BulkSalaryConfigResponse {
  success: { employee_code: string; employee_name: string }[];
  errors: { employee_code: string; error: string }[];
}

export interface SendDepartmentPayslipPayload {
  year: number;
  month: number;
  department_id: number;
  subject_template?: string;
  body_template?: string;
  /** HR đã xác nhận chốt lại bảng lương khi số liệu đã đổi so với bản đã chốt */
  confirm_refinalize?: boolean;
}

export interface SendDepartmentPayslipResponse {
  detail: string;
  batch_id: string;
  department_id: number;
  department_name: string;
  year: number;
  month: number;
  total: number;
  queued: number;
  skipped_no_email: number;
}

export interface DepartmentPayslipRecipient {
  employee_id: number;
  employee_code: string;
  employee_name: string;
  email: string;
  has_email: boolean;
  preview_subject: string;
  preview_body: string;
}

export interface DepartmentPayslipRecipientsResponse {
  year: number;
  month: number;
  department_id: number;
  department_name: string;
  total: number;
  can_send: number;
  no_email_count: number;
  recipients: DepartmentPayslipRecipient[];
}

export interface DepartmentPayslipEmailStatusItem {
  employee_id: number;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | null;
  processed_at: string | null;
  error_message: string | null;
  batch_id: string | null;
}

export interface DepartmentPayslipEmailStatusesResponse {
  statuses: DepartmentPayslipEmailStatusItem[];
}

export interface CompanyPayslipRecipientsResponse {
  year: number;
  month: number;
  total: number;
  can_send: number;
  no_email_count: number;
  recipients: DepartmentPayslipRecipient[];
}

export interface SendCompanyPayslipPayload {
  year: number;
  month: number;
  legal_entity?: string;
  subject_template?: string;
  body_template?: string;
  /** HR đã xác nhận chốt lại bảng lương khi số liệu đã đổi so với bản đã chốt */
  confirm_refinalize?: boolean;
}

export interface SendCompanyPayslipResponse {
  detail: string;
  batch_id: string;
  year: number;
  month: number;
  total: number;
  queued: number;
  skipped_no_email: number;
}

export interface PayslipEmailItem {
  employee_id: number;
  employee_code: string;
  employee_name: string;
  email: string;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';
  processed_at: string | null;
  error_message: string | null;
  retry_count: number;
}

export interface PayslipEmailBatchStatus {
  batch_id: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  total: number;
  sent: number;
  failed: number;
  pending: number;
  progress_pct: number;
  created_at: string;
  completed_at: string | null;
  emails: PayslipEmailItem[];
}

class SalaryService {
  async listSalaryDepartments(): Promise<Pick<Department, 'id' | 'name' | 'code'>[]> {
    const response = await managementApi.get('/api/v1/salary/records/departments/');
    return response.data;
  }

  async listSalaryLegalEntities(): Promise<Array<{ value: string; label: string }>> {
    const response = await managementApi.get('/api/v1/salary/records/legal-entities/');
    return response.data;
  }

  async getSalaryByDepartment(params: {
    year: number;
    month: number;
    department_id?: number;
    legal_entity?: string;
    employee_code?: string;
    /** 1 = bỏ qua bảng lương đã chốt, tính lại từ dữ liệu hiện tại để đối chiếu */
    refresh?: 1;
    /** working = chỉ người đang làm việc | left = chỉ người đã nghỉ | bỏ trống = tất cả */
    employment_filter?: 'working' | 'left';
  }): Promise<SalaryListResponse> {
    const response = await managementApi.get('/api-hrm/salary/department/', { params });
    return response.data;
  }

  /**
   * Chốt bảng lương tháng — chụp lại toàn bộ bảng lương vào DB.
   * Chốt cho tất cả nhân viên của tháng, không lọc theo phòng ban.
   * Chạy lại nhiều lần vô hại, mỗi lần ghi đè bằng số liệu tính từ dữ liệu hiện tại.
   */
  /**
   * Trạng thái chốt lương của tháng. Tách khỏi getSalaryByDepartment vì phía backend
   * phải tính lại toàn bộ để biết số liệu còn khớp bản đã chốt hay không.
   */
  async getSalaryFinalizeState(params: { year: number; month: number }): Promise<SalaryFinalizeState> {
    const response = await managementApi.get('/api-hrm/salary/finalize-state/', {
      params,
      timeout: 300000,
    });
    return response.data;
  }

  async finalizeSalaryMonth(params: { year: number; month: number }): Promise<FinalizeSalaryResponse> {
    // Duyệt toàn bộ nhân viên nên chậm hơn các POST khác, nới timeout.
    const response = await managementApi.post('/api-hrm/salary/finalize/', params, { timeout: 300000 });
    return response.data;
  }

  async updateSalaryFormula(
    employeeId: number,
    data: SalaryFormulaUpdateData
  ): Promise<Employee> {
    const response = await managementApi.patch(`/api-hrm/employees/${employeeId}/`, data);
    return response.data;
  }

  /**
   * Cấu hình lương đang áp dụng tại một ngày. Trả null khi nhân viên chưa có
   * cấu hình nào (backend trả 204) — client tự dựng giá trị mặc định.
   */
  async getEmployeeSalaryConfigEffective(
    employeeId: number,
    date?: string,
  ): Promise<EmployeeSalaryConfig | null> {
    const response = await managementApi.get('/api/v1/salary/employee-configs/effective/', {
      params: { employee: employeeId, ...(date ? { date } : {}) },
    });
    if (response.status === 204 || !response.data) return null;
    return response.data;
  }

  /**
   * Mốc cấu hình đang áp dụng (is_active) của một nhân viên.
   * Trả null khi chưa có mốc nào — backend trả 204.
   */
  async getActiveEmployeeSalaryConfig(employeeId: number): Promise<EmployeeSalaryConfig | null> {
    const response = await managementApi.get('/api/v1/salary/employee-configs/active/', {
      params: { employee: employeeId },
    });
    if (response.status === 204 || !response.data) return null;
    return response.data;
  }

  /** Tuỳ chọn tính phụ cấp của một nhân viên trong một kỳ; null nếu chưa khai. */
  async getMonthlyAllowance(
    employeeId: number, year: number, month: number,
  ): Promise<MonthlyAllowance | null> {
    const response = await managementApi.get('/api/v1/salary/monthly-allowances/', {
      params: { employee: employeeId, year, month },
    });
    const rows: MonthlyAllowance[] = Array.isArray(response.data)
      ? response.data
      : response.data.results ?? [];
    return rows[0] ?? null;
  }

  /** Tạo mới hoặc cập nhật tuỳ chọn phụ cấp của kỳ. */
  async saveMonthlyAllowance(
    payload: MonthlyAllowancePayload, existingId?: number,
  ): Promise<MonthlyAllowance> {
    if (existingId) {
      const response = await managementApi.patch(
        `/api/v1/salary/monthly-allowances/${existingId}/`, payload,
      );
      return response.data;
    }
    const response = await managementApi.post('/api/v1/salary/monthly-allowances/', payload);
    return response.data;
  }

  /** Xoá tuỳ chọn để kỳ đó quay về quy tắc mặc định. */
  async deleteMonthlyAllowance(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/monthly-allowances/${id}/`);
  }

  /**
   * Mốc đang áp dụng của nhiều nhân viên, một request cho cả trang danh sách.
   *
   * Danh sách trên trang cấu hình trước đây đọc lương từ hồ sơ nhân viên nên hiện số cũ
   * khi cấu hình đã đổi. Lấy theo `is_active` chứ không theo ngày: form này sửa mốc hiện
   * hành, không phải mốc của một kỳ đã qua.
   */
  async listActiveEmployeeSalaryConfigs(employeeIds: number[]): Promise<EmployeeSalaryConfig[]> {
    if (!employeeIds.length) return [];
    const response = await managementApi.get('/api/v1/salary/employee-configs/', {
      params: { employees: employeeIds.join(','), is_active: true, page_size: 200 },
    });
    return Array.isArray(response.data) ? response.data : response.data.results ?? [];
  }

  /** Lịch sử các mốc cấu hình của một nhân viên, mốc mới nhất trước. */
  async listEmployeeSalaryConfigs(employeeId: number): Promise<EmployeeSalaryConfig[]> {
    const response = await managementApi.get('/api/v1/salary/employee-configs/', {
      params: { employee: employeeId, page_size: 100 },
    });
    return Array.isArray(response.data) ? response.data : response.data.results ?? [];
  }

  /**
   * Mở một mốc hiệu lực mới. Backend tự đóng mốc đang mở và ghi đè mốc trùng ngày,
   * nên gọi lại nhiều lần với cùng `effective_from` là an toàn.
   */
  /**
   * Lưu cấu hình lương.
   *
   * Có `configId` thì PATCH vào đúng mốc đó — backend mới quyết định được là sửa đè,
   * dời mốc, hay mở mốc mới. POST luôn đi qua `create()` nên lúc nào cũng đẻ mốc mới,
   * kể cả khi HR chỉ sửa ngày hiệu lực của mốc vừa tạo.
   */
  async saveEmployeeSalaryConfig(
    payload: EmployeeSalaryConfigPayload,
    configId?: number | null,
  ): Promise<EmployeeSalaryConfig> {
    const response = configId
      ? await managementApi.patch(`/api/v1/salary/employee-configs/${configId}/`, payload)
      : await managementApi.post('/api/v1/salary/employee-configs/', payload);
    return response.data;
  }

  async updateSalaryRecordStandardWorkDays(
    payload: UpdateSalaryStandardWorkDaysPayload & { employee_id: number; year: number; month: number },
  ): Promise<SalaryRecord> {
    const response = await managementApi.patch('/api/v1/salary/records/standard-work-days/', payload);
    return response.data;
  }

  async getEmployeeSalaryConfig(employeeId: number): Promise<Employee> {
    const response = await managementApi.get(`/api-hrm/employees/${employeeId}/`);
    return response.data;
  }

  async listEmployeeSalaries(params: {
    page?: number;
    page_size?: number;
    search?: string;
    department?: number;
    employment_status?: string;
    ordering?: string;
  }): Promise<{
    count: number;
    next: string | null;
    previous: string | null;
    results: Employee[];
  }> {
    const response = await managementApi.get('/api-hrm/employees/', { params });
    return response.data;
  }

  async listKPIRecords(params: { year: number; month: number }): Promise<KPIRecord[]> {
    const response = await managementApi.get('/api/v1/salary/kpi-records/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updateKPIRecord(id: number, data: { commission_amount: number; notes?: string }): Promise<KPIRecord> {
    const response = await managementApi.patch(`/api/v1/salary/kpi-records/${id}/`, data);
    return response.data;
  }

  async deleteKPIRecord(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/kpi-records/${id}/`);
  }

  async listPenalties(params: { year: number; month: number }): Promise<PenaltyRecord[]> {
    const response = await managementApi.get('/api/v1/salary/penalties/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updatePenalty(id: number, data: { amount: number; reason: string; notes?: string }): Promise<PenaltyRecord> {
    const response = await managementApi.patch(`/api/v1/salary/penalties/${id}/`, data);
    return response.data;
  }

  async createPenalty(data: { employee: number; year: number; month: number; amount: number; reason?: string; notes?: string }): Promise<PenaltyRecord> {
    const response = await managementApi.post('/api/v1/salary/penalties/', data);
    return response.data;
  }

  async deletePenalty(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/penalties/${id}/`);
  }

  async bulkImportPenalties(params: {
    year: number;
    month: number;
    records: BulkImportPenaltyRecord[];
  }): Promise<BulkImportPenaltyResponse> {
    const response = await managementApi.post('/api/v1/salary/penalties/bulk-import/', params);
    return response.data;
  }

  async listCommissions(params: { year: number; month: number }): Promise<CommissionRecord[]> {
    const response = await managementApi.get('/api/v1/salary/commissions/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updateCommission(id: number, data: { amount: number; notes?: string }): Promise<CommissionRecord> {
    const response = await managementApi.patch(`/api/v1/salary/commissions/${id}/`, data);
    return response.data;
  }

  async createCommission(data: { employee: number; year: number; month: number; amount: number; notes?: string }): Promise<CommissionRecord> {
    const response = await managementApi.post('/api/v1/salary/commissions/', data);
    return response.data;
  }

  async deleteCommission(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/commissions/${id}/`);
  }

  async bulkImportCommissions(params: {
    year: number;
    month: number;
    records: BulkImportCommissionRecord[];
  }): Promise<BulkImportCommissionResponse> {
    const response = await managementApi.post('/api/v1/salary/commissions/bulk-import/', params);
    return response.data;
  }

  // --- OvertimeRateConfig ---

  async listOvertimeRates(level?: OvertimeRateLevel): Promise<OvertimeRateConfig[]> {
    const params = level ? { level } : {};
    const response = await managementApi.get('/api/v1/salary/overtime-rates/', { params });
    return response.data.results ?? response.data;
  }

  async createOvertimeRate(data: Omit<OvertimeRateConfig, 'id' | 'created_at' | 'updated_at'>): Promise<OvertimeRateConfig> {
    const response = await managementApi.post('/api/v1/salary/overtime-rates/', data);
    return response.data;
  }

  async updateOvertimeRate(id: number, data: Partial<Omit<OvertimeRateConfig, 'id' | 'created_at' | 'updated_at'>>): Promise<OvertimeRateConfig> {
    const response = await managementApi.patch(`/api/v1/salary/overtime-rates/${id}/`, data);
    return response.data;
  }

  async deleteOvertimeRate(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/overtime-rates/${id}/`);
  }

  async listAdvances(params: { year: number; month: number }): Promise<AdvanceRecord[]> {
    const response = await managementApi.get('/api/v1/salary/advances/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updateAdvance(id: number, data: { amount: number; notes?: string }): Promise<AdvanceRecord> {
    const response = await managementApi.patch(`/api/v1/salary/advances/${id}/`, data);
    return response.data;
  }

  async createAdvance(data: { employee: number; year: number; month: number; amount: number; notes?: string }): Promise<AdvanceRecord> {
    const response = await managementApi.post('/api/v1/salary/advances/', data);
    return response.data;
  }

  async deleteAdvance(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/advances/${id}/`);
  }

  async bulkImportAdvances(params: {
    year: number;
    month: number;
    records: BulkImportAdvanceRecord[];
  }): Promise<BulkImportAdvanceResponse> {
    const response = await managementApi.post('/api/v1/salary/advances/bulk-import/', params);
    return response.data;
  }

  async listOtherAllowances(params: { year: number; month: number }): Promise<OtherAllowanceRecord[]> {
    const response = await managementApi.get('/api/v1/salary/other-allowances/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updateOtherAllowance(id: number, data: { amount: number; description?: string; notes?: string }): Promise<OtherAllowanceRecord> {
    const response = await managementApi.patch(`/api/v1/salary/other-allowances/${id}/`, data);
    return response.data;
  }

  async createOtherAllowance(data: { employee: number; year: number; month: number; amount: number; description?: string; notes?: string }): Promise<OtherAllowanceRecord> {
    const response = await managementApi.post('/api/v1/salary/other-allowances/', data);
    return response.data;
  }

  async deleteOtherAllowance(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/other-allowances/${id}/`);
  }

  async bulkImportOtherAllowances(params: {
    year: number;
    month: number;
    records: BulkImportOtherAllowanceRecord[];
  }): Promise<BulkImportOtherAllowanceResponse> {
    const response = await managementApi.post('/api/v1/salary/other-allowances/bulk-import/', params);
    return response.data;
  }

  async listMonthlyBonuses(params: { year: number; month: number }): Promise<MonthlyBonusRecord[]> {
    const response = await managementApi.get('/api/v1/salary/monthly-bonuses/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async updateMonthlyBonus(id: number, data: { amount: number; description?: string; notes?: string }): Promise<MonthlyBonusRecord> {
    const response = await managementApi.patch(`/api/v1/salary/monthly-bonuses/${id}/`, data);
    return response.data;
  }

  async createMonthlyBonus(data: { employee: number; year: number; month: number; amount: number; description?: string; notes?: string }): Promise<MonthlyBonusRecord> {
    const response = await managementApi.post('/api/v1/salary/monthly-bonuses/', data);
    return response.data;
  }

  async deleteMonthlyBonus(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/monthly-bonuses/${id}/`);
  }

  async bulkImportMonthlyBonuses(params: {
    year: number;
    month: number;
    records: BulkImportMonthlyBonusRecord[];
  }): Promise<BulkImportMonthlyBonusResponse> {
    const response = await managementApi.post('/api/v1/salary/monthly-bonuses/bulk-import/', params);
    return response.data;
  }

  async listParkingAllowanceOverrides(params: { year: number; month: number }): Promise<ParkingAllowanceOverrideRecord[]> {
    const response = await managementApi.get('/api/v1/salary/parking-allowance-overrides/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async createParkingAllowanceOverride(data: {
    employee: number;
    year: number;
    month: number;
    amount: number;
    notes?: string;
  }): Promise<ParkingAllowanceOverrideRecord> {
    const response = await managementApi.post('/api/v1/salary/parking-allowance-overrides/', data);
    return response.data;
  }

  async updateParkingAllowanceOverride(id: number, data: { amount: number; notes?: string }): Promise<ParkingAllowanceOverrideRecord> {
    const response = await managementApi.patch(`/api/v1/salary/parking-allowance-overrides/${id}/`, data);
    return response.data;
  }

  async deleteParkingAllowanceOverride(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/parking-allowance-overrides/${id}/`);
  }

  async bulkImportParkingAllowanceOverrides(params: {
    year: number;
    month: number;
    records: BulkImportParkingAllowanceRecord[];
  }): Promise<BulkImportParkingAllowanceResponse> {
    const response = await managementApi.post('/api/v1/salary/parking-allowance-overrides/bulk-import/', params);
    return response.data;
  }

  async fillRemainingParkingAllowanceZero(params: { year: number; month: number }): Promise<{
    created_count: number;
    skipped_existing_count: number;
    errors: { employee_code: string; error: string }[];
  }> {
    const response = await managementApi.post('/api/v1/salary/parking-allowance-overrides/fill-remaining-zero/', params);
    return response.data;
  }

  async listLunchAllowanceOverrides(params: { year: number; month: number }): Promise<LunchAllowanceOverrideRecord[]> {
    const response = await managementApi.get('/api/v1/salary/lunch-allowance-overrides/', { params: { ...params, page_size: 500 } });
    return response.data.results ?? response.data;
  }

  async createLunchAllowanceOverride(data: {
    employee: number;
    year: number;
    month: number;
    amount: number;
    notes?: string;
  }): Promise<LunchAllowanceOverrideRecord> {
    const response = await managementApi.post('/api/v1/salary/lunch-allowance-overrides/', data);
    return response.data;
  }

  async updateLunchAllowanceOverride(id: number, data: { amount: number; notes?: string }): Promise<LunchAllowanceOverrideRecord> {
    const response = await managementApi.patch(`/api/v1/salary/lunch-allowance-overrides/${id}/`, data);
    return response.data;
  }

  async deleteLunchAllowanceOverride(id: number): Promise<void> {
    await managementApi.delete(`/api/v1/salary/lunch-allowance-overrides/${id}/`);
  }

  async bulkImportLunchAllowanceOverrides(params: {
    year: number;
    month: number;
    records: BulkImportLunchAllowanceRecord[];
  }): Promise<BulkImportLunchAllowanceResponse> {
    const response = await managementApi.post('/api/v1/salary/lunch-allowance-overrides/bulk-import/', params);
    return response.data;
  }

  async syncCurrentLunchAllowances(params: { year: number; month: number }): Promise<{
    created_count: number;
    skipped_existing_count: number;
    errors: { employee_code: string; error: string }[];
  }> {
    const response = await managementApi.post('/api/v1/salary/lunch-allowance-overrides/sync-current/', params);
    return response.data;
  }

  async bulkImportSalaryConfig(records: BulkSalaryConfigRecord[]): Promise<BulkSalaryConfigResponse> {
    const response = await managementApi.post('/api-hrm/employees/bulk-salary-config/', { records });
    return response.data;
  }

  async sendPayslipEmail(
    payload: { email: string; subject: string; body: string; employee_id: number; year: number; month: number; recipient_name?: string },
    options?: { timeoutMs?: number }
  ): Promise<{ detail: string }> {
    const response = await managementApi.post('/api/v1/salary/records/send-payslip-email/', payload, {
      timeout: options?.timeoutMs ?? 120000,
    });
    return response.data;
  }

  async sendDepartmentPayslipEmails(
    payload: SendDepartmentPayslipPayload,
    options?: { timeoutMs?: number }
  ): Promise<SendDepartmentPayslipResponse> {
    const response = await managementApi.post('/api/v1/salary/records/send-department-payslip-emails/', payload, {
      timeout: options?.timeoutMs ?? 30000,
    });
    return response.data;
  }

  async getDepartmentPayslipRecipients(params: {
    year: number;
    month: number;
    department_id: number;
  }): Promise<DepartmentPayslipRecipientsResponse> {
    const response = await managementApi.get('/api/v1/salary/records/department-payslip-recipients/', { params });
    return response.data;
  }

  async getDepartmentPayslipEmailStatuses(params: {
    year: number;
    month: number;
    department_id?: number;
    legal_entity?: string;
  }): Promise<DepartmentPayslipEmailStatusesResponse> {
    const response = await managementApi.get('/api/v1/salary/records/department-payslip-email-statuses/', { params });
    return response.data;
  }

  async getCompanyPayslipRecipients(params: {
    year: number;
    month: number;
    legal_entity?: string;
  }): Promise<CompanyPayslipRecipientsResponse> {
    const response = await managementApi.get('/api/v1/salary/records/company-payslip-recipients/', { params });
    return response.data;
  }

  async sendCompanyPayslipEmails(
    payload: SendCompanyPayslipPayload,
    options?: { timeoutMs?: number }
  ): Promise<SendCompanyPayslipResponse> {
    const response = await managementApi.post('/api/v1/salary/records/send-company-payslip-emails/', payload, {
      timeout: options?.timeoutMs ?? 30000,
    });
    return response.data;
  }

  async getPayslipEmailBatchStatus(batchId: string): Promise<PayslipEmailBatchStatus> {
    const response = await managementApi.get(`/api/v1/salary/records/payslip-email-batch/${batchId}/`);
    return response.data;
  }

  async getTotalSalarySummary(params: {
    year: number;
    month: number;
    department?: number;
    legal_entity?: string;
  }): Promise<{
    year: number;
    month: number;
    department_id: number | null;
    legal_entity?: string | null;
    total_luong_thuc_linh: number;
    total_con_phai_thanh_toan: number;
    total_thue_tncn: number;
    total_net_salary: number;
    employee_count: number;
  }> {
    const response = await managementApi.get('/api/v1/salary/records/total-summary/', { params });
    return response.data;
  }

  async getSalaryDataMonthlySummary(params: {
    year: number;
    month: number;
    department?: number;
    legal_entity?: string;
  }): Promise<SalaryDataMonthlySummary> {
    const response = await managementApi.get('/api/v1/salary/records/salary-data-monthly-summary/', { params });
    return response.data;
  }

  // --- Bonus Prediction ---

  async predictBonus(params: {
    scheme: 'fixed_3m_basic' | 'prorated' | 'custom';
    fixed_amount?: number;
    bonus_months?: number;
    department_id?: number;
    legal_entity?: string;
  }): Promise<{
    scheme: string;
    fixed_amount: number | null;
    bonus_months: number;
    department_filter: number | null;
    legal_entity_filter: string | null;
    total_employee_count: number;
    total_bonus: number;
    employees: Array<{
      employee_id: number;
      employee_code: string;
      employee_name: string;
      department: string;
      basic_salary: number;
      start_date: string | null;
      months_worked: number;
      is_over_1_year: boolean;
      scheme: string;
      bonus_amount: number;
      bonus_months: number;
      reason: string;
    }>;
    departments: Array<{
      department_id: number | null;
      department_name: string;
      employee_count: number;
      total_bonus: number;
      employees: Array<any>;
    }>;
    generated_at: string;
  }> {
    const response = await managementApi.post('/api/v1/salary/records/bonus-prediction/', params);
    return response.data;
  }
}

export const salaryService = new SalaryService();
export default salaryService;
