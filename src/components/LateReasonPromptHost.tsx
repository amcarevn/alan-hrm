import { Fragment, useEffect, useRef, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { ClockIcon } from '@heroicons/react/24/outline';
import { registerLateReasonPrompt, LateReasonRequest } from '../services/lateReasonPrompt';

/**
 * Hộp thoại "Lý do tạo đơn quá hạn" — xem services/lateReasonPrompt.ts. Mount 1 lần ở App.
 * Câu giải thích (hạn bao nhiêu giờ, đơn sẽ gắn nhãn "Quá hạn") lấy nguyên từ BE.
 */
export default function LateReasonPromptHost() {
  const [request, setRequest] = useState<LateReasonRequest | null>(null);
  const [reason, setReason] = useState('');
  const resolvedRef = useRef(false);

  useEffect(() => registerLateReasonPrompt((req) => {
    resolvedRef.current = false;
    setReason('');
    setRequest(req);
  }), []);

  const finish = (value: string | null) => {
    if (!request || resolvedRef.current) return;
    resolvedRef.current = true;
    request.resolve(value);
    setRequest(null);
  };

  const trimmed = reason.trim();

  return (
    <Transition show={!!request} as={Fragment}>
      <Dialog as="div" className="relative z-[10000]" onClose={() => finish(null)}>
        <TransitionChild
          as={Fragment}
          enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40" />
        </TransitionChild>
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild
              as={Fragment}
              enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
              leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95"
            >
              <DialogPanel className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
                    <ClockIcon className="h-5 w-5 text-amber-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-base font-semibold text-gray-900">Đơn tạo quá hạn</DialogTitle>
                    <p className="mt-1 text-sm text-gray-600 whitespace-pre-line">{request?.message}</p>
                  </div>
                </div>
                <label htmlFor="late-reason" className="mt-4 block text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Lý do tạo đơn quá hạn (bắt buộc)
                </label>
                <textarea
                  id="late-reason"
                  rows={3}
                  maxLength={500}
                  autoFocus
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ví dụ: ốm đột xuất, được giao việc gấp sau giờ chốt..."
                  className="mt-1 block w-full resize-none rounded-lg border-2 border-gray-200 p-3 text-sm focus:border-primary-500 focus:ring-primary-500"
                />
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => finish(null)}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    disabled={!trimmed}
                    onClick={() => finish(trimmed)}
                    className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Gửi đơn quá hạn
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
