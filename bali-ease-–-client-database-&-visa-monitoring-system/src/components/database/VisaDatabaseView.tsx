import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  Plus,
  FileSpreadsheet,
  Download,
  Eye,
  Edit2,
  Trash2,
  PhoneCall,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  X,
  Edit3,
  RefreshCw,
  Building2,
  Users,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { VisaClient, FOLLOW_UP_STATUSES, BulkActionResult } from '../../types';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { formatDateDisplay, getTodayWITAString } from '../../utils/dateUtils';
import { ClientModal } from './ClientModal';
import { ClientDetailModal } from './ClientDetailModal';
import { ImportExcelModal } from '../excel/ImportExcelModal';
import { exportClientsToExcel } from '../excel/exportExcel';
import { AddFollowUpModal } from '../followup/AddFollowUpModal';
import {
  BulkSelectionToolbar,
  HeaderSelectCheckbox,
  BulkResultBanner,
} from '../common/BulkSelectionToolbar';

type VisaBulkModalType = 'EDIT' | 'STATUS' | 'SPONSOR' | 'REKANAN' | 'DELETE' | null;

export const VisaDatabaseView: React.FC = () => {
  const {
    clients,
    followUpCycles,
    deleteClient,
    bulkUpdateClients,
    bulkDeleteClients,
    getMasterOptions,
    getReminderInfo,
    loading,
  } = useData();
  const { isAdmin, hasPermission } = useAuth();

  // Search exclusively by Passport Number
  const [passportSearch, setPassportSearch] = useState<string>('');

  // Dropdown filters
  const [filterRekanan, setFilterRekanan] = useState<string>('');
  const [filterImigrasi, setFilterImigrasi] = useState<string>('');
  const [filterService, setFilterService] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterFollowUp, setFilterFollowUp] = useState<string>('');

  // Sorting
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Modals
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<VisaClient | null>(null);

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [viewingClient, setViewingClient] = useState<VisaClient | null>(null);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState(false);
  const [followUpTargetClient, setFollowUpTargetClient] = useState<VisaClient | null>(null);

  // Delete Confirmation Dialog state
  const [clientToDelete, setClientToDelete] = useState<VisaClient | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Multi-select & Bulk Actions state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<VisaBulkModalType>(null);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkBanner, setBulkBanner] = useState<{
    title: string;
    result: BulkActionResult | null;
    errorMessage?: string | null;
  } | null>(null);

  // Bulk Edit Selected field toggles & values (only toggled fields will be modified)
  const [bulkEditEnabled, setBulkEditEnabled] = useState<{
    rekanan: boolean;
    imigrasi: boolean;
    service: boolean;
    status: boolean;
    staypermit: boolean;
    sponsor: boolean;
    statusFollowUp: boolean;
    remark: boolean;
  }>({
    rekanan: false,
    imigrasi: false,
    service: false,
    status: false,
    staypermit: false,
    sponsor: false,
    statusFollowUp: false,
    remark: false,
  });
  const [bulkEditValues, setBulkEditValues] = useState({
    rekanan: '',
    imigrasi: '',
    service: '',
    status: '',
    staypermit: '',
    sponsor: '',
    statusFollowUp: '',
    remark: '',
  });
  const [bulkEditConfirmed, setBulkEditConfirmed] = useState(false);

  // Quick bulk action values
  const [quickStatusValue, setQuickStatusValue] = useState('');
  const [quickSponsorValue, setQuickSponsorValue] = useState('');
  const [quickRekananValue, setQuickRekananValue] = useState('');

  // Permissions for Bulk Actions
  const canBulkEdit = isAdmin || hasPermission('canEditClient');
  const canBulkEditService = canBulkEdit && (isAdmin || hasPermission('canEditService'));
  const canBulkEditStatus = canBulkEdit && (isAdmin || hasPermission('canEditVisaStatus'));
  const canBulkEditSponsor = canBulkEdit && (isAdmin || hasPermission('canEditSponsor'));
  const canBulkEditExpiry = canBulkEdit && (isAdmin || hasPermission('canEditExpiryDate'));
  const canBulkDelete = isAdmin || hasPermission('canDeleteClient');
  const canBulkExport = isAdmin || hasPermission('canExportExcel');

  // Master options for filter dropdowns
  const rekananOptions = getMasterOptions('rekanan');
  const imigrasiOptions = getMasterOptions('imigrasi');
  const serviceOptions = getMasterOptions('service');
  const statusOptions = getMasterOptions('status');
  const followUpOptions = Array.from(
    new Set([...FOLLOW_UP_STATUSES, ...getMasterOptions('statusFollowUp')])
  );

  // Filter & Search Logic
  const filteredClients = useMemo(() => {
    return clients
      .filter((client) => {
        // Passport or Phone search
        if (passportSearch.trim()) {
          const queryClean = passportSearch.trim().toLowerCase();
          const passportClean = (client.noPassport || '').toLowerCase();
          const phoneClean = (client.clientPhone || '').toLowerCase();
          if (!passportClean.includes(queryClean) && !phoneClean.includes(queryClean)) {
            return false;
          }
        }

        // Dropdown filters
        if (filterRekanan && client.rekanan !== filterRekanan) return false;
        if (filterImigrasi && client.imigrasi !== filterImigrasi) return false;
        if (filterService && client.service !== filterService) return false;
        if (filterStatus && client.status !== filterStatus) return false;
        if (filterFollowUp && client.statusFollowUp !== filterFollowUp) return false;

        return true;
      })
      .sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (sortOrder === 'asc') {
          return dateA.localeCompare(dateB);
        }
        return dateB.localeCompare(dateA);
      });
  }, [
    clients,
    passportSearch,
    filterRekanan,
    filterImigrasi,
    filterService,
    filterStatus,
    filterFollowUp,
    sortOrder,
  ]);

  // Pagination calculation
  const totalRecords = filteredClients.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredClients.slice(start, start + pageSize);
  }, [filteredClients, currentPage, pageSize]);

  // Clamp page if filtered length shrinks
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // Prune stale IDs if clients are removed externally
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(clients.map((c) => c.id));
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
  }, [clients]);

  // Selection Metrics
  const selectedClients = useMemo(
    () => clients.filter((c) => selectedIds.has(c.id)),
    [clients, selectedIds]
  );

  const selectedOnPageCount = useMemo(
    () => paginatedClients.filter((c) => selectedIds.has(c.id)).length,
    [paginatedClients, selectedIds]
  );

  const selectedInFilteredCount = useMemo(
    () => filteredClients.filter((c) => selectedIds.has(c.id)).length,
    [filteredClients, selectedIds]
  );

  const allPageSelected =
    paginatedClients.length > 0 && selectedOnPageCount === paginatedClients.length;
  const somePageSelected = selectedOnPageCount > 0 && !allPageSelected;

  // Selection Handlers
  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleTogglePage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        paginatedClients.forEach((c) => next.delete(c.id));
      } else {
        paginatedClients.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const handleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      paginatedClients.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredClients.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const handleKeepOnlyFiltered = () => {
    const filteredSet = new Set(filteredClients.map((c) => c.id));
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

  // Delete Impact Check for Selected Clients
  const deleteImpactSummary = useMemo(() => {
    if (bulkModal !== 'DELETE') return { reminders: 0, activeFollowUps: 0 };
    let reminders = 0;
    let activeFollowUps = 0;
    selectedClients.forEach((c) => {
      if (getReminderInfo(c)) reminders++;
      const hasActive =
        c.cycleStatus === 'IN_FOLLOW_UP' ||
        followUpCycles.some((cy) => cy.clientId === c.id && cy.cycleStatus === 'IN_FOLLOW_UP');
      if (hasActive) activeFollowUps++;
    });
    return { reminders, activeFollowUps };
  }, [bulkModal, selectedClients, getReminderInfo, followUpCycles]);

  // Open Modal Initializers
  const openBulkEditModal = () => {
    setBulkEditEnabled({
      rekanan: false,
      imigrasi: false,
      service: false,
      status: false,
      staypermit: false,
      sponsor: false,
      statusFollowUp: false,
      remark: false,
    });
    setBulkEditValues({
      rekanan: rekananOptions[0] || '',
      imigrasi: imigrasiOptions[0] || '',
      service: serviceOptions[0] || '',
      status: statusOptions[0] || '',
      staypermit: getTodayWITAString(),
      sponsor: '',
      statusFollowUp: followUpOptions[0] || 'Belum Follow-up',
      remark: '',
    });
    setBulkEditConfirmed(false);
    setBulkModal('EDIT');
  };

  const openQuickModal = (type: 'STATUS' | 'SPONSOR' | 'REKANAN') => {
    if (type === 'STATUS') setQuickStatusValue(statusOptions[0] || 'Active');
    if (type === 'SPONSOR') setQuickSponsorValue('');
    if (type === 'REKANAN') setQuickRekananValue(rekananOptions[0] || '');
    setBulkModal(type);
  };

  const handleBulkEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fieldsToUpdate: Partial<VisaClient> = {};
    if (bulkEditEnabled.rekanan) fieldsToUpdate.rekanan = bulkEditValues.rekanan;
    if (bulkEditEnabled.imigrasi) fieldsToUpdate.imigrasi = bulkEditValues.imigrasi;
    if (bulkEditEnabled.service && canBulkEditService) fieldsToUpdate.service = bulkEditValues.service;
    if (bulkEditEnabled.status && canBulkEditStatus) fieldsToUpdate.status = bulkEditValues.status;
    if (bulkEditEnabled.staypermit && canBulkEditExpiry) fieldsToUpdate.staypermit = bulkEditValues.staypermit;
    if (bulkEditEnabled.sponsor && canBulkEditSponsor) fieldsToUpdate.sponsor = bulkEditValues.sponsor.trim();
    if (bulkEditEnabled.statusFollowUp) fieldsToUpdate.statusFollowUp = bulkEditValues.statusFollowUp;
    if (bulkEditEnabled.remark) fieldsToUpdate.remark = bulkEditValues.remark.trim();

    if (Object.keys(fieldsToUpdate).length === 0) {
      alert('Pilih minimal satu field yang ingin diperbarui.');
      return;
    }
    if (!bulkEditConfirmed) {
      alert('Centang kotak konfirmasi terlebih dahulu sebelum menerapkan perubahan massal.');
      return;
    }

    setBulkProcessing(true);
    try {
      const targetIds = selectedClients.map((c) => c.id);
      const res = await bulkUpdateClients(targetIds, fieldsToUpdate, 'Edit Selected');
      applyBulkOutcome('Edit Selected', res);
      setBulkModal(null);
    } catch (err: any) {
      setBulkBanner({
        title: 'Edit Selected',
        result: null,
        errorMessage: err.message || 'Gagal memperbarui data secara massal.',
      });
      setBulkModal(null);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleQuickBulkUpdate = async (
    title: string,
    fieldsToUpdate: Partial<VisaClient>
  ) => {
    setBulkProcessing(true);
    try {
      const targetIds = selectedClients.map((c) => c.id);
      const res = await bulkUpdateClients(targetIds, fieldsToUpdate, title);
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

  const handleBulkDeleteConfirm = async () => {
    setBulkProcessing(true);
    try {
      const targetIds = selectedClients.map((c) => c.id);
      const res = await bulkDeleteClients(targetIds);
      applyBulkOutcome('Delete Selected', res);
      setBulkModal(null);
    } catch (err: any) {
      setBulkBanner({
        title: 'Delete Selected',
        result: null,
        errorMessage: err.message || 'Gagal menghapus data client secara massal.',
      });
      setBulkModal(null);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkExportSelected = () => {
    if (selectedClients.length === 0) return;
    exportClientsToExcel(
      selectedClients,
      `Visa_Database_Selected_${getTodayWITAString()}.xlsx`
    );
    setBulkBanner({
      title: 'Export Selected',
      result: {
        totalRequested: selectedClients.length,
        succeededCount: selectedClients.length,
        failedCount: 0,
        succeededIds: [], // keep selection intact after export
        succeededLabels: [],
        failures: [],
      },
      errorMessage: null,
    });
  };

  // Handlers
  const handleSortToggle = () => {
    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
  };

  const handleDeleteConfirm = async () => {
    if (!clientToDelete) return;
    setIsDeleting(true);
    try {
      await deleteClient(clientToDelete.id);
      setClientToDelete(null);
    } catch (err: any) {
      alert('Gagal menghapus client: ' + err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-[#D6C3A2] shadow-xs">
        {/* Passport search only (strict user requirement) */}
        <div className="flex-1 max-w-md">
          <label className="text-[10px] uppercase font-bold text-[#133D3D] block mb-1 tracking-wider">
            Pencarian No Passport / Phone
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Ketik No Passport atau No Telepon..."
              value={passportSearch}
              onChange={(e) => {
                setPassportSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-8 py-2 text-xs border border-[#D6C3A2] rounded-lg bg-[#FDF7EB]/30 focus:outline-none focus:ring-1 focus:ring-[#133D3D] font-mono font-medium"
            />
            {passportSearch && (
              <button
                onClick={() => setPassportSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {(isAdmin || hasPermission('canImportExcel')) && (
            <button
              onClick={() => setIsImportModalOpen(true)}
              className="px-3 py-2 bg-white text-[#133D3D] border border-[#133D3D] rounded-lg text-xs font-semibold hover:bg-gray-50 transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#133D3D]" />
              Import Excel
            </button>
          )}

          {(isAdmin || hasPermission('canExportExcel')) && (
            <div className="relative group">
              <button
                onClick={() => exportClientsToExcel(filteredClients, 'Visa_Database_Filtered.xlsx')}
                className="px-3 py-2 bg-white text-emerald-800 border border-emerald-600 rounded-lg text-xs font-semibold hover:bg-emerald-50 transition-colors flex items-center gap-1.5 shadow-xs"
              >
                <Download className="w-4 h-4" />
                Export Excel ({filteredClients.length})
              </button>
            </div>
          )}

          {(isAdmin || hasPermission('canCreateClient')) && (
            <button
              onClick={() => {
                setEditingClient(null);
                setIsClientModalOpen(true);
              }}
              className="px-4 py-2 bg-[#133D3D] text-[#FDF7EB] rounded-lg text-xs font-semibold hover:bg-[#0d2a2a] transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Add New Client
            </button>
          )}
        </div>
      </div>

      {/* Filter Row */}
      <div className="bg-[#FDF7EB] p-3 rounded-xl border border-[#D6C3A2] grid grid-cols-2 md:grid-cols-6 gap-2 items-center text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-[#133D3D] col-span-2 md:col-span-1">
          <Filter className="w-3.5 h-3.5" />
          <span>Filter Data:</span>
        </div>

        {/* Rekanan */}
        <select
          value={filterRekanan}
          onChange={(e) => {
            setFilterRekanan(e.target.value);
            setCurrentPage(1);
          }}
          className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1.5 text-xs text-gray-800 focus:outline-none"
        >
          <option value="">Semua Rekanan</option>
          {rekananOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>

        {/* Imigrasi */}
        <select
          value={filterImigrasi}
          onChange={(e) => {
            setFilterImigrasi(e.target.value);
            setCurrentPage(1);
          }}
          className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1.5 text-xs text-gray-800 focus:outline-none"
        >
          <option value="">Semua Imigrasi</option>
          {imigrasiOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>

        {/* Service */}
        <select
          value={filterService}
          onChange={(e) => {
            setFilterService(e.target.value);
            setCurrentPage(1);
          }}
          className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1.5 text-xs text-gray-800 focus:outline-none"
        >
          <option value="">Semua Service</option>
          {serviceOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>

        {/* Status */}
        <select
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setCurrentPage(1);
          }}
          className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1.5 text-xs text-gray-800 focus:outline-none"
        >
          <option value="">Semua Status</option>
          {statusOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>

        {/* Status Follow-up */}
        <select
          value={filterFollowUp}
          onChange={(e) => {
            setFilterFollowUp(e.target.value);
            setCurrentPage(1);
          }}
          className="bg-white border border-[#D6C3A2] rounded-md px-2 py-1.5 text-xs text-gray-800 focus:outline-none"
        >
          <option value="">Semua Follow-up</option>
          {followUpOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>

      {/* Bulk Result Feedback Banner */}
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
        pageCount={paginatedClients.length}
        filteredCount={filteredClients.length}
        selectedOnPageCount={selectedOnPageCount}
        selectedInFilteredCount={selectedInFilteredCount}
        onSelectPage={handleSelectPage}
        onSelectAllFiltered={handleSelectAllFiltered}
        onKeepOnlyFiltered={handleKeepOnlyFiltered}
        onDeselectAll={handleDeselectAll}
      >
        {canBulkEdit && (
          <button
            type="button"
            onClick={openBulkEditModal}
            className="px-2.5 py-1.5 rounded-lg bg-[#D6C3A2] text-[#133D3D] hover:bg-[#c5b08d] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Selected
          </button>
        )}
        {canBulkEditStatus && (
          <button
            type="button"
            onClick={() => openQuickModal('STATUS')}
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#D6C3A2]" />
            Change Status
          </button>
        )}
        {canBulkEditSponsor && (
          <button
            type="button"
            onClick={() => openQuickModal('SPONSOR')}
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#D6C3A2]" />
            Change Sponsor
          </button>
        )}
        {canBulkEdit && (
          <button
            type="button"
            onClick={() => openQuickModal('REKANAN')}
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#FDF7EB] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-[#D6C3A2]" />
            Change Rekanan
          </button>
        )}
        {canBulkExport && (
          <button
            type="button"
            onClick={handleBulkExportSelected}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Selected ({selectedClients.length})
          </button>
        )}
        {canBulkDelete && (
          <button
            type="button"
            onClick={() => setBulkModal('DELETE')}
            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Selected
          </button>
        )}
      </BulkSelectionToolbar>

      {/* Main Visa Database Table */}
      <div className="bg-white rounded-xl border border-[#D6C3A2] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-[#133D3D] text-[#FFFFFF] font-medium sticky top-0 z-10">
              <tr>
                <th className="px-3 py-3 w-10 text-center">
                  <HeaderSelectCheckbox
                    allPageSelected={allPageSelected}
                    somePageSelected={somePageSelected}
                    onTogglePage={handleTogglePage}
                  />
                </th>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th
                  onClick={handleSortToggle}
                  className="px-3 py-3 cursor-pointer hover:bg-[#0d2a2a] transition-colors"
                >
                  <div className="flex items-center gap-1">
                    <span>Date</span>
                    <ArrowUpDown className="w-3 h-3 text-[#D6C3A2]" />
                  </div>
                </th>
                <th className="px-3 py-3">Rekanan</th>
                <th className="px-3 py-3">Imigrasi</th>
                <th className="px-3 py-3">Service</th>
                <th className="px-3 py-3 font-bold">Nama Client</th>
                <th className="px-3 py-3">No. Telepon</th>
                <th className="px-3 py-3">No Permohonan</th>
                <th className="px-3 py-3 font-bold bg-[#0d2a2a]/60">No Passport</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Staypermit</th>
                <th className="px-3 py-3">EVISA</th>
                <th className="px-3 py-3">Sponsor</th>
                <th className="px-3 py-3">Status Follow-up</th>
                <th className="px-3 py-3 min-w-[140px]">Remark</th>
                <th className="px-3 py-3 text-center sticky right-0 bg-[#133D3D] shadow-xs">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-gray-500">
                    Memuat data Visa Database dari Cloud Firestore...
                  </td>
                </tr>
              ) : paginatedClients.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-gray-500">
                    <p className="font-semibold text-gray-700">Tidak ada data client yang ditemukan.</p>
                    <p className="text-[11px] mt-1 text-gray-400">
                      Gunakan tombol "Add New Client" atau "Import Excel" untuk menambahkan data.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedClients.map((client, index) => {
                  const globalIndex = (currentPage - 1) * pageSize + index + 1;
                  const isSelected = selectedIds.has(client.id);
                  return (
                    <tr
                      key={client.id}
                      className={`transition-colors group text-gray-800 ${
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
                      <td className="px-3 py-2.5 text-gray-600 font-medium">
                        {formatDateDisplay(client.date)}
                      </td>
                      <td className="px-3 py-2.5 text-gray-700">{client.rekanan || '-'}</td>
                      <td className="px-3 py-2.5 text-gray-700">{client.imigrasi || '-'}</td>
                      <td className="px-3 py-2.5 font-semibold text-[#133D3D]">
                        {client.service || '-'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-gray-900">
                        {client.namaClient}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-gray-700">
                        {client.clientPhone || '-'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-gray-600">
                        {client.noPermohonan || '-'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-blue-900 bg-blue-50/40">
                        {client.noPassport}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="px-2 py-0.5 rounded-sm text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {client.status || '-'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-gray-900">
                        {formatDateDisplay(client.staypermit)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-gray-600">
                        {client.evisa || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-gray-700">{client.sponsor || '-'}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-sm text-[10px] font-semibold ${
                            client.statusFollowUp === 'Completed' ||
                            client.statusFollowUp === 'Sudah Follow-up'
                              ? 'bg-emerald-100 text-emerald-800'
                              : client.statusFollowUp === 'Interested in Renewal' ||
                                client.statusFollowUp === 'Renewal in Progress' ||
                                client.statusFollowUp === 'Contacted'
                              ? 'bg-blue-100 text-blue-800'
                              : client.statusFollowUp === 'Waiting for Response' ||
                                client.statusFollowUp === 'Menunggu Balasan' ||
                                client.statusFollowUp === 'Pending Contact'
                              ? 'bg-amber-100 text-amber-800'
                              : client.statusFollowUp === 'Not Interested' ||
                                client.statusFollowUp === 'Closed' ||
                                client.statusFollowUp === 'Tidak Merespons'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {client.statusFollowUp || 'Belum Follow-up'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 max-w-[200px] truncate text-gray-600" title={client.remark}>
                        {client.remark || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center sticky right-0 bg-white group-hover:bg-[#FDF7EB] shadow-xs">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            title="Lihat Detail Client"
                            onClick={() => {
                              setViewingClient(client);
                              setIsDetailModalOpen(true);
                            }}
                            className="p-1.5 text-gray-600 hover:text-[#133D3D] hover:bg-white rounded-md transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {(isAdmin || hasPermission('canAddFollowUp')) && (
                            <button
                              title="Tambah Follow-up"
                              onClick={() => {
                                setFollowUpTargetClient(client);
                                setIsFollowUpModalOpen(true);
                              }}
                              className="p-1.5 text-amber-700 hover:text-amber-900 hover:bg-amber-50 rounded-md transition-colors"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(isAdmin || hasPermission('canEditClient')) && (
                            <button
                              title="Edit Data Client"
                              onClick={() => {
                                setEditingClient(client);
                                setIsClientModalOpen(true);
                              }}
                              className="p-1.5 text-blue-600 hover:text-blue-900 hover:bg-blue-50 rounded-md transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(isAdmin || hasPermission('canDeleteClient')) && (
                            <button
                              title="Hapus Data Client"
                              onClick={() => setClientToDelete(client)}
                              className="p-1.5 text-rose-600 hover:text-rose-900 hover:bg-rose-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
              {Math.min(currentPage * pageSize, totalRecords)} dari {totalRecords} records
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

      {/* Delete Confirmation Modal (Admin only) */}
      {clientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full border border-rose-300 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-700 mb-3">
              <AlertCircle className="w-6 h-6" />
              <h3 className="text-base font-bold text-gray-900">Konfirmasi Hapus Client</h3>
            </div>
            <p className="text-xs text-gray-600 mb-4 leading-relaxed">
              Apakah Anda yakin ingin menghapus client{' '}
              <span className="font-bold text-gray-900">{clientToDelete.namaClient}</span> (No Passport:{' '}
              <span className="font-mono font-bold text-gray-900">{clientToDelete.noPassport}</span>)?
              Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end items-center gap-3">
              <button
                disabled={isDeleting}
                onClick={() => setClientToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900"
              >
                Batal
              </button>
              <button
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-5 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 transition-colors shadow-xs"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Client Modal */}
      <ClientModal
        isOpen={isClientModalOpen}
        onClose={() => {
          setIsClientModalOpen(false);
          setEditingClient(null);
        }}
        client={editingClient}
      />

      {/* Client Detail View */}
      <ClientDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setViewingClient(null);
        }}
        client={viewingClient}
        onEditClient={(c) => {
          setEditingClient(c);
          setIsClientModalOpen(true);
        }}
      />

      {/* Import Excel Modal */}
      <ImportExcelModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* Add Follow-up Modal */}
      <AddFollowUpModal
        isOpen={isFollowUpModalOpen}
        onClose={() => {
          setIsFollowUpModalOpen(false);
          setFollowUpTargetClient(null);
        }}
        defaultClient={followUpTargetClient}
      />

      {/* ==================== BULK ACTION MODALS (VISA DATABASE) ==================== */}
      {/* 1. Edit Selected Modal */}
      {bulkModal === 'EDIT' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Edit3 className="w-5 h-5 text-[#D6C3A2]" />
                <div>
                  <h3 className="font-bold text-sm text-[#FDF7EB]">
                    Edit Selected ({selectedClients.length} Client)
                  </h3>
                  <p className="text-[11px] text-[#D6C3A2]">
                    Centang hanya field yang ingin diperbarui. Field lain tetap tidak berubah.
                  </p>
                </div>
              </div>
              <button
                disabled={bulkProcessing}
                onClick={() => setBulkModal(null)}
                className="p-1 text-[#D6C3A2] hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkEditSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Rekanan */}
                <div className={`p-3 rounded-xl border ${bulkEditEnabled.rekanan ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                  <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkEditEnabled.rekanan}
                      onChange={(e) => setBulkEditEnabled((p) => ({ ...p, rekanan: e.target.checked }))}
                      className="accent-[#133D3D]"
                    />
                    <span>Rekanan</span>
                  </label>
                  <select
                    disabled={!bulkEditEnabled.rekanan}
                    value={bulkEditValues.rekanan}
                    onChange={(e) => setBulkEditValues((v) => ({ ...v, rekanan: e.target.value }))}
                    className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                  >
                    {rekananOptions.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Imigrasi */}
                <div className={`p-3 rounded-xl border ${bulkEditEnabled.imigrasi ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                  <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkEditEnabled.imigrasi}
                      onChange={(e) => setBulkEditEnabled((p) => ({ ...p, imigrasi: e.target.checked }))}
                      className="accent-[#133D3D]"
                    />
                    <span>Kantor Imigrasi</span>
                  </label>
                  <select
                    disabled={!bulkEditEnabled.imigrasi}
                    value={bulkEditValues.imigrasi}
                    onChange={(e) => setBulkEditValues((v) => ({ ...v, imigrasi: e.target.value }))}
                    className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                  >
                    {imigrasiOptions.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Service */}
                {canBulkEditService && (
                  <div className={`p-3 rounded-xl border ${bulkEditEnabled.service ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                    <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEditEnabled.service}
                        onChange={(e) => setBulkEditEnabled((p) => ({ ...p, service: e.target.checked }))}
                        className="accent-[#133D3D]"
                      />
                      <span>Service / Layanan Visa</span>
                    </label>
                    <select
                      disabled={!bulkEditEnabled.service}
                      value={bulkEditValues.service}
                      onChange={(e) => setBulkEditValues((v) => ({ ...v, service: e.target.value }))}
                      className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                    >
                      {serviceOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Status */}
                {canBulkEditStatus && (
                  <div className={`p-3 rounded-xl border ${bulkEditEnabled.status ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                    <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEditEnabled.status}
                        onChange={(e) => setBulkEditEnabled((p) => ({ ...p, status: e.target.checked }))}
                        className="accent-[#133D3D]"
                      />
                      <span>Status Visa</span>
                    </label>
                    <select
                      disabled={!bulkEditEnabled.status}
                      value={bulkEditValues.status}
                      onChange={(e) => setBulkEditValues((v) => ({ ...v, status: e.target.value }))}
                      className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                    >
                      {statusOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Stay Permit */}
                {canBulkEditExpiry && (
                  <div className={`p-3 rounded-xl border ${bulkEditEnabled.staypermit ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                    <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEditEnabled.staypermit}
                        onChange={(e) => setBulkEditEnabled((p) => ({ ...p, staypermit: e.target.checked }))}
                        className="accent-[#133D3D]"
                      />
                      <span>Tanggal Stay Permit</span>
                    </label>
                    <input
                      type="date"
                      disabled={!bulkEditEnabled.staypermit}
                      value={bulkEditValues.staypermit}
                      onChange={(e) => setBulkEditValues((v) => ({ ...v, staypermit: e.target.value }))}
                      className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                    />
                  </div>
                )}

                {/* Sponsor */}
                {canBulkEditSponsor && (
                  <div className={`p-3 rounded-xl border ${bulkEditEnabled.sponsor ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                    <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEditEnabled.sponsor}
                        onChange={(e) => setBulkEditEnabled((p) => ({ ...p, sponsor: e.target.checked }))}
                        className="accent-[#133D3D]"
                      />
                      <span>Sponsor / Penjamin</span>
                    </label>
                    <input
                      type="text"
                      disabled={!bulkEditEnabled.sponsor}
                      placeholder="Masukkan nama sponsor baru..."
                      value={bulkEditValues.sponsor}
                      onChange={(e) => setBulkEditValues((v) => ({ ...v, sponsor: e.target.value }))}
                      className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                    />
                  </div>
                )}

                {/* Status Follow Up */}
                <div className={`p-3 rounded-xl border ${bulkEditEnabled.statusFollowUp ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                  <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkEditEnabled.statusFollowUp}
                      onChange={(e) => setBulkEditEnabled((p) => ({ ...p, statusFollowUp: e.target.checked }))}
                      className="accent-[#133D3D]"
                    />
                    <span>Status Follow-up</span>
                  </label>
                  <select
                    disabled={!bulkEditEnabled.statusFollowUp}
                    value={bulkEditValues.statusFollowUp}
                    onChange={(e) => setBulkEditValues((v) => ({ ...v, statusFollowUp: e.target.value }))}
                    className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                  >
                    {followUpOptions.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Remark */}
                <div className={`p-3 rounded-xl border ${bulkEditEnabled.remark ? 'border-[#133D3D] bg-[#FDF7EB]/50' : 'border-gray-200 bg-gray-50/40'}`}>
                  <label className="flex items-center gap-2 font-bold text-[#133D3D] mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkEditEnabled.remark}
                      onChange={(e) => setBulkEditEnabled((p) => ({ ...p, remark: e.target.checked }))}
                      className="accent-[#133D3D]"
                    />
                    <span>Remark / Catatan</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkEditEnabled.remark}
                    placeholder="Isi remark baru..."
                    value={bulkEditValues.remark}
                    onChange={(e) => setBulkEditValues((v) => ({ ...v, remark: e.target.value }))}
                    className="w-full border border-[#D6C3A2] rounded-lg px-2.5 py-2 bg-white disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Target Preview & Confirmation */}
              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2] space-y-2">
                <div className="font-bold text-[#133D3D]">
                  Preview Target ({selectedClients.length} Client Dipilih):
                </div>
                <div className="text-[11px] text-gray-700 max-h-20 overflow-y-auto">
                  {selectedClients.slice(0, 6).map((c) => `${c.namaClient} (${c.noPassport})`).join(', ')}
                  {selectedClients.length > 6 && `, dan ${selectedClients.length - 6} client lainnya`}
                </div>
                <label className="flex items-center gap-2 pt-1.5 border-t border-[#D6C3A2]/50 font-semibold text-[#133D3D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkEditConfirmed}
                    onChange={(e) => setBulkEditConfirmed(e.target.checked)}
                    className="accent-[#133D3D]"
                  />
                  <span>
                    Saya mengonfirmasi perubahan massal untuk {selectedClients.length} client ini.
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => setBulkModal(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={bulkProcessing || !bulkEditConfirmed}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] rounded-xl font-bold hover:bg-[#0d2a2a] disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#D6C3A2]" />
                  <span>{bulkProcessing ? 'Menyimpan...' : `Terapkan ke ${selectedClients.length} Data`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Quick Change Status Modal */}
      {bulkModal === 'STATUS' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[#D6C3A2]" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">
                  Change Status ({selectedClients.length} Client)
                </h3>
              </div>
              <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="text-[#D6C3A2] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#133D3D] mb-1.5">Pilih Status Visa Baru:</label>
                <select
                  value={quickStatusValue}
                  onChange={(e) => setQuickStatusValue(e.target.value)}
                  className="w-full border border-[#D6C3A2] rounded-lg px-3 py-2.5 bg-white"
                >
                  {statusOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 text-[11px] text-gray-700">
                Akan mengubah field <strong>Status</strong> pada <strong>{selectedClients.length} client</strong> terpilih:
                <div className="mt-1 font-medium text-[#133D3D]">
                  {selectedClients.slice(0, 5).map((c) => c.namaClient).join(', ')}
                  {selectedClients.length > 5 && ` +${selectedClients.length - 5} lainnya`}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="px-4 py-2 font-semibold text-gray-600">
                  Batal
                </button>
                <button
                  disabled={bulkProcessing || !quickStatusValue}
                  onClick={() => handleQuickBulkUpdate('Change Status', { status: quickStatusValue })}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] font-bold rounded-xl hover:bg-[#0d2a2a] disabled:opacity-50"
                >
                  {bulkProcessing ? 'Memproses...' : `Konfirmasi (${selectedClients.length} Data)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Quick Change Sponsor Modal */}
      {bulkModal === 'SPONSOR' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#D6C3A2]" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">
                  Change Sponsor ({selectedClients.length} Client)
                </h3>
              </div>
              <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="text-[#D6C3A2] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#133D3D] mb-1.5">Nama Sponsor Baru:</label>
                <input
                  type="text"
                  placeholder="Contoh: PT Bali Terang Bersinar / Sponsor..."
                  value={quickSponsorValue}
                  onChange={(e) => setQuickSponsorValue(e.target.value)}
                  className="w-full border border-[#D6C3A2] rounded-lg px-3 py-2.5 bg-white"
                />
              </div>
              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 text-[11px] text-gray-700">
                Akan memperbarui <strong>Sponsor</strong> pada <strong>{selectedClients.length} client</strong> terpilih. Field lain tidak berubah.
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="px-4 py-2 font-semibold text-gray-600">
                  Batal
                </button>
                <button
                  disabled={bulkProcessing}
                  onClick={() => handleQuickBulkUpdate('Change Sponsor', { sponsor: quickSponsorValue.trim() })}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] font-bold rounded-xl hover:bg-[#0d2a2a] disabled:opacity-50"
                >
                  {bulkProcessing ? 'Memproses...' : `Konfirmasi (${selectedClients.length} Data)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Quick Change Rekanan Modal */}
      {bulkModal === 'REKANAN' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-[#D6C3A2] shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#133D3D] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#D6C3A2]" />
                <h3 className="font-bold text-sm text-[#FDF7EB]">
                  Change Rekanan ({selectedClients.length} Client)
                </h3>
              </div>
              <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="text-[#D6C3A2] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#133D3D] mb-1.5">Pilih Rekanan Baru:</label>
                <select
                  value={quickRekananValue}
                  onChange={(e) => setQuickRekananValue(e.target.value)}
                  className="w-full border border-[#D6C3A2] rounded-lg px-3 py-2.5 bg-white"
                >
                  {rekananOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="p-3 bg-[#FDF7EB] rounded-xl border border-[#D6C3A2]/70 text-[11px] text-gray-700">
                Akan memperbarui <strong>Rekanan</strong> pada <strong>{selectedClients.length} client</strong> terpilih.
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button disabled={bulkProcessing} onClick={() => setBulkModal(null)} className="px-4 py-2 font-semibold text-gray-600">
                  Batal
                </button>
                <button
                  disabled={bulkProcessing || !quickRekananValue}
                  onClick={() => handleQuickBulkUpdate('Change Rekanan', { rekanan: quickRekananValue })}
                  className="px-5 py-2 bg-[#133D3D] text-[#FDF7EB] font-bold rounded-xl hover:bg-[#0d2a2a] disabled:opacity-50"
                >
                  {bulkProcessing ? 'Memproses...' : `Konfirmasi (${selectedClients.length} Data)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Bulk Delete Confirmation Modal */}
      {bulkModal === 'DELETE' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full border border-rose-300 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Konfirmasi Hapus Massal ({selectedClients.length} Client)
                </h3>
                <p className="text-[11px] text-rose-700 font-medium">
                  Tindakan ini permanen dan hanya menghapus data yang dipilih dari Visa Database.
                </p>
              </div>
            </div>

            <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-200 space-y-1.5">
              <p className="font-bold text-rose-900">
                Dampak terhadap modul terkait ({selectedClients.length} data akan dihapus):
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-900">
                <li>
                  <strong>{deleteImpactSummary.reminders} client</strong> saat ini tampil di <strong>Stay Permit Reminder</strong> (akan ikut hilang karena master data dihapus).
                </li>
                <li>
                  <strong>{deleteImpactSummary.activeFollowUps} client</strong> memiliki siklus aktif di <strong>Follow Up Management</strong>.
                </li>
                <li>
                  Riwayat komunikasi historis &amp; Audit Log tidak akan dihapus agar jejak audit tetap terjaga.
                </li>
              </ul>
            </div>

            <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 max-h-28 overflow-y-auto text-[11px] text-gray-700">
              <span className="font-bold text-gray-900 block mb-1">Daftar Client yang Akan Dihapus:</span>
              {selectedClients.slice(0, 8).map((c) => (
                <div key={c.id} className="truncate">
                  • <strong>{c.namaClient}</strong> ({c.noPassport})
                </div>
              ))}
              {selectedClients.length > 8 && (
                <div className="text-gray-500 mt-1 font-medium">
                  ...dan {selectedClients.length - 8} client lainnya.
                </div>
              )}
            </div>

            <div className="flex justify-end items-center gap-3 pt-2 border-t border-gray-100">
              <button
                disabled={bulkProcessing}
                onClick={() => setBulkModal(null)}
                className="px-4 py-2 font-semibold text-gray-600 hover:text-gray-900"
              >
                Batal
              </button>
              <button
                disabled={bulkProcessing}
                onClick={handleBulkDeleteConfirm}
                className="px-5 py-2 bg-rose-600 text-white font-bold rounded-xl hover:bg-rose-700 transition-colors shadow-xs disabled:opacity-50"
              >
                {bulkProcessing ? 'Menghapus...' : `Ya, Hapus ${selectedClients.length} Client`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
