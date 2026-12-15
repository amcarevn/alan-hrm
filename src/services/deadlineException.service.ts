import { managementApi } from '../utils/api';

/** Loại đơn có hạn tạo/duyệt theo TB 0112/2026/TB-ELANI mục II — danh sách đầy đủ
 *  (kèm nhãn) lấy từ GET rules/ (`request_types`), không tự liệt kê ở web. */
export type DeadlineRequestType = 'LEAVE' | 'BUSINESS_TRIP' | 'LIVE' | 'OVERTIME' | 'OVERTIME_LIMIT';

export interface DeadlineExceptionGrant {
  id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  department_name: string | null;
  event_date: string;
  request_type: DeadlineRequestType;
  request_type_display: string;
  note: string;
  /** HCNS đã tick xác nhận mở khoá dù ngày đó đã có đơn cùng loại */
  overrode_existing_request?: boolean;
  granted_by_name: string | null;
  created_at: string;
  revoked_at: string | null;
  revoked_by_name: string | null;
}

/** Đơn đang chặn việc mở khoá — backend trả kèm lỗi 409 EXISTING_REQUEST. */
export interface BlockingRequest {
  event_id: number;
  request_code: string;
  status: string;
  status_label: string;
  direct_manager_approved: boolean;
  created_at: string | null;
  reason: string;
}

/** Kết quả mở khoá THEO DẢI NGÀY (gửi kèm end_date): mỗi ngày 1 lượt; ngày đã có đơn
 *  cùng loại bị bỏ qua và liệt kê ở `skipped`. */
export interface RangeGrantResult {
  mode: 'range';
  start_date: string;
  end_date: string;
  request_type: string;
  granted_count: number;
  skipped_count: number;
  granted: DeadlineExceptionGrant[];
  skipped: { event_date: string; existing: BlockingRequest }[];
}

export interface DeadlineTier {
  /** Số ngày nghỉ tối đa của bậc (null = từ bậc trước trở lên) */
  max_days: number | null;
  days_before: number;
  /** working = ngày làm việc (bỏ Chủ nhật + ngày lễ), calendar = ngày lịch */
  count: 'working' | 'calendar';
}

export interface DeadlineSection {
  half_day_hours?: number;
  cutoff_time?: string;
  sunday_cutoff_time?: string;
  tiers?: DeadlineTier[];
  hours_before_start?: number;
}

/** Tăng ca — QĐ 0112/2026/QĐ-ELANI (hrm/deadline_utils.py, hrm/overtime_rules.py). */
export interface OvertimeSection {
  hours_before_start?: number;
  day_off_days_before?: number;
  day_off_cutoff_time?: string;
  min_minutes?: number;
  max_hours_per_day?: number;
  manager_edit_cutoff_time?: string;
  saturday_manager_edit_until_sunday?: boolean;
  /** null = không giới hạn */
  facility_monthly_max_hours?: number | null;
  max_pay_percent_of_basic_salary?: number | null;
}

export interface DeadlineRules {
  event_date: string | null;
  /** false = phiên bản chính sách của ngày này chưa có quy tắc → không khoá hạn */
  enforced: boolean;
  /** flag = quá hạn vẫn tạo được (bắt nhập lý do, gắn nhãn "Quá hạn"); block = chặn cứng */
  enforcement?: 'flag' | 'block' | null;
  rules: {
    leave?: DeadlineSection;
    business_trip?: DeadlineSection;
    livestream?: DeadlineSection;
    overtime?: OvertimeSection;
  } | null;
  request_types: { value: DeadlineRequestType; label: string }[];
}

/** Lỗi BE dạng {error|detail} — không ghép cả `code`/`existing` vào câu báo lỗi. */
export const deadlineErrorMessage = (err: any, fallback: string): string =>
  err?.response?.data?.error || err?.response?.data?.detail || fallback;

class DeadlineExceptionService {
  /** Danh sách lượt mở khoá (mới nhất trước) — HCNS/Admin/người có quyền duyệt chấm công. */
  async list(params: {
    page: number;
    page_size: number;
    employee_id?: number;
    request_type?: string;
    search?: string;
    active?: boolean;
  }): Promise<{ count: number; results: DeadlineExceptionGrant[] }> {
    const { active, ...rest } = params;
    const response = await managementApi.get('/api-hrm/deadline-exceptions/', {
      params: { ...rest, ...(active ? { active: 1 } : {}) },
    });
    return response.data;
  }

  /** Mở khoá (hoặc cập nhật ghi chú nếu đã có đúng NV/ngày/loại đơn). Chỉ HCNS/Admin.
   *  - Không gửi `end_date` (hoặc = event_date): mở 1 ngày → `DeadlineExceptionGrant`.
   *  - `end_date` > `event_date`: mở cả dải → `RangeGrantResult`. */
  async create(data: {
    employee_id: number;
    event_date: string;
    end_date?: string;
    request_type: DeadlineRequestType;
    note?: string;
    /** Vẫn mở khoá dù ngày đó đã có đơn cùng loại — BE bắt buộc kèm `note`. */
    override_existing?: boolean;
  }): Promise<DeadlineExceptionGrant | RangeGrantResult> {
    const response = await managementApi.post('/api-hrm/deadline-exceptions/', data);
    return response.data;
  }

  /** Thu hồi = đánh dấu đã thu hồi (BE giữ lịch sử). */
  async revoke(id: number): Promise<void> {
    await managementApi.delete(`/api-hrm/deadline-exceptions/${id}/`);
  }

  /** Quy tắc hạn tạo/duyệt áp cho ngày `date` (mặc định hôm nay). */
  async rules(date?: string): Promise<DeadlineRules> {
    const response = await managementApi.get('/api-hrm/deadline-exceptions/rules/', {
      params: date ? { date } : {},
    });
    return response.data;
  }
}

export const deadlineExceptionService = new DeadlineExceptionService();
export default deadlineExceptionService;
