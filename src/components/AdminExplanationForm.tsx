import React, { useEffect, useState } from 'react';
import { attendanceService } from '../services/attendance.service';

/**
 * Admin tạo giải trình thay nhân viên cho 1 ngày (trang Chốt công).
 * Đơn được duyệt luôn khi tạo, không tính hạn mức giải trình, không sửa giờ chấm công thật;
 * chỉ Admin xoá được. Danh sách loại lấy từ BE (admin_create_options).
 *
 * Component tách riêng, giữ state của chính nó: hộp chi tiết ngày được dựng lại mỗi lần
 * lịch render, nên state đặt ở đây để gõ lý do không bị mất focus.
 */

type Options = { types: Array<{ value: string; label: string }>; half_day_types: string[] };

let optionsPromise: Promise<Options> | null = null;
const loadOptions = () => {
  if (!optionsPromise) {
    optionsPromise = attendanceService.getAdminExplanationOptions().catch(err => {
      optionsPromise = null;
      throw err;
    });
  }
  return optionsPromise;
};

const errorMessage = (err: any) =>
  err?.response?.data?.error ||
  err?.response?.data?.detail ||
  err?.message ||
  'Có lỗi xảy ra, vui lòng thử lại.';

interface Props {
  employeeId: number;
  date: Date;
  onCreated: (message: string) => void;
  onCancel: () => void;
}

const inputCls =
  'w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400';

const AdminExplanationForm: React.FC<Props> = ({ employeeId, date, onCreated, onCancel }) => {
  const [options, setOptions] = useState<Options | null>(null);
  const [type, setType] = useState('');
  const [reason, setReason] = useState('');
  const [punch, setPunch] = useState<'checkin' | 'checkout' | 'both'>('both');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [half, setHalf] = useState<'' | 'MORNING' | 'AFTERNOON'>('');
  const [targetCredit, setTargetCredit] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadOptions()
      .then(o => {
        if (!alive) return;
        setOptions(o);
        setType(t => t || o.types[0]?.value || '');
      })
      .catch(err => alive && setError(errorMessage(err)));
    return () => { alive = false; };
  }, []);

  const isForgot = type === 'INCOMPLETE_ATTENDANCE';
  const isHalfDayType = !!options?.half_day_types.includes(type);
  const isInsufficient = type === 'INSUFFICIENT_HOURS';
  const needIn = isForgot && punch !== 'checkout';
  const needOut = isForgot && punch !== 'checkin';
  const canSubmit = !!type && !!reason.trim() && (!needIn || !!checkIn) && (!needOut || !!checkOut);

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    try {
      await attendanceService.adminCreateExplanation({
        employee_id: employeeId,
        attendance_date: dateStr,
        explanation_type: type,
        reason: reason.trim(),
        ...(isForgot && {
          forgot_punch_type: punch,
          forgot_checkin_time: needIn ? checkIn : null,
          forgot_checkout_time: needOut ? checkOut : null,
        }),
        ...(isHalfDayType && { half_day_period: half || null }),
        ...(isInsufficient && { target_credit: targetCredit }),
      });
      const label = options?.types.find(t => t.value === type)?.label || 'giải trình';
      onCreated(`Đã tạo giải trình "${label}" — đã duyệt, công được tính lại.`);
    } catch (err: any) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
      <p className="text-xs font-bold text-emerald-700 uppercase tracking-widest mb-1">Admin tạo giải trình</p>
      <p className="text-[11px] text-emerald-800/80 mb-3">
        Duyệt luôn khi tạo, không tính vào hạn mức giải trình, không sửa giờ chấm công thật. Chỉ Admin xoá được.
      </p>

      {!options && !error && <p className="text-xs text-gray-500 mb-2">Đang tải…</p>}

      {options && (
        <div className="space-y-3 mb-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Loại giải trình</label>
            <select value={type} onChange={e => setType(e.target.value)} className={inputCls}>
              {options.types.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {isForgot && (
            <>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Quên chấm</label>
                <select value={punch} onChange={e => setPunch(e.target.value as typeof punch)} className={inputCls}>
                  <option value="both">Quên cả vào và ra</option>
                  <option value="checkin">Quên chấm vào</option>
                  <option value="checkout">Quên chấm ra</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {needIn && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Giờ vào</label>
                    <input type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} className={inputCls} />
                  </div>
                )}
                {needOut && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Giờ ra</label>
                    <input type="time" value={checkOut} onChange={e => setCheckOut(e.target.value)} className={inputCls} />
                  </div>
                )}
              </div>
            </>
          )}

          {isHalfDayType && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Thời gian</label>
              <select value={half} onChange={e => setHalf(e.target.value as typeof half)} className={inputCls}>
                <option value="">Cả ngày</option>
                <option value="MORNING">Buổi sáng</option>
                <option value="AFTERNOON">Buổi chiều</option>
              </select>
            </div>
          )}

          {isInsufficient && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Tính công</label>
              <select value={targetCredit} onChange={e => setTargetCredit(Number(e.target.value))} className={inputCls}>
                <option value={1}>1 công</option>
                <option value={0.5}>0.5 công</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Lý do</label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              rows={2}
              placeholder="VD: Bác sĩ trực phòng mổ, không chấm công được"
              className={inputCls}
            />
          </div>
        </div>
      )}

      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          disabled={submitting}
          className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
        >
          Hủy
        </button>
        <button
          onClick={submit}
          disabled={submitting || !canSubmit}
          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
        >
          {submitting && (
            <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          )}
          {submitting ? 'Đang tạo...' : 'Tạo & duyệt'}
        </button>
      </div>
    </div>
  );
};

export default AdminExplanationForm;
