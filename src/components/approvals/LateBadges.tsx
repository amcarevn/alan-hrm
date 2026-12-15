/**
 * Nhãn đơn quá hạn (TB 0112/2026/TB-ELANI mục II + QĐ tăng ca 0112/2026/QĐ-ELANI).
 * BE gửi sẵn trong mỗi đơn (hrm/deadline_utils.late_info):
 *   - is_late + late_reason: nhân viên tạo đơn sau hạn, có nhập lý do;
 *   - manager_approved_late: QLTT duyệt sau hạn duyệt (không chặn, chỉ ghi nhận).
 */
interface LateFields {
  is_late?: boolean;
  late_reason?: string;
  manager_approved_late?: boolean;
}

export function LateBadges({ item, withReason = false }: { item: LateFields | null | undefined; withReason?: boolean }) {
  if (!item) return null;
  const isLate = !!item.is_late;
  const managerLate = !isLate && !!item.manager_approved_late;
  if (!isLate && !managerLate) return null;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-center gap-1">
        {isLate && (
          <span
            title={item.late_reason ? `Lý do quá hạn: ${item.late_reason}` : 'Đơn tạo sau hạn'}
            className="whitespace-nowrap px-2 py-0.5 bg-orange-50 text-orange-700 text-[11px] font-semibold rounded border border-orange-200"
          >
            Quá hạn
          </span>
        )}
        {managerLate && (
          <span className="whitespace-nowrap px-2 py-0.5 bg-amber-50 text-amber-700 text-[11px] font-medium rounded border border-amber-200">
            QL duyệt sau hạn
          </span>
        )}
      </div>
      {withReason && isLate && item.late_reason && (
        <span className="text-[11px] text-orange-700 line-clamp-2 max-w-[260px]">Lý do quá hạn: {item.late_reason}</span>
      )}
    </div>
  );
}

export function LateReasonBlock({ item }: { item: LateFields | null | undefined }) {
  if (!item || (!item.is_late && !item.manager_approved_late)) return null;
  return (
    <div className="mb-6 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
      {item.is_late ? (
        <>
          <span className="font-semibold">Đơn tạo quá hạn.</span>{' '}
          {item.late_reason ? <>Lý do: <span className="italic">{item.late_reason}</span></> : null}
        </>
      ) : (
        <span className="font-semibold">Quản lý trực tiếp đã duyệt sau hạn duyệt.</span>
      )}
    </div>
  );
}
