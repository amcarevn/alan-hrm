import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BriefcaseIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  VideoCameraIcon,
} from '@heroicons/react/24/outline';
import DateInput from '../components/DateInput';
import Pagination from '../components/Pagination';
import SearchableSelect, { type SearchableSelectOption } from '../components/SearchableSelect';
import { useDebounce } from '../hooks/useDebounce';
import { managementApi } from '../utils/api';
import { toApiDate, toDisplayDate } from '../utils/dateUtils';
import deadlineExceptionService, {
  deadlineErrorMessage,
  type BlockingRequest,
  type DeadlineExceptionGrant,
  type DeadlineRequestType,
  type DeadlineRules,
  type DeadlineSection,
  type RangeGrantResult,
} from '../services/deadlineException.service';

// "Mở khoá đặc biệt" — TB 0112/2026/TB-ELANI mục II: đơn Nghỉ phép / Công tác / Livestream
// phải tạo và duyệt trước hạn; quá hạn thì nhân viên không tự tạo được và QLTT không duyệt
// được. Trường hợp phát sinh đột xuất, HCNS mở khoá đúng nhân viên / ngày / loại đơn.
// Quy tắc + danh sách loại đơn đều lấy từ API (GET deadline-exceptions/rules/).

const TYPE_ICON: Record<string, React.ElementType> = {
  LEAVE: CalendarDaysIcon,
  BUSINESS_TRIP: BriefcaseIcon,
  LIVE: VideoCameraIcon,
  OVERTIME: ClockIcon,
  OVERTIME_LIMIT: ExclamationTriangleIcon,
};

const TYPE_COLOR: Record<string, string> = {
  LEAVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  BUSINESS_TRIP: 'bg-teal-50 text-teal-700 border-teal-200',
  LIVE: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  OVERTIME: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  OVERTIME_LIMIT: 'bg-rose-50 text-rose-700 border-rose-200',
};

const QUICK_NOTES = [
  'Ốm đột xuất / việc gia đình khẩn cấp',
  'Công tác phát sinh đột xuất theo yêu cầu cấp trên',
  'Quản lý vắng mặt, không duyệt kịp',
  'Sự cố hệ thống/mạng lúc tạo đơn',
  'BGĐ đã duyệt tăng ca vượt hạn mức',
];

const todayDisplay = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const todayApi = () => toApiDate(todayDisplay());

const hhmm = (t?: string) => (t || '').replace(':', 'h');

/** Mô tả bậc hạn tạo đơn theo số ngày nghỉ (dữ liệu từ BE). */
function tierLines(section?: DeadlineSection): string[] {
  const tiers = section?.tiers || [];
  let from = 1;
  return tiers.map((t) => {
    const span = t.max_days == null ? `Từ ${from} ngày` : t.max_days === from ? `${from} ngày` : `${from}–${t.max_days} ngày`;
    if (t.max_days != null) from = t.max_days + 1;
    const unit = t.count === 'working' ? 'ngày làm việc' : 'ngày';
    return `${span}: trước ${t.days_before} ${unit}`;
  });
}

