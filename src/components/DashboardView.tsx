import React, { useState } from "react";
import {
  Users,
  School,
  BookOpen,
  ClipboardCheck,
  Wand2,
  Calendar,
  TrendingUp,
  QrCode,
  GraduationCap,
  BookMarked,
  HeartHandshake,
  Bot,
  FileText,
  ArrowRight,
  Calculator,
  Compass,
  FileCheck,
  Clock,
  CheckCircle2
} from "lucide-react";
import { Siswa, Mapel, LogAbsensi, DataNilai, Jadwal } from "../types";
import { AnalisisPerkembanganSiswa } from "./AnalisisPerkembanganSiswa";
import { RincianNilaiSiswaModal } from "./RincianNilaiSiswaModal";
import { RankingSiswaDashboard } from "./RankingSiswaDashboard";
import { categorizeJenisPenilaian } from "../utils/penilaianHelper";
import { getPerangkatSyncData } from "../utils/perangkatSyncHelper";

interface DashboardViewProps {
  siswaList: Siswa[];
  mapelList: Mapel[];
  absensiList: LogAbsensi[];
  nilaiList: DataNilai[];
  jadwalList: Jadwal[];
  onNavigate: (tab: string) => void;
  onOpenWelcomeGuide?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  siswaList,
  mapelList,
  absensiList,
  nilaiList,
  jadwalList,
  onNavigate,
  onOpenWelcomeGuide
}) => {
  const [isRincianModalOpen, setIsRincianModalOpen] = useState(false);
  const [selectedRincianSiswaId, setSelectedRincianSiswaId] = useState<string | null>(null);
  const [selectedRincianMapel, setSelectedRincianMapel] = useState<string>("ALL");

  const handleOpenRincianModal = (siswaId: string, mapel?: string) => {
    setSelectedRincianSiswaId(siswaId);
    if (mapel) {
      setSelectedRincianMapel(mapel);
    }
    setIsRincianModalOpen(true);
  };

  // Real-time stat calculations
  const totalSiswa = siswaList.length;
  const kelasSet = new Set(siswaList.map((s) => s.kelas).filter(Boolean));
  const totalKelas = kelasSet.size;
  const totalMapel = mapelList.length;

  const todayStr = new Date().toISOString().split("T")[0];
  const todayAbsensi = absensiList.filter((a) => a.waktu === todayStr || a.tanggal === todayStr);
  let attendancePercentage = 0;
  if (todayAbsensi.length > 0) {
    const hadirCount = todayAbsensi.filter((a) => a.status === "Hadir").length;
    attendancePercentage = Math.round((hadirCount / todayAbsensi.length) * 100);
  }

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().split("T")[0];
  });

  const attendanceTrend = last7Days.map((date) => {
    const dayRecords = absensiList.filter((a) => a.waktu === date || a.tanggal === date);
    if (dayRecords.length === 0) return { date: date.slice(5), pct: 0 };
    const hadir = dayRecords.filter((a) => a.status === "Hadir").length;
    return {
      date: date.slice(5),
      pct: Math.round((hadir / dayRecords.length) * 100)
    };
  });

  // Average grade per subject (excludes bonus points 'nilai_tambah')
  const subjectAverages = mapelList.map((m) => {
    const grades = nilaiList.filter(
      (n) =>
        n.mapel === m.namaMapel &&
        n.nilai !== "" &&
        typeof n.nilai === "number" &&
        categorizeJenisPenilaian(n.jenis) !== "nilai_tambah"
    );
    if (grades.length === 0) return { name: m.namaMapel, avg: 0, count: 0 };
    const sum = grades.reduce((acc, curr) => acc + (curr.nilai as number), 0);
    return {
      name: m.namaMapel,
      avg: Math.round(sum / grades.length),
      count: grades.length
    };
  });

  // Primary daily tasks (clear visual hierarchy)
  const primaryActions = [
    {
      id: "penilaian",
      title: "Input Penilaian & Leger",
      desc: "Input nilai sumatif, UTS, UAS, Nilai Tambah, dan ekspor leger otomatis.",
      icon: GraduationCap,
      cta: "Buka penilaian"
    },
    {
      id: "modulai",
      title: "Modul Ajar & LKPD",
      desc: "Susun Formulir 015/017 Athirah & Standar Merdeka lengkap per pertemuan.",
      icon: Wand2,
      cta: "Susun modul"
    },
    {
      id: "perangkat_ai",
      title: "Generator Perangkat Ajar",
      desc: "RME, Analisis CP, TP, ATP, Prota, Prosem, dan KKTP tersinkron ke Modul Ajar.",
      icon: FileCheck,
      cta: "Buka perangkat"
    },
    {
      id: "absensi",
      title: "Presensi & Scan QR",
      desc: "Catat kehadiran harian kelas secara manual atau pindai kartu QR siswa.",
      icon: ClipboardCheck,
      cta: "Catat presensi"
    }
  ];

  // Secondary administrative & reporting tools
  const secondaryTools = [
    { id: "siswa", title: "Kelola Siswa", desc: "Data siswa, NISN & impor Excel", icon: Users },
    { id: "mapel", title: "Mata Pelajaran", desc: "Daftar mapel & semester", icon: BookOpen },
    { id: "jadwal", title: "Jadwal Mengajar", desc: "Atur jam tatap muka kelas", icon: Calendar },
    { id: "kartu", title: "Kartu QR Siswa", desc: "Cetak kartu presensi QR", icon: QrCode },
    { id: "raport", title: "Cetak Rapor", desc: "Laporan hasil belajar resmi", icon: GraduationCap },
    { id: "agenda", title: "Agenda Mengajar", desc: "Jurnal KBM harian guru", icon: BookMarked },
    { id: "bimbingan", title: "Bimbingan Wali", desc: "Catatan konseling & tindak lanjut", icon: HeartHandshake },
    { id: "asistenai", title: "Asisten Guru AI", desc: "Konsultasi pedagogi & soal", icon: Bot },
    { id: "laporan", title: "Pusat Laporan PDF", desc: "Rekap presensi, nilai & jurnal", icon: FileText }
  ];

  const todayDisplay = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const hasPerangkatData = Boolean(getPerangkatSyncData()?.daftarBab?.length);
  const setupChecklist = [
    { id: "mapel", label: "Mata Pelajaran", done: totalMapel > 0 },
    { id: "siswa", label: "Data Siswa", done: totalSiswa > 0 },
    { id: "jadwal", label: "Jadwal Mengajar", done: jadwalList.length > 0 },
    { id: "perangkat_ai", label: "Perangkat Ajar", done: hasPerangkatData }
  ];
  const completedSetupCount = setupChecklist.filter((c) => c.done).length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto w-full animate-enter">
      {/* SETUP READINESS STRIP — Shown only when initial setup steps remain */}
      {completedSetupCount < setupChecklist.length && (
        <section
          aria-label="Kesiapan ruang kerja"
          className="glass-card rounded-xl px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-l-4 border-l-[#0d7480] dark:border-l-teal-500"
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 font-mono text-xs font-bold tabular-nums shrink-0">
              {completedSetupCount}/{setupChecklist.length} siap
            </span>
            <p className="text-xs font-medium text-[#1f3038] dark:text-slate-200 truncate">
              Lengkapi data dasar agar seluruh fitur penilaian, rapor &amp; modul tersinkron otomatis:
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {setupChecklist.map((step) => (
              <button
                key={step.id}
                type="button"
                onClick={() => onNavigate(step.id)}
                className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  step.done
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50"
                    : "bg-[#f7f9fa] hover:bg-teal-50 dark:bg-slate-800/60 dark:hover:bg-teal-950/40 text-[#1f3038] dark:text-slate-200 border-[#d8e1e6] dark:border-slate-700"
                }`}
              >
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${
                    step.done ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                  }`}
                />
                <span>{step.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {/* WORKSPACE HERO — Calm, Data-First, Zero Gimmicks */}
      <section className="glass-card rounded-xl p-5 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center space-x-2 text-xs font-medium text-[#51636c] dark:text-slate-400">
              <span>{todayDisplay}</span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono text-[#0d7480] dark:text-teal-400 font-semibold">
                {totalKelas} kelas &middot; {totalSiswa} siswa
              </span>
            </div>

            <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#1f3038] dark:text-[#e9edf3] tracking-tight leading-snug">
              Ruang kerja administrasi guru.{" "}
              <span className="text-[#51636c] dark:text-slate-400 font-normal">
                Kelas, nilai, dan perangkat ajar dalam satu alur.
              </span>
            </h1>

            <p className="text-sm text-[#51636c] dark:text-slate-300 leading-relaxed max-w-xl">
              Kelola presensi QR, hitung Nilai Akhir dan Nilai Tambah otomatis, serta susun Perangkat Ajar, Modul Ajar ISO 015/017, dan LKPD per pertemuan tanpa mengetik ulang data kelas.
            </p>

            {/* One clear button pair + quiet tertiary link */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate("modulai")}
                className="px-4 min-h-[44px] rounded-lg bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm transition-colors active:scale-[0.98] inline-flex items-center space-x-2 cursor-pointer"
              >
                <Wand2 className="w-4 h-4" />
                <span>Buat Modul Ajar</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("penilaian")}
                className="px-4 min-h-[44px] rounded-lg bg-white hover:bg-[#ecf0f2] dark:bg-white/5 dark:hover:bg-white/10 text-[#1f3038] dark:text-[#e9edf3] font-semibold text-sm border border-[#d8e1e6] dark:border-white/15 transition-colors active:scale-[0.98] inline-flex items-center space-x-2 cursor-pointer"
              >
                <GraduationCap className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
                <span>Input Penilaian</span>
              </button>

              {onOpenWelcomeGuide && (
                <button
                  type="button"
                  onClick={onOpenWelcomeGuide}
                  className="px-3 min-h-[44px] rounded-lg text-[#51636c] dark:text-slate-300 hover:text-[#0d7480] dark:hover:text-teal-400 font-medium text-sm transition-colors inline-flex items-center space-x-1.5 cursor-pointer"
                >
                  <Compass className="w-4 h-4" />
                  <span>Panduan</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Panel: Real Teaching Schedule Preview (replaces decorative 3D orb) */}
          <div className="lg:col-span-5 bg-[#f7f9fa] dark:bg-[#0d121c] rounded-xl border border-[#d8e1e6] dark:border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
                <h2 className="font-display font-semibold text-sm text-[#1f3038] dark:text-white">
                  Jadwal Mengajar Terdekat
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("jadwal")}
                className="text-xs font-semibold text-[#0d7480] dark:text-teal-400 hover:underline cursor-pointer inline-flex items-center space-x-1"
              >
                <span>Semua</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {jadwalList.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-[#51636c] dark:text-slate-400">
                  Belum ada jadwal tatap muka yang tercatat.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("jadwal")}
                  className="text-xs font-semibold text-[#0d7480] dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Tambah jadwal mengajar &rarr;
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {jadwalList.slice(0, 3).map((j) => (
                  <div
                    key={j.id}
                    className="p-3 bg-white dark:bg-[#131824] rounded-lg border border-[#d8e1e6] dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#1f3038] dark:text-white truncate">
                        {j.mapel}
                      </p>
                      <p className="text-xs text-[#51636c] dark:text-slate-400">
                        Kelas {j.kelas} &middot; {j.hari}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-medium bg-[#ecf0f2] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 px-2 py-1 rounded-md shrink-0">
                      {j.jam}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 OVERVIEW KPI CARDS — Neutral, Crisp, Tabular Numbers */}
      <section aria-label="Ringkasan data" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 dashboard-stats-grid">
        <button
          type="button"
          onClick={() => onNavigate("siswa")}
          className="glass-card card-interactive rounded-xl p-4 sm:p-5 text-left cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#51636c] dark:text-slate-400">Total Siswa</span>
            <Users className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white tabular-nums">
              {totalSiswa}
            </div>
            <span className="text-xs text-[#51636c] dark:text-slate-400">Siswa aktif terdaftar</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("siswa")}
          className="glass-card card-interactive rounded-xl p-4 sm:p-5 text-left cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#51636c] dark:text-slate-400">Rombel Kelas</span>
            <School className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white tabular-nums">
              {totalKelas}
            </div>
            <span className="text-xs text-[#51636c] dark:text-slate-400">Kelas diampu</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("mapel")}
          className="glass-card card-interactive rounded-xl p-4 sm:p-5 text-left cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#51636c] dark:text-slate-400">Mata Pelajaran</span>
            <BookOpen className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white tabular-nums">
              {totalMapel}
            </div>
            <span className="text-xs text-[#51636c] dark:text-slate-400">Mapel aktif</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("absensi")}
          className="glass-card card-interactive rounded-xl p-4 sm:p-5 text-left cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#51636c] dark:text-slate-400">Kehadiran Hari Ini</span>
            <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-[#1f3038] dark:text-white tabular-nums">
              {attendancePercentage}%
            </div>
            <span className="text-xs text-[#51636c] dark:text-slate-400">
              {todayAbsensi.length > 0 ? `${todayAbsensi.length} catatan hari ini` : "Belum ada presensi hari ini"}
            </span>
          </div>
        </button>
      </section>

      {/* PRIMARY DAILY WORKFLOWS — Clear Hierarchy */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display font-bold text-base sm:text-lg text-[#1f3038] dark:text-white">
            Tugas Utama Guru
          </h2>
          <span className="text-xs text-[#51636c] dark:text-slate-400">Akses cepat harian</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {primaryActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="glass-card card-interactive rounded-xl p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-400 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-semibold text-[15px] text-[#1f3038] dark:text-white group-hover:text-[#0d7480] dark:group-hover:text-teal-400 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#51636c] dark:text-slate-400 mt-1 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center text-xs font-semibold text-[#0d7480] dark:text-teal-400">
                  <span>{item.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5 ml-1 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECONDARY TOOLS — Compact Neutral Grid */}
      <section className="space-y-3.5">
        <h2 className="font-display font-bold text-base sm:text-lg text-[#1f3038] dark:text-white">
          Administrasi, Laporan &amp; Alat Bantu
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {secondaryTools.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="glass-card card-interactive rounded-xl p-4 text-left flex items-center justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#ecf0f2] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 group-hover:text-[#0d7480] dark:group-hover:text-teal-400 flex items-center justify-center shrink-0 transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm text-[#1f3038] dark:text-white truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#51636c] dark:text-slate-400 truncate">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#51636c] dark:text-slate-500 group-hover:text-[#0d7480] dark:group-hover:text-teal-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            );
          })}
        </div>
      </section>

      {/* STUDENT LEADERBOARD & RANKING */}
      <RankingSiswaDashboard
        siswaList={siswaList}
        mapelList={mapelList}
        nilaiList={nilaiList}
        onOpenDetailModal={handleOpenRincianModal}
        onNavigateToPenilaian={() => onNavigate("penilaian")}
        onNavigateToRaport={() => onNavigate("raport")}
      />

      {/* STUDENT PROGRESS ANALYSIS */}
      <AnalisisPerkembanganSiswa
        siswaList={siswaList}
        mapelList={mapelList}
        nilaiList={nilaiList}
        onNavigateToPenilaian={() => onNavigate("penilaian")}
      />

      {/* CHARTS: ATTENDANCE TREND & SUBJECT AVERAGES */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Attendance Trend Chart */}
        <div className="glass-card p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-[#1f3038] dark:text-white text-sm">
                Tren Kehadiran (7 Hari Terakhir)
              </h3>
              <p className="text-xs text-[#51636c] dark:text-slate-400">
                Persentase kehadiran harian siswa
              </p>
            </div>
            <div className="p-2 rounded-lg bg-[#ecf0f2] dark:bg-white/5 text-[#0d7480] dark:text-teal-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="h-44 flex items-end justify-between gap-2 pt-6 pb-2 px-1 border-b border-[#d8e1e6] dark:border-white/10">
            {attendanceTrend.map((item, idx) => (
              <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <span className="text-[11px] font-mono font-semibold text-[#1f3038] dark:text-slate-200 tabular-nums">
                  {item.pct}%
                </span>
                <div className="w-full bg-[#ecf0f2] dark:bg-white/5 rounded-t-md h-28 flex items-end overflow-hidden p-0.5">
                  <div
                    className="w-full bg-[#0d7480] dark:bg-teal-500 rounded-t-sm transition-[height] duration-200 ease-out"
                    style={{ height: `${Math.max(item.pct, 4)}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono text-[#51636c] dark:text-slate-400 truncate max-w-full">
                  {item.date}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Subject Average Chart */}
        <div className="glass-card p-5 rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-[#1f3038] dark:text-white text-sm">
                Rata-Rata Nilai per Mata Pelajaran
              </h3>
              <p className="text-xs text-[#51636c] dark:text-slate-400">
                Nilai ujian 0–100 (di luar poin Nilai Tambah)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedRincianSiswaId(siswaList[0]?.id || null);
                setIsRincianModalOpen(true);
              }}
              className="text-xs font-semibold px-3 min-h-[36px] rounded-lg bg-[#ecf0f2] hover:bg-[#dfe6ea] dark:bg-white/5 dark:hover:bg-white/10 text-[#1f3038] dark:text-slate-200 border border-[#d8e1e6] dark:border-white/10 transition-colors cursor-pointer inline-flex items-center space-x-1.5"
              title="Buka rincian nilai per siswa"
            >
              <Calculator className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
              <span>Rincian Siswa</span>
            </button>
          </div>

          <div className="space-y-3 max-h-48 overflow-y-auto custom-scrollbar pr-1">
            {subjectAverages.length === 0 ? (
              <p className="text-xs text-[#51636c] dark:text-slate-400 py-8 text-center">
                Belum ada data nilai mata pelajaran.
              </p>
            ) : (
              subjectAverages.map((sub, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-[#1f3038] dark:text-slate-200">{sub.name}</span>
                    <span className="text-[#0d7480] dark:text-teal-400 font-mono font-semibold tabular-nums">
                      {sub.avg} / 100
                    </span>
                  </div>
                  <div className="w-full bg-[#ecf0f2] dark:bg-white/5 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-[#0d7480] dark:bg-teal-500 h-full rounded-full transition-[width] duration-200 ease-out"
                      style={{ width: `${Math.min(sub.avg, 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Modal Rincian Nilai Siswa */}
      <RincianNilaiSiswaModal
        isOpen={isRincianModalOpen}
        onClose={() => setIsRincianModalOpen(false)}
        siswaId={selectedRincianSiswaId}
        siswaList={siswaList}
        mapelList={mapelList}
        nilaiList={nilaiList}
        initialMapel={selectedRincianMapel}
        onNavigateToPenilaian={() => onNavigate("penilaian")}
        onNavigateToRaport={() => onNavigate("raport")}
        onSelectSiswaId={(newId) => setSelectedRincianSiswaId(newId)}
      />
    </div>
  );
};
