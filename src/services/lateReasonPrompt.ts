/**
 * Đơn tạo QUÁ HẠN (TB 0112/2026/TB-ELANI mục II + QĐ tăng ca 0112/2026/QĐ-ELANI).
 *
 * Từ 15/12/2026 HRM Alan không chặn cứng đơn quá hạn: BE trả 400 `LATE_REASON_REQUIRED`
 * kèm câu giải thích (hạn tính ở BE, web không tự tính). Web hỏi "lý do tạo đơn quá hạn"
 * rồi gửi lại đúng đơn đó với `late_reason`; đơn được gắn nhãn "Quá hạn" cho quản lý xem.
 *
 * `withLateReason(send)` bọc 1 lần gọi API tạo đơn: send(lateReason?) phải gửi lại cùng dữ
 * liệu, thêm late_reason khi có. Hộp thoại do <LateReasonPromptHost/> (mount 1 lần ở App)
 * hiển thị; người dùng huỷ → ném lại lỗi gốc để màn hình báo như cũ.
 */

export const LATE_REASON_REQUIRED = 'LATE_REASON_REQUIRED';

export interface LateReasonRequest {
  message: string;
  resolve: (reason: string | null) => void;
}

type Listener = (req: LateReasonRequest) => void;

let listener: Listener | null = null;

export function registerLateReasonPrompt(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

function askLateReason(message: string): Promise<string | null> {
  if (!listener) return Promise.resolve(null);
  return new Promise((resolve) => listener!({ message, resolve }));
}

export async function withLateReason<T>(send: (lateReason?: string) => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error: any) {
    const data = error?.response?.data;
    if (data?.code !== LATE_REASON_REQUIRED) throw error;
    const reason = await askLateReason(data.error || data.detail || 'Đơn đã quá hạn tạo.');
    if (!reason || !reason.trim()) throw error;
    return send(reason.trim());
  }
}
