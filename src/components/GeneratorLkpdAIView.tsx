import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  FileText,
  Printer,
  Download,
  Copy,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  Layers,
  Wand2,
  ArrowLeft
} from "lucide-react";
import { Pengaturan, Siswa, Mapel, ModulFormState, Jadwal } from "../types";
import {
  getPerangkatSyncData,
  getDefaultBabList,
  syncModulStateToPerangkat,
  PerangkatAjarSyncData,
  PerangkatBabItem
} from "../utils/perangkatSyncHelper";
import {
  deriveRosterFromJadwal,
  inferMenitPerJp,
  MAX_MEETINGS_PER_BAB,
  recalculateAllocationForMeetings
} from "../utils/rosterHelper";
import { buildPerMeetingLkpdHtml } from "../utils/athirahModulBuilder";
import {
  LKPD_VISUAL_THEMES,
  LkpdVisualThemeId,
  getLkpdProPrintCss,
  convertInlineSvgsToPngDataUris
} from "../utils/lkpdVisualBuilder";
import { sanitizeHtml } from "../utils/sanitizeHtml";
import {
  notifySimpanSuccess,
  notifySimpanError,
  notifyCetakSuccess,
  notifyUnduhSuccess,
  notifyUnduhError
} from "../lib/swal";

interface GeneratorLkpdAIViewProps {
  config?: Pengaturan;
  siswaList?: Siswa[];
  mapelList?: Mapel[];
  jadwalList?: Jadwal[];
  onNavigateToModulAjar?: () => void;
  onNavigateToPerangkat?: () => void;
}

