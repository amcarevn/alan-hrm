import { Fragment, useEffect, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { approvalService } from '../../services/approval.service';

/**
 * QLTT / HCNS cập nhật giờ tăng ca theo thực tế (QĐ 0112/2026/QĐ-ELANI mục III): nhân viên làm
 * quá giờ đăng ký thì QLTT cập nhật trước 10:00 sáng hôm sau (thứ 7 → hết Chủ nhật); hạn này
 * và giờ tính lương (= min(giờ cập nhật, chấm công thực tế)) do BE quyết định.
 */
interface Props {
  item: any | null;
  onClose: () => void;
  onSaved: (updated: any) => void;
}

const hhmm = (t?: string | null) => (t ? String(t).substring(0, 5) : '');

function fmtDeadline(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function OvertimeAdjustModal({ item, onClose, onSaved }: Props) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!item) return;
    setStart(hhmm(item.start_time));
    setEnd(hhmm(item.end_time));
    setNote('');
    setError('');
  }, [item]);

  const save = async () => {
    if (!item) return;
    setSaving(true);
    setError('');
    try {
      const updated = await approvalService.adjustOvertime(item.id, { start_time: start, end_time: end, note: note.trim() });
      onSaved(updated);
    } catch (e: any) {
      const data = e?.response?.data;
      setError(data?.error || data?.detail || 'Không cập nhật được giờ tăng ca');
    } finally {
      setSaving(false);
    }
  };

  const deadline = fmtDeadline(item?.manager_edit_deadline);

  return (
    <Transition show={!!item} as={Fragment}>
      <Dialog as="div" className="relative z-[60]" onClose={() => !saving && onClose()}>
        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
          <div className="fixed inset-0 bg-black/40" />
        </TransitionChild>
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
              leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
              <DialogPanel className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
                <DialogTitle className="text-base font-semibold text-gray-900">Cập nhật giờ tăng ca</DialogTitle>
                <p className="mt-1 text-sm text-gray-600">
                  {item?.employee_name} · {item?.attendance_date ? item.attendance_date.split('-').reverse().join('/') : ''}
                </p>
                <p className="mt-2 text-xs text-gray-500">
                  Giờ tính lương = giờ cập nhật nhưng không vượt giờ chấm công thực tế.
                  {deadline ? <> Quản lý trực tiếp cập nhật được tới <span className="font-semibold text-gray-700">{deadline}</span>.</> : null}
                </p>
                {item?.registered_hours != null && (
                  <p className="mt-1 text-xs text-gray-500">
                    Đăng ký ban đầu: {item.registered_start_time || '?'} – {item.registered_end_time || '?'} ({item.registered_hours} giờ)
                  </p>
                )}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold uppercase text-gray-500">
                    Giờ bắt đầu
                    <input type="time" value={start} onChange={(e) => setStart(e.target.value)}
                      className="mt-1 block w-full rounded-lg border-2 border-gray-200 p-2 text-sm focus:border-primary-500 focus:ring-primary-500" />
                  </label>
                  <label className="text-xs font-semibold uppercase text-gray-500">
                    Giờ kết thúc
                    <input type="time" value={end} onChange={(e) => setEnd(e.target.value)}
                      className="mt-1 block w-full rounded-lg border-2 border-gray-200 p-2 text-sm focus:border-primary-500 focus:ring-primary-500" />
                  </label>
                </div>
                <label className="mt-3 block text-xs font-semibold uppercase text-gray-500">
                  Ghi chú
                  <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="Ví dụ: nhân viên ở lại tới 21h để xong việc"
                    className="mt-1 block w-full resize-none rounded-lg border-2 border-gray-200 p-2 text-sm normal-case focus:border-primary-500 focus:ring-primary-500" />
                </label>
                {error && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" disabled={saving} onClick={onClose}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                    Huỷ
                  </button>
                  <button type="button" disabled={saving || !start || !end} onClick={save}
                    className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
                    {saving ? 'Đang lưu...' : 'Lưu giờ mới'}
                  </button>
                </div>
              </DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
