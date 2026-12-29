import React, { useEffect, useState } from 'react';
import {
  PlusIcon,
  ArrowPathIcon,
  FunnelIcon,
} from '@heroicons/react/24/outline';
import Pagination from '../components/Pagination';
import { SelectBox } from '../components/LandingLayout/SelectBox';
import { useDebounce } from '../hooks/useDebounce';
import { useAuth } from '../contexts/AuthContext';
import genericRequestService, {
  GenericRequest,
  GenericRequestStatus,
  GenericRequestType,
} from '../services/genericRequest.service';
import RequestFormDialog from '../components/MyRequests/RequestFormDialog';
import RequestDetailDialog from '../components/MyRequests/RequestDetailDialog';
import ApprovedNotificationDialog from '../components/MyRequests/ApprovedNotificationDialog';
import PdfPreviewModal from '../components/Common/PdfPreviewModal';
import ConfirmDialog from '../components/ConfirmDialog';

// localStorage key lưu danh sách ID đơn APPROVED mà NV đã xem thông báo
const SEEN_APPROVED_STORAGE_KEY = 'myrequests_seen_approved_ids';

const getSeenApprovedIds = (): number[] => {
  try {
    const raw = localStorage.getItem(SEEN_APPROVED_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const addSeenApprovedId = (id: number): void => {
  try {
    const seen = getSeenApprovedIds();
    if (!seen.includes(id)) {
      seen.push(id);
      // Giới hạn 500 ID gần nhất để tránh bloat localStorage
      localStorage.setItem(
        SEEN_APPROVED_STORAGE_KEY,
        JSON.stringify(seen.slice(-500))
      );
    }
  } catch {
    /* ignore storage errors */
  }
};

const STATUS_LABELS: Record<GenericRequestStatus, string> = {
  DRAFT: 'Nháp',
  PENDING_MANAGER: 'Chờ Quản lý duyệt',
  PENDING_ADMIN: 'Chờ HCNS duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã huỷ',
};

const STATUS_COLORS: Record<GenericRequestStatus, string> = {
  DRAFT: 'bg-gray-100 text-gray-700',
  PENDING_MANAGER: 'bg-amber-100 text-amber-800',
  PENDING_ADMIN: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  CANCELLED: 'bg-gray-200 text-gray-600',
};

const formatDate = (s: string | null) => {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleDateString('vi-VN');
  } catch {
    return s;
  }
};

type TabKey = 'mine' | 'to-approve';

type ConfirmAction = 'submit' | 'cancel' | 'delete' | null;

const MyRequests: React.FC = () => {
  const { user } = useAuth();
  // Admin quản lý đơn qua trang Offboarding, không dùng tab "Cần tôi duyệt" ở MyRequests
  const userRole = (user?.role || '').toUpperCase();
  const isAdmin =
    userRole === 'ADMIN' ||
    !!user?.is_super_admin ||
    !!(user as any)?.is_superuser;
  // Tab "Cần tôi duyệt" hiển thị khi user là manager thực sự và KHÔNG phải Admin.
  // HR với is_manager=true vẫn được coi là manager (không bị filter bởi is_hr).
  const isManagerForTab =
    (!!user?.is_manager ||
      !!(user as any)?.employee_profile?.is_manager ||
      !!(user as any)?.hrm_user?.is_manager) &&
    !isAdmin;

  const [activeTab, setActiveTab] = useState<TabKey>('mine');
  const [requests, setRequests] = useState<GenericRequest[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);

  // Filters
  const [filterType, setFilterType] = useState<GenericRequestType | ''>('');
  const [filterStatus, setFilterStatus] = useState<GenericRequestStatus | ''>('');
  const [filterMonth, setFilterMonth] = useState<number>(0);
  const [filterYear, setFilterYear] = useState<number>(new Date().getFullYear());
  const [filterSearch, setFilterSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const debouncedSearch = useDebounce(filterSearch, 400);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  // Dialogs
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingRequest, setEditingRequest] = useState<GenericRequest | null>(null);
  const [detailRequest, setDetailRequest] = useState<GenericRequest | null>(null);
  const [previewRequest, setPreviewRequest] = useState<GenericRequest | null>(null);

  // Dialog thông báo đơn đã được duyệt (cho người tạo đơn)
  const [approvedNotifyTarget, setApprovedNotifyTarget] = useState<GenericRequest | null>(null);

  // Số đơn cần manager duyệt (badge tab "Cần tôi duyệt")
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);

  // Approval modals (Manager workflow)
  const [approveTarget, setApproveTarget] = useState<GenericRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<GenericRequest | null>(null);
  const [approvalNote, setApprovalNote] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // ConfirmDialog state
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [confirmTarget, setConfirmTarget] = useState<GenericRequest | null>(null);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      // Tab "Đơn của tôi" → owner=me; Tab "Cần tôi duyệt" → owner=subordinates
      const owner: 'me' | 'subordinates' =
        activeTab === 'to-approve' ? 'subordinates' : 'me';
      // Tab "Cần tôi duyệt" mặc định chỉ hiện đơn ở status PENDING_MANAGER
      const effectiveStatus =
        activeTab === 'to-approve' && !filterStatus
          ? 'PENDING_MANAGER'
          : filterStatus || undefined;

      const data = await genericRequestService.list({
        page: currentPage,
        page_size: itemsPerPage,
        owner,
        request_type: filterType || undefined,
        status: effectiveStatus,
        month: filterMonth > 0 ? filterMonth : undefined,
        year: filterMonth > 0 ? filterYear : undefined,
        search: debouncedSearch.trim() || undefined,
      });
      setRequests(data.results || []);
      setTotalCount(data.count || 0);
    } catch (e) {
      console.error(e);
      alert('Không thể tải danh sách đơn. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, currentPage, itemsPerPage, filterType, filterStatus, filterMonth, filterYear, debouncedSearch]);

  // Fetch số đơn cần duyệt (badge tab "Cần tôi duyệt")
  const fetchPendingApprovalCount = async () => {
    if (!isManagerForTab) return;
    try {
      const data = await genericRequestService.list({
        owner: 'subordinates',
        status: 'PENDING_MANAGER',
        page: 1,
        page_size: 1,
      });
      setPendingApprovalCount(data.count || 0);
    } catch {
      /* silent fail - không critical */
    }
  };

  useEffect(() => {
    fetchPendingApprovalCount();
    // Re-fetch count mỗi khi requests thay đổi (sau khi duyệt xong 1 đơn thì count giảm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManagerForTab, requests]);

  // Nếu user không phải manager qualified nhưng đang ở tab 'to-approve' → auto switch về 'mine'
  useEffect(() => {
    if (!isManagerForTab && activeTab === 'to-approve') {
      setActiveTab('mine');
    }
  }, [isManagerForTab, activeTab]);

  // Detect đơn APPROVED chưa từng thông báo cho NV → mở dialog.
  // Chỉ áp dụng ở tab 'mine' (đơn của chính mình) — manager không nhận.
  useEffect(() => {
    if (loading) return;
    if (activeTab !== 'mine') return;
    if (approvedNotifyTarget) return; // đã có dialog đang mở

    const seenIds = getSeenApprovedIds();
    const firstUnseen = requests.find(
      (r) => r.status === 'APPROVED' && !seenIds.includes(r.id)
    );
    if (firstUnseen) {
      setApprovedNotifyTarget(firstUnseen);
    }
  }, [requests, loading, activeTab, approvedNotifyTarget]);

  const handleCloseApprovedNotify = () => {
    if (approvedNotifyTarget) {
      addSeenApprovedId(approvedNotifyTarget.id);
    }
    setApprovedNotifyTarget(null);
    // useEffect sẽ tự re-run và check đơn APPROVED chưa seen tiếp theo
  };

  // Reset filter + page khi đổi tab
  const handleTabChange = (tab: TabKey) => {
    setActiveTab(tab);
    setCurrentPage(1);
    setFilterStatus('');
  };

  const openCreate = () => {
    setEditingRequest(null);
    setShowFormDialog(true);
  };

  const openEdit = (req: GenericRequest) => {
    setEditingRequest(req);
    setShowFormDialog(true);
  };

  const handleSubmit = (req: GenericRequest) => {
    setConfirmTarget(req);
    setConfirmAction('submit');
  };

  const handleCancel = (req: GenericRequest) => {
    setConfirmTarget(req);
    setConfirmAction('cancel');
  };

  const handleDelete = (req: GenericRequest) => {
    setConfirmTarget(req);
    setConfirmAction('delete');
  };

  const handleConfirmAction = async () => {
    if (!confirmTarget || !confirmAction) return;
    const req = confirmTarget;
    setConfirmAction(null);
    setConfirmTarget(null);

    if (confirmAction === 'submit') {
      try {
        await genericRequestService.submit(req.id);
        await fetchRequests();
      } catch (e: any) {
        alert('Gửi đơn thất bại: ' + (e?.response?.data?.error || e?.message || 'Lỗi'));
      }
    } else if (confirmAction === 'cancel') {
      try {
        await genericRequestService.cancel(req.id);
        await fetchRequests();
      } catch (e: any) {
        alert('Huỷ đơn thất bại: ' + (e?.response?.data?.error || e?.message || 'Lỗi'));
      }
    } else if (confirmAction === 'delete') {
      try {
        await genericRequestService.remove(req.id);
        await fetchRequests();
      } catch (e: any) {
        alert('Xoá đơn thất bại: ' + (e?.response?.data?.detail || e?.message || 'Lỗi'));
      }
    }
  };

  const confirmManagerApprove = async () => {
    if (!approveTarget) return;
    setActionLoading(true);
    try {
      await genericRequestService.managerApprove(approveTarget.id, approvalNote);
      setApproveTarget(null);
      setApprovalNote('');
      await fetchRequests();
    } catch (e: any) {
      alert('Duyệt thất bại: ' + (e?.response?.data?.error || e?.message || 'Lỗi'));
    } finally {
      setActionLoading(false);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    if (!approvalNote.trim()) {
      alert('Vui lòng nhập lý do từ chối.');
      return;
    }
    setActionLoading(true);
    try {
      await genericRequestService.reject(rejectTarget.id, approvalNote);
      setRejectTarget(null);
      setApprovalNote('');
      await fetchRequests();
    } catch (e: any) {
      alert('Từ chối thất bại: ' + (e?.response?.data?.error || e?.message || 'Lỗi'));
    } finally {
      setActionLoading(false);
    }
  };

  const hasFilter =
    filterType !== '' || filterStatus !== '' || filterMonth > 0 || filterSearch !== '';
  // Số ô chọn đang lọc (không tính ô tìm kiếm) — hiện trên nút "Lọc" ở điện thoại.
  const activeFilterCount = [filterType !== '', filterStatus !== '', filterMonth > 0].filter(Boolean).length;

  const resetFilters = () => {
    setFilterType('');
    setFilterStatus('');
    setFilterMonth(0);
    setFilterSearch('');
    setCurrentPage(1);
  };

  const getConfirmDialogProps = () => {
    if (!confirmAction || !confirmTarget) return null;
    if (confirmAction === 'submit') {
      return {
        title: 'Gửi đơn để duyệt',
        message: `Bạn có chắc muốn gửi đơn "${confirmTarget.title}" để duyệt?`,
      };
    }
    if (confirmAction === 'cancel') {
      return {
        title: 'Huỷ đơn',
        message: `Bạn có chắc muốn huỷ đơn "${confirmTarget.title}"?`,
      };
    }
    if (confirmAction === 'delete') {
      return {
        title: 'Xoá đơn nháp',
        message: `Bạn có chắc muốn xoá đơn nháp "${confirmTarget.title}"? Hành động này không thể hoàn tác.`,
      };
    }
    return null;
  };

  const confirmDialogProps = getConfirmDialogProps();

  // Nút thao tác của từng đơn — dùng chung cho bảng (máy tính) và thẻ (điện thoại).
  const renderActions = (req: GenericRequest) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Tab "Cần tôi duyệt": Duyệt + Từ chối lên đầu (ưu tiên action quan trọng) */}
      {activeTab === 'to-approve' && req.status === 'PENDING_MANAGER' && (
        <>
          <button
            onClick={() => { setApproveTarget(req); setApprovalNote(''); }}
            className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 border border-emerald-600 rounded hover:bg-emerald-700"
          >
            Duyệt
          </button>
          <button
            onClick={() => { setRejectTarget(req); setApprovalNote(''); }}
            className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 border border-red-600 rounded hover:bg-red-700"
          >
            Từ chối
          </button>
        </>
      )}

      {/* Tab "Đơn của tôi" - DRAFT: Sửa + Gửi duyệt + Xoá lên đầu */}
      {activeTab === 'mine' && req.status === 'DRAFT' && (
        <>
          <button
            onClick={() => handleSubmit(req)}
            className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 border border-emerald-600 rounded hover:bg-emerald-700"
          >
            Gửi duyệt
          </button>
          <button
            onClick={() => openEdit(req)}
            className="px-2.5 py-1 text-xs font-medium text-primary-700 bg-white border border-primary-300 rounded hover:bg-primary-50"
          >
            Sửa
          </button>
          <button
            onClick={() => handleDelete(req)}
            className="px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-300 rounded hover:bg-red-50"
          >
            Xoá
          </button>
        </>
      )}

      {/* Tab "Đơn của tôi" - PENDING: nút Huỷ */}
      {activeTab === 'mine' && req.status === 'PENDING_MANAGER' && (
        <button
          onClick={() => handleCancel(req)}
          className="px-2.5 py-1 text-xs font-medium text-amber-700 bg-white border border-amber-300 rounded hover:bg-amber-50"
        >
          Huỷ đơn
        </button>
      )}

      {/* View buttons (Xem PDF + Chi tiết) — đẩy xuống cuối */}
      {req.request_type === 'RESIGNATION' && (
        <button
          onClick={() => setPreviewRequest(req)}
          className="px-2.5 py-1 text-xs font-medium text-violet-700 bg-white border border-violet-300 rounded hover:bg-violet-50"
        >
          Xem PDF
        </button>
      )}
      <button
        onClick={() => setDetailRequest(req)}
        className="px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50"
      >
        Chi tiết
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 tracking-tight">Yêu cầu & Đơn từ</h1>
          <p className="text-gray-600 mt-1 sm:mt-2">
            Tổng: <span className="font-semibold text-gray-900">{totalCount}</span> đơn
          </p>
        </div>
        {activeTab === 'mine' && (
          <button
            onClick={openCreate}
            className="btn-primary flex-shrink-0 flex items-center gap-2"
          >
            <PlusIcon className="w-4 h-4" />
            Tạo đơn mới
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-6">
          <button
            onClick={() => handleTabChange('mine')}
            className={`py-3 px-1 border-b-2 text-sm font-semibold transition-colors ${
              activeTab === 'mine'
                ? 'border-primary-600 text-primary-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            Đơn của tôi
          </button>
          {isManagerForTab && (
            <button
              onClick={() => handleTabChange('to-approve')}
              className={`py-3 px-1 border-b-2 text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'to-approve'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Cần tôi duyệt
              {pendingApprovalCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-xs font-bold text-white bg-red-500 rounded-full">
                  {pendingApprovalCount > 99 ? '99+' : pendingApprovalCount}
                </span>
              )}
            </button>
          )}
        </nav>
      </div>

      {/* Filter bar — điện thoại: ô tìm kiếm + nút "Lọc" (các ô chọn ẩn tới khi bấm) */}
      <div className="bg-gray-50 p-3 sm:p-4 rounded-2xl border border-gray-100 flex flex-wrap items-end gap-3">
        <div className="flex w-full gap-2 sm:hidden">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={filterSearch}
              onChange={(e) => { setFilterSearch(e.target.value); setCurrentPage(1); }}
              placeholder="Tìm tiêu đề, lý do, mã đơn..."
              className="input-field pl-9 w-full"
            />
            <svg className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={`btn-secondary shrink-0 flex items-center gap-1.5 ${showFilters ? 'ring-2 ring-primary-200' : ''}`}
          >
            <FunnelIcon className="w-4 h-4" />
            Lọc
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-primary-600 rounded-full">
                {activeFilterCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={fetchRequests}
            disabled={loading}
            aria-label="Làm mới"
            className="btn-secondary shrink-0 px-3 disabled:opacity-50"
          >
            <ArrowPathIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className={`${showFilters ? 'grid' : 'hidden'} grid-cols-2 gap-3 w-full sm:contents`}>
        <div className="col-span-2 sm:w-52">
          <SelectBox
            label="Loại đơn"
            value={filterType}
            options={[
              { value: '', label: 'Tất cả loại đơn' },
              { value: 'RESIGNATION', label: 'Đơn xin nghỉ việc' },
              { value: 'PROPOSAL', label: 'Đơn đề xuất' },
              { value: 'CONFIRMATION', label: 'Đơn xác nhận' },
              { value: 'COMPLAINT', label: 'Đơn khiếu nại' },
              { value: 'OTHER', label: 'Đơn khác' },
            ]}
            onChange={(v) => { setFilterType(v as GenericRequestType | ''); setCurrentPage(1); }}
          />
        </div>
        <div className="col-span-2 sm:w-52">
          <SelectBox
            label="Trạng thái"
            value={filterStatus}
            options={
              activeTab === 'to-approve'
                ? [
                    { value: 'PENDING_MANAGER', label: 'Chờ Quản lý duyệt' },
                    { value: '', label: 'Tất cả' },
                    { value: 'PENDING_ADMIN', label: 'Đã chuyển HCNS' },
                    { value: 'APPROVED', label: 'Đã duyệt' },
                    { value: 'REJECTED', label: 'Từ chối' },
                  ]
                : [
                    { value: '', label: 'Tất cả trạng thái' },
                    { value: 'DRAFT', label: 'Nháp' },
                    { value: 'PENDING_MANAGER', label: 'Chờ Quản lý duyệt' },
                    { value: 'PENDING_ADMIN', label: 'Chờ HCNS duyệt' },
                    { value: 'APPROVED', label: 'Đã duyệt' },
                    { value: 'REJECTED', label: 'Từ chối' },
                    { value: 'CANCELLED', label: 'Đã huỷ' },
                  ]
            }
            onChange={(v) => { setFilterStatus(v as GenericRequestStatus | ''); setCurrentPage(1); }}
          />
        </div>
        <div className="sm:w-40">
          <SelectBox
            label="Tháng"
            value={filterMonth}
            options={[
              { value: 0, label: 'Tất cả tháng' },
              ...Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Tháng ${i + 1}` })),
            ]}
            onChange={(v) => { setFilterMonth(Number(v)); setCurrentPage(1); }}
          />
        </div>
        {filterMonth > 0 && (
          <div className="sm:w-32">
            <SelectBox
              label="Năm"
              value={filterYear}
              options={Array.from({ length: 5 }, (_, i) => {
                const y = new Date().getFullYear() - i;
                return { value: y, label: String(y) };
              })}
              onChange={(v) => { setFilterYear(Number(v)); setCurrentPage(1); }}
            />
          </div>
        )}
        <div className="relative hidden sm:block">
          <label className="block text-sm font-medium mb-1 text-gray-700">Tìm kiếm</label>
          <div className="relative">
            <input
              type="text"
              value={filterSearch}
              onChange={(e) => { setFilterSearch(e.target.value); setCurrentPage(1); }}
              placeholder="Tiêu đề, lý do, mã đơn..."
              className="input-field pl-9 w-60"
            />
            <svg className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>

        {hasFilter && (
          <button
            onClick={resetFilters}
            className="btn-secondary col-span-2"
          >
            Xoá bộ lọc
          </button>
        )}
        </div>

        <button
          onClick={fetchRequests}
          disabled={loading}
          className="btn-secondary ml-auto hidden sm:flex items-center gap-1.5 disabled:opacity-50"
        >
          <ArrowPathIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* Điện thoại: danh sách thẻ (bảng 7–8 cột phải cuộn ngang ~1000px, khó dùng) */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-100 py-10 text-center text-sm text-gray-500">Đang tải...</div>
        ) : requests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 py-10 px-4 text-center text-sm text-gray-500">
            {activeTab === 'to-approve'
              ? 'Không có đơn nào cần bạn duyệt.'
              : `Chưa có đơn nào${hasFilter ? ' khớp với bộ lọc' : ''}.`}
          </div>
        ) : (
          requests.map((req) => (
            <div key={req.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{req.request_type_display}</p>
                  <p className="text-[11px] text-gray-400 font-mono">{req.request_code || '—'}</p>
                </div>
                <span className={`shrink-0 inline-flex px-2 py-0.5 text-[11px] font-medium rounded-full ${STATUS_COLORS[req.status]}`}>
                  {STATUS_LABELS[req.status]}
                </span>
              </div>
              {activeTab === 'to-approve' ? (
                <p className="mt-1.5 text-[13px] text-gray-700">
                  <span className="font-medium">{req.employee_name}</span>
                  <span className="text-gray-400"> · {req.employee_code}{req.employee_department ? ` · ${req.employee_department}` : ''}</span>
                </p>
              ) : (
                req.title && <p className="mt-1.5 text-[13px] text-gray-600 line-clamp-2">{req.title}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500">
                {req.expected_date && <span>Ngày dự kiến: <b className="font-semibold text-gray-700">{formatDate(req.expected_date)}</b></span>}
                <span>Tạo: {formatDate(req.created_at)}</span>
              </div>
              <div className="mt-3 pt-3 border-t border-gray-100">{renderActions(req)}</div>
            </div>
          ))
        )}
      </div>

      {/* Table (máy tính / tablet) */}
      <div className="hidden md:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto w-full">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {(activeTab === 'to-approve'
                  ? ['Mã đơn', 'Người làm đơn', 'Phòng ban', 'Loại đơn', 'Ngày nghỉ dự kiến', 'Trạng thái', 'Ngày tạo', 'Thao tác']
                  : ['Mã đơn', 'Tiêu đề', 'Loại đơn', 'Ngày nghỉ dự kiến', 'Trạng thái', 'Ngày tạo', 'Thao tác']
                ).map((h) => (
                  <th key={h} className="table-header">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={activeTab === 'to-approve' ? 8 : 7} className="px-6 py-12 text-center text-gray-500">
                    Đang tải...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === 'to-approve' ? 8 : 7} className="px-6 py-12 text-center text-gray-500">
                    {activeTab === 'to-approve'
                      ? 'Không có đơn nào cần bạn duyệt.'
                      : `Chưa có đơn nào${hasFilter ? ' khớp với bộ lọc' : ''}.`}
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req.id} className="hover:bg-gray-50 transition-colors">
                    <td className="table-cell font-mono text-gray-700 whitespace-nowrap">
                      {req.request_code || '—'}
                    </td>
                    {activeTab === 'to-approve' ? (
                      <>
                        <td className="table-cell whitespace-nowrap">
                          <div className="font-medium text-gray-900">{req.employee_name}</div>
                          <div className="text-xs text-gray-500 font-mono">{req.employee_code}</div>
                        </td>
                        <td className="table-cell text-gray-600 whitespace-nowrap">
                          {req.employee_department || '—'}
                        </td>
                      </>
                    ) : (
                      <td className="table-cell text-gray-900 max-w-xs truncate" title={req.title}>
                        {req.title}
                      </td>
                    )}
                    <td className="table-cell text-gray-600 whitespace-nowrap">
                      {req.request_type_display}
                    </td>
                    <td className="table-cell text-gray-600 whitespace-nowrap">
                      {formatDate(req.expected_date)}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <span className={`inline-flex px-2.5 py-0.5 text-xs font-medium rounded-full ${STATUS_COLORS[req.status]}`}>
                        {STATUS_LABELS[req.status]}
                      </span>
                    </td>
                    <td className="table-cell text-gray-600 whitespace-nowrap">
                      {formatDate(req.created_at)}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      {renderActions(req)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
        <Pagination
          currentPage={currentPage}
          totalPages={Math.ceil(totalCount / itemsPerPage) || 1}
          totalItems={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={(page: number) => setCurrentPage(page)}
          onItemsPerPageChange={(size: number) => { setItemsPerPage(size); setCurrentPage(1); }}
        />
      </div>

      <RequestFormDialog
        open={showFormDialog}
        editing={editingRequest}
        onClose={() => setShowFormDialog(false)}
        onSaved={fetchRequests}
      />

      <RequestDetailDialog
        request={detailRequest}
        onClose={() => setDetailRequest(null)}
        onPreviewPdf={(r) => { setDetailRequest(null); setPreviewRequest(r); }}
      />

      {/* PDF preview modal cho đơn nghỉ việc */}
      <PdfPreviewModal
        open={!!previewRequest}
        title={previewRequest ? `Xem trước: ${previewRequest.title}` : 'Xem PDF'}
        loader={previewRequest ? () => genericRequestService.previewPdf(previewRequest.id) : null}
        downloadFilename={previewRequest ? `${previewRequest.request_code || 'don'}.pdf` : 'don.pdf'}
        onClose={() => setPreviewRequest(null)}
      />

      {/* Dialog thông báo đơn đã được duyệt (cho người tạo đơn) */}
      <ApprovedNotificationDialog
        request={approvedNotifyTarget}
        onClose={handleCloseApprovedNotify}
      />

      {/* ConfirmDialog cho submit / cancel / delete */}
      {confirmDialogProps && (
        <ConfirmDialog
          open={!!confirmAction}
          title={confirmDialogProps.title}
          message={confirmDialogProps.message}
          onConfirm={handleConfirmAction}
          onClose={() => { setConfirmAction(null); setConfirmTarget(null); }}
        />
      )}

      {/* Modal Manager duyệt đơn */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">Duyệt đơn</h3>
            </div>
            <div className="px-6 py-4">
              <p className="text-sm text-gray-600 mb-1">
                Bạn sẽ duyệt đơn <span className="font-medium">{approveTarget.title}</span> của{' '}
                <span className="font-medium">{approveTarget.employee_name}</span>.
              </p>
              <p className="text-xs text-gray-500 mb-3">
                Sau khi bạn duyệt, đơn sẽ được chuyển lên Admin để xử lý cuối.
              </p>
              <textarea
                rows={3}
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
                placeholder="Ghi chú (tuỳ chọn)..."
                className="input-field"
              />
            </div>
            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex justify-end gap-2">
              <button
                onClick={() => { setApproveTarget(null); setApprovalNote(''); }}
                disabled={actionLoading}
                className="btn-secondary disabled:opacity-50"
              >
                Huỷ
              </button>
              <button
                onClick={confirmManagerApprove}
                disabled={actionLoading}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                {actionLoading ? 'Đang duyệt...' : 'Xác nhận duyệt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal từ chối đơn */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">Từ chối đơn</h3>
            </div>
            <div className="px-6 py-4">
              <p className="text-sm text-gray-600 mb-3">
                Từ chối đơn <span className="font-medium">{rejectTarget.title}</span> của{' '}
                <span className="font-medium">{rejectTarget.employee_name}</span>.
              </p>
              <textarea
                rows={3}
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
                placeholder="Lý do từ chối (bắt buộc)..."
                className="input-field"
              />
            </div>
            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex justify-end gap-2">
              <button
                onClick={() => { setRejectTarget(null); setApprovalNote(''); }}
                disabled={actionLoading}
                className="btn-secondary disabled:opacity-50"
              >
                Huỷ
              </button>
              <button
                onClick={confirmReject}
                disabled={actionLoading}
                className="btn-danger disabled:opacity-50"
              >
                {actionLoading ? 'Đang xử lý...' : 'Xác nhận từ chối'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyRequests;