export const GeneratorLkpdAIView: React.FC<GeneratorLkpdAIViewProps> = ({
  config,
  siswaList = [],
  mapelList = [],
  jadwalList = [],
  onNavigateToModulAjar,
  onNavigateToPerangkat
}) => {
  const availableClasses = Array.from(new Set(siswaList.map((s) => s.kelas).filter(Boolean))).sort();
  const availableMapels = Array.from(new Set(mapelList.map((m) => m.namaMapel || (m as any).nama).filter(Boolean))).sort();

  const [form, setForm] = useState({
    namaGuru: config?.Nama_Guru || "",
    nipGuru: config?.NIP_Guru || "",
    pemerintah: config?.Pemerintah || "YAYASAN PENDIDIKAN ISLAM ATHIRAH",
    namaSekolah: config?.Nama_Sekolah || "Sekolah Islam Athirah",
    alamatSekolah: config?.Alamat_Sekolah || "",
    namaKepsek: config?.Nama_Kepsek || "",
    nipKepsek: config?.NIP_Kepsek || "",
    tempatTtd: config?.Tempat_Tanda_Tangan || "Makassar",
    tahunAjaran: "2026/2027",
    semester: "Ganjil",
    jenjang: "SMP",
    fase: "Fase D (Kelas 7-9)",
    kelas: availableClasses[0] || "VII",
    mataPelajaran: availableMapels[0] || "Informatika",
    topik: "Bab 1: Berpikir Komputasional dan Algoritma Dasar",
    tujuan: "",
    waktu: "4 JP (2 Pertemuan × 2 JP @ 40 Menit)",
    jumlahPertemuan: "2",
    jpPerPertemuan: 2,
    polaJpPerPertemuan: undefined as number[] | undefined,
    hariPertemuanList: undefined as string[] | undefined,
    rosterRingkasan: undefined as string | undefined,
    model: "Problem Based Learning (PBL)",
    programKhas: "Public Speaking",
    formatOutput: "sekolah_format1_iso" as NonNullable<ModulFormState["formatOutput"]>,
    templateCategory: "sekolah" as "bawaan" | "sekolah",
    sertakanKop: true,
    lkpdTheme: "athirah_emerald" as LkpdVisualThemeId,
    sertakanGambarLkpd: true
  });

  const [daftarBab, setDaftarBab] = useState<PerangkatBabItem[]>([]);
  const [selectedBabId, setSelectedBabId] = useState<string>("bab-1");
  const [isManualBab, setIsManualBab] = useState<boolean>(false);
  const [isSyncActive, setIsSyncActive] = useState<boolean>(false);
  const [selectedMeetingFilter, setSelectedMeetingFilter] = useState<number>(0); // 0 = Semua Pertemuan
  const [generatedHtml, setGeneratedHtml] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const isMountedRef = useRef(false);
  const skipAutoSyncCyclesRef = useRef(2);

  useEffect(() => {
    if (!config) return;
    setForm((prev) => ({
      ...prev,
      namaGuru: prev.namaGuru || config.Nama_Guru || "",
      nipGuru: prev.nipGuru || config.NIP_Guru || "",
      namaSekolah: prev.namaSekolah || config.Nama_Sekolah || "Sekolah Islam Athirah",
      namaKepsek: prev.namaKepsek || config.Nama_Kepsek || "",
      nipKepsek: prev.nipKepsek || config.NIP_Kepsek || "",
      tempatTtd: prev.tempatTtd || config.Tempat_Tanda_Tangan || "Makassar"
    }));
  }, [config]);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      kelas: (!prev.kelas || prev.kelas === "VII") && availableClasses.length > 0 ? availableClasses[0] : prev.kelas,
      mataPelajaran: (!prev.mataPelajaran || prev.mataPelajaran === "Informatika") && availableMapels.length > 0 && !isSyncActive ? availableMapels[0] : prev.mataPelajaran
    }));
  }, [availableClasses.join(","), availableMapels.join(","), isSyncActive]);

  const applySyncData = (data: PerangkatAjarSyncData | null, preferSavedSelection = true) => {
    skipAutoSyncCyclesRef.current = 2;
    if (!data || !data.daftarBab || data.daftarBab.length === 0) {
      const defBabs = getDefaultBabList(form.mataPelajaran, form.fase);
      setDaftarBab(defBabs);
      setIsSyncActive(false);
      return;
    }

    setIsSyncActive(true);
    setDaftarBab(data.daftarBab);

    const hasSavedBabMatch = Boolean(
      data.selectedBabId && data.daftarBab.some((b) => b.id === data.selectedBabId)
    );
    const resolvedBabId =
      preferSavedSelection && hasSavedBabMatch
        ? (data.selectedBabId as string)
        : data.daftarBab.find((b) => b.id === selectedBabId)?.id || data.daftarBab[0].id;

    const activeBab = data.daftarBab.find((b) => b.id === resolvedBabId) || data.daftarBab[0];
    const useManual = Boolean(data.isManualBab && data.activeTopik);
    const useActiveRefinements =
      !useManual && Boolean(data.selectedBabId && activeBab && data.selectedBabId === activeBab.id);

    setIsManualBab(useManual);
    setSelectedBabId(useManual ? "custom" : resolvedBabId);

    setForm((prev) => {
      const nextMapel = data.mataPelajaran || prev.mataPelajaran;
      const nextKelas = data.kelas || prev.kelas;
      const derivedJadwalRoster = deriveRosterFromJadwal(jadwalList, nextMapel, nextKelas || data.fase || prev.fase);
      const resolvedJumlahPertemuan =
        useManual && data.activeJumlahPertemuan
          ? data.activeJumlahPertemuan
          : useActiveRefinements && data.activeJumlahPertemuan
          ? data.activeJumlahPertemuan
          : activeBab?.jumlahPertemuan || prev.jumlahPertemuan;
      const resolvedMeetingCount = Math.max(1, parseInt(String(resolvedJumlahPertemuan || "2"), 10) || 2);
      const rawCandidatePola =
        useManual
          ? data.polaJpPerPertemuan
          : useActiveRefinements && data.activeWaktu
          ? data.polaJpPerPertemuan
          : activeBab?.polaJpPerPertemuan;
      const nextPola =
        Array.isArray(rawCandidatePola) && rawCandidatePola.length === resolvedMeetingCount
          ? rawCandidatePola
          : undefined;
      const rawCandidateHari =
        useManual
          ? data.hariPertemuanList
          : useActiveRefinements && data.activeWaktu
          ? data.hariPertemuanList
          : activeBab?.hariPertemuanList;
      const nextHari =
        Array.isArray(rawCandidateHari) && rawCandidateHari.length === resolvedMeetingCount
          ? rawCandidateHari
          : undefined;
      const nextRosterRingkasan =
        data.rosterRingkasan ||
        (derivedJadwalRoster.isActive ? derivedJadwalRoster.ringkasanSingkat : undefined);

      return {
        ...prev,
        mataPelajaran: nextMapel,
        jenjang: data.jenjang || prev.jenjang,
        fase: data.fase || prev.fase,
        kelas: nextKelas,
        tahunAjaran: data.tahunAjaran || prev.tahunAjaran,
        semester:
          useManual && data.activeSemester
            ? data.activeSemester
            : useActiveRefinements && data.activeSemester
            ? data.activeSemester
            : activeBab
            ? activeBab.semester === "2" || activeBab.semester === "Genap"
              ? "Genap"
              : "Ganjil"
            : prev.semester,
        pemerintah: data.pemerintah || prev.pemerintah,
        namaSekolah: data.namaSekolah || prev.namaSekolah,
        alamatSekolah: data.alamatSekolah || prev.alamatSekolah,
        namaGuru: data.namaGuru || prev.namaGuru,
        nipGuru: data.nipGuru || prev.nipGuru,
        namaKepsek: data.namaKepsek || prev.namaKepsek,
        nipKepsek: data.nipKepsek || prev.nipKepsek,
        tempatTtd: data.tempatTtd || prev.tempatTtd,
        topik:
          useManual && data.activeTopik
            ? data.activeTopik
            : useActiveRefinements && data.activeTopik
            ? data.activeTopik
            : activeBab?.judulBab || prev.topik,
        tujuan:
          useManual && data.activeTujuan
            ? data.activeTujuan
            : useActiveRefinements && data.activeTujuan
            ? data.activeTujuan
            : activeBab?.tujuanPembelajaran || prev.tujuan,
        waktu:
          useManual && data.activeWaktu
            ? data.activeWaktu
            : useActiveRefinements && data.activeWaktu
            ? data.activeWaktu
            : activeBab?.alokasiWaktu || prev.waktu,
        jumlahPertemuan:
          useManual && data.activeJumlahPertemuan
            ? data.activeJumlahPertemuan
            : useActiveRefinements && data.activeJumlahPertemuan
            ? data.activeJumlahPertemuan
            : activeBab?.jumlahPertemuan || prev.jumlahPertemuan,
        jpPerPertemuan:
          useManual && data.activeJpPerPertemuan
            ? data.activeJpPerPertemuan
            : useActiveRefinements && data.activeJpPerPertemuan
            ? data.activeJpPerPertemuan
            : activeBab?.jpPerPertemuan || prev.jpPerPertemuan,
        polaJpPerPertemuan: nextPola,
        hariPertemuanList: nextHari,
        rosterRingkasan: nextRosterRingkasan,
        model: data.model || prev.model,
        programKhas: data.programKhas || prev.programKhas,
        formatOutput: data.formatOutput || prev.formatOutput,
        templateCategory: data.templateCategory || prev.templateCategory
      };
    });
  };

  useEffect(() => {
    const data = getPerangkatSyncData();
    applySyncData(data, true);
    isMountedRef.current = true;

    const handleSyncEvent = (e: any) => {
      const freshData = e?.detail || getPerangkatSyncData();
      if (freshData?.__source === "lkpd_ai") return;
      applySyncData(freshData, true);
    };

    window.addEventListener("edufutura_perangkat_sync_updated", handleSyncEvent);
    return () => window.removeEventListener("edufutura_perangkat_sync_updated", handleSyncEvent);
  }, []);

  // Re-render LKPD preview automatically whenever form or filter changes
  useEffect(() => {
    const html = buildPerMeetingLkpdHtml(
      {
        ...form,
        formatOutput: form.formatOutput,
        templateCategory: form.templateCategory
      },
      {
        selectedMeeting: selectedMeetingFilter > 0 ? selectedMeetingFilter : undefined,
        standalone: true
      }
    );
    setGeneratedHtml(html);
  }, [form, selectedMeetingFilter]);

  // Sinkronkan balik perubahan di Generator LKPD agar tetap selaras saat kembali ke Modul Ajar
  useEffect(() => {
    if (!isMountedRef.current) return;
    if (skipAutoSyncCyclesRef.current > 0) {
      skipAutoSyncCyclesRef.current -= 1;
      return;
    }
    if (daftarBab.length === 0 && !form.topik) return;
    const synced = syncModulStateToPerangkat(form, daftarBab, selectedBabId, isManualBab, "lkpd_ai");
    if (!isManualBab && synced?.daftarBab?.length > 0) {
      setDaftarBab((prev) => {
        const prevBab = prev.find((b) => b.id === selectedBabId);
        const nextBab = synced.daftarBab.find((b) => b.id === selectedBabId);
        if (
          prevBab &&
          nextBab &&
          prevBab.alokasiWaktu === nextBab.alokasiWaktu &&
          prevBab.jumlahPertemuan === nextBab.jumlahPertemuan &&
          prevBab.judulBab === nextBab.judulBab &&
          (prevBab.polaJpPerPertemuan || []).join(",") === (nextBab.polaJpPerPertemuan || []).join(",")
        ) {
          return prev;
        }
        return synced.daftarBab;
      });
    }
  }, [
    form.topik,
    form.tujuan,
    form.kelas,
    form.mataPelajaran,
    form.jumlahPertemuan,
    form.jpPerPertemuan,
    form.waktu,
    form.polaJpPerPertemuan?.join(","),
    form.model,
    form.programKhas,
    form.formatOutput,
    form.templateCategory,
    selectedBabId,
    isManualBab
  ]);

  const handleBabSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const bId = e.target.value;
    setSelectedBabId(bId);
    if (bId === "custom") {
      setIsManualBab(true);
      syncModulStateToPerangkat(form, daftarBab, "custom", true, "lkpd_ai");
      return;
    }
    const bab = daftarBab.find((b) => b.id === bId);
    if (bab) {
      setIsManualBab(false);
      setSelectedMeetingFilter(0);
      const derivedJadwalRoster = deriveRosterFromJadwal(jadwalList, form.mataPelajaran, form.kelas || form.fase);
      const babMeetings = Math.max(1, parseInt(String(bab.jumlahPertemuan || form.jumlahPertemuan || "2"), 10) || 2);
      const babPolaValid =
        Array.isArray(bab.polaJpPerPertemuan) && bab.polaJpPerPertemuan.length === babMeetings
          ? bab.polaJpPerPertemuan
          : undefined;
      const babHariValid =
        Array.isArray(bab.hariPertemuanList) && bab.hariPertemuanList.length === babMeetings
          ? bab.hariPertemuanList
          : undefined;
      const nextForm = {
        ...form,
        semester: bab.semester === "2" || bab.semester === "Genap" ? "Genap" : "Ganjil",
        topik: bab.judulBab,
        tujuan: bab.tujuanPembelajaran,
        waktu: bab.alokasiWaktu || form.waktu,
        jumlahPertemuan: bab.jumlahPertemuan || form.jumlahPertemuan,
        jpPerPertemuan: bab.jpPerPertemuan || form.jpPerPertemuan,
        polaJpPerPertemuan: babPolaValid,
        hariPertemuanList: babHariValid,
        rosterRingkasan: form.rosterRingkasan || (derivedJadwalRoster.isActive ? derivedJadwalRoster.ringkasanSingkat : undefined)
      };
      setForm(nextForm);
      syncModulStateToPerangkat(nextForm, daftarBab, bId, false, "lkpd_ai");
      notifySimpanSuccess(`LKPD disinkronkan dengan "${bab.judulBab}" (${bab.jumlahPertemuan} Pertemuan)`);
    }
  };

  const handleCopy = () => {
    if (!generatedHtml) return;
    navigator.clipboard.writeText(generatedHtml).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      notifySimpanSuccess("HTML LKPD Setiap Pertemuan berhasil disalin!");
    });
  };

  const handleExportWord = async () => {
    if (!generatedHtml) return;
    try {
      const wordReadyHtml = await convertInlineSvgsToPngDataUris(generatedHtml);
      const header = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <meta charset='utf-8'>
          <title>LKPD - ${form.mataPelajaran}</title>
          <style>
            @page { size: A4 portrait; margin: 1.5cm; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; line-height: 1.35; color: #000000; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10pt; }
            th { border: 1pt solid #334155; padding: 5pt 6pt; font-family: 'Times New Roman', Times, serif; font-weight: bold; text-align: center; }
            td { border: 1pt solid #64748b; padding: 4pt 6pt; vertical-align: top; color: #000000; font-family: 'Times New Roman', Times, serif; }
            .iso-kop-table { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 10pt !important; font-family: Arial, Helvetica, sans-serif !important; }
            .iso-kop-table td { border: 1pt solid #000000 !important; padding: 2pt 4pt !important; font-family: Arial, Helvetica, sans-serif !important; font-size: 8pt !important; vertical-align: middle !important; background-color: #ffffff !important; color: #000000 !important; }
            .iso-kop-table img.logo-athirah-kop { width: 65px !important; height: auto !important; display: block !important; margin: 0 auto !important; }
            ${getLkpdProPrintCss()}
          </style>
        </head>
        <body>
      `;
      const footer = "</body></html>";
      const blob = new Blob(["\ufeff", header + wordReadyHtml + footer], { type: "application/msword" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const cleanTopic = form.topik ? form.topik.replace(/\s+/g, "_") : "LKPD";
      const suffix = selectedMeetingFilter > 0 ? `Pertemuan_${selectedMeetingFilter}` : `Semua_${form.jumlahPertemuan}_Pertemuan`;
      link.href = url;
      link.download = `LKPD_${form.mataPelajaran}_${suffix}_${cleanTopic}.doc`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      notifyUnduhSuccess("Dokumen LKPD (.DOC) dengan gambar siap dibuka & diedit di Microsoft Word!");
    } catch (_err) {
      notifyUnduhError("Gagal mengunduh dokumen LKPD Word.");
    }
  };

  const handlePrint = () => {
    if (!generatedHtml) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      notifyCetakSuccess("Gagal membuka jendela cetak browser.");
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cetak LKPD - ${form.topik}</title>
          <style>
            @page { size: A4 portrait; margin: 1.4cm; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; line-height: 1.35; color: #000000; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10pt; page-break-inside: auto; }
            tr { page-break-inside: avoid !important; break-inside: avoid !important; }
            th { border: 1pt solid #334155; padding: 5pt 6pt; font-family: 'Times New Roman', Times, serif; font-weight: bold; text-align: center; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            td { border: 1pt solid #64748b; padding: 4pt 6pt; vertical-align: top; color: #000000; font-family: 'Times New Roman', Times, serif; }
            .iso-kop-table { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 10pt !important; font-family: Arial, Helvetica, sans-serif !important; }
            .iso-kop-table td { border: 1pt solid #000000 !important; padding: 2pt 4pt !important; font-family: Arial, Helvetica, sans-serif !important; font-size: 8pt !important; vertical-align: middle !important; background-color: #ffffff !important; color: #000000 !important; }
            .iso-kop-table img.logo-athirah-kop { display: inline-block !important; width: 68px !important; height: auto !important; margin: 0 auto !important; }
            ${getLkpdProPrintCss()}
          </style>
        </head>
        <body>
          ${generatedHtml}
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
      notifyCetakSuccess("Lembar Kerja Peserta Didik (LKPD) siap dicetak!");
    }, 500);
  };

  const totalPertemuanCount = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(String(form.jumlahPertemuan || "2"), 10) || 2));

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="glass-card rounded-2xl p-5 md:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center space-x-2 bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800/60 font-semibold px-3 py-1 rounded-full text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generator LKPD Setiap Pertemuan &bull; Standar ISO Athirah</span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold tracking-tight text-[#1f3038] dark:text-white font-display">
            Pembuat LKPD Otomatis Setiap Pertemuan (Pertemuan 1 s.d. {totalPertemuanCount})
          </h2>
          <p className="text-[#51636c] dark:text-slate-300 text-xs md:text-sm leading-relaxed">
            Tersinkronisasi langsung dengan rantai data <strong>Kelas, Mata Pelajaran, Perangkat Ajar (CP/TP/ATP), dan Modul Ajar</strong>. Dilengkapi KOP Resmi Sekolah Islam Athirah, aktivitas <em>Deep Learning (Mindful, Meaningful, Joyful)</em>, dan rubrik <strong>{form.programKhas || "Public Speaking"}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onNavigateToPerangkat && (
            <button
              type="button"
              onClick={onNavigateToPerangkat}
              className="bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#1f3038] dark:text-slate-200 border border-[#d8e1e6] dark:border-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center space-x-1.5 transition-colors cursor-pointer min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Perangkat Ajar</span>
            </button>
          )}
          {onNavigateToModulAjar && (
            <button
              type="button"
              onClick={() => {
                syncModulStateToPerangkat(form, daftarBab, selectedBabId, isManualBab, "lkpd_ai");
                onNavigateToModulAjar();
              }}
              className="bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#1f3038] dark:text-slate-200 border border-[#d8e1e6] dark:border-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center space-x-1.5 transition-colors cursor-pointer min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Modul Ajar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const data = getPerangkatSyncData();
              applySyncData(data, true);
              notifySimpanSuccess("Data LKPD berhasil disinkronkan dari Perangkat Ajar & Modul Ajar!");
            }}
            className="bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800 font-semibold px-4 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition-colors cursor-pointer min-h-[40px]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Sinkronkan Rantai Data</span>
          </button>
        </div>
      </div>

      {/* Main Workspace: Left Parameter Control + Right Live Document Preview */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left Control Card */}
        <div className="w-full lg:w-[400px] glass-card rounded-2xl p-5 border border-slate-200 dark:border-white/10 shadow-xl space-y-4 shrink-0 self-start">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
            <div className="flex items-center space-x-2">
              <Layers className="w-4 h-4 text-cyan-500" />
              <h3 className="font-bold text-sm text-slate-900 dark:text-white font-display">
                Parameter LKPD Per Pertemuan
              </h3>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
              isSyncActive
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30"
                : "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30"
            }`}>
              {isSyncActive ? "✓ Rantai Data Aktif" : "Siap Pakai"}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {/* Pilih Bab / Topik dari Perangkat Ajar */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Bab / Materi Pokok *</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsManualBab(!isManualBab)}
                  className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 hover:underline font-bold cursor-pointer"
                >
                  {isManualBab ? "Pilih dari Daftar Bab" : "Ketik Manual"}
                </button>
              </div>

              {!isManualBab && daftarBab.length > 0 ? (
                <select
                  value={selectedBabId}
                  onChange={handleBabSelect}
                  className="w-full px-3 py-2 text-xs font-bold border rounded-xl bg-white dark:bg-slate-900 border-cyan-500/50 text-slate-900 dark:text-cyan-100 outline-none"
                >
                  {daftarBab.map((bab) => (
                    <option key={bab.id} value={bab.id}>
                      {/pertemuan/i.test(bab.alokasiWaktu || "")
                        ? `${bab.judulBab} — ${bab.alokasiWaktu}`
                        : `${bab.judulBab} (${bab.jumlahPertemuan} Pertemuan)`}
                    </option>
                  ))}
                  <option value="custom">✏️ Ketik Judul Bab / Materi Manual...</option>
                </select>
              ) : (
                <input
                  type="text"
                  value={form.topik}
                  onChange={(e) => setForm((prev) => ({ ...prev, topik: e.target.value }))}
                  className="w-full px-3 py-2 text-xs font-bold border rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                  placeholder="Masukkan Bab / Topik LKPD"
                />
              )}
            </div>

            {/* Kelas & Mata Pelajaran (Terhubung Rantai Data) */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kelas Diampu</label>
                <input
                  type="text"
                  value={form.kelas}
                  onChange={(e) => setForm((prev) => ({ ...prev, kelas: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                />
                {availableClasses.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {availableClasses.slice(0, 5).map((kls) => (
                      <button
                        key={kls}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, kelas: kls }))}
                        className={`text-[9.5px] px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          form.kelas === kls
                            ? "bg-cyan-600 text-white"
                            : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {kls}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  value={form.mataPelajaran}
                  onChange={(e) => setForm((prev) => ({ ...prev, mataPelajaran: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                />
                {availableMapels.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {availableMapels.slice(0, 3).map((mpl) => (
                      <button
                        key={mpl}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, mataPelajaran: mpl }))}
                        className={`text-[9.5px] px-1.5 py-0.5 rounded font-bold truncate max-w-[100px] cursor-pointer ${
                          form.mataPelajaran === mpl
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {mpl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Jumlah Pertemuan & Program Khas */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jumlah Pertemuan</label>
                <select
                  value={form.jumlahPertemuan}
                  onChange={(e) => {
                    const targetN = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(e.target.value, 10) || 1));
                    setSelectedMeetingFilter(0);
                    setForm((prev) => {
                      const derived = deriveRosterFromJadwal(jadwalList, prev.mataPelajaran, prev.kelas || prev.fase);
                      const latestSync = getPerangkatSyncData();
                      const cycleLen =
                        latestSync?.pertemuanPerMinggu && latestSync.pertemuanPerMinggu > 0
                          ? latestSync.pertemuanPerMinggu
                          : undefined;
                      const pola = derived.isActive
                        ? derived.polaJpPerPertemuan
                        : Array.isArray(latestSync?.weeklyPolaRoster) && latestSync.weeklyPolaRoster.length > 0
                        ? latestSync.weeklyPolaRoster
                        : prev.rosterRingkasan && Array.isArray(prev.polaJpPerPertemuan) && prev.polaJpPerPertemuan.length > 0
                        ? cycleLen
                          ? prev.polaJpPerPertemuan.slice(0, Math.min(cycleLen, prev.polaJpPerPertemuan.length))
                          : prev.polaJpPerPertemuan
                        : undefined;
                      const hari = derived.isActive
                        ? derived.hariPertemuanList
                        : Array.isArray(latestSync?.weeklyHariRoster) && latestSync.weeklyHariRoster.length > 0
                        ? latestSync.weeklyHariRoster
                        : prev.rosterRingkasan && Array.isArray(prev.hariPertemuanList) && prev.hariPertemuanList.length > 0
                        ? cycleLen
                          ? prev.hariPertemuanList.slice(0, Math.min(cycleLen, prev.hariPertemuanList.length))
                          : prev.hariPertemuanList
                        : undefined;
                      const menitPerJp = inferMenitPerJp(`${prev.jenjang} ${prev.fase}`);
                      const alloc = recalculateAllocationForMeetings(targetN, {
                        polaRoster: pola,
                        hariRoster: hari,
                        fallbackJpPerPertemuan: prev.jpPerPertemuan || 2,
                        menitPerJp
                      });
                      const isNonUniform = alloc.polaBab.some((v) => v !== alloc.polaBab[0]);
                      return {
                        ...prev,
                        jumlahPertemuan: String(alloc.jumlahPertemuan),
                        waktu: alloc.alokasiWaktu,
                        jpPerPertemuan: alloc.jpPertemuanUtama,
                        polaJpPerPertemuan: pola || isNonUniform ? alloc.polaBab : undefined,
                        hariPertemuanList: alloc.hariBab.length > 0 ? alloc.hariBab : undefined
                      };
                    });
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-bold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                >
                  {Array.from({ length: Math.max(16, totalPertemuanCount) }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={String(n)}>
                      {n} Pertemuan
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase mb-1">
                  Program Khas *
                </label>
                <input
                  type="text"
                  value={form.programKhas}
                  onChange={(e) => setForm((prev) => ({ ...prev, programKhas: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs font-bold border rounded-lg bg-emerald-50/60 dark:bg-slate-950 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-300 outline-none"
                  placeholder="Public Speaking"
                />
              </div>
            </div>

            {/* Model Pembelajaran & Format KOP Template */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Model Pembelajaran</label>
                <select
                  value={form.model}
                  onChange={(e) => setForm((prev) => ({ ...prev, model: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                >
                  <option value="Problem Based Learning (PBL)">Problem Based Learning (PBL)</option>
                  <option value="Project Based Learning (PjBL)">Project Based Learning (PjBL)</option>
                  <option value="Discovery Learning">Discovery Learning</option>
                  <option value="Inquiry Learning">Inquiry Learning</option>
                  <option value="Cooperative Learning">Cooperative Learning</option>
                  <option value="Teaching at the Right Level (TaRL)">Teaching at the Right Level (TaRL)</option>
                  <option value="Differentiated Instruction">Diferensiasi Terbimbing</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Format KOP LKPD</label>
                <select
                  value={form.templateCategory}
                  onChange={(e) => {
                    const cat = e.target.value === "bawaan" ? "bawaan" : "sekolah";
                    setForm((prev) => ({
                      ...prev,
                      templateCategory: cat,
                      formatOutput: cat === "sekolah" ? "sekolah_format1_iso" : "standar_merdeka"
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                >
                  <option value="sekolah">Standar ISO Sekolah Athirah</option>
                  <option value="bawaan">Standar Nasional Merdeka</option>
                </select>
              </div>
            </div>

            {/* Corak Visual & Ilustrasi Gambar LKPD */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/80 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                  Corak Visual LKPD
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, sertakanGambarLkpd: !prev.sertakanGambarLkpd }))
                  }
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    form.sertakanGambarLkpd
                      ? "bg-[#0d7480] text-white border-[#0d7480]"
                      : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600"
                  }`}
                >
                  {form.sertakanGambarLkpd ? "Ilustrasi Visual: Aktif" : "Ilustrasi Visual: Nonaktif"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {LKPD_VISUAL_THEMES.map((themeItem) => {
                  const isActive = form.lkpdTheme === themeItem.id;
                  return (
                    <button
                      key={themeItem.id}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, lkpdTheme: themeItem.id }))}
                      title={themeItem.subtitle}
                      className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold flex items-center gap-1.5 border text-left transition-all cursor-pointer ${
                        isActive
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-[#0d7480] ring-1 ring-[#0d7480]"
                          : "bg-white/70 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: themeItem.primary }}
                      />
                      <span className="truncate">{themeItem.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tujuan Pembelajaran */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Tujuan Pembelajaran (Otomatis dari TP/ATP)
              </label>
              <textarea
                rows={3}
                value={form.tujuan}
                onChange={(e) => setForm((prev) => ({ ...prev, tujuan: e.target.value }))}
                placeholder="Tujuan Pembelajaran otomatis terisi dari Perangkat Ajar..."
                className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none custom-scrollbar"
              />
            </div>

            {/* Guru & Sekolah */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Guru</label>
                <input
                  type="text"
                  value={form.namaGuru}
                  onChange={(e) => setForm((prev) => ({ ...prev, namaGuru: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Sekolah</label>
                <input
                  type="text"
                  value={form.namaSekolah}
                  onChange={(e) => setForm((prev) => ({ ...prev, namaSekolah: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                />
              </div>
            </div>

            {form.rosterRingkasan && (
              <div className="px-2.5 py-1.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/50 text-[10.5px] text-[#0d7480] dark:text-teal-300 font-medium">
                Roster Aktif: <strong>{form.rosterRingkasan}</strong> &mdash; durasi JP per pertemuan mengikuti pola roster.
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                Setiap pertemuan dilengkapi <strong>KOP ISO 015-LKPD</strong>, Aktivitas 1 (Memahami), Aktivitas 2 (Mengaplikasi), Aktivitas 3 (Unjuk Kerja <strong>{form.programKhas || "Public Speaking"}</strong>), Soal Evaluasi Tertulis, dan Refleksi.
              </span>
            </div>
          </div>
        </div>

        {/* Right Preview & Export Card */}
        <div className="flex-1 glass-card rounded-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-white/10 shadow-xl">
          {/* Toolbar */}
          <div className="p-4 bg-[#f7f9fa] dark:bg-slate-900/70 border-b border-[#d8e1e6] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMeetingFilter(0)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  selectedMeetingFilter === 0
                    ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                    : "bg-white dark:bg-slate-800 text-[#51636c] dark:text-slate-300 border border-[#d8e1e6] dark:border-slate-700 hover:bg-[#ecf0f2]"
                }`}
              >
                Semua ({totalPertemuanCount} Pertemuan)
              </button>
              {Array.from({ length: totalPertemuanCount }, (_, idx) => idx + 1).map((mNum) => (
                <button
                  key={mNum}
                  type="button"
                  onClick={() => setSelectedMeetingFilter(mNum)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    selectedMeetingFilter === mNum
                      ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                      : "bg-white dark:bg-slate-800 text-[#51636c] dark:text-slate-300 border border-[#d8e1e6] dark:border-slate-700 hover:bg-[#ecf0f2]"
                  }`}
                >
                  Pertemuan {mNum}
                </button>
              ))}
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleCopy}
                className="bg-white dark:bg-slate-800 hover:bg-[#ecf0f2] dark:hover:bg-slate-700 border border-[#d8e1e6] dark:border-slate-700 text-[#1f3038] dark:text-slate-100 px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? "Tersalin!" : "Salin"}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportWord}
                className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Word (.DOC)</span>
              </button>
            </div>
          </div>

          {/* Document Sheet */}
          <div className="flex-1 overflow-y-auto p-6 bg-slate-100/60 dark:bg-slate-950/70 custom-scrollbar max-h-[800px]">
            <div
              className="document-preview-sheet max-w-4xl mx-auto bg-white text-black p-6 sm:p-10 shadow-2xl rounded-xl border border-slate-300 text-[11pt] leading-snug"
              style={{ fontFamily: "'Times New Roman', Times, serif" }}
            >
              <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(generatedHtml) }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
