import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  MagnifyingGlassIcon,
  BuildingOfficeIcon,
  UserIcon,
  PencilIcon,
  XMarkIcon,
  CheckIcon,
  ArrowPathIcon,
  CurrencyDollarIcon,
  TableCellsIcon,
  ExclamationCircleIcon,
  FunnelIcon,
  EyeIcon,
  PrinterIcon,
  EnvelopeIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  QuestionMarkCircleIcon,
  LockClosedIcon,
  Cog6ToothIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { employeesAPI } from '../utils/api';
import type { EmployeeSalaryConfig, EmployeeSalaryConfigPayload,
  MonthlyAllowance, AllowanceToggleKey } from '../services/salary.service';
import type { Department, Employee } from '../utils/api';
import { salaryService, SalaryFormulaUpdateData, SalaryRecord, PenaltyRecord, CommissionRecord, type BulkSalaryConfigRecord, type PayslipEmailBatchStatus, type DepartmentPayslipRecipientsResponse, type CompanyPayslipRecipientsResponse, type SalaryFinalizeState, type MissingSnapshotEmployee } from '../services/salary.service';
import { SelectBox } from '../components/LandingLayout/SelectBox';
import { useLockBodyScroll } from '../hooks/useLockBodyScroll';
import { useAuth } from '../contexts/AuthContext';

const TABS = [
  { key: 'config', label: 'Cấu hình tính lương', icon: CurrencyDollarIcon },
  { key: 'view', label: 'Bảng lương', icon: TableCellsIcon },
];

const NO_LEGAL_ENTITY_FILTER = '__NO_LEGAL_ENTITY__';

/**
 * Khối thông báo trạng thái chốt lương, hiện trong hộp xác nhận gửi phiếu lương.
 *
 * Ba trường hợp:
 * - Chưa chốt: báo cho HR biết gửi email sẽ đồng thời chốt bảng lương.
 * - Đã chốt, số liệu còn khớp: yên tâm, email dùng đúng số đã chốt.
 * - Đã chốt nhưng số liệu đã đổi: bắt tick xác nhận mới cho gửi.
 */
const PayslipFinalizeNotice: React.FC<{
  state: SalaryFinalizeState | null;
  loading: boolean;
  month: number;
  year: number;
  confirmRefinalize: boolean;
  onChangeConfirmRefinalize: (value: boolean) => void;
}> = ({ state, loading, month, year, confirmRefinalize, onChangeConfirmRefinalize }) => {
  const monthLabel = `Tháng ${String(month).padStart(2, '0')}/${year}`;

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <ArrowPathIcon className="h-4 w-4 animate-spin" />
        Đang kiểm tra trạng thái chốt lương...
      </div>
    );
  }

  if (!state) return null;

  if (!state.is_finalized) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <div className="flex items-start gap-2">
          <LockClosedIcon className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-medium">Gửi email sẽ đồng thời chốt bảng lương {monthLabel}</div>
            <div className="mt-1 text-amber-700">
              Số liệu tháng này sẽ được lưu lại. Sau khi chốt, sửa cấu hình lương hay phụ cấp
              sẽ không còn làm thay đổi bảng lương tháng này nữa.
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!state.is_stale) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <div className="flex items-start gap-2">
          <LockClosedIcon className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <div>
            Bảng lương {monthLabel} đã chốt
            {state.finalized_at ? ` lúc ${formatFinalizedAt(state.finalized_at)}` : ''}. Email sẽ
            dùng đúng số liệu đã chốt.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <div className="flex items-start gap-2">
        <ExclamationCircleIcon className="h-4 w-4 mt-0.5 flex-shrink-0" />
        <div className="flex-1">
          <div className="font-medium">Số liệu đã thay đổi sau khi chốt</div>
          <div className="mt-1 text-red-700">
            Bảng lương {monthLabel} đã chốt
            {state.finalized_at ? ` lúc ${formatFinalizedAt(state.finalized_at)}` : ''}, nhưng có{' '}
            <strong>{state.changed_count}</strong> nhân viên đang cho ra số khác bản đã chốt — có
            người đã sửa cấu hình lương hoặc chốt lại công. Phải chốt lại thì email mới khớp.
          </div>
          {(state.missing_employees?.length ?? 0) > 0 && (
            <div className="mt-2">
              <div className="font-medium">
                Trong đó {state.missing_employees!.length} người không có trong bản chốt (sẽ không nhận
                được phiếu lương nếu không chốt lại):
              </div>
              <MissingSnapshotList items={state.missing_employees!} />
            </div>
          )}
          <label className="mt-2 flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmRefinalize}
              onChange={(event) => onChangeConfirmRefinalize(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-500"
            />
            <span className="font-medium">
              Tôi xác nhận chốt lại bảng lương {monthLabel} bằng số liệu hiện tại rồi gửi email.
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};

/** Danh sách người thuộc kỳ lương nhưng không có trong bản chốt. */
const MissingSnapshotList: React.FC<{ items: MissingSnapshotEmployee[] }> = ({ items }) => (
  <ul className="mt-1 list-disc pl-5 space-y-0.5">
    {items.map((item) => (
      <li key={item.employee_id}>
        <span className="font-medium">{item.employee_code}</span> {item.ho_va_ten}
        {item.phong_ban ? ` (${item.phong_ban})` : ''}
        {item.con_phai_thanh_toan != null ? ` — còn phải TT ${formatCurrency(item.con_phai_thanh_toan)}` : ''}
        {item.error ? <span className="text-red-600"> — lỗi tính lương: {item.error}</span> : null}
      </li>
    ))}
  </ul>
);

/** Hiển thị thời điểm chốt lương dạng "HH:MM dd/mm/yyyy". */
function formatFinalizedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(parsed.getHours())}:${pad(parsed.getMinutes())} ${pad(parsed.getDate())}/${pad(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
}

function getStandardWorkDays(year: number, month: number): number {
  const daysInMonth = new Date(year, month, 0).getDate();
  let sundays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(year, month - 1, d).getDay() === 0) sundays++;
  }
  return daysInMonth - sundays;
}

function getResolvedStandardWorkDays(record: Pick<SalaryRecord, 'year' | 'month'> & {
  standard_work_days_mode?: 'DEFAULT' | 'FULL_MONTH';
  standard_work_days_value?: number | null;
}, employee?: any): number {
  const daysInMonth = new Date(record.year, record.month, 0).getDate();
  const mode = employee?.standard_work_days_mode ?? record.standard_work_days_mode ?? 'DEFAULT';
  if (mode === 'FULL_MONTH') return daysInMonth;
  return getStandardWorkDays(record.year, record.month);
}

type SalaryTabKey = 'config' | 'view';

// ─── Tax Tooltip Component ───────────────────────────────────────────────────

// Registry toàn cục: chỉ 1 tooltip mở tại 1 thời điểm
let _closeActiveTaxTooltip: (() => void) | null = null;

interface TaxTooltipProps {
  taxDetail: TaxCalculationDetail;
  /** true nếu tăng ca của tháng này không tính vào thu nhập chịu thuế (từ 8/2026) */
  otExcluded?: boolean;
}

