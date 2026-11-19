import React, { useState, useMemo, useEffect } from 'react';
import {
  PhoneCall,
  Calendar,
  Clock,
  CheckCircle,
  AlertTriangle,
  Filter,
  Plus,
  Eye,
  Search,
  MessageSquare,
  X,
  RefreshCw,
  UserPlus,
  CalendarClock,
  StickyNote,
  XCircle,
  Download,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { formatDateDisplay, formatDateTimeDisplay, getTodayWITAString } from '../../utils/dateUtils';
import { VisaClient, FOLLOW_UP_STATUSES, FollowUpCycle, BulkActionResult } from '../../types';
import { AddFollowUpModal } from './AddFollowUpModal';
import { ClientDetailModal } from '../database/ClientDetailModal';
import { exportFollowUpsToExcel } from '../excel/exportExcel';
import {
  BulkSelectionToolbar,
  HeaderSelectCheckbox,
  BulkResultBanner,
} from '../common/BulkSelectionToolbar';

interface ManagedFollowUpRow {
  client: VisaClient;
  cycle: FollowUpCycle | null;
  cycleState: 'ACTIVE' | 'COMPLETED' | 'CLOSED';
  followUpStatus: string;
  firstFollowUpDate: string;
  assignedCsName: string;
  lastContactedAt: string;
  nextFollowUpDate: string;
  clientResponse: string;
  remark: string;
}

type FollowUpBulkModalType =
  | 'CHANGE_STATUS'
  | 'ASSIGN_CS'
  | 'SET_NEXT_DATE'
  | 'ADD_NOTES'
  | 'CLOSE_CYCLES'
  | null;

export const FollowUpManagementView: React.FC = () => {
  const { clients, followUpCycles, followUps, staffUsers, bulkUpdateFollowUp } = useData();
  const { userProfile, isAdmin, hasPermission } = useAuth();

  const [cycleTab, setCycleTab] = useState<'ACTIVE' | 'COMPLETED' | 'CLOSED' | 'ALL'>('ACTIVE');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | 'OVERDUE' | 'TODAY' | 'UPCOMING'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState(false);
  const [targetClient, setTargetClient] = useState<VisaClient | null>(null);

  const [viewingDetailClient, setViewingDetailClient] = useState<VisaClient | null>(null);
  const [selectedHistoryClientId, setSelectedHistoryClientId] = useState<string | null>(null);

  // Multi-select & Bulk Actions state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<FollowUpBulkModalType>(null);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkBanner, setBulkBanner] = useState<{
    title: string;
    result: BulkActionResult | null;
    errorMessage?: string | null;
  } | null>(null);

  // Bulk modal inputs
  const [bulkStatusValue, setBulkStatusValue] = useState<string>('Contacted');
  const [bulkNewStayPermitDate, setBulkNewStayPermitDate] = useState<string>('');
  const [bulkSelectedCsId, setBulkSelectedCsId] = useState<string>('');
  const [bulkCustomCsName, setBulkCustomCsName] = useState<string>('');
  const [bulkNextDateValue, setBulkNextDateValue] = useState<string>('');
  const [bulkCommMethod, setBulkCommMethod] = useState<string>('WhatsApp');
  const [bulkNoteValue, setBulkNoteValue] = useState<string>('');
  const [bulkClosingReason, setBulkClosingReason] = useState<string>('');

  const todayWITA = getTodayWITAString();
  const canFollowUp = isAdmin || hasPermission('canAddFollowUp');
  const canExport = isAdmin || hasPermission('canExportExcel');

  const activeStaffOptions = useMemo(() => {
    const active = staffUsers.filter((u) => u.status !== 'inactive');
    if (
      userProfile &&
      !active.some((u) => u.uid === userProfile.uid || u.userId === userProfile.userId)
    ) {
      return [userProfile, ...active];
    }
    return active;
  }, [staffUsers, userProfile]);

  // Build Follow Up Management rows strictly from moved/active cycles + completed/closed cycles + legacy clients with history
  const managedRows = useMemo<ManagedFollowUpRow[]>(() => {
    const clientMap = new Map<string, VisaClient>();
    clients.forEach((c) => clientMap.set(c.id, c));

    const latestCycleByClient = new Map<string, FollowUpCycle>();
    followUpCycles.forEach((cy) => {
      const existing = latestCycleByClient.get(cy.clientId);
      if (!existing) {
        latestCycleByClient.set(cy.clientId, cy);
      } else {
        // Prefer IN_FOLLOW_UP, otherwise newest updatedAt
        if (cy.cycleStatus === 'IN_FOLLOW_UP' && existing.cycleStatus !== 'IN_FOLLOW_UP') {
          latestCycleByClient.set(cy.clientId, cy);
        } else if (
          existing.cycleStatus === cy.cycleStatus &&
          (cy.updatedAt || '') > (existing.updatedAt || '')
        ) {
          latestCycleByClient.set(cy.clientId, cy);
        }
      }
    });

    const historyClientIds = new Set<string>();
    followUps.forEach((f) => historyClientIds.add(f.clientId));

    const rows: ManagedFollowUpRow[] = [];

    clients.forEach((client) => {
      const cycle = latestCycleByClient.get(client.id) || null;
      const isInFollowUp =
        client.cycleStatus === 'IN_FOLLOW_UP' || cycle?.cycleStatus === 'IN_FOLLOW_UP';
      const isClosed =
        !isInFollowUp && (client.cycleStatus === 'CLOSED' || cycle?.cycleStatus === 'CLOSED');
      const isCompleted =
        !isInFollowUp &&
        !isClosed &&
        (cycle?.cycleStatus === 'COMPLETED' || Boolean(client.renewalCompletedForExpiry));
      const hasLegacyHistory = historyClientIds.has(client.id);

      if (!isInFollowUp && !isClosed && !isCompleted && !hasLegacyHistory) {
        return; // Not yet moved into Follow Up Management
      }

      const cycleState: 'ACTIVE' | 'COMPLETED' | 'CLOSED' = isInFollowUp
        ? 'ACTIVE'
        : isClosed
        ? 'CLOSED'
        : isCompleted
        ? 'COMPLETED'
        : 'ACTIVE';

      rows.push({
        client,
        cycle,
        cycleState,
        followUpStatus:
          cycle?.followUpStatus || client.statusFollowUp || 'Pending Contact',
        firstFollowUpDate:
          cycle?.firstFollowUpDate ||
          client.firstFollowUpDate ||
          (client.movedToFollowUpAt ? client.movedToFollowUpAt.split('T')[0] : '') ||
          client.lastFollowUpDate ||
          '-',
        assignedCsName:
          cycle?.assignedCsName || client.assignedCsName || '-',
        lastContactedAt:
          cycle?.lastContactedAt || client.lastContactedAt || client.lastFollowUpDate || '',
        nextFollowUpDate:
          cycleState === 'ACTIVE'
            ? cycle?.nextFollowUpDate ?? client.nextFollowUpDate ?? ''
            : '',
        clientResponse:
          cycle?.clientResponse || client.clientResponse || '',
        remark:
          cycle?.closingReason || cycle?.remark || client.closingReason || client.remark || '',
      });
    });

    return rows.sort((a, b) => {
      // Sort active first, then by nextFollowUpDate ascending, then updatedAt desc
      if (a.cycleState === 'ACTIVE' && b.cycleState !== 'ACTIVE') return -1;
      if (a.cycleState !== 'ACTIVE' && b.cycleState === 'ACTIVE') return 1;
      if (a.nextFollowUpDate && b.nextFollowUpDate) {
        return a.nextFollowUpDate.localeCompare(b.nextFollowUpDate);
      }
      if (a.nextFollowUpDate) return -1;
      if (b.nextFollowUpDate) return 1;
      return (b.client.updatedAt || '').localeCompare(a.client.updatedAt || '');
    });
  }, [clients, followUpCycles, followUps]);

  // Schedule Reminders categorized from ACTIVE follow-ups
  const activeRows = useMemo(
    () => managedRows.filter((r) => r.cycleState === 'ACTIVE'),
    [managedRows]
  );

  const overdueRows = useMemo(
    () => activeRows.filter((r) => r.nextFollowUpDate && r.nextFollowUpDate < todayWITA),
    [activeRows, todayWITA]
  );

  const dueTodayRows = useMemo(
    () => activeRows.filter((r) => r.nextFollowUpDate && r.nextFollowUpDate === todayWITA),
    [activeRows, todayWITA]
  );

  const upcomingRows = useMemo(
    () => activeRows.filter((r) => r.nextFollowUpDate && r.nextFollowUpDate > todayWITA),
    [activeRows, todayWITA]
  );

  const completedCount = managedRows.filter((r) => r.cycleState === 'COMPLETED').length;
  const closedCount = managedRows.filter((r) => r.cycleState === 'CLOSED').length;

  // Filtered table rows
  const filteredRows = useMemo(() => {
    return managedRows.filter((row) => {
      if (cycleTab !== 'ALL' && row.cycleState !== cycleTab) return false;
      if (statusFilter && row.followUpStatus !== statusFilter) return false;
      if (scheduleFilter === 'OVERDUE' && !(row.nextFollowUpDate && row.nextFollowUpDate < todayWITA)) return false;
      if (scheduleFilter === 'TODAY' && row.nextFollowUpDate !== todayWITA) return false;
      if (scheduleFilter === 'UPCOMING' && !(row.nextFollowUpDate && row.nextFollowUpDate > todayWITA)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const pass = (row.client.noPassport || '').toLowerCase();
        const name = (row.client.namaClient || '').toLowerCase();
        const cs = (row.assignedCsName || '').toLowerCase();
        if (!pass.includes(q) && !name.includes(q) && !cs.includes(q)) return false;
      }
      return true;
    });
  }, [managedRows, cycleTab, statusFilter, scheduleFilter, searchTerm, todayWITA]);

  // Pagination calculation
  const totalRecords = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // Prune stale IDs if clients leave managedRows
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(managedRows.map((r) => r.client.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [managedRows]);

  const selectedRows = useMemo(
    () => managedRows.filter((r) => selectedIds.has(r.client.id)),
    [managedRows, selectedIds]
  );

  const selectedOnPageCount = useMemo(
    () => paginatedRows.filter((r) => selectedIds.has(r.client.id)).length,
    [paginatedRows, selectedIds]
  );

  const selectedInFilteredCount = useMemo(
    () => filteredRows.filter((r) => selectedIds.has(r.client.id)).length,
    [filteredRows, selectedIds]
  );

  const allPageSelected =
    paginatedRows.length > 0 && selectedOnPageCount === paginatedRows.length;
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
        paginatedRows.forEach((r) => next.delete(r.client.id));
      } else {
        paginatedRows.forEach((r) => next.add(r.client.id));
      }
      return next;
    });
  };

  const handleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      paginatedRows.forEach((r) => next.add(r.client.id));
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredRows.forEach((r) => next.add(r.client.id));
      return next;
    });
  };

  const handleKeepOnlyFiltered = () => {
    const filteredSet = new Set(filteredRows.map((r) => r.client.id));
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

  const openBulkFollowUpModal = (type: Exclude<FollowUpBulkModalType, null>) => {
    setBulkNoteValue('');
    setBulkClosingReason('');
    setBulkNewStayPermitDate('');
    if (type === 'CHANGE_STATUS') {
      setBulkStatusValue('Contacted');
    } else if (type === 'ASSIGN_CS') {
      const defaultStaff = activeStaffOptions[0];
      setBulkSelectedCsId(defaultStaff ? defaultStaff.userId || defaultStaff.uid : '');
      setBulkCustomCsName(defaultStaff?.displayName || '');
    } else if (type === 'SET_NEXT_DATE') {
      setBulkNextDateValue(todayWITA);
    } else if (type === 'ADD_NOTES') {
      setBulkCommMethod('WhatsApp');
    }
    setBulkModal(type);
  };

  const handleBulkFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkModal || selectedRows.length === 0) return;

    const targetIds = selectedRows.map((r) => r.client.id);
    const titleMap: Record<Exclude<FollowUpBulkModalType, null>, string> = {
      CHANGE_STATUS: 'Change Follow Up Status',
      ASSIGN_CS: 'Assign CS',
      SET_NEXT_DATE: 'Set Next Follow Up Date',
      ADD_NOTES: 'Add Bulk Notes',
      CLOSE_CYCLES: 'Close Selected',
    };
    const title = titleMap[bulkModal];

    if (bulkModal === 'CHANGE_STATUS' && (bulkStatusValue === 'Not Interested' || bulkStatusValue === 'Closed') && !bulkClosingReason.trim()) {
      alert('Alasan penutupan wajib diisi untuk status Not Interested / Closed.');
      return;
    }
    if (bulkModal === 'ADD_NOTES' && !bulkNoteValue.trim()) {
      alert('Catatan follow-up wajib diisi.');
      return;
    }
    if (bulkModal === 'CLOSE_CYCLES' && !bulkClosingReason.trim()) {
      alert('Alasan penutupan siklus wajib diisi.');
      return;
    }

    let resolvedCsId = '';
    let resolvedCsName = '';
    if (bulkModal === 'ASSIGN_CS') {
      const matched = activeStaffOptions.find(
        (u) => (u.userId || u.uid) === bulkSelectedCsId
      );
      resolvedCsId = matched ? (matched.userId || matched.uid) : '';
      resolvedCsName = (matched ? matched.displayName : bulkCustomCsName).trim();
      if (!resolvedCsName) {
        alert('Pilih atau masukkan nama CS penanggung jawab.');
        return;
      }
    }

    setBulkProcessing(true);
    try {
      const res = await bulkUpdateFollowUp({
        clientIds: targetIds,
        actionType: bulkModal,
        status: bulkModal === 'CHANGE_STATUS' ? bulkStatusValue : undefined,
        newStayPermitDate: bulkModal === 'CHANGE_STATUS' && bulkStatusValue === 'Completed' ? bulkNewStayPermitDate : undefined,
        assignedCsId: bulkModal === 'ASSIGN_CS' ? resolvedCsId : undefined,
        assignedCsName: bulkModal === 'ASSIGN_CS' ? resolvedCsName : undefined,
        nextFollowUpDate: bulkModal === 'SET_NEXT_DATE' ? bulkNextDateValue : undefined,
        communicationMethod: bulkModal === 'ADD_NOTES' ? bulkCommMethod : undefined,
        note: bulkNoteValue.trim() || undefined,
        closingReason:
          bulkModal === 'CLOSE_CYCLES' || (bulkModal === 'CHANGE_STATUS' && (bulkStatusValue === 'Not Interested' || bulkStatusValue === 'Closed'))
            ? bulkClosingReason.trim()
            : undefined,
      });
      applyBulkOutcome(title, res);
      setBulkModal(null);
    } catch (err: any) {
      setBulkBanner({
        title,
        result: null,
        errorMessage: err.message || `Gagal menjalankan ${title}.`,
      });
      setBulkModal(null);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkExportSelected = () => {
    if (selectedRows.length === 0) return;
    exportFollowUpsToExcel(
      selectedRows,
      `Follow_Up_Management_Selected_${todayWITA}.xlsx`
    );
    setBulkBanner({
      title: 'Export Selected',
      result: {
        totalRequested: selectedRows.length,
        succeededCount: selectedRows.length,
        failedCount: 0,
        succeededIds: [],
        succeededLabels: [],
        failures: [],
      },
      errorMessage: null,
    });
  };

  // Follow-up history for selected client
  const clientHistoryRecords = useMemo(() => {
    if (!selectedHistoryClientId) return [];
    return followUps.filter((f) => f.clientId === selectedHistoryClientId);
  }, [followUps, selectedHistoryClientId]);

  const historyClient = clients.find((c) => c.id === selectedHistoryClientId);

  const getStatusBadgeStyle = (st: string) => {
    switch (st) {
      case 'Pending Contact':
        return 'bg-amber-100 text-amber-900 border border-amber-300';
      case 'Contacted':
        return 'bg-blue-100 text-blue-900 border border-blue-200';
      case 'Waiting for Response':
        return 'bg-yellow-100 text-yellow-900 border border-yellow-300';
      case 'Interested in Renewal':
        return 'bg-emerald-100 text-emerald-900 border border-emerald-300';
      case 'Renewal in Progress':
        return 'bg-teal-100 text-teal-900 border border-teal-300';
      case 'Completed':
        return 'bg-emerald-700 text-white';
      case 'Not Interested':
      case 'Closed':
        return 'bg-rose-100 text-rose-800 border border-rose-300';
      default:
        return 'bg-gray-100 text-gray-700 border border-gray-200';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Reminder Categories: Overdue / Due Today / Upcoming + Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Scheduled Follow-Up Queue */}
        <div className="lg:col-span-2 bg-white p-4 rounded-xl border border-[#D6C3A2] shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#133D3D]" />
              <h3 className="font-bold text-sm text-[#133D3D]">
                Jadwal Reminder Follow-up CS (WITA: {todayWITA})
              </h3>
            </div>
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                onClick={() => {
                  setScheduleFilter(scheduleFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-full font-bold transition ${
                  scheduleFilter === 'OVERDUE'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                }`}
              >
                Overdue ({overdueRows.length})
              </button>
              <button
                onClick={() => {
                  setScheduleFilter(scheduleFilter === 'TODAY' ? 'ALL' : 'TODAY');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-full font-bold transition ${
                  scheduleFilter === 'TODAY'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                Due Today ({dueTodayRows.length})
              </button>
              <button
                onClick={() => {
                  setScheduleFilter(scheduleFilter === 'UPCOMING' ? 'ALL' : 'UPCOMING');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-full font-bold transition ${
                  scheduleFilter === 'UPCOMING'
                    ? 'bg-[#133D3D] text-white'
                    : 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
                }`}
              >
                Upcoming ({upcomingRows.length})
              </button>
            </div>
          </div>

          {overdueRows.length === 0 && dueTodayRows.length === 0 && upcomingRows.length === 0 ? (
            <div className="py-8 text-center text-gray-400 text-xs">
              Belum ada jadwal next follow-up yang ditetapkan untuk antrean aktif saat ini.
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-52 overflow-y-auto">
              {[...overdueRows, ...dueTodayRows, ...upcomingRows].slice(0, 8).map((row) => {
                const isOverdue = row.nextFollowUpDate < todayWITA;
                const isToday = row.nextFollowUpDate === todayWITA;
                return (
                  <div
                    key={row.client.id}
                    className="py-2.5 flex items-center justify-between hover:bg-[#FDF7EB]/40 px-2 rounded-lg transition-colors text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isOverdue
                            ? 'bg-rose-600 text-white'
                            : isToday
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-blue-50 text-blue-800 border border-blue-200'
                        }`}
                      >
                        {isOverdue
                          ? `Overdue (${formatDateDisplay(row.nextFollowUpDate)})`
                          : isToday
                          ? 'Due Today'
                          : formatDateDisplay(row.nextFollowUpDate)}
                      </span>
                      <div className="min-w-0">
                        <span className="font-bold text-gray-900 block truncate">{row.client.namaClient}</span>
                        <span className="text-[10px] text-gray-500 font-mono block truncate">
                          {row.client.noPassport} • {row.client.service} • CS: {row.assignedCsName}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setTargetClient(row.client);
                        setIsFollowUpModalOpen(true);
                      }}
                      className="px-2.5 py-1 bg-[#133D3D] text-[#FDF7EB] rounded-md text-[11px] font-semibold hover:bg-[#0d2a2a] transition-colors flex items-center gap-1 shadow-2xs shrink-0"
                    >
                      <PhoneCall className="w-3 h-3" />
                      Hubungi
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Status Breakdown Card */}
        <div className="bg-[#133D3D] text-[#FFFFFF] p-5 rounded-xl shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs text-[#D6C3A2] font-semibold tracking-wider uppercase block">
              Follow-up Pipeline
            </span>
            <div className="text-3xl font-extrabold text-[#FDF7EB] mt-1">{activeRows.length} Aktif</div>
            <p className="text-[11px] text-[#D6C3A2]/80 mt-1">
              Client tetap berada di modul ini sampai Renewal Selesai (Completed) atau Ditutup (Not Interested / Closed).
            </p>
          </div>

          <div className="pt-4 border-t border-[#D6C3A2]/30 grid grid-cols-3 gap-2 text-xs">
            <div className="bg-white/10 p-2 rounded-lg text-center">
              <span className="text-[10px] text-[#D6C3A2] block">Pending</span>
              <span className="text-base font-bold">
                {activeRows.filter((r) => r.followUpStatus === 'Pending Contact').length}
              </span>
            </div>
            <div className="bg-white/10 p-2 rounded-lg text-center">
              <span className="text-[10px] text-[#D6C3A2] block">Completed</span>
              <span className="text-base font-bold">{completedCount}</span>
            </div>
            <div className="bg-white/10 p-2 rounded-lg text-center">
              <span className="text-[10px] text-[#D6C3A2] block">Closed</span>
              <span className="text-base font-bold">{closedCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Cycle Tabs & Filters */}
      <div className="bg-white p-3 rounded-xl border border-[#D6C3A2] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-[#FDF7EB] p-1 rounded-lg border border-[#D6C3A2]/60">
            <button
              onClick={() => {
                setCycleTab('ACTIVE');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                cycleTab === 'ACTIVE' ? 'bg-[#133D3D] text-[#FDF7EB]' : 'text-gray-600 hover:text-[#133D3D]'
              }`}
            >
              Active Follow Up ({activeRows.length})
            </button>
            <button
              onClick={() => {
                setCycleTab('COMPLETED');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                cycleTab === 'COMPLETED' ? 'bg-[#133D3D] text-[#FDF7EB]' : 'text-gray-600 hover:text-[#133D3D]'
              }`}
            >
              Completed ({completedCount})
            </button>
            <button
              onClick={() => {
                setCycleTab('CLOSED');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                cycleTab === 'CLOSED' ? 'bg-[#133D3D] text-[#FDF7EB]' : 'text-gray-600 hover:text-[#133D3D]'
              }`}
            >
              Closed ({closedCount})
            </button>
            <button
              onClick={() => {
                setCycleTab('ALL');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                cycleTab === 'ALL' ? 'bg-[#133D3D] text-[#FDF7EB]' : 'text-gray-600 hover:text-[#133D3D]'
              }`}
            >
              Semua ({managedRows.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari client, passport, atau CS..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 pr-3 py-1.5 border border-[#D6C3A2] rounded-lg text-xs bg-[#FDF7EB]/30 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 font-semibold text-[#133D3D]">
            <Filter className="w-3.5 h-3.5" />
            <span>Status:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#D6C3A2] rounded-md px-2.5 py-1.5 text-xs bg-white text-gray-800 focus:outline-none"
          >
            <option value="">Semua Status</option>
            {FOLLOW_UP_STATUSES.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>

          {canFollowUp && (
            <button
              onClick={() => {
                setTargetClient(null);
                setIsFollowUpModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-[#133D3D] text-[#FDF7EB] rounded-lg text-xs font-semibold hover:bg-[#0d2a2a] transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Catat Follow-up
            </button>
          )}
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
        pageCount={paginatedRows.length}
        filteredCount={filteredRows.length}
        selectedOnPageCount={selectedOnPageCount}
        selectedInFilteredCount={selectedInFilteredCount}
        onSelectPage={handleSelectPage}
        onSelectAllFiltered={handleSelectAllFiltered}
        onKeepOnlyFiltered={handleKeepOnlyFiltered}
        onDeselectAll={handleDeselectAll}
      >
        {canFollowUp && (
          <>
            <button
              type="button"
              onClick={() => openBulkFollowUpModal('CHANGE_STATUS')}
              className="px-2.5 py-1.5 rounded-lg bg-[#D6C3A2] text-[#133D3D] hover:bg-[#c5b08d] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Change Follow Up Status
            </button>
            <button
              type="button"
              onClick={() => openBulkFollowUpModal('ASSIGN_CS')}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#D6C3A2]" />
              Assign CS
            </button>
            <button
              type="button"
              onClick={() => openBulkFollowUpModal('SET_NEXT_DATE')}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5 text-[#D6C3A2]" />
              Set Next Follow Up Date
            </button>
            <button
              type="button"
              onClick={() => openBulkFollowUpModal('ADD_NOTES')}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <StickyNote className="w-3.5 h-3.5 text-[#D6C3A2]" />
              Add Bulk Notes
            </button>
          </>
        )}
        {canExport && (
          <button
            type="button"
            onClick={handleBulkExportSelected}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Selected ({selectedRows.length})
          </button>
        )}
        {canFollowUp && (
          <button
            type="button"
            onClick={() => openBulkFollowUpModal('CLOSE_CYCLES')}
            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ml-auto"
          >
            <XCircle className="w-3.5 h-3.5" />
            Close Selected
          </button>
        )}
      </BulkSelectionToolbar>

      {/* Main Follow-up Table (Section 4 fields) */}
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
                <th className="px-3 py-3 w-10 text-center">No</th>
                <th className="px-3 py-3 font-semibold">Nama Client</th>
                <th className="px-3 py-3 font-semibold">No Passport</th>
                <th className="px-3 py-3">Jenis Visa</th>
                <th className="px-3 py-3">Expired Stay Permit</th>
                <th className="px-3 py-3">Tgl Follow Up Pertama</th>
                <th className="px-3 py-3">CS Bertanggung Jawab</th>
                <th className="px-3 py-3 font-semibold">Status Follow Up</th>
                <th className="px-3 py-3">Terakhir Dihubungi</th>
                <th className="px-3 py-3 font-semibold">Jadwal Berikutnya</th>
                <th className="px-3 py-3 min-w-[140px]">Respons Client</th>
                <th className="px-3 py-3 min-w-[160px]">Remarks / Notes</th>
                <th className="px-3 py-3 text-center sticky right-0 bg-[#133D3D]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-gray-400">
                    <CheckCircle className="w-8 h-8 text-emerald-600/60 mx-auto mb-2" />
                    <p className="font-semibold text-gray-600">
                      Belum ada client pada kategori Follow Up Management ini.
                    </p>
                    <p className="text-[11px] text-gray-400 mt-1">
                      Pindahkan client dari Stay Permit Reminder melalui tombol "Move to Follow Up".
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  const { client } = row;
                  const globalIndex = (currentPage - 1) * pageSize + idx + 1;
                  const isOverdue = row.nextFollowUpDate && row.nextFollowUpDate < todayWITA;
                  const isSelected = selectedIds.has(client.id);
                  return (
                    <tr
                      key={client.id}
                      className={`transition-colors text-gray-800 group ${
                        isSelected ? 'bg-[#FDF7EB] hover:bg-[#FDF7EB]/90' : 'hover:bg-[#FDF7EB]/40'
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
                      <td className="px-3 py-2.5 text-center font-mono text-gray-400">{globalIndex}</td>
                      <td className="px-3 py-2.5 font-bold text-gray-900">{client.namaClient}</td>
                      <td className="px-3 py-2.5 font-mono font-medium text-blue-900 bg-blue-50/50">
                        {client.noPassport}
                      </td>
                      <td className="px-3 py-2.5 text-gray-700 font-medium">{client.service}</td>
                      <td className="px-3 py-2.5 font-semibold text-gray-900">
                        {formatDateDisplay(client.staypermit)}
                      </td>
                      <td className="px-3 py-2.5 text-gray-600">
                        {row.firstFollowUpDate !== '-' ? formatDateDisplay(row.firstFollowUpDate) : '-'}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#133D3D]">{row.assignedCsName}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded-sm text-[10px] font-semibold ${getStatusBadgeStyle(row.followUpStatus)}`}>
                          {row.followUpStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-600">
                        {row.lastContactedAt ? formatDateDisplay(row.lastContactedAt) : '-'}
                      </td>
                      <td className="px-3 py-2.5 font-bold">
                        {row.nextFollowUpDate ? (
                          <span className={`flex items-center gap-1 ${isOverdue ? 'text-rose-700' : 'text-[#133D3D]'}`}>
                            {isOverdue ? <AlertTriangle className="w-3 h-3" /> : <Calendar className="w-3 h-3" />}
                            {formatDateDisplay(row.nextFollowUpDate)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-[180px] truncate text-gray-700" title={row.clientResponse}>
                        {row.clientResponse || '-'}
                      </td>
                      <td className="px-3 py-2.5 max-w-[200px] truncate text-gray-600" title={row.remark}>
                        {row.remark || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center sticky right-0 bg-white group-hover:bg-[#FDF7EB] shadow-xs">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            title="Riwayat Komunikasi"
                            onClick={() => setSelectedHistoryClientId(client.id)}
                            className="p-1.5 text-gray-600 hover:text-[#133D3D] hover:bg-white rounded-md transition-colors"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </button>
                          <button
                            title="Catat / Update Follow-up"
                            onClick={() => {
                              setTargetClient(client);
                              setIsFollowUpModalOpen(true);
                            }}
                            className="px-2.5 py-1 bg-[#133D3D] text-[#FDF7EB] hover:bg-[#0d2a2a] text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1 shadow-2xs"
                          >
                            <PhoneCall className="w-3 h-3" />
                            Update
                          </button>
                          <button
                            title="Detail Client"
                            onClick={() => setViewingDetailClient(client)}
                            className="p-1.5 text-blue-600 hover:text-blue-900 rounded-md transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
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
              {Math.min(currentPage * pageSize, totalRecords)} dari {totalRecords} data follow-up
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

      {/* Bulk Action Modal (Follow Up Management) */}
      {bulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#FDF7EB]">
                {bulkModal === 'CHANGE_STATUS' && `Change Follow Up Status (${selectedRows.length} Client)`}
                {bulkModal === 'ASSIGN_CS' && `Assign CS (${selectedRows.length} Client)`}
                {bulkModal === 'SET_NEXT_DATE' && `Set Next Follow Up Date (${selectedRows.length} Client)`}
                {bulkModal === 'ADD_NOTES' && `Add Bulk Notes (${selectedRows.length} Client)`}
                {bulkModal === 'CLOSE_CYCLES' && `Konfirmasi Close Selected (${selectedRows.length} Client)`}
              </h3>
              <button
                disabled={bulkProcessing}
                onClick={() => setBulkModal(null)}
                className="p-1 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkFollowUpSubmit} className="p-5 space-y-4 text-xs">
              {bulkModal === 'CHANGE_STATUS' && (
                <>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Status Follow Up Baru *
                    </label>
                    <select
                      value={bulkStatusValue}
                      onChange={(e) => setBulkStatusValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2.5 bg-white"
                    >
                      {FOLLOW_UP_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>

                  {bulkStatusValue === 'Completed' && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
                      <label className="block font-bold text-emerald-900">
                        Tanggal Stay Permit Baru (Opsional, berlaku jika semua perpanjangan selesai seragam):
                      </label>
                      <input
                        type="date"
                        value={bulkNewStayPermitDate}
                        onChange={(e) => setBulkNewStayPermitDate(e.target.value)}
                        className="w-full border border-emerald-300 rounded-lg px-3 py-2 bg-white"
                      />
                    </div>
                  )}

                  {(bulkStatusValue === 'Not Interested' || bulkStatusValue === 'Closed') && (
                    <div>
                      <label className="block font-bold text-rose-800 mb-1.5">
                        Alasan Penutupan *
                      </label>
                      <textarea
                        required
                        rows={2}
                        placeholder="Jelaskan alasan client tidak melanjutkan / ditutup..."
                        value={bulkClosingReason}
                        onChange={(e) => setBulkClosingReason(e.target.value)}
                        className="w-full border border-rose-300 rounded-xl p-2.5 bg-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Catatan Tambahan (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Catatan akan ditambahkan sebagai log baru di riwayat follow-up..."
                      value={bulkNoteValue}
                      onChange={(e) => setBulkNoteValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl p-2.5 bg-white"
                    />
                  </div>
                </>
              )}

              {bulkModal === 'ASSIGN_CS' && (
                <>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Pilih Staf / CS Penanggung Jawab *
                    </label>
                    <select
                      value={bulkSelectedCsId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBulkSelectedCsId(val);
                        const found = activeStaffOptions.find((u) => (u.userId || u.uid) === val);
                        if (found) setBulkCustomCsName(found.displayName);
                      }}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2.5 bg-white"
                    >
                      {activeStaffOptions.map((u) => {
                        const idKey = u.userId || u.uid;
                        return (
                          <option key={idKey} value={idKey}>
                            {u.displayName} ({u.role})
                          </option>
                        );
                      })}
                      <option value="">-- Input Nama CS Manual --</option>
                    </select>
                  </div>

                  {!bulkSelectedCsId && (
                    <div>
                      <label className="block font-bold text-[#133D3D] mb-1.5">
                        Nama CS Manual *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Masukkan nama CS..."
                        value={bulkCustomCsName}
                        onChange={(e) => setBulkCustomCsName(e.target.value)}
                        className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2.5 bg-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Catatan Penugasan (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Dialihkan ke shift sore..."
                      value={bulkNoteValue}
                      onChange={(e) => setBulkNoteValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2 bg-white"
                    />
                  </div>
                </>
              )}

              {bulkModal === 'SET_NEXT_DATE' && (
                <>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Jadwal Next Follow Up Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={bulkNextDateValue}
                      onChange={(e) => setBulkNextDateValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Catatan Jadwal (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Jadwalkan follow-up ulang minggu depan..."
                      value={bulkNoteValue}
                      onChange={(e) => setBulkNoteValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2 bg-white"
                    />
                  </div>
                </>
              )}

              {bulkModal === 'ADD_NOTES' && (
                <>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Metode Komunikasi
                    </label>
                    <select
                      value={bulkCommMethod}
                      onChange={(e) => setBulkCommMethod(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl px-3 py-2.5 bg-white"
                    >
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="Email">Email</option>
                      <option value="Telepon">Telepon</option>
                      <option value="Meeting">Meeting</option>
                      <option value="Catatan Massal">Catatan Massal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#133D3D] mb-1.5">
                      Catatan / Remark Baru *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Catatan ini akan ditambahkan sebagai riwayat log baru (tidak menimpa log lama)..."
                      value={bulkNoteValue}
                      onChange={(e) => setBulkNoteValue(e.target.value)}
                      className="w-full border border-[#D6C3A2] rounded-xl p-3 bg-white"
                    />
                  </div>
                </>
              )}

              {bulkModal === 'CLOSE_CYCLES' && (
                <>
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-[11px] leading-relaxed">
                    Siklus follow-up untuk <strong>{selectedRows.length} client</strong> akan ditutup (status <strong>Closed</strong>), dikeluarkan dari antrean aktif, dan tidak muncul kembali di Stay Permit Reminder untuk tanggal expiry yang sama.
                  </div>
                  <div>
                    <label className="block font-bold text-rose-900 mb-1.5">
                      Alasan Penutupan *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Contoh: Client tidak merespons atau tidak jadi perpanjang..."
                      value={bulkClosingReason}
                      onChange={(e) => setBulkClosingReason(e.target.value)}
                      className="w-full border border-rose-300 rounded-xl p-3 bg-white"
                    />
                  </div>
                </>
              )}

              {/* Preview of selected targets */}
              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 max-h-24 overflow-y-auto text-[11px] text-gray-700">
                <strong className="text-[#133D3D]">Target ({selectedRows.length} Client): </strong>
                {selectedRows.slice(0, 6).map((r) => `${r.client.namaClient} (${r.client.noPassport})`).join(', ')}
                {selectedRows.length > 6 && `, dan ${selectedRows.length - 6} lainnya`}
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
                  disabled={bulkProcessing}
                  className={`px-5 py-2 text-white font-bold rounded-xl transition-colors disabled:opacity-50 ${
                    bulkModal === 'CLOSE_CYCLES'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#133D3D] hover:bg-[#0d2a2a]'
                  }`}
                >
                  {bulkProcessing ? 'Memproses...' : `Terapkan (${selectedRows.length} Data)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Append-Only Communication History Modal */}
      {selectedHistoryClientId && historyClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-[#D6C3A2] w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-[#133D3D] text-[#FFFFFF] px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-[#FDF7EB]">
                  Riwayat Komunikasi Follow-up: {historyClient.namaClient}
                </h3>
                <p className="text-xs text-[#D6C3A2]">
                  Passport: {historyClient.noPassport} • Jenis Visa: {historyClient.service} • Expired: {formatDateDisplay(historyClient.staypermit)}
                </p>
              </div>
              <button
                onClick={() => setSelectedHistoryClientId(null)}
                className="p-1.5 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="flex justify-between items-center pb-2 border-b border-gray-100">
                <span className="text-xs font-semibold text-gray-700">
                  Total Log Interaksi Permanen: {clientHistoryRecords.length}
                </span>
                <button
                  onClick={() => {
                    setTargetClient(historyClient);
                    setIsFollowUpModalOpen(true);
                  }}
                  className="px-3 py-1.5 bg-[#133D3D] text-[#FDF7EB] text-xs font-semibold rounded-lg hover:bg-[#0d2a2a] transition-colors flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Catatan Baru
                </button>
              </div>

              {clientHistoryRecords.length === 0 ? (
                <div className="py-12 text-center text-gray-400 text-xs">
                  Belum ada catatan riwayat follow-up untuk client ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {clientHistoryRecords.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 bg-[#FDF7EB]/40 rounded-xl border border-[#D6C3A2]/60 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#133D3D]">{formatDateDisplay(item.followUpDate)}</span>
                          <span className="text-[10px] text-gray-400">({formatDateTimeDisplay(item.createdAt)})</span>
                          <span className="text-gray-400">•</span>
                          <span className="font-semibold text-gray-700">CS: {item.userName}</span>
                          {item.communicationMethod && (
                            <span className="px-2 py-0.5 rounded-full bg-white border border-[#D6C3A2] text-[10px] font-semibold text-[#133D3D]">
                              {item.communicationMethod}
                            </span>
                          )}
                        </div>
                        <span className={`px-2 py-0.5 rounded-sm text-[10px] font-semibold ${getStatusBadgeStyle(item.status)}`}>
                          {item.status}
                        </span>
                      </div>

                      {item.clientResponse && (
                        <div className="text-[11px] bg-blue-50/70 text-blue-950 px-2.5 py-1.5 rounded-lg border border-blue-100 flex items-start gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-700" />
                          <span><strong>Respons Client:</strong> {item.clientResponse}</span>
                        </div>
                      )}

                      <p className="text-gray-800 bg-white p-2.5 rounded-lg border border-gray-100 leading-relaxed">
                        {item.remark}
                      </p>

                      {item.nextFollowUpDate && (
                        <div className="flex items-center gap-1 text-[11px] text-blue-800 pt-0.5 font-medium">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Jadwal Follow-up Berikutnya: {formatDateDisplay(item.nextFollowUpDate)}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Follow-up Modal */}
      <AddFollowUpModal
        isOpen={isFollowUpModalOpen}
        onClose={() => {
          setIsFollowUpModalOpen(false);
          setTargetClient(null);
        }}
        defaultClient={targetClient}
      />

      {/* Client Detail Modal */}
      <ClientDetailModal
        isOpen={!!viewingDetailClient}
        onClose={() => setViewingDetailClient(null)}
        client={viewingDetailClient}
      />
    </div>
  );
};
