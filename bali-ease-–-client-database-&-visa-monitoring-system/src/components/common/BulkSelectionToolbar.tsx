import React, { useEffect, useRef } from 'react';
import {
  CheckSquare,
  XCircle,
  AlertTriangle,
  CheckCircle2,
  X,
  Filter,
} from 'lucide-react';
import { BulkActionResult } from '../../types';

interface HeaderSelectCheckboxProps {
  allPageSelected: boolean;
  somePageSelected: boolean;
  onTogglePage: () => void;
  title?: string;
}

export const HeaderSelectCheckbox: React.FC<HeaderSelectCheckboxProps> = ({
  allPageSelected,
  somePageSelected,
  onTogglePage,
  title = 'Pilih / batalkan semua baris di halaman aktif',
}) => {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = !allPageSelected && somePageSelected;
    }
  }, [allPageSelected, somePageSelected]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={allPageSelected}
      onChange={onTogglePage}
      title={title}
      aria-label={title}
      className="w-4 h-4 rounded border-[#D6C3A2] text-[#D6C3A2] focus:ring-[#D6C3A2] cursor-pointer accent-[#D6C3A2]"
    />
  );
};

interface BulkSelectionToolbarProps {
  selectedCount: number;
  pageCount: number;
  filteredCount: number;
  selectedOnPageCount: number;
  selectedInFilteredCount: number;
  onSelectPage: () => void;
  onSelectAllFiltered: () => void;
  onKeepOnlyFiltered: () => void;
  onDeselectAll: () => void;
  children: React.ReactNode;
}

export const BulkSelectionToolbar: React.FC<BulkSelectionToolbarProps> = ({
  selectedCount,
  pageCount,
  filteredCount,
  selectedOnPageCount,
  selectedInFilteredCount,
  onSelectPage,
  onSelectAllFiltered,
  onKeepOnlyFiltered,
  onDeselectAll,
  children,
}) => {
  if (selectedCount === 0) return null;

  const hiddenSelectedCount = Math.max(0, selectedCount - selectedInFilteredCount);

  return (
    <div className="bg-[#133D3D] text-[#FDF7EB] px-4 py-3 rounded-xl border border-[#D6C3A2] shadow-md flex flex-col gap-2.5 transition-all">
      {/* Top Row: Selection Summary & Scope Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/15">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D6C3A2] text-[#133D3D] font-extrabold">
            <CheckSquare className="w-3.5 h-3.5" />
            {selectedCount} data selected
          </span>

          <span className="text-[11px] text-[#FDF7EB]/85">
            ({selectedOnPageCount}/{pageCount} di halaman aktif • {selectedInFilteredCount}/{filteredCount} sesuai filter)
          </span>

          {hiddenSelectedCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px]">
              <Filter className="w-3 h-3" />
              {hiddenSelectedCount} dipilih di luar filter saat ini
              <button
                type="button"
                onClick={onKeepOnlyFiltered}
                className="underline font-bold hover:text-white ml-1 cursor-pointer"
              >
                Sesuaikan ke Filter
              </button>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {pageCount > 0 && selectedOnPageCount < pageCount && (
            <button
              type="button"
              onClick={onSelectPage}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[#FDF7EB] font-semibold transition-colors cursor-pointer"
            >
              Pilih Halaman Ini ({pageCount})
            </button>
          )}

          {filteredCount > pageCount && selectedInFilteredCount < filteredCount && (
            <button
              type="button"
              onClick={onSelectAllFiltered}
              className="px-2.5 py-1 rounded-lg bg-[#D6C3A2]/20 hover:bg-[#D6C3A2]/30 border border-[#D6C3A2]/40 text-[#FDF7EB] font-semibold transition-colors cursor-pointer"
            >
              Select All Filter ({filteredCount})
            </button>
          )}

          <button
            type="button"
            onClick={onDeselectAll}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/30 text-rose-100 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            Deselect All
          </button>
        </div>
      </div>

      {/* Bottom Row: Module Bulk Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider font-bold text-[#D6C3A2] mr-1">
          Bulk Actions:
        </span>
        {children}
      </div>
    </div>
  );
};

interface BulkResultBannerProps {
  actionTitle: string;
  result: BulkActionResult | null;
  errorMessage?: string | null;
  onDismiss: () => void;
}

export const BulkResultBanner: React.FC<BulkResultBannerProps> = ({
  actionTitle,
  result,
  errorMessage,
  onDismiss,
}) => {
  if (!result && !errorMessage) return null;

  if (errorMessage) {
    return (
      <div className="p-4 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 text-xs flex items-start justify-between gap-3 shadow-xs">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{actionTitle} Gagal</p>
            <p className="text-[11px] mt-0.5">{errorMessage}</p>
          </div>
        </div>
        <button onClick={onDismiss} className="p-1 text-rose-700 hover:bg-rose-100 rounded-md">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (!result) return null;

  const isAllSuccess = result.failedCount === 0 && result.succeededCount > 0;
  const isPartial = result.succeededCount > 0 && result.failedCount > 0;

  return (
    <div
      className={`p-4 rounded-xl border text-xs flex items-start justify-between gap-3 shadow-xs ${
        isAllSuccess
          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
          : isPartial
          ? 'bg-amber-50 border-amber-300 text-amber-950'
          : 'bg-rose-50 border-rose-300 text-rose-900'
      }`}
    >
      <div className="flex items-start gap-2.5 flex-1">
        {isAllSuccess ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${isPartial ? 'text-amber-700' : 'text-rose-700'}`}
          />
        )}
        <div className="space-y-1.5 flex-1">
          <p className="font-bold">
            {isAllSuccess
              ? `${actionTitle}: ${result.succeededCount} dari ${result.totalRequested} data berhasil diproses.`
              : isPartial
              ? `${actionTitle} Sebagian Berhasil: ${result.succeededCount} berhasil, ${result.failedCount} gagal.`
              : `${actionTitle} Gagal: 0 berhasil, ${result.failedCount} gagal.`}
          </p>

          {result.failures.length > 0 && (
            <div className="bg-white/80 rounded-lg border border-black/10 p-2.5 space-y-1 max-h-32 overflow-y-auto">
              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-800">
                Rincian Data Gagal ({result.failures.length}):
              </p>
              <ul className="space-y-0.5 text-[11px] list-disc pl-4">
                {result.failures.map((f) => (
                  <li key={f.id}>
                    <span className="font-semibold">{f.label}</span>: {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <button onClick={onDismiss} className="p-1 hover:bg-black/5 rounded-md">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
