import React, { useState, useMemo, useEffect } from 'react';
import {
  Bell,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Filter,
  Eye,
  ArrowRightCircle,
  Info,
  X,
  UserCheck,
  Search,
  Download,
  BellOff,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { formatDateDisplay, getTodayWITAString } from '../../utils/dateUtils';
import { VisaClient, ReminderStage, BulkActionResult } from '../../types';
import { ClientDetailModal } from '../database/ClientDetailModal';
import { exportRemindersToExcel } from '../excel/exportExcel';
import {
  BulkSelectionToolbar,
  HeaderSelectCheckbox,
  BulkResultBanner,
} from '../common/BulkSelectionToolbar';

export const StayPermitReminderView: React.FC = () => {
  const {
    activeReminders,
    reminderSettings,
    visaServices,
    moveToFollowUp,
    bulkMoveToFollowUp,
    bulkDismissReminders,
  } = useData();
  const { userProfile, isAdmin, hasPermission } = useAuth();

  const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'urgent' | 'warning' | 'normal'>('all');
  const [stageFilter, setStageFilter] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [viewingClient, setViewingClient] = useState<VisaClient | null>(null);
  const [confirmMoveClient, setConfirmMoveClient] = useState<VisaClient | null>(null);
  const [movingLoading, setMovingLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Multi-select & Bulk Actions state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<'MOVE' | 'DISMISS' | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkBanner, setBulkBanner] = useState<{
    title: string;
    result: BulkActionResult | null;
    errorMessage?: string | null;
  } | null>(null);

  const todayWITA = getTodayWITAString();
  const canMoveToFollowUp = isAdmin || hasPermission('canAddFollowUp');
  const canDismissReminder = isAdmin || hasPermission('canAddFollowUp') || hasPermission('canEditClient');
  const canExport = isAdmin || hasPermission('canExportExcel');

  const filteredReminders = useMemo(() => {
    return activeReminders.filter((item) => {
      if (urgencyFilter !== 'all' && item.urgency !== urgencyFilter) return false;
      if (stageFilter && item.stage !== stageFilter) return false;
      if (serviceFilter && item.client.service !== serviceFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const name = (item.client.namaClient || '').toLowerCase();
        const passport = (item.client.noPassport || '').toLowerCase();
        if (!name.includes(q) && !passport.includes(q)) return false;
      }
      return true;
    });
  }, [activeReminders, urgencyFilter, stageFilter, serviceFilter, searchTerm]);

  const totalRecords = filteredReminders.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const paginatedReminders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredReminders.slice(start, start + pageSize);
  }, [filteredReminders, currentPage, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // Prune IDs that are no longer in activeReminders
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(activeReminders.map((r) => r.client.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [activeReminders]);

  const selectedItems = useMemo(
    () => activeReminders.filter((r) => selectedIds.has(r.client.id)),
    [activeReminders, selectedIds]
  );

  const selectedOnPageCount = useMemo(
    () => paginatedReminders.filter((r) => selectedIds.has(r.client.id)).length,
    [paginatedReminders, selectedIds]
  );

  const selectedInFilteredCount = useMemo(
    () => filteredReminders.filter((r) => selectedIds.has(r.client.id)).length,
    [filteredReminders, selectedIds]
  );

  const allPageSelected =
    paginatedReminders.length > 0 && selectedOnPageCount === paginatedReminders.length;
  const somePageSelected = selectedOnPageCount > 0 && !allPageSelected;

  const toggleRowSelection = (clientId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(clientId)) next.delete(clientId);
      else next.add(clientId);
      return next;
    });
  };

  const handleTogglePage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        paginatedReminders.forEach((r) => next.delete(r.client.id));
      } else {
        paginatedReminders.forEach((r) => next.add(r.client.id));
      }
      return next;
    });
  };

  const handleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      paginatedReminders.forEach((r) => next.add(r.client.id));
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredReminders.forEach((r) => next.add(r.client.id));
      return next;
    });
  };

  const handleKeepOnlyFiltered = () => {
    const filteredSet = new Set(filteredReminders.map((r) => r.client.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (filteredSet.has(id)) next.add(id);
      });
      return next;
    });
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const applyBulkOutcome = (title: string, result: BulkActionResult) => {
    setBulkBanner({ title, result, errorMessage: null });
    if (result.succeededIds.length > 0) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        result.succeededIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  const handleBulkMoveConfirm = async () => {
    setBulkProcessing(true);
    try {
      const ids = selectedItems.map((i) => i.client.id);
      const res = await bulkMoveToFollowUp(ids);
      applyBulkOutcome('Move Selected to Follow Up', res);
      setBulkModal(null);
    } catch (err: any) {
      setBulkBanner({
        title: 'Move Selected to Follow Up',
        result: null,
        errorMessage: err.message || 'Gagal memindahkan client secara massal.',
      });
      setBulkModal(null);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkDismissConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dismissReason.trim()) {
      alert('Alasan dismiss reminder wajib diisi.');
      return;
    }
    setBulkProcessing(true);
    try {
      const ids = selectedItems.map((i) => i.client.id);
      const res = await bulkDismissReminders(ids, dismissReason.trim());
      applyBulkOutcome('Dismiss Selected', res);
      setDismissReason('');
      setBulkModal(null);
    } catch (err: any) {
      setBulkBanner({
        title: 'Dismiss Selected',
        result: null,
        errorMessage: err.message || 'Gagal menonaktifkan (dismiss) reminder secara massal.',
      });
      setBulkModal(null);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkExportSelected = () => {
    if (selectedItems.length === 0) return;
    exportRemindersToExcel(
      selectedItems,
      `Stay_Permit_Reminder_Selected_${todayWITA}.xlsx`
    );
    setBulkBanner({
      title: 'Export Selected',
      result: {
        totalRequested: selectedItems.length,
        succeededCount: selectedItems.length,
        failedCount: 0,
        succeededIds: [],
        succeededLabels: [],
        failures: [],
      },
      errorMessage: null,
    });
  };

  const urgentCount = activeReminders.filter((r) => r.urgency === 'urgent').length;
  const warningCount = activeReminders.filter((r) => r.urgency === 'warning').length;
  const normalCount = activeReminders.filter((r) => r.urgency === 'normal').length;
  const expiredCount = activeReminders.filter((r) => r.stage === 'Expired').length;

  const handleConfirmMove = async () => {
    if (!confirmMoveClient) return;
    setMovingLoading(true);
    try {
      const targetName = confirmMoveClient.namaClient;
      await moveToFollowUp(confirmMoveClient.id);
      setConfirmMoveClient(null);
      setNotification({
        type: 'success',
        message: `Client "${targetName}" berhasil dipindahkan ke Follow Up Management dengan status awal "Pending Contact".`,
      });
      setTimeout(() => setNotification(null), 6000);
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.message || 'Gagal memindahkan client ke Follow Up Management.',
      });
    } finally {
      setMovingLoading(false);
    }
  };

  const getStageBadgeClass = (stage: ReminderStage) => {
    switch (stage) {
      case 'Expired':
        return 'bg-rose-700 text-white border border-rose-800';
      case 'H-7':
        return 'bg-rose-100 text-rose-800 border border-rose-300';
      case 'H-14':
        return 'bg-orange-100 text-orange-800 border border-orange-300';
      case 'H-30':
        return 'bg-amber-100 text-amber-800 border border-amber-300';
      case 'H-60':
        return 'bg-blue-100 text-blue-800 border border-blue-300';
      case 'H-80':
      default:
        return 'bg-emerald-100 text-emerald-800 border border-emerald-300';
    }
  };

  const getPriorityBadgeClass = (priority: string) => {
    switch (priority) {
      case 'Critical':
        return 'bg-rose-600 text-white';
      case 'High':
        return 'bg-orange-500 text-white';
      case 'Medium':
        return 'bg-amber-500 text-white';
      default:
        return 'bg-emerald-700 text-white';
    }
  };

  return (
    <div className="space-y-5">
      {/* Notification Toast Banner */}
      {notification && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 shadow-xs ${
            notification.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="p-1 rounded-lg hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {/* Total Active Reminder */}
        <div className="bg-white p-4 rounded-xl border border-[#D6C3A2] shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase text-gray-500 tracking-wider">
              Total Reminder Aktif
            </span>
            <div className="text-2xl font-bold text-[#133D3D] mt-1">{activeReminders.length}</div>
            <span className="text-[10px] text-gray-400">
              {expiredCount > 0 ? `${expiredCount} sudah expired` : 'Belum dipindahkan ke Follow Up'}
            </span>
          </div>
          <div className="p-3 bg-[#FDF7EB] text-[#133D3D] rounded-xl border border-[#D6C3A2]">
            <Bell className="w-5 h-5" />
          </div>
        </div>

        {/* Critical / Urgent (Expired & H-14/H-7) */}
        <div
          onClick={() => {
            setUrgencyFilter(urgencyFilter === 'urgent' ? 'all' : 'urgent');
            setCurrentPage(1);
          }}
          className={`p-4 rounded-xl border shadow-xs cursor-pointer transition-all ${
            urgencyFilter === 'urgent'
              ? 'bg-rose-100 border-rose-400 ring-2 ring-rose-400'
              : 'bg-white border-rose-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase text-rose-700 tracking-wider">
                Critical / High (&le; 14 Hari)
              </span>
              <div className="text-2xl font-bold text-rose-900 mt-1">{urgentCount}</div>
              <span className="text-[10px] text-rose-600">H-7, H-14, &amp; Expired</span>
            </div>
            <div className="p-3 bg-rose-50 text-rose-700 rounded-xl border border-rose-200">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Warning (15-30 Days) */}
        <div
          onClick={() => {
            setUrgencyFilter(urgencyFilter === 'warning' ? 'all' : 'warning');
            setCurrentPage(1);
          }}
          className={`p-4 rounded-xl border shadow-xs cursor-pointer transition-all ${
            urgencyFilter === 'warning'
              ? 'bg-amber-100 border-amber-400 ring-2 ring-amber-400'
              : 'bg-white border-amber-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase text-amber-700 tracking-wider">
                Medium (15 - 30 Hari)
              </span>
              <div className="text-2xl font-bold text-amber-900 mt-1">{warningCount}</div>
              <span className="text-[10px] text-amber-600">Tahap H-30</span>
            </div>
            <div className="p-3 bg-amber-50 text-amber-700 rounded-xl border border-amber-200">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Normal (>30 Days) */}
        <div
          onClick={() => {
            setUrgencyFilter(urgencyFilter === 'normal' ? 'all' : 'normal');
            setCurrentPage(1);
          }}
          className={`p-4 rounded-xl border shadow-xs cursor-pointer transition-all ${
            urgencyFilter === 'normal'
              ? 'bg-emerald-100 border-emerald-400 ring-2 ring-emerald-400'
              : 'bg-white border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase text-emerald-700 tracking-wider">
                Low (&gt; 30 Hari)
              </span>
              <div className="text-2xl font-bold text-emerald-900 mt-1">{normalCount}</div>
              <span className="text-[10px] text-emerald-600">Tahap H-60 &amp; H-80</span>
            </div>
            <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Logic & Timezone Explanation Card */}
      <div className="bg-[#FDF7EB] p-4 rounded-xl border border-[#D6C3A2] text-xs text-[#133D3D] flex items-start gap-3">
        <Info className="w-5 h-5 shrink-0 mt-0.5 text-[#133D3D]" />
        <div className="space-y-1">
          <div className="font-semibold text-sm">
            Alur Stay Permit Reminder Bali Ease (WITA - Asia/Makassar)
          </div>
          <p className="text-gray-700 leading-relaxed">
            Hari ini (WITA): <span className="font-mono font-bold text-gray-900">{todayWITA}</span>.
            Daftar ini menampilkan client dari Visa Database yang masuk periode pengingat (tahap{' '}
            <strong>H-80, H-60, H-30, H-14, H-7, Expired</strong>) dan belum dipindahkan ke Follow Up Management.
            Klik <strong>Move to Follow Up</strong> untuk memindahkan client ke antrean follow-up CS dengan status{' '}
            <strong>Pending Contact</strong>.
          </p>
        </div>
      </div>

      {/* Filter Row */}
      <div className="bg-white p-3 rounded-xl border border-[#D6C3A2] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nama / passport..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 pr-3 py-1.5 border border-[#D6C3A2] rounded-lg text-xs bg-[#FDF7EB]/30 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
            />
          </div>

          <div className="flex items-center gap-1.5 font-semibold text-[#133D3D] ml-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Stage:</span>
          </div>

          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#D6C3A2] rounded-md px-2 py-1 text-xs bg-white text-gray-800 focus:outline-none"
          >
            <option value="">Semua Tahap</option>
            <option value="Expired">Expired (&le; 0 Hari)</option>
            <option value="H-7">H-7 (1 - 7 Hari)</option>
            <option value="H-14">H-14 (8 - 14 Hari)</option>
            <option value="H-30">H-30 (15 - 30 Hari)</option>
            <option value="H-60">H-60 (31 - 60 Hari)</option>
            <option value="H-80">H-80 (&gt; 60 Hari)</option>
          </select>
        </div>

        {/* Filter by Service */}
        <div className="flex items-center gap-2">
          <span className="text-gray-500">Visa Type:</span>
          <select
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#D6C3A2] rounded-md px-2 py-1 text-xs bg-white text-gray-800 focus:outline-none"
          >
            <option value="">Semua Service</option>
            {visaServices.length > 0
              ? visaServices.map((s) => (
                  <option key={s.id} value={s.serviceName}>{s.serviceName}</option>
                ))
              : reminderSettings.map((s) => (
                  <option key={s.id} value={s.service}>{s.service}</option>
                ))}
          </select>
        </div>
      </div>

      {/* Bulk Result Banner */}
      {bulkBanner && (
        <BulkResultBanner
          actionTitle={bulkBanner.title}
          result={bulkBanner.result}
          errorMessage={bulkBanner.errorMessage}
          onDismiss={() => setBulkBanner(null)}
        />
      )}

      {/* Multi-Select & Bulk Action Toolbar */}
      <BulkSelectionToolbar
        selectedCount={selectedIds.size}
        pageCount={paginatedReminders.length}
        filteredCount={filteredReminders.length}
        selectedOnPageCount={selectedOnPageCount}
        selectedInFilteredCount={selectedInFilteredCount}
        onSelectPage={handleSelectPage}
        onSelectAllFiltered={handleSelectAllFiltered}
        onKeepOnlyFiltered={handleKeepOnlyFiltered}
        onDeselectAll={handleDeselectAll}
      >
        {canMoveToFollowUp && (
          <button
            type="button"
            onClick={() => setBulkModal('MOVE')}
            className="px-3 py-1.5 rounded-lg bg-[#D6C3A2] text-[#133D3D] hover:bg-[#c5b08d] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowRightCircle className="w-3.5 h-3.5" />
            Move Selected to Follow Up ({selectedItems.length})
          </button>
        )}
        {canDismissReminder && (
          <button
            type="button"
            onClick={() => {
              setDismissReason('');
              setBulkModal('DISMISS');
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-300/40 text-amber-100 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <BellOff className="w-3.5 h-3.5" />
            Dismiss Selected
          </button>
        )}
        {canExport && (
          <button
            type="button"
            onClick={handleBulkExportSelected}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Selected ({selectedItems.length})
          </button>
        )}
      </BulkSelectionToolbar>

      {/* Reminder Table */}
      <div className="bg-white rounded-xl border border-[#D6C3A2] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-[#133D3D] text-[#FFFFFF] font-medium">
              <tr>
                <th className="px-3 py-3 w-10 text-center">
                  <HeaderSelectCheckbox
                    allPageSelected={allPageSelected}
                    somePageSelected={somePageSelected}
                    onTogglePage={handleTogglePage}
                  />
                </th>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-3 py-3 font-semibold">Client Name</th>
                <th className="px-3 py-3 font-semibold">Passport No</th>
                <th className="px-3 py-3">Visa Type</th>
                <th className="px-3 py-3 font-semibold">Stay Permit Expiry</th>
                <th className="px-3 py-3 font-bold">Remaining Days</th>
                <th className="px-3 py-3 font-semibold">Reminder Stage</th>
                <th className="px-3 py-3 font-semibold">Priority</th>
                <th className="px-3 py-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {paginatedReminders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-gray-500">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2 opacity-80" />
                    <p className="font-semibold text-gray-700">Tidak ada Stay Permit yang memerlukan reminder.</p>
                    <p className="text-[11px] text-gray-400 mt-1">
                      Semua client yang memenuhi syarat sudah ditindaklanjuti atau masih berada di luar periode reminder.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedReminders.map((item, index) => {
                  const { client, remainingDays, stage, priority, thresholdDays } = item;
                  const globalIndex = (currentPage - 1) * pageSize + index + 1;
                  const isSelected = selectedIds.has(client.id);
                  return (
                    <tr
                      key={client.id}
                      className={`transition-colors text-gray-800 ${
                        isSelected ? 'bg-[#FDF7EB] hover:bg-[#FDF7EB]/90' : 'hover:bg-[#FDF7EB]/50'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRowSelection(client.id)}
                          aria-label={`Pilih ${client.namaClient}`}
                          className="w-4 h-4 rounded border-[#D6C3A2] text-[#133D3D] focus:ring-[#133D3D] cursor-pointer accent-[#133D3D]"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-gray-400 font-semibold">
                        {globalIndex}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-gray-900">{client.namaClient}</td>
                      <td className="px-3 py-2.5 font-mono font-medium text-blue-900 bg-blue-50/50">
                        {client.noPassport}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#133D3D]">{client.service}</td>
                      <td className="px-3 py-2.5 font-bold text-gray-900">
                        {formatDateDisplay(client.staypermit)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold tracking-wide ${
                              remainingDays <= 0
                                ? 'bg-rose-700 text-white'
                                : remainingDays <= 7
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : remainingDays <= 30
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            }`}
                          >
                            {remainingDays < 0
                              ? `Lewat ${Math.abs(remainingDays)} Hari`
                              : remainingDays === 0
                              ? 'Expired Hari Ini'
                              : `${remainingDays} Hari Lagi`}
                          </span>
                          <span className="text-[10px] text-gray-400">(Rule H-{thresholdDays})</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2.5 py-0.5 rounded-sm text-[10px] font-bold ${getStageBadgeClass(stage)}`}>
                          {stage}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getPriorityBadgeClass(priority)}`}>
                          {priority}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => setViewingClient(client)}
                            className="px-2.5 py-1 bg-white border border-[#133D3D] text-[#133D3D] hover:bg-[#FDF7EB] text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1 shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detail
                          </button>
                          {canMoveToFollowUp && (
                            <button
                              onClick={() => setConfirmMoveClient(client)}
                              className="px-2.5 py-1 bg-[#133D3D] text-[#FDF7EB] hover:bg-[#0d2a2a] text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5 text-[#D6C3A2]" />
                              Move to Follow Up
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-3 bg-[#FDF7EB]/40 border-t border-[#D6C3A2]/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-600">
          <div className="flex items-center gap-2">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1 text-xs text-gray-800 focus:outline-none"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-gray-400">|</span>
            <span>
              Menampilkan {totalRecords === 0 ? 0 : (currentPage - 1) * pageSize + 1} -{' '}
              {Math.min(currentPage * pageSize, totalRecords)} dari {totalRecords} reminder
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-[#D6C3A2] rounded-md bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 font-medium">
              Halaman {currentPage} dari {totalPages}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-[#D6C3A2] rounded-md bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog: Move to Follow Up */}
      {confirmMoveClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#133D3D] text-[#FFFFFF] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ArrowRightCircle className="w-5 h-5 text-[#D6C3A2]" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">Konfirmasi Move to Follow Up</h3>
              </div>
              <button
                disabled={movingLoading}
                onClick={() => setConfirmMoveClient(null)}
                className="p-1 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-gray-700 leading-relaxed">
                Anda akan memindahkan client berikut dari <strong>Stay Permit Reminder</strong> ke{' '}
                <strong>Follow Up Management</strong>:
              </p>

              <div className="p-3.5 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-gray-500">Nama Client:</span>
                  <span className="font-bold text-[#133D3D]">{confirmMoveClient.namaClient}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">No Passport:</span>
                  <span className="font-mono font-bold text-blue-900">{confirmMoveClient.noPassport}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Jenis Visa:</span>
                  <span className="font-semibold text-gray-800">{confirmMoveClient.service}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Expired Stay Permit:</span>
                  <span className="font-bold text-rose-700">{formatDateDisplay(confirmMoveClient.staypermit)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-[#D6C3A2]/40">
                  <span className="text-gray-500">Status Awal:</span>
                  <span className="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-900 font-bold text-[10px]">
                    Pending Contact
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">CS Bertanggung Jawab:</span>
                  <span className="font-semibold text-[#133D3D] flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5" />
                    {userProfile?.displayName || 'Staff'}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-gray-500">
                Setelah dipindahkan, client langsung hilang dari daftar Stay Permit Reminder dan siap dikelola di
                modul Follow Up Management.
              </p>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={movingLoading}
                  onClick={() => setConfirmMoveClient(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={movingLoading}
                  onClick={handleConfirmMove}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] text-xs font-bold rounded-xl hover:bg-[#0d2a2a] transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  <ArrowRightCircle className="w-4 h-4 text-[#D6C3A2]" />
                  <span>{movingLoading ? 'Memindahkan...' : 'Ya, Move to Follow Up'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Modal: Move Selected to Follow Up */}
      {bulkModal === 'MOVE' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ArrowRightCircle className="w-5 h-5 text-[#D6C3A2]" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">
                  Move Selected to Follow Up ({selectedItems.length} Client)
                </h3>
              </div>
              <button
                disabled={bulkProcessing}
                onClick={() => setBulkModal(null)}
                className="p-1 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-gray-700 leading-relaxed">
                Anda akan memindahkan <strong>{selectedItems.length} client</strong> dari{' '}
                <strong>Stay Permit Reminder</strong> ke <strong>Follow Up Management</strong> dengan status awal{' '}
                <span className="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-900 font-bold text-[10px]">
                  Pending Contact
                </span>{' '}
                dan PIC <strong>{userProfile?.displayName || 'Staff'}</strong>.
              </p>

              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 max-h-36 overflow-y-auto space-y-1 text-[11px]">
                {selectedItems.slice(0, 8).map((item) => (
                  <div key={item.client.id} className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#133D3D] truncate">
                      {item.client.namaClient} ({item.client.noPassport})
                    </span>
                    <span className="text-gray-600 shrink-0">
                      {item.stage} • {formatDateDisplay(item.client.staypermit)}
                    </span>
                  </div>
                ))}
                {selectedItems.length > 8 && (
                  <div className="text-gray-500 pt-1">
                    ...dan {selectedItems.length - 8} client lainnya.
                  </div>
                )}
              </div>

              <p className="text-[11px] text-gray-500">
                Client yang sudah dipindahkan langsung keluar dari daftar reminder aktif dan tidak akan duplikat di Follow Up Management.
              </p>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => setBulkModal(null)}
                  className="px-4 py-2 font-semibold text-gray-600 hover:text-gray-900"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={handleBulkMoveConfirm}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] font-bold rounded-xl hover:bg-[#0d2a2a] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <ArrowRightCircle className="w-4 h-4 text-[#D6C3A2]" />
                  <span>{bulkProcessing ? 'Memindahkan...' : `Pindahkan ${selectedItems.length} Client`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Modal: Dismiss Selected */}
      {bulkModal === 'DISMISS' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-amber-300 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BellOff className="w-5 h-5 text-amber-300" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">
                  Dismiss Selected Reminders ({selectedItems.length} Client)
                </h3>
              </div>
              <button
                disabled={bulkProcessing}
                onClick={() => setBulkModal(null)}
                className="p-1 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkDismissConfirm} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-950 text-[11px] leading-relaxed">
                Reminder untuk <strong>{selectedItems.length} client</strong> ini akan disembunyikan untuk tanggal expiry saat ini dan tidak akan muncul otomatis kembali (kecuali tanggal Stay Permit berubah atau dilakukan Reset Reminder oleh Super Admin). Data client di Visa Database tetap aman.
              </div>

              <div>
                <label className="block font-bold text-[#133D3D] mb-1.5">
                  Alasan Dismiss Reminder *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Contoh: Client sudah meninggalkan Indonesia / tidak memperpanjang visa..."
                  value={dismissReason}
                  onChange={(e) => setDismissReason(e.target.value)}
                  className="w-full border border-[#D6C3A2] rounded-xl p-3 bg-white focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
                />
              </div>

              <div className="p-2.5 bg-gray-50 rounded-lg border border-gray-200 max-h-24 overflow-y-auto text-[11px] text-gray-700">
                {selectedItems.slice(0, 6).map((i) => `${i.client.namaClient} (${i.client.noPassport})`).join(', ')}
                {selectedItems.length > 6 && `, dan ${selectedItems.length - 6} lainnya`}
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => setBulkModal(null)}
                  className="px-4 py-2 font-semibold text-gray-600 hover:text-gray-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={bulkProcessing || !dismissReason.trim()}
                  className="px-5 py-2 bg-amber-600 text-white font-bold rounded-xl hover:bg-amber-700 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <BellOff className="w-4 h-4" />
                  <span>{bulkProcessing ? 'Menyimpan...' : `Dismiss ${selectedItems.length} Reminder`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Detail Modal */}
      <ClientDetailModal
        isOpen={!!viewingClient}
        onClose={() => setViewingClient(null)}
        client={viewingClient}
      />
    </div>
  );
};