const TaxTooltip: React.FC<TaxTooltipProps> = ({ taxDetail, otExcluded }) => {
  const [showDetail, setShowDetail] = useState(false);
  const [popupStyle, setPopupStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const isFlatTaxExempt =
    taxDetail.taxMode === 'flat_10'
    && taxDetail.taxableIncome < FLAT_TAX_EXEMPT_THRESHOLD
    && taxDetail.totalTax <= 0;

  const close = React.useCallback(() => {
    setShowDetail(false);
    if (_closeActiveTaxTooltip === close) _closeActiveTaxTooltip = null;
  }, []);

  React.useEffect(() => () => { if (_closeActiveTaxTooltip === close) _closeActiveTaxTooltip = null; }, [close]);

  // Đóng khi scroll để tránh nhầm lẫn tooltip thuộc row nào
  React.useEffect(() => {
    if (!showDetail) return;
    const handleScroll = () => close();
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', handleScroll, { capture: true });
  }, [showDetail, close]);

  const handleOpen = () => {
    if (_closeActiveTaxTooltip && _closeActiveTaxTooltip !== close) _closeActiveTaxTooltip();
    if (!showDetail) {
      _closeActiveTaxTooltip = close;
      setPopupStyle({ visibility: 'hidden' });
      setShowDetail(true);
    } else {
      close();
    }
  };

  React.useLayoutEffect(() => {
    if (!showDetail || !popupRef.current || !btnRef.current) return;
    const btn = btnRef.current.getBoundingClientRect();
    const popH = popupRef.current.offsetHeight;
    const POPUP_W = 384;
    const MARGIN = 8;
    const left = Math.max(MARGIN, Math.min(btn.right - POPUP_W, window.innerWidth - POPUP_W - MARGIN));
    const spaceBelow = window.innerHeight - btn.bottom - MARGIN;
    const spaceAbove = btn.top - MARGIN;
    const top = spaceBelow >= popH ? btn.bottom + MARGIN
              : spaceAbove >= popH ? btn.top - popH - MARGIN
              : MARGIN;
    setPopupStyle({
      position: 'fixed', top, left, width: POPUP_W,
      maxHeight: `calc(100vh - ${top + MARGIN}px)`,
      visibility: 'visible',
    });
  }, [showDetail]);

  return (
    <div className="relative inline-block">
      <button
        ref={btnRef}
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 transition-colors"
        title="Xem chi tiết tính thuế"
      >
        <QuestionMarkCircleIcon className="h-4 w-4" />
      </button>
      {showDetail && createPortal(
        <>
          {/* Backdrop trong suốt để click ngoài đóng */}
          <div className="fixed inset-0 z-[99998]" onClick={close} />
          <div
            ref={popupRef}
            style={popupStyle}
            className="z-[99999] bg-white border border-gray-200 rounded-lg shadow-xl flex flex-col overflow-hidden"
          >
            <div className="flex-shrink-0 flex items-center justify-between border-b px-4 py-3">
              <h4 className="font-semibold text-gray-900">Chi tiết tính thuế TNCN</h4>
              <button onClick={close} className="text-gray-400 hover:text-gray-600">
                <XMarkIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              <div className="space-y-2 text-sm">
                <p className="text-xs text-indigo-700 bg-indigo-50 rounded px-2 py-1">
                  {taxDetail.taxMode === 'flat_10'
                    ? (isFlatTaxExempt
                        ? 'Thu nhập chịu thuế dưới 2.000.000đ/tháng nên không khấu trừ thuế TNCN 10%'
                        : 'Công thức: Thuế TNCN = 10% × Tổng thu nhập chịu thuế trong tháng')
                    : 'Công thức: Thuế TNCN = Σ(Thu nhập trong từng bậc × Thuế suất bậc đó)'}
                </p>
                <div className="flex justify-between">
                  <span className="text-gray-600">
                    Tổng thu nhập không tính phụ cấp ăn trưa{otExcluded ? ' và tăng ca' : ''}:
                  </span>
                  <span className="font-semibold">{formatCurrency(taxDetail.grossIncome)}</span>
                </div>
                {otExcluded && (
                  <p className="text-xs text-gray-400 -mt-1">
                    (Từ 08/2026, lương tăng ca không tính vào thu nhập chịu thuế TNCN)
                  </p>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">Trừ BHXH + BHYT + BHTN:</span>
                  <span className="font-semibold text-red-600">-{formatCurrency(taxDetail.insuranceDeduction)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Trừ giảm trừ bản thân:</span>
                  <span className="font-semibold text-red-600">-{formatCurrency(taxDetail.personalDeduction)}</span>
                </div>
                {taxDetail.dependentDeduction > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Trừ giảm trừ người phụ thuộc:</span>
                    <span className="font-semibold text-red-600">-{formatCurrency(taxDetail.dependentDeduction)}</span>
                  </div>
                )}
                <div className="border-t pt-2 flex justify-between">
                  <span className="font-semibold text-blue-700">Thu nhập tính thuế:</span>
                  <span className="font-bold text-blue-800">{formatCurrency(taxDetail.taxableIncome)}</span>
                </div>
              </div>
              <div className="border-t pt-3">
                <p className="font-semibold text-gray-900 text-xs mb-2">
                  {taxDetail.taxMode === 'flat_10' ? 'Chi tiết tính thuế 10%:' : 'Áp dụng bảng thuế lũy tiến:'}
                </p>
                {taxDetail.taxMode === 'flat_10' ? (
                  isFlatTaxExempt ? (
                    <div className="text-xs rounded-md border border-emerald-200 bg-emerald-50 px-2 py-2 text-emerald-700 flex items-center justify-between">
                      <span>Thu nhập chịu thuế dưới ngưỡng 2.000.000đ</span>
                      <span className="font-bold">{formatCurrency(0)}</span>
                    </div>
                  ) : (
                    <div className="text-xs rounded-md border border-gray-200 bg-gray-50 px-2 py-2 text-gray-700 flex items-center justify-between">
                      <span>10% × {formatCurrency(taxDetail.taxableIncome)}</span>
                      <span className="font-bold text-indigo-600">{formatCurrency(taxDetail.totalTax)}</span>
                    </div>
                  )
                ) : taxDetail.breakdown.length > 0 ? (
                  <div className="space-y-2 text-xs">
                    {taxDetail.breakdown.map((item) => (
                      <div key={item.bracketNumber} className="rounded-md border border-gray-200 bg-gray-50 px-2 py-2 text-gray-700">
                        <div className="font-medium text-gray-800">
                          Bậc {item.bracketNumber}: {formatCurrency(item.fromAmount)} đến{' '}
                          {item.toAmount === Number.POSITIVE_INFINITY ? 'trở lên' : formatCurrency(item.toAmount)} · thuế suất {item.rate}%
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <div className="text-gray-600">Thu nhập chịu thuế trong bậc</div>
                          <div className="font-semibold text-gray-800">{formatCurrency(item.taxableAmount)}</div>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <div className="text-gray-600">{formatCurrency(item.taxableAmount)} × {item.rate}%</div>
                          <div className="font-bold text-indigo-600">{formatCurrency(item.taxAmount)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">Thu nhập tính thuế không vượt ngưỡng chịu thuế, nên thuế TNCN = 0đ.</p>
                )}
              </div>
            </div>
            <div className="flex-shrink-0 border-t flex justify-between bg-indigo-50 px-4 py-3 rounded-b-lg">
              <span className="font-bold text-indigo-900">Tổng thuế TNCN:</span>
              <span className="font-bold text-indigo-900">{formatCurrency(taxDetail.totalTax)}</span>
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
};

// ─── Payslip Detail Modal ────────────────────────────────────────────────────

interface PayslipDetailModalProps {
  record: SalaryRecord;
  onClose: () => void;
  employee?: Employee;
  penalties?: PenaltyRecord[];
  commissions?: CommissionRecord[];
  onEmailQueued?: (employeeId: number) => void;
  onRecordUpdated?: (record: SalaryRecord) => void;
  /** Mở modal chọn khoản phụ cấp được tính cho kỳ này */
  onOpenAllowance?: () => void;
  /** Tháng đã chốt lương — khoá mọi thao tác sửa dữ liệu của kỳ */
  periodFinalized?: boolean;
}

const getSalesCommissionAmount = (record: SalaryRecord, commissions?: CommissionRecord[]) => {
  const commissionTotal = commissions?.reduce((sum, item) => {
    return item.employee === record.employee_id ? sum + toNumber(item.amount) : sum;
  }, 0) ?? 0;
  if (commissionTotal > 0) return commissionTotal;
  return (record as unknown as Record<string, number>)['luong_doanh_so'] ?? 0;
};

const PayslipDetailModal: React.FC<PayslipDetailModalProps> = ({ record, onClose, employee, penalties, commissions, onEmailQueued, onRecordUpdated, onOpenAllowance, periodFinalized }) => {
  useLockBodyScroll(true);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailAddr, setEmailAddr] = useState(employee?.personal_email ?? '');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [editingStandardWorkDays, setEditingStandardWorkDays] = useState(false);
  const [standardWorkDaysMode, setStandardWorkDaysMode] = useState<'DEFAULT' | 'FULL_MONTH'>(record.standard_work_days_mode ?? 'DEFAULT');
  const [savingStandardWorkDays, setSavingStandardWorkDays] = useState(false);
  const [standardWorkDaysError, setStandardWorkDaysError] = useState<string | null>(null);
  const stdDays = getResolvedStandardWorkDays(record, employee ?? null);
  const payslipComputation = calculatePayslipNetPayable(record, employee, commissions);
  const payrollTax = payslipComputation.payrollTax;
  const nptCount = payrollTax.dependentCount;
  const mucLuongDongBH = payrollTax.insuranceSalaryBase;
  const workdayBreakdown = getWorkdaySalaryBreakdown(record, employee);

  // Section III
  const luongNgayCongThucTe = soTheoBackend(record, 'luong_ngay_cong', workdayBreakdown.tongLuongNgayCong);
  const luongCongThuViec = workdayBreakdown.luongCongThuViec;
  const luongCongChinhThuc = workdayBreakdown.luongCongChinhThuc;
  const congThuViec = workdayBreakdown.congThuViec;
  const congChinhThuc = workdayBreakdown.congChinhThuc;
  const probationRatePercent = workdayBreakdown.probationRatePercent;
  const hasProbationDays = workdayBreakdown.hasProbationDays;
  const luongTangCa  = record.luong_tang_ca ?? 0;
  const luongTrucCa  = record.truc_toi ?? 0;
  const luongDoanhSo = getSalesCommissionAmount(record, commissions);
  const thuNhapKhac  = (record as unknown as Record<string, number>)['thu_nhap_khac'] ?? 0;
  const thuong       = (record as unknown as Record<string, number>)['thuong'] ?? 0;
  const tongLuongIII = luongNgayCongThucTe + luongDoanhSo + luongTangCa + luongTrucCa + thuNhapKhac;

  // Phiếu lương hiện ĐẦY ĐỦ mọi khoản, không giấu gì.
  //
  // Trước đây thưởng đã chi trước kỳ lương (vd thưởng lễ trả tay trước 02/09) bị
  // trừ khỏi cả hai vế thưởng và tạm ứng cho nhân viên khỏi thắc mắc "sao vừa
  // được thưởng vừa bị trừ". Nhưng giấu đi thì nhân viên không đối chiếu được
  // với số đã nhận, nên nay hiện nguyên cả hai vế.
  const tamUngGoc        = record.tam_ung ?? 0;
  const thuongHienThi    = thuong;
  const tamUngHienThi    = tamUngGoc;

  // Deductions: use saved payroll config if available, otherwise calculate from standard rates
  const savedAdjustments = employee ? (employee.salary_adjustments as Record<string, unknown> | undefined) : undefined;
  const savedConfig = savedAdjustments?.payroll_config as Record<string, unknown> | undefined;

  // Parking allowance: recalculate from policy if configured, else use stored value
  const savedParkingPolicyRaw = savedConfig?.parkingAllowancePolicy as Record<string, unknown> | undefined;
  const parkingPolicy: ParkingAllowancePolicy | null = savedParkingPolicyRaw
    ? {
        mode: savedParkingPolicyRaw.mode === 'daily' ? 'daily' : savedParkingPolicyRaw.mode === 'monthly' ? 'monthly' : 'none',
        daily_rate: toNumber(savedParkingPolicyRaw.daily_rate, 5000),
        monthly_rate: toNumber(savedParkingPolicyRaw.monthly_rate, 0),
      }
    : null;
  const phuCapGuiXe = soTheoBackend(record, 'phu_cap_gui_xe',
    parkingPolicy ? calculateParkingAllowance(parkingPolicy, record.ngay_cong) : 0);

  // Lunch allowance: recalculate from policy + actual work days
  const savedLunchPolicyRaw = (savedConfig?.lunchAllowancePolicy as Record<string, unknown> | undefined);
  const lunchPolicy: LunchAllowancePolicy | null = savedLunchPolicyRaw
    ? {
        mode: savedLunchPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
        fixed_amount: toNumber(savedLunchPolicyRaw.fixed_amount),
        amount_per_work_day: toNumber(savedLunchPolicyRaw.amount_per_work_day),
        monthly_cap: toNumber(savedLunchPolicyRaw.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP),
      }
    : null;
  const phuCapAnTrua = toNumber(
    (record as unknown as Record<string, unknown>)['phu_cap_an_trua'],
    lunchPolicy ? calculateLunchAllowance(lunchPolicy, record.tong_cong ?? 0, stdDays) : 0,
  );

  // Responsibility allowance: recalculate from policy
  const savedRespPolicyRaw = savedConfig?.responsibilityAllowancePolicy as Record<string, unknown> | undefined;
  const respPolicy: ResponsibilityAllowancePolicy | null = savedRespPolicyRaw
    ? {
        mode: savedRespPolicyRaw.mode === 'fixed' ? 'fixed' : savedRespPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'none',
        monthly_max: toNumber(savedRespPolicyRaw.monthly_max),
      }
    : null;
  // Tổng phụ cấp (IV) phải bằng đúng số backend đã chốt. Ba cột gửi xe / ăn trưa /
  // khác lấy thẳng từ dòng lương, còn trách nhiệm là PHẦN DƯ — backend gộp nó vào
  // tổng chứ không trả riêng.
  //
  // Trước đây trách nhiệm được dựng lại từ chính sách trong hồ sơ, còn "PC khác" chỉ
  // hấp thụ được phần thiếu (Math.max). Khi ba khoản kia cộng lại VƯỢT tổng đã chốt
  // thì IV phình ra, kéo công thức IX và XII trong file Excel sai theo — tháng 6/2026
  // có 2 ca, BS.Võ Thị Thu Sương lệch tới 40 triệu.
  const tongPhuCapIVDaChot = soTheoBackend(record, 'phu_cap', NaN);
  const phuCapKhacRemainder = soTheoBackend(record, 'phu_cap_khac', 0);
  const phuCapTrachNhiem = Number.isFinite(tongPhuCapIVDaChot)
    ? Math.max(tongPhuCapIVDaChot - phuCapGuiXe - phuCapAnTrua - phuCapKhacRemainder, 0)
    : (respPolicy ? calculateResponsibilityAllowance(respPolicy, record.tong_cong ?? 0, stdDays) : 0);
  const tongPhuCapIV = phuCapGuiXe + phuCapAnTrua + phuCapTrachNhiem + phuCapKhacRemainder;
  const tongThuNhapVI = tongLuongIII + tongPhuCapIV + thuongHienThi;

  const bhxh = payrollTax.socialInsurance;
  const bhyt = payrollTax.healthInsurance;
  const bhtn = payrollTax.unemploymentInsurance;
  const tongBH = payrollTax.insuranceTotal;
  const congDoan = toNumber((record as unknown as Record<string, number>)['cong_doan'], 
    (savedConfig?.deductions as Record<string, number> | undefined)?.unionFee ?? 0);
  const phatDiMuon = record.tong_phat ?? 0;
  const phatBienBan = record.tong_phat_bienban ?? 0;
  const tongGiamTruVII = tongBH + congDoan + phatDiMuon + phatBienBan;
  // Phần "giảm trừ khác" (không gồm bảo hiểm) hiển thị riêng ở Section V, trước mục Thưởng.
  const tongGiamTruKhacV = congDoan + phatDiMuon + phatBienBan;
  const dieuChinhVIII = (record as unknown as Record<string, number>)['dieu_chinh'] ?? 0;
  const truyTangHienThi = (record as unknown as Record<string, number>)['truy_tang'] ?? 0;
  const truyThuHienThi  = (record as unknown as Record<string, number>)['truy_thu'] ?? 0;
  const lyDoDieuChinh   = String((record as unknown as Record<string, unknown>)['ly_do_dieu_chinh'] ?? '');
  const tamUng = tamUngHienThi;
  const taxDetail = payrollTax.taxDetail;
  const thue = payrollTax.taxAmount;
  const contractStatusText = record.contract_status === 'THU_VIEC' ? 'Thử việc' : 'Chính thức';
  // Tính lại tại chỗ theo số đã ẩn thưởng-đã-trả. conPhaiTT ra đúng bằng
  // payslipComputation.conPhaiThanhToan vì thuongDaTraTruoc bị trừ ở cả hai vế.
  const luongThucLinh = tongThuNhapVI - tongGiamTruVII + dieuChinhVIII;
  const conPhaiTT = luongThucLinh - tamUng - thue;

  const fmt = (v: number) => v ? Math.round(v).toLocaleString('vi-VN') : '—';

  // Lương đổi giữa tháng: backend chỉ lưu MỘT mức bình quân (vd 11.951.220) — đúng tiền
  // nhưng nhân viên không tự kiểm được. Có `luong_theo_moc` thì hiện từng mức và công
  // thức từng đoạn; tiền từng đoạn đã làm tròn sẵn để cộng lại khớp đúng tổng.
  const luongTheoMoc = (record.luong_theo_moc ?? []).filter((d) => d.cong_thu_viec + d.cong_chinh_thuc > 0);
  const doiLuongGiuaThang = luongTheoMoc.length > 1;
  const ngayThang = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const khoangNgay = (d: { tu_ngay: string; den_ngay: string }) => `${ngayThang(d.tu_ngay)} – ${ngayThang(d.den_ngay)}`;
  const congThucDoan = (cong: number, muc: number, tyLe?: number) =>
    `${cong} công × ${fmt(muc)} / ${stdDays}${tyLe ? ` × ${tyLe}%` : ''}`;
  const dongCongThuc = (key: string, label: string, tien: number) => (
    <tr key={key} className="bg-gray-50">
      <td className="border border-gray-300 px-3 py-1" />
      <td className="border border-gray-300 py-1 pl-7 pr-3 text-xs text-gray-500">{label}</td>
      <td className="border border-gray-300 px-3 py-1 text-right text-xs text-gray-600">{fmt(tien)}</td>
    </tr>
  );

  const monthLabel =`Tháng ${String(record.month).padStart(2, '0')}.${record.year}`;

  useEffect(() => {
    setStandardWorkDaysMode((employee as { standard_work_days_mode?: 'DEFAULT' | 'FULL_MONTH' } | undefined)?.standard_work_days_mode ?? record.standard_work_days_mode ?? 'DEFAULT');
    setEditingStandardWorkDays(false);
    setStandardWorkDaysError(null);
  }, [record, employee]);

  const handlePrint = () => {
    window.print();
  };

  const buildEmailBody = () => {
    const fmtN = (v: number) => v ? Math.round(v).toLocaleString('vi-VN') + ' đ' : '—';
    const lines = [
      `Kính gửi ${record.ho_va_ten},`,
      '',
      `Phòng nhân sự trân trọng gửi phiếu lương ${monthLabel} của bạn.`,
      '',
      '════════════════════════════════════════',
      '  THÔNG TIN NHÂN VIÊN',
      '────────────────────────────────────────',
      `  Mã nhân viên      : ${record.ma_nv}`,
      `  Họ và tên         : ${record.ho_va_ten}`,
      `  Phòng ban          : ${record.phong_ban ?? '—'}`,
      `  Chức vụ            : ${record.vi_tri ?? '—'}`,
      `  HĐ lao động        : ${contractStatusText}`,
      '────────────────────────────────────────',
      '  THÔNG TIN CÔNG',
      '────────────────────────────────────────',
      `  Công chuẩn         : ${stdDays} công`,
      ...(doiLuongGiuaThang
        ? ['  Lương cơ bản       : thay đổi trong tháng',
           ...luongTheoMoc.map((d) => `  └─ ${khoangNgay(d)}  : ${fmtN(d.muc_luong)} (${d.cong_thu_viec + d.cong_chinh_thuc} công)`)]
        : []),
      `  Ngày công thực tế  : ${record.tong_cong}`,
      ...(hasProbationDays ? [`  Công TV / CT       : ${congThuViec} / ${congChinhThuc}`] : []),
      `  Giờ tăng ca        : ${record.so_gio_tang_ca ?? record.tang_ca ?? 0}`,
      '────────────────────────────────────────',
      '  CÁC KHOẢN THU NHẬP',
      '────────────────────────────────────────',
      `  Lương ngày công    : ${fmtN(luongNgayCongThucTe)}`,
      ...(doiLuongGiuaThang && !hasProbationDays
        ? luongTheoMoc.map((d) => `     · ${congThucDoan(d.cong_chinh_thuc, d.muc_luong)} = ${fmtN(d.tien_chinh_thuc)}`)
        : []),
      ...(hasProbationDays ? [`  └─ Lương công TV (${probationRatePercent}%) : ${fmtN(luongCongThuViec)}`] : []),
      ...(hasProbationDays && doiLuongGiuaThang
        ? luongTheoMoc.filter((d) => d.cong_thu_viec > 0)
            .map((d) => `     · ${congThucDoan(d.cong_thu_viec, d.muc_luong, probationRatePercent)} = ${fmtN(d.tien_thu_viec)}`)
        : []),
      ...(hasProbationDays ? [`  └─ Lương công CT    : ${fmtN(luongCongChinhThuc)}`] : []),
      ...(hasProbationDays && doiLuongGiuaThang
        ? luongTheoMoc.filter((d) => d.cong_chinh_thuc > 0)
            .map((d) => `     · ${congThucDoan(d.cong_chinh_thuc, d.muc_luong)} = ${fmtN(d.tien_chinh_thuc)}`)
        : []),
      ...(luongDoanhSo ? [`  Lương doanh số     : ${fmtN(luongDoanhSo)}`] : []),
      ...(luongTangCa ? [`  Lương tăng ca      : ${fmtN(luongTangCa)}`] : []),
      ...(luongTrucCa ? [`  Lương trực ca      : ${fmtN(luongTrucCa)}`] : []),
      ...(thuNhapKhac ? [`  Thu nhập khác      : ${fmtN(thuNhapKhac)}`] : []),
      ...(thuongHienThi ? [`  Thưởng             : ${fmtN(thuongHienThi)}`] : []),
      ...(truyTangHienThi ? [`  Truy tăng          : ${fmtN(truyTangHienThi)}`] : []),
      ...(truyThuHienThi ? [`  Truy thu           : -${fmtN(truyThuHienThi)}`] : []),
      '────────────────────────────────────────',
      '  CÁC KHOẢN PHỤ CẤP',
      '────────────────────────────────────────',
      ...(phuCapGuiXe ? [`  Phụ cấp gửi xe     : ${fmtN(phuCapGuiXe)}`] : []),
      ...(phuCapAnTrua ? [`  Phụ cấp ăn trưa    : ${fmtN(phuCapAnTrua)}`] : []),
      ...(phuCapTrachNhiem ? [`  Phụ cấp trách nhiệm: ${fmtN(phuCapTrachNhiem)}`] : []),
      ...(phuCapKhacRemainder ? [`  Phụ cấp khác       : ${fmtN(phuCapKhacRemainder)}`] : []),
      `  Tổng thu nhập      : ${fmtN(tongThuNhapVI)}`,
      '────────────────────────────────────────',
      '  CÁC KHOẢN KHẤU TRỪ',
      '────────────────────────────────────────',
      `  BHXH               : -${fmtN(bhxh)}`,
      `  BHYT               : -${fmtN(bhyt)}`,
      `  BHTN               : -${fmtN(bhtn)}`,
      ...(congDoan ? [`  Công đoàn          : -${fmtN(congDoan)}`] : []),
      ...(phatDiMuon ? [`  Phạt đi muộn       : -${fmtN(phatDiMuon)}`] : []),
      ...(phatBienBan ? [`  Phạt (biên bản)    : -${fmtN(phatBienBan)}`] : []),
      ...(thue ? [`  Thuế TNCN          : -${fmtN(thue)}`] : []),
      ...(tamUng ? [`  Tạm ứng            : -${fmtN(tamUng)}`] : []),
      '════════════════════════════════════════',
      `  LƯƠNG THỰC LĨNH    : ${fmtN(luongThucLinh)}`,
      `  CÒN PHẢI TT        : ${fmtN(conPhaiTT)}`,
      '════════════════════════════════════════',
      '',
      // Giải thích căn cứ tính thuế. Nêu rõ "trên TOÀN BỘ" vì cách nói quen thuộc
      // "thuế 10% trên 5 triệu" rất dễ bị hiểu thành 10% của phần vượt 5 triệu.
      '  CĂN CỨ TÍNH THUẾ TNCN',
      '────────────────────────────────────────',
      `  Thu nhập chịu thuế : ${fmtN(payrollTax.grossIncomeForTax)}`,
      ...(payrollTax.taxDetail.taxMode === 'flat_10'
        ? (thue
            ? [
                '  Cách tính          : khấu trừ 10% trên TOÀN BỘ thu nhập chịu thuế,',
                '                       áp dụng khi thu nhập từ 5.000.000đ trở lên.',
              ]
            : [
                '  Cách tính          : MIỄN khấu trừ, do thu nhập chịu thuế dưới',
                '                       ngưỡng 5.000.000đ.',
              ])
        : [
            '  Cách tính          : biểu thuế luỹ tiến từng phần.',
            `  Giảm trừ bản thân  : ${fmtN(payrollTax.taxDetail.personalDeduction)}`,
            ...(payrollTax.taxDetail.dependentDeduction
              ? [`  Giảm trừ NPT       : ${fmtN(payrollTax.taxDetail.dependentDeduction)} (${nptCount} người)`]
              : []),
            `  Thu nhập tính thuế : ${fmtN(payrollTax.taxDetail.taxableIncome)}`,
          ]),
      '',
      'Nếu có thắc mắc về bảng lương, vui lòng liên hệ phòng Nhân sự.',
      '',
      'Trân trọng,',
      'Phòng Nhân sự',
    ];
    return lines.join('\n');
  };

    const escapeHtml = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

    const defaultEmailSubject = `[Phiếu lương] ${monthLabel} - ${record.ho_va_ten}`;
    const defaultEmailBody = buildEmailBody();

    const buildEmailPreviewHtml = (subject: string, body: string) => {
    const logoUrl = 'https://hr.elani.com.vn/elani-logo-gold.png';
    const bannerUrl = 'https://s3.cloudfly.vn/alan/hrm/banner-email.jpg';
    const safeSubject = escapeHtml(subject);
    const safeBody = escapeHtml(body).replace(/\n/g, '<br>');

    return `
  <!DOCTYPE html>
  <html>
  <head><meta charset="utf-8"></head>
  <body style="font-family: Arial, sans-serif; font-size: 14px; color: #333; margin: 0; padding: 0; background-color: #f8fafc;">
  <table style="width: 100%; border-collapse: collapse;" cellpadding="0" cellspacing="0" role="presentation">
    <tr>
      <td align="center" style="padding: 20px 12px;">
        <table style="width: 100%; max-width: 640px; border-collapse: collapse; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.06);" cellpadding="0" cellspacing="0" role="presentation">
          <tr>
            <td style="padding: 0;">
              <img src="${bannerUrl}" alt="Payslip Banner" style="width: 100%; max-width: 640px; display: block;">
            </td>
          </tr>
          <tr>
            <td style="padding: 24px;">
              <p style="margin: 0 0 12px;">Kính gửi Anh/Chị,</p>
              <p style="margin: 0 0 12px;">Phòng Hành chính Nhân sự gửi Anh/Chị phiếu lương với thông tin chi tiết như bên dưới.</p>

              <p style="color: #1a73e8; font-weight: 700; margin: 16px 0 8px;">${safeSubject}</p>
              <div style="background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; line-height: 1.65; color: #111827;">
                ${safeBody}
              </div>

              <p style="margin: 16px 0 0;">Nếu cần hỗ trợ thêm, Anh/Chị vui lòng phản hồi email này hoặc liên hệ Phòng HCNS.</p>
              <p style="margin: 12px 0 0;">Trân trọng!</p>

              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
              <table style="border-collapse: collapse;" role="presentation">
                <tr>
                  <td style="width: 96px; vertical-align: middle; padding-right: 16px;">
                    <table role="presentation" style="border-collapse: collapse;"><tr><td bgcolor="#730A40" style="background-color: #730A40; border-radius: 8px; padding: 8px 10px;"><img src="${logoUrl}" alt="ELANI BEAUTY MEDICAL CLINIC Logo" style="width: 76px; display: block;"></td></tr></table>
                  </td>
                  <td style="vertical-align: middle; color: #666; font-size: 13px; line-height: 1.5;">
                    <strong>Phòng HCNS - ELANI BEAUTY MEDICAL CLINIC</strong><br>
                    Địa chỉ: Số 167 Trung Kính, Yên Hòa, Hà Nội<br>
                    SĐT: 0936.004.735
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
  </body>
  </html>`;
    };

    const previewSubject = emailSubject || defaultEmailSubject;
    const previewBody = emailBody || defaultEmailBody;
    const emailPreviewHtml = buildEmailPreviewHtml(previewSubject, previewBody);

  const handleOpenEmailModal = () => {
    setEmailAddr(employee?.personal_email ?? '');
    setEmailSubject(defaultEmailSubject);
    setEmailBody(defaultEmailBody);
    setEmailResult(null);
    setEmailModalOpen(true);
  };

  const handleConfirmSendEmail = async () => {
    if (!emailAddr.trim()) return;
    if (!emailSubject.trim() || !emailBody.trim()) {
      setEmailResult({ ok: false, msg: 'Tiêu đề và nội dung email không được để trống.' });
      return;
    }
    setEmailSending(true);
    setEmailResult(null);
    try {
      await salaryService.sendPayslipEmail(
        {
          email: emailAddr.trim(),
          subject: emailSubject.trim(),
          body: emailBody.trim(),
          employee_id: record.employee_id,
          year: record.year,
          month: record.month,
          recipient_name: record.ho_va_ten,
        },
        { timeoutMs: 180000 }
      );
      onEmailQueued?.(record.employee_id);
      setEmailModalOpen(false);
      setEmailResult({ ok: true, msg: `Đã xếp hàng gửi phiếu lương đến ${emailAddr.trim()}.` });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? 'Gửi email thất bại.';
      setEmailResult({ ok: false, msg });
    } finally {
      setEmailSending(false);
    }
  };

  const resolvedStandardWorkDays = getResolvedStandardWorkDays(record, employee ?? null);

  const handleSaveStandardWorkDays = async () => {
    setSavingStandardWorkDays(true);
    setStandardWorkDaysError(null);
    try {
      const updatedRecord = await salaryService.updateSalaryRecordStandardWorkDays({
        employee_id: record.employee_id,
        year: record.year,
        month: record.month,
        standard_work_days_mode: standardWorkDaysMode,
      });
      onRecordUpdated?.(updatedRecord);
      setEditingStandardWorkDays(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? 'Cập nhật công chuẩn thất bại.';
      setStandardWorkDaysError(msg);
    } finally {
      setSavingStandardWorkDays(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — sticky */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-indigo-50 rounded-t-xl print:hidden">
          <div>
            <h2 className="text-base font-bold text-indigo-800 uppercase tracking-wide">
              Phiếu thanh toán lương {monthLabel}
            </h2>
            <p className="text-sm text-indigo-600 mt-0.5">{record.ho_va_ten} · {record.ma_nv}</p>
            <p className="text-xs text-indigo-500 mt-0.5">Trạng thái hợp đồng: {contractStatusText}</p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAllowance && (
              <button
                onClick={onOpenAllowance}
                disabled={periodFinalized}
                className="p-2 rounded-lg text-gray-500 hover:bg-amber-100 hover:text-amber-700 transition-colors disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-500 disabled:cursor-not-allowed"
                title={periodFinalized
                  ? 'Tháng đã chốt lương nên không sửa được phụ cấp'
                  : 'Chọn khoản phụ cấp được tính cho tháng này'}
              >
                <Cog6ToothIcon className="h-5 w-5" />
              </button>
            )}
            <button
              onClick={() => setEditingStandardWorkDays((prev) => !prev)}
              className="p-2 rounded-lg text-gray-500 hover:bg-amber-100 hover:text-amber-700 transition-colors"
              title="Sửa công chuẩn tính lương"
            >
              <PencilIcon className="h-5 w-5" />
            </button>
            <button
              onClick={handleOpenEmailModal}
              className="p-2 rounded-lg text-gray-500 hover:bg-blue-100 hover:text-blue-700 transition-colors"
              title="Gửi phiếu lương qua email"
            >
              <EnvelopeIcon className="h-5 w-5" />
            </button>
            <button
              onClick={handlePrint}
              className="p-2 rounded-lg text-gray-500 hover:bg-indigo-100 hover:text-indigo-700 transition-colors"
              title="In phiếu lương"
            >
              <PrinterIcon className="h-5 w-5" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-gray-500 hover:bg-red-100 hover:text-red-600 transition-colors"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {editingStandardWorkDays && (
          <div className="flex-shrink-0 border-b border-amber-100 bg-amber-50 px-6 py-4 print:hidden">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-800">Chỉnh sửa công chuẩn</p>
                <p className="text-xs text-amber-700 mt-1">
                  Công chuẩn hiện tại: {formatNumber(resolvedStandardWorkDays)} công
                </p>
                <p className="text-xs text-amber-600 mt-1">
                  Chọn <span className="font-medium">Full số ngày trong tháng</span> hoặc <span className="font-medium">Mặc định</span>.
                </p>
              </div>
              <button
                onClick={() => setEditingStandardWorkDays(false)}
                className="text-amber-700 hover:text-amber-900"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <label className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${standardWorkDaysMode === 'FULL_MONTH' ? 'border-amber-400 bg-white' : 'border-amber-200 bg-white/70'}`}>
                <input
                  type="radio"
                  name="standard-work-days-mode"
                  checked={standardWorkDaysMode === 'FULL_MONTH'}
                  onChange={() => setStandardWorkDaysMode('FULL_MONTH')}
                />
                <span>Full số ngày trong tháng</span>
              </label>
              <label className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${standardWorkDaysMode === 'DEFAULT' ? 'border-amber-400 bg-white' : 'border-amber-200 bg-white/70'}`}>
                <input
                  type="radio"
                  name="standard-work-days-mode"
                  checked={standardWorkDaysMode === 'DEFAULT'}
                  onChange={() => setStandardWorkDaysMode('DEFAULT')}
                />
                <span>Mặc định</span>
              </label>
            </div>

            {standardWorkDaysError && (
              <p className="mt-3 text-sm text-red-600">{standardWorkDaysError}</p>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveStandardWorkDays}
                disabled={savingStandardWorkDays}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <CheckIcon className="h-4 w-4" />
                {savingStandardWorkDays ? 'Đang lưu...' : 'Lưu công chuẩn'}
              </button>
              <button
                type="button"
                onClick={() => setEditingStandardWorkDays(false)}
                className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100"
              >
                Hủy
              </button>
            </div>
          </div>
        )}

        {/* Payslip body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-3 py-2 text-center text-xs font-semibold text-gray-600 w-10">STT</th>
                <th className="border border-gray-300 px-3 py-2 text-left text-xs font-semibold text-gray-600">DANH MỤC</th>
                <th className="border border-gray-300 px-3 py-2 text-right text-xs font-semibold text-gray-600 w-36">TIỀN LƯƠNG</th>
              </tr>
            </thead>
            <tbody>
              {/* Section I */}
              <tr className="bg-indigo-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-indigo-700">I</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-indigo-700" colSpan={2}>THÔNG TIN NHÂN VIÊN</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">1</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Mã nhân viên</td>
                <td className="border border-gray-300 px-3 py-2 text-right font-mono text-gray-800">{record.ma_nv}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">2</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Họ và tên</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{record.ho_va_ten}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">3</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Phòng ban</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{record.phong_ban ?? '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">4</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Chức vụ</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{record.vi_tri ?? '—'}</td>
              </tr>

              {/* Section II */}
              <tr className="bg-indigo-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-indigo-700">II</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-indigo-700" colSpan={2}>THÔNG TIN TÍNH LƯƠNG</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">5</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Công chuẩn tính lương</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{stdDays} công</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">6</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">
                  Lương cơ bản
                  {doiLuongGiuaThang && <span className="block text-xs text-amber-700">Thay đổi trong tháng</span>}
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right font-medium text-gray-800">
                  {doiLuongGiuaThang
                    ? luongTheoMoc.map((d) => fmt(d.muc_luong)).join(' → ')
                    : fmt(record.luong_co_ban)}
                </td>
              </tr>
              {doiLuongGiuaThang && luongTheoMoc.map((d, i) => (
                <tr key={`moc-${d.tu_ngay}`}>
                  <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">6{'abcdefgh'[i]}</td>
                  <td className="border border-gray-300 px-3 py-2 text-gray-700">
                    Từ {khoangNgay(d)} ({d.cong_thu_viec + d.cong_chinh_thuc} công)
                  </td>
                  <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{fmt(d.muc_luong)}</td>
                </tr>
              ))}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">7</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Ngày công thực tế</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{record.tong_cong}</td>
              </tr>
              {hasProbationDays && (
                <tr>
                  <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">7a</td>
                  <td className="border border-gray-300 px-3 py-2 text-gray-700">Công thử việc / công chính thức</td>
                  <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{congThuViec} / {congChinhThuc}</td>
                </tr>
              )}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">8</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Số giờ tăng ca</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{record.so_gio_tang_ca ?? record.tang_ca ?? 0}</td>
              </tr>

              {/* Section III */}
              <tr className="bg-blue-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-blue-700">III</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-blue-700" colSpan={2}>CÁC KHOẢN LƯƠNG TRONG THÁNG</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">9</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương ngày công thực tế</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{fmt(luongNgayCongThucTe)}</td>
              </tr>
              {doiLuongGiuaThang && !hasProbationDays && luongTheoMoc.map((d) =>
                dongCongThuc(`ct-${d.tu_ngay}`, congThucDoan(d.cong_chinh_thuc, d.muc_luong), d.tien_chinh_thuc))}
              {hasProbationDays && (
                <>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">9a</td>
                    <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương công thử việc ({probationRatePercent}%)</td>
                    <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{fmt(luongCongThuViec)}</td>
                  </tr>
                  {doiLuongGiuaThang && luongTheoMoc.filter((d) => d.cong_thu_viec > 0).map((d) =>
                    dongCongThuc(`tv-${d.tu_ngay}`, congThucDoan(d.cong_thu_viec, d.muc_luong, probationRatePercent), d.tien_thu_viec))}
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">9b</td>
                    <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương công chính thức</td>
                    <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{fmt(luongCongChinhThuc)}</td>
                  </tr>
                  {doiLuongGiuaThang && luongTheoMoc.filter((d) => d.cong_chinh_thuc > 0).map((d) =>
                    dongCongThuc(`ct-${d.tu_ngay}`, congThucDoan(d.cong_chinh_thuc, d.muc_luong), d.tien_chinh_thuc))}
                </>
              )}
              {doiLuongGiuaThang && (
                <tr>
                  <td className="border border-gray-300 px-3 py-2 text-center text-gray-400">*</td>
                  <td className="border border-gray-300 px-3 py-2 text-xs text-gray-500" colSpan={2}>
                    Ghi chú: Lương thay đổi từ ngày {luongTheoMoc.slice(1).map((d) => ngayThang(d.tu_ngay)).join(', ')} — công
                    trước ngày đổi tính theo mức lương cũ, từ ngày đổi tính theo mức lương mới (lương 1 công = mức lương / {stdDays} công chuẩn).
                  </td>
                </tr>
              )}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">10</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương doanh số</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{luongDoanhSo ? fmt(luongDoanhSo) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">11</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương tăng ca</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{luongTangCa ? fmt(luongTangCa) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">12</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Lương trực ca</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{luongTrucCa ? fmt(luongTrucCa) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">13</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Thu nhập khác</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{thuNhapKhac ? fmt(thuNhapKhac) : '—'}</td>
              </tr>

              {/* Section IV */}
              <tr className="bg-green-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-green-700">IV</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-green-700" colSpan={2}>CÁC KHOẢN PHỤ CẤP</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">14</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">
                  {parkingPolicy?.mode === 'daily'
                    ? `Phụ cấp gửi xe (${Math.ceil(record.ngay_cong)} ngày × ${parkingPolicy.daily_rate.toLocaleString('vi-VN')}đ)`
                    : parkingPolicy?.mode === 'monthly'
                    ? 'Phụ cấp gửi xe (vé tháng)'
                    : 'Phụ cấp gửi xe'}
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{phuCapGuiXe ? fmt(phuCapGuiXe) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">15</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">
                  {lunchPolicy?.mode === 'actual_working_day'
                    ? `Phụ cấp ăn trưa (${record.tong_cong ?? 0}/${stdDays} công × ${Math.round(Math.min(toNumber(lunchPolicy.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP), MAX_LUNCH_ALLOWANCE_CAP) / stdDays).toLocaleString('vi-VN')}đ)`
                    : 'Phụ cấp ăn trưa'}
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{phuCapAnTrua ? fmt(phuCapAnTrua) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-400">*</td>
                <td className="border border-gray-300 px-3 py-2 text-xs text-gray-500" colSpan={2}>
                  Ghi chú: Phụ cấp ăn trưa được cộng vào tổng thu nhập (VI) nhưng không dùng để tính thuế TNCN.
                </td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">16</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">
                  {respPolicy?.mode === 'actual_working_day'
                    ? `Phụ cấp trách nhiệm (${record.tong_cong ?? 0}/${stdDays} công × ${Math.round(respPolicy.monthly_max / stdDays).toLocaleString('vi-VN')}đ)`
                    : 'Phụ cấp trách nhiệm / chức vụ'}
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{phuCapTrachNhiem ? fmt(phuCapTrachNhiem) : '—'}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">17</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Phụ cấp khác</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{phuCapKhacRemainder ? fmt(phuCapKhacRemainder) : '—'}</td>
              </tr>

              {/* Section V - Các khoản giảm trừ khác (công đoàn, phạt) - đưa lên trước Thưởng.
                  Mức lương đóng BH/BHXH KHÔNG nằm ở đây, giữ nguyên sau mục Thưởng (xem Section VIII). */}
              <tr className="bg-red-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-red-700">V</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-red-700" colSpan={2}>CÁC KHOẢN GIẢM TRỪ KHÁC</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">18</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Công đoàn</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-red-600">{fmt(congDoan)}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">19</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Phạt đi muộn + phạt biên bản</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-red-600">{(phatDiMuon + phatBienBan) > 0 ? fmt(phatDiMuon + phatBienBan) : '—'}</td>
              </tr>
              <tr className="bg-red-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-semibold text-red-700" colSpan={2}>
                  <span className="text-xs">Tổng giảm trừ khác (V)</span>
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right font-semibold text-red-700">{fmt(tongGiamTruKhacV)}</td>
              </tr>

              {/* Thưởng và Điều chỉnh lương: hiện đầy đủ trên phiếu. Thưởng nằm trong
                  TỔNG THU NHẬP (VI); điều chỉnh cộng thẳng vào LƯƠNG THỰC LĨNH. */}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">20</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Thưởng</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{thuongHienThi ? fmt(thuongHienThi) : '—'}</td>
              </tr>

              {/* Section VI */}
              <tr className="bg-indigo-100">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-indigo-800">VI</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-indigo-800">TỔNG THU NHẬP</td>
                <td className="border border-gray-300 px-3 py-2 text-right font-bold text-indigo-800">{fmt(tongThuNhapVI)}</td>
              </tr>

              {/* Section VII - Các khoản bảo hiểm */}
              <tr className="bg-red-50">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-red-700">VII</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-red-700" colSpan={2}>CÁC KHOẢN BẢO HIỂM</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">21</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">Mức lương đóng BH</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-800">{fmt(mucLuongDongBH)}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">22</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">BHXH (10.5%)</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-red-600">{fmt(tongBH)}</td>
              </tr>

              {/* Điều chỉnh lương kỳ này — đặt ngay trước Lương thực lĩnh vì nó cộng
                  thẳng vào đó. Truy tăng hiện số dương, truy thu hiện số âm. */}
              {(truyTangHienThi > 0 || truyThuHienThi > 0) && (
                <tr>
                  <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">23</td>
                  <td className="border border-gray-300 px-3 py-2 text-gray-700">
                    Điều chỉnh lương
                    {truyTangHienThi > 0 && truyThuHienThi > 0 && (
                      <span className="text-xs text-gray-500"> (truy tăng {fmt(truyTangHienThi)} − truy thu {fmt(truyThuHienThi)})</span>
                    )}
                    {lyDoDieuChinh && <span className="text-xs text-gray-500"> — {lyDoDieuChinh}</span>}
                  </td>
                  <td className={`border border-gray-300 px-3 py-2 text-right ${dieuChinhVIII < 0 ? 'text-red-600' : 'text-gray-800'}`}>
                    {dieuChinhVIII < 0 ? `-${fmt(-dieuChinhVIII)}` : fmt(dieuChinhVIII)}
                  </td>
                </tr>
              )}

              {/* Section VIII */}
              <tr className="bg-indigo-100">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-indigo-800">VIII</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-indigo-800">LƯƠNG THỰC LĨNH</td>
                <td className="border border-gray-300 px-3 py-2 text-right font-bold text-indigo-800">{fmt(luongThucLinh)}</td>
              </tr>

              {/* Section IX */}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">IX</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">TẠM ỨNG LƯƠNG</td>
                <td className="border border-gray-300 px-3 py-2 text-right text-red-600">{tamUng ? fmt(tamUng) : '—'}</td>
              </tr>

              {/* Section X */}
              <tr>
                <td className="border border-gray-300 px-3 py-2 text-center text-gray-500">X</td>
                <td className="border border-gray-300 px-3 py-2 text-gray-700">
                  THUẾ TNCN{' '}
                  {/* Nói rõ ngưỡng 5.000.000đ và CĂN CỨ tính, vì "thuế 10% trên 5 triệu"
                      rất dễ bị hiểu thành "10% trên phần vượt 5 triệu". Thực tế khi thu
                      nhập chịu thuế đạt 5.000.000đ thì khấu trừ 10% trên TOÀN BỘ. */}
                  <span className="text-xs text-gray-500">
                    {taxDetail.taxMode === 'flat_10'
                      ? (taxDetail.taxableIncome < FLAT_TAX_EXEMPT_THRESHOLD && taxDetail.totalTax <= 0
                          ? `(Miễn khấu trừ — thu nhập chịu thuế ${fmt(taxDetail.taxableIncome)}đ, dưới ngưỡng 5.000.000đ)`
                          : `(Khấu trừ 10% trên TOÀN BỘ thu nhập chịu thuế ${fmt(taxDetail.taxableIncome)}đ, do đã từ 5.000.000đ trở lên)`)
                      : `(Luỹ tiến — NPT: ${nptCount} người)`}
                  </span>
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right text-gray-500 flex items-center justify-end gap-2">
                  {thue ? fmt(thue) : '—'}
                  <TaxTooltip taxDetail={taxDetail} otExcluded={!isOtPayTaxableForRecord(record)} />
                </td>
              </tr>
              {/* Section XI */}
              <tr className="bg-green-100">
                <td className="border border-gray-300 px-3 py-2 text-center font-bold text-green-800">XI</td>
                <td className="border border-gray-300 px-3 py-2 font-bold text-green-800">CÒN PHẢI THANH TOÁN (VIII − IX − X)</td>
                <td className="border border-gray-300 px-3 py-2 text-right font-bold text-lg text-green-800">{fmt(conPhaiTT)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ── Email confirmation overlay ── */}
        {emailModalOpen && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 rounded-xl p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[calc(90vh-2rem)] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-blue-50 rounded-t-xl">
                <div className="flex items-center gap-2 text-blue-800 font-semibold text-sm">
                  <EnvelopeIcon className="h-5 w-5" />
                  Gửi phiếu lương qua email
                </div>
                <button onClick={() => setEmailModalOpen(false)} className="p-1 rounded text-gray-400 hover:text-gray-600">
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </div>
              <div className="px-5 py-4 flex-1 overflow-y-auto min-h-0 flex flex-col gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Địa chỉ email người nhận</label>
                  <input
                    type="email"
                    value={emailAddr}
                    onChange={(e) => setEmailAddr(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                    placeholder="example@email.com"
                  />
                  {!employee?.personal_email && (
                    <p className="text-xs text-amber-600 mt-1">Nhân viên này chưa có email cá nhân trong hồ sơ.</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Tiêu đề</label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nội dung email (text)</label>
                  <textarea
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    rows={10}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-y"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nội dung preview (HTML)</label>
                  <div className="w-full border border-gray-200 rounded-lg overflow-hidden bg-white">
                    <iframe
                      title="Xem trước email phiếu lương"
                      srcDoc={emailPreviewHtml}
                      className="w-full h-64"
                      sandbox=""
                    />
                  </div>
                </div>
                {emailResult && (
                  <p className={`text-sm font-medium ${emailResult.ok ? 'text-green-600' : 'text-red-600'}`}>
                    {emailResult.msg}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 bg-gray-50 rounded-b-xl">
                <button
                  onClick={() => setEmailModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  Hủy
                </button>
                <button
                  onClick={handleConfirmSendEmail}
                  disabled={emailSending || !emailAddr.trim() || !emailSubject.trim() || !emailBody.trim() || !!emailResult?.ok}
                  className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {emailSending ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <EnvelopeIcon className="h-4 w-4" />}
                  {emailSending ? 'Đang gửi…' : 'Xác nhận gửi'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

interface SalaryManagementProps {
  defaultTab?: SalaryTabKey;
  lockTab?: boolean;
}

interface ParsedSalaryConfigRow {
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
  rowIndex: number;
  parseError?: string;
}

interface SalaryConfigurationValues {
  effectiveDate: string;
  /** Lương đổi từ đúng ngày hiệu lực chứ không phải từ đầu tháng */
  apDungGiuaThang?: boolean;
  baseProfile: {
    jobTitle: string;
    level: string;
    department: string;
    contractType: string;
    workLocation: string;
  };
  baseSalary: {
    payType: 'monthly' | 'hourly' | 'daily';
    amount: number;
    factor: number;
    regionalMinimum: number;
  };
  allowances: {
    lunch: number;
    transport: number;
    phone: number;
    housing: number;
    responsibility: number;
    hazardous: number;
    /** Phụ cấp khác (gộp) — `allowance_other`, khoản thứ 5 cộng thẳng vào lương tháng. */
    other: number;
  };
  lunchAllowancePolicy: LunchAllowancePolicy;
  parkingAllowancePolicy: ParkingAllowancePolicy;
  responsibilityAllowancePolicy: ResponsibilityAllowancePolicy;
  variablePay: {
    salesCommission: number;
    kpiBonus: number;
    quarterlyBonus: number;
    projectBonus: number;
    innovationBonus: number;
  };
  timeAttendance: {
    workingDays: number;
    workingHours: number;
    overtimeHours: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    lateEarlyCount: number;
  };
  taxPolicy: {
    region: 'I' | 'II' | 'III' | 'IV';
    dependentCount: number;
  };
  deductions: {
    pit: number;
    socialInsurance: number;
    healthInsurance: number;
    unemploymentInsurance: number;
    unionFee: number;
    /** Miễn hẳn phí công đoàn. Khác unionFee = 0 (nghĩa là "không ép mức, tính tự động"). */
    unionFeeExempt: boolean;
    advancePenaltyCompensation: number;
  };
  employerContributions: {
    socialInsurance: number;
    healthInsurance: number;
    unemploymentInsurance: number;
    supplementalInsurance: number;
  };
  adjustments: {
    retroactiveCollect: number;
    retroactivePay: number;
    priorPeriodCorrection: number;
    irregularRewardPenalty: number;
  };
}

interface SalaryConfigEvent {
  type: string;
  effective_date: string;
  changed_at: string;
  payload: SalaryConfigurationValues;
}

interface PayrollOutput {
  grossIncome: number;
  pit: number;
  socialInsurance: number;
  healthInsurance: number;
  unemploymentInsurance: number;
  attendancePenalty: number;
  taxableIncome: number;
  insuranceSalaryBase: number;
  personalDeduction: number;
  dependentDeduction: number;
  regionalMinimum: number;
  baseSalaryReference: number;
  totalDeductions: number;
  netSalary: number;
}

interface LunchAllowancePolicy {
  mode: 'fixed' | 'actual_working_day';
  fixed_amount: number;
  amount_per_work_day: number;
  monthly_cap: number;
}

interface ParkingAllowancePolicy {
  mode: 'none' | 'daily' | 'monthly';
  daily_rate: number;
  monthly_rate: number;
}

interface ResponsibilityAllowancePolicy {
  mode: 'none' | 'fixed' | 'actual_working_day';
  monthly_max: number;
}

const MAX_LUNCH_ALLOWANCE_CAP = 500000;
const BASE_SALARY_EFFECTIVE_2024_07_01 = 2340000;
const BASE_SALARY_BEFORE_2024_07_01 = 1800000;
const PERSONAL_DEDUCTION_2026 = 15500000;
const PERSONAL_DEDUCTION_LEGACY = 11000000;
const DEPENDENT_DEDUCTION_2026 = 6200000;
const DEPENDENT_DEDUCTION_LEGACY = 4400000;
const FLAT_TAX_EXEMPT_THRESHOLD = 5000000;
// Từ tháng này trở đi, lương tăng ca không tính vào thu nhập chịu thuế TNCN
// (khớp CompanyConfig.ot_pay_taxable ở backend - chỉ dùng khi FE phải tự tính
// dự phòng lúc thiếu record.tong_thu_nhap_chiu_thue từ backend).
const OT_PAY_TAX_EXEMPT_FROM = new Date(2026, 7, 1); // tháng 8/2026 (Date month 0-indexed)
const isOtPayTaxableForRecord = (record: Pick<SalaryRecord, 'year' | 'month'>) =>
  new Date(record.year, record.month - 1, 1) < OT_PAY_TAX_EXEMPT_FROM;

const REGIONAL_MINIMUM_2026: Record<'I' | 'II' | 'III' | 'IV', number> = {
  I: 5310000,
  II: 4730000,
  III: 4140000,
  IV: 3700000,
};

const REGIONAL_MINIMUM_2024: Record<'I' | 'II' | 'III' | 'IV', number> = {
  I: 4960000,
  II: 4410000,
  III: 3860000,
  IV: 3450000,
};

const EMPLOYEE_SOCIAL_INSURANCE_RATE = 0.08;
const EMPLOYEE_HEALTH_INSURANCE_RATE = 0.015;
const EMPLOYEE_UNEMPLOYMENT_INSURANCE_RATE = 0.01;

const PIT_BRACKETS_2026 = [
  { limit: 10000000, rate: 0.05 },
  { limit: 30000000, rate: 0.1 },
  { limit: 60000000, rate: 0.2 },
  { limit: 100000000, rate: 0.3 },
  { limit: Number.POSITIVE_INFINITY, rate: 0.35 },
];

const PIT_BRACKETS_LEGACY = [
  { limit: 5000000, rate: 0.05 },
  { limit: 10000000, rate: 0.1 },
  { limit: 18000000, rate: 0.15 },
  { limit: 32000000, rate: 0.2 },
  { limit: 52000000, rate: 0.25 },
  { limit: 80000000, rate: 0.3 },
  { limit: Number.POSITIVE_INFINITY, rate: 0.35 },
];

const DEFAULT_SALARY_CONFIG: SalaryConfigurationValues = {
  effectiveDate: new Date().toISOString().slice(0, 10),
  baseProfile: {
    jobTitle: '',
    level: '',
    department: '',
    contractType: 'FULL_TIME',
    workLocation: '',
  },
  baseSalary: {
    payType: 'monthly',
    amount: 0,
    factor: 1,
    regionalMinimum: 0,
  },
  allowances: {
    lunch: 0,
    transport: 0,
    phone: 0,
    housing: 0,
    responsibility: 0,
    hazardous: 0,
    other: 0,
  },
  lunchAllowancePolicy: {
    mode: 'fixed',
    fixed_amount: 0,
    amount_per_work_day: 0,
    monthly_cap: MAX_LUNCH_ALLOWANCE_CAP,
  },
  parkingAllowancePolicy: {
    mode: 'none',
    daily_rate: 5000,
    monthly_rate: 0,
  },
  responsibilityAllowancePolicy: {
    mode: 'none',
    monthly_max: 0,
  },
  variablePay: {
    salesCommission: 0,
    kpiBonus: 0,
    quarterlyBonus: 0,
    projectBonus: 0,
    innovationBonus: 0,
  },
  timeAttendance: {
    workingDays: 26,
    workingHours: 208,
    overtimeHours: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    lateEarlyCount: 0,
  },
  taxPolicy: {
    region: 'I',
    dependentCount: 0,
  },
  deductions: {
    pit: 0,
    socialInsurance: 0,
    healthInsurance: 0,
    unemploymentInsurance: 0,
    unionFee: 0,
    unionFeeExempt: false,
    advancePenaltyCompensation: 0,
  },
  employerContributions: {
    socialInsurance: 0,
    healthInsurance: 0,
    unemploymentInsurance: 0,
    supplementalInsurance: 0,
  },
  adjustments: {
    retroactiveCollect: 0,
    retroactivePay: 0,
    priorPeriodCorrection: 0,
    irregularRewardPenalty: 0,
  },
};

const toNumber = (value: unknown, fallback: unknown = 0): number => {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
  const parsedFallback = Number(fallback);
  return Number.isFinite(parsedFallback) ? parsedFallback : 0;
};

const parseDate = (dateText: string) => {
  const date = new Date(dateText);
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const getTaxYear = (effectiveDate: string) => parseDate(effectiveDate).getFullYear();

const getBaseSalaryByEffectiveDate = (effectiveDate: string) => {
  const effective = parseDate(effectiveDate);
  const policyDate = new Date('2024-07-01');
  return effective >= policyDate ? BASE_SALARY_EFFECTIVE_2024_07_01 : BASE_SALARY_BEFORE_2024_07_01;
};

const getRegionalMinimumByEffectiveDate = (effectiveDate: string, region: 'I' | 'II' | 'III' | 'IV') => {
  const effective = parseDate(effectiveDate);
  const policyDate = new Date('2026-01-01');
  if (effective >= policyDate) {
    return REGIONAL_MINIMUM_2026[region];
  }
  return REGIONAL_MINIMUM_2024[region];
};

const inferRegionByMinimum = (regionalMinimum: number): 'I' | 'II' | 'III' | 'IV' => {
  const regions: Array<'I' | 'II' | 'III' | 'IV'> = ['I', 'II', 'III', 'IV'];
  if (regions.some((region) => REGIONAL_MINIMUM_2026[region] === regionalMinimum)) {
    return regions.find((region) => REGIONAL_MINIMUM_2026[region] === regionalMinimum) || 'I';
  }
  if (regions.some((region) => REGIONAL_MINIMUM_2024[region] === regionalMinimum)) {
    return regions.find((region) => REGIONAL_MINIMUM_2024[region] === regionalMinimum) || 'I';
  }
  return 'I';
};

const calculateProgressiveTax = (taxableIncome: number, brackets: Array<{ limit: number; rate: number }>) => {
  let remaining = Math.max(taxableIncome, 0);
  let previousLimit = 0;
  let totalTax = 0;

  for (const bracket of brackets) {
    if (remaining <= 0) break;
    const bracketRange = bracket.limit - previousLimit;
    const taxableAtThisBracket = Math.min(remaining, bracketRange);
    totalTax += taxableAtThisBracket * bracket.rate;
    remaining -= taxableAtThisBracket;
    previousLimit = bracket.limit;
  }

  return Math.max(totalTax, 0);
};

interface TaxBracketBreakdown {
  bracketNumber: number;
  fromAmount: number;
  toAmount: number;
  rate: number;
  taxableAmount: number;
  taxAmount: number;
}

interface TaxCalculationDetail {
  taxMode: 'progressive' | 'flat_10';
  grossIncome: number;
  insuranceDeduction: number;
  personalDeduction: number;
  dependentDeduction: number;
  taxableIncome: number;
  totalTax: number;
  breakdown: TaxBracketBreakdown[];
}

interface PayrollTaxComputation {
  taxDetail: TaxCalculationDetail;
  taxAmount: number;
  dependentCount: number;
  insuranceSalaryBase: number;
  socialInsurance: number;
  healthInsurance: number;
  unemploymentInsurance: number;
  insuranceTotal: number;
  /** Thu nhập chịu thuế (backend: tong_thu_nhap_chiu_thue) — đã loại phụ cấp ăn trưa. */
  grossIncomeForTax: number;
}

const calculateTaxBreakdown = (
  grossIncome: number,
  insuranceDeduction: number,
  personalDeduction: number,
  dependentDeduction: number,
  brackets: Array<{ limit: number; rate: number }>,
  dependentCount: number = 0
): TaxCalculationDetail => {
  const taxableIncome = Math.max(
    grossIncome - insuranceDeduction - personalDeduction - dependentDeduction,
    0
  );

  let remaining = taxableIncome;
  let previousLimit = 0;
  let totalTax = 0;
  const breakdown: TaxBracketBreakdown[] = [];

  brackets.forEach((bracket, index) => {
    if (remaining <= 0) return;
    const bracketRange = bracket.limit - previousLimit;
    const taxableAtThisBracket = Math.min(remaining, bracketRange);
    const taxAmount = taxableAtThisBracket * bracket.rate;
    
    breakdown.push({
      bracketNumber: index + 1,
      fromAmount: previousLimit,
      toAmount: bracket.limit,
      rate: bracket.rate * 100,
      taxableAmount: taxableAtThisBracket,
      taxAmount: Math.round(taxAmount),
    });

    totalTax += taxAmount;
    remaining -= taxableAtThisBracket;
    previousLimit = bracket.limit;
  });

  return {
    taxMode: 'progressive',
    grossIncome,
    insuranceDeduction: Math.round(insuranceDeduction),
    personalDeduction: Math.round(personalDeduction),
    dependentDeduction: Math.round(dependentDeduction),
    taxableIncome: Math.round(taxableIncome),
    totalTax: Math.round(totalTax),
    breakdown,
  };
};

const calculateBreakdownFromTaxableIncome = (
  taxableIncome: number,
  brackets: Array<{ limit: number; rate: number }>,
): { breakdown: TaxBracketBreakdown[]; totalTax: number } => {
  let remaining = Math.max(taxableIncome, 0);
  let previousLimit = 0;
  let totalTax = 0;
  const breakdown: TaxBracketBreakdown[] = [];

  brackets.forEach((bracket, index) => {
    if (remaining <= 0) return;
    const bracketRange = bracket.limit - previousLimit;
    const taxableAtThisBracket = Math.min(remaining, bracketRange);
    const taxAmount = taxableAtThisBracket * bracket.rate;

    breakdown.push({
      bracketNumber: index + 1,
      fromAmount: previousLimit,
      toAmount: bracket.limit,
      rate: bracket.rate * 100,
      taxableAmount: taxableAtThisBracket,
      taxAmount: Math.round(taxAmount),
    });

    totalTax += taxAmount;
    remaining -= taxableAtThisBracket;
    previousLimit = bracket.limit;
  });

  return {
    breakdown,
    totalTax: Math.round(totalTax),
  };
};

const getProbationRatePercent = (record: SalaryRecord, employee?: Employee) => {
  const fromRecord = toNumber((record as unknown as Record<string, number>)['probation_rate_percent'], 0);
  if (fromRecord > 0) return fromRecord;

  const rateCode = String(employee?.probation_rate ?? '').toUpperCase();
  if (rateCode === 'OPTION_3') return 100;
  if (rateCode === 'OPTION_1' || rateCode === 'OPTION_2') return 85;
  return 85;
};

interface WorkdaySalaryBreakdown {
  congThuViec: number;
  congChinhThuc: number;
  probationRatePercent: number;
  luongCongThuViec: number;
  luongCongChinhThuc: number;
  tongLuongNgayCong: number;
  hasProbationDays: boolean;
}

const getWorkdaySalaryBreakdown = (record: SalaryRecord, employee?: Employee): WorkdaySalaryBreakdown => {
  const stdDays = getResolvedStandardWorkDays(record, employee ?? null);
  const luongCoBan = record.luong_co_ban ?? 0;
  const daySalary = stdDays > 0 ? (luongCoBan / stdDays) : 0;

  const tongCong = toNumber(record.tong_cong, 0);
  const congThuViec = Math.max(toNumber((record as unknown as Record<string, number>)['cong_thu_viec'], 0), 0);
  const congChinhThucRaw = Math.max(toNumber(record.cong_chinh_thuc, 0), 0);
  const hasSplitDays = congThuViec > 0 || congChinhThucRaw > 0;
  const congChinhThuc = hasSplitDays ? congChinhThucRaw : Math.max(tongCong, 0);
  const probationRatePercent = getProbationRatePercent(record, employee);

  const luongCongThuViecFallback = Math.round(daySalary * congThuViec * (probationRatePercent / 100));
  const luongCongChinhThucFallback = Math.round(daySalary * congChinhThuc);
  const tongLuongFallback = Math.round(daySalary * Math.max(tongCong, 0));

  const luongCongThuViec = Math.round(toNumber(
    (record as unknown as Record<string, number>)['luong_ngay_cong_thu_viec'],
    luongCongThuViecFallback,
  ));
  const luongCongChinhThuc = Math.round(toNumber(
    (record as unknown as Record<string, number>)['luong_ngay_cong_chinh_thuc'],
    luongCongChinhThucFallback,
  ));
  const tongLuongNgayCong = Math.round(toNumber(
    (record as unknown as Record<string, number>)['luong_ngay_cong'],
    congThuViec > 0 ? (luongCongThuViec + luongCongChinhThuc) : tongLuongFallback,
  ));

  return {
    congThuViec,
    congChinhThuc,
    probationRatePercent,
    luongCongThuViec,
    luongCongChinhThuc,
    tongLuongNgayCong,
    hasProbationDays: congThuViec > 0,
  };
};

const getGrossIncomeForTaxFromRecord = (record: SalaryRecord, employee?: Employee) => {
  const workdayBreakdown = getWorkdaySalaryBreakdown(record, employee);
  const luongNgayCongThucTe = soTheoBackend(record, 'luong_ngay_cong', workdayBreakdown.tongLuongNgayCong);
  const luongTangCa = record.luong_tang_ca ?? 0;
  const luongTrucCa = record.truc_toi ?? 0;
  const luongDoanhSo = (record as unknown as Record<string, number>)['luong_doanh_so'] ?? 0;
  const thuNhapKhac = (record as unknown as Record<string, number>)['thu_nhap_khac'] ?? 0;
  const phuCapAnTrua = toNumber((record as unknown as Record<string, number>)['phu_cap_an_trua'], 0);
  const taxableAllowance = Math.max((record.phu_cap ?? 0) - phuCapAnTrua, 0);
  const taxableLuongTangCa = isOtPayTaxableForRecord(record) ? luongTangCa : 0;
  return luongNgayCongThucTe + taxableAllowance + luongDoanhSo + thuNhapKhac + luongTrucCa + taxableLuongTangCa;
};

/**
 * Lấy một khoản tiền của dòng bảng lương: LUÔN ưu tiên số backend trả về, chỉ
 * tính lại ở frontend khi backend không có khoá đó.
 *
 * Trước đây màn lương tự dựng lại lương ngày công từ hồ sơ nhân viên HIỆN TẠI.
 * Với tháng ĐÃ CHỐT thì sai: sửa hồ sơ sau khi chốt (tỷ lệ thử việc, loại hợp
 * đồng, chính sách phụ cấp...) làm bảng và file Excel tải về hiện số khác hẳn
 * số đã chốt. Tháng 6/2026 lệch đúng kiểu này: 41 người, 17.356.118đ.
 *
 * Với tháng chưa chốt thì backend trả về chính số tính live, nên không đổi gì.
 */
const soTheoBackend = (record: SalaryRecord, key: string, tinhLaiOFrontend: number) =>
  toNumber((record as unknown as Record<string, unknown>)[key], tinhLaiOFrontend);

const calculatePayrollTaxFromRecord = (record: SalaryRecord, employee?: Employee): PayrollTaxComputation => {
  const savedAdjustments = employee ? (employee.salary_adjustments as Record<string, unknown> | undefined) : undefined;
  const savedConfig = savedAdjustments?.payroll_config as Record<string, unknown> | undefined;
  const savedTaxPolicy = savedConfig?.taxPolicy as Record<string, unknown> | undefined;
  const mucLuongDongBH = (record as unknown as Record<string, number>)['muc_luong_dong_bh']
    ?? 0;

  const socialInsurance = Math.round(mucLuongDongBH * EMPLOYEE_SOCIAL_INSURANCE_RATE);
  const healthInsurance = Math.round(mucLuongDongBH * EMPLOYEE_HEALTH_INSURANCE_RATE);
  const unemploymentInsurance = Math.round(mucLuongDongBH * EMPLOYEE_UNEMPLOYMENT_INSURANCE_RATE);
  const insuranceTotal = socialInsurance + healthInsurance + unemploymentInsurance;

  const taxYear = new Date(`${record.year}-${String(record.month).padStart(2, '0')}-01`).getFullYear();
  const brackets = taxYear >= 2026 ? PIT_BRACKETS_2026 : PIT_BRACKETS_LEGACY;
  const personalDeduction = toNumber(
    record.giam_tru_ban_than,
    taxYear >= 2026 ? PERSONAL_DEDUCTION_2026 : PERSONAL_DEDUCTION_LEGACY,
  );
  const dependentCount = Math.max(
    toNumber(record.so_nguoi_phu_thuoc, toNumber(savedTaxPolicy?.dependentCount, 0)),
    0,
  );
  const dependentDeduction = toNumber(
    record.giam_tru_nguoi_phu_thuoc,
    dependentCount * (taxYear >= 2026 ? DEPENDENT_DEDUCTION_2026 : DEPENDENT_DEDUCTION_LEGACY),
  );
  const insuranceForTax = toNumber(record.bao_hiem_bat_buoc, insuranceTotal);
  const grossIncomeForTax = toNumber(record.tong_thu_nhap_chiu_thue, getGrossIncomeForTaxFromRecord(record, employee));
  const taxMethod = String((record as unknown as Record<string, unknown>)['tax_method'] ?? '').toUpperCase();
  const employmentStatus = String(employee?.employment_status ?? '').toUpperCase();

  const flatTaxMethods = new Set([
    'FLAT_10_PROBATION',
    'FLAT_10_NON_OFFICIAL',
    'FLAT_10_MIXED_LT14',
    'FLAT_10_OFFICIAL_NO_INSURANCE_BASE',
  ]);

  const forceProgressiveForMaternityLeave = employmentStatus === 'MATERNITY_LEAVE' && insuranceForTax <= 0;
  const forceProgressiveForInactiveWithInsuranceEndDate = employmentStatus === 'INACTIVE' && !!(employee as any)?.insurance_end_date;

  if (flatTaxMethods.has(taxMethod) && !forceProgressiveForMaternityLeave && !forceProgressiveForInactiveWithInsuranceEndDate) {
    const flatTaxableIncome = Math.max(grossIncomeForTax, 0);
    const flatTaxAmount = flatTaxableIncome < FLAT_TAX_EXEMPT_THRESHOLD
      ? 0
      : record.thue_tncn != null
        ? Math.max(toNumber(record.thue_tncn), 0)
        : Math.round(flatTaxableIncome * 0.1);
    const flatTaxDetail: TaxCalculationDetail = {
      taxMode: 'flat_10',
      grossIncome: Math.round(grossIncomeForTax),
      insuranceDeduction: Math.round(insuranceForTax),
      personalDeduction: 0,
      dependentDeduction: 0,
      taxableIncome: Math.round(flatTaxableIncome),
      totalTax: Math.round(flatTaxAmount),
      breakdown: [],
    };
    return {
      taxDetail: flatTaxDetail,
      taxAmount: flatTaxDetail.totalTax,
      dependentCount,
      grossIncomeForTax,
      insuranceSalaryBase: Math.round(mucLuongDongBH),
      socialInsurance,
      healthInsurance,
      unemploymentInsurance,
      insuranceTotal,
    };
  }

  const taxDetail = calculateTaxBreakdown(
    grossIncomeForTax,
    insuranceForTax,
    personalDeduction,
    dependentDeduction,
    brackets,
    dependentCount,
  );
  const backendTaxAmount = record.thue_tncn != null ? Math.max(toNumber(record.thue_tncn), 0) : null;
  const backendTaxableIncome = record.thu_nhap_tinh_thue != null ? Math.max(toNumber(record.thu_nhap_tinh_thue), 0) : null;
  const backendBreakdown = backendTaxableIncome != null
    ? calculateBreakdownFromTaxableIncome(backendTaxableIncome, brackets)
    : null;
  const effectiveTaxDetail: TaxCalculationDetail = backendTaxAmount != null
    ? {
        ...taxDetail,
        taxMode: 'progressive',
        taxableIncome: backendTaxableIncome ?? taxDetail.taxableIncome,
        totalTax: backendTaxAmount,
        breakdown: backendBreakdown?.breakdown ?? taxDetail.breakdown,
      }
    : taxDetail;

  return {
    taxDetail: effectiveTaxDetail,
    taxAmount: effectiveTaxDetail.totalTax,
    dependentCount,
    insuranceSalaryBase: Math.round(mucLuongDongBH),
    socialInsurance,
    healthInsurance,
    unemploymentInsurance,
    insuranceTotal,
    // Thu nhập chịu thuế (backend: tong_thu_nhap_chiu_thue). Khác "tổng thu
    // nhập" ở chỗ đã loại phụ cấp ăn trưa — khoản này vào tổng thu nhập nhưng
    // không chịu thuế TNCN.
    grossIncomeForTax,
  };
};

const calculatePayslipNetPayable = (record: SalaryRecord, employee?: Employee, commissions?: CommissionRecord[]) => {
  const stdDays = getResolvedStandardWorkDays(record, employee ?? null);
  const workdayBreakdown = getWorkdaySalaryBreakdown(record, employee);
  const luongNgayCongThucTe = soTheoBackend(record, 'luong_ngay_cong', workdayBreakdown.tongLuongNgayCong);
  const luongTangCa = record.luong_tang_ca ?? 0;
  const luongTrucCa = record.truc_toi ?? 0;
  const luongDoanhSo = getSalesCommissionAmount(record, commissions);
  const thuNhapKhac = (record as unknown as Record<string, number>)['thu_nhap_khac'] ?? 0;
  const thuong = (record as unknown as Record<string, number>)['thuong'] ?? 0;
  const tongLuongIII = luongNgayCongThucTe + luongDoanhSo + luongTangCa + luongTrucCa + thuNhapKhac;

  const payrollTax = calculatePayrollTaxFromRecord(record, employee);
  const savedAdjustments = employee ? (employee.salary_adjustments as Record<string, unknown> | undefined) : undefined;
  const savedConfig = savedAdjustments?.payroll_config as Record<string, unknown> | undefined;

  const savedParkingPolicyRaw = savedConfig?.parkingAllowancePolicy as Record<string, unknown> | undefined;
  const parkingPolicy: ParkingAllowancePolicy | null = savedParkingPolicyRaw
    ? {
        mode: savedParkingPolicyRaw.mode === 'daily' ? 'daily' : savedParkingPolicyRaw.mode === 'monthly' ? 'monthly' : 'none',
        daily_rate: toNumber(savedParkingPolicyRaw.daily_rate, 5000),
        monthly_rate: toNumber(savedParkingPolicyRaw.monthly_rate, 0),
      }
    : null;
  const phuCapGuiXe = soTheoBackend(record, 'phu_cap_gui_xe',
    parkingPolicy ? calculateParkingAllowance(parkingPolicy, record.ngay_cong) : 0);

  const savedLunchPolicyRaw = (savedConfig?.lunchAllowancePolicy as Record<string, unknown> | undefined);
  const lunchPolicy: LunchAllowancePolicy | null = savedLunchPolicyRaw
    ? {
        mode: savedLunchPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
        fixed_amount: toNumber(savedLunchPolicyRaw.fixed_amount),
        amount_per_work_day: toNumber(savedLunchPolicyRaw.amount_per_work_day),
        monthly_cap: toNumber(savedLunchPolicyRaw.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP),
      }
    : null;
  const phuCapAnTrua = toNumber(
    (record as unknown as Record<string, unknown>)['phu_cap_an_trua'],
    lunchPolicy ? calculateLunchAllowance(lunchPolicy, record.tong_cong ?? 0, stdDays) : 0,
  );

  const savedRespPolicyRaw = savedConfig?.responsibilityAllowancePolicy as Record<string, unknown> | undefined;
  const respPolicy: ResponsibilityAllowancePolicy | null = savedRespPolicyRaw
    ? {
        mode: savedRespPolicyRaw.mode === 'fixed' ? 'fixed' : savedRespPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'none',
        monthly_max: toNumber(savedRespPolicyRaw.monthly_max),
      }
    : null;
  // Tổng phụ cấp (IV) phải bằng đúng số backend đã chốt. Ba cột gửi xe / ăn trưa /
  // khác lấy thẳng từ dòng lương, còn trách nhiệm là PHẦN DƯ — backend gộp nó vào
  // tổng chứ không trả riêng.
  //
  // Trước đây trách nhiệm được dựng lại từ chính sách trong hồ sơ, còn "PC khác" chỉ
  // hấp thụ được phần thiếu (Math.max). Khi ba khoản kia cộng lại VƯỢT tổng đã chốt
  // thì IV phình ra, kéo công thức IX và XII trong file Excel sai theo — tháng 6/2026
  // có 2 ca, BS.Võ Thị Thu Sương lệch tới 40 triệu.
  const tongPhuCapIVDaChot = soTheoBackend(record, 'phu_cap', NaN);
  const phuCapKhacRemainder = soTheoBackend(record, 'phu_cap_khac', 0);
  const phuCapTrachNhiem = Number.isFinite(tongPhuCapIVDaChot)
    ? Math.max(tongPhuCapIVDaChot - phuCapGuiXe - phuCapAnTrua - phuCapKhacRemainder, 0)
    : (respPolicy ? calculateResponsibilityAllowance(respPolicy, record.tong_cong ?? 0, stdDays) : 0);
  const tongPhuCapIV = phuCapGuiXe + phuCapAnTrua + phuCapTrachNhiem + phuCapKhacRemainder;
  const tongThuNhapVI = tongLuongIII + tongPhuCapIV + thuong;

  const congDoan = toNumber((record as unknown as Record<string, number>)['cong_doan'],
    (savedConfig?.deductions as Record<string, number> | undefined)?.unionFee ?? 0);

  const tongGiamTruVII = payrollTax.insuranceTotal + congDoan + (record.tong_phat ?? 0) + (record.tong_phat_bienban ?? 0);
  const dieuChinhVIII = (record as unknown as Record<string, number>)['dieu_chinh'] ?? 0;
  const truyTang = (record as unknown as Record<string, number>)['truy_tang'] ?? 0;
  const truyThu = (record as unknown as Record<string, number>)['truy_thu'] ?? 0;
  const tamUng = record.tam_ung ?? 0;
  // Ưu tiên số backend: tháng đã chốt phải hiện đúng số đã chốt, không phải số
  // frontend dựng lại từ hồ sơ hiện tại.
  const luongThucLinh = soTheoBackend(record, 'luong_thuc_linh',
    tongThuNhapVI - tongGiamTruVII + dieuChinhVIII);
  const conPhaiThanhToan = soTheoBackend(record, 'con_phai_thanh_toan',
    luongThucLinh - tamUng - payrollTax.taxAmount);

  return {
    luongThucLinh,
    conPhaiThanhToan,
    payrollTax,
    tongThuNhapVI,
  };
};

const asRecord = (value: unknown): Record<string, any> => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, any>;
  }
  return {};
};

const formatCurrency = (value: number | null | undefined) => {
  if (value === null || value === undefined) return '—';
  return Math.round(value).toLocaleString('vi-VN') + 'đ';
};

const formatNumber = (value: number | null | undefined) => {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('vi-VN');
};

const calculateLunchAllowance = (policy: LunchAllowancePolicy, actualWorkDays: number, standardWorkDays: number) => {
  const cap = Math.min(Math.max(toNumber(policy.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP), 0), MAX_LUNCH_ALLOWANCE_CAP);
  if (policy.mode === 'actual_working_day') {
    const ratePerDay = standardWorkDays > 0 ? cap / standardWorkDays : 0;
    return Math.min(Math.max(actualWorkDays, 0) * ratePerDay, cap);
  }
  return Math.min(Math.max(toNumber(policy.fixed_amount), 0), cap);
};

const calculateResponsibilityAllowance = (policy: ResponsibilityAllowancePolicy, actualWorkDays: number, standardWorkDays: number): number => {
  const max = Math.max(policy.monthly_max, 0);
  if (policy.mode === 'fixed') return max;
  if (policy.mode === 'actual_working_day') {
    const rate = standardWorkDays > 0 ? max / standardWorkDays : 0;
    return Math.min(Math.max(actualWorkDays, 0) * rate, max);
  }
  return 0;
};

const calculateParkingAllowance = (policy: ParkingAllowancePolicy, actualWorkDays: number): number => {
  if (policy.mode === 'daily') return Math.ceil(Math.max(actualWorkDays, 0)) * Math.max(policy.daily_rate, 0);
  if (policy.mode === 'monthly') return Math.max(policy.monthly_rate, 0);
  return 0;
};

const calculateActualWorkDays = (timeAttendance: SalaryConfigurationValues['timeAttendance']) => {
  return Math.max(timeAttendance.workingDays - timeAttendance.unpaidLeaveDays, 0);
};

// Đồng bộ với CONTRACT_TYPE bên backend — xem ghi chú tương tự ở ContractTemplates.tsx.
const CONTRACT_TYPE_LABELS: Record<string, string> = {
  PROBATION: 'Hợp đồng thử việc',
  PROBATION_1M: 'Thử việc 1 tháng',
  PROBATION_2M: 'Thử việc 2 tháng',
  INTERN: 'Hợp đồng thực tập sinh',
  COLLABORATOR: 'Hợp đồng cộng tác viên',
  SIX_MONTH: 'Hợp đồng lao động 6 tháng',
  ONE_YEAR: 'Hợp đồng lao động 12 tháng',
  TWO_YEAR: 'Hợp đồng lao động 24 tháng',
  THREE_YEAR: 'Hợp đồng lao động 36 tháng',
  INDEFINITE: 'Hợp đồng vô thời hạn',
  SERVICE: 'Hợp đồng dịch vụ',
  CONFIDENTIALITY: 'Thoả thuận bảo mật',
  COMPANY_RULES: 'Cam kết đọc hiểu nội quy công ty',
  NURSING_COMMITMENT: 'Cam kết của CBNV Điều dưỡng',
};

/**
 * Loại hợp đồng + trạng thái (Chính thức / Thử việc) của một dòng bảng lương.
 *
 * Ưu tiên số liệu trong dòng lương chứ không phải hồ sơ nhân viên hiện tại: bảng
 * lương tháng đã chốt phải giữ đúng loại hợp đồng tại thời điểm chốt, kể cả khi
 * sau đó nhân viên đã lên chính thức.
 *
 * Trả chuỗi rỗng khi không có dữ liệu — không đoán "Chính thức", vì hiện còn
 * nhiều hồ sơ bỏ trống `contract_type`.
 */
const getContractInfo = (record: SalaryRecord, employee?: Employee) => {
  const raw = record as unknown as Record<string, unknown>;
  const ma = String(raw['contract_type'] ?? employee?.contract_type ?? '');
  const trangThaiMa = raw['contract_status'];
  return {
    loai: ma ? (CONTRACT_TYPE_LABELS[ma] ?? ma) : '',
    trangThai:
      trangThaiMa === 'THU_VIEC' ? 'Thử việc'
      : trangThaiMa === 'CHINH_THUC' ? 'Chính thức'
      : '',
  };
};

/**
 * Thu nhập tính thuế — chỉ tiêu [21] của tờ khai quyết toán thuế TNCN, tức là
 * phần còn lại sau khi trừ giảm trừ gia cảnh và người phụ thuộc.
 *
 * Lấy thẳng `thu_nhap_tinh_thue` của backend; chỉ khi thiếu (bảng lương chốt từ
 * trước khi có trường này) mới dùng số tính lại ở frontend.
 */
const getThuNhapTinhThue = (record: SalaryRecord, payrollTax: PayrollTaxComputation) => {
  const duPhong = Math.max(payrollTax.taxDetail.taxableIncome, 0);
  const raw = (record as unknown as Record<string, unknown>)['thu_nhap_tinh_thue'];
  return Math.round(Math.max(toNumber(raw, duPhong), 0));
};

const WORK_LOCATION_LABELS: Record<string, string> = {
  '789_LE_HONG_PHONG': '789/C9 Lê Hồng Phong, Q.10, TP.HCM',
  '16_NGUYEN_NHU_DO': '16 Nguyễn Như Đổ, Đống Đa, Hà Nội',
  '61_VU_THANH': '61 Vũ Thạnh, Đống Đa, Hà Nội',
  '9_SU_VAN_HANH': '9 Sư Vạn Hạnh, Q.5, TP.HCM',
  '355_AN_DUONG_VUONG': '355 An Dương Vương',
  '1E_TRUONG_TRINH': 'Số 1E Trường Trinh, Hà Nội',
  '50_TRUNG_PHUNG': 'Số 50 Trung Phụng, Hà Nội',
  '219_TRUNG_KINH': 'Số 219 Trung Kính, Cầu Giấy, Hà Nội',
};

/**
 * Ghép cấu hình lấy từ `salary_salaryemployeeconfig` lên trên phần suy từ hồ sơ.
 *
 * Bảng cấu hình chỉ giữ các trường cố định; những nhóm còn lại trên form (số ngày
 * công dự kiến, số người phụ thuộc...) vẫn lấy từ hồ sơ để tính bản xem trước.
 */
/** Cộng/trừ ngày trên chuỗi YYYY-MM-DD, tránh lệch múi giờ khi dùng Date trực tiếp. */
const addDays = (isoDate: string, days: number): string => {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const maxDate = (a: string, b: string): string => (a >= b ? a : b);

/** 'YYYY-MM-DD' → 'YYYY-MM'. Mốc cấu hình so theo tháng vì luôn mở vào ngày 1. */
const monthOf = (isoDate: string): string => isoDate.slice(0, 7);

/** 'YYYY-MM-DD' → 'MM/YYYY', khớp cách backend liệt kê kỳ đã chốt. */
const formatPeriodVN = (isoDate: string): string => {
  const [y, m] = isoDate.split('-');
  return `${m}/${y}`;
};

/** Tháng chứa `isoDate` đã chốt lương chưa. */
const isFinalizedMonth = (
  config: Pick<EmployeeSalaryConfig, 'all_finalized_periods'> | null,
  isoDate: string,
): boolean => (config?.all_finalized_periods ?? []).includes(formatPeriodVN(isoDate));

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' để hiển thị cho người dùng. */
const formatDateVN = (isoDate: string): string => {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Ngày đầu tháng liền sau tháng chứa `isoDate`.
 *
 * Mốc cấu hình luôn mở vào ngày 1 để trùng ranh giới kỳ lương: bảng lương tính theo
 * tháng nên một tháng chỉ được rơi vào đúng một mốc. Backend cũng kéo về ngày 1, hai
 * bên phải ra cùng kết quả thì HR mới thấy đúng ngày sẽ lưu.
 */
const startOfNextMonth = (isoDate: string): string => {
  const [y, m] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};

/** Nhãn hiển thị cho từng cột cấu hình, dùng khi liệt kê thay đổi trong modal xác nhận. */
const CONFIG_FIELD_LABELS: Record<string, string> = {
  pay_type: 'Loại trả lương',
  base_amount: 'Lương cơ bản',
  salary_factor: 'Hệ số lương',
  region: 'Vùng lương tối thiểu',
  standard_work_days_mode: 'Công chuẩn mặc định',
  allowance_transport: 'Phụ cấp đi lại / xăng xe',
  allowance_phone: 'Phụ cấp điện thoại',
  allowance_housing: 'Phụ cấp nhà ở',
  allowance_hazardous: 'Phụ cấp độc hại / nguy hiểm',
  lunch_mode: 'Phụ cấp trưa — cơ chế',
  lunch_fixed_amount: 'Phụ cấp trưa — mức cố định',
  lunch_per_work_day: 'Phụ cấp trưa — mức/ngày công',
  lunch_monthly_cap: 'Phụ cấp trưa — trần/tháng',
  parking_mode: 'Gửi xe — hình thức',
  parking_daily_rate: 'Gửi xe — giá vé/ngày',
  parking_monthly_rate: 'Gửi xe — giá vé tháng',
  responsibility_mode: 'Trách nhiệm — cơ chế',
  responsibility_monthly_max: 'Trách nhiệm — mức tối đa',
  union_fee_override: 'Công đoàn phí (override)',
  union_fee_exempt: 'Miễn phí công đoàn',
};

const CONFIG_ENUM_LABELS: Record<string, string> = {
  monthly: 'Theo tháng', hourly: 'Theo giờ', daily: 'Theo ngày',
  fixed: 'Cố định theo tháng', actual_working_day: 'Theo ngày công thực tế',
  none: 'Không áp dụng', '': 'Chưa khai báo',
  DEFAULT: 'Mặc định', FULL_MONTH: 'Full số ngày trong tháng',
  I: 'Vùng I', II: 'Vùng II', III: 'Vùng III', IV: 'Vùng IV',
};

const AMOUNT_FIELDS = new Set([
  'base_amount', 'allowance_transport', 'allowance_phone', 'allowance_housing',
  'allowance_hazardous', 'lunch_fixed_amount', 'lunch_per_work_day', 'lunch_monthly_cap',
  'parking_daily_rate', 'parking_monthly_rate', 'responsibility_monthly_max',
  'union_fee_override',
]);

// So sánh theo số cho mọi trường số, kể cả trường không hiển thị dạng tiền —
// nếu không "1.00" từ API sẽ khác "1" trên form và báo thay đổi giả.
const NUMERIC_FIELDS = new Set([...AMOUNT_FIELDS, 'salary_factor']);

const formatConfigValue = (field: string, raw: unknown): string => {
  if (raw === null || raw === undefined || raw === '') {
    return field === 'union_fee_override' ? 'tự động tính' : '—';
  }
  if (typeof raw === 'boolean') return raw ? 'Có' : 'Không';
  if (AMOUNT_FIELDS.has(field)) return formatCurrency(Number(raw));
  return CONFIG_ENUM_LABELS[String(raw)] ?? String(raw);
};

/** So payload sắp lưu với mốc đang áp dụng, trả về danh sách trường thực sự đổi. */
const diffConfig = (
  current: EmployeeSalaryConfig,
  next: EmployeeSalaryConfigPayload,
): { field: string; label: string; from: string; to: string }[] => {
  const changes: { field: string; label: string; from: string; to: string }[] = [];
  for (const field of Object.keys(CONFIG_FIELD_LABELS)) {
    const before = (current as unknown as Record<string, unknown>)[field];
    const after = (next as unknown as Record<string, unknown>)[field];
    if (after === undefined) continue;

    const same = NUMERIC_FIELDS.has(field)
      ? Number(before ?? 0) === Number(after ?? 0)
      : String(before ?? '') === String(after ?? '');
    if (same) continue;

    changes.push({
      field,
      label: CONFIG_FIELD_LABELS[field],
      from: formatConfigValue(field, before),
      to: formatConfigValue(field, after),
    });
  }
  return changes;
};

const buildConfigState = (
  employee: Employee,
  apiConfig: EmployeeSalaryConfig | null,
): SalaryConfigurationValues => {
  const base = parseEmployeeSalaryConfig(employee);
  if (!apiConfig) return base;

  const n = (raw: string | number | null | undefined, fallback = 0) => {
    if (raw === null || raw === undefined || raw === '') return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  return {
    ...base,
    effectiveDate: apiConfig.effective_from || base.effectiveDate,
    apDungGiuaThang: Boolean(
      (apiConfig as unknown as Record<string, unknown>).ap_dung_giua_thang,
    ),
    baseSalary: {
      payType: apiConfig.pay_type ?? base.baseSalary.payType,
      amount: n(apiConfig.base_amount, base.baseSalary.amount),
      factor: n(apiConfig.salary_factor, base.baseSalary.factor),
      regionalMinimum: n(apiConfig.regional_minimum, base.baseSalary.regionalMinimum),
    },
    allowances: {
      ...base.allowances,
      transport: n(apiConfig.allowance_transport),
      phone: n(apiConfig.allowance_phone),
      housing: n(apiConfig.allowance_housing),
      hazardous: n(apiConfig.allowance_hazardous),
      other: n(apiConfig.allowance_other),
      responsibility: n(apiConfig.responsibility_monthly_max),
    },
    lunchAllowancePolicy: {
      mode: apiConfig.lunch_mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
      fixed_amount: n(apiConfig.lunch_fixed_amount),
      amount_per_work_day: n(apiConfig.lunch_per_work_day),
      monthly_cap: Math.min(n(apiConfig.lunch_monthly_cap, MAX_LUNCH_ALLOWANCE_CAP), MAX_LUNCH_ALLOWANCE_CAP),
    },
    parkingAllowancePolicy: {
      mode: (apiConfig.parking_mode === 'daily' || apiConfig.parking_mode === 'monthly'
        ? apiConfig.parking_mode
        : 'none') as SalaryConfigurationValues['parkingAllowancePolicy']['mode'],
      daily_rate: n(apiConfig.parking_daily_rate, 5000),
      monthly_rate: n(apiConfig.parking_monthly_rate),
    },
    responsibilityAllowancePolicy: {
      mode: (apiConfig.responsibility_mode === 'fixed' || apiConfig.responsibility_mode === 'actual_working_day'
        ? apiConfig.responsibility_mode
        : 'none') as SalaryConfigurationValues['responsibilityAllowancePolicy']['mode'],
      monthly_max: n(apiConfig.responsibility_monthly_max),
    },
    taxPolicy: {
      ...base.taxPolicy,
      region: (apiConfig.region ?? base.taxPolicy.region) as SalaryConfigurationValues['taxPolicy']['region'],
    },
    deductions: {
      ...base.deductions,
      unionFee: n(apiConfig.union_fee_override),
    },
  };
};

const parseEmployeeSalaryConfig = (employee: Employee): SalaryConfigurationValues => {
  const adjustments = asRecord(employee.salary_adjustments);
  const savedConfig = asRecord(adjustments.payroll_config);
  const savedLunchPolicy = asRecord(savedConfig.lunchAllowancePolicy);

  const lunchPolicy: LunchAllowancePolicy = {
    mode: savedLunchPolicy.mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
    fixed_amount: toNumber(savedLunchPolicy.fixed_amount, toNumber(savedConfig.allowances?.lunch)),
    amount_per_work_day: toNumber(savedLunchPolicy.amount_per_work_day),
    monthly_cap: Math.min(
      Math.max(toNumber(savedLunchPolicy.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP), 0),
      MAX_LUNCH_ALLOWANCE_CAP
    ),
  };

  const taxPolicyConfig = asRecord(savedConfig.taxPolicy);
  const inferredRegion = inferRegionByMinimum(toNumber(savedConfig.baseSalary?.regionalMinimum));

  return {
    effectiveDate:
      (savedConfig.effectiveDate as string | undefined) ||
      employee.official_start_date ||
      employee.start_date ||
      DEFAULT_SALARY_CONFIG.effectiveDate,
    baseProfile: {
      jobTitle:
        (savedConfig.baseProfile?.jobTitle as string | undefined) ||
        employee.position?.title ||
        '',
      level:
        (savedConfig.baseProfile?.level as string | undefined) ||
        employee.rank ||
        '',
      department:
        (savedConfig.baseProfile?.department as string | undefined) ||
        employee.department?.name ||
        '',
      contractType:
        (savedConfig.baseProfile?.contractType as string | undefined) ||
        employee.contract_type_display ||
        (employee.contract_type ? CONTRACT_TYPE_LABELS[employee.contract_type] : undefined) ||
        employee.contract_type ||
        DEFAULT_SALARY_CONFIG.baseProfile.contractType,
      workLocation:
        (savedConfig.baseProfile?.workLocation as string | undefined) ||
        (employee.work_location ? WORK_LOCATION_LABELS[employee.work_location] ?? employee.work_location : '') ||
        '',
    },
    baseSalary: {
      payType:
        (savedConfig.baseSalary?.payType as 'monthly' | 'hourly' | 'daily' | undefined) ||
        DEFAULT_SALARY_CONFIG.baseSalary.payType,
      amount:
        toNumber(savedConfig.baseSalary?.amount, employee.basic_salary ?? DEFAULT_SALARY_CONFIG.baseSalary.amount),
      factor: toNumber(savedConfig.baseSalary?.factor, DEFAULT_SALARY_CONFIG.baseSalary.factor),
      regionalMinimum: toNumber(
        savedConfig.baseSalary?.regionalMinimum,
        getRegionalMinimumByEffectiveDate(
          (savedConfig.effectiveDate as string | undefined) ||
            employee.official_start_date ||
            employee.start_date ||
            DEFAULT_SALARY_CONFIG.effectiveDate,
          inferredRegion
        )
      ),
    },
    allowances: {
      lunch: toNumber(savedConfig.allowances?.lunch),
      transport: toNumber(savedConfig.allowances?.transport),
      phone: toNumber(savedConfig.allowances?.phone),
      housing: toNumber(savedConfig.allowances?.housing),
      responsibility: toNumber(savedConfig.allowances?.responsibility, employee.allowance ?? 0),
      hazardous: toNumber(savedConfig.allowances?.hazardous),
      other: 0,
    },
    lunchAllowancePolicy: lunchPolicy,
    parkingAllowancePolicy: (() => {
      const p = asRecord(savedConfig.parkingAllowancePolicy);
      const mode = p.mode as string | undefined;
      return {
        mode: (mode === 'daily' || mode === 'monthly' ? mode : 'none') as ParkingAllowancePolicy['mode'],
        daily_rate: toNumber(p.daily_rate, 5000),
        monthly_rate: toNumber(p.monthly_rate, 0),
      };
    })(),
    responsibilityAllowancePolicy: (() => {
      const p = asRecord(savedConfig.responsibilityAllowancePolicy);
      const mode = p.mode as string | undefined;
      return {
        mode: (mode === 'fixed' || mode === 'actual_working_day' ? mode : 'none') as ResponsibilityAllowancePolicy['mode'],
        monthly_max: toNumber(p.monthly_max, toNumber(savedConfig.allowances?.responsibility, 0)),
      };
    })(),
    variablePay: {
      salesCommission: toNumber(savedConfig.variablePay?.salesCommission),
      kpiBonus: toNumber(savedConfig.variablePay?.kpiBonus),
      quarterlyBonus: toNumber(savedConfig.variablePay?.quarterlyBonus),
      projectBonus: toNumber(savedConfig.variablePay?.projectBonus),
      innovationBonus: toNumber(savedConfig.variablePay?.innovationBonus),
    },
    timeAttendance: {
      workingDays: toNumber(savedConfig.timeAttendance?.workingDays, DEFAULT_SALARY_CONFIG.timeAttendance.workingDays),
      workingHours: toNumber(savedConfig.timeAttendance?.workingHours, DEFAULT_SALARY_CONFIG.timeAttendance.workingHours),
      overtimeHours: toNumber(savedConfig.timeAttendance?.overtimeHours),
      paidLeaveDays: toNumber(savedConfig.timeAttendance?.paidLeaveDays),
      unpaidLeaveDays: toNumber(savedConfig.timeAttendance?.unpaidLeaveDays),
      lateEarlyCount: toNumber(savedConfig.timeAttendance?.lateEarlyCount),
    },
    taxPolicy: {
      region:
        taxPolicyConfig.region === 'I' ||
        taxPolicyConfig.region === 'II' ||
        taxPolicyConfig.region === 'III' ||
        taxPolicyConfig.region === 'IV'
          ? taxPolicyConfig.region
          : inferredRegion,
      dependentCount: Math.max(toNumber(taxPolicyConfig.dependentCount), 0),
    },
    deductions: {
      pit: toNumber(savedConfig.deductions?.pit),
      socialInsurance: toNumber(savedConfig.deductions?.socialInsurance),
      healthInsurance: toNumber(savedConfig.deductions?.healthInsurance),
      unemploymentInsurance: toNumber(savedConfig.deductions?.unemploymentInsurance),
      unionFee: toNumber(savedConfig.deductions?.unionFee),
      unionFeeExempt: Boolean(savedConfig.deductions?.unionFeeExempt),
      advancePenaltyCompensation: toNumber(savedConfig.deductions?.advancePenaltyCompensation),
    },
    employerContributions: {
      socialInsurance: toNumber(savedConfig.employerContributions?.socialInsurance),
      healthInsurance: toNumber(savedConfig.employerContributions?.healthInsurance),
      unemploymentInsurance: toNumber(savedConfig.employerContributions?.unemploymentInsurance),
      supplementalInsurance: toNumber(savedConfig.employerContributions?.supplementalInsurance),
    },
    adjustments: {
      retroactiveCollect: toNumber(savedConfig.adjustments?.retroactiveCollect),
      retroactivePay: toNumber(savedConfig.adjustments?.retroactivePay),
      priorPeriodCorrection: toNumber(savedConfig.adjustments?.priorPeriodCorrection),
      irregularRewardPenalty: toNumber(savedConfig.adjustments?.irregularRewardPenalty),
    },
  };
};

const calculatePayrollOutput = (config: SalaryConfigurationValues, effectiveUnionFee?: number): PayrollOutput => {
  const actualWorkDays = calculateActualWorkDays(config.timeAttendance);
  const lunchAllowance = calculateLunchAllowance(config.lunchAllowancePolicy, actualWorkDays, config.timeAttendance.workingDays);
  const parkingAllowance = calculateParkingAllowance(config.parkingAllowancePolicy, actualWorkDays);
  const responsibilityAllowance = calculateResponsibilityAllowance(config.responsibilityAllowancePolicy, actualWorkDays, config.timeAttendance.workingDays);
  const allowanceTotal =
    config.allowances.transport +
    config.allowances.phone +
    config.allowances.housing +
    config.allowances.hazardous +
    config.allowances.other +
    lunchAllowance +
    parkingAllowance +
    responsibilityAllowance;
  const variableTotal = Object.values(config.variablePay).reduce((sum, value) => sum + value, 0);
  const adjustmentTotal =
    config.adjustments.retroactivePay +
    config.adjustments.priorPeriodCorrection +
    config.adjustments.irregularRewardPenalty -
    config.adjustments.retroactiveCollect;

  const attendancePenalty =
    config.timeAttendance.unpaidLeaveDays * 200000 + config.timeAttendance.lateEarlyCount * 50000;

  const baseSalaryReference = getBaseSalaryByEffectiveDate(config.effectiveDate);
  const regionalMinimum = getRegionalMinimumByEffectiveDate(config.effectiveDate, config.taxPolicy.region);
  const taxYear = getTaxYear(config.effectiveDate);
  const personalDeduction = taxYear >= 2026 ? PERSONAL_DEDUCTION_2026 : PERSONAL_DEDUCTION_LEGACY;
  const dependentDeductionPerPerson = taxYear >= 2026 ? DEPENDENT_DEDUCTION_2026 : DEPENDENT_DEDUCTION_LEGACY;
  const dependentDeduction = Math.max(config.taxPolicy.dependentCount, 0) * dependentDeductionPerPerson;
  // Bản xem trước cấu hình không tự suy diễn mức đóng BHXH từ salary_adjustments.
  // Giá trị chính thức được API bảng lương lấy từ SocialInsurance.salary_base.
  const insuranceSalaryRaw = 0;
  const socialInsuranceSalaryCap = 20 * baseSalaryReference;
  const unemploymentInsuranceSalaryCap = 20 * regionalMinimum;
  const insuranceSalaryForSocialAndHealth = Math.min(insuranceSalaryRaw, socialInsuranceSalaryCap);
  const insuranceSalaryForUnemployment = Math.min(insuranceSalaryRaw, unemploymentInsuranceSalaryCap);

  const socialInsurance = insuranceSalaryForSocialAndHealth * EMPLOYEE_SOCIAL_INSURANCE_RATE;
  const healthInsurance = insuranceSalaryForSocialAndHealth * EMPLOYEE_HEALTH_INSURANCE_RATE;
  const unemploymentInsurance = insuranceSalaryForUnemployment * EMPLOYEE_UNEMPLOYMENT_INSURANCE_RATE;

  const grossIncome = config.baseSalary.amount * config.baseSalary.factor + allowanceTotal + variableTotal + adjustmentTotal;
  const taxableIncome = Math.max(
    grossIncome - socialInsurance - healthInsurance - unemploymentInsurance - personalDeduction - dependentDeduction,
    0
  );
  const pit = calculateProgressiveTax(taxableIncome, taxYear >= 2026 ? PIT_BRACKETS_2026 : PIT_BRACKETS_LEGACY);

  // Công đoàn: ưu tiên số đã tính tự động theo tỷ lệ công thử việc/chính thức
  // của tháng đang xem (do backend trả về khi finalize) — chỉ fallback về số
  // nhập tay trong config khi chưa có dữ liệu tháng đó (effectiveUnionFee === undefined).
  const unionFee = config.deductions.unionFeeExempt
    ? 0
    : (effectiveUnionFee ?? config.deductions.unionFee);
  const configuredDeductions =
    unionFee + config.deductions.advancePenaltyCompensation;
  const totalDeductions =
    pit + socialInsurance + healthInsurance + unemploymentInsurance + configuredDeductions + attendancePenalty;
  const netSalary = Math.max(grossIncome - totalDeductions, 0);

  return {
    grossIncome,
    pit,
    socialInsurance,
    healthInsurance,
    unemploymentInsurance,
    attendancePenalty,
    taxableIncome,
    insuranceSalaryBase: insuranceSalaryRaw,
    personalDeduction,
    dependentDeduction,
    regionalMinimum,
    baseSalaryReference,
    totalDeductions,
    netSalary,
  };
};

const TextField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}> = ({ label, value, onChange, disabled }) => (
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${
        disabled
          ? 'border-gray-200 bg-gray-50 text-gray-500 cursor-not-allowed'
          : 'border-gray-300'
      }`}
    />
  </div>
);

const NumberField: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: string;
  disabled?: boolean;
}> = ({ label, value, onChange, disabled = false }) => {
  const [focused, setFocused] = React.useState(false);
  const [rawInput, setRawInput] = React.useState('');

  const displayValue = focused
    ? rawInput
    : value === 0
    ? ''
    : value.toLocaleString('vi-VN');

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input
        type="text"
        inputMode="numeric"
        value={displayValue}
        placeholder="0"
        onFocus={() => {
          setRawInput(value === 0 ? '' : String(value));
          setFocused(true);
        }}
        onChange={(event) => {
          const raw = event.target.value.replace(/[^0-9]/g, '');
          setRawInput(raw);
          onChange(raw === '' ? 0 : Number(raw));
        }}
        onBlur={() => setFocused(false)}
        disabled={disabled}
        className={`w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500${
          disabled ? ' bg-gray-100 text-gray-400 cursor-not-allowed' : ''
        }`}
      />
    </div>
  );
};

const SectionCard: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => (
  <div className="rounded-lg border border-gray-200 p-4 space-y-3 bg-gray-50/40">
    <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
    {children}
  </div>
);

/** Nhãn tiếng Việt cho 7 khoản phụ cấp bật/tắt được theo tháng. */
const ALLOWANCE_TOGGLE_LABELS: { key: AllowanceToggleKey; label: string }[] = [
  { key: 'transport', label: 'Phụ cấp đi lại / xăng xe' },
  { key: 'phone', label: 'Phụ cấp điện thoại' },
  { key: 'housing', label: 'Phụ cấp nhà ở' },
  { key: 'hazardous', label: 'Phụ cấp độc hại / nguy hiểm' },
  { key: 'lunch', label: 'Phụ cấp ăn trưa' },
  { key: 'parking', label: 'Phụ cấp gửi xe' },
  { key: 'responsibility', label: 'Phụ cấp trách nhiệm' },
];

const ALL_TOGGLES_ON = Object.fromEntries(
  ALLOWANCE_TOGGLE_LABELS.map((t) => [t.key, true]),
) as Record<AllowanceToggleKey, boolean>;

interface MonthlyAllowanceModalProps {
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  year: number;
  month: number;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Bật/tắt từng khoản phụ cấp cho một nhân viên trong một tháng.
 *
 * Chưa có bản ghi = theo quy tắc mặc định (có công thì tính, không công thì thôi).
 * Tạo bản ghi = HR quyết định rõ cho kỳ đó, khoản bật vẫn trả kể cả khi không có công.
 */
const MonthlyAllowanceModal: React.FC<MonthlyAllowanceModalProps> = ({
  employeeId, employeeName, employeeCode, year, month, onClose, onSaved,
}) => {
  useLockBodyScroll(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<MonthlyAllowance | null>(null);
  const [toggles, setToggles] = useState<Record<AllowanceToggleKey, boolean>>(ALL_TOGGLES_ON);
  const [reason, setReason] = useState('');

  useEffect(() => {
    let huy = false;
    setLoading(true);
    salaryService.getMonthlyAllowance(employeeId, year, month)
      .then((row) => {
        if (huy) return;
        setExisting(row);
        if (row) {
          setToggles(Object.fromEntries(
            ALLOWANCE_TOGGLE_LABELS.map((t) => [t.key, row[t.key]]),
          ) as Record<AllowanceToggleKey, boolean>);
          setReason(row.reason || '');
        }
      })
      .catch(() => { if (!huy) setError('Không tải được tuỳ chọn phụ cấp của kỳ này.'); })
      .finally(() => { if (!huy) setLoading(false); });
    return () => { huy = true; };
  }, [employeeId, year, month]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await salaryService.saveMonthlyAllowance(
        { employee: employeeId, year, month, ...toggles, reason },
        existing?.id,
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
      setError(
        data && typeof data === 'object'
          ? Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
          : 'Không lưu được. Vui lòng thử lại.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!existing) return;
    setSaving(true);
    setError(null);
    try {
      await salaryService.deleteMonthlyAllowance(existing.id);
      onSaved();
      onClose();
    } catch {
      setError('Không xoá được tuỳ chọn.');
    } finally {
      setSaving(false);
    }
  };

  const soTat = ALLOWANCE_TOGGLE_LABELS.filter((t) => !toggles[t.key]).length;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <h3 className="text-base font-semibold text-gray-900">Tính phụ cấp tháng {month}/{year}</h3>
            <p className="text-sm text-gray-500 mt-0.5">{employeeName} · {employeeCode}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-gray-500">
            <ArrowPathIcon className="h-5 w-5 animate-spin mr-2" />
            <span className="text-sm">Đang tải...</span>
          </div>
        ) : (
          <>
            <div className="px-5 py-4 space-y-3">
              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}

              <p className="text-sm text-gray-600">
                {existing
                  ? 'Kỳ này đã được thiết lập riêng. Khoản được chọn vẫn trả kể cả khi không có ngày công.'
                  : 'Kỳ này đang theo quy tắc mặc định: có ngày công thì tính đủ, không công thì không cộng phụ cấp. Lưu lại để thiết lập riêng.'}
              </p>

              <div className="rounded-md border border-gray-200 divide-y divide-gray-100">
                {ALLOWANCE_TOGGLE_LABELS.map((t) => (
                  <label
                    key={t.key}
                    className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50"
                  >
                    <input
                      type="checkbox"
                      checked={toggles[t.key]}
                      onChange={(e) => setToggles((prev) => ({ ...prev, [t.key]: e.target.checked }))}
                      className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-sm text-gray-800">{t.label}</span>
                  </label>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setToggles(ALL_TOGGLES_ON)}
                  className="px-2.5 py-1 text-xs font-medium text-gray-700 border border-gray-300 rounded hover:bg-gray-50"
                >
                  Chọn tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setToggles(Object.fromEntries(
                    ALLOWANCE_TOGGLE_LABELS.map((t) => [t.key, false]),
                  ) as Record<AllowanceToggleKey, boolean>)}
                  className="px-2.5 py-1 text-xs font-medium text-gray-700 border border-gray-300 rounded hover:bg-gray-50"
                >
                  Bỏ chọn tất cả
                </button>
                {soTat > 0 && (
                  <span className="px-2.5 py-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded">
                    {soTat} khoản không tính
                  </span>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Lý do</label>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="VD: nghỉ thai sản, chưa hưởng phụ cấp trách nhiệm..."
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-gray-200">
              <button
                type="button"
                onClick={handleReset}
                disabled={!existing || saving}
                className="px-3 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40"
              >
                Về mặc định
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                >
                  Huỷ
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-50"
                >
                  {saving ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <CheckIcon className="h-4 w-4" />}
                  Lưu
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface EditModalProps {
  employee: Employee;
  /** Mốc cấu hình đang áp dụng, lấy từ salary_salaryemployeeconfig; null = chưa có */
  salaryConfig: EmployeeSalaryConfig | null;
  onClose: () => void;
  onSave: (employeeId: number, payload: EmployeeSalaryConfigPayload, configId?: number | null) => Promise<void>;
  saving: boolean;
  /** Công đoàn phí thực tế đang áp dụng cho kỳ đang xem (đã tính theo rule
   * 50k/100k hoặc override thủ công ở backend) — null/undefined nếu chưa có
   * dữ liệu chấm công tháng đó để tính. */
  computedUnionFee?: number | null;
  computedUnionFeePeriodLabel?: string | null;
}

const EditSalaryModal: React.FC<EditModalProps> = ({
  employee, salaryConfig, onClose, onSave, saving, computedUnionFee, computedUnionFeePeriodLabel,
}) => {
  useLockBodyScroll(true);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [config, setConfig] = useState<SalaryConfigurationValues>(
    () => buildConfigState(employee, salaryConfig),
  );
  const [standardWorkDaysMode, setStandardWorkDaysMode] = useState<'DEFAULT' | 'FULL_MONTH'>(
    salaryConfig?.standard_work_days_mode ?? employee.standard_work_days_mode ?? 'DEFAULT',
  );
  const [unionFeeExempt, setUnionFeeExempt] = useState<boolean>(salaryConfig?.union_fee_exempt ?? false);
  // Payload chờ xác nhận: mở modal "kết thúc cấu hình cũ" trước khi thực sự lưu.
  const [pendingPayload, setPendingPayload] = useState<EmployeeSalaryConfigPayload | null>(null);
  // Hộp xác nhận đang mở MỐC MỚI từ giữa tháng (POST tạo mốc) thay vì chuyển mốc theo tháng.
  const [pendingMidMonth, setPendingMidMonth] = useState(false);
  const [newEffectiveFrom, setNewEffectiveFrom] = useState<string>('');

  useEffect(() => {
    setValidationError(null);
    setConfig(buildConfigState(employee, salaryConfig));
    setStandardWorkDaysMode(
      salaryConfig?.standard_work_days_mode ?? employee.standard_work_days_mode ?? 'DEFAULT',
    );
    setUnionFeeExempt(salaryConfig?.union_fee_exempt ?? false);
  }, [employee, salaryConfig]);

  const payrollOutput = useMemo(
    () => calculatePayrollOutput(config, computedUnionFee ?? undefined),
    [config, computedUnionFee]
  );

  const updateGroup = <T extends keyof SalaryConfigurationValues>(group: T, value: SalaryConfigurationValues[T]) => {
    setConfig((previous) => ({ ...previous, [group]: value }));
  };

  const lunchPreview = useMemo(
    () => calculateLunchAllowance(
      config.lunchAllowancePolicy,
      calculateActualWorkDays(config.timeAttendance),
      config.timeAttendance.workingDays,
    ),
    [config.lunchAllowancePolicy, config.timeAttendance]
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError(null);

    if (config.lunchAllowancePolicy.monthly_cap > MAX_LUNCH_ALLOWANCE_CAP) {
      setValidationError('Trần phụ cấp ăn trưa không được vượt quá 500.000đ/tháng.');
      return;
    }
    if (!config.effectiveDate) {
      setValidationError('Vui lòng chọn ngày hiệu lực.');
      return;
    }

    // Mỗi lần lưu mở một mốc hiệu lực mới trong salary_salaryemployeeconfig; backend
    // tự đóng mốc đang mở, nên bảng lương các tháng trước mốc này giữ nguyên số cũ.
    const payload: EmployeeSalaryConfigPayload = {
      employee: employee.id,
      effective_from: config.effectiveDate,
      ap_dung_giua_thang: Boolean(config.apDungGiuaThang),

      pay_type: config.baseSalary.payType,
      base_amount: config.baseSalary.amount,
      salary_factor: config.baseSalary.factor,
      region: config.taxPolicy.region,
      regional_minimum: config.baseSalary.regionalMinimum || null,
      standard_work_days_mode: standardWorkDaysMode,

      allowance_transport: config.allowances.transport,
      allowance_phone: config.allowances.phone,
      allowance_housing: config.allowances.housing,
      allowance_hazardous: config.allowances.hazardous,
      allowance_other: config.allowances.other,

      lunch_mode: config.lunchAllowancePolicy.mode,
      lunch_fixed_amount: config.lunchAllowancePolicy.fixed_amount,
      lunch_per_work_day: config.lunchAllowancePolicy.amount_per_work_day,
      lunch_monthly_cap: config.lunchAllowancePolicy.monthly_cap,

      parking_mode: config.parkingAllowancePolicy.mode,
      parking_daily_rate: config.parkingAllowancePolicy.daily_rate,
      parking_monthly_rate: config.parkingAllowancePolicy.monthly_rate,

      responsibility_mode: config.responsibilityAllowancePolicy.mode,
      responsibility_monthly_max: config.responsibilityAllowancePolicy.monthly_max,

      // 0/để trống = dùng số tự động tính theo tỷ lệ công thử việc / chính thức.
      union_fee_override: config.deductions.unionFee > 0 ? config.deductions.unionFee : null,
      union_fee_exempt: unionFeeExempt,

      notes: `Cập nhật từ form cấu hình lương, hiệu lực ${config.effectiveDate}`,
    };

    // Chưa có cấu hình nào → tạo mốc đầu tiên, không có gì để kết thúc.
    if (!salaryConfig) {
      await onSave(employee.id, payload);
      return;
    }

    // Lương đổi thật từ giữa kỳ (tick "Áp dụng từ giữa tháng") và ngày chọn SAU ngày bắt đầu
    // của mốc đang áp dụng => MỞ MỐC MỚI từ đúng ngày đó; mốc cũ giữ nguyên tới hôm trước, tháng
    // đó backend tính lương cơ bản bình quân theo số công trước/sau mốc.
    // Trước đây form chỉ so THÁNG: cùng tháng thì sửa đè mốc cũ (gửi lại ngày cũ), khác tháng thì
    // kéo về ngày 1 — nên không đặt được "10tr từ 12/11" khi tháng 11 đã có mốc 8tr (NV00177
    // Bạc Thị Dung, 16/11/2026).
    const giuaThang = Boolean(config.apDungGiuaThang);
    if (giuaThang && payload.effective_from > salaryConfig.effective_from) {
      if (isFinalizedMonth(salaryConfig, payload.effective_from)) {
        setValidationError(
          `Bảng lương tháng ${formatPeriodVN(payload.effective_from)} đã chốt nên không đặt ngày `
          + 'hiệu lực vào tháng đó được. Chọn một tháng chưa chốt lương.',
        );
        return;
      }
      setPendingMidMonth(true);
      setNewEffectiveFrom(payload.effective_from);
      setPendingPayload(payload);
      return;
    }

    // HR đổi tháng hiệu lực trên form = chủ động chuyển mốc, dù mốc hiện tại có sửa đè
    // được hay không. So theo tháng vì mốc luôn mở vào ngày 1 — trừ mốc giữa tháng: so
    // đúng ngày, và giữ nguyên ngày khi dời (không kéo về ngày 1).
    const movesMilestone = giuaThang
      ? payload.effective_from !== salaryConfig.effective_from
      : monthOf(payload.effective_from) !== monthOf(salaryConfig.effective_from);
    const movedFrom = giuaThang ? payload.effective_from : `${monthOf(payload.effective_from)}-01`;

    // Tháng đã chốt lương là ảnh chụp bất biến — đặt mốc vào đó sẽ tạo ra một cấu hình
    // chưa từng dùng để tính ra bảng lương ấy. Backend cũng chặn, ở đây chặn sớm để HR
    // biết ngay thay vì điền xong mới báo lỗi.
    if (movesMilestone && isFinalizedMonth(salaryConfig, payload.effective_from)) {
      setValidationError(
        `Bảng lương tháng ${formatPeriodVN(payload.effective_from)} đã chốt nên không đặt ngày `
        + 'hiệu lực vào tháng đó được. Chọn một tháng chưa chốt lương.',
      );
      return;
    }

    // Mốc hiện tại chưa dùng để tính bảng lương chốt nào → sửa thẳng, không hỏi, kể cả
    // khi HR đổi tháng hiệu lực. Backend dời chính mốc đó chứ không đẻ mốc mới: mốc
    // nhập sai ngày mà lại sinh thêm một mốc nữa thì tháng cũ vẫn dính giá trị mới,
    // đúng thứ HR đang muốn sửa. Giữ nguyên tháng thì gửi lại đúng ngày của mốc để
    // backend không hiểu nhầm thành dời mốc.
    if (salaryConfig.can_edit_in_place) {
      await onSave(
        employee.id,
        {
          ...payload,
          effective_from: movesMilestone ? movedFrom : salaryConfig.effective_from,
        },
        salaryConfig.id,
      );
      return;
    }

    // Còn lại đều là chuyển mốc, phải xác nhận: hoặc HR đổi tháng, hoặc mốc hiện tại đã
    // dùng để tính bảng lương đã chốt nên sửa đè sẽ viết lại căn cứ của bảng lương đã phát.
    //
    // HR chỉ chọn **tháng bắt đầu**. Ngày đóng mốc cũ không hỏi nữa: backend luôn đóng
    // nó vào ngày liền trước mốc mới, nên chuỗi mốc không bao giờ hở. Trước đây form cho
    // nhập cả hai ngày và đặt lệch nhau là cả một tháng không có cấu hình, engine lặng
    // lẽ bỏ hết phụ cấp của tháng đó.
    //
    // Đổi tháng thì lấy đúng tháng HR chọn; không đổi thì đề xuất tháng sau tháng hiện
    // tại — tháng đang chạy thường chưa chốt lương nhưng đã tính dở, đổi giữa chừng dễ
    // gây tranh cãi.
    const today = new Date().toISOString().slice(0, 10);
    setPendingMidMonth(false);
    setNewEffectiveFrom(
      movesMilestone
        ? movedFrom
        : maxDate(startOfNextMonth(today), startOfNextMonth(salaryConfig.effective_from)),
    );
    setPendingPayload(payload);
  };

  /** Ô chọn tháng trả về 'YYYY-MM'; mốc luôn mở vào ngày 1 nên gắn thêm '-01'. */
  const handleEffectiveMonthChange = (value: string) => {
    setNewEffectiveFrom(value ? `${value}-01` : '');
  };

  const handleConfirmClose = async () => {
    if (!pendingPayload) return;
    if (!newEffectiveFrom) {
      setValidationError('Chọn tháng bắt đầu cho cấu hình mới.');
      return;
    }
    if (isFinalizedMonth(salaryConfig, newEffectiveFrom)) {
      setValidationError(
        `Bảng lương tháng ${formatPeriodVN(newEffectiveFrom)} đã chốt nên không đặt mốc vào tháng đó được.`,
      );
      return;
    }
    if (pendingMidMonth && salaryConfig && newEffectiveFrom <= salaryConfig.effective_from) {
      setValidationError(
        `Ngày đổi lương phải sau ${formatDateVN(salaryConfig.effective_from)} (ngày bắt đầu của cấu hình đang áp dụng).`,
      );
      return;
    }
    // Không gửi close_previous_on: backend tự đóng mốc cũ sát mốc mới.
    const payload: EmployeeSalaryConfigPayload = {
      ...pendingPayload,
      effective_from: newEffectiveFrom,
    };
    setPendingPayload(null);
    if (pendingMidMonth) {
      // Tạo MỐC MỚI (POST) từ đúng ngày đã chọn — PATCH vào mốc hiện tại sẽ chỉ dời/sửa đè mốc đó.
      setPendingMidMonth(false);
      await onSave(employee.id, { ...payload, ap_dung_giua_thang: true }, null);
      return;
    }
    // Vẫn PATCH vào mốc hiện tại: backend thấy mốc đã vướng kỳ chốt nên tự mở mốc mới.
    await onSave(employee.id, payload, salaryConfig?.id ?? null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-5xl mx-4 max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Cấu hình tính lương theo nhân viên</h2>
            <p className="text-sm text-gray-500">{employee.full_name} · {employee.employee_id}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 overflow-y-auto max-h-[calc(90vh-72px)] space-y-4">
          {validationError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ngày hiệu lực</label>
              <input
                type="date"
                value={config.effectiveDate}
                onChange={(event) => setConfig((prev) => ({ ...prev, effectiveDate: event.target.value }))}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              {/* Mặc định mốc lương luôn mở vào ngày 1 vì kỳ lương tính theo tháng.
                  Ô này là ngoại lệ cho trường hợp lương đổi thật từ giữa kỳ. */}
              <label className="mt-2 flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={Boolean(config.apDungGiuaThang)}
                  onChange={(event) =>
                    setConfig((prev) => ({ ...prev, apDungGiuaThang: event.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <span>
                  Áp dụng từ giữa tháng
                  <span className="block text-xs text-gray-500">
                    Tháng có ngày hiệu lực sẽ tính lương cơ bản bình quân theo số công
                    trước/sau ngày đó, khỏi phải bù tay bằng truy tăng. Không tick thì
                    mốc được kéo về ngày 1 như cũ.
                  </span>
                </span>
              </label>
              {config.apDungGiuaThang && config.effectiveDate && (
                <p className="mt-1 text-xs text-amber-700">
                  Tháng {formatPeriodVN(config.effectiveDate)} sẽ chia theo mốc ngày{' '}
                  {parseDate(config.effectiveDate).getDate()}.
                </p>
              )}
            </div>
            <SelectBox
              label="Loại trả lương"
              value={config.baseSalary.payType}
              options={[
                { value: 'monthly', label: 'Theo tháng' },
                { value: 'hourly', label: 'Theo giờ' },
                { value: 'daily', label: 'Theo ngày' },
              ]}
              onChange={(value) =>
                updateGroup('baseSalary', {
                  ...config.baseSalary,
                  payType: value as SalaryConfigurationValues['baseSalary']['payType'],
                })
              }
            />
          </div>

          <SectionCard title="1. Công chuẩn">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <SelectBox
                label="Công chuẩn mặc định"
                value={standardWorkDaysMode}
                options={[
                  { value: 'DEFAULT', label: 'Mặc định' },
                  { value: 'FULL_MONTH', label: 'Full số ngày trong tháng' },
                ]}
                onChange={(value) => setStandardWorkDaysMode(value as 'DEFAULT' | 'FULL_MONTH')}
              />
            </div>
          </SectionCard>

          <SectionCard title="2. Lương cơ bản (Base Salary)">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <NumberField
                label="Lương cơ bản"
                value={config.baseSalary.amount}
                onChange={(value) =>
                  updateGroup('baseSalary', {
                    ...config.baseSalary,
                    amount: value,
                  })
                }
              />
              <NumberField
                label="Hệ số lương"
                value={config.baseSalary.factor}
                onChange={(value) =>
                  updateGroup('baseSalary', {
                    ...config.baseSalary,
                    factor: value,
                  })
                }
                step="0.1"
              />
              <SelectBox
                label="Vùng lương tối thiểu"
                value={config.taxPolicy.region}
                options={[
                  { value: 'I', label: 'Vùng I' },
                  { value: 'II', label: 'Vùng II' },
                  { value: 'III', label: 'Vùng III' },
                  { value: 'IV', label: 'Vùng IV' },
                ]}
                onChange={(value) =>
                  updateGroup('taxPolicy', {
                    ...config.taxPolicy,
                    region: value as SalaryConfigurationValues['taxPolicy']['region'],
                  })
                }
              />
            </div>
            <p className="text-xs text-gray-500">
              Tự động theo vùng lương và ngày hiệu lực (NĐ 293/2025/NĐ-CP, áp dụng từ 01/01/2026).
            </p>
          </SectionCard>

          <SectionCard title="3. Thu nhập bổ sung (Allowances & Earnings)">
            <div className="space-y-4">

              {/* Phụ cấp cố định — 5 khoản; tổng hiện ở ô "Phụ cấp" trên hồ sơ nhân viên */}
              <div className="grid grid-cols-2 md:grid-cols-5 items-end gap-3">
                <NumberField
                  label="Phụ cấp đi lại / xăng xe"
                  value={config.allowances.transport}
                  onChange={(value) => updateGroup('allowances', { ...config.allowances, transport: value })}
                />
                <NumberField
                  label="Phụ cấp điện thoại"
                  value={config.allowances.phone}
                  onChange={(value) => updateGroup('allowances', { ...config.allowances, phone: value })}
                />
                <NumberField
                  label="Phụ cấp nhà ở"
                  value={config.allowances.housing}
                  onChange={(value) => updateGroup('allowances', { ...config.allowances, housing: value })}
                />
                <NumberField
                  label="Phụ cấp độc hại / nguy hiểm"
                  value={config.allowances.hazardous}
                  onChange={(value) => updateGroup('allowances', { ...config.allowances, hazardous: value })}
                />
                <NumberField
                  label="Phụ cấp khác"
                  value={config.allowances.other}
                  onChange={(value) => updateGroup('allowances', { ...config.allowances, other: value })}
                />
              </div>
              <p className="text-xs text-gray-500">
                Lương cơ bản và tổng phụ cấp cố định theo tháng (
                <strong>
                  {formatCurrency(
                    config.allowances.transport + config.allowances.phone + config.allowances.housing
                    + config.allowances.hazardous + config.allowances.other
                    + (config.lunchAllowancePolicy.mode === 'fixed'
                      ? Math.min(config.lunchAllowancePolicy.fixed_amount, config.lunchAllowancePolicy.monthly_cap)
                      : 0)
                    + (config.parkingAllowancePolicy.mode === 'monthly' ? config.parkingAllowancePolicy.monthly_rate : 0)
                    + (config.responsibilityAllowancePolicy.mode === 'fixed' ? config.responsibilityAllowancePolicy.monthly_max : 0),
                  )}
                </strong>
                : 5 khoản trên + ăn trưa / gửi xe / trách nhiệm nếu chọn cố định theo tháng, ăn trưa chỉ tính khi phòng
                ban được hưởng) tự cập nhật sang hồ sơ nhân viên khi mốc có hiệu lực; hồ sơ hiện chi tiết từng khoản.
              </p>

              {/* Phụ cấp ăn trưa */}
              <div className="rounded-lg border border-amber-200 bg-amber-50">
                <div className="px-4 py-3 space-y-3">
                  <p className="text-sm font-semibold text-amber-800">Phụ cấp ăn trưa</p>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <SelectBox
                      label="Cơ chế chi trả"
                      value={config.lunchAllowancePolicy.mode}
                      options={[
                        { value: 'fixed', label: 'Cố định theo tháng' },
                        { value: 'actual_working_day', label: 'Theo ngày công thực tế' },
                      ]}
                      onChange={(value) =>
                        updateGroup('lunchAllowancePolicy', {
                          ...config.lunchAllowancePolicy,
                          mode: value as LunchAllowancePolicy['mode'],
                        })
                      }
                    />
                    {config.lunchAllowancePolicy.mode === 'actual_working_day' ? (
                      <>
                        <NumberField
                          label="Mức tối đa/tháng"
                          value={config.lunchAllowancePolicy.monthly_cap}
                          onChange={(value) =>
                            updateGroup('lunchAllowancePolicy', {
                              ...config.lunchAllowancePolicy,
                              monthly_cap: Math.min(Math.max(value, 0), MAX_LUNCH_ALLOWANCE_CAP),
                            })
                          }
                        />
                        <div className="rounded-md border border-amber-200 bg-white px-3 py-2">
                          <p className="text-xs text-gray-500">Mức/ngày công</p>
                          <p className="text-sm font-semibold text-amber-700">
                            {config.timeAttendance.workingDays > 0
                              ? formatCurrency(Math.round(Math.min(config.lunchAllowancePolicy.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP) / config.timeAttendance.workingDays))
                              : '—'}
                          </p>
                          <p className="text-xs text-gray-400">{config.timeAttendance.workingDays} công chuẩn</p>
                        </div>
                        <div className="rounded-md border border-amber-300 bg-amber-100 px-3 py-2">
                          <p className="text-xs text-gray-500">Tạm tính</p>
                          <p className="text-sm font-bold text-amber-800">{formatCurrency(lunchPreview)}</p>
                          <p className="text-xs text-gray-500">{formatNumber(calculateActualWorkDays(config.timeAttendance))} ngày công</p>
                        </div>
                      </>
                    ) : (
                      <>
                        <NumberField
                          label="Mức cố định/tháng"
                          value={config.lunchAllowancePolicy.fixed_amount}
                          onChange={(value) =>
                            updateGroup('lunchAllowancePolicy', {
                              ...config.lunchAllowancePolicy,
                              fixed_amount: value,
                            })
                          }
                        />
                        <NumberField
                          label="Trần/tháng (tối đa 500.000)"
                          value={config.lunchAllowancePolicy.monthly_cap}
                          onChange={(value) =>
                            updateGroup('lunchAllowancePolicy', {
                              ...config.lunchAllowancePolicy,
                              monthly_cap: Math.min(Math.max(value, 0), MAX_LUNCH_ALLOWANCE_CAP),
                            })
                          }
                        />
                        <div className="rounded-md border border-amber-300 bg-amber-100 px-3 py-2">
                          <p className="text-xs text-gray-500">Tạm tính</p>
                          <p className="text-sm font-bold text-amber-800">{formatCurrency(lunchPreview)}</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Phụ cấp gửi xe */}
              <div className="rounded-lg border border-blue-200 bg-blue-50">
                <div className="px-4 py-3 space-y-3">
                  <p className="text-sm font-semibold text-blue-800">Phụ cấp gửi xe</p>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <SelectBox
                      label="Hình thức"
                      value={config.parkingAllowancePolicy.mode}
                      options={[
                        { value: 'none', label: 'Không có' },
                        { value: 'daily', label: 'Vé ngày' },
                        { value: 'monthly', label: 'Vé tháng' },
                      ]}
                      onChange={(value) =>
                        updateGroup('parkingAllowancePolicy', {
                          ...config.parkingAllowancePolicy,
                          mode: value as ParkingAllowancePolicy['mode'],
                        })
                      }
                    />
                    {config.parkingAllowancePolicy.mode === 'daily' && (
                      <>
                        <NumberField
                          label="Giá vé/ngày"
                          value={config.parkingAllowancePolicy.daily_rate}
                          onChange={(value) =>
                            updateGroup('parkingAllowancePolicy', { ...config.parkingAllowancePolicy, daily_rate: value })
                          }
                        />
                        <div className="rounded-md border border-blue-300 bg-blue-100 px-3 py-2">
                          <p className="text-xs text-gray-500">Tạm tính</p>
                          <p className="text-sm font-bold text-blue-800">
                            {formatCurrency(calculateParkingAllowance(config.parkingAllowancePolicy, calculateActualWorkDays(config.timeAttendance)))}
                          </p>
                          <p className="text-xs text-gray-500">
                            {Math.ceil(calculateActualWorkDays(config.timeAttendance))} ngày × {config.parkingAllowancePolicy.daily_rate.toLocaleString('vi-VN')}đ
                          </p>
                        </div>
                      </>
                    )}
                    {config.parkingAllowancePolicy.mode === 'monthly' && (
                      <>
                        <NumberField
                          label="Giá vé tháng"
                          value={config.parkingAllowancePolicy.monthly_rate}
                          onChange={(value) =>
                            updateGroup('parkingAllowancePolicy', { ...config.parkingAllowancePolicy, monthly_rate: value })
                          }
                        />
                        <div className="rounded-md border border-blue-300 bg-blue-100 px-3 py-2">
                          <p className="text-xs text-gray-500">Cố định/tháng</p>
                          <p className="text-sm font-bold text-blue-800">{formatCurrency(config.parkingAllowancePolicy.monthly_rate)}</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Phụ cấp trách nhiệm */}
              <div className="rounded-lg border border-purple-200 bg-purple-50">
                <div className="px-4 py-3 space-y-3">
                  <p className="text-sm font-semibold text-purple-800">Phụ cấp trách nhiệm / chức vụ</p>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <SelectBox
                      label="Cơ chế chi trả"
                      value={config.responsibilityAllowancePolicy.mode}
                      options={[
                        { value: 'none', label: 'Không có' },
                        { value: 'fixed', label: 'Cố định theo tháng' },
                        { value: 'actual_working_day', label: 'Theo ngày công thực tế' },
                      ]}
                      onChange={(value) =>
                        updateGroup('responsibilityAllowancePolicy', {
                          ...config.responsibilityAllowancePolicy,
                          mode: value as ResponsibilityAllowancePolicy['mode'],
                        })
                      }
                    />
                    {config.responsibilityAllowancePolicy.mode !== 'none' && (
                      <>
                        <NumberField
                          label={config.responsibilityAllowancePolicy.mode === 'fixed' ? 'Mức cố định/tháng' : 'Mức tối đa/tháng'}
                          value={config.responsibilityAllowancePolicy.monthly_max}
                          onChange={(value) =>
                            updateGroup('responsibilityAllowancePolicy', { ...config.responsibilityAllowancePolicy, monthly_max: value })
                          }
                        />
                        {config.responsibilityAllowancePolicy.mode === 'actual_working_day' && (
                          <div className="rounded-md border border-purple-200 bg-white px-3 py-2">
                            <p className="text-xs text-gray-500">Mức/ngày công</p>
                            <p className="text-sm font-semibold text-purple-700">
                              {config.timeAttendance.workingDays > 0
                                ? formatCurrency(Math.round(config.responsibilityAllowancePolicy.monthly_max / config.timeAttendance.workingDays))
                                : '—'}
                            </p>
                            <p className="text-xs text-gray-400">{config.timeAttendance.workingDays} công chuẩn</p>
                          </div>
                        )}
                        <div className="rounded-md border border-purple-300 bg-purple-100 px-3 py-2">
                          <p className="text-xs text-gray-500">Tạm tính</p>
                          <p className="text-sm font-bold text-purple-800">
                            {formatCurrency(calculateResponsibilityAllowance(
                              config.responsibilityAllowancePolicy,
                              calculateActualWorkDays(config.timeAttendance),
                              config.timeAttendance.workingDays,
                            ))}
                          </p>
                          {config.responsibilityAllowancePolicy.mode === 'actual_working_day' && (
                            <p className="text-xs text-gray-500">{formatNumber(calculateActualWorkDays(config.timeAttendance))} ngày công</p>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

            </div>
          </SectionCard>

          <SectionCard title="4. Công đoàn phí">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="flex items-start gap-2 cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    checked={config.deductions.unionFeeExempt}
                    onChange={(event) =>
                      updateGroup('deductions', { ...config.deductions, unionFeeExempt: event.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm text-gray-800">
                    Miễn phí công đoàn
                    <span className="block text-xs text-gray-500">
                      Nhân viên không tham gia công đoàn — không thu đồng nào, thắng cả số override bên dưới.
                    </span>
                  </span>
                </label>
                <NumberField
                  label="Công đoàn phí (override đặc biệt — để trống/0 nếu dùng số tự động)"
                  value={config.deductions.unionFee}
                  onChange={(value) => updateGroup('deductions', { ...config.deductions, unionFee: value })}
                  disabled={config.deductions.unionFeeExempt}
                />
                <p className="text-xs text-gray-500 mt-1">
                  {config.deductions.unionFeeExempt ? (
                    <>Đang <strong className="text-gray-700">miễn phí công đoàn</strong> — bảng lương sẽ thu 0đ, bỏ qua cả số tự động lẫn override.</>
                  ) : computedUnionFee != null ? (
                    <>
                      Nếu để trống/0: tự động tính theo tỷ lệ công thử việc/chính thức — số đang áp dụng
                      cho bảng lương tháng <strong>{computedUnionFeePeriodLabel}</strong> hiện là{' '}
                      <strong className="text-gray-700">{formatCurrency(computedUnionFee)}</strong>. Nhập bất kỳ
                      số dương nào ở trên (kể cả đúng 50.000đ hoặc 100.000đ) để ép cứng đúng số đó, bỏ qua tính tự động.
                    </>
                  ) : (
                    'Chưa có dữ liệu chấm công của kỳ đang xem để tính tự động — số hiển thị ở trên chỉ mang tính tham khảo.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="union_fee_exempt"
                  checked={unionFeeExempt}
                  onChange={(event) => setUnionFeeExempt(event.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <label htmlFor="union_fee_exempt" className="text-sm text-gray-700">
                  Miễn hẳn phí công đoàn
                </label>
              </div>
            </div>
          </SectionCard>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              {saving ? (
                <ArrowPathIcon className="h-4 w-4 animate-spin" />
              ) : (
                <CheckIcon className="h-4 w-4" />
              )}
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>

      {/* Xác nhận chuyển mốc: kết thúc cấu hình cũ rồi mở cấu hình mới */}
      {pendingPayload && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg">
            <div className="px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">
                {pendingMidMonth ? 'Đổi lương từ giữa tháng' : 'Chuyển sang cấu hình mới'}
              </h3>
              <p className="text-sm text-gray-500 mt-0.5">
                Cấu hình cũ vẫn được giữ lại để tính đúng lương những tháng nó đã áp dụng.
              </p>
            </div>

            <div className="px-5 py-4 space-y-4">
              <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
                <p className="text-xs text-gray-500">Cấu hình đang áp dụng</p>
                <p className="font-medium text-gray-900">
                  Từ {salaryConfig?.effective_from}
                  {salaryConfig?.effective_to ? ` đến ${salaryConfig.effective_to}` : ' (chưa kết thúc)'}
                  {' · '}
                  {formatCurrency(Number(salaryConfig?.base_amount ?? 0))}
                </p>
                {!!salaryConfig?.finalized_periods?.length && (
                  <p className="text-xs text-amber-700 mt-1">
                    Đã dùng để tính bảng lương {salaryConfig.finalized_periods.join(', ')} — đã chốt,
                    nên phải mở mốc mới thay vì sửa đè.
                  </p>
                )}
              </div>

              {pendingMidMonth ? (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Cấu hình mới áp dụng từ ngày
                  </label>
                  <input
                    type="date"
                    value={newEffectiveFrom}
                    min={salaryConfig ? addDays(salaryConfig.effective_from, 1) : undefined}
                    onChange={(event) => setNewEffectiveFrom(event.target.value)}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  {!!newEffectiveFrom && (
                    <p className="text-xs text-gray-600 mt-1">
                      Cấu hình cũ áp dụng tới {formatDateVN(addDays(newEffectiveFrom, -1))}, cấu hình mới
                      áp dụng từ {formatDateVN(newEffectiveFrom)}. Tháng {formatPeriodVN(newEffectiveFrom)} tính
                      lương cơ bản bình quân theo số công trước/sau ngày này.
                    </p>
                  )}
                </div>
              ) : (
              <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Cấu hình mới áp dụng từ tháng
                </label>
                <input
                  type="month"
                  value={newEffectiveFrom ? newEffectiveFrom.slice(0, 7) : ''}
                  min={salaryConfig ? startOfNextMonth(salaryConfig.effective_from).slice(0, 7) : undefined}
                  onChange={(event) => handleEffectiveMonthChange(event.target.value)}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                {!!newEffectiveFrom && (
                  <p className="text-xs text-gray-600 mt-1">
                    Cấu hình cũ kết thúc {formatDateVN(addDays(newEffectiveFrom, -1))}, cấu hình mới
                    áp dụng từ {formatDateVN(newEffectiveFrom)}.
                  </p>
                )}
              </div>
              <p className="text-xs text-gray-500 -mt-2">
                Chỉ chọn tháng vì kỳ lương tính theo tháng — mốc cũ tự kết thúc sát ngày mốc mới bắt
                đầu nên không có tháng nào thiếu cấu hình. Không chọn được tháng đã chốt lương.
              </p>
              </>
              )}

              <div className="rounded-md border border-primary-200 bg-primary-50 px-3 py-2 text-sm">
                <p className="text-xs text-primary-700">Cấu hình mới</p>
                <p className="font-semibold text-primary-800">
                  Từ {newEffectiveFrom || '—'} · {formatCurrency(config.baseSalary.amount)}
                </p>
              </div>

              {(() => {
                const changes = salaryConfig && pendingPayload
                  ? diffConfig(salaryConfig, pendingPayload)
                  : [];
                if (!changes.length) {
                  return (
                    <p className="text-sm text-gray-500">
                      Không có trường nào thay đổi giá trị — chỉ tách mốc hiệu lực.
                    </p>
                  );
                }
                return (
                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-1.5">
                      {changes.length} trường thay đổi
                    </p>
                    <div className="max-h-48 overflow-y-auto rounded-md border border-gray-200 divide-y divide-gray-100">
                      {changes.map((c) => (
                        <div key={c.field} className="flex items-baseline gap-2 px-3 py-1.5 text-sm">
                          <span className="text-gray-600 flex-1 min-w-0 truncate">{c.label}</span>
                          <span className="text-gray-400 line-through whitespace-nowrap">{c.from}</span>
                          <span className="text-gray-400">→</span>
                          <span className="font-medium text-gray-900 whitespace-nowrap">{c.to}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {validationError && (
              <div className="mx-5 mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {validationError}
              </div>
            )}

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button
                type="button"
                onClick={() => { setValidationError(null); setPendingPayload(null); setPendingMidMonth(false); }}
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={handleConfirmClose}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700 disabled:opacity-50"
              >
                {saving ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <CheckIcon className="h-4 w-4" />}
                Kết thúc cũ & tạo mới
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Salary Config Import helpers ────────────────────────────────────────────

function extractScCellNumber(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'object' && 'result' in (raw as object))
    return extractScCellNumber((raw as { result: unknown }).result);
  if (typeof raw === 'string') {
    let s = raw.replace(/\s/g, '');
    // 60.000.000 hoặc 60.000.000,50  →  dấu chấm là phân cách hàng nghìn
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, '').replace(',', '.');
    // 60,000,000 hoặc 60,000,000.50  →  dấu phẩy là phân cách hàng nghìn
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
      s = s.replace(/,/g, '');
    // 60000000 hoặc 60000.5  →  không có phân cách, giữ nguyên
    }
    const n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  }
  return 0;
}

function extractScCellString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'object' && 'result' in (raw as object))
    return extractScCellString((raw as { result: unknown }).result);
  return String(raw).trim();
}

/** Chuẩn hoá ngày hiệu lực về YYYY-MM-DD.
 *  Nhận: Date object, "2026-01-15", "15/01/2026", "15-01-2026", "2026/01/15" */
function normalizeEffectiveDate(raw: unknown): string {
  if (raw === null || raw === undefined) return '';

  // ExcelJS trả về Date object khi cell được format kiểu Date
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return '';
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (typeof raw === 'object' && 'result' in (raw as object)) {
    return normalizeEffectiveDate((raw as { result: unknown }).result);
  }

  const s = String(raw).trim();
  if (!s) return '';

  // YYYY-MM-DD hoặc YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY hoặc DD-MM-YYYY (định dạng Việt Nam phổ biến)
  const vnMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vnMatch) {
    const [, d, m, y] = vnMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return s; // trả về nguyên bản để validate báo lỗi
}

const SC_LUNCH_MODE_MAP: Record<string, string> = {
  'Cố định theo tháng': 'fixed',
  'Theo ngày công thực tế': 'actual_working_day',
};
const SC_PARKING_MODE_MAP: Record<string, string> = {
  'Không có': 'none', 'Vé ngày': 'daily', 'Vé tháng': 'monthly',
};
const SC_RESP_MODE_MAP: Record<string, string> = {
  'Không có': 'none', 'Cố định theo tháng': 'fixed', 'Theo ngày công thực tế': 'actual_working_day',
};
const SC_INS_MODE_MAP: Record<string, string> = {
  'Theo lương chính thức': 'official', 'Tùy chỉnh': 'custom',
};

async function downloadSalaryConfigTemplate() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Cấu Hình Lương');
  ws.columns = [
    { header: 'Mã nhân viên',               key: 'a', width: 18 },
    { header: 'Ngày hiệu lực (YYYY-MM-DD)',  key: 'b', width: 22 },
    { header: 'Lương cơ bản',               key: 'c', width: 18 },
    { header: 'Hệ số lương',                key: 'd', width: 14 },
    { header: 'PC Ăn trưa - Chế độ',        key: 'e', width: 26 },
    { header: 'PC Ăn trưa - Mức/tháng',     key: 'f', width: 22 },
    { header: 'PC Gửi xe - Chế độ',         key: 'g', width: 22 },
    { header: 'PC Gửi xe - Giá vé',         key: 'h', width: 18 },
    { header: 'PC Trách nhiệm - Chế độ',    key: 'i', width: 26 },
    { header: 'PC Trách nhiệm - Mức/tháng', key: 'j', width: 26 },
    { header: 'Vùng lương tối thiểu',        key: 'k', width: 20 },
    { header: 'Chế độ đóng bảo hiểm',       key: 'l', width: 26 },
    { header: 'Mức lương đóng BH tùy chỉnh', key: 'm', width: 28 },
    { header: 'Số người phụ thuộc',          key: 'n', width: 20 },
    { header: 'Phí công đoàn',              key: 'o', width: 16 },
  ];
  ws.getRow(1).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
    cell.font = { color: { argb: 'FFFFFFFF' }, bold: true, size: 11 };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  ws.getRow(1).height = 36;
  for (let r = 2; r <= 500; r++) {
    ws.getCell(`E${r}`).dataValidation = { type: 'list', formulae: ['"Cố định theo tháng,Theo ngày công thực tế"'], showErrorMessage: true };
    ws.getCell(`G${r}`).dataValidation = { type: 'list', formulae: ['"Không có,Vé ngày,Vé tháng"'], showErrorMessage: true };
    ws.getCell(`I${r}`).dataValidation = { type: 'list', formulae: ['"Không có,Cố định theo tháng,Theo ngày công thực tế"'], showErrorMessage: true };
    ws.getCell(`K${r}`).dataValidation = { type: 'list', formulae: ['"I,II,III,IV"'], showErrorMessage: true };
    ws.getCell(`L${r}`).dataValidation = { type: 'list', formulae: ['"Theo lương chính thức,Tùy chỉnh"'], showErrorMessage: true };
  }
  const exRow = ws.addRow(['NV001', '2026-01-01', 8000000, 1, 'Theo ngày công thực tế', 500000, 'Vé ngày', 20000, 'Cố định theo tháng', 1000000, 'I', 'Theo lương chính thức', 0, 0, 10000]);
  exRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
    cell.font = { color: { argb: 'FF9CA3AF' }, italic: true };
  });
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = 'template_cau_hinh_luong.xlsx'; a.click();
  URL.revokeObjectURL(url);
}

async function parseSalaryConfigExcel(file: File): Promise<{ rows: ParsedSalaryConfigRow[]; error: string | null }> {
  try {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) return { rows: [], error: 'File không có sheet nào.' };
    const rows: ParsedSalaryConfigRow[] = [];
    ws.eachRow((row, idx) => {
      if (idx === 1) return;
      const code = row.getCell(1).value != null ? String(row.getCell(1).value).trim() : '';
      if (!code) return;
      const effectiveDate = normalizeEffectiveDate(row.getCell(2).value);
      const bs = extractScCellNumber(row.getCell(3).value);
      const sf = extractScCellNumber(row.getCell(4).value);
      // "Ngày hiệu lực" chỉ thật sự được backend dùng khi có đổi Lương cơ bản/Hệ số
      // lương (nó chỉ gắn vào baseSalary.effectiveDate — xem BulkSalaryConfigImportView).
      // Các cột khác (công đoàn phí, phụ cấp...) không liên quan gì đến ngày này, nên
      // không bắt buộc phải điền nếu dòng đó không đổi lương cơ bản/hệ số lương.
      const changingBaseSalary = bs > 0 || sf > 0;
      const errors: string[] = [];
      if (!effectiveDate) {
        if (changingBaseSalary) errors.push('Thiếu ngày hiệu lực (bắt buộc khi đổi Lương cơ bản/Hệ số lương)');
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
        errors.push(`Ngày hiệu lực không hợp lệ: "${effectiveDate}" (dùng YYYY-MM-DD hoặc DD/MM/YYYY)`);
      }
      const lunchRaw   = extractScCellString(row.getCell(5).value);
      const parkRaw    = extractScCellString(row.getCell(7).value);
      const respRaw    = extractScCellString(row.getCell(9).value);
      const regionRaw  = extractScCellString(row.getCell(11).value);
      const insRaw     = extractScCellString(row.getCell(12).value);
      if (lunchRaw  && !SC_LUNCH_MODE_MAP[lunchRaw])   errors.push(`PC ăn trưa: "${lunchRaw}" không hợp lệ`);
      if (parkRaw   && !SC_PARKING_MODE_MAP[parkRaw])  errors.push(`PC gửi xe: "${parkRaw}" không hợp lệ`);
      if (respRaw   && !SC_RESP_MODE_MAP[respRaw])     errors.push(`PC TN: "${respRaw}" không hợp lệ`);
      if (regionRaw && !['I','II','III','IV'].includes(regionRaw)) errors.push(`Vùng: "${regionRaw}" không hợp lệ`);
      if (insRaw    && !SC_INS_MODE_MAP[insRaw])       errors.push(`BH: "${insRaw}" không hợp lệ`);
      const parsed: ParsedSalaryConfigRow = {
        employee_code: code, effective_date: effectiveDate, rowIndex: idx,
        parseError: errors.length ? errors.join('; ') : undefined,
      };
      if (bs > 0) parsed.basic_salary = bs;
      if (sf > 0) parsed.salary_factor = sf;
      if (lunchRaw)  { parsed.lunch_mode = SC_LUNCH_MODE_MAP[lunchRaw] ?? lunchRaw; }
      const la = extractScCellNumber(row.getCell(6).value);  if (la > 0) parsed.lunch_amount = la;
      if (parkRaw)   { parsed.parking_mode = SC_PARKING_MODE_MAP[parkRaw] ?? parkRaw; }
      const pr = extractScCellNumber(row.getCell(8).value);  if (pr > 0) parsed.parking_rate = pr;
      if (respRaw)   { parsed.responsibility_mode = SC_RESP_MODE_MAP[respRaw] ?? respRaw; }
      const ra = extractScCellNumber(row.getCell(10).value); if (ra > 0) parsed.responsibility_amount = ra;
      if (regionRaw) parsed.region = regionRaw;
      if (insRaw)    parsed.insurance_mode = SC_INS_MODE_MAP[insRaw] ?? insRaw;
      const io = extractScCellNumber(row.getCell(13).value); if (io > 0) parsed.insurance_override = io;
      const dc = row.getCell(14).value; if (dc != null) parsed.dependent_count = extractScCellNumber(dc);
      const uf = row.getCell(15).value; if (uf != null) parsed.union_fee = extractScCellNumber(uf);
      rows.push(parsed);
    });
    if (!rows.length) return { rows: [], error: 'File không có dữ liệu.' };
    return { rows, error: null };
  } catch {
    return { rows: [], error: 'Không thể đọc file.' };
  }
}

// Bộ cột của file Excel bảng lương. Để ở cấp module vì có HAI nút cùng dùng:
// "Xuất Excel bảng lương" (một tháng) và "Xuất bảng lương tổng hợp" (nhiều tháng,
// tách theo pháp nhân). Chung một nguồn thì hai file không bao giờ lệch cột nhau.
const MONEY_FMT = { numFmt: '#,##0' };

const PAYROLL_EXCEL_COLUMNS = [
      { header: 'Mã NV', key: 'ma_nv', width: 14 },
      { header: 'Họ và tên', key: 'ho_va_ten', width: 24 },
      { header: 'Phòng ban', key: 'phong_ban', width: 18 },
      // Quản lý trực tiếp hiện tại (BE gắn vào từng dòng) — HCNS lọc file theo quản lý
      { header: 'Quản lý', key: 'quan_ly', width: 24 },
      { header: 'Pháp nhân con', key: 'phap_nhan_con', width: 22 },
      { header: 'Loại hợp đồng', key: 'loai_hop_dong', width: 26 },
      { header: 'Trạng thái HĐ', key: 'trang_thai_hop_dong', width: 14 },
      { header: 'Năm', key: 'year', width: 8 },
      { header: 'Tháng', key: 'month', width: 8 },
      { header: 'Lương cơ bản', key: 'luong_co_ban', width: 16, style: MONEY_FMT },
      // numFmt ép cứng định dạng số thường (không phải ngày/giờ) — công có thể lẻ
      // (vd 26.5), để "General" mặc định thì một số phần mềm mở file (không phải
      // Excel gốc) có thể tự đoán nhầm đây là ngày và hiển thị ra số serial ngày.
      { header: 'Công chuẩn', key: 'cong_chuan', width: 12, style: { numFmt: '0.##' } },
      { header: 'Tổng công', key: 'tong_cong', width: 12, style: { numFmt: '0.##' } },
      { header: 'Lương ngày công thực tế', key: 'luong_ngay_cong', width: 20, style: MONEY_FMT },
      { header: 'Lương doanh số', key: 'luong_doanh_so', width: 16, style: MONEY_FMT },
      { header: 'Lương tăng ca', key: 'luong_tang_ca', width: 14, style: MONEY_FMT },
      { header: 'Lương trực ca', key: 'luong_truc_ca', width: 14, style: MONEY_FMT },
      { header: 'Thu nhập khác', key: 'thu_nhap_khac', width: 14, style: MONEY_FMT },
      { header: 'Tổng khoản lương (III)', key: 'tong_luong_iii', width: 18, style: MONEY_FMT },
      { header: 'PC gửi xe', key: 'phu_cap_gui_xe', width: 14, style: MONEY_FMT },
      { header: 'PC ăn trưa', key: 'phu_cap_an_trua', width: 14, style: MONEY_FMT },
      { header: 'PC trách nhiệm', key: 'phu_cap_trach_nhiem', width: 16, style: MONEY_FMT },
      { header: 'PC khác', key: 'phu_cap_khac', width: 14, style: MONEY_FMT },
      { header: 'Tổng phụ cấp (IV)', key: 'tong_phu_cap_iv', width: 16, style: MONEY_FMT },
      { header: 'Thưởng', key: 'thuong', width: 12, style: MONEY_FMT },
      { header: 'Tổng thu nhập (VI)', key: 'tong_thu_nhap_vi', width: 18, style: MONEY_FMT },
      { header: 'BHXH', key: 'bhxh', width: 12, style: MONEY_FMT },
      { header: 'BHYT', key: 'bhyt', width: 12, style: MONEY_FMT },
      { header: 'BHTN', key: 'bhtn', width: 12, style: MONEY_FMT },
      { header: 'Tổng BH', key: 'tong_bh', width: 12, style: MONEY_FMT },
      // Phần doanh nghiệp trích nộp. KHÔNG trừ vào lương nhân viên — để HCNS đối
      // chiếu với bảng kê nộp cơ quan BHXH, nên không vào cột tổng giảm trừ nào.
      // Ba cấu phần để trống khi tỷ lệ gộp lệch chuẩn (vd hồ sơ truy thu BHYT ghi
      // 4,5%/0%): backend trả null thay vì đoán, thà trống còn hơn bịa số.
      { header: 'DN: BHXH (17,5%)', key: 'bh_dn_bhxh', width: 16, style: MONEY_FMT },
      { header: 'DN: BHYT (3%)', key: 'bh_dn_bhyt', width: 14, style: MONEY_FMT },
      { header: 'DN: BHTN (1%)', key: 'bh_dn_bhtn', width: 14, style: MONEY_FMT },
      { header: 'DN trích nộp (21,5%)', key: 'bh_dn_cong', width: 18, style: MONEY_FMT },
      { header: 'Tổng nộp cơ quan BH (32%)', key: 'bh_tong_nop', width: 22, style: MONEY_FMT },
      { header: 'Công đoàn', key: 'cong_doan', width: 12, style: MONEY_FMT },
      { header: 'Phạt đi muộn', key: 'tong_phat', width: 14, style: MONEY_FMT },
      { header: 'Phạt biên bản', key: 'tong_phat_bienban', width: 14, style: MONEY_FMT },
      { header: 'Tổng giảm trừ (VII)', key: 'tong_giam_tru_vii', width: 18, style: MONEY_FMT },
      { header: 'Truy tăng', key: 'truy_tang', width: 14, style: MONEY_FMT },
      { header: 'Truy thu', key: 'truy_thu', width: 14, style: MONEY_FMT },
      { header: 'Điều chỉnh (VIII)', key: 'dieu_chinh', width: 16, style: MONEY_FMT },
      // Cột chữ, đặt ngay sau số tiền điều chỉnh để kế toán đọc bảng là biết khoản
      // truy tăng/truy thu đó vì sao (vd "Truy thu BHYT"), không phải mở lại bản ghi.
      { header: 'Lý do điều chỉnh', key: 'ly_do_dieu_chinh', width: 28 },
      // Khối cột để khớp tờ khai quyết toán thuế TNCN, xếp đúng thứ tự kế toán
      // đang dùng: tổng lương được trả -> thu nhập chịu thuế [12] -> các khoản
      // giảm trừ -> thu nhập tính thuế [21] -> số thuế.
      //
      // "Tổng lương phải trả" CỐ Ý không trừ bảo hiểm — chỉ trừ công đoàn và hai
      // khoản phạt, rồi CỘNG Điều chỉnh (VIII). Đây là số kế toán dùng, khác
      // "Lương thực lĩnh (IX)" ở chỗ không trừ bảo hiểm.
      //
      //     Tổng lương phải trả = Tổng thu nhập (VI) − công đoàn − phạt đi muộn
      //                           − phạt biên bản + Điều chỉnh (VIII)
      //
      // Vế Điều chỉnh thêm theo yêu cầu kế toán 16/10/2026: thiếu nó thì người bị
      // truy thu vẫn hiện nguyên lương chưa trừ, người được truy tăng thì thiếu
      // phần được cộng — lệch đúng bằng số truy thu/truy tăng của kỳ.
      { header: 'Tổng lương phải trả', key: 'tong_luong_phai_tra', width: 20, style: MONEY_FMT },
      { header: 'Tổng thu nhập chịu thuế', key: 'tong_thu_nhap_chiu_thue', width: 22, style: MONEY_FMT },
      { header: 'Giảm trừ gia cảnh (bản thân)', key: 'giam_tru_ban_than', width: 24, style: MONEY_FMT },
      { header: 'Số người phụ thuộc', key: 'so_nguoi_phu_thuoc', width: 16, style: { numFmt: '0' } },
      { header: 'Giảm trừ người phụ thuộc', key: 'giam_tru_nguoi_phu_thuoc', width: 24, style: MONEY_FMT },
      { header: 'Thu nhập tính thuế', key: 'thu_nhap_tinh_thue', width: 20, style: MONEY_FMT },
      { header: 'Thuế TNCN (X)', key: 'thue_tncn', width: 14, style: MONEY_FMT },
      { header: 'Tạm ứng (XI)', key: 'tam_ung', width: 14, style: MONEY_FMT },
      { header: 'Lương thực lĩnh (IX)', key: 'luong_thuc_linh', width: 18, style: MONEY_FMT },
      { header: 'Còn phải thanh toán (XII)', key: 'con_phai_thanh_toan', width: 22, style: MONEY_FMT },
];

// Dựng dòng dữ liệu xuất Excel từ bảng lương một tháng. Tách khỏi useMemo để nút
// "Xuất bảng lương tổng hợp" dùng lại được cho các tháng KHÁC tháng đang xem —
// tháng khác không nằm trong state nên phải truyền dữ liệu vào từ ngoài.
// Phần doanh nghiệp trích nộp BHXH, đọc thẳng số backend đã tính.
// Không tự nhân lại ở frontend: hồ sơ BHXH chỉ lưu tỷ lệ GỘP mỗi bên, nên ba cấu
// phần chỉ tách được khi tỷ lệ gộp đúng chuẩn. Backend trả `null` cho trường hợp
// lệch chuẩn (dữ liệu thật có hồ sơ truy thu BHYT ghi 4,5% NLĐ / 0% DN) — giữ
// nguyên null để ô Excel bỏ trống, thà trống còn hơn bịa một con số sai.
const layBaoHiemDoanhNghiep = (record: SalaryRecord) => {
  const r = record as unknown as Record<string, number | null | undefined>;
  return {
    bh_dn_bhxh: r.bh_dn_bhxh ?? null,
    bh_dn_bhyt: r.bh_dn_bhyt ?? null,
    bh_dn_bhtn: r.bh_dn_bhtn ?? null,
    bh_dn_cong: Math.round(toNumber(r.bh_dn_cong)),
    bh_tong_nop: Math.round(toNumber(r.bh_tong_nop)),
  };
};

const buildPayrollDetailRows = (
  salaryRecords: SalaryRecord[],
  employees: Employee[],
  salaryCommissions: CommissionRecord[],
) => {
    return salaryRecords.map((record) => {
      const employee = employees.find((e) => e.id === record.employee_id);
      const recordCommissions = salaryCommissions.filter((item) => item.employee === record.employee_id);
      const payslipComputation = calculatePayslipNetPayable(record, employee, recordCommissions);
      const payrollTax = payslipComputation.payrollTax;

      const stdDays = getResolvedStandardWorkDays(record, employee ?? null);
      const workdayBreakdown = getWorkdaySalaryBreakdown(record, employee);
      const luongCoBan = record.luong_co_ban ?? 0;
      const luongNgayCongThucTe = soTheoBackend(record, 'luong_ngay_cong', workdayBreakdown.tongLuongNgayCong);
      const luongTangCa = record.luong_tang_ca ?? 0;
      const luongTrucCa = record.truc_toi ?? 0;
      const luongDoanhSo = getSalesCommissionAmount(record, recordCommissions);
      const thuNhapKhac = (record as unknown as Record<string, number>)['thu_nhap_khac'] ?? 0;
      const thuong = (record as unknown as Record<string, number>)['thuong'] ?? 0;
      const tongLuongIII = luongNgayCongThucTe + luongDoanhSo + luongTangCa + luongTrucCa + thuNhapKhac;

      const savedAdjustments = employee ? (employee.salary_adjustments as Record<string, unknown> | undefined) : undefined;
      const savedConfig = savedAdjustments?.payroll_config as Record<string, unknown> | undefined;

      const savedParkingPolicyRaw = savedConfig?.parkingAllowancePolicy as Record<string, unknown> | undefined;
      const parkingPolicy: ParkingAllowancePolicy | null = savedParkingPolicyRaw
        ? {
            mode: savedParkingPolicyRaw.mode === 'daily' ? 'daily' : savedParkingPolicyRaw.mode === 'monthly' ? 'monthly' : 'none',
            daily_rate: toNumber(savedParkingPolicyRaw.daily_rate, 5000),
            monthly_rate: toNumber(savedParkingPolicyRaw.monthly_rate, 0),
          }
        : null;
      const phuCapGuiXe = soTheoBackend(record, 'phu_cap_gui_xe',
    parkingPolicy ? calculateParkingAllowance(parkingPolicy, record.ngay_cong) : 0);

      const savedLunchPolicyRaw = (savedConfig?.lunchAllowancePolicy as Record<string, unknown> | undefined);
      const lunchPolicy: LunchAllowancePolicy | null = savedLunchPolicyRaw
        ? {
            mode: savedLunchPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
            fixed_amount: toNumber(savedLunchPolicyRaw.fixed_amount),
            amount_per_work_day: toNumber(savedLunchPolicyRaw.amount_per_work_day),
            monthly_cap: toNumber(savedLunchPolicyRaw.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP),
          }
        : null;
      const phuCapAnTrua = toNumber(
        (record as unknown as Record<string, unknown>)['phu_cap_an_trua'],
        lunchPolicy ? calculateLunchAllowance(lunchPolicy, record.tong_cong ?? 0, stdDays) : 0,
      );

      const savedRespPolicyRaw = savedConfig?.responsibilityAllowancePolicy as Record<string, unknown> | undefined;
      const respPolicy: ResponsibilityAllowancePolicy | null = savedRespPolicyRaw
        ? {
            mode: savedRespPolicyRaw.mode === 'fixed' ? 'fixed' : savedRespPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'none',
            monthly_max: toNumber(savedRespPolicyRaw.monthly_max),
          }
        : null;
      // Tổng phụ cấp (IV) phải bằng đúng số backend đã chốt. Ba cột gửi xe / ăn trưa /
      // khác lấy thẳng từ dòng lương, còn trách nhiệm là PHẦN DƯ — backend gộp nó vào
      // tổng chứ không trả riêng.
      //
      // Trước đây trách nhiệm được dựng lại từ chính sách trong hồ sơ, còn "PC khác" chỉ
      // hấp thụ được phần thiếu (Math.max). Khi ba khoản kia cộng lại VƯỢT tổng đã chốt
      // thì IV phình ra, kéo công thức IX và XII trong file Excel sai theo — tháng 6/2026
      // có 2 ca, BS.Võ Thị Thu Sương lệch tới 40 triệu.
      const tongPhuCapIVDaChot = soTheoBackend(record, 'phu_cap', NaN);
      const phuCapKhacRemainder = soTheoBackend(record, 'phu_cap_khac', 0);
      const phuCapTrachNhiem = Number.isFinite(tongPhuCapIVDaChot)
        ? Math.max(tongPhuCapIVDaChot - phuCapGuiXe - phuCapAnTrua - phuCapKhacRemainder, 0)
        : (respPolicy ? calculateResponsibilityAllowance(respPolicy, record.tong_cong ?? 0, stdDays) : 0);
      const tongPhuCapIV = phuCapGuiXe + phuCapAnTrua + phuCapTrachNhiem + phuCapKhacRemainder;
      const tongThuNhapVI = tongLuongIII + tongPhuCapIV + thuong;

      const bhxh = payrollTax.socialInsurance;
      const bhyt = payrollTax.healthInsurance;
      const bhtn = payrollTax.unemploymentInsurance;
      const tongBH = payrollTax.insuranceTotal;
      const congDoan = toNumber((record as unknown as Record<string, number>)['cong_doan'],
        (savedConfig?.deductions as Record<string, number> | undefined)?.unionFee ?? 0);
      const tongPhat = record.tong_phat ?? 0;
      const tongPhatBienBan = record.tong_phat_bienban ?? 0;
      const tongGiamTruVII = tongBH + congDoan + tongPhat + tongPhatBienBan;
      const dieuChinhVIII = (record as unknown as Record<string, number>)['dieu_chinh'] ?? 0;
  const truyTang = (record as unknown as Record<string, number>)['truy_tang'] ?? 0;
  const truyThu = (record as unknown as Record<string, number>)['truy_thu'] ?? 0;
      const tamUng = record.tam_ung ?? 0;
      const thue = payrollTax.taxAmount;
      const contractInfo = getContractInfo(record, employee);

      return {
        ma_nv: record.ma_nv,
        ho_va_ten: record.ho_va_ten,
        phong_ban: record.phong_ban ?? '',
        quan_ly: record.quan_ly ?? '',
        phap_nhan_con: record.phap_nhan_con ?? '',
        loai_hop_dong: contractInfo.loai,
        trang_thai_hop_dong: contractInfo.trangThai,
        ly_do_dieu_chinh: String((record as unknown as Record<string, unknown>)['ly_do_dieu_chinh'] ?? ''),
        tong_luong_phai_tra: Math.round(tongThuNhapVI - congDoan - tongPhat - tongPhatBienBan + dieuChinhVIII),
        tong_thu_nhap_chiu_thue: Math.round(payrollTax.grossIncomeForTax),
        giam_tru_ban_than: Math.round(payrollTax.taxDetail.personalDeduction),
        so_nguoi_phu_thuoc: payrollTax.dependentCount,
        giam_tru_nguoi_phu_thuoc: Math.round(payrollTax.taxDetail.dependentDeduction),
        thu_nhap_tinh_thue: getThuNhapTinhThue(record, payrollTax),
        year: record.year,
        month: record.month,
        luong_co_ban: Math.round(luongCoBan),
        cong_chuan: stdDays,
        // Không làm tròn: công có thể lẻ (vd nửa công 0.5) — làm tròn sẽ hiển thị sai
        // lệch với số liệu thật (khớp với cách tính ở nút xuất Excel, không làm tròn).
        tong_cong: record.tong_cong ?? 0,
        luong_ngay_cong: Math.round(luongNgayCongThucTe),
        luong_doanh_so: Math.round(luongDoanhSo),
        luong_tang_ca: Math.round(luongTangCa),
        luong_truc_ca: Math.round(luongTrucCa),
        thu_nhap_khac: Math.round(thuNhapKhac),
        tong_luong_iii: Math.round(tongLuongIII),
        phu_cap_gui_xe: Math.round(phuCapGuiXe),
        phu_cap_an_trua: Math.round(phuCapAnTrua),
        phu_cap_trach_nhiem: Math.round(phuCapTrachNhiem),
        phu_cap_khac: Math.round(phuCapKhacRemainder),
        tong_phu_cap_iv: Math.round(tongPhuCapIV),
        thuong: Math.round(thuong),
        tong_thu_nhap_vi: Math.round(tongThuNhapVI),
        bhxh: Math.round(bhxh),
        bhyt: Math.round(bhyt),
        bhtn: Math.round(bhtn),
        tong_bh: Math.round(tongBH),
        ...layBaoHiemDoanhNghiep(record),
        cong_doan: Math.round(congDoan),
        tong_phat: Math.round(tongPhat),
        tong_phat_bienban: Math.round(tongPhatBienBan),
        tong_giam_tru_vii: Math.round(tongGiamTruVII),
        truy_tang: Math.round(truyTang),
        truy_thu: Math.round(truyThu),
        dieu_chinh: Math.round(dieuChinhVIII),
        thue_tncn: Math.round(thue),
        tam_ung: Math.round(tamUng),
        luong_thuc_linh: Math.round(payslipComputation.luongThucLinh),
        con_phai_thanh_toan: Math.round(payslipComputation.conPhaiThanhToan),
      };
    });
};

const SalaryManagement: React.FC<SalaryManagementProps> = ({
  defaultTab = 'config',
  lockTab = false,
}) => {
  const now = new Date();
  const defaultPayrollDate = new Date(now);
  if (now.getDate() <= 15) {
    defaultPayrollDate.setMonth(defaultPayrollDate.getMonth() - 1);
  }
  const [activeTab, setActiveTab] = useState<SalaryTabKey>(defaultTab);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [searchEmployee, setSearchEmployee] = useState(
    () => new URLSearchParams(window.location.search).get('search') ?? '',
  );
  const [deptFilterConfig, setDeptFilterConfig] = useState<string>('');
  const [configPage, setConfigPage] = useState(1);
  const [configTotal, setConfigTotal] = useState(0);
  /** Mốc cấu hình đang áp dụng của các nhân viên trên trang, khoá theo employee id. */
  const [activeConfigs, setActiveConfigs] = useState<Record<number, EmployeeSalaryConfig>>({});
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [editEmployeeUnionFee, setEditEmployeeUnionFee] = useState<number | null>(null);
  const [editEmployeeConfig, setEditEmployeeConfig] = useState<EmployeeSalaryConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadingEmployeeConfig, setLoadingEmployeeConfig] = useState<number | null>(null);

  const SALARY_PAGE_SIZE = 20;
  const [salaryRecords, setSalaryRecords] = useState<SalaryRecord[]>([]);
  const [salaryCommissions, setSalaryCommissions] = useState<CommissionRecord[]>([]);
  const [salaryPage, setSalaryPage] = useState(1);
  const [payslipRecord, setPayslipRecord] = useState<SalaryRecord | null>(null);
  // Nhân viên đang mở modal bật/tắt phụ cấp của kỳ đang xem
  const [allowanceTarget, setAllowanceTarget] = useState<
    { employeeId: number; name: string; code: string } | null
  >(null);
  const [payslipEmployee, setPayslipEmployee] = useState<Employee | null>(null);
  const [payslipPenalties, setPayslipPenalties] = useState<PenaltyRecord[]>([]);
  const [payslipCommissions, setPayslipCommissions] = useState<CommissionRecord[]>([]);
  const [loadingSalary, setLoadingSalary] = useState(false);
  const [salaryError, setSalaryError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(defaultPayrollDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(defaultPayrollDate.getMonth() + 1);
  const [deptFilterView, setDeptFilterView] = useState<string>('');
  const [legalEntityFilterView, setLegalEntityFilterView] = useState<string>('');
  // '' = tất cả | working = đang làm việc | left = đã nghỉ
  const [employmentFilterView, setEmploymentFilterView] = useState<'' | 'working' | 'left'>('');
  // Người đã nghỉ giữa tháng vẫn còn lương phải trả; giữ lại để cảnh báo khi lọc.
  const [leftPayable, setLeftPayable] = useState<{ count: number; amount: number }>({ count: 0, amount: 0 });
  // Tháng đã chốt nhưng bản chốt thiếu người — họ không hiện trong bảng, phải cảnh báo.
  const [missingFromSnapshot, setMissingFromSnapshot] = useState<MissingSnapshotEmployee[]>([]);
  const [searchSalary, setSearchSalary] = useState('');

  // ── Chốt lương tháng ──
  // Trang đã được gác requireBod ở tầng route, nhưng endpoint chốt lương chỉ cho HR/Admin,
  // nên ẩn nút với BOD không kiêm HR/Admin thay vì để họ bấm rồi nhận 403.
  const { user } = useAuth();
  const canFinalizeSalary = ['ADMIN', 'HR'].includes((user?.role || '').toUpperCase());
  // Bảng lương vốn được tính lại mỗi lần gọi API từ cấu hình hiện tại, nên sửa cấu hình
  // sẽ làm đổi số liệu của các tháng đã qua. Chốt lương chụp lại bảng lương vào DB.
  const [finalizingSalary, setFinalizingSalary] = useState(false);
  const [salaryIsFinalized, setSalaryIsFinalized] = useState(false);
  const [salaryFinalizedAt, setSalaryFinalizedAt] = useState<string | null>(null);
  // true = đang xem bản tính lại (?refresh=1) để đối chiếu với bản đã chốt
  const [payrollLiveMode, setPayrollLiveMode] = useState(false);

  // Trạng thái chốt lương dùng cho hộp xác nhận gửi phiếu lương. Nạp khi mở hộp xác
  // nhận chứ không nạp cùng bảng lương, vì backend phải tính lại toàn bộ mới biết số
  // liệu còn khớp bản đã chốt hay không.
  const [finalizeState, setFinalizeState] = useState<SalaryFinalizeState | null>(null);
  const [loadingFinalizeState, setLoadingFinalizeState] = useState(false);
  const [confirmRefinalize, setConfirmRefinalize] = useState(false);

  const loadFinalizeState = useCallback(async () => {
    setLoadingFinalizeState(true);
    setFinalizeState(null);
    setConfirmRefinalize(false);
    try {
      setFinalizeState(await salaryService.getSalaryFinalizeState({ year: selectedYear, month: selectedMonth }));
    } catch {
      // Không chặn luồng gửi email chỉ vì không đọc được trạng thái chốt; backend vẫn
      // là chốt chặn cuối, sẽ trả 409 nếu cần chốt lại.
      setFinalizeState(null);
    } finally {
      setLoadingFinalizeState(false);
    }
  }, [selectedYear, selectedMonth]);

  // Đã chốt nhưng số liệu đã đổi -> phải tick xác nhận mới cho gửi.
  const needsRefinalizeConfirm = Boolean(finalizeState?.is_finalized && finalizeState?.is_stale);
  const canSendPayslips = !loadingFinalizeState && (!needsRefinalizeConfirm || confirmRefinalize);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [legalEntities, setLegalEntities] = useState<Array<{ value: string; label: string }>>([]);

  // ── Tổng lương công ty ──
  const [showTotalSalaryModal, setShowTotalSalaryModal] = useState(false);
  const [totalSalaryData, setTotalSalaryData] = useState<{
    year: number;
    month: number;
    department_id: number | null;
    legal_entity?: string | null;
    total_luong_thuc_linh: number;
    total_con_phai_thanh_toan: number;
    total_thue_tncn: number;
    total_net_salary: number;
    employee_count: number;
  } | null>(null);
  const [totalSalaryScope, setTotalSalaryScope] = useState<'company' | 'legal_entity'>('company');
  const [loadingTotalSalary, setLoadingTotalSalary] = useState(false);
  const [totalSalaryError, setTotalSalaryError] = useState<string | null>(null);
  const [exportingPayroll, setExportingPayroll] = useState(false);
  // Xuất bảng lương tổng hợp nhiều tháng. Mặc định để trống, mở hộp thoại mới điền
  // theo tháng đang xem — đặt mặc định ngay tại đây sẽ bị đứng ở tháng lúc mount.
  const [exportingTongHop, setExportingTongHop] = useState(false);
  const [tongHopOpen, setTongHopOpen] = useState(false);
  const [tongHopTu, setTongHopTu] = useState('');
  const [tongHopDen, setTongHopDen] = useState('');
  const [tongHopPhapNhan, setTongHopPhapNhan] = useState<string[]>([]);
  const [showPayrollPreviewModal, setShowPayrollPreviewModal] = useState(false);
  const [sendingDeptPayslipEmail, setSendingDeptPayslipEmail] = useState(false);
  const [deptPayslipEmailResult, setDeptPayslipEmailResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showDeptPayslipConfirm, setShowDeptPayslipConfirm] = useState(false);
  const [deptPayslipBatchId, setDeptPayslipBatchId] = useState<string | null>(null);
  const [deptPayslipBatch, setDeptPayslipBatch] = useState<PayslipEmailBatchStatus | null>(null);
  const [pollingBatch, setPollingBatch] = useState(false);
  const [loadingRecipientsPreview, setLoadingRecipientsPreview] = useState(false);
  const [deptRecipientsPreview, setDeptRecipientsPreview] = useState<DepartmentPayslipRecipientsResponse | null>(null);
  const [deptRecipientsPreviewError, setDeptRecipientsPreviewError] = useState<string | null>(null);
  const [selectedRecipientPreview, setSelectedRecipientPreview] = useState<DepartmentPayslipRecipientsResponse['recipients'][number] | null>(null);
  const [emailStatusFromQueueMap, setEmailStatusFromQueueMap] = useState<Record<number, 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED'>>({});
  // ── Company payslip email send ──
  const [sendingCompanyPayslipEmail, setSendingCompanyPayslipEmail] = useState(false);
  const [companyPayslipEmailResult, setCompanyPayslipEmailResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showCompanyPayslipConfirm, setShowCompanyPayslipConfirm] = useState(false);
  const [companyPayslipBatchId, setCompanyPayslipBatchId] = useState<string | null>(null);
  const [companyPayslipBatch, setCompanyPayslipBatch] = useState<PayslipEmailBatchStatus | null>(null);
  const [pollingCompanyBatch, setPollingCompanyBatch] = useState(false);
  const [loadingCompanyRecipientsPreview, setLoadingCompanyRecipientsPreview] = useState(false);
  const [companyRecipientsPreview, setCompanyRecipientsPreview] = useState<CompanyPayslipRecipientsResponse | null>(null);
  const [companyRecipientsPreviewError, setCompanyRecipientsPreviewError] = useState<string | null>(null);
  const [selectedCompanyRecipientPreview, setSelectedCompanyRecipientPreview] = useState<CompanyPayslipRecipientsResponse['recipients'][number] | null>(null);
  useLockBodyScroll(showTotalSalaryModal || showPayrollPreviewModal);

  // ── Import cấu hình lương dialog ──
  const [showImportDialog, setShowImportDialog]   = useState(false);
  const [scFile,           setScFile]             = useState<File | null>(null);
  const [scParsedRows,     setScParsedRows]       = useState<ParsedSalaryConfigRow[] | null>(null);
  const [scParsing,        setScParsing]          = useState(false);
  const [scParseError,     setScParseError]       = useState<string | null>(null);
  const [scImporting,      setScImporting]        = useState(false);
  const [scImportMsg,      setScImportMsg]        = useState<{ ok: string | null; err: string | null; errors: { employee_code: string; error: string }[]; failedRows: ParsedSalaryConfigRow[] }>({ ok: null, err: null, errors: [], failedRows: [] });
  const scFileRef = React.useRef<HTMLInputElement>(null);

  const PAGE_SIZE = 20;

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  useEffect(() => {
    Promise.allSettled([
      salaryService.listSalaryDepartments(),
      salaryService.listSalaryLegalEntities(),
    ]).then(([departmentsRes, legalEntitiesRes]) => {
      if (departmentsRes.status === 'fulfilled') {
        setDepartments(departmentsRes.value as Department[]);
      }
      if (legalEntitiesRes.status === 'fulfilled') {
        const raw = legalEntitiesRes.value ?? [];
        const unique = new Map<string, { value: string; label: string }>();
        raw.forEach((item) => {
          const normalized = (item.value ?? '').trim();
          if (!normalized) return;
          const key = normalized.toLowerCase();
          if (!unique.has(key)) {
            unique.set(key, { value: normalized, label: normalized });
          }
        });
        setLegalEntities(Array.from(unique.values()).sort((a, b) => a.label.localeCompare(b.label, 'vi')));
      }
    });
  }, []);

  // ── Import config handlers ─────────────────────────────────────────────────

  const handleScFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.name.match(/\.xlsx$/i)) { setScParseError('Chỉ chấp nhận file .xlsx'); return; }
    setScFile(f); setScParseError(null); setScParsedRows(null); setScImportMsg({ ok: null, err: null, errors: [], failedRows: [] }); setScParsing(true);
    const { rows, error } = await parseSalaryConfigExcel(f);
    setScParsing(false);
    if (error) { setScParseError(error); return; }
    setScParsedRows(rows);
  };

  const handleScImport = async () => {
    if (!scParsedRows) return;
    const valid = scParsedRows.filter((r) => !r.parseError);
    if (!valid.length) return;
    setScImporting(true);
    try {
      const records: BulkSalaryConfigRecord[] = valid.map((r) => {
        const rec: BulkSalaryConfigRecord = { employee_code: r.employee_code, effective_date: r.effective_date };
        if (r.basic_salary         !== undefined) rec.basic_salary         = r.basic_salary;
        if (r.salary_factor        !== undefined) rec.salary_factor        = r.salary_factor;
        if (r.lunch_mode           !== undefined) rec.lunch_mode           = r.lunch_mode;
        if (r.lunch_amount         !== undefined) rec.lunch_amount         = r.lunch_amount;
        if (r.parking_mode         !== undefined) rec.parking_mode         = r.parking_mode;
        if (r.parking_rate         !== undefined) rec.parking_rate         = r.parking_rate;
        if (r.responsibility_mode  !== undefined) rec.responsibility_mode  = r.responsibility_mode;
        if (r.responsibility_amount !== undefined) rec.responsibility_amount = r.responsibility_amount;
        if (r.region               !== undefined) rec.region               = r.region;
        if (r.insurance_mode       !== undefined) rec.insurance_mode       = r.insurance_mode;
        if (r.insurance_override   !== undefined) rec.insurance_override   = r.insurance_override;
        if (r.dependent_count      !== undefined) rec.dependent_count      = r.dependent_count;
        if (r.union_fee            !== undefined) rec.union_fee            = r.union_fee;
        return rec;
      });
      const res = await salaryService.bulkImportSalaryConfig(records);
      const ok  = res.success.length > 0 ? `Cập nhật thành công ${res.success.length} nhân viên.` : null;
      const err = res.errors.length   > 0 ? `${res.errors.length} dòng lỗi — xem chi tiết bên dưới.` : null;
      // Map error codes → original parsed row để có thể export lại
      const errorCodeSet = new Set(res.errors.map((e) => e.employee_code));
      const failedRows = (scParsedRows ?? []).filter((r) => errorCodeSet.has(r.employee_code));
      setScImportMsg({ ok, err, errors: res.errors, failedRows });
      setScParsedRows(null); setScFile(null);
      if (scFileRef.current) scFileRef.current.value = '';
      if (res.success.length > 0) loadEmployees();
    } catch {
      setScImportMsg({ ok: null, err: 'Lỗi kết nối máy chủ.', errors: [], failedRows: [] });
    } finally {
      setScImporting(false);
    }
  };

  const handleExportErrors = async () => {
    const { errors, failedRows } = scImportMsg;
    if (!errors.length) return;

    const LUNCH_R: Record<string, string> = { fixed: 'Cố định theo tháng', actual_working_day: 'Theo ngày công thực tế' };
    const PARK_R: Record<string, string>  = { none: 'Không có', daily: 'Vé ngày', monthly: 'Vé tháng' };
    const RESP_R: Record<string, string>  = { none: 'Không có', fixed: 'Cố định theo tháng', actual_working_day: 'Theo ngày công thực tế' };
    const INS_R: Record<string, string>   = { official: 'Theo lương chính thức', custom: 'Tùy chỉnh' };

    const errorMap = new Map(errors.map((e) => [e.employee_code, e.error]));
    const rowMap   = new Map(failedRows.map((r) => [r.employee_code, r]));

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Cấu Hình Lương');

    const COLS = [
      { header: 'Mã nhân viên',                key: 'a', width: 18 },
      { header: 'Ngày hiệu lực (YYYY-MM-DD)',   key: 'b', width: 22 },
      { header: 'Lương cơ bản',                key: 'c', width: 18 },
      { header: 'Hệ số lương',                 key: 'd', width: 14 },
      { header: 'PC Ăn trưa - Chế độ',         key: 'e', width: 26 },
      { header: 'PC Ăn trưa - Mức/tháng',      key: 'f', width: 22 },
      { header: 'PC Gửi xe - Chế độ',          key: 'g', width: 22 },
      { header: 'PC Gửi xe - Giá vé',          key: 'h', width: 18 },
      { header: 'PC Trách nhiệm - Chế độ',     key: 'i', width: 26 },
      { header: 'PC Trách nhiệm - Mức/tháng',  key: 'j', width: 26 },
      { header: 'Vùng lương tối thiểu',         key: 'k', width: 20 },
      { header: 'Chế độ đóng bảo hiểm',        key: 'l', width: 26 },
      { header: 'Mức lương đóng BH tùy chỉnh', key: 'm', width: 28 },
      { header: 'Số người phụ thuộc',           key: 'n', width: 20 },
      { header: 'Phí công đoàn',               key: 'o', width: 16 },
      { header: 'Lý do lỗi',                   key: 'p', width: 44 },
    ];
    ws.columns = COLS;

    const borderStyle = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } };
    const allBorders = { top: borderStyle, left: borderStyle, bottom: borderStyle, right: borderStyle };

    // Header row — giống template gốc (xanh tím), cột "Lý do lỗi" cũng xanh
    ws.getRow(1).eachCell({ includeEmpty: true }, (cell) => {
      cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
      cell.font      = { color: { argb: 'FFFFFFFF' }, bold: true, size: 11 };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border    = allBorders;
    });
    ws.getRow(1).height = 36;

    // Data rows — không tô màu, chỉ có border
    errors.forEach((e, idx) => {
      const orig   = rowMap.get(e.employee_code);
      const rowIdx = idx + 2;
      const values = [
        e.employee_code,
        orig?.effective_date        ?? '',
        orig?.basic_salary          ?? '',
        orig?.salary_factor         ?? '',
        orig?.lunch_mode            ? (LUNCH_R[orig.lunch_mode]            ?? orig.lunch_mode)            : '',
        orig?.lunch_amount          ?? '',
        orig?.parking_mode          ? (PARK_R[orig.parking_mode]           ?? orig.parking_mode)          : '',
        orig?.parking_rate          ?? '',
        orig?.responsibility_mode   ? (RESP_R[orig.responsibility_mode]    ?? orig.responsibility_mode)   : '',
        orig?.responsibility_amount ?? '',
        orig?.region                ?? '',
        orig?.insurance_mode        ? (INS_R[orig.insurance_mode]          ?? orig.insurance_mode)        : '',
        orig?.insurance_override    ?? '',
        orig?.dependent_count       ?? '',
        orig?.union_fee             ?? '',
        errorMap.get(e.employee_code) ?? '',
      ];
      const exRow = ws.getRow(rowIdx);
      values.forEach((v, ci) => {
        const cell    = exRow.getCell(ci + 1);
        cell.value    = v as any;
        cell.border   = allBorders;
        cell.alignment = { vertical: 'middle' };
      });
      exRow.commit();
    });

    // Data validation sau khi ghi data (tránh offset)
    for (let r = 2; r <= errors.length + 1; r++) {
      ws.getCell(`E${r}`).dataValidation = { type: 'list', formulae: ['"Cố định theo tháng,Theo ngày công thực tế"'], showErrorMessage: true };
      ws.getCell(`G${r}`).dataValidation = { type: 'list', formulae: ['"Không có,Vé ngày,Vé tháng"'], showErrorMessage: true };
      ws.getCell(`I${r}`).dataValidation = { type: 'list', formulae: ['"Không có,Cố định theo tháng,Theo ngày công thực tế"'], showErrorMessage: true };
      ws.getCell(`K${r}`).dataValidation = { type: 'list', formulae: ['"I,II,III,IV"'], showErrorMessage: true };
      ws.getCell(`L${r}`).dataValidation = { type: 'list', formulae: ['"Theo lương chính thức,Tùy chỉnh"'], showErrorMessage: true };
    }

    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = 'cau_hinh_luong_loi.xlsx'; a.click();
    URL.revokeObjectURL(url);
  };

  const payrollDetailRows = useMemo(
    () => buildPayrollDetailRows(salaryRecords, employees, salaryCommissions),
    [salaryRecords, employees, salaryCommissions],
  );

  const handleExportPayrollExcel = async () => {
    if (!salaryRecords.length || exportingPayroll) return;

    setExportingPayroll(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Bang Luong Chi Tiet');

      ws.columns = [...PAYROLL_EXCEL_COLUMNS];

      // Hàng số thứ tự cột (1, 2, 3...) chèn lên trên hàng tiêu đề — cột nào là cột
      // "tổng" (cộng/trừ từ cột khác) thì hiện luôn công thức kiểu "15=10+11+12+13+14"
      // thay vì số đơn, tham chiếu qua số thứ tự của các cột còn lại.
      const columnKeys = (ws.columns || []).map((c) => String(c.key));
      const colNumberOf = (key: string) => columnKeys.indexOf(key) + 1;
      const formula = (resultKey: string, terms: string) =>
        `${colNumberOf(resultKey)}=${terms}`;
      const COLUMN_FORMULAS: Record<string, string> = {
        tong_luong_iii: formula('tong_luong_iii',
          `${colNumberOf('luong_ngay_cong')}+${colNumberOf('luong_doanh_so')}+${colNumberOf('luong_tang_ca')}+${colNumberOf('luong_truc_ca')}+${colNumberOf('thu_nhap_khac')}`),
        tong_phu_cap_iv: formula('tong_phu_cap_iv',
          `${colNumberOf('phu_cap_gui_xe')}+${colNumberOf('phu_cap_an_trua')}+${colNumberOf('phu_cap_trach_nhiem')}+${colNumberOf('phu_cap_khac')}`),
        tong_thu_nhap_vi: formula('tong_thu_nhap_vi',
          `${colNumberOf('tong_luong_iii')}+${colNumberOf('tong_phu_cap_iv')}+${colNumberOf('thuong')}`),
        tong_bh: formula('tong_bh',
          `${colNumberOf('bhxh')}+${colNumberOf('bhyt')}+${colNumberOf('bhtn')}`),
        tong_giam_tru_vii: formula('tong_giam_tru_vii',
          `${colNumberOf('tong_bh')}+${colNumberOf('cong_doan')}+${colNumberOf('tong_phat')}+${colNumberOf('tong_phat_bienban')}`),
        dieu_chinh: formula('dieu_chinh',
          `${colNumberOf('truy_tang')}-${colNumberOf('truy_thu')}`),
        tong_luong_phai_tra: formula('tong_luong_phai_tra',
          `${colNumberOf('tong_thu_nhap_vi')}-${colNumberOf('cong_doan')}-${colNumberOf('tong_phat')}-${colNumberOf('tong_phat_bienban')}+${colNumberOf('dieu_chinh')}`),
        // Phải cộng cả Điều chỉnh (truy tăng − truy thu) — đúng như công thức phiếu
        // lương: luongThucLinh = tongThuNhapVI − tongGiamTruVII + dieuChinhVIII.
        // Thiếu vế này thì Excel tính lại lúc mở file và ghi đè số đúng bằng số sai.
        luong_thuc_linh: formula('luong_thuc_linh',
          `${colNumberOf('tong_thu_nhap_vi')}-${colNumberOf('tong_giam_tru_vii')}+${colNumberOf('dieu_chinh')}`),
        con_phai_thanh_toan: formula('con_phai_thanh_toan',
          `${colNumberOf('luong_thuc_linh')}-${colNumberOf('thue_tncn')}-${colNumberOf('tam_ung')}`),
      };
      ws.spliceRows(1, 0, columnKeys.map((key, idx) => COLUMN_FORMULAS[key] || idx + 1));

      ws.getRow(1).eachCell((cell) => {
        cell.font = { italic: true, size: 9, color: { argb: 'FF9CA3AF' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });
      ws.getRow(1).height = 16;

      ws.getRow(2).eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });
      ws.getRow(2).height = 30;
      ws.views = [{ state: 'frozen', ySplit: 2 }];

      const totals = {
        luong_co_ban: 0,
        luong_ngay_cong: 0,
        luong_doanh_so: 0,
        luong_tang_ca: 0,
        luong_truc_ca: 0,
        thu_nhap_khac: 0,
        tong_luong_iii: 0,
        phu_cap_gui_xe: 0,
        phu_cap_an_trua: 0,
        phu_cap_trach_nhiem: 0,
        phu_cap_khac: 0,
        tong_phu_cap_iv: 0,
        thuong: 0,
        tong_thu_nhap_vi: 0,
        bhxh: 0,
        bhyt: 0,
        bhtn: 0,
        tong_bh: 0,
        cong_doan: 0,
        tong_phat: 0,
        tong_phat_bienban: 0,
        tong_giam_tru_vii: 0,
        truy_tang: 0,
        truy_thu: 0,
        dieu_chinh: 0,
        tong_luong_phai_tra: 0,
        tong_thu_nhap_chiu_thue: 0,
        giam_tru_ban_than: 0,
        giam_tru_nguoi_phu_thuoc: 0,
        thu_nhap_tinh_thue: 0,
        thue_tncn: 0,
        tam_ung: 0,
        luong_thuc_linh: 0,
        con_phai_thanh_toan: 0,
      };

      salaryRecords.forEach((record) => {
        const employee = employees.find((e) => e.id === record.employee_id);
        const recordCommissions = salaryCommissions.filter((item) => item.employee === record.employee_id);
        const payslipComputation = calculatePayslipNetPayable(record, employee, recordCommissions);
        const payrollTax = payslipComputation.payrollTax;

        const stdDays = getResolvedStandardWorkDays(record, employee ?? null);
        const workdayBreakdown = getWorkdaySalaryBreakdown(record, employee);
        const luongCoBan = record.luong_co_ban ?? 0;
        const luongNgayCongThucTe = soTheoBackend(record, 'luong_ngay_cong', workdayBreakdown.tongLuongNgayCong);
        const luongTangCa = record.luong_tang_ca ?? 0;
        const luongTrucCa = record.truc_toi ?? 0;
        const luongDoanhSo = getSalesCommissionAmount(record, recordCommissions);
        const thuNhapKhac = (record as unknown as Record<string, number>)['thu_nhap_khac'] ?? 0;
        const thuong = (record as unknown as Record<string, number>)['thuong'] ?? 0;
        const tongLuongIII = luongNgayCongThucTe + luongDoanhSo + luongTangCa + luongTrucCa + thuNhapKhac;

        const savedAdjustments = employee ? (employee.salary_adjustments as Record<string, unknown> | undefined) : undefined;
        const savedConfig = savedAdjustments?.payroll_config as Record<string, unknown> | undefined;

        const savedParkingPolicyRaw = savedConfig?.parkingAllowancePolicy as Record<string, unknown> | undefined;
        const parkingPolicy: ParkingAllowancePolicy | null = savedParkingPolicyRaw
          ? {
              mode: savedParkingPolicyRaw.mode === 'daily' ? 'daily' : savedParkingPolicyRaw.mode === 'monthly' ? 'monthly' : 'none',
              daily_rate: toNumber(savedParkingPolicyRaw.daily_rate, 5000),
              monthly_rate: toNumber(savedParkingPolicyRaw.monthly_rate, 0),
            }
          : null;
        const phuCapGuiXe = soTheoBackend(record, 'phu_cap_gui_xe',
    parkingPolicy ? calculateParkingAllowance(parkingPolicy, record.ngay_cong) : 0);

        const savedLunchPolicyRaw = (savedConfig?.lunchAllowancePolicy as Record<string, unknown> | undefined);
        const lunchPolicy: LunchAllowancePolicy | null = savedLunchPolicyRaw
          ? {
              mode: savedLunchPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'fixed',
              fixed_amount: toNumber(savedLunchPolicyRaw.fixed_amount),
              amount_per_work_day: toNumber(savedLunchPolicyRaw.amount_per_work_day),
              monthly_cap: toNumber(savedLunchPolicyRaw.monthly_cap, MAX_LUNCH_ALLOWANCE_CAP),
            }
          : null;
        const phuCapAnTrua = toNumber(
          (record as unknown as Record<string, unknown>)['phu_cap_an_trua'],
          lunchPolicy ? calculateLunchAllowance(lunchPolicy, record.tong_cong ?? 0, stdDays) : 0,
        );

        const savedRespPolicyRaw = savedConfig?.responsibilityAllowancePolicy as Record<string, unknown> | undefined;
        const respPolicy: ResponsibilityAllowancePolicy | null = savedRespPolicyRaw
          ? {
              mode: savedRespPolicyRaw.mode === 'fixed' ? 'fixed' : savedRespPolicyRaw.mode === 'actual_working_day' ? 'actual_working_day' : 'none',
              monthly_max: toNumber(savedRespPolicyRaw.monthly_max),
            }
          : null;
        // Tổng phụ cấp (IV) phải bằng đúng số backend đã chốt. Ba cột gửi xe / ăn trưa /
        // khác lấy thẳng từ dòng lương, còn trách nhiệm là PHẦN DƯ — backend gộp nó vào
        // tổng chứ không trả riêng.
        //
        // Trước đây trách nhiệm được dựng lại từ chính sách trong hồ sơ, còn "PC khác" chỉ
        // hấp thụ được phần thiếu (Math.max). Khi ba khoản kia cộng lại VƯỢT tổng đã chốt
        // thì IV phình ra, kéo công thức IX và XII trong file Excel sai theo — tháng 6/2026
        // có 2 ca, BS.Võ Thị Thu Sương lệch tới 40 triệu.
        const tongPhuCapIVDaChot = soTheoBackend(record, 'phu_cap', NaN);
        const phuCapKhacRemainder = soTheoBackend(record, 'phu_cap_khac', 0);
        const phuCapTrachNhiem = Number.isFinite(tongPhuCapIVDaChot)
          ? Math.max(tongPhuCapIVDaChot - phuCapGuiXe - phuCapAnTrua - phuCapKhacRemainder, 0)
          : (respPolicy ? calculateResponsibilityAllowance(respPolicy, record.tong_cong ?? 0, stdDays) : 0);
        const tongPhuCapIV = phuCapGuiXe + phuCapAnTrua + phuCapTrachNhiem + phuCapKhacRemainder;
        const tongThuNhapVI = tongLuongIII + tongPhuCapIV + thuong;

        const bhxh = payrollTax.socialInsurance;
        const bhyt = payrollTax.healthInsurance;
        const bhtn = payrollTax.unemploymentInsurance;
        const tongBH = payrollTax.insuranceTotal;
        const congDoan = toNumber((record as unknown as Record<string, number>)['cong_doan'],
          (savedConfig?.deductions as Record<string, number> | undefined)?.unionFee ?? 0);
        const tongPhat = record.tong_phat ?? 0;
        const tongPhatBienBan = record.tong_phat_bienban ?? 0;
        const tongGiamTruVII = tongBH + congDoan + tongPhat + tongPhatBienBan;
        const dieuChinhVIII = (record as unknown as Record<string, number>)['dieu_chinh'] ?? 0;
  const truyTang = (record as unknown as Record<string, number>)['truy_tang'] ?? 0;
  const truyThu = (record as unknown as Record<string, number>)['truy_thu'] ?? 0;
        // Bảng lương các tháng đã chốt TRƯỚC khi có trường này thì snapshot không có
        // khoá `ly_do_dieu_chinh` — để rỗng chứ không hiện "undefined".
        const lyDoDieuChinh = String((record as unknown as Record<string, unknown>)['ly_do_dieu_chinh'] ?? '');
        const contractInfo = getContractInfo(record, employee);
        const tamUng = record.tam_ung ?? 0;
        const thue = payrollTax.taxAmount;

        const rowData = {
          ma_nv: record.ma_nv,
          ho_va_ten: record.ho_va_ten,
          phong_ban: record.phong_ban ?? '',
          quan_ly: record.quan_ly ?? '',
          phap_nhan_con: record.phap_nhan_con ?? '',
          loai_hop_dong: contractInfo.loai,
          trang_thai_hop_dong: contractInfo.trangThai,
          year: record.year,
          month: record.month,
          luong_co_ban: Math.round(luongCoBan),
          cong_chuan: stdDays,
          tong_cong: record.tong_cong ?? 0,
          luong_ngay_cong: Math.round(luongNgayCongThucTe),
          luong_doanh_so: Math.round(luongDoanhSo),
          luong_tang_ca: Math.round(luongTangCa),
          luong_truc_ca: Math.round(luongTrucCa),
          thu_nhap_khac: Math.round(thuNhapKhac),
          tong_luong_iii: Math.round(tongLuongIII),
          phu_cap_gui_xe: Math.round(phuCapGuiXe),
          phu_cap_an_trua: Math.round(phuCapAnTrua),
          phu_cap_trach_nhiem: Math.round(phuCapTrachNhiem),
          phu_cap_khac: Math.round(phuCapKhacRemainder),
          tong_phu_cap_iv: Math.round(tongPhuCapIV),
          thuong: Math.round(thuong),
          tong_thu_nhap_vi: Math.round(tongThuNhapVI),
          bhxh: Math.round(bhxh),
          bhyt: Math.round(bhyt),
          bhtn: Math.round(bhtn),
          tong_bh: Math.round(tongBH),
          ...layBaoHiemDoanhNghiep(record),
          cong_doan: Math.round(congDoan),
          tong_phat: Math.round(tongPhat),
          tong_phat_bienban: Math.round(tongPhatBienBan),
          tong_giam_tru_vii: Math.round(tongGiamTruVII),
          truy_tang: Math.round(truyTang),
        truy_thu: Math.round(truyThu),
        dieu_chinh: Math.round(dieuChinhVIII),
        ly_do_dieu_chinh: lyDoDieuChinh,
          tong_luong_phai_tra: Math.round(tongThuNhapVI - congDoan - tongPhat - tongPhatBienBan + dieuChinhVIII),
          tong_thu_nhap_chiu_thue: Math.round(payrollTax.grossIncomeForTax),
          giam_tru_ban_than: Math.round(payrollTax.taxDetail.personalDeduction),
          so_nguoi_phu_thuoc: payrollTax.dependentCount,
          giam_tru_nguoi_phu_thuoc: Math.round(payrollTax.taxDetail.dependentDeduction),
          thu_nhap_tinh_thue: getThuNhapTinhThue(record, payrollTax),
          thue_tncn: Math.round(thue),
          tam_ung: Math.round(tamUng),
          luong_thuc_linh: Math.round(payslipComputation.luongThucLinh),
          con_phai_thanh_toan: Math.round(payslipComputation.conPhaiThanhToan),
        };

        const dataRow = ws.addRow(rowData);
        // '0.##' vẫn để lại dấu phẩy thừa ở số tròn trên một số bản Excel (vd "27,")
        // — set numFmt riêng theo từng ô: số tròn dùng '0' (không chấm/phẩy), số lẻ mới dùng '0.##'.
        dataRow.getCell('cong_chuan').numFmt = Number.isInteger(rowData.cong_chuan) ? '0' : '0.##';
        dataRow.getCell('tong_cong').numFmt = Number.isInteger(rowData.tong_cong) ? '0' : '0.##';

        // Các cột "tổng" hiển thị bằng công thức Excel thật (=SUM(...) / cộng trừ ô)
        // thay vì số cứng — sửa 1 ô đầu vào thì các cột tổng liên quan tự tính lại
        // khi mở file. `result` chỉ là giá trị cache để hiện ngay cả khi Excel chưa
        // recalc, số thật vẫn do công thức quyết định.
        const cellRef = (key: string) => `${ws.getColumn(colNumberOf(key)).letter}${dataRow.number}`;
        dataRow.getCell('tong_luong_iii').value = {
          formula: `SUM(${cellRef('luong_ngay_cong')}:${cellRef('thu_nhap_khac')})`,
          result: rowData.tong_luong_iii,
        };
        dataRow.getCell('tong_phu_cap_iv').value = {
          formula: `SUM(${cellRef('phu_cap_gui_xe')}:${cellRef('phu_cap_khac')})`,
          result: rowData.tong_phu_cap_iv,
        };
        dataRow.getCell('tong_thu_nhap_vi').value = {
          formula: `${cellRef('tong_luong_iii')}+${cellRef('tong_phu_cap_iv')}+${cellRef('thuong')}`,
          result: rowData.tong_thu_nhap_vi,
        };
        dataRow.getCell('tong_bh').value = {
          formula: `SUM(${cellRef('bhxh')}:${cellRef('bhtn')})`,
          result: rowData.tong_bh,
        };
        dataRow.getCell('tong_giam_tru_vii').value = {
          // Cộng TỪNG Ô, không dùng SUM(tong_bh:tong_phat_bienban): giữa hai cột này có
          // 5 cột BH doanh nghiệp trích nộp (chèn ngày 15/10/2026), SUM theo vùng sẽ trừ
          // luôn phần DN vào lương nhân viên — Excel tính lại lúc mở file làm "Còn phải
          // thanh toán" hụt 75% mức đóng BH mỗi người (T10/2026: hụt 468,75 triệu).
          formula: `${cellRef('tong_bh')}+${cellRef('cong_doan')}+${cellRef('tong_phat')}+${cellRef('tong_phat_bienban')}`,
          result: rowData.tong_giam_tru_vii,
        };
        dataRow.getCell('dieu_chinh').value = {
          formula: `${cellRef('truy_tang')}-${cellRef('truy_thu')}`,
          result: rowData.dieu_chinh,
        };
        dataRow.getCell('tong_luong_phai_tra').value = {
          formula: `${cellRef('tong_thu_nhap_vi')}-${cellRef('cong_doan')}-${cellRef('tong_phat')}-${cellRef('tong_phat_bienban')}+${cellRef('dieu_chinh')}`,
          result: rowData.tong_luong_phai_tra,
        };
        dataRow.getCell('luong_thuc_linh').value = {
          // Cộng cả Điều chỉnh (truy tăng − truy thu), xem ghi chú ở luồng xuất phía trên.
          formula: `${cellRef('tong_thu_nhap_vi')}-${cellRef('tong_giam_tru_vii')}+${cellRef('dieu_chinh')}`,
          result: rowData.luong_thuc_linh,
        };
        dataRow.getCell('con_phai_thanh_toan').value = {
          formula: `${cellRef('luong_thuc_linh')}-${cellRef('thue_tncn')}-${cellRef('tam_ung')}`,
          result: rowData.con_phai_thanh_toan,
        };

        totals.luong_co_ban += rowData.luong_co_ban;
        totals.luong_ngay_cong += rowData.luong_ngay_cong;
        totals.luong_doanh_so += rowData.luong_doanh_so;
        totals.luong_tang_ca += rowData.luong_tang_ca;
        totals.luong_truc_ca += rowData.luong_truc_ca;
        totals.thu_nhap_khac += rowData.thu_nhap_khac;
        totals.tong_luong_iii += rowData.tong_luong_iii;
        totals.phu_cap_gui_xe += rowData.phu_cap_gui_xe;
        totals.phu_cap_an_trua += rowData.phu_cap_an_trua;
        totals.phu_cap_trach_nhiem += rowData.phu_cap_trach_nhiem;
        totals.phu_cap_khac += rowData.phu_cap_khac;
        totals.tong_phu_cap_iv += rowData.tong_phu_cap_iv;
        totals.thuong += rowData.thuong;
        totals.tong_thu_nhap_vi += rowData.tong_thu_nhap_vi;
        totals.bhxh += rowData.bhxh;
        totals.bhyt += rowData.bhyt;
        totals.bhtn += rowData.bhtn;
        totals.tong_bh += rowData.tong_bh;
        totals.cong_doan += rowData.cong_doan;
        totals.tong_phat += rowData.tong_phat;
        totals.tong_phat_bienban += rowData.tong_phat_bienban;
        totals.tong_giam_tru_vii += rowData.tong_giam_tru_vii;
        totals.dieu_chinh += rowData.dieu_chinh;
        totals.tong_luong_phai_tra += rowData.tong_luong_phai_tra;
        totals.tong_thu_nhap_chiu_thue += rowData.tong_thu_nhap_chiu_thue;
        totals.giam_tru_ban_than += rowData.giam_tru_ban_than;
        totals.giam_tru_nguoi_phu_thuoc += rowData.giam_tru_nguoi_phu_thuoc;
        totals.thu_nhap_tinh_thue += rowData.thu_nhap_tinh_thue;
        totals.thue_tncn += rowData.thue_tncn;
        totals.tam_ung += rowData.tam_ung;
        totals.luong_thuc_linh += rowData.luong_thuc_linh;
        totals.con_phai_thanh_toan += rowData.con_phai_thanh_toan;
      });

      const totalRow = ws.addRow({
        ma_nv: 'TỔNG CỘNG',
        ho_va_ten: `Số nhân viên: ${salaryRecords.length}`,
        luong_co_ban: totals.luong_co_ban,
        luong_ngay_cong: totals.luong_ngay_cong,
        luong_doanh_so: totals.luong_doanh_so,
        luong_tang_ca: totals.luong_tang_ca,
        luong_truc_ca: totals.luong_truc_ca,
        thu_nhap_khac: totals.thu_nhap_khac,
        tong_luong_iii: totals.tong_luong_iii,
        phu_cap_gui_xe: totals.phu_cap_gui_xe,
        phu_cap_an_trua: totals.phu_cap_an_trua,
        phu_cap_trach_nhiem: totals.phu_cap_trach_nhiem,
        phu_cap_khac: totals.phu_cap_khac,
        tong_phu_cap_iv: totals.tong_phu_cap_iv,
        thuong: totals.thuong,
        tong_thu_nhap_vi: totals.tong_thu_nhap_vi,
        bhxh: totals.bhxh,
        bhyt: totals.bhyt,
        bhtn: totals.bhtn,
        tong_bh: totals.tong_bh,
        cong_doan: totals.cong_doan,
        tong_phat: totals.tong_phat,
        tong_phat_bienban: totals.tong_phat_bienban,
        tong_giam_tru_vii: totals.tong_giam_tru_vii,
        dieu_chinh: totals.dieu_chinh,
        tong_luong_phai_tra: totals.tong_luong_phai_tra,
        tong_thu_nhap_chiu_thue: totals.tong_thu_nhap_chiu_thue,
        giam_tru_ban_than: totals.giam_tru_ban_than,
        giam_tru_nguoi_phu_thuoc: totals.giam_tru_nguoi_phu_thuoc,
        thu_nhap_tinh_thue: totals.thu_nhap_tinh_thue,
        thue_tncn: totals.thue_tncn,
        tam_ung: totals.tam_ung,
        luong_thuc_linh: totals.luong_thuc_linh,
        con_phai_thanh_toan: totals.con_phai_thanh_toan,
      });

      totalRow.eachCell((cell) => {
        cell.font = { bold: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDE9FE' } };
      });

      // Mở file là có sẵn nút lọc ở hàng tiêu đề (lọc theo Quản lý, Phòng ban…);
      // không phủ dòng TỔNG CỘNG để lọc xong dòng tổng không bị ẩn/lẫn vào dữ liệu.
      ws.autoFilter = {
        from: { row: 2, column: 1 },
        to: { row: Math.max(2, totalRow.number - 1), column: columnKeys.length },
      };

      const monthText = String(selectedMonth).padStart(2, '0');
      const fileName = `bang_luong_chi_tiet_${selectedYear}_${monthText}.xlsx`;
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setSalaryError('Không thể xuất file Excel bảng lương. Vui lòng thử lại.');
    } finally {
      setExportingPayroll(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Xuất bảng lương tổng hợp: nhiều tháng, tách theo pháp nhân
  // ---------------------------------------------------------------------------
  // Tab đầu "Tổng hợp" là số CỘNG của từng tháng theo từng pháp nhân; các tab sau
  // là chi tiết từng tháng, đầy đủ cột như file bảng lương một tháng.
  //
  // Phải tách theo pháp nhân chứ không cộng gộp: cùng một người có thể nằm ở ELANI
  // tháng này và NITA tháng sau (dữ liệu thật có người chuyển qua lại), gộp lại thì
  // không đối chiếu được với sổ của từng pháp nhân.
  //
  // Lọc pháp nhân đi qua tham số `legal_entity` của API, KHÔNG gom theo chuỗi
  // `phap_nhan_con` trong dòng lương: chuỗi đó là tên tại thời điểm chốt nên tháng
  // 7/2026 lưu tên cũ "Trung Tín" còn tháng 8 lưu "Elani" — gom theo chuỗi sẽ ra 5
  // nhóm rời rạc và tháng 7 không có ELANI nào. Backend đã có sẵn bảng quy đổi tên
  // cũ về mã hiện hành (`legal_entity_text_candidates`).
  const handleExportTongHop = async () => {
    if (exportingTongHop) return;
    const [tuNam, tuThang] = tongHopTu.split('-').map(Number);
    const [denNam, denThang] = tongHopDen.split('-').map(Number);
    if (!tuNam || !tuThang || !denNam || !denThang) return;
    if (tuNam * 12 + tuThang > denNam * 12 + denThang) {
      setSalaryError('Khoảng tháng không hợp lệ: tháng bắt đầu phải trước hoặc bằng tháng kết thúc.');
      return;
    }
    if (!tongHopPhapNhan.length) {
      setSalaryError('Chọn ít nhất một pháp nhân để xuất.');
      return;
    }

    const cacThang: Array<{ year: number; month: number }> = [];
    for (let m = tuNam * 12 + (tuThang - 1); m <= denNam * 12 + (denThang - 1); m += 1) {
      cacThang.push({ year: Math.floor(m / 12), month: (m % 12) + 1 });
    }

    setExportingTongHop(true);
    setSalaryError(null);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();

      const nhanPhapNhan = (ma: string) =>
        ma === NO_LEGAL_ENTITY_FILTER
          ? 'Không có pháp nhân'
          : (legalEntities.find((e) => e.value === ma)?.label ?? ma);

      // Cột cho tab tổng hợp: giữ đúng các cột SỐ của file chi tiết để hai file đối
      // chiếu được với nhau. Bỏ `cong_chuan` vì cộng công chuẩn của nhiều người là
      // số vô nghĩa — công chuẩn là mức của một người trong tháng, không phải khoản
      // cộng dồn được.
      const cotSo = PAYROLL_EXCEL_COLUMNS.filter(
        (c) => 'style' in c && c.style && c.key !== 'cong_chuan',
      );

      // ---- Tab 1: Tổng hợp ----------------------------------------------------
      const wsTong = wb.addWorksheet('Tổng hợp');
      wsTong.columns = [
        { header: 'Kỳ lương', key: '_ky', width: 12 },
        { header: 'Pháp nhân', key: '_phap_nhan', width: 22 },
        { header: 'Số người', key: '_so_nguoi', width: 10, style: { numFmt: '0' } },
        ...cotSo.map((c) => ({ ...c })),
      ];
      wsTong.getRow(1).eachCell((cell) => {
        cell.font = { bold: true };
        cell.alignment = { vertical: 'middle', wrapText: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
      });
      wsTong.getRow(1).height = 30;
      wsTong.views = [{ state: 'frozen', ySplit: 1 }];

      // Gom dữ liệu: tải tuần tự theo tháng để không bắn hàng chục request cùng lúc.
      const chiTietTheoThang: Array<{
        nhan: string;
        rows: Array<Record<string, unknown>>;
      }> = [];
      const congTheoPhapNhan: Record<string, Record<string, number>> = {};

      for (const { year, month } of cacThang) {
        const commissions = await salaryService
          .listCommissions({ year, month })
          .catch(() => [] as CommissionRecord[]);
        const gopChiTiet: Array<Record<string, unknown>> = [];

        for (const maPN of tongHopPhapNhan) {
          const res = await salaryService.getSalaryByDepartment({
            year,
            month,
            legal_entity: maPN,
          });
          const records = res.results ?? [];
          const rows = buildPayrollDetailRows(records, employees, commissions);
          gopChiTiet.push(...(rows as unknown as Array<Record<string, unknown>>));

          const dong: Record<string, number> = { _so_nguoi: rows.length };
          cotSo.forEach((c) => {
            const key = String(c.key);
            dong[key] = rows.reduce(
              (s, r) => s + toNumber((r as unknown as Record<string, unknown>)[key]),
              0,
            );
          });
          wsTong.addRow({
            _ky: `${String(month).padStart(2, '0')}/${year}`,
            _phap_nhan: nhanPhapNhan(maPN),
            ...dong,
          });

          const cong = congTheoPhapNhan[maPN] ?? (congTheoPhapNhan[maPN] = { _so_nguoi: 0 });
          Object.entries(dong).forEach(([k, v]) => {
            cong[k] = (cong[k] ?? 0) + v;
          });
        }

        chiTietTheoThang.push({
          nhan: `T${String(month).padStart(2, '0')}.${year}`,
          rows: gopChiTiet,
        });
      }

      // Dòng cộng của từng pháp nhân qua toàn bộ khoảng tháng, rồi tổng tất cả.
      wsTong.addRow({});
      const tongTatCa: Record<string, number> = { _so_nguoi: 0 };
      tongHopPhapNhan.forEach((maPN) => {
        const cong = congTheoPhapNhan[maPN];
        if (!cong) return;
        const r = wsTong.addRow({
          _ky: 'Cộng',
          _phap_nhan: nhanPhapNhan(maPN),
          ...cong,
        });
        r.eachCell((cell) => {
          cell.font = { bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        });
        Object.entries(cong).forEach(([k, v]) => {
          tongTatCa[k] = (tongTatCa[k] ?? 0) + v;
        });
      });
      if (tongHopPhapNhan.length > 1) {
        const r = wsTong.addRow({ _ky: 'TỔNG CỘNG', _phap_nhan: 'Tất cả pháp nhân', ...tongTatCa });
        r.eachCell((cell) => {
          cell.font = { bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDE9FE' } };
        });
      }

      // ---- Các tab phụ: chi tiết từng tháng -----------------------------------
      chiTietTheoThang.forEach(({ nhan, rows }) => {
        const ws = wb.addWorksheet(nhan);
        ws.columns = [...PAYROLL_EXCEL_COLUMNS];
        ws.getRow(1).eachCell((cell) => {
          cell.font = { bold: true };
          cell.alignment = { vertical: 'middle', wrapText: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
        });
        ws.getRow(1).height = 30;
        ws.views = [{ state: 'frozen', ySplit: 1 }];
        rows.forEach((r) => ws.addRow(r));
      });

      const ten = `bang_luong_tong_hop_${tongHopTu.replace('-', '')}_${tongHopDen.replace('-', '')}.xlsx`;
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(
        new Blob([buf], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = ten;
      a.click();
      URL.revokeObjectURL(url);
      setTongHopOpen(false);
    } catch {
      setSalaryError('Không thể xuất bảng lương tổng hợp. Vui lòng thử lại.');
    } finally {
      setExportingTongHop(false);
    }
  };

  const handleCloseImportDialog = () => {
    setShowImportDialog(false);
    setScParsedRows(null); setScFile(null); setScParseError(null);
    setScImportMsg({ ok: null, err: null, errors: [], failedRows: [] });
    if (scFileRef.current) scFileRef.current.value = '';
  };

  const loadEmployees = useCallback(
    async (page = 1) => {
      setLoadingEmployees(true);
      try {
        const params: Record<string, unknown> = {
          page,
          page_size: PAGE_SIZE,
          ordering: 'full_name',
        };
        if (searchEmployee) params.search = searchEmployee;
        if (deptFilterConfig) params.department = parseInt(deptFilterConfig, 10);

        const res = await employeesAPI.list(params);
        setEmployees(res.results);
        setConfigTotal(res.count);
        setConfigPage(page);

        // Lương và ngày hiệu lực hiển thị phải là của mốc cấu hình đang áp dụng, không
        // phải số cũ trên hồ sơ nhân viên. Một request cho cả trang.
        const configs = await salaryService
          .listActiveEmployeeSalaryConfigs(res.results.map((e) => e.id))
          .catch(() => [] as EmployeeSalaryConfig[]);
        // Dữ liệu cũ có nhân viên mang nhiều mốc cùng is_active, nên chọn mốc muộn nhất
        // thay vì tin vào thứ tự trả về.
        const byEmployee: Record<number, EmployeeSalaryConfig> = {};
        configs.forEach((config) => {
          const current = byEmployee[config.employee];
          if (!current || config.effective_from > current.effective_from) {
            byEmployee[config.employee] = config;
          }
        });
        setActiveConfigs(byEmployee);
      } catch {
        setEmployees([]);
        setActiveConfigs({});
      } finally {
        setLoadingEmployees(false);
      }
    },
    [searchEmployee, deptFilterConfig]
  );

  useEffect(() => {
    if (activeTab === 'config') {
      loadEmployees(1);
    }
  }, [activeTab, loadEmployees]);

  const loadSalary = useCallback(async (opts?: { live?: boolean }) => {
    const live = opts?.live ?? payrollLiveMode;
    setLoadingSalary(true);
    setSalaryError(null);
    setDeptPayslipEmailResult(null);
    setDeptPayslipBatch(null);
    setDeptPayslipBatchId(null);
    setPollingBatch(false);
    setDeptRecipientsPreview(null);
    setDeptRecipientsPreviewError(null);
    setEmailStatusFromQueueMap({});
    try {
      const [salaryRes, commissionRes, emailStatusRes] = await Promise.allSettled([
        salaryService.getSalaryByDepartment({
          year: selectedYear,
          month: selectedMonth,
          department_id: deptFilterView ? parseInt(deptFilterView, 10) : undefined,
          legal_entity: legalEntityFilterView || undefined,
          refresh: live ? 1 : undefined,
          employment_filter: employmentFilterView || undefined,
        }),
        salaryService.listCommissions({ year: selectedYear, month: selectedMonth }),
        salaryService.getDepartmentPayslipEmailStatuses({
          year: selectedYear,
          month: selectedMonth,
          department_id: deptFilterView ? parseInt(deptFilterView, 10) : undefined,
          legal_entity: legalEntityFilterView || undefined,
        }),
      ]);

      if (salaryRes.status !== 'fulfilled') throw salaryRes.reason;

      const res = salaryRes.value;
      setSalaryRecords(res.results ?? []);
      setSalaryIsFinalized(Boolean(res.is_finalized));
      setLeftPayable({ count: res.left_payable_count ?? 0, amount: res.left_payable_amount ?? 0 });
      setMissingFromSnapshot(res.missing_from_snapshot ?? []);
      setSalaryFinalizedAt(res.finalized_at ?? null);
      setSalaryCommissions(commissionRes.status === 'fulfilled' ? commissionRes.value : []);

      if (emailStatusRes.status === 'fulfilled') {
        const nextMap: Record<number, 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED'> = {};
        (emailStatusRes.value.statuses ?? []).forEach((item) => {
          if (item.status) {
            nextMap[item.employee_id] = item.status;
          }
        });
        setEmailStatusFromQueueMap(nextMap);
      }

      setSalaryPage(1);
    } catch (error: unknown) {
      const normalizedError = error as { response?: { status?: number } };
      if (normalizedError?.response?.status === 404) {
        setSalaryError('Chưa có dữ liệu bảng lương cho tháng này.');
      } else {
        setSalaryError('Không thể tải dữ liệu bảng lương. Vui lòng thử lại.');
      }
      setSalaryRecords([]);
      setSalaryCommissions([]);
      setEmailStatusFromQueueMap({});
      setSalaryIsFinalized(false);
      setSalaryFinalizedAt(null);
      setMissingFromSnapshot([]);
    } finally {
      setLoadingSalary(false);
    }
  }, [selectedYear, selectedMonth, deptFilterView, legalEntityFilterView, payrollLiveMode, employmentFilterView]);

  useEffect(() => {
    setSalaryPage(1);
  }, [searchSalary]);

  useEffect(() => {
    if (activeTab === 'view') {
      loadSalary();
    }
  }, [activeTab, loadSalary]);

  const handleFinalizeSalaryMonth = async () => {
    const confirmed = window.confirm(
      `Chốt bảng lương tháng ${selectedMonth}/${selectedYear}?\n\n` +
      'Toàn bộ bảng lương của tháng sẽ được lưu lại vào hệ thống. Từ đó về sau, thay đổi ' +
      'cấu hình lương hay phụ cấp sẽ không làm đổi số liệu tháng này nữa.\n\n' +
      'Chốt cho tất cả nhân viên, không phụ thuộc bộ lọc phòng ban đang chọn. ' +
      'Chốt lại lần nữa sẽ ghi đè bằng số liệu mới nhất.'
    );
    if (!confirmed) return;

    setFinalizingSalary(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const res = await salaryService.finalizeSalaryMonth({
        year: selectedYear,
        month: selectedMonth,
      });
      setSaveSuccess(
        `Đã chốt bảng lương ${res.total_processed} nhân viên tháng ${selectedMonth}/${selectedYear}` +
        (res.total_errors > 0
          ? `. ${res.total_errors} nhân viên lỗi: ` +
            res.errors.slice(0, 5).map((e) => `${e.employee_code} (${e.error})`).join('; ') +
            (res.errors.length > 5 ? '…' : '')
          : '.')
      );
      // Quay về xem bản đã chốt. Nếu đang ở bản tính lại thì đổi state là đủ,
      // useEffect sẽ tự tải lại vì loadSalary phụ thuộc payrollLiveMode.
      if (payrollLiveMode) {
        setPayrollLiveMode(false);
      } else {
        await loadSalary({ live: false });
      }
    } catch (error: unknown) {
      const normalized = error as { response?: { status?: number; data?: { detail?: string; error?: string } } };
      if (normalized?.response?.status === 403) {
        setSaveError('Chỉ HR hoặc Admin mới có quyền chốt bảng lương.');
      } else {
        setSaveError(
          normalized?.response?.data?.detail ||
          normalized?.response?.data?.error ||
          'Không thể chốt bảng lương. Vui lòng thử lại.'
        );
      }
    } finally {
      setFinalizingSalary(false);
    }
  };

  const handleSave = async (
    employeeId: number,
    payload: EmployeeSalaryConfigPayload,
    configId?: number | null,
  ) => {
    setSaving(true);
    setSaveError(null);
    const employeeName = editEmployee?.full_name ?? 'nhân viên';
    try {
      await salaryService.saveEmployeeSalaryConfig(payload, configId);

      // Lương cơ bản / Phụ cấp trên hồ sơ do backend tự đồng bộ theo mốc đang hiệu lực
      // (cả mốc tương lai khi tới tháng) — ở đây chỉ còn ghi chế độ công chuẩn + ghi chú.
      const today = new Date().toISOString().slice(0, 10);
      if (payload.effective_from <= today) {
        const employeeSync: SalaryFormulaUpdateData = {
          standard_work_days_mode: payload.standard_work_days_mode,
          salary_notes: `Hiệu lực từ ${payload.effective_from}`,
        };
        await salaryService.updateSalaryFormula(employeeId, employeeSync);
      }

      setSaveSuccess(`Đã cập nhật cấu hình lương cho ${employeeName} (hiệu lực ${payload.effective_from})`);
      setEditEmployee(null);
      setEditEmployeeConfig(null);
      setEditEmployeeUnionFee(null);
      loadEmployees(configPage);
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
      const detail = data && typeof data === 'object'
        ? Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : '';
      setSaveError(detail || 'Không thể cập nhật. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  // ── Tính toán tổng lương từ chính dữ liệu export (đảm bảo khớp Excel) ──
  const loadTotalSalary = useCallback(async () => {
    setLoadingTotalSalary(true);
    setTotalSalaryError(null);
    setTotalSalaryData(null);
    try {
      const totalLuongThucLinh = payrollDetailRows.reduce((sum, row) => sum + (row.luong_thuc_linh ?? 0), 0);
      const totalConPhaiThanhToan = payrollDetailRows.reduce((sum, row) => sum + (row.con_phai_thanh_toan ?? 0), 0);
      const totalThueTncn = payrollDetailRows.reduce((sum, row) => sum + (row.thue_tncn ?? 0), 0);

      setTotalSalaryData({
        year: selectedYear,
        month: selectedMonth,
        department_id: deptFilterView ? parseInt(deptFilterView, 10) : null,
        legal_entity: legalEntityFilterView || null,
        total_luong_thuc_linh: Math.round(totalLuongThucLinh),
        total_con_phai_thanh_toan: Math.round(totalConPhaiThanhToan),
        total_thue_tncn: Math.round(totalThueTncn),
        total_net_salary: Math.round(totalConPhaiThanhToan),
        employee_count: payrollDetailRows.length,
      });
    } catch {
      setTotalSalaryError('Không thể tải dữ liệu tổng lương. Vui lòng thử lại.');
    } finally {
      setLoadingTotalSalary(false);
    }
  }, [selectedYear, selectedMonth, deptFilterView, legalEntityFilterView, payrollDetailRows]);

  const openTotalSalaryModal = async (scope: 'company' | 'legal_entity') => {
    _closeActiveTaxTooltip?.();
    setTotalSalaryScope(scope);
    setTotalSalaryData(null);
    setTotalSalaryError(null);
    await loadTotalSalary();
    setShowTotalSalaryModal(true);
  };

  const handleSendCompanyPayslips = () => {
    setCompanyPayslipEmailResult(null);
    setCompanyPayslipBatch(null);
    setCompanyPayslipBatchId(null);
    setCompanyRecipientsPreview(null);
    setCompanyRecipientsPreviewError(null);
    setSelectedCompanyRecipientPreview(null);
    setShowCompanyPayslipConfirm(true);
    void loadFinalizeState();
    setLoadingCompanyRecipientsPreview(true);
    salaryService.getCompanyPayslipRecipients({
      year: selectedYear,
      month: selectedMonth,
      ...(legalEntityFilterView ? { legal_entity: legalEntityFilterView } : {}),
    })
      .then((preview) => setCompanyRecipientsPreview(preview))
      .catch((error: unknown) => {
        const detail = (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
        setCompanyRecipientsPreviewError(detail ?? 'Không thể tải danh sách email người nhận để xác nhận.');
      })
      .finally(() => setLoadingCompanyRecipientsPreview(false));
  };

  const handleConfirmSendCompanyPayslips = async () => {
    setShowCompanyPayslipConfirm(false);
    setSendingCompanyPayslipEmail(true);
    setCompanyPayslipEmailResult(null);
    setCompanyPayslipBatch(null);
    try {
      const response = await salaryService.sendCompanyPayslipEmails({
        year: selectedYear,
        month: selectedMonth,
        ...(legalEntityFilterView ? { legal_entity: legalEntityFilterView } : {}),
        ...(confirmRefinalize ? { confirm_refinalize: true } : {}),
      });
      setCompanyPayslipBatchId(response.batch_id);
      setCompanyPayslipEmailResult({
        ok: true,
        msg: `Đã xếp hàng ${response.queued}/${response.total} email. Thiếu email: ${response.skipped_no_email}. Email sẽ được gửi trong vài phút.`,
      });
      setPollingCompanyBatch(true);
    } catch (error: unknown) {
      const detail = (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setCompanyPayslipEmailResult({ ok: false, msg: detail ?? 'Không thể tạo hàng đợi gửi email bảng lương.' });
    } finally {
      setSendingCompanyPayslipEmail(false);
    }
  };

  const handleSendDepartmentPayslips = () => {
    if (!deptFilterView) {
      setDeptPayslipEmailResult({ ok: false, msg: 'Vui lòng chọn phòng ban trước khi gửi email bảng lương.' });
      return;
    }
    setDeptPayslipEmailResult(null);
    setDeptPayslipBatch(null);
    setDeptPayslipBatchId(null);
    setDeptRecipientsPreview(null);
    setDeptRecipientsPreviewError(null);
    setSelectedRecipientPreview(null);
    const departmentId = parseInt(deptFilterView, 10);

    setShowDeptPayslipConfirm(true);
    void loadFinalizeState();
    setLoadingRecipientsPreview(true);
    salaryService.getDepartmentPayslipRecipients({
      year: selectedYear,
      month: selectedMonth,
      department_id: departmentId,
    })
      .then((preview) => setDeptRecipientsPreview(preview))
      .catch((error: unknown) => {
        const detail = (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
        setDeptRecipientsPreviewError(detail ?? 'Không thể tải danh sách email người nhận để xác nhận.');
      })
      .finally(() => setLoadingRecipientsPreview(false));
  };

  const handleConfirmSendDeptPayslips = async () => {
    setShowDeptPayslipConfirm(false);
    const departmentId = parseInt(deptFilterView, 10);
    setSendingDeptPayslipEmail(true);
    setDeptPayslipEmailResult(null);
    setDeptPayslipBatch(null);
    try {
      const response = await salaryService.sendDepartmentPayslipEmails({
        year: selectedYear,
        month: selectedMonth,
        department_id: departmentId,
        ...(confirmRefinalize ? { confirm_refinalize: true } : {}),
      });
      setDeptPayslipBatchId(response.batch_id);
      setDeptPayslipEmailResult({
        ok: true,
        msg: `Đã xếp hàng ${response.queued}/${response.total} email. Thiếu email: ${response.skipped_no_email}. Email sẽ được gửi trong vài phút.`,
      });
      // Start polling batch status
      setPollingBatch(true);
    } catch (error: unknown) {
      const detail = (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setDeptPayslipEmailResult({ ok: false, msg: detail ?? 'Không thể tạo hàng đợi gửi email bảng lương.' });
    } finally {
      setSendingDeptPayslipEmail(false);
    }
  };

  // Poll batch status every 15 seconds
  React.useEffect(() => {
    if (!pollingBatch || !deptPayslipBatchId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const batch = await salaryService.getPayslipEmailBatchStatus(deptPayslipBatchId);
        if (!cancelled) {
          setDeptPayslipBatch(batch);
          if (batch.status === 'COMPLETED' || batch.status === 'FAILED') {
            setPollingBatch(false);
          }
        }
      } catch {
        // silently ignore polling errors
      }
    };
    poll();
    const timer = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [pollingBatch, deptPayslipBatchId]);

  // Poll company batch status every 15 seconds
  React.useEffect(() => {
    if (!pollingCompanyBatch || !companyPayslipBatchId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const batch = await salaryService.getPayslipEmailBatchStatus(companyPayslipBatchId);
        if (!cancelled) {
          setCompanyPayslipBatch(batch);
          if (batch.status === 'COMPLETED' || batch.status === 'FAILED') {
            setPollingCompanyBatch(false);
          }
        }
      } catch {
        // silently ignore polling errors
      }
    };
    poll();
    const timer = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [pollingCompanyBatch, companyPayslipBatchId]);

  const previewRecipients = deptRecipientsPreview?.recipients ?? [];
  const previewRecipientsWithEmail = previewRecipients.filter((item) => item.has_email);
  const companyPreviewRecipients = companyRecipientsPreview?.recipients ?? [];
  const companyPreviewRecipientsWithEmail = companyPreviewRecipients.filter((item) => item.has_email);
  const payslipEmailStatusMap = useMemo(() => {
    const map = new Map<number, 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED'>();
    if (!deptPayslipBatch?.emails) return map;
    deptPayslipBatch.emails.forEach((item) => {
      map.set(item.employee_id, item.status);
    });
    return map;
  }, [deptPayslipBatch]);

  const getPayslipEmailStatusView = (employeeId: number) => {
    const status = payslipEmailStatusMap.get(employeeId) ?? emailStatusFromQueueMap[employeeId];
    if (status === 'SENT') return { label: 'Đã gửi', className: 'bg-green-100 text-green-700' };
    if (status === 'FAILED') return { label: 'Lỗi gửi', className: 'bg-red-100 text-red-700' };
    if (status === 'PROCESSING') return { label: 'Đang gửi', className: 'bg-blue-100 text-blue-700' };
    if (status === 'PENDING') return { label: 'Chờ gửi', className: 'bg-amber-100 text-amber-700' };
    return { label: 'Chưa gửi', className: 'bg-gray-100 text-gray-600' };
  };

  const handleOpenConfig = async (employee: Employee) => {
    setSaveError(null);
    setLoadingEmployeeConfig(employee.id);

    // Công đoàn phí thực tế áp dụng cho kỳ (selectedYear/selectedMonth) đang xem.
    // Ưu tiên dùng salaryRecords đã tải sẵn (tab "Bảng lương"); nếu chưa có (chưa
    // mở tab đó, hoặc đang lọc theo phòng ban khác) thì fetch riêng không lọc
    // phòng ban để vẫn có số đúng.
    const cachedRecord = salaryRecords.find((r) => r.employee_id === employee.id);
    if (cachedRecord) {
      setEditEmployeeUnionFee(cachedRecord.cong_doan ?? null);
    } else {
      setEditEmployeeUnionFee(null);
      salaryService
        .getSalaryByDepartment({ year: selectedYear, month: selectedMonth })
        .then((res) => {
          const match = (res.results ?? []).find((r) => r.employee_id === employee.id);
          setEditEmployeeUnionFee(match?.cong_doan ?? null);
        })
        .catch(() => setEditEmployeeUnionFee(null));
    }

    try {
      // Mốc đang áp dụng (is_active), không phải mốc của kỳ đang xem: form này để sửa
      // cấu hình hiện hành, mọi thay đổi đều mở mốc mới từ đây trở đi.
      const [freshEmployee, config] = await Promise.all([
        salaryService.getEmployeeSalaryConfig(employee.id).catch(() => employee),
        salaryService.getActiveEmployeeSalaryConfig(employee.id).catch(() => null),
      ]);
      setEditEmployee(freshEmployee);
      setEditEmployeeConfig(config);
    } catch {
      setEditEmployee(employee);
      setEditEmployeeConfig(null);
    } finally {
      setLoadingEmployeeConfig(null);
    }
  };

  const totalConfigPages = Math.ceil(configTotal / PAGE_SIZE);
  const normalizeStr = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filteredSalaryRecords = searchSalary
    ? salaryRecords.filter((r) => {
        const q = normalizeStr(searchSalary);
        return normalizeStr(r.ma_nv ?? '').includes(q) || normalizeStr(r.ho_va_ten ?? '').includes(q);
      })
    : salaryRecords;
  const totalSalaryPages = Math.ceil(filteredSalaryRecords.length / SALARY_PAGE_SIZE);
  const pagedSalaryRecords = filteredSalaryRecords.slice((salaryPage - 1) * SALARY_PAGE_SIZE, salaryPage * SALARY_PAGE_SIZE);
  const yearOptions = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);
  const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  const legalEntityFilterLabel = legalEntityFilterView === NO_LEGAL_ENTITY_FILTER
    ? 'Không có pháp nhân'
    : legalEntityFilterView;

  const title = activeTab === 'view' ? 'Bảng lương' : 'Cấu hình tính lương cho từng người';
  const description =
    activeTab === 'view'
      ? 'Theo dõi bảng lương theo tháng/năm và phòng ban.'
      : 'Thiết kế theo cơ chế event có ngày hiệu lực và nhóm cấu hình đầy đủ cho từng nhân viên.';

  return (
    <div className="space-y-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <p className="text-gray-900 mt-0.5 text-sm">{description}</p>
      </div>

      {!lockTab && (
        <div className="flex border-b border-gray-200">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as SalaryTabKey)}
              className={`flex items-center gap-2 py-3 px-4 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.key
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <tab.icon className="h-4 w-4" />
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {saveSuccess && (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">
          <CheckIcon className="h-4 w-4 flex-shrink-0" />
          {saveSuccess}
          <button className="ml-auto" onClick={() => setSaveSuccess(null)}>
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      )}
      {saveError && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
          <ExclamationCircleIcon className="h-4 w-4 flex-shrink-0" />
          {saveError}
          <button className="ml-auto" onClick={() => setSaveError(null)}>
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      <div>
        {activeTab === 'config' && (
          <div className="space-y-4">
            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
                <div className="flex-1 relative min-w-48">
                  <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Tìm theo tên hoặc mã nhân viên..."
                    value={searchEmployee}
                    onChange={(event) => setSearchEmployee(event.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <FunnelIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <SelectBox
                    label=""
                    value={deptFilterConfig}
                    options={[
                      { value: '', label: 'Tất cả phòng ban' },
                      ...departments.map((d) => ({ value: String(d.id), label: d.name })),
                    ]}
                    onChange={(value) => setDeptFilterConfig(value)}
                  />
                </div>
                <button
                  onClick={() => { setShowImportDialog(true); setScImportMsg({ ok: null, err: null, errors: [], failedRows: [] }); }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors whitespace-nowrap"
                >
                  <ArrowUpTrayIcon className="h-4 w-4" />
                  Nhập cấu hình lương
                </button>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow overflow-hidden">
              {loadingEmployees ? (
                <div className="flex items-center justify-center py-16">
                  <ArrowPathIcon className="h-6 w-6 text-primary-400 animate-spin" />
                  <span className="ml-2 text-sm text-gray-500">Đang tải...</span>
                </div>
              ) : employees.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                  <UserIcon className="h-10 w-10 mb-2" />
                  <p className="text-sm">Không tìm thấy nhân viên nào.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Nhân viên
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Hồ sơ nền tảng
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Ngày hiệu lực
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Lương cơ bản
                        </th>
                        <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100">
                      {employees.map((employee) => {
                        const employeeConfig = parseEmployeeSalaryConfig(employee);
                        const activeConfig = activeConfigs[employee.id];

                        return (
                          <tr key={employee.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                                  <span className="text-xs font-semibold text-gray-700">
                                    {employee.full_name?.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-sm font-medium text-gray-900">{employee.full_name}</p>
                                  <p className="text-xs text-gray-500 font-mono">{employee.employee_id}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-sm text-gray-700 flex items-center gap-1">
                                <BuildingOfficeIcon className="h-3.5 w-3.5 text-gray-400" />
                                {employeeConfig.baseProfile.department || employee.department?.name || '—'}
                              </p>
                              <p className="text-xs text-gray-500 mt-0.5">
                                {employeeConfig.baseProfile.jobTitle || employee.position?.title || '—'}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">
                              {activeConfig ? formatDateVN(activeConfig.effective_from) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right text-sm font-semibold text-gray-900">
                              {activeConfig ? formatCurrency(Number(activeConfig.base_amount)) : '—'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => handleOpenConfig(employee)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-md transition-colors"
                              >
                                {loadingEmployeeConfig === employee.id ? (
                                  <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <PencilIcon className="h-3.5 w-3.5" />
                                )}
                                {loadingEmployeeConfig === employee.id ? 'Đang tải...' : 'Cấu hình'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {totalConfigPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
                  <p className="text-sm text-gray-500">
                    Trang {configPage} / {totalConfigPages} · {configTotal} nhân viên
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => loadEmployees(configPage - 1)}
                      disabled={configPage === 1}
                      className="px-3 py-1 text-sm border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                    >
                      Trước
                    </button>
                    <button
                      onClick={() => loadEmployees(configPage + 1)}
                      disabled={configPage === totalConfigPages}
                      className="px-3 py-1 text-sm border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                    >
                      Sau
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'view' && (
          <div className="space-y-4">
            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium text-gray-700 whitespace-nowrap">Tháng:</label>
                  <div className="w-32">
                    <SelectBox<number>
                      label=""
                      value={selectedMonth}
                      options={monthOptions.map((month) => ({ value: month, label: `Tháng ${month}` }))}
                      onChange={setSelectedMonth}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium text-gray-700 whitespace-nowrap">Năm:</label>
                  <div className="w-24">
                    <SelectBox<number>
                      label=""
                      value={selectedYear}
                      options={yearOptions.map((year) => ({ value: year, label: String(year) }))}
                      onChange={setSelectedYear}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <FunnelIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <div className="w-48">
                    <SelectBox<string>
                      label=""
                      value={deptFilterView}
                      options={[
                        { value: '', label: 'Tất cả phòng ban' },
                        ...departments.map((department) => ({
                          value: String(department.id),
                          label: department.name,
                        })),
                      ]}
                      onChange={setDeptFilterView}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <FunnelIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <div className="w-56">
                    <SelectBox<string>
                      label=""
                      value={legalEntityFilterView}
                      options={[
                        { value: '', label: 'Tất cả pháp nhân' },
                        { value: NO_LEGAL_ENTITY_FILTER, label: 'Không có pháp nhân' },
                        ...legalEntities.map((entity) => ({
                          value: entity.value,
                          label: entity.label,
                        })),
                      ]}
                      onChange={setLegalEntityFilterView}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <FunnelIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <div className="w-44">
                    <SelectBox<string>
                      label=""
                      value={employmentFilterView}
                      options={[
                        { value: '', label: 'Tất cả nhân sự' },
                        { value: 'working', label: 'Đang làm việc' },
                        { value: 'left', label: 'Đã nghỉ' },
                      ]}
                      onChange={(v) => setEmploymentFilterView(v as '' | 'working' | 'left')}
                    />
                  </div>
                </div>
                <div className="flex-1 relative min-w-48">
                  <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Tìm theo tên hoặc mã nhân viên..."
                    value={searchSalary}
                    onChange={(event) => setSearchSalary(event.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <button
                  onClick={() => loadSalary()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-md hover:bg-primary-700"
                >
                  <ArrowPathIcon className="h-4 w-4" />
                  Tải dữ liệu
                </button>

                <button
                  onClick={() => { _closeActiveTaxTooltip?.(); setShowPayrollPreviewModal(true); }}
                  disabled={salaryRecords.length === 0 || loadingSalary}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <EyeIcon className="h-4 w-4" />
                  Xem trước
                </button>

                {/* Hai nhóm hành động cùng loại gom vào menu thả xuống. Trước đây sáu
                    nút phẳng nằm cạnh nhau, thêm nút "tổng hợp" nữa thành bảy — hàng
                    nút dài hơn cả bảng và không còn thấy đâu là việc chính. */}
                <Menu as="div" className="relative">
                  <MenuButton
                    disabled={salaryRecords.length === 0}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <CurrencyDollarIcon className="h-4 w-4" />
                    Tổng lương
                    <ChevronDownIcon className="h-4 w-4 text-gray-400" />
                  </MenuButton>
                  <MenuItems
                    anchor="bottom start"
                    className="z-50 mt-1 w-60 rounded-md border border-gray-200 bg-white py-1 shadow-lg focus:outline-none"
                  >
                    <MenuItem>
                      <button
                        onClick={() => openTotalSalaryModal('company')}
                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-gray-700 data-[focus]:bg-gray-50"
                      >
                        <CurrencyDollarIcon className="h-4 w-4 text-indigo-500" />
                        Toàn công ty
                      </button>
                    </MenuItem>
                    <MenuItem disabled={!legalEntityFilterView}>
                      <button
                        onClick={() => openTotalSalaryModal('legal_entity')}
                        disabled={!legalEntityFilterView}
                        title={legalEntityFilterView ? undefined : 'Chọn một pháp nhân ở bộ lọc phía trên trước'}
                        className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-gray-700 disabled:text-gray-400 data-[focus]:bg-gray-50"
                      >
                        <CurrencyDollarIcon className="h-4 w-4 text-violet-500" />
                        Theo pháp nhân
                        {!legalEntityFilterView && (
                          <span className="ml-auto text-xs text-gray-400">chưa chọn</span>
                        )}
                      </button>
                    </MenuItem>
                  </MenuItems>
                </Menu>

                <Menu as="div" className="relative">
                  <MenuButton
                    disabled={exportingPayroll || exportingTongHop || loadingSalary}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {exportingPayroll || exportingTongHop ? (
                      <ArrowPathIcon className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowDownTrayIcon className="h-4 w-4" />
                    )}
                    {exportingPayroll
                      ? 'Đang xuất Excel...'
                      : exportingTongHop
                        ? 'Đang tổng hợp...'
                        : 'Xuất Excel'}
                    <ChevronDownIcon className="h-4 w-4 text-emerald-500" />
                  </MenuButton>
                  <MenuItems
                    anchor="bottom start"
                    className="z-50 mt-1 w-80 rounded-md border border-gray-200 bg-white py-1 shadow-lg focus:outline-none"
                  >
                    <MenuItem disabled={salaryRecords.length === 0}>
                      <button
                        onClick={handleExportPayrollExcel}
                        disabled={salaryRecords.length === 0}
                        className="flex w-full flex-col items-start gap-0.5 px-4 py-2 text-left disabled:opacity-50 data-[focus]:bg-gray-50"
                      >
                        <span className="text-sm text-gray-700">
                          Bảng lương tháng {selectedMonth}/{selectedYear}
                        </span>
                        <span className="text-xs text-gray-500">Chi tiết từng nhân viên của tháng đang xem</span>
                      </button>
                    </MenuItem>
                    <MenuItem>
                      <button
                        onClick={() => {
                          _closeActiveTaxTooltip?.();
                          const kyHienTai = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
                          setTongHopTu(kyHienTai);
                          setTongHopDen(kyHienTai);
                          setTongHopPhapNhan(legalEntities.map((e) => e.value));
                          setTongHopOpen(true);
                        }}
                        className="flex w-full flex-col items-start gap-0.5 px-4 py-2 text-left data-[focus]:bg-gray-50"
                      >
                        <span className="text-sm text-gray-700">Bảng lương tổng hợp nhiều tháng</span>
                        <span className="text-xs text-gray-500">
                          Cộng theo từng tháng và từng pháp nhân, kèm tab chi tiết mỗi tháng
                        </span>
                      </button>
                    </MenuItem>
                  </MenuItems>
                </Menu>

                {canFinalizeSalary && (
                  <button
                    onClick={handleFinalizeSalaryMonth}
                    disabled={finalizingSalary || loadingSalary}
                    title={`Lưu lại bảng lương tháng ${selectedMonth}/${selectedYear} để về sau đổi cấu hình không làm thay đổi số liệu tháng này`}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {finalizingSalary ? (
                      <ArrowPathIcon className="h-4 w-4 animate-spin" />
                    ) : (
                      <LockClosedIcon className="h-4 w-4" />
                    )}
                    {finalizingSalary
                      ? 'Đang chốt...'
                      : salaryIsFinalized
                        ? `Chốt lại lương tháng ${selectedMonth}/${selectedYear}`
                        : `Chốt lương tháng ${selectedMonth}/${selectedYear}`}
                  </button>
                )}
              </div>

              {/* Người đã nghỉ giữa tháng vẫn còn lương phải trả cho những ngày đã làm.
                  Cảnh báo để HR không vô tình ẩn mất khoản phải thanh toán. */}
              {employmentFilterView === 'working' && leftPayable.count > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <ExclamationCircleIcon className="h-4 w-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-medium">
                      Đang ẩn {leftPayable.count} người đã nghỉ nhưng vẫn còn phải thanh toán{' '}
                      {formatCurrency(leftPayable.amount)}
                    </span>
                    <div className="mt-1 text-amber-700">
                      Họ đã đi làm một phần tháng này nên vẫn có lương. Chọn{' '}
                      <button
                        type="button"
                        onClick={() => setEmploymentFilterView('left')}
                        className="underline underline-offset-2 font-medium"
                      >
                        Đã nghỉ
                      </button>{' '}
                      để xem, hoặc{' '}
                      <button
                        type="button"
                        onClick={() => setEmploymentFilterView('')}
                        className="underline underline-offset-2 font-medium"
                      >
                        Tất cả nhân sự
                      </button>{' '}
                      trước khi chốt lương.
                    </div>
                  </div>
                </div>
              )}

              {/* Tháng đã chốt thì bảng chỉ hiện người có trong bản chốt. Ai bị sót lúc chốt
                  (tính lương lỗi) hoặc mới phát sinh sau khi chốt sẽ biến mất khỏi bảng và
                  không nhận phiếu lương — phải nêu đích danh (NV00171, tháng 11/2026). */}
              {!loadingSalary && missingFromSnapshot.length > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  <ExclamationCircleIcon className="h-4 w-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-medium">
                      Bản chốt lương tháng {selectedMonth}/{selectedYear} đang thiếu {missingFromSnapshot.length}{' '}
                      người — họ không hiện trong bảng lương đã chốt và chưa nhận được phiếu lương:
                    </span>
                    <MissingSnapshotList items={missingFromSnapshot} />
                    <div className="mt-1 text-red-700">
                      Kiểm tra hồ sơ / cấu hình lương của những người này (nếu có lỗi), rồi bấm{' '}
                      <span className="font-medium">Chốt lại lương tháng</span> để bổ sung họ vào bản
                      chốt. Lưu ý chốt lại sẽ cập nhật cả bảng theo số liệu hiện tại.
                    </div>
                  </div>
                </div>
              )}

              {/* Trạng thái chốt lương */}
              {!loadingSalary && salaryRecords.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  {salaryIsFinalized ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                        <LockClosedIcon className="h-3.5 w-3.5" />
                        Đã chốt{salaryFinalizedAt ? ` lúc ${formatFinalizedAt(salaryFinalizedAt)}` : ''}
                      </span>
                      <span className="text-gray-500">
                        Số liệu đã lưu, không đổi khi sửa cấu hình lương.
                      </span>
                      <button
                        onClick={() => setPayrollLiveMode(true)}
                        className="text-primary-600 hover:text-primary-700 underline underline-offset-2"
                      >
                        Xem bản tính lại để đối chiếu
                      </button>
                    </>
                  ) : payrollLiveMode ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-medium">
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        Bản tính lại
                      </span>
                      <span className="text-gray-500">
                        Đang tính từ cấu hình hiện tại, chưa phải số đã chốt.
                      </span>
                      <button
                        onClick={() => setPayrollLiveMode(false)}
                        className="text-primary-600 hover:text-primary-700 underline underline-offset-2"
                      >
                        Quay lại bản đã chốt
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium">
                        <ExclamationCircleIcon className="h-3.5 w-3.5" />
                        Chưa chốt
                      </span>
                      <span className="text-gray-500">
                        Số liệu được tính lại mỗi lần mở, sẽ đổi theo nếu sửa cấu hình lương.
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg shadow overflow-hidden">
              {loadingSalary ? (
                <div className="flex items-center justify-center py-16">
                  <ArrowPathIcon className="h-6 w-6 text-primary-400 animate-spin" />
                  <span className="ml-2 text-sm text-gray-500">Đang tải bảng lương...</span>
                </div>
              ) : salaryError ? (
                <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                  <ExclamationCircleIcon className="h-10 w-10 mb-2 text-amber-400" />
                  <p className="text-sm text-gray-500">{salaryError}</p>
                </div>
              ) : salaryRecords.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                  <TableCellsIcon className="h-10 w-10 mb-2" />
                  <p className="text-sm">Không có dữ liệu bảng lương.</p>
                  <p className="text-xs mt-1">Chọn tháng/năm và nhấn &quot;Tải dữ liệu&quot; để xem.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider sticky left-0 bg-gray-50">
                          Nhân viên
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Phòng ban
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Quản lý
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Pháp nhân con
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Lương CB
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tổng phụ cấp
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Phụ cấp ăn trưa
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tổng công
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tăng ca
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tổng phạt
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tổng thu nhập
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Thu nhập chịu thuế
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-red-600 uppercase tracking-wider bg-red-50">
                          Thuế TNCN
                        </th>
                        <th className="px-3 py-3 text-right text-xs font-medium text-gray-900 uppercase tracking-wider bg-indigo-50">
                          Phải thanh toán
                        </th>
                        <th className="px-3 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Trạng thái email
                        </th>
                        <th className="px-3 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Chi tiết
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100">
                      {pagedSalaryRecords.map((record) => {
                        const employee = employees.find((e) => e.id === record.employee_id);
                        const recordCommissions = salaryCommissions.filter((item) => item.employee === record.employee_id);
                        const payslipComputation = calculatePayslipNetPayable(record, employee, recordCommissions);
                        const recordTaxComputation = payslipComputation.payrollTax;
                        const recordTax = recordTaxComputation.taxAmount;
                        const recordNetPayable = payslipComputation.conPhaiThanhToan;

                        return (
                        <tr key={record.employee_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-3 py-3 sticky left-0 bg-white">
                            <p className="font-medium text-gray-900">{record.ho_va_ten}</p>
                            <p className="text-xs text-gray-500 font-mono">{record.ma_nv}</p>
                          </td>
                          <td className="px-3 py-3 text-gray-600">{record.phong_ban ?? '—'}</td>
                          <td className="px-3 py-3 text-gray-600">{record.quan_ly || '—'}</td>
                          <td className="px-3 py-3 text-gray-600">{record.phap_nhan_con ?? '—'}</td>
                          <td className="px-3 py-3 text-right text-gray-700">{formatCurrency(record.luong_co_ban)}</td>
                          <td className="px-3 py-3 text-right text-gray-700">{formatCurrency(record.phu_cap)}</td>
                          <td className="px-3 py-3 text-right text-gray-700">{formatCurrency((record as unknown as Record<string, number>)['phu_cap_an_trua'] ?? 0)}</td>
                          <td className="px-3 py-3 text-right text-gray-700">{formatNumber(record.tong_cong)}</td>
                          <td className="px-3 py-3 text-right text-blue-600">{formatCurrency(record.luong_tang_ca)}</td>
                          <td className="px-3 py-3 text-right text-red-600">{formatCurrency((record.tong_phat ?? 0) + (record.tong_phat_bienban ?? 0))}</td>
                          <td className="px-3 py-3 text-right text-gray-800 font-medium">{formatCurrency(payslipComputation.tongThuNhapVI)}</td>
                          <td className="px-3 py-3 text-right text-gray-700">{formatCurrency(recordTaxComputation.grossIncomeForTax)}</td>
                          <td className="px-3 py-3 font-semibold text-red-700 bg-red-50">
                            <div className="flex items-center justify-end gap-1.5">
                              {formatCurrency(recordTax)}
                              <TaxTooltip taxDetail={recordTaxComputation.taxDetail} otExcluded={!isOtPayTaxableForRecord(record)} />
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-indigo-700 bg-indigo-50">
                            {formatCurrency(recordNetPayable)}
                          </td>
                          <td className="px-3 py-3 text-center">
                            {(() => {
                              const statusView = getPayslipEmailStatusView(record.employee_id);
                              return (
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${statusView.className}`}>
                                  {statusView.label}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <button
                              onClick={async () => {
                                _closeActiveTaxTooltip?.();
                                setPayslipRecord(record);
                                setPayslipCommissions(salaryCommissions.filter((item) => item.employee === record.employee_id));
                                setPayslipPenalties([]);

                                // Lấy thông tin nhân viên đầy đủ (có personal_email) nếu chưa có trong danh sách hiện tại
                                let resolvedEmployee = employee ?? null;
                                if (!resolvedEmployee) {
                                  try {
                                    resolvedEmployee = await salaryService.getEmployeeSalaryConfig(record.employee_id);
                                  } catch {
                                    resolvedEmployee = null;
                                  }
                                }
                                setPayslipEmployee(resolvedEmployee);

                                try {
                                  const allPenalties = await salaryService.listPenalties({ year: record.year, month: record.month });
                                  setPayslipPenalties(
                                    allPenalties.filter((p) => p.employee === record.employee_id)
                                  );
                                } catch {
                                  setPayslipPenalties([]);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 hover:text-indigo-800 transition-colors"
                              title="Xem phiếu lương chi tiết"
                            >
                              <EyeIcon className="h-3.5 w-3.5" />
                              Xem
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {!loadingSalary && !salaryError && salaryRecords.length > 0 && (
                <div className="flex flex-col gap-2 px-4 py-3 border-t border-gray-200">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                    <p className="text-sm text-gray-500">
                      Trang {salaryPage} / {totalSalaryPages} · {filteredSalaryRecords.length} nhân viên
                    </p>
                    <div className="flex items-center gap-2 flex-wrap">
                      {totalSalaryPages > 1 && (
                        <>
                          <button
                            onClick={() => setSalaryPage((p) => p - 1)}
                            disabled={salaryPage === 1}
                            className="px-3 py-1 text-sm border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                          >
                            Trước
                          </button>
                          <button
                            onClick={() => setSalaryPage((p) => p + 1)}
                            disabled={salaryPage === totalSalaryPages}
                            className="px-3 py-1 text-sm border border-gray-300 rounded-md disabled:opacity-40 hover:bg-gray-50"
                          >
                            Sau
                          </button>
                        </>
                      )}
                      <button
                        onClick={handleSendDepartmentPayslips}
                        disabled={sendingDeptPayslipEmail || !deptFilterView}
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        title={deptFilterView ? 'Gửi email phiếu lương cho toàn bộ phòng ban đã chọn' : 'Vui lòng chọn phòng ban trước'}
                      >
                        {sendingDeptPayslipEmail ? (
                          <ArrowPathIcon className="h-4 w-4 animate-spin" />
                        ) : (
                          <EnvelopeIcon className="h-4 w-4" />
                        )}
                        {sendingDeptPayslipEmail ? 'Đang xếp hàng...' : 'Gửi email phòng ban'}
                      </button>
                      <button
                        onClick={handleSendCompanyPayslips}
                        disabled={sendingCompanyPayslipEmail}
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-md hover:bg-purple-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        title="Gửi email phiếu lương cho toàn bộ nhân sự công ty"
                      >
                        {sendingCompanyPayslipEmail ? (
                          <ArrowPathIcon className="h-4 w-4 animate-spin" />
                        ) : (
                          <EnvelopeIcon className="h-4 w-4" />
                        )}
                        {sendingCompanyPayslipEmail ? 'Đang xếp hàng...' : 'Gửi email toàn công ty'}
                      </button>
                    </div>
                  </div>

                  {/* Result banner */}
                  {deptPayslipEmailResult && (
                    <p className={`text-sm ${deptPayslipEmailResult.ok ? 'text-green-600' : 'text-red-600'}`}>
                      {deptPayslipEmailResult.msg}
                    </p>
                  )}

                  {/* Company result banner */}
                  {companyPayslipEmailResult && (
                    <p className={`text-sm ${companyPayslipEmailResult.ok ? 'text-green-600' : 'text-red-600'}`}>
                      {companyPayslipEmailResult.msg}
                    </p>
                  )}

                  {/* Batch status report */}
                  {deptPayslipBatch && (
                    <div className="mt-3 border border-gray-200 rounded-lg overflow-hidden">
                      {/* Header */}
                      <div className="flex items-center justify-between px-4 py-2 bg-gray-50 border-b border-gray-200">
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold text-gray-700">Báo cáo gửi email phiếu lương</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                            deptPayslipBatch.status === 'COMPLETED' ? 'bg-green-100 text-green-700' :
                            deptPayslipBatch.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                            'bg-blue-100 text-blue-700'
                          }`}>
                            {pollingBatch && <ArrowPathIcon className="h-3 w-3 animate-spin" />}
                            {deptPayslipBatch.status === 'COMPLETED' ? 'Hoàn thành' :
                             deptPayslipBatch.status === 'FAILED' ? 'Thất bại' :
                             deptPayslipBatch.status === 'PROCESSING' ? 'Đang gửi' : 'Chờ gửi'}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-gray-500">
                          <span className="text-green-600 font-medium">✓ {deptPayslipBatch.sent} đã gửi</span>
                          <span className="text-yellow-600 font-medium">⏳ {deptPayslipBatch.pending} chờ</span>
                          {deptPayslipBatch.failed > 0 && <span className="text-red-600 font-medium">✗ {deptPayslipBatch.failed} lỗi</span>}
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="h-1.5 bg-gray-100">
                        <div
                          className="h-full bg-green-500 transition-all duration-500"
                          style={{ width: `${deptPayslipBatch.progress_pct}%` }}
                        />
                      </div>

                      {/* Per-email table */}
                      <div className="max-h-60 overflow-y-auto">
                        <table className="w-full text-xs">
                          <thead className="sticky top-0 bg-gray-50">
                            <tr>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Nhân viên</th>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Email</th>
                              <th className="text-center px-3 py-2 text-gray-500 font-medium">Trạng thái</th>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Thời gian</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {deptPayslipBatch.emails.map((item) => (
                              <tr key={item.employee_id} className="hover:bg-gray-50">
                                <td className="px-3 py-2">
                                  <div className="font-medium text-gray-800">{item.employee_name}</div>
                                  <div className="text-gray-400">{item.employee_code}</div>
                                </td>
                                <td className="px-3 py-2 text-gray-600">{item.email}</td>
                                <td className="px-3 py-2 text-center">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                    item.status === 'SENT' ? 'bg-green-100 text-green-700' :
                                    item.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                                    item.status === 'PROCESSING' ? 'bg-blue-100 text-blue-700' :
                                    'bg-gray-100 text-gray-600'
                                  }`}>
                                    {item.status === 'SENT' ? '✓ Đã gửi' :
                                     item.status === 'FAILED' ? '✗ Lỗi' :
                                     item.status === 'PROCESSING' ? '↻ Đang gửi' : '⏳ Chờ'}
                                  </span>
                                  {item.error_message && (
                                    <div className="text-red-500 text-xs mt-0.5 max-w-28 truncate" title={item.error_message}>{item.error_message}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-gray-400">
                                  {item.processed_at ? new Date(item.processed_at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {editEmployee && createPortal(
        <EditSalaryModal
          employee={editEmployee}
          salaryConfig={editEmployeeConfig}
          onClose={() => { setEditEmployee(null); setEditEmployeeConfig(null); setEditEmployeeUnionFee(null); }}
          onSave={handleSave}
          saving={saving}
          computedUnionFee={editEmployeeUnionFee}
          computedUnionFeePeriodLabel={`${String(selectedMonth).padStart(2, '0')}/${selectedYear}`}
        />,
        document.body,
      )}

      {allowanceTarget && createPortal(
        <MonthlyAllowanceModal
          employeeId={allowanceTarget.employeeId}
          employeeName={allowanceTarget.name}
          employeeCode={allowanceTarget.code}
          year={selectedYear}
          month={selectedMonth}
          onClose={() => setAllowanceTarget(null)}
          onSaved={() => loadSalary()}
        />,
        document.body,
      )}

      {payslipRecord && createPortal(
        <PayslipDetailModal
          record={payslipRecord}
          employee={payslipEmployee ?? undefined}
          penalties={payslipPenalties}
          commissions={payslipCommissions}
          onRecordUpdated={(updatedRecord) => {
            setPayslipRecord(updatedRecord);
            void loadSalary();
          }}
          onEmailQueued={(employeeId) => {
            setEmailStatusFromQueueMap((prev) => ({
              ...prev,
              [employeeId]: 'PENDING',
            }));
          }}
          onClose={() => { setPayslipRecord(null); setPayslipEmployee(null); setPayslipPenalties([]); setPayslipCommissions([]); }}
          periodFinalized={salaryIsFinalized}
          onOpenAllowance={() => setAllowanceTarget({
            employeeId: payslipRecord.employee_id,
            name: payslipRecord.ho_va_ten ?? payslipEmployee?.full_name ?? '',
            code: payslipRecord.ma_nv ?? payslipEmployee?.employee_id ?? '',
          })}
        />,
        document.body,
      )}

      {/* Confirm modal: gửi email toàn công ty */}
      {showCompanyPayslipConfirm && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4 overflow-hidden">
            <div className="px-6 py-5 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">Xác nhận gửi email phiếu lương – Toàn công ty</h3>
            </div>
            <div className="px-6 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
              <p className="text-sm text-gray-600">
                Hệ thống sẽ xếp hàng gửi email phiếu lương{' '}
                <strong>Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear}</strong> cho toàn bộ nhân sự công ty
                {legalEntityFilterView ? <> (pháp nhân: <strong>{legalEntityFilterLabel}</strong>)</> : ''}.
              </p>

              <PayslipFinalizeNotice
                state={finalizeState}
                loading={loadingFinalizeState}
                month={selectedMonth}
                year={selectedYear}
                confirmRefinalize={confirmRefinalize}
                onChangeConfirmRefinalize={setConfirmRefinalize}
              />

              {loadingCompanyRecipientsPreview && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <ArrowPathIcon className="h-4 w-4 animate-spin" />
                  Đang tải danh sách người nhận...
                </div>
              )}

              {companyRecipientsPreviewError && (
                <div className="text-sm text-red-600">{companyRecipientsPreviewError}</div>
              )}

              {!loadingCompanyRecipientsPreview && !companyRecipientsPreviewError && companyRecipientsPreview && (
                <>
                  <div className="text-sm text-gray-600">
                    Dự kiến gửi <strong>{companyRecipientsPreview.can_send}</strong> email / tổng <strong>{companyRecipientsPreview.total}</strong> nhân sự.
                    {companyRecipientsPreview.no_email_count > 0 && (
                      <span className="text-amber-600"> Có {companyRecipientsPreview.no_email_count} người chưa có email.</span>
                    )}
                  </div>

                  <div className="border border-gray-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Mã NV</th>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Họ tên</th>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Email nhận</th>
                          <th className="px-3 py-2 text-center text-gray-500 font-medium">Trạng thái</th>
                          <th className="px-3 py-2 text-center text-gray-500 font-medium">Chi tiết</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {companyPreviewRecipients.map((item) => (
                          <tr key={item.employee_id}>
                            <td className="px-3 py-2 text-gray-700">{item.employee_code || '—'}</td>
                            <td className="px-3 py-2 text-gray-700">{item.employee_name || '—'}</td>
                            <td className="px-3 py-2 text-gray-600">{item.email || '—'}</td>
                            <td className="px-3 py-2 text-center">
                              {item.has_email ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-100 text-green-700">Sẽ gửi</span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700">Thiếu email</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => setSelectedCompanyRecipientPreview(item)}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                                title="Xem chi tiết email dự kiến gửi"
                              >
                                <EyeIcon className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {selectedCompanyRecipientPreview && (
                    <div className="border border-purple-200 bg-purple-50 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-purple-900">Chi tiết email dự kiến gửi</p>
                        <button
                          type="button"
                          onClick={() => setSelectedCompanyRecipientPreview(null)}
                          className="text-purple-700 hover:text-purple-900"
                          title="Đóng chi tiết"
                        >
                          <XMarkIcon className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-purple-900">
                        <p><strong>Nhân viên:</strong> {selectedCompanyRecipientPreview.employee_name}</p>
                        <p><strong>Mã NV:</strong> {selectedCompanyRecipientPreview.employee_code || '—'}</p>
                        <p className="md:col-span-2"><strong>Email nhận:</strong> {selectedCompanyRecipientPreview.email || '—'}</p>
                        <p className="md:col-span-2"><strong>Tiêu đề sẽ gửi:</strong> {selectedCompanyRecipientPreview.preview_subject}</p>
                        <p className="md:col-span-2 text-purple-800">
                          <strong>Ghi chú:</strong> {selectedCompanyRecipientPreview.has_email ? 'Email này đủ điều kiện để đưa vào hàng đợi gửi.' : 'Email trống nên sẽ bị bỏ qua khi gửi.'}
                        </p>
                        <div className="md:col-span-2">
                          <p className="font-semibold mb-1">Nội dung sẽ gửi:</p>
                          <pre className="text-xs bg-white border border-purple-200 rounded-md p-3 max-h-64 overflow-auto whitespace-pre-wrap text-gray-800">
{selectedCompanyRecipientPreview.preview_body}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="px-6 py-4 flex justify-end gap-3 border-t border-gray-100 bg-gray-50">
              <button
                onClick={() => setShowCompanyPayslipConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Huỷ
              </button>
              <button
                onClick={handleConfirmSendCompanyPayslips}
                disabled={loadingCompanyRecipientsPreview || !!companyRecipientsPreviewError || companyPreviewRecipientsWithEmail.length === 0 || !canSendPayslips}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <EnvelopeIcon className="h-4 w-4" />
                Xác nhận gửi
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Confirm modal: gửi email phòng ban */}
      {showDeptPayslipConfirm && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4 overflow-hidden">
            <div className="px-6 py-5 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">Xác nhận gửi email phiếu lương</h3>
            </div>
            <div className="px-6 py-4 space-y-3 max-h-[70vh] overflow-y-auto">
              <p className="text-sm text-gray-600">
                Hệ thống sẽ xếp hàng gửi email phiếu lương{' '}
                <strong>Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear}</strong> cho toàn bộ nhân sự phòng ban{' '}
                <strong>{departments.find((d) => d.id === parseInt(deptFilterView, 10))?.name ?? ''}</strong>.
              </p>

              <PayslipFinalizeNotice
                state={finalizeState}
                loading={loadingFinalizeState}
                month={selectedMonth}
                year={selectedYear}
                confirmRefinalize={confirmRefinalize}
                onChangeConfirmRefinalize={setConfirmRefinalize}
              />

              {loadingRecipientsPreview && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <ArrowPathIcon className="h-4 w-4 animate-spin" />
                  Đang tải danh sách người nhận...
                </div>
              )}

              {deptRecipientsPreviewError && (
                <div className="text-sm text-red-600">{deptRecipientsPreviewError}</div>
              )}

              {!loadingRecipientsPreview && !deptRecipientsPreviewError && deptRecipientsPreview && (
                <>
                  <div className="text-sm text-gray-600">
                    Dự kiến gửi <strong>{deptRecipientsPreview.can_send}</strong> email / tổng <strong>{deptRecipientsPreview.total}</strong> nhân sự.
                    {deptRecipientsPreview.no_email_count > 0 && (
                      <span className="text-amber-600"> Có {deptRecipientsPreview.no_email_count} người chưa có email.</span>
                    )}
                  </div>

                  <div className="border border-gray-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Mã NV</th>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Họ tên</th>
                          <th className="px-3 py-2 text-left text-gray-500 font-medium">Email nhận</th>
                          <th className="px-3 py-2 text-center text-gray-500 font-medium">Trạng thái</th>
                          <th className="px-3 py-2 text-center text-gray-500 font-medium">Chi tiết</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {previewRecipients.map((item) => (
                          <tr key={item.employee_id}>
                            <td className="px-3 py-2 text-gray-700">{item.employee_code || '—'}</td>
                            <td className="px-3 py-2 text-gray-700">{item.employee_name || '—'}</td>
                            <td className="px-3 py-2 text-gray-600">{item.email || '—'}</td>
                            <td className="px-3 py-2 text-center">
                              {item.has_email ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-100 text-green-700">Sẽ gửi</span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700">Thiếu email</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => setSelectedRecipientPreview(item)}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                                title="Xem chi tiết email dự kiến gửi"
                              >
                                <EyeIcon className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {selectedRecipientPreview && (
                    <div className="border border-blue-200 bg-blue-50 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-blue-900">Chi tiết email dự kiến gửi</p>
                        <button
                          type="button"
                          onClick={() => setSelectedRecipientPreview(null)}
                          className="text-blue-700 hover:text-blue-900"
                          title="Đóng chi tiết"
                        >
                          <XMarkIcon className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-blue-900">
                        <p><strong>Nhân viên:</strong> {selectedRecipientPreview.employee_name}</p>
                        <p><strong>Mã NV:</strong> {selectedRecipientPreview.employee_code || '—'}</p>
                        <p className="md:col-span-2"><strong>Email nhận:</strong> {selectedRecipientPreview.email || '—'}</p>
                        <p className="md:col-span-2"><strong>Tiêu đề sẽ gửi:</strong> {selectedRecipientPreview.preview_subject}</p>
                        <p className="md:col-span-2 text-blue-800">
                          <strong>Ghi chú:</strong> {selectedRecipientPreview.has_email ? 'Email này đủ điều kiện để đưa vào hàng đợi gửi.' : 'Email trống nên sẽ bị bỏ qua khi gửi.'}
                        </p>
                        <div className="md:col-span-2">
                          <p className="font-semibold mb-1">Nội dung sẽ gửi:</p>
                          <pre className="text-xs bg-white border border-blue-200 rounded-md p-3 max-h-64 overflow-auto whitespace-pre-wrap text-gray-800">
{selectedRecipientPreview.preview_body}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="px-6 py-4 flex justify-end gap-3 border-t border-gray-100 bg-gray-50">
              <button
                onClick={() => setShowDeptPayslipConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Huỷ
              </button>
              <button
                onClick={handleConfirmSendDeptPayslips}
                disabled={loadingRecipientsPreview || !!deptRecipientsPreviewError || previewRecipientsWithEmail.length === 0 || !canSendPayslips}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <EnvelopeIcon className="h-4 w-4" />
                Xác nhận gửi
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* ── Import cấu hình lương dialog ── */}
      {showImportDialog && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50" onClick={handleCloseImportDialog}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Nhập cấu hình lương</h2>
                <p className="text-sm text-gray-500 mt-0.5">Cập nhật hàng loạt cấu hình tính lương từ file Excel</p>
              </div>
              <button onClick={handleCloseImportDialog} className="p-1.5 rounded-md hover:bg-gray-100 transition-colors">
                <XMarkIcon className="h-5 w-5 text-gray-500" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {/* Toast messages */}
              {scImportMsg.ok && (
                <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">
                  <CheckIcon className="h-4 w-4 flex-shrink-0" />{scImportMsg.ok}
                  <button className="ml-auto" onClick={() => setScImportMsg((m) => ({ ...m, ok: null }))}><XMarkIcon className="h-4 w-4" /></button>
                </div>
              )}
              {scImportMsg.err && (
                <div className="bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm overflow-hidden">
                  <div className="flex items-center gap-2 p-3">
                    <ExclamationCircleIcon className="h-4 w-4 flex-shrink-0" />
                    {scImportMsg.err}
                    <button className="ml-auto" onClick={() => setScImportMsg((m) => ({ ...m, err: null, errors: [] }))}><XMarkIcon className="h-4 w-4" /></button>
                  </div>
                  {scImportMsg.errors.length > 0 && (
                    <div className="border-t border-red-200">
                      <div className="flex items-center justify-between px-3 py-2 bg-red-100">
                        <span className="text-xs font-medium text-red-700">{scImportMsg.errors.length} dòng không import được</span>
                        <button
                          onClick={handleExportErrors}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 transition-colors"
                        >
                          <ArrowDownTrayIcon className="h-3 w-3" />
                          Tải file lỗi để sửa
                        </button>
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        <table className="min-w-full text-xs">
                          <thead className="bg-red-50 sticky top-0">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium text-red-700 w-32">Mã nhân viên</th>
                              <th className="px-3 py-2 text-left font-medium text-red-700">Lý do lỗi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-red-100">
                            {scImportMsg.errors.map((e, i) => (
                              <tr key={i} className="bg-white">
                                <td className="px-3 py-1.5 font-mono font-medium text-red-700">{e.employee_code}</td>
                                <td className="px-3 py-1.5 text-red-600">{e.error}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Company Batch status report */}
                  {companyPayslipBatch && (
                    <div className="mt-3 border border-purple-200 rounded-lg overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2 bg-purple-50 border-b border-purple-200">
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold text-purple-800">Báo cáo gửi email – Toàn công ty</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                            companyPayslipBatch.status === 'COMPLETED' ? 'bg-green-100 text-green-700' :
                            companyPayslipBatch.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                            'bg-blue-100 text-blue-700'
                          }`}>
                            {pollingCompanyBatch && <ArrowPathIcon className="h-3 w-3 animate-spin" />}
                            {companyPayslipBatch.status === 'COMPLETED' ? 'Hoàn thành' :
                             companyPayslipBatch.status === 'FAILED' ? 'Thất bại' :
                             companyPayslipBatch.status === 'PROCESSING' ? 'Đang gửi' : 'Chờ gửi'}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-gray-500">
                          <span className="text-green-600 font-medium">✓ {companyPayslipBatch.sent} đã gửi</span>
                          <span className="text-yellow-600 font-medium">⏳ {companyPayslipBatch.pending} chờ</span>
                          {companyPayslipBatch.failed > 0 && <span className="text-red-600 font-medium">✗ {companyPayslipBatch.failed} lỗi</span>}
                        </div>
                      </div>
                      <div className="h-1.5 bg-gray-100">
                        <div
                          className="h-full bg-green-500 transition-all duration-500"
                          style={{ width: `${companyPayslipBatch.progress_pct}%` }}
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto">
                        <table className="w-full text-xs">
                          <thead className="sticky top-0 bg-gray-50">
                            <tr>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Nhân viên</th>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Email</th>
                              <th className="text-center px-3 py-2 text-gray-500 font-medium">Trạng thái</th>
                              <th className="text-left px-3 py-2 text-gray-500 font-medium">Thời gian</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {companyPayslipBatch.emails.map((item) => (
                              <tr key={item.employee_id} className="hover:bg-gray-50">
                                <td className="px-3 py-2">
                                  <div className="font-medium text-gray-800">{item.employee_name}</div>
                                  <div className="text-gray-400">{item.employee_code}</div>
                                </td>
                                <td className="px-3 py-2 text-gray-600">{item.email}</td>
                                <td className="px-3 py-2 text-center">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                    item.status === 'SENT' ? 'bg-green-100 text-green-700' :
                                    item.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                                    item.status === 'PROCESSING' ? 'bg-blue-100 text-blue-700' :
                                    'bg-gray-100 text-gray-600'
                                  }`}>
                                    {item.status === 'SENT' ? '✓ Đã gửi' :
                                     item.status === 'FAILED' ? '✗ Lỗi' :
                                     item.status === 'PROCESSING' ? '↻ Đang gửi' : '⏳ Chờ'}
                                  </span>
                                  {item.error_message && (
                                    <div className="text-red-500 text-xs mt-0.5 max-w-28 truncate" title={item.error_message}>{item.error_message}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-gray-400">
                                  {item.processed_at ? new Date(item.processed_at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Action bar */}
              <div className="flex flex-wrap gap-3 items-center">
                <button
                  onClick={downloadSalaryConfigTemplate}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />Tải file mẫu
                </button>
                <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-indigo-300 text-indigo-700 bg-indigo-50 rounded-md hover:bg-indigo-100 cursor-pointer transition-colors">
                  <ArrowUpTrayIcon className="h-4 w-4" />
                  {scFile ? scFile.name : 'Chọn file Excel (.xlsx)'}
                  <input ref={scFileRef} type="file" accept=".xlsx" className="hidden" onChange={handleScFileChange} />
                </label>
                {scParsing && (
                  <span className="flex items-center gap-1.5 text-sm text-gray-500">
                    <ArrowPathIcon className="h-4 w-4 animate-spin" />Đang đọc file...
                  </span>
                )}
              </div>

              {scParseError && (
                <p className="flex items-center gap-1 text-sm text-red-600">
                  <ExclamationCircleIcon className="h-4 w-4" />{scParseError}
                </p>
              )}

              {/* Preview table */}
              {scParsedRows && !scParsing && (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2 bg-gray-50 border-b border-gray-200 flex justify-between text-sm">
                    <span className="font-medium text-gray-700">
                      Xem trước — {scParsedRows.length} dòng
                      {scParsedRows.filter((r) => r.parseError).length > 0 && (
                        <span className="text-red-500"> · {scParsedRows.filter((r) => r.parseError).length} lỗi</span>
                      )}
                      {scParsedRows.filter((r) => !r.parseError).length > 0 && (
                        <span className="text-green-600"> · {scParsedRows.filter((r) => !r.parseError).length} hợp lệ</span>
                      )}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase w-8">#</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Mã NV</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Ngày HL</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương CB</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Hệ số</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">PC Ăn trưa</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">PC Gửi xe</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">PC Trách nhiệm</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Vùng</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">BH</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Người PT</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">CĐ</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-100">
                        {scParsedRows.map((row, i) => (
                          <tr key={row.rowIndex} className={row.parseError ? 'bg-red-50' : 'hover:bg-gray-50'}>
                            <td className="px-3 py-2 text-gray-400 text-xs">{i + 1}</td>
                            <td className="px-3 py-2 font-mono font-medium text-gray-800">{row.employee_code}</td>
                            <td className="px-3 py-2 text-gray-700">{row.effective_date || '—'}</td>
                            <td className="px-3 py-2 text-right text-gray-700">{row.basic_salary ? row.basic_salary.toLocaleString('vi-VN') : '—'}</td>
                            <td className="px-3 py-2 text-right text-gray-700">{row.salary_factor ?? '—'}</td>
                            <td className="px-3 py-2 text-gray-700 text-xs">
                              {row.lunch_mode
                                ? `${row.lunch_mode === 'fixed' ? 'Cố định' : 'Thực tế'}${row.lunch_amount ? ' / ' + row.lunch_amount.toLocaleString('vi-VN') : ''}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-gray-700 text-xs">
                              {row.parking_mode
                                ? `${row.parking_mode === 'none' ? 'Không' : row.parking_mode === 'daily' ? 'Ngày' : 'Tháng'}${row.parking_rate ? ' / ' + row.parking_rate.toLocaleString('vi-VN') : ''}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-gray-700 text-xs">
                              {row.responsibility_mode
                                ? `${row.responsibility_mode === 'none' ? 'Không' : row.responsibility_mode === 'fixed' ? 'Cố định' : 'Thực tế'}${row.responsibility_amount ? ' / ' + row.responsibility_amount.toLocaleString('vi-VN') : ''}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-gray-700">{row.region ?? '—'}</td>
                            <td className="px-3 py-2 text-gray-700 text-xs">
                              {row.insurance_mode === 'official' ? 'Chính thức' : row.insurance_mode === 'custom' ? 'Tùy chỉnh' : '—'}
                            </td>
                            <td className="px-3 py-2 text-right text-gray-700">{row.dependent_count ?? '—'}</td>
                            <td className="px-3 py-2 text-right text-gray-700">
                              {row.union_fee != null ? row.union_fee.toLocaleString('vi-VN') : '—'}
                            </td>
                            <td className="px-3 py-2">
                              {row.parseError
                                ? <span className="inline-flex items-center gap-1 text-xs text-red-600"><ExclamationCircleIcon className="h-3.5 w-3.5" />{row.parseError}</span>
                                : <span className="inline-flex items-center gap-1 text-xs text-green-600"><CheckIcon className="h-3.5 w-3.5" />Hợp lệ</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Info note khi chưa có file */}
              {!scParsedRows && !scParsing && !scParseError && (
                <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-4 text-sm text-indigo-700">
                  <p className="font-medium mb-1">Hướng dẫn</p>
                  <ul className="list-disc list-inside space-y-1 text-indigo-600">
                    <li>Tải file mẫu, điền thông tin — dropdown đã có danh sách chọn sẵn</li>
                    <li>Chỉ cần điền các cột muốn cập nhật; cột bỏ trống giữ nguyên cấu hình cũ</li>
                    <li><strong>Mã nhân viên</strong> là bắt buộc; <strong>Ngày hiệu lực</strong> chỉ bắt buộc khi có đổi Lương cơ bản/Hệ số lương (ví dụ chỉ đổi công đoàn phí thì có thể để trống)</li>
                    <li>PC Gửi xe — Giá vé: nhập giá vé ngày (Vé ngày) hoặc giá vé tháng (Vé tháng)</li>
                    <li><strong>Phí công đoàn</strong>: số trong file thay số đang đặt ở Cấu hình tính lương, áp từ tháng chưa chốt lương trở đi (tháng đã chốt giữ nguyên); ghi <strong>0</strong> là không thu công đoàn (bật Miễn phí công đoàn; muốn hệ thống tự tính lại thì bỏ tích Miễn ở Cấu hình tính lương)</li>
                  </ul>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button onClick={handleCloseImportDialog} className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors">
                Đóng
              </button>
              {scParsedRows && scParsedRows.filter((r) => !r.parseError).length > 0 && (
                <button
                  onClick={handleScImport}
                  disabled={scImporting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-60 transition-colors"
                >
                  {scImporting ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <CheckIcon className="h-4 w-4" />}
                  {scImporting ? 'Đang cập nhật...' : `Xác nhận import (${scParsedRows.filter((r) => !r.parseError).length} dòng)`}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {showPayrollPreviewModal && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50" onClick={() => setShowPayrollPreviewModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[95vw] max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Xem trước bảng lương chi tiết</h2>
                <p className="text-sm text-gray-500 mt-0.5">Tháng {String(selectedMonth).padStart(2, '0')}.{selectedYear} · {payrollDetailRows.length} nhân viên</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportPayrollExcel}
                  disabled={exportingPayroll || payrollDetailRows.length === 0}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-50"
                >
                  {exportingPayroll ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <ArrowDownTrayIcon className="h-4 w-4" />}
                  {exportingPayroll ? 'Đang tải...' : 'Tải Excel'}
                </button>
                <button onClick={() => setShowPayrollPreviewModal(false)} className="p-1.5 rounded-md hover:bg-gray-100 transition-colors">
                  <XMarkIcon className="h-5 w-5 text-gray-500" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase sticky left-0 z-20 bg-gray-50 min-w-[120px]">Mã NV</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase sticky left-[120px] z-20 bg-gray-50 min-w-[220px]">Họ tên</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase sticky left-[340px] z-20 bg-gray-50 min-w-[180px]">Phòng ban</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase min-w-[180px]">Quản lý</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Pháp nhân con</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase min-w-[200px]">Loại hợp đồng</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Trạng thái HĐ</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Năm</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tháng</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương CB</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Công chuẩn</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng công</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương ngày công</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương doanh số</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương tăng ca</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Lương trực ca</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Thu nhập khác</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng lương III</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">PC gửi xe</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">PC ăn trưa</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">PC trách nhiệm</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">PC khác</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng phụ cấp IV</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Thưởng</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng thu nhập VI</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">BHXH</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">BHYT</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">BHTN</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng BH</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Công đoàn</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Phạt đi muộn</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Phạt biên bản</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng giảm trừ VII</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Truy tăng</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Truy thu</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Điều chỉnh VIII</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase" style={{ minWidth: 200 }}>Lý do điều chỉnh</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng lương phải trả</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tổng thu nhập chịu thuế</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Giảm trừ gia cảnh</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Số NPT</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Giảm trừ NPT</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Thu nhập tính thuế</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Thuế TNCN X</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Tạm ứng XI</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase">Thực lĩnh IX</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-indigo-700 uppercase bg-indigo-50">Còn phải TT XII</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {payrollDetailRows.map((row, idx) => (
                    <tr key={row.ma_nv} className={`group ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-100'} hover:!bg-indigo-100`}>
                      <td className={`px-3 py-2 font-mono text-gray-700 sticky left-0 z-10 group-hover:!bg-indigo-100 min-w-[120px] ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}>{row.ma_nv}</td>
                      <td className={`px-3 py-2 text-gray-900 sticky left-[120px] z-10 group-hover:!bg-indigo-100 min-w-[220px] ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}>{row.ho_va_ten}</td>
                      <td className={`px-3 py-2 text-gray-700 sticky left-[340px] z-10 group-hover:!bg-indigo-100 min-w-[180px] ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}>{row.phong_ban || '—'}</td>
                      <td className="px-3 py-2 text-gray-700">{row.quan_ly || '—'}</td>
                      <td className="px-3 py-2 text-gray-700">{row.phap_nhan_con || '—'}</td>
                      <td className="px-3 py-2 text-gray-700">{row.loai_hop_dong || '—'}</td>
                      <td className="px-3 py-2 text-gray-700">{row.trang_thai_hop_dong || '—'}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{row.year}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{row.month}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.luong_co_ban)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatNumber(row.cong_chuan)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatNumber(row.tong_cong)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.luong_ngay_cong)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.luong_doanh_so)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.luong_tang_ca)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.luong_truc_ca)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.thu_nhap_khac)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_luong_iii)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.phu_cap_gui_xe)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.phu_cap_an_trua)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.phu_cap_trach_nhiem)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.phu_cap_khac)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_phu_cap_iv)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.thuong)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_thu_nhap_vi)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.bhxh)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.bhyt)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.bhtn)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_bh)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.cong_doan)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_phat)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_phat_bienban)}</td>
                      <td className="px-3 py-2 text-right text-red-700">{formatCurrency(row.tong_giam_tru_vii)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.truy_tang)}</td>
                      <td className="px-3 py-2 text-right text-red-700">{formatCurrency(row.truy_thu)}</td>
                      <td className={`px-3 py-2 text-right ${row.dieu_chinh < 0 ? 'text-red-700' : 'text-gray-700'}`}>{formatCurrency(row.dieu_chinh)}</td>
                      <td className="px-3 py-2 text-gray-700">{row.ly_do_dieu_chinh || '—'}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_luong_phai_tra)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tong_thu_nhap_chiu_thue)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.giam_tru_ban_than)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatNumber(row.so_nguoi_phu_thuoc)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.giam_tru_nguoi_phu_thuoc)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.thu_nhap_tinh_thue)}</td>
                      <td className="px-3 py-2 text-right text-red-700">{formatCurrency(row.thue_tncn)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{formatCurrency(row.tam_ung)}</td>
                      <td className="px-3 py-2 text-right text-gray-800 font-medium">{formatCurrency(row.luong_thuc_linh)}</td>
                      <td className="px-3 py-2 text-right text-indigo-700 font-semibold bg-indigo-50">{formatCurrency(row.con_phai_thanh_toan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal tổng lương công ty ── */}
      {showTotalSalaryModal && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50" onClick={() => setShowTotalSalaryModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {totalSalaryScope === 'legal_entity' ? 'Báo cáo tổng lương pháp nhân' : 'Báo cáo tổng lương công ty'}
                </h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Tháng {String(selectedMonth).padStart(2, '0')}.{selectedYear}
                  {deptFilterView && departments.find(d => String(d.id) === deptFilterView) && (
                    <> · {departments.find(d => String(d.id) === deptFilterView)?.name}</>
                  )}
                  {legalEntityFilterView && (
                    <> · {legalEntityFilterLabel}</>
                  )}
                </p>
              </div>
              <button 
                onClick={() => setShowTotalSalaryModal(false)} 
                className="p-1.5 rounded-md hover:bg-gray-100 transition-colors"
              >
                <XMarkIcon className="h-5 w-5 text-gray-500" />
              </button>
            </div>

            {/* Content */}
            <div className="px-6 py-6 space-y-4">
              {loadingTotalSalary ? (
                <div className="flex items-center justify-center py-12">
                  <ArrowPathIcon className="h-6 w-6 text-primary-400 animate-spin" />
                  <span className="ml-2 text-sm text-gray-500">Đang tính toán...</span>
                </div>
              ) : totalSalaryError ? (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
                  <ExclamationCircleIcon className="h-4 w-4 flex-shrink-0" />
                  {totalSalaryError}
                </div>
              ) : totalSalaryData ? (
                <>
                  {(() => {
                    const totalTransferToEmployees = totalSalaryData.total_con_phai_thanh_toan ?? totalSalaryData.total_net_salary ?? 0;
                    const totalTaxTncn = totalSalaryData.total_thue_tncn ?? 0;
                    const totalMustPay = totalTransferToEmployees + totalTaxTncn;
                    return (
                      <>
                        <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-6 text-center">
                          <p className="text-sm text-indigo-600 font-medium mb-2">TỔNG PHẢI CHUYỂN CHO NHÂN VIÊN</p>
                          <p className="text-4xl font-bold text-indigo-900">{formatCurrency(totalTransferToEmployees)}</p>
                          <p className="text-sm text-indigo-500 mt-2">= Tổng số tiền công ty chuyển vào tài khoản nhân viên</p>
                          <p className="text-xs text-indigo-700 mt-2">Công thức: Tổng phải chuyển = Σ(Còn phải thanh toán XII)</p>
                          <p className="text-xs text-indigo-700 mt-1">Trong đó: Còn phải thanh toán XII = Thực lĩnh IX - Tạm ứng XI - Thuế TNCN X</p>
                        </div>

                        <div className="rounded-lg bg-amber-50 border border-amber-200 p-6 text-center">
                          <p className="text-sm text-amber-700 font-medium mb-2">TỔNG THUẾ TNCN PHẢI NỘP</p>
                          <p className="text-3xl font-bold text-amber-900">{formatCurrency(totalTaxTncn)}</p>
                          <p className="text-sm text-amber-600 mt-2">= Tổng trường Thuế thu nhập cá nhân</p>
                        </div>

                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-6 text-center">
                          <p className="text-sm text-emerald-700 font-medium mb-2">TỔNG PHẢI CHI TRẢ (NHÂN VIÊN + CƠ QUAN THUẾ)</p>
                          <p className="text-4xl font-bold text-emerald-900">{formatCurrency(totalMustPay)}</p>
                          <p className="text-sm text-emerald-600 mt-2">= Tổng chuyển nhân viên + tổng thuế TNCN phải nộp</p>
                          <p className="text-xs text-emerald-700 mt-2">Công thức: Tổng phải chi trả = Tổng phải chuyển cho nhân viên + Tổng thuế TNCN phải nộp</p>
                        </div>
                      </>
                    );
                  })()}

                  <div className="rounded-lg bg-gray-50 border border-gray-200 p-4 text-sm text-gray-600">
                    <p>Số lượng nhân viên: <span className="font-semibold text-gray-900">{totalSalaryData.employee_count}</span></p>
                  </div>
                </>
              ) : null}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={() => setShowTotalSalaryModal(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {tongHopOpen && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Xuất bảng lương tổng hợp</h3>
              <p className="mt-1 text-sm text-gray-500">
                Một file gồm tab <span className="font-medium">Tổng hợp</span> cộng theo từng tháng và
                từng pháp nhân, kèm tab chi tiết của mỗi tháng.
              </p>
            </div>

            <div className="px-6 py-5 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Từ tháng</label>
                  <input
                    type="month"
                    value={tongHopTu}
                    onChange={(e) => setTongHopTu(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Đến tháng</label>
                  <input
                    type="month"
                    value={tongHopDen}
                    onChange={(e) => setTongHopDen(e.target.value)}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Pháp nhân</label>
                <div className="space-y-2">
                  {[
                    ...legalEntities,
                    { value: NO_LEGAL_ENTITY_FILTER, label: 'Không có pháp nhân' },
                  ].map((entity) => (
                    <label key={entity.value} className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={tongHopPhapNhan.includes(entity.value)}
                        onChange={(e) =>
                          setTongHopPhapNhan((cu) =>
                            e.target.checked
                              ? [...cu, entity.value]
                              : cu.filter((v) => v !== entity.value),
                          )
                        }
                        className="h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                      />
                      {entity.label}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-gray-500">
                  Mỗi pháp nhân được cộng riêng. Cùng một người chuyển pháp nhân giữa các tháng
                  vẫn vào đúng cột của từng bên.
                </p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={() => setTongHopOpen(false)}
                disabled={exportingTongHop}
                className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Huỷ
              </button>
              <button
                onClick={handleExportTongHop}
                disabled={exportingTongHop || !tongHopPhapNhan.length}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {exportingTongHop && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
                {exportingTongHop ? 'Đang tổng hợp...' : 'Xuất file'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default SalaryManagement;