function RulesPanel({ data }: { data: DeadlineRules | null }) {
  if (!data) return null;
  if (!data.enforced || !data.rules) {
    return (
      <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
        Ngày {toDisplayDate(data.event_date)} chưa áp dụng hạn tạo / duyệt đơn (phiên bản chính sách chưa có quy tắc).
      </div>
    );
  }
  const { leave, business_trip: trip, livestream, overtime } = data.rules;
  const flagMode = data.enforcement !== 'block';
  const block = (title: string, Icon: React.ElementType, lines: string[]) => (
    <div className="rounded-xl border border-gray-100 bg-white p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-600">
        <Icon className="h-4 w-4 text-primary-500" /> {title}
      </div>
      <ul className="space-y-0.5 text-xs text-gray-600">
        {lines.map((l) => (
          <li key={l}>• {l}</li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="rounded-2xl border border-primary-100 bg-primary-50/40 p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
        <InformationCircleIcon className="h-5 w-5 text-primary-600" />
        Hạn tạo / duyệt đơn đang áp dụng
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {leave &&
          block('Nghỉ phép', CalendarDaysIcon, [
            `Nửa ngày: trước ${leave.half_day_hours} giờ so với giờ vào ca buổi nghỉ`,
            ...tierLines(leave),
            `Giờ chốt ${hhmm(leave.cutoff_time)} (Chủ nhật ${hhmm(leave.sunday_cutoff_time)})`,
          ])}
        {trip &&
          block('Công tác', BriefcaseIcon, [
            `Nửa ngày: trước ${trip.half_day_hours} giờ so với giờ vào ca buổi đó`,
            ...tierLines(trip),
            `Giờ chốt ${hhmm(trip.cutoff_time)}`,
          ])}
        {livestream &&
          block('Livestream', VideoCameraIcon, [`Tạo và duyệt trước ${livestream.hours_before_start} giờ so với giờ bắt đầu`])}
        {overtime &&
          block('Tăng ca', ClockIcon, [
            `Ngày làm việc: tạo và duyệt trước ${overtime.hours_before_start} giờ so với giờ bắt đầu`,
            `Chủ nhật / ngày lễ: tạo trước ${overtime.day_off_days_before} ngày (chốt ${hhmm(overtime.day_off_cutoff_time)}), duyệt trước giờ bắt đầu`,
            `Tối thiểu ${overtime.min_minutes} phút, tối đa ${overtime.max_hours_per_day} giờ/ngày`,
            `QLTT cập nhật giờ thực tế tới ${hhmm(overtime.manager_edit_cutoff_time)} sáng hôm sau${overtime.saturday_manager_edit_until_sunday ? ' (thứ 7: tới hết Chủ nhật)' : ''}`,
            ...(overtime.facility_monthly_max_hours != null
              ? [`Khối cơ sở: tối đa ${overtime.facility_monthly_max_hours} giờ/tháng`] : []),
            ...(overtime.max_pay_percent_of_basic_salary != null
              ? [`Tiền tăng ca tối đa ${overtime.max_pay_percent_of_basic_salary}% lương cơ bản`] : []),
          ])}
      </div>
      <p className="mt-3 text-xs text-gray-500">
        Ngày làm việc không tính Chủ nhật và ngày lễ.{' '}
        {flagMode ? (
          <>
            Quá hạn: nhân viên vẫn tạo được đơn nhưng phải nhập lý do, đơn gắn nhãn <b>"Quá hạn"</b> để quản lý xem xét;
            quản lý duyệt sau hạn vẫn được, đơn ghi nhận "QL duyệt sau hạn". Mở khoá bên dưới thì đơn ngày đó không bị gắn nhãn.
          </>
        ) : (
          <>
            Quá hạn: nhân viên không tự tạo được đơn, quản lý trực tiếp không duyệt được — HCNS/Admin vẫn tạo hộ / duyệt
            được, hoặc mở khoá bên dưới để nhân viên / quản lý tự làm.
          </>
        )}
        {overtime && (
          <>
            {' '}Vượt hạn mức tăng ca tháng luôn bị chặn — cần BGĐ duyệt rồi HCNS mở khoá loại "Tăng ca vượt hạn mức".
          </>
        )}
      </p>
    </div>
  );
}

const DeadlineExceptions: React.FC = () => {
  const [rules, setRules] = useState<DeadlineRules | null>(null);
  const typeOptions = rules?.request_types || [];
  const typeLabel = useCallback(
    (t: string) => typeOptions.find((o) => o.value === t)?.label || t,
    [typeOptions],
  );

  // ── Form ──────────────────────────────────────────────────────────────
  const [empOptions, setEmpOptions] = useState<SearchableSelectOption[]>([]);
  const [selectedEmp, setSelectedEmp] = useState<SearchableSelectOption | null>(null);
  const [empLoading, setEmpLoading] = useState(false);
  const [fromDate, setFromDate] = useState(todayDisplay());
  const [toDate, setToDate] = useState('');
  const [requestType, setRequestType] = useState<DeadlineRequestType | ''>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [blocking, setBlocking] = useState<BlockingRequest | null>(null);
  const [overrideChecked, setOverrideChecked] = useState(false);

  // ── Danh sách ─────────────────────────────────────────────────────────
  const [grants, setGrants] = useState<DeadlineExceptionGrant[]>([]);
  const [loadingGrants, setLoadingGrants] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const debouncedSearch = useDebounce(search, 400);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const fetchSeq = useRef(0);

  // Quy tắc theo ngày đang chọn ở form (đổi phiên bản chính sách thì quy tắc đổi theo).
  const fromApi = toApiDate(fromDate);
  useEffect(() => {
    deadlineExceptionService
      .rules(fromApi || undefined)
      .then((data) => {
        setRules(data);
        setRequestType((cur) => cur || data.request_types?.[0]?.value || '');
      })
      .catch(() => setRules(null));
  }, [fromApi]);

  const searchEmployees = useCallback((term: string) => {
    const q = term.trim();
    if (!q) {
      setEmpOptions([]);
      return;
    }
    setEmpLoading(true);
    managementApi
      .get<{ results: { id: number; employee_id: string; full_name: string; department_name?: string }[] }>(
        '/api-hrm/employees/',
        { params: { search: q, page_size: 20 } },
      )
      .then((res) =>
        setEmpOptions(
          (res.data.results || []).map((e) => ({
            value: String(e.id),
            label: `${e.full_name} (${e.employee_id})${e.department_name ? ` - ${e.department_name}` : ''}`,
          })),
        ),
      )
      .catch(() => setEmpOptions([]))
      .finally(() => setEmpLoading(false));
  }, []);

  // Giữ nhân viên đã chọn trong danh sách lựa chọn kể cả khi kết quả tìm kiếm đổi.
  const selectOptions = useMemo(() => {
    if (!selectedEmp || empOptions.some((o) => o.value === selectedEmp.value)) return empOptions;
    return [selectedEmp, ...empOptions];
  }, [empOptions, selectedEmp]);

  // Đổi nhân viên / ngày / loại → xác nhận "đã có đơn" cũ không còn đúng.
  useEffect(() => {
    setBlocking(null);
    setOverrideChecked(false);
  }, [selectedEmp, fromDate, toDate, requestType]);

  const fetchGrants = useCallback(async () => {
    const seq = ++fetchSeq.current;
    setLoadingGrants(true);
    setListError(null);
    try {
      const data = await deadlineExceptionService.list({
        page,
        page_size: pageSize,
        request_type: typeFilter || undefined,
        search: debouncedSearch.trim() || undefined,
        active: activeOnly,
      });
      if (seq !== fetchSeq.current) return;
      setGrants(data.results || []);
      setTotal(data.count || 0);
    } catch (err) {
      if (seq !== fetchSeq.current) return;
      setListError(deadlineErrorMessage(err, 'Không tải được danh sách mở khoá.'));
    } finally {
      if (seq === fetchSeq.current) setLoadingGrants(false);
    }
  }, [page, pageSize, typeFilter, debouncedSearch, activeOnly]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, typeFilter, activeOnly]);

  useEffect(() => {
    fetchGrants();
  }, [fetchGrants]);

  const resetForm = () => {
    setSelectedEmp(null);
    setFromDate(todayDisplay());
    setToDate('');
    setNote('');
    setBlocking(null);
    setOverrideChecked(false);
  };

  const handleSubmit = async () => {
    const eventDate = toApiDate(fromDate);
    const endDate = toDate ? toApiDate(toDate) : '';
    if (!selectedEmp || !eventDate || !requestType) {
      setMessage({ type: 'error', text: 'Vui lòng chọn đầy đủ nhân viên, ngày và loại đơn.' });
      return;
    }
    if (toDate && !endDate) {
      setMessage({ type: 'error', text: 'Ngày kết thúc không hợp lệ.' });
      return;
    }
    const isRange = !!endDate && endDate !== eventDate;
    if (isRange && endDate < eventDate) {
      setMessage({ type: 'error', text: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
      return;
    }
    if (blocking && overrideChecked && !note.trim()) {
      setMessage({ type: 'error', text: 'Phải nhập lý do khi vẫn mở khoá dù ngày đó đã có đơn.' });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const result = await deadlineExceptionService.create({
        employee_id: Number(selectedEmp.value),
        event_date: eventDate,
        ...(isRange ? { end_date: endDate } : {}),
        request_type: requestType,
        note: note.trim(),
        ...(blocking && overrideChecked ? { override_existing: true } : {}),
      });
      const who = selectedEmp.label;
      const label = typeLabel(requestType);
      if ((result as RangeGrantResult).mode === 'range') {
        const r = result as RangeGrantResult;
        let text = `Đã mở khoá "${label}" cho ${who} từ ${toDisplayDate(r.start_date)} đến ${toDisplayDate(r.end_date)}: ${r.granted_count} ngày.`;
        if (r.skipped_count > 0) {
          text += ` Bỏ qua ${r.skipped_count} ngày đã có đơn cùng loại: ${r.skipped.map((s) => toDisplayDate(s.event_date)).join(', ')}.`;
        }
        setMessage({ type: 'success', text });
      } else {
        setMessage({
          type: 'success',
          text: `Đã mở khoá cho ${who} — có thể tạo / duyệt đơn "${label}" ngày ${toDisplayDate(eventDate)} dù đã quá hạn.`,
        });
      }
      resetForm();
      fetchGrants();
    } catch (err: any) {
      if (err?.response?.status === 409 && err?.response?.data?.code === 'EXISTING_REQUEST') {
        setBlocking(err.response.data.existing || null);
        setOverrideChecked(false);
        setMessage({ type: 'error', text: err.response.data.error || 'Ngày này đã có đơn cùng loại.' });
      } else {
        setMessage({ type: 'error', text: deadlineErrorMessage(err, 'Mở khoá thất bại.') });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id: number) => {
    setRevokingId(id);
    setConfirmRevokeId(null);
    try {
      await deadlineExceptionService.revoke(id);
      fetchGrants();
    } catch (err) {
      setMessage({ type: 'error', text: deadlineErrorMessage(err, 'Thu hồi thất bại.') });
    } finally {
      setRevokingId(null);
    }
  };

  const today = todayApi();
  const inputCls =
    'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">Mở khoá đặc biệt</h1>
        <p className="mt-1 text-sm text-gray-500">
          Cho phép 1 nhân viên tạo đơn / quản lý duyệt đơn dù đã quá hạn quy định (Thông báo 0112/2026/TB-ELANI) — dùng
          cho trường hợp phát sinh đột xuất. Mở khoá đúng nhân viên, ngày và loại đơn; sau đó nhân viên / quản lý tự
          thao tác như bình thường.
        </p>
      </div>

      <RulesPanel data={rules} />

      {/* Form mở khoá */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-bold text-gray-900">
          <KeyIcon className="h-5 w-5 text-primary-600" />
          Mở khoá
        </div>

        {message && (
          <div
            className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${
              message.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
            ) : (
              <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
            )}
            {message.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-gray-500">Nhân viên</label>
            <SearchableSelect
              options={selectOptions}
              value={selectedEmp?.value || ''}
              onChange={(v) => setSelectedEmp(selectOptions.find((o) => o.value === v) || null)}
              onSearch={searchEmployees}
              searchMode="api"
              loading={empLoading}
              placeholder="Chọn nhân viên"
              searchPlaceholder="Gõ tên hoặc mã nhân viên..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-500">Từ ngày</label>
            <DateInput name="from_date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-500">
              Đến ngày <span className="font-normal text-gray-400">(để trống nếu 1 ngày)</span>
            </label>
            <DateInput name="to_date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-500">Loại đơn</label>
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as DeadlineRequestType)}
              className={inputCls}
            >
              {typeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-1 lg:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-gray-500">Lý do / ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: ốm đột xuất sáng 22/12"
              className={inputCls}
            />
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK_NOTES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setNote(preset)}
              className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-500 transition-colors hover:border-primary-300 hover:bg-primary-50/50 hover:text-primary-600"
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Ngày đó đã có đơn cùng loại → phải tick xác nhận + nhập lý do (tránh mở khoá chỉ để
            duyệt bù cho quản lý quên duyệt). */}
        {blocking && (
          <div className="mt-4 rounded-lg border-2 border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-900">
              Ngày này đã có đơn cùng loại — {blocking.status_label.toLowerCase()}
              {blocking.request_code ? ` (${blocking.request_code})` : ''}
            </p>
            <p className="mt-1 text-sm text-amber-800">
              Mở khoá lúc này thường là để quản lý duyệt bù đơn đã quá hạn duyệt. Nếu thật sự cần (VD quản lý vắng mặt),
              tick xác nhận và nhập lý do.
            </p>
            {blocking.reason && <p className="mt-1 text-xs text-amber-700">Lý do trên đơn: {blocking.reason}</p>}
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={overrideChecked}
                onChange={(e) => setOverrideChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>Tôi xác nhận vẫn mở khoá dù đã có đơn</span>
            </label>
            {overrideChecked && !note.trim() && (
              <p className="mt-2 text-xs font-semibold text-rose-700">Bắt buộc nhập lý do trước khi mở khoá.</p>
            )}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            onClick={handleSubmit}
            disabled={submitting || !requestType || (!!blocking && (!overrideChecked || !note.trim()))}
            className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {submitting ? 'Đang mở khoá...' : blocking ? 'Vẫn mở khoá' : 'Mở khoá'}
          </button>
        </div>
      </div>

      {/* Lịch sử mở khoá */}
      <div className="rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <ClockIcon className="h-5 w-5 text-primary-600" />
            Lịch sử mở khoá {!loadingGrants && `(${total})`}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên / mã NV / phòng..."
                className="w-52 rounded-lg border border-gray-200 py-1.5 pl-8 pr-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-600 focus:outline-none focus:ring-1 focus:ring-primary-400"
            >
              <option value="">Tất cả loại đơn</option>
              {typeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-sm text-gray-600">
              <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
              Chỉ còn hiệu lực
            </label>
          </div>
        </div>

        {listError ? (
          <div className="py-10 text-center text-sm text-red-600">{listError}</div>
        ) : loadingGrants ? (
          <div className="flex justify-center py-10">
            <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary-600" />
          </div>
        ) : grants.length === 0 ? (
          <div className="py-10 text-center text-sm text-gray-400">
            {debouncedSearch.trim() || typeFilter || activeOnly ? 'Không tìm thấy kết quả phù hợp.' : 'Chưa có lượt mở khoá nào.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-4 py-3">Nhân viên</th>
                  <th className="px-4 py-3">Ngày áp dụng</th>
                  <th className="px-4 py-3">Loại đơn</th>
                  <th className="px-4 py-3">Ghi chú</th>
                  <th className="px-4 py-3">Người mở khoá</th>
                  <th className="px-4 py-3 text-center">Thu hồi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {grants.map((g) => {
                  const Icon = TYPE_ICON[g.request_type] || KeyIcon;
                  return (
                    <tr key={g.id} className={`hover:bg-gray-50/60 ${g.revoked_at ? 'opacity-60' : ''}`}>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-gray-700">{g.employee_name}</div>
                        <div className="text-xs text-gray-400">
                          {g.employee_code} · {g.department_name || '-'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={g.event_date < today ? 'text-gray-400' : 'text-gray-700'}>
                          {toDisplayDate(g.event_date)}
                        </span>
                        {g.event_date === today && (
                          <span className="ml-1.5 inline-block rounded bg-primary-50 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-primary-600">
                            Hôm nay
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
                            TYPE_COLOR[g.request_type] || 'border-gray-200 bg-gray-50 text-gray-600'
                          }`}
                        >
                          <Icon className="h-3 w-3" /> {g.request_type_display}
                        </span>
                        {g.overrode_existing_request && (
                          <span className="ml-1.5 text-[10px] font-semibold text-amber-600" title="Mở khoá dù ngày đó đã có đơn">
                            Đã có đơn
                          </span>
                        )}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-gray-500" title={g.note}>
                        {g.note || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-gray-500">
                        {g.granted_by_name || '-'}
                        <div className="text-xs text-gray-400">{new Date(g.created_at).toLocaleString('vi-VN')}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {g.revoked_at ? (
                          <span
                            className="inline-block rounded-lg bg-gray-100 px-2 py-1 text-xs text-gray-500"
                            title={`Thu hồi lúc ${new Date(g.revoked_at).toLocaleString('vi-VN')}${
                              g.revoked_by_name ? ` bởi ${g.revoked_by_name}` : ''
                            }`}
                          >
                            Đã thu hồi
                          </span>
                        ) : confirmRevokeId === g.id ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="text-xs text-gray-500">Chắc chắn?</span>
                            <button
                              onClick={() => handleRevoke(g.id)}
                              disabled={revokingId === g.id}
                              className="rounded-lg bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {revokingId === g.id ? '...' : 'Thu hồi'}
                            </button>
                            <button
                              onClick={() => setConfirmRevokeId(null)}
                              className="rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
                            >
                              Huỷ
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmRevokeId(g.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-100"
                          >
                            <TrashIcon className="h-3.5 w-3.5" /> Thu hồi
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loadingGrants && !listError && total > 0 && (
          <div className="border-t border-gray-100 px-5 py-4">
            <Pagination
              currentPage={page}
              totalPages={Math.ceil(total / pageSize) || 1}
              totalItems={total}
              itemsPerPage={pageSize}
              onPageChange={setPage}
              onItemsPerPageChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default DeadlineExceptions;
