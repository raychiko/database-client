import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  BellOff,
  PhoneOff,
  ShieldAlert,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Lock,
  Loader2,
  X,
} from 'lucide-react';
import { useAuth, SUPER_ADMIN_EMAIL } from '../../context/AuthContext';
import { useData, ResetResult } from '../../context/DataContext';

type ResetModuleKey = 'VISA_DATABASE' | 'STAY_PERMIT_REMINDER' | 'FOLLOW_UP_MANAGEMENT';

interface ModuleConfig {
  key: ResetModuleKey;
  title: string;
  subtitle: string;
  buttonLabel: string;
  icon: React.ElementType;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  impactItems: string[];
  preservedItems: string[];
}

export const ResetDataView: React.FC = () => {
  const { isSuperAdmin, userProfile } = useAuth();
  const {
    clients,
    activeReminders,
    followUpCycles,
    followUps,
    resetVisaDatabase,
    resetStayPermitReminder,
    resetFollowUpManagement,
  } = useData();

  const [selectedModule, setSelectedModule] = useState<ResetModuleKey | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string;
  } | null>(null);

  // Strict guard: Only Super Admin (raychiko83@gmail.com verified) may view or run resets
  if (!isSuperAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center max-w-xl mx-auto shadow-xs space-y-3">
        <div className="w-14 h-14 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-gray-900">Akses Ditolak — Super Admin Only</h3>
        <p className="text-xs text-gray-600 leading-relaxed">
          Modul <strong>Reset Data</strong> hanya dapat diakses dan dijalankan oleh akun{' '}
          <span className="font-mono font-bold text-[#133D3D]">SUPER ADMIN</span> ({SUPER_ADMIN_EMAIL}).
          Admin biasa dan Customer Service tidak memiliki otorisasi untuk modul ini.
        </p>
      </div>
    );
  }

  const getAffectedCount = (key: ResetModuleKey): number => {
    switch (key) {
      case 'VISA_DATABASE':
        return clients.length;
      case 'STAY_PERMIT_REMINDER':
        return activeReminders.length;
      case 'FOLLOW_UP_MANAGEMENT':
        return followUpCycles.length + followUps.length;
    }
  };

  const modules: ModuleConfig[] = [
    {
      key: 'VISA_DATABASE',
      title: '1. Reset Visa Database',
      subtitle: 'Menghapus seluruh data client & permohonan visa di Master Data (visaClients).',
      buttonLabel: 'Reset Visa Database',
      icon: Database,
      accentBg: 'bg-rose-50',
      accentBorder: 'border-rose-200',
      accentText: 'text-rose-800',
      impactItems: [
        `Menghapus permanen ${clients.length} record client pada collection visaClients.`,
        `Membersihkan referensi followUpCycles (${followUpCycles.length}) dan followUpHistory (${followUps.length}) agar tidak menjadi data yatim (orphan).`,
        'Daftar Stay Permit Reminder dan Follow Up Management otomatis ikut kosong karena sumber data utama dihapus.',
      ],
      preservedItems: [
        'Akun Admin, Super Admin, dan akun Customer Service (users & admins).',
        'Pengaturan Visa Services, Master Data dropdown, dan Reminder Settings.',
        'Seluruh catatan Audit Log / Activity Log (termasuk log aksi Reset ini).',
      ],
    },
    {
      key: 'STAY_PERMIT_REMINDER',
      title: '2. Reset Stay Permit Reminder',
      subtitle: 'Mereset penanda/stage reminder dan menghitung ulang antrean reminder dari Visa Database.',
      buttonLabel: 'Reset Stay Permit Reminder',
      icon: BellOff,
      accentBg: 'bg-amber-50',
      accentBorder: 'border-amber-200',
      accentText: 'text-amber-800',
      impactItems: [
        `Mereset penanda reminderStage & timestamp reset pada ${clients.length} data client.`,
        `Menghitung ulang ${activeReminders.length} antrean Stay Permit Reminder berdasarkan tanggal Stay Permit terbaru (WITA) & Reminder Settings.`,
        'Client yang sedang aktif di Follow Up Management atau sudah Closed tetap tidak digandakan.',
      ],
      preservedItems: [
        'Seluruh data master client di Visa Database tetap utuh.',
        'Seluruh data antrean & riwayat komunikasi di Follow Up Management tetap utuh.',
        'Pengaturan sistem, akun pengguna, dan Audit Log tetap tersimpan.',
      ],
    },
    {
      key: 'FOLLOW_UP_MANAGEMENT',
      title: '3. Reset Follow Up Management',
      subtitle: 'Menghapus seluruh siklus & riwayat follow-up serta mengembalikan perhitungan reminder client.',
      buttonLabel: 'Reset Follow Up Management',
      icon: PhoneOff,
      accentBg: 'bg-orange-50',
      accentBorder: 'border-orange-200',
      accentText: 'text-orange-800',
      impactItems: [
        `Menghapus ${followUpCycles.length} siklus aktif/selesai pada collection followUpCycles.`,
        `Menghapus ${followUps.length} log komunikasi pada collection followUpHistory.`,
        `Mereset pointer follow-up pada ${clients.length} record Visa Database sehingga client yang masih masuk masa reminder otomatis tampil kembali di Stay Permit Reminder.`,
      ],
      preservedItems: [
        'Seluruh data master client & paspor di Visa Database tetap utuh.',
        'Akun Admin, Super Admin, dan akun Customer Service tetap utuh.',
        'Pengaturan Visa Services, Master Data, Reminder Settings, dan Audit Log tetap terjaga.',
      ],
    },
  ];

  const activeConfig = modules.find((m) => m.key === selectedModule) || null;

  const handleOpenConfirm = (key: ResetModuleKey) => {
    setSelectedModule(key);
    setConfirmText('');
    setFeedback(null);
  };

  const handleCloseConfirm = () => {
    if (isProcessing) return;
    setSelectedModule(null);
    setConfirmText('');
  };

  const handleExecuteReset = async () => {
    if (!selectedModule || confirmText.trim() !== 'RESET') return;

    setIsProcessing(true);
    setFeedback(null);
    try {
      let result: ResetResult;
      if (selectedModule === 'VISA_DATABASE') {
        result = await resetVisaDatabase();
      } else if (selectedModule === 'STAY_PERMIT_REMINDER') {
        result = await resetStayPermitReminder();
      } else {
        result = await resetFollowUpManagement();
      }

      setFeedback({
        type: 'success',
        message: `Berhasil menjalankan ${activeConfig?.title || selectedModule}.`,
        details: `${result.details} (Total dokumen diproses: ${result.processedCount})`,
      });
      setSelectedModule(null);
      setConfirmText('');
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: 'Proses Reset Data gagal dijalankan.',
        details: err?.message || 'Terjadi kesalahan saat menghubungi Firestore.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Top Warning Banner */}
      <div className="bg-white rounded-2xl border border-rose-300 p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-[#133D3D]">
                  Modul Reset Data Terpisah — Zona Otorisasi Super Admin
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#133D3D] text-[#D6C3A2] uppercase tracking-wider">
                  SUPER ADMIN ONLY
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                Login aktif terverifikasi sebagai{' '}
                <span className="font-semibold text-[#133D3D]">
                  {userProfile?.displayName || SUPER_ADMIN_EMAIL}
                </span>
                . Setiap modul dapat di-reset secara terpisah tanpa menghapus konfigurasi sistem, akun staf, maupun
                Audit Log.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 shadow-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold text-xs">{feedback.message}</p>
              {feedback.details && <p className="text-[11px] mt-0.5 opacity-90">{feedback.details}</p>}
            </div>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-gray-500 hover:text-gray-800 p-1 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 Independent Module Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {modules.map((mod) => {
          const Icon = mod.icon;
          const count = getAffectedCount(mod.key);
          return (
            <div
              key={mod.key}
              className="bg-white rounded-2xl border border-[#D6C3A2] shadow-xs flex flex-col justify-between overflow-hidden"
            >
              <div className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className={`p-2.5 rounded-xl border ${mod.accentBg} ${mod.accentBorder} ${mod.accentText}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-gray-400 block">
                      Total Data Terkait
                    </span>
                    <span className="text-lg font-extrabold text-[#133D3D]">{count}</span>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-sm text-[#133D3D]">{mod.title}</h4>
                  <p className="text-[11px] text-gray-600 mt-1 leading-relaxed">{mod.subtitle}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                    Dampak Tindakan:
                  </p>
                  <ul className="space-y-1 text-[11px] text-gray-700 list-disc pl-4">
                    {mod.impactItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-gray-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Data Tetap Aman (Tidak Dihapus):
                  </p>
                  <ul className="space-y-1 text-[11px] text-gray-600 list-disc pl-4">
                    {mod.preservedItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-4 bg-[#FDF7EB]/60 border-t border-[#D6C3A2]/50">
                <button
                  onClick={() => handleOpenConfirm(mod.key)}
                  className="w-full py-2.5 px-4 bg-rose-700 hover:bg-rose-800 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{mod.buttonLabel}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Confirmation Modal */}
      {activeConfig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border-2 border-rose-400 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-rose-700 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-200 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm">Konfirmasi Irreversibel — {activeConfig.title}</h3>
                  <p className="text-[11px] text-rose-100">Otorisasi Super Admin: {SUPER_ADMIN_EMAIL}</p>
                </div>
              </div>
              <button
                onClick={handleCloseConfirm}
                disabled={isProcessing}
                className="p-1 text-rose-100 hover:text-white rounded-lg disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
                <p className="font-bold text-xs mb-1">
                  Perkiraan Data Terdampak: {getAffectedCount(activeConfig.key)} record/entri
                </p>
                <p className="text-[11px] leading-relaxed">
                  Tindakan ini <strong>tidak dapat dibatalkan (irreversible)</strong>. Seluruh proses eksekusi dan
                  identitas eksekutor akan dicatat secara permanen ke dalam <strong>Audit Log</strong>.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#133D3D]">Rincian Dampak Modul:</p>
                <ul className="space-y-1 text-[11px] text-gray-700 list-disc pl-4">
                  {activeConfig.impactItems.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-gray-100 space-y-2">
                <label className="block text-xs font-bold text-gray-800">
                  Ketik <span className="font-mono text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">RESET</span> untuk
                  mengaktifkan konfirmasi:
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  disabled={isProcessing}
                  placeholder="Ketik RESET"
                  autoFocus
                  className="w-full px-3.5 py-2.5 text-xs font-mono font-bold border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleCloseConfirm}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-40"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isProcessing || confirmText.trim() !== 'RESET'}
                  onClick={handleExecuteReset}
                  className="px-5 py-2.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-2 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses Reset...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Konfirmasi {activeConfig.buttonLabel}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
