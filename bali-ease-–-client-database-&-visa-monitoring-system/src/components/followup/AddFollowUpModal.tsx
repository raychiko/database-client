import React, { useState, useEffect, useMemo } from 'react';
import { X, PhoneCall, Save, Calendar, MessageSquare, CheckCircle2, AlertCircle } from 'lucide-react';
import { VisaClient, FOLLOW_UP_STATUSES, COMMUNICATION_METHODS } from '../../types';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { getTodayWITAString, formatDateDisplay } from '../../utils/dateUtils';

interface AddFollowUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultClient?: VisaClient | null;
}

export const AddFollowUpModal: React.FC<AddFollowUpModalProps> = ({
  isOpen,
  onClose,
  defaultClient,
}) => {
  const { clients, addFollowUp, getMasterOptions } = useData();
  const { userProfile, currentUser } = useAuth();

  const statusOptions = useMemo(() => {
    const master = getMasterOptions('statusFollowUp');
    const merged: string[] = [...FOLLOW_UP_STATUSES];
    master.forEach((opt) => {
      if (!merged.includes(opt)) merged.push(opt);
    });
    return merged;
  }, [getMasterOptions]);

  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [followUpDate, setFollowUpDate] = useState<string>(getTodayWITAString());
  const [csName, setCsName] = useState<string>('');
  const [communicationMethod, setCommunicationMethod] = useState<string>('WhatsApp');
  const [status, setStatus] = useState<string>('Contacted');
  const [clientResponse, setClientResponse] = useState<string>('');
  const [remark, setRemark] = useState<string>('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState<string>('');
  const [newStayPermitDate, setNewStayPermitDate] = useState<string>('');
  const [closingReason, setClosingReason] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    if (defaultClient) {
      setSelectedClientId(defaultClient.id);
      const currentStatus = defaultClient.statusFollowUp;
      if (currentStatus && statusOptions.includes(currentStatus)) {
        setStatus(currentStatus === 'Pending Contact' ? 'Contacted' : currentStatus);
      } else {
        setStatus('Contacted');
      }
      setNewStayPermitDate(defaultClient.staypermit || '');
    } else if (clients.length > 0) {
      setSelectedClientId(clients[0].id);
      setStatus('Contacted');
      setNewStayPermitDate(clients[0].staypermit || '');
    }
    setCsName(userProfile?.displayName || currentUser?.email || 'CS Agent');
    setFollowUpDate(getTodayWITAString());
    setCommunicationMethod('WhatsApp');
    setClientResponse('');
    setRemark('');
    setNextFollowUpDate('');
    setClosingReason('');
  }, [defaultClient, clients, isOpen, userProfile, currentUser]);

  if (!isOpen) return null;

  const currentClient = clients.find((c) => c.id === selectedClientId) || defaultClient;
  const isCompletedStatus = status === 'Completed';
  const isClosedStatus = status === 'Not Interested' || status === 'Closed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) {
      alert('Pilih client yang di-follow-up.');
      return;
    }
    if (!remark.trim()) {
      alert('Catatan / Remark hasil follow-up wajib diisi.');
      return;
    }
    if (isCompletedStatus && !newStayPermitDate) {
      alert('Tanggal Expired Stay Permit Baru wajib diisi saat status "Completed" (Renewal Selesai).');
      return;
    }
    if (isClosedStatus && !closingReason.trim()) {
      alert('Alasan penutupan wajib diisi saat status "Not Interested" atau "Closed".');
      return;
    }

    setLoading(true);
    try {
      await addFollowUp({
        clientId: selectedClientId,
        followUpDate,
        status,
        communicationMethod,
        clientResponse: clientResponse.trim(),
        csName: csName.trim(),
        remark: remark.trim(),
        nextFollowUpDate: !isCompletedStatus && !isClosedStatus ? nextFollowUpDate || undefined : undefined,
        newStayPermitDate: isCompletedStatus ? newStayPermitDate : undefined,
        closingReason: isClosedStatus ? closingReason.trim() : undefined,
      });
      onClose();
    } catch (err: any) {
      console.error('Follow-up save error:', err);
      alert('Gagal menyimpan follow-up: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-[#FFFFFF] rounded-xl shadow-2xl border border-[#D6C3A2] w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-[#133D3D] text-[#FFFFFF] px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#D6C3A2]/20 rounded-lg text-[#D6C3A2]">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-base text-[#FDF7EB]">Update &amp; Catat Follow-up Client</h3>
              <p className="text-xs text-[#D6C3A2]">Riwayat komunikasi disimpan permanen tanpa menimpa catatan lama</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#D6C3A2] hover:text-[#FFFFFF] rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto">
          {/* Target Client */}
          <div>
            <label className="block text-xs font-semibold text-[#133D3D] mb-1">
              Client Terkait *
            </label>
            {defaultClient ? (
              <div className="p-2.5 bg-[#FDF7EB] border border-[#D6C3A2] rounded-lg font-medium text-[#133D3D] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">{defaultClient.namaClient}</span>
                  <span className="text-[11px] text-gray-500 block">
                    Expired saat ini: {formatDateDisplay(defaultClient.staypermit)}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-gray-700 bg-white px-2 py-0.5 rounded-sm border border-[#D6C3A2]">
                  {defaultClient.noPassport} ({defaultClient.service})
                </span>
              </div>
            ) : (
              <select
                value={selectedClientId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedClientId(nextId);
                  const found = clients.find((c) => c.id === nextId);
                  if (found) setNewStayPermitDate(found.staypermit || '');
                }}
                className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.namaClient} - {c.noPassport} ({c.service})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Tanggal Follow-up */}
            <div>
              <label className="block text-xs font-semibold text-[#133D3D] mb-1">
                Tanggal Follow-up *
              </label>
              <input
                type="date"
                required
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
              />
            </div>

            {/* Metode Komunikasi */}
            <div>
              <label className="block text-xs font-semibold text-[#133D3D] mb-1">
                Metode Komunikasi *
              </label>
              <select
                required
                value={communicationMethod}
                onChange={(e) => setCommunicationMethod(e.target.value)}
                className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
              >
                {COMMUNICATION_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            {/* Nama CS */}
            <div>
              <label className="block text-xs font-semibold text-[#133D3D] mb-1">
                CS Bertanggung Jawab *
              </label>
              <input
                type="text"
                required
                value={csName}
                onChange={(e) => setCsName(e.target.value)}
                className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Status Follow-up */}
            <div>
              <label className="block text-xs font-semibold text-[#133D3D] mb-1">
                Status Follow-up *
              </label>
              <select
                required
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 font-semibold focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
              >
                {statusOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            {/* Next Follow-up Date (only when ongoing) */}
            <div>
              <label className="block text-xs font-semibold text-[#133D3D] mb-1">
                Jadwal Follow-up Berikutnya
              </label>
              <input
                type="date"
                disabled={isCompletedStatus || isClosedStatus}
                value={isCompletedStatus || isClosedStatus ? '' : nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                className={`w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-[#133D3D] ${
                  isCompletedStatus || isClosedStatus ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-white text-gray-800'
                }`}
              />
            </div>
          </div>

          {/* Conditional: Renewal Completed New Stay Permit Expiry */}
          {isCompletedStatus && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl space-y-2">
              <div className="flex items-center gap-2 font-bold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Renewal Selesai — Perbarui Tanggal Expired Stay Permit</span>
              </div>
              <p className="text-[11px] text-emerald-800">
                Data Stay Permit di Visa Database akan diperbarui ke tanggal baru. Siklus follow-up saat ini ditandai
                selesai dan siklus reminder baru akan dihitung otomatis berdasarkan tanggal baru tersebut.
              </p>
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                  Tanggal Expired Stay Permit Baru * (Saat ini: {formatDateDisplay(currentClient?.staypermit)})
                </label>
                <input
                  type="date"
                  required
                  value={newStayPermitDate}
                  onChange={(e) => setNewStayPermitDate(e.target.value)}
                  className="w-full text-xs border border-emerald-400 rounded-lg p-2 bg-white text-gray-900 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-700"
                />
              </div>
            </div>
          )}

          {/* Conditional: Closed / Not Interested Closing Reason */}
          {isClosedStatus && (
            <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl space-y-2">
              <div className="flex items-center gap-2 font-bold text-rose-900">
                <AlertCircle className="w-4 h-4 text-rose-700" />
                <span>Penutupan Siklus Follow-up ({status})</span>
              </div>
              <p className="text-[11px] text-rose-800">
                Siklus akan ditandai sebagai Closed dan client tidak akan kembali otomatis ke Stay Permit Reminder
                kecuali Stay Permit diperbarui.
              </p>
              <div>
                <label className="block text-[11px] font-bold text-rose-900 mb-1">
                  Alasan Penutupan (Closing Reason) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Client sudah meninggalkan Indonesia / tidak memperpanjang visa"
                  value={closingReason}
                  onChange={(e) => setClosingReason(e.target.value)}
                  className="w-full text-xs border border-rose-300 rounded-lg p-2 bg-white text-gray-900 focus:outline-none focus:ring-1 focus:ring-rose-600"
                />
              </div>
            </div>
          )}

          {/* Respons Client */}
          <div>
            <label className="block text-xs font-semibold text-[#133D3D] mb-1">
              Respons Client
            </label>
            <input
              type="text"
              placeholder="Contoh: Client tertarik perpanjang 1 tahun / minta quotation harga..."
              value={clientResponse}
              onChange={(e) => setClientResponse(e.target.value)}
              className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
            />
          </div>

          {/* Remark */}
          <div>
            <label className="block text-xs font-semibold text-[#133D3D] mb-1">
              Remark / Catatan Hasil Kontak *
            </label>
            <textarea
              rows={3}
              required
              placeholder="Contoh: Sudah kirim pengingat via WhatsApp, client konfirmasi akan kirim paspor minggu depan..."
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              className="w-full text-xs border border-[#D6C3A2] rounded-lg p-2.5 bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#133D3D]"
            />
          </div>

          <div className="flex justify-end items-center gap-2 pt-3 border-t border-gray-100">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-gray-600 hover:text-gray-900"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#133D3D] text-[#FDF7EB] text-xs font-semibold rounded-lg hover:bg-[#0d2a2a] transition-colors flex items-center gap-2 shadow-xs disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {loading ? 'Menyimpan...' : 'Simpan Follow-up'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
