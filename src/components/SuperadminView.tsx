import React, { useState, useEffect } from "react";
import { 
  Crown, 
  ShieldAlert, 
  Users, 
  Building2, 
  Mail, 
  BookOpen, 
  Eye, 
  Trash2, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  KeyRound, 
  Sparkles, 
  Activity, 
  Database, 
  Download, 
  ExternalLink,
  Search,
  UserCheck,
  UserX,
  ArrowRight,
  Cpu,
  ShieldCheck
} from "lucide-react";
import Swal from "sweetalert2";
import { GuruUser, Siswa, Mapel } from "../types";
import { 
  getAllRegisteredTeachers, 
  updateTeacherRole, 
  deleteTeacherProfile,
  setActiveUserId,
  getActiveUserId,
  getSuperAdminPasskey
} from "../lib/firebase";

interface SuperadminViewProps {
  currentUser: GuruUser;
  onSwitchWorkspace?: (teacher: GuruUser | null) => void;
  activeInspectedTeacher?: GuruUser | null;
  onNavigateTab?: (tabId: string) => void;
}

export const SuperadminView: React.FC<SuperadminViewProps> = ({
  currentUser,
  onSwitchWorkspace,
  activeInspectedTeacher,
  onNavigateTab
}) => {
  // State filters & search
  const [teachers, setTeachers] = useState<GuruUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Load registered teachers
  const loadTeachers = async () => {
    setLoading(true);
    try {
      const list = await getAllRegisteredTeachers();
      // Ensure superadmin himself is in list if not returned
      const exists = list.some(t => t.uid === currentUser.uid);
      if (!exists && currentUser.role === "superadmin") {
        list.unshift(currentUser);
      }
      setTeachers(list);
    } catch (err) {
      console.error("Error loading teachers:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTeachers();
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadTeachers();
  };

  // Filter teachers by search query
  const filteredTeachers = teachers.filter((t) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (t.displayName || "").toLowerCase().includes(q) ||
      (t.email || "").toLowerCase().includes(q) ||
      (t.nip || "").toLowerCase().includes(q) ||
      (t.sekolah || "").toLowerCase().includes(q) ||
      (t.mapelUtama || "").toLowerCase().includes(q)
    );
  });

  // Handle Switch Workspace
  const handleInspect = (teacher: GuruUser) => {
    if (activeInspectedTeacher?.uid === teacher.uid) {
      // Revert to master workspace
      if (onSwitchWorkspace) onSwitchWorkspace(null);
      Swal.fire({
        icon: "info",
        title: "Kembali ke Master Workspace",
        text: "Anda telah kembali ke ruang kerja utama Superadmin.",
        timer: 1800,
        showConfirmButton: false,
        background: "#0f172a",
        color: "#f8fafc"
      });
      return;
    }

    if (onSwitchWorkspace) {
      onSwitchWorkspace(teacher);
    }
    Swal.fire({
      icon: "success",
      title: "Workspace Dialihkan!",
      html: `Anda sekarang sedang menginspeksi workspace milik <b>${teacher.displayName}</b> (${teacher.sekolah || "Sekolah"}).<br/><small class="text-slate-400">Anda dapat melihat siswa, jadwal, dan modul ajar guru ini secara langsung.</small>`,
      confirmButtonText: "Buka Dashboard Guru",
      confirmButtonColor: "#06b6d4",
      showCancelButton: true,
      cancelButtonText: "Tetap di Panel",
      background: "#0f172a",
      color: "#f8fafc"
    }).then((res) => {
      if (res.isConfirmed && onNavigateTab) {
        onNavigateTab("dashboard");
      }
    });
  };

  // Handle Toggle Role
  const handleToggleRole = async (teacher: GuruUser) => {
    const targetRole = teacher.role === "superadmin" ? "guru" : "superadmin";
    const confirmText = targetRole === "superadmin" 
      ? `Jadikan ${teacher.displayName} sebagai Superadmin dengan wewenang penuh?` 
      : `Cabut status Superadmin dari ${teacher.displayName}?`;

    const result = await Swal.fire({
      title: "Ubah Hak Akses?",
      text: confirmText,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Ya, Ubah Role",
      cancelButtonText: "Batal",
      confirmButtonColor: "#f59e0b",
      background: "#0f172a",
      color: "#f8fafc"
    });

    if (result.isConfirmed) {
      try {
        await updateTeacherRole(teacher.uid, targetRole);
        setTeachers(prev => prev.map(t => t.uid === teacher.uid ? { ...t, role: targetRole } : t));
        Swal.fire({
          icon: "success",
          title: "Role Diperbarui",
          text: `Status ${teacher.displayName} kini adalah: ${targetRole.toUpperCase()}`,
          timer: 2000,
          showConfirmButton: false,
          background: "#0f172a",
          color: "#f8fafc"
        });
      } catch (err: any) {
        Swal.fire({
          icon: "error",
          title: "Gagal Mengubah Role",
          text: err?.message || "Terjadi kendala saat update ke database.",
          background: "#0f172a",
          color: "#f8fafc"
        });
      }
    }
  };

  // Handle Delete Teacher
  const handleDeleteTeacher = async (teacher: GuruUser) => {
    if (teacher.uid === currentUser.uid) {
      Swal.fire({
        icon: "warning",
        title: "Tindakan Ditolak",
        text: "Anda tidak dapat menghapus akun Anda sendiri saat sedang aktif.",
        background: "#0f172a",
        color: "#f8fafc"
      });
      return;
    }

    const result = await Swal.fire({
      title: "Hapus Akun Guru?",
      html: `Apakah Anda yakin ingin menghapus profil guru <b>${teacher.displayName}</b>?<br/><span class="text-xs text-red-400">Tindakan ini akan menghapus data pendaftaran guru dari sistem.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      confirmButtonText: "Ya, Hapus Akun",
      cancelButtonText: "Batal",
      background: "#0f172a",
      color: "#f8fafc"
    });

    if (result.isConfirmed) {
      try {
        await deleteTeacherProfile(teacher.uid);
        setTeachers(prev => prev.filter(t => t.uid !== teacher.uid));
        Swal.fire({
          icon: "success",
          title: "Akun Dihapus",
          text: `Profil ${teacher.displayName} berhasil dihapus dari sistem.`,
          timer: 1800,
          showConfirmButton: false,
          background: "#0f172a",
          color: "#f8fafc"
        });
      } catch (err: any) {
        Swal.fire({
          icon: "error",
          title: "Gagal Menghapus",
          text: err?.message || "Terjadi kesalahan saat menghapus data.",
          background: "#0f172a",
          color: "#f8fafc"
        });
      }
    }
  };

  // Handle Export Backup
  const handleExportBackup = () => {
    const backupData = {
      exportedAt: new Date().toISOString(),
      superadmin: currentUser.displayName,
      teachersCount: teachers.length,
      teachers: teachers
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `edufutura_master_backup_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in font-sans">
      {/* Top Banner: Active Inspected Teacher Alert */}
      {activeInspectedTeacher && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                Mode Inspeksi Workspace Aktif
              </p>
              <h4 className="text-sm sm:text-base font-bold text-[#1f3038] dark:text-white">
                Sedang Mengakses: {activeInspectedTeacher.displayName} &bull; {activeInspectedTeacher.sekolah || "Sekolah"}
              </h4>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleInspect(activeInspectedTeacher)}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors cursor-pointer flex items-center justify-center space-x-1.5 shrink-0 min-h-[40px]"
          >
            <span>Kembali ke Workspace Utama</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Superadmin Hero Card */}
      <div className="rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 p-6 sm:p-7 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold">
              <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Superadmin &bull; Panel Kontrol</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#1f3038] dark:text-white">
              Pusat Kontrol Superadmin
            </h1>

            <p className="text-xs sm:text-sm text-[#51636c] dark:text-slate-400 leading-relaxed">
              Selamat datang, <span className="font-semibold text-[#1f3038] dark:text-white">{currentUser.displayName}</span>.
              Pantau daftar guru terdaftar, inspeksi ruang kerja, ekspor cadangan JSON, dan kelola hak akses sistem.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="px-4 py-2.5 rounded-xl bg-[#ecf0f2] hover:bg-[#dfe6ea] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#d8e1e6] dark:border-slate-700 text-[#1f3038] dark:text-slate-100 text-xs font-semibold transition-colors flex items-center space-x-2 cursor-pointer disabled:opacity-50 min-h-[42px]"
            >
              <RefreshCw className={`w-4 h-4 text-[#0d7480] dark:text-teal-400 ${refreshing ? "animate-spin" : ""}`} />
              <span>Segarkan Data</span>
            </button>

            <button
              type="button"
              onClick={handleExportBackup}
              className="px-4 py-2.5 rounded-xl bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-xs shadow-xs transition-colors flex items-center space-x-2 cursor-pointer min-h-[42px]"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Backup JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Guru */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#51636c] dark:text-slate-400 uppercase tracking-wider">
                Total Guru Terdaftar
              </p>
              <h3 className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white mt-1 tabular-nums">
                {teachers.length} <span className="text-xs font-normal text-[#51636c] dark:text-slate-400">Akun</span>
              </h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-[#0d7480] dark:text-teal-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center text-[11px] text-emerald-600 dark:text-emerald-400 font-medium space-x-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Isolasi akun guru aktif</span>
          </div>
        </div>

        {/* Metric 2: Superadmin Count */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#51636c] dark:text-slate-400 uppercase tracking-wider">
                Pengelola Superadmin
              </p>
              <h3 className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white mt-1 tabular-nums">
                {teachers.filter(t => t.role === "superadmin").length || 1} <span className="text-xs font-normal text-[#51636c] dark:text-slate-400">Otoritas</span>
              </h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center text-[11px] text-[#0d7480] dark:text-teal-400 font-medium space-x-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Akses Penuh Pengelola</span>
          </div>
        </div>

        {/* Metric 3: Database Engine */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#51636c] dark:text-slate-400 uppercase tracking-wider">
                Status Penyimpanan
              </p>
              <h3 className="text-lg sm:text-xl font-display font-bold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Aktif
              </h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Database className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            Auto Long-Polling active
          </div>
        </div>

        {/* Metric 4: AI Model Engine */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 shadow-sm relative overflow-hidden group hover:border-pink-500/40 transition-all">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                AI Generation Engine
              </p>
              <h3 className="text-lg sm:text-xl font-display font-black text-slate-900 dark:text-white mt-1">
                Gemini 2.5 Flash
              </h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-pink-500/10 text-pink-500 flex items-center justify-center font-bold">
              <Cpu className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-3 flex items-center text-[11px] text-pink-600 dark:text-pink-400 font-semibold space-x-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Deep Learning Modul Merdeka</span>
          </div>
        </div>
      </div>

      {/* Main Content: Teachers Management Table & Passkey Config */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols): Registered Teachers Table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200 dark:border-white/10 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-amber-500" />
                  <span>Daftar Seluruh Guru Terdaftar</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Klik <b>Inspeksi Workspace</b> untuk melihat data langsung dari sudut pandang guru bersangkutan.
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari guru, NIP, sekolah..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-white/10 rounded-xl text-xs outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Table */}
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center space-y-3">
                <div className="w-8 h-8 border-3 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
                <p className="text-xs text-slate-400 font-mono">Memuat database seluruh guru...</p>
              </div>
            ) : filteredTeachers.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <Users className="w-10 h-10 mx-auto text-slate-500 opacity-50" />
                <p className="text-xs font-semibold">Tidak ada akun guru yang cocok dengan pencarian.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-400 font-mono text-[10.5px] uppercase">
                      <th className="py-3 px-3">Guru &amp; Akun</th>
                      <th className="py-3 px-3">Sekolah / Mapel</th>
                      <th className="py-3 px-3 text-center">Role</th>
                      <th className="py-3 px-3 text-right">Aksi Superadmin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {filteredTeachers.map((teacher) => {
                      const isSelf = teacher.uid === currentUser.uid;
                      const isInspected = activeInspectedTeacher?.uid === teacher.uid;
                      const isSuper = teacher.role === "superadmin";

                      return (
                        <tr 
                          key={teacher.uid}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                            isInspected ? "bg-amber-500/10 dark:bg-amber-500/10" : ""
                          }`}
                        >
                          {/* Nama & Email */}
                          <td className="py-3.5 px-3">
                            <div className="flex items-center space-x-2.5">
                              {teacher.photoURL ? (
                                <img 
                                  src={teacher.photoURL} 
                                  alt={teacher.displayName || "Guru"} 
                                  className="w-9 h-9 rounded-xl object-cover ring-1 ring-slate-300 dark:ring-white/10 shrink-0" 
                                />
                              ) : (
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-white shadow-xs shrink-0 ${
                                  isSuper 
                                    ? "bg-gradient-to-tr from-amber-600 to-orange-500" 
                                    : "bg-gradient-to-tr from-cyan-600 to-indigo-600"
                                }`}>
                                  {(teacher.displayName || "G").charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center space-x-1.5">
                                  <h4 className="font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                                    {teacher.displayName || "Guru Tanpa Nama"}
                                  </h4>
                                  {isSelf && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 font-mono font-bold">
                                      Anda
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[160px]">
                                  {teacher.email || "Email tidak disetel"}
                                </p>
                                {teacher.nip && (
                                  <p className="text-[10px] text-slate-400 font-mono">
                                    NIP: {teacher.nip}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Sekolah & Mapel */}
                          <td className="py-3.5 px-3">
                            <p className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[170px]">
                              {teacher.sekolah || "Sekolah Belum Diatur"}
                            </p>
                            <p className="text-[11px] text-cyan-600 dark:text-cyan-400 font-medium truncate max-w-[170px]">
                              {teacher.mapelUtama || "Semua Mata Pelajaran"}
                            </p>
                          </td>

                          {/* Role Badge */}
                          <td className="py-3.5 px-3 text-center">
                            {isSuper ? (
                              <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                <Crown className="w-3 h-3 text-amber-500" />
                                <span>Superadmin</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                Guru
                              </span>
                            )}
                          </td>

                          {/* Aksi */}
                          <td className="py-3.5 px-3 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              {/* Tombol Inspeksi */}
                              <button
                                type="button"
                                onClick={() => handleInspect(teacher)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition-all cursor-pointer ${
                                  isInspected
                                    ? "bg-amber-500 text-slate-950 shadow-md font-bold"
                                    : "bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30"
                                }`}
                                title={isInspected ? "Lepas inspeksi" : "Inspeksi workspace guru ini"}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{isInspected ? "Sedang Diinspeksi" : "Inspeksi"}</span>
                              </button>

                              {/* Toggle Role */}
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleRole(teacher)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                  title={isSuper ? "Turunkan ke Guru biasa" : "Naikkan jadi Superadmin"}
                                >
                                  {isSuper ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                                </button>
                              )}

                              {/* Hapus Akun */}
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTeacher(teacher)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                  title="Hapus akun guru ini"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Passkey Management & Diagnostic Tools */}
        <div className="space-y-4">
          {/* Card 1: Status Otoritas Superadmin & Keamanan Akun */}
          <div className="bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200 dark:border-white/10 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center space-x-2 pb-2 border-b border-slate-100 dark:border-white/10">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                Otoritas &amp; Keamanan Akun
              </h3>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Otoritas Superadmin diverifikasi langsung oleh <b>Firebase Authentication</b> dan <b>Cloud Firestore Rules</b> (Role-Based Access Control).
            </p>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-white/10 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Akun Aktif:</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]" title={currentUser.email || currentUser.displayName || ""}>
                  {currentUser.email || currentUser.displayName || "Superadmin"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-white/10 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Tingkat Hak Akses:</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-mono font-bold border border-amber-500/30 text-[10.5px]">
                  ROOT SUPERADMIN
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-white/10 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Master Passkey Lokal:</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {getSuperAdminPasskey()}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-white/10 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Keamanan Rules:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Isolasi Aktif
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              💡 <b>Tips Pengelolaan:</b> Anda dapat mengangkat guru menjadi Superadmin atau mengembalikannya ke Guru biasa melalui tombol di tabel di samping.
            </div>
          </div>

          {/* Card 2: Sistem Diagnostik & Arsitektur */}
          <div className="bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200 dark:border-white/10 p-5 sm:p-6 shadow-sm space-y-3">
            <div className="flex items-center space-x-2 pb-2 border-b border-slate-100 dark:border-white/10">
              <Activity className="w-5 h-5 text-cyan-500" />
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                Integritas Keamanan &amp; Data
              </h3>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <div className="flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <b>Sub-Collection Isolation:</b> Data siswa, nilai, dan absensi diatur per `users/{`{userId}`}` sehingga privasi tiap guru terjamin 100%.
                </span>
              </div>
              <div className="flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <b>Firestore Security Rules:</b> Validasi schema ketat dengan pembatasan izin penghapusan master dokumen konfigurasi.
                </span>
              </div>
              <div className="flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <b>Offline-First Cache:</b> Sinkronisasi lokal tanpa jeda (*zero latency*) saat koneksi internet sekolah melambat.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperadminView;
