import React, { useState, useEffect } from "react";
import { 
  Settings, 
  Save, 
  ShieldCheck, 
  School, 
  UserCheck, 
  Trash2, 
  ShieldAlert, 
  KeyRound,
  Cloud,
  Smartphone,
  RefreshCw,
  CheckCircle2,
  HardDrive,
  Download,
  Upload,
  Eye,
  EyeOff,
  Sparkles,
  ExternalLink
} from "lucide-react";
import { Pengaturan, Siswa, Mapel, DataNilai } from "../types";
import {
  savePengaturan,
  syncAllLocalDataToFirestore,
  getPersonalGeminiApiKey,
  savePersonalGeminiApiKey,
  clearPersonalGeminiApiKey
} from "../lib/firebase";
import { notifySimpanSuccess, notifySimpanError } from "../lib/swal";
import { BackupPenilaianModal } from "./BackupPenilaianModal";

interface PengaturanViewProps {
  config: Pengaturan;
  onNavigateToReset?: () => void;
  nilaiList?: DataNilai[];
  siswaList?: Siswa[];
  mapelList?: Mapel[];
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({ 
  config, 
  onNavigateToReset,
  nilaiList = [],
  siswaList = [],
  mapelList = []
}) => {
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [personalGeminiKey, setPersonalGeminiKey] = useState<string>(() => getPersonalGeminiApiKey());
  const [hasSavedGeminiKey, setHasSavedGeminiKey] = useState<boolean>(() => Boolean(getPersonalGeminiApiKey()));
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [form, setForm] = useState<Pengaturan>({
    Nama_Guru: "",
    NIP_Guru: "",
    Pemerintah: "PEMERINTAH PROVINSI",
    Nama_Sekolah: "",
    Alamat_Sekolah: "",
    Nama_Kepsek: "",
    NIP_Kepsek: "",
    Tempat_Tanda_Tangan: "",
    Logo_Kiri: "https://lh3.googleusercontent.com/d/19TVwFRIp_t7sHTMntziM9SgZVoJAkhQU",
    Logo_Kanan: "https://lh3.googleusercontent.com/d/19TVwFRIp_t7sHTMntziM9SgZVoJAkhQU"
  });

  useEffect(() => {
    if (config) {
      setForm({
        Nama_Guru: config.Nama_Guru || "",
        NIP_Guru: config.NIP_Guru || "",
        Pemerintah: config.Pemerintah || "PEMERINTAH PROVINSI",
        Nama_Sekolah: config.Nama_Sekolah || "",
        Alamat_Sekolah: config.Alamat_Sekolah || "",
        Nama_Kepsek: config.Nama_Kepsek || "",
        NIP_Kepsek: config.NIP_Kepsek || "",
        Tempat_Tanda_Tangan: config.Tempat_Tanda_Tangan || "",
        Logo_Kiri: config.Logo_Kiri || "https://lh3.googleusercontent.com/d/19TVwFRIp_t7sHTMntziM9SgZVoJAkhQU",
        Logo_Kanan: config.Logo_Kanan || "https://lh3.googleusercontent.com/d/19TVwFRIp_t7sHTMntziM9SgZVoJAkhQU"
      });
    }
  }, [config]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;
    setForm((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = personalGeminiKey.trim();
    if (trimmedKey) {
      if (trimmedKey.length < 20 || !/^[\w-]+$/.test(trimmedKey)) {
        notifySimpanError("Format Gemini API Key tidak valid. Pastikan menyalin kunci lengkap dari Google AI Studio (diawali AIza...).");
        return;
      }
      savePersonalGeminiApiKey(trimmedKey);
      setPersonalGeminiKey(trimmedKey);
      setHasSavedGeminiKey(true);
    } else if (hasSavedGeminiKey) {
      clearPersonalGeminiApiKey();
      setHasSavedGeminiKey(false);
    }

    try {
      await savePengaturan(form);
      notifySimpanSuccess("Pengaturan profil & nama guru berhasil disimpan ke Cloud Firebase!");
    } catch (err: any) {
      notifySimpanError(err.message || "Gagal menyimpan pengaturan.");
    }
  };

  const handleSaveGeminiKey = () => {
    const trimmed = personalGeminiKey.trim();
    if (!trimmed) {
      clearPersonalGeminiApiKey();
      setHasSavedGeminiKey(false);
      notifySimpanSuccess("Kunci API pribadi dihapus. Sistem kembali menggunakan kuota bersama server.");
      return;
    }
    if (trimmed.length < 20 || !/^[\w-]+$/.test(trimmed)) {
      notifySimpanError("Format Gemini API Key tidak valid. Pastikan menyalin kunci lengkap dari Google AI Studio (diawali AIza...).");
      return;
    }
    savePersonalGeminiApiKey(trimmed);
    setPersonalGeminiKey(trimmed);
    setHasSavedGeminiKey(true);
    notifySimpanSuccess("Kunci API Gemini pribadi berhasil diaktifkan di perangkat ini!");
  };

  const handleClearGeminiKey = () => {
    clearPersonalGeminiApiKey();
    setPersonalGeminiKey("");
    setHasSavedGeminiKey(false);
    notifySimpanSuccess("Kembali menggunakan kuota AI bersama milik sekolah.");
  };

  const handleSyncToCloud = async () => {
    setIsSyncing(true);
    try {
      // First save current form
      await savePengaturan(form);
      const res = await syncAllLocalDataToFirestore();
      setSyncDone(true);
      notifySimpanSuccess(
        `Berhasil menyinkronkan data (${res.syncedCount} item) ke Cloud Firebase! Sekarang saat Anda membuka aplikasi di Handphone (HP), nama user dan seluruh daftar siswa akan otomatis terbaca.`
      );
      setTimeout(() => setSyncDone(false), 5000);
    } catch (err: any) {
      notifySimpanError(err.message || "Gagal menyinkronkan data ke cloud.");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Kartu Sinkronisasi Multi-Perangkat (Laptop & HP) */}
      <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-emerald-500/10 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-emerald-950/40 rounded-2xl p-5 border border-blue-200 dark:border-blue-800/60 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 bg-blue-600 text-white rounded-xl shadow-md shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                  Sinkronisasi Cloud Firebase (Multi-Device: Laptop & Handphone)
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                  <Smartphone className="w-3 h-3" /> Realtime Cloud
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
                Jika Anda sebelumnya menginput daftar siswa atau nama guru di laptop dan belum terbaca saat dibuka di Handphone (HP), klik tombol di samping untuk mengunggah seluruh data laptop ke Cloud Firebase agar sinkron di semua perangkat.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSyncToCloud}
            disabled={isSyncing}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm shrink-0 transition-all cursor-pointer ${
              syncDone
                ? "bg-emerald-600 text-white"
                : "bg-blue-600 hover:bg-blue-700 text-white"
            } disabled:opacity-50`}
          >
            {isSyncing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Menyinkronkan ke Cloud...</span>
              </>
            ) : syncDone ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Tersinkron ke Cloud!</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Sinkronkan Data ke Cloud (HP)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Kartu Backup & Salinan Data Penilaian (.JSON & Google Drive) */}
      <div className="bg-white dark:bg-[#131824] rounded-2xl p-5 border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 bg-teal-50 dark:bg-teal-950/50 text-[#0d7480] dark:text-teal-400 rounded-xl border border-teal-200/80 dark:border-teal-800 shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[#1f3038] dark:text-white">
                  Cadangan &amp; Salinan Data Penilaian (.JSON &amp; Google Drive)
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  <Cloud className="w-3 h-3" /> Backup Mandiri
                </span>
              </div>
              <p className="text-xs text-[#51636c] dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                Unduh salinan file <code>.json</code> seluruh data penilaian (Sumatif 50%, UTS 35%, UAS 15%) ke komputer/HP lokal Anda, simpan ke Google Drive pribadi, atau pulihkan data kapan saja.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsBackupModalOpen(true)}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-xs shrink-0 transition-colors cursor-pointer bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white min-h-[42px]"
          >
            <HardDrive className="w-4 h-4" />
            <span>Buka Pusat Backup &amp; Restore</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-6">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600" />
            Pengaturan Profil Guru & Kop Sekolah
          </h2>
          <p className="text-xs text-slate-500">
            Data ini digunakan secara otomatis pada Kop Surat Laporan PDF, Kartu Pelajar, dan Nama Penandatangan.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Box 1: Identitas Guru */}
            <div className="p-5 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="font-bold text-xs uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-2 border-b pb-2">
                <ShieldCheck className="w-4 h-4" />
                Identitas Guru Pengampu
              </h3>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nama Guru Lengkap & Gelar</label>
                <input
                  type="text"
                  id="Nama_Guru"
                  value={form.Nama_Guru}
                  onChange={handleChange}
                  placeholder="Contoh: Budi Santoso, S.Pd., M.Pd."
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">NIP Guru</label>
                <input
                  type="text"
                  id="NIP_Guru"
                  value={form.NIP_Guru}
                  onChange={handleChange}
                  placeholder="19900101 201501 1 002"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>
            </div>

            {/* Box 2: Identitas Kepsek */}
            <div className="p-5 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="font-bold text-xs uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-2 border-b pb-2">
                <UserCheck className="w-4 h-4" />
                Identitas Kepala Sekolah
              </h3>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nama Kepala Sekolah</label>
                <input
                  type="text"
                  id="Nama_Kepsek"
                  value={form.Nama_Kepsek}
                  onChange={handleChange}
                  placeholder="Nama & Gelar Kepala Sekolah"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">NIP Kepala Sekolah</label>
                <input
                  type="text"
                  id="NIP_Kepsek"
                  value={form.NIP_Kepsek}
                  onChange={handleChange}
                  placeholder="NIP Kepala Sekolah"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Box 3: Identitas Sekolah & Kop Surat */}
          <div className="p-5 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-bold text-xs uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-2 border-b pb-2">
              <School className="w-4 h-4" />
              Identitas Sekolah & Kop Surat Laporan
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Pemerintah Prov / Kab / Kota</label>
                <input
                  type="text"
                  id="Pemerintah"
                  value={form.Pemerintah}
                  onChange={handleChange}
                  placeholder="PEMERINTAH PROVINSI / KABUPATEN"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nama Resmi Sekolah</label>
                <input
                  type="text"
                  id="Nama_Sekolah"
                  value={form.Nama_Sekolah}
                  onChange={handleChange}
                  placeholder="SMA NEGERI 1 KOTA"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Alamat Lengkap & Telepon Sekolah</label>
                <input
                  type="text"
                  id="Alamat_Sekolah"
                  value={form.Alamat_Sekolah}
                  onChange={handleChange}
                  placeholder="Jalan Pendidikan No. 1, Telp: 021-xxxxxx"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Kota / Tempat Tanda Tangan Laporan</label>
                <input
                  type="text"
                  id="Tempat_Tanda_Tangan"
                  value={form.Tempat_Tanda_Tangan}
                  onChange={handleChange}
                  placeholder="Contoh: Bandung / Jakarta"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">URL Logo Sekolah (Opsional)</label>
                <input
                  type="text"
                  id="Logo_Kanan"
                  value={form.Logo_Kanan}
                  onChange={handleChange}
                  placeholder="Link gambar HTTPS logo"
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Box 4A: Kunci API Gemini Pribadi (Opsional — Bebas Antrean AI) */}
          <div className="p-5 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-[#d8e1e6] dark:border-slate-700/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/80 pb-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-[#0d7480] dark:text-teal-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
                Kunci API Gemini Pribadi (Opsional — Bebas Antrean AI)
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  hasSavedGeminiKey
                    ? "bg-teal-50 dark:bg-teal-950/70 text-[#0d7480] dark:text-teal-300 border-teal-200 dark:border-teal-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                }`}
              >
                {hasSavedGeminiKey ? "Kuota Pribadi Aktif" : "Kuota Bersama Server"}
              </span>
            </div>

            <p className="text-xs text-[#51636c] dark:text-slate-300 leading-relaxed">
              Kosongkan untuk memakai kuota AI bersama sekolah. Isi dengan API Key gratis dari akun Google pribadi Anda bila aplikasi dipakai serentak saat pelatihan agar tidak pernah antre kuota. Kunci disimpan privat hanya di browser perangkat ini dan tidak disinkronkan ke Cloud maupun ekspor JSON.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showGeminiKey ? "text" : "password"}
                  id="personalGeminiApiKey"
                  value={personalGeminiKey}
                  onChange={(e) => setPersonalGeminiKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="AIzaSy... (opsional)"
                  className="w-full pr-10 pl-3 py-2 text-xs font-mono border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 outline-none focus:border-[#0d7480] dark:focus:border-teal-500"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  aria-label={showGeminiKey ? "Sembunyikan API Key" : "Tampilkan API Key"}
                  className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveGeminiKey}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white transition-colors shrink-0 cursor-pointer"
              >
                Simpan Kunci AI
              </button>

              {hasSavedGeminiKey && (
                <button
                  type="button"
                  onClick={handleClearGeminiKey}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                >
                  Hapus Kunci
                </button>
              )}
            </div>

            <div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0d7480] dark:text-teal-400 hover:underline"
              >
                <span>Ambil API Key Gratis di Google AI Studio</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Box 4: Status Akses Aplikasi */}
          <div className="p-5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 space-y-3">
            <h3 className="font-bold text-xs uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-2 border-b border-emerald-200 dark:border-emerald-800 pb-2">
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Status Autentikasi &amp; Isolasi Data Guru
            </h3>

            <p className="text-xs text-slate-700 dark:text-slate-300">
              Setiap guru masuk menggunakan akun Firebase Auth (Google atau Email) sehingga seluruh data siswa, nilai, absensi, dan perangkat ajar tersimpan terisolasi aman per akun pada <code className="font-mono text-[11px]">users/&#123;uid&#125;</code>.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-6 rounded-xl text-xs flex items-center space-x-2 shadow-md cursor-pointer transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Pengaturan ke Firebase</span>
            </button>
          </div>
        </form>

        {/* Zona Bahaya / Reset Total */}
        {onNavigateToReset && (
          <div className="pt-6 border-t border-red-200 dark:border-red-900/50 space-y-3">
            <div className="flex items-center justify-between p-4 bg-red-50 dark:bg-red-950/40 rounded-2xl border border-red-200 dark:border-red-900/40">
              <div className="space-y-1">
                <h4 className="text-xs font-black text-red-900 dark:text-red-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  ZONA BAHAYA: Hapus / Kosongkan Semua Isi Database
                </h4>
                <p className="text-[11px] text-red-700 dark:text-red-300 font-medium">
                  Hapus secara permanen seluruh siswa, absensi, nilai, agenda, bimbingan, dan data sekolah untuk digunakan dari nol.
                </p>
              </div>

              <button
                type="button"
                onClick={onNavigateToReset}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs flex items-center space-x-1.5 shadow-md shrink-0 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Buka Menu Hapus Database</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Backup Penilaian (.JSON & Google Drive) */}
      <BackupPenilaianModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        nilaiList={nilaiList}
        siswaList={siswaList}
        mapelList={mapelList}
        config={config}
      />
    </div>
  );
};
