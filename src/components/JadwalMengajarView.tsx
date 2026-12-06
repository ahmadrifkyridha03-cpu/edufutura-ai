import React, { useState } from "react";
import { Clock, Plus, Trash2, Pencil, X, Save, History, CalendarDays, Layers, Sparkles } from "lucide-react";
import { Jadwal, Mapel, Siswa } from "../types";
import { saveDocument, deleteDocument, COLLECTIONS } from "../lib/firebase";
import { HARI_SEKOLAH, groupJadwalIntoRosterSummaries, inferJpFromJamRange, inferMenitPerJp } from "../utils/rosterHelper";
import { 
  notifySimpanSuccess, 
  notifySimpanError, 
  notifyEditSuccess, 
  notifyEditError, 
  notifyHapusSuccess, 
  notifyHapusError, 
  confirmDeleteAlert 
} from "../lib/swal";

interface JadwalMengajarViewProps {
  jadwalList: Jadwal[];
  mapelList: Mapel[];
  siswaList: Siswa[];
  onNavigateToPerangkat?: () => void;
}

export const JadwalMengajarView: React.FC<JadwalMengajarViewProps> = ({
  jadwalList,
  mapelList,
  siswaList,
  onNavigateToPerangkat
}) => {
  const [activeSubTab, setActiveSubTab] = useState<"input" | "roster" | "rekap">("input");
  const [hari, setHari] = useState("Senin");
  const [jam, setJam] = useState("07:30 - 09:00");
  const [jamKe, setJamKe] = useState("");
  const [jumlahJp, setJumlahJp] = useState<string>("");
  const [menitPerJp, setMenitPerJp] = useState<string>("");
  const [kelas, setKelas] = useState("");
  const [mapel, setMapel] = useState("");

  // Edit Jadwal State
  const [editingJadwal, setEditingJadwal] = useState<Jadwal | null>(null);
  const [editHari, setEditHari] = useState("Senin");
  const [editJam, setEditJam] = useState("");
  const [editJamKe, setEditJamKe] = useState("");
  const [editJumlahJp, setEditJumlahJp] = useState<string>("");
  const [editMenitPerJp, setEditMenitPerJp] = useState<string>("");
  const [editKelas, setEditKelas] = useState("");
  const [editMapel, setEditMapel] = useState("");

  // Rekap Filters & Inline Edit
  const [rekapHariFilter, setRekapHariFilter] = useState("");
  const [rekapKelasFilter, setRekapKelasFilter] = useState("");
  const [rekapMapelFilter, setRekapMapelFilter] = useState("");
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editRowData, setEditRowData] = useState<Jadwal | null>(null);

  const kelasOptions = Array.from(new Set(siswaList.map((s) => s.kelas).filter(Boolean))).sort();
  const rosterSummaries = groupJadwalIntoRosterSummaries(jadwalList);

  const buildSanitizedJadwalPayload = (
    base: Jadwal,
    extras: { jamKe?: string; jumlahJp?: number | string; menitPerJp?: number | string }
  ): Jadwal => {
    const clean: Jadwal = {
      id: base.id,
      hari: base.hari,
      jam: base.jam,
      kelas: base.kelas,
      mapel: base.mapel
    };
    if (base.updatedAt !== undefined) clean.updatedAt = base.updatedAt;
    const trimmedJamKe = (extras.jamKe ?? base.jamKe ?? "").trim();
    if (trimmedJamKe) clean.jamKe = trimmedJamKe;
    const parsedJp = Number(extras.jumlahJp ?? base.jumlahJp);
    if (Number.isFinite(parsedJp) && parsedJp > 0) clean.jumlahJp = Math.min(8, Math.round(parsedJp));
    const parsedMenit = Number(extras.menitPerJp ?? base.menitPerJp);
    if (Number.isFinite(parsedMenit) && parsedMenit >= 25 && parsedMenit <= 60) {
      clean.menitPerJp = Math.round(parsedMenit);
    }
    return clean;
  };

  const handleStartEditModal = (j: Jadwal) => {
    setEditingJadwal(j);
    setEditHari(j.hari);
    setEditJam(j.jam);
    setEditJamKe(j.jamKe || "");
    setEditJumlahJp(j.jumlahJp ? String(j.jumlahJp) : "");
    setEditMenitPerJp(j.menitPerJp ? String(j.menitPerJp) : "");
    setEditKelas(j.kelas);
    setEditMapel(j.mapel);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJadwal) return;

    if (!editKelas || !editMapel || !editJam.trim()) {
      notifyEditError("Silakan isi Jam, Kelas, dan Mata Pelajaran.");
      return;
    }

    const updated = buildSanitizedJadwalPayload(
      {
        ...editingJadwal,
        hari: editHari,
        jam: editJam.trim(),
        kelas: editKelas,
        mapel: editMapel
      },
      {
        jamKe: editJamKe,
        jumlahJp: editJumlahJp,
        menitPerJp: editMenitPerJp
      }
    );

    try {
      await saveDocument(COLLECTIONS.JADWAL, editingJadwal.id, updated);
      setEditingJadwal(null);
      notifyEditSuccess("Jadwal & Roster berhasil diperbarui!");
    } catch (err: any) {
      notifyEditError(err.message || "Gagal memperbarui jadwal.");
    }
  };

  const handleAddJadwal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kelas || !mapel) {
      notifySimpanError("Silakan pilih kelas dan mata pelajaran.");
      return;
    }

    const id = Date.now().toString();
    const newJadwal = buildSanitizedJadwalPayload(
      {
        id,
        hari,
        jam: jam.trim(),
        kelas,
        mapel
      },
      {
        jamKe,
        jumlahJp,
        menitPerJp
      }
    );

    try {
      await saveDocument(COLLECTIONS.JADWAL, id, newJadwal);
      setJam("07:30 - 09:00");
      setJamKe("");
      setJumlahJp("");
      notifySimpanSuccess("Jadwal & Roster berhasil ditambahkan!");
    } catch (err: any) {
      notifySimpanError(err.message || "Gagal menyimpan jadwal.");
    }
  };

  const handleDeleteJadwal = async (id: string) => {
    const isConfirmed = await confirmDeleteAlert("Hapus Jadwal Mengajar?", "Apakah Anda yakin ingin menghapus jadwal mengajar ini?");
    if (isConfirmed) {
      try {
        await deleteDocument(COLLECTIONS.JADWAL, id);
        notifyHapusSuccess("Jadwal mengajar berhasil dihapus.");
      } catch (err: any) {
        notifyHapusError(err.message || "Gagal menghapus jadwal.");
      }
    }
  };

  // Inline Row Edit handlers
  const handleStartRowEdit = (item: Jadwal) => {
    setEditingRowId(item.id);
    setEditRowData({ ...item });
  };

  const handleSaveRowEdit = async (id: string) => {
    if (!editRowData) return;
    try {
      const sanitized = buildSanitizedJadwalPayload(editRowData, {
        jamKe: editRowData.jamKe,
        jumlahJp: editRowData.jumlahJp,
        menitPerJp: editRowData.menitPerJp
      });
      await saveDocument(COLLECTIONS.JADWAL, id, sanitized);
      setEditingRowId(null);
      setEditRowData(null);
      notifyEditSuccess("Jadwal mengajar berhasil diperbarui!");
    } catch (err: any) {
      notifyEditError(err.message || "Gagal memperbarui jadwal.");
    }
  };

  // Filtered Rekap List
  const filteredJadwalList = jadwalList.filter((j) => {
    const matchHari = !rekapHariFilter || j.hari === rekapHariFilter;
    const matchKelas = !rekapKelasFilter || j.kelas === rekapKelasFilter;
    const matchMapel = !rekapMapelFilter || j.mapel === rekapMapelFilter;
    return matchHari && matchKelas && matchMapel;
  });

  return (
    <div className="space-y-6">
      {/* Sub-menu Navigation Tabs */}
      <div className="flex flex-wrap sm:flex-nowrap bg-slate-100 dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 gap-1">
        <button
          onClick={() => setActiveSubTab("input")}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer ${
            activeSubTab === "input"
              ? "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Tambah &amp; Kelola Jadwal</span>
        </button>
        <button
          onClick={() => setActiveSubTab("roster")}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer ${
            activeSubTab === "roster"
              ? "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          <span>Matriks Roster Pelajaran</span>
          {rosterSummaries.length > 0 && (
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-teal-100 dark:bg-teal-950/70 text-[#0d7480] dark:text-teal-300 font-extrabold">
              {rosterSummaries.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveSubTab("rekap")}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer ${
            activeSubTab === "rekap"
              ? "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <History className="w-4 h-4" />
          <span>Riwayat &amp; Rekapitulasi</span>
          {jadwalList.length > 0 && (
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold">
              {jadwalList.length}
            </span>
          )}
        </button>
      </div>

      {activeSubTab === "input" ? (
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#0d7480] dark:text-teal-400" />
                Jadwal &amp; Roster Mengajar (Opsional)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isi jam tatap muka &amp; pembagian JP (opsional). Jika diisi, pembagian JP/pertemuan otomatis diselaraskan ke Perangkat Ajar, Modul Ajar, dan LKPD.
              </p>
            </div>
            {onNavigateToPerangkat && rosterSummaries.length > 0 && (
              <button
                type="button"
                onClick={onNavigateToPerangkat}
                className="px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 text-[#0d7480] dark:text-teal-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Gunakan di Perangkat Ajar</span>
              </button>
            )}
          </div>

          <form
            onSubmit={handleAddJadwal}
            className="bg-slate-50 dark:bg-slate-950/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Hari *</label>
                <select
                  value={hari}
                  onChange={(e) => setHari(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                >
                  {HARI_SEKOLAH.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Rentang Jam *</label>
                <input
                  type="text"
                  placeholder="Contoh: 07:30 - 09:00"
                  value={jam}
                  onChange={(e) => setJam(e.target.value)}
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Kelas *</label>
                <select
                  value={kelas}
                  onChange={(e) => setKelas(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                  required
                >
                  <option value="">Pilih Kelas</option>
                  {kelasOptions.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Mata Pelajaran *</label>
                <select
                  value={mapel}
                  onChange={(e) => setMapel(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                  required
                >
                  <option value="">Pilih Mapel</option>
                  {mapelList.map((m) => (
                    <option key={m.id} value={m.namaMapel}>
                      {m.namaMapel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Detail Roster Opsional */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 items-end">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jumlah JP / Sesi (Opsional)</label>
                <select
                  value={jumlahJp}
                  onChange={(e) => setJumlahJp(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                >
                  <option value="">Otomatis dari Jam ({inferJpFromJamRange(jam, inferMenitPerJp(kelas, Number(menitPerJp) || undefined))} JP)</option>
                  <option value="1">1 JP</option>
                  <option value="2">2 JP</option>
                  <option value="3">3 JP</option>
                  <option value="4">4 JP</option>
                  <option value="5">5 JP</option>
                  <option value="6">6 JP</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jam Ke- (Opsional)</label>
                <input
                  type="text"
                  placeholder="Contoh: 1 - 3"
                  value={jamKe}
                  onChange={(e) => setJamKe(e.target.value)}
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Durasi / JP (Opsional)</label>
                <select
                  value={menitPerJp}
                  onChange={(e) => setMenitPerJp(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
                >
                  <option value="">Otomatis Jenjang</option>
                  <option value="35">35 Menit (SD)</option>
                  <option value="40">40 Menit (SMP)</option>
                  <option value="45">45 Menit (SMA/SMK)</option>
                </select>
              </div>
              <button
                type="submit"
                className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer min-h-[34px]"
              >
                <Plus className="w-4 h-4" />
                <span>Simpan Jadwal</span>
              </button>
            </div>
          </form>

          {/* Schedule List Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3 w-24">Hari</th>
                  <th className="p-3">Jam Mengajar</th>
                  <th className="p-3 text-center">Beban JP</th>
                  <th className="p-3 text-center">Kelas</th>
                  <th className="p-3">Mata Pelajaran</th>
                  <th className="p-3 text-center w-28">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {jadwalList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Belum ada jadwal mengajar. Fitur ini opsional &mdash; Anda tetap dapat langsung membuat Perangkat Ajar &amp; Modul Ajar kapan saja.
                    </td>
                  </tr>
                ) : (
                  jadwalList.map((j) => {
                    const estMenit = inferMenitPerJp(j.kelas, j.menitPerJp);
                    const effJp = inferJpFromJamRange(j.jam, estMenit, j.jumlahJp);
                    return (
                      <tr key={j.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                        <td className="p-3 font-bold text-[#0d7480] dark:text-teal-400">{j.hari}</td>
                        <td className="p-3 font-mono font-semibold">
                          <div>{j.jam}</div>
                          {j.jamKe && <span className="text-[10px] text-slate-500">Jam ke-{j.jamKe}</span>}
                        </td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                            {effJp} JP {j.jumlahJp ? "" : "(est.)"}
                          </span>
                        </td>
                        <td className="p-3 text-center font-bold">
                          <span className="bg-slate-100 dark:bg-slate-700 px-2.5 py-1 rounded-md">{j.kelas}</span>
                        </td>
                        <td className="p-3 font-bold text-slate-800 dark:text-slate-100">{j.mapel}</td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={() => handleStartEditModal(j)}
                              className="p-1.5 text-[#0d7480] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-lg transition-colors cursor-pointer"
                              title="Edit Jadwal"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteJadwal(j.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </div>
      ) : activeSubTab === "roster" ? (
        <div className="space-y-6">
          {/* Header & Sync Guide */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-[#0d7480] dark:text-teal-400" />
                  Matriks Roster Pelajaran Mingguan (Opsional)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Ringkasan jadwal per hari (Senin&ndash;Sabtu) dan distribusi JP per kelas/mapel. Data ini opsional dan langsung terbaca oleh RME, Prota, Prosem, Modul Ajar, serta LKPD per pertemuan.
                </p>
              </div>
              {onNavigateToPerangkat && (
                <button
                  type="button"
                  onClick={onNavigateToPerangkat}
                  className="px-4 py-2 rounded-xl bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Susun Perangkat Ajar</span>
                </button>
              )}
            </div>

            {jadwalList.length === 0 ? (
              <div className="p-8 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-center space-y-2">
                <Layers className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Roster Pelajaran Masih Kosong</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Pengisian Roster bersifat opsional. Tambahkan jadwal di tab &ldquo;Tambah &amp; Kelola Jadwal&rdquo; bila Anda ingin pembagian JP &amp; frekuensi pertemuan mingguan otomatis mengisi Perangkat Ajar dan Modul Ajar.
                </p>
              </div>
            ) : (
              <>
                {/* Rekap Distribusi JP & Pertemuan per Mapel / Kelas */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {rosterSummaries.map(({ kelas: kls, mapel: mpl, summary }) => (
                    <div
                      key={`${kls}-${mpl}`}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1f3038] dark:text-white truncate">{mpl}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 shrink-0">
                          Kelas {kls}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-full font-bold bg-teal-50 dark:bg-teal-950/70 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800 tabular-nums">
                          {summary.totalJpPerMinggu} JP / Minggu
                        </span>
                        <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                          {summary.pertemuanPerMinggu} Pertemuan / Pekan
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Pola Sesi: <strong>{summary.slots.map((s) => `${s.hari} ${s.jp} JP`).join(" + ")}</strong> (@ {summary.menitPerJp} menit/JP)
                      </p>
                    </div>
                  ))}
                </div>

                {/* Grid Roster Mingguan Senin - Sabtu */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2">
                  {HARI_SEKOLAH.map((dayName) => {
                    const dayItems = jadwalList
                      .filter((j) => (j.hari || "").toLowerCase() === dayName.toLowerCase())
                      .sort((a, b) => (a.jam || "").localeCompare(b.jam || ""));

                    return (
                      <div
                        key={dayName}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 overflow-hidden flex flex-col"
                      >
                        <div className="px-3 py-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                          <span className="text-xs font-bold text-[#1f3038] dark:text-white">{dayName}</span>
                          <span className="text-[10px] font-mono text-slate-500">{dayItems.length} sesi</span>
                        </div>
                        <div className="p-2.5 space-y-2 flex-1">
                          {dayItems.length === 0 ? (
                            <p className="text-[11px] text-slate-400 text-center py-4">Tidak ada jadwal</p>
                          ) : (
                            dayItems.map((item) => {
                              const jpCount = inferJpFromJamRange(item.jam, inferMenitPerJp(item.kelas, item.menitPerJp), item.jumlahJp);
                              return (
                                <div
                                  key={item.id}
                                  className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1 shadow-2xs"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{item.jam}</span>
                                    <span className="text-[10px] font-bold text-[#0d7480] dark:text-teal-300">{jpCount} JP</span>
                                  </div>
                                  <p className="text-xs font-bold text-slate-800 dark:text-white leading-tight">{item.mapel}</p>
                                  <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                                    <span>Kelas {item.kelas}</span>
                                    {item.jamKe && <span>Ke-{item.jamKe}</span>}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Riwayat & Rekapitulasi Jadwal View */
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600" />
              Riwayat & Rekapitulasi Jadwal Mengajar
            </h2>
            <p className="text-xs text-slate-500">
              Rekapitulasi lengkap jadwal tatap muka. Anda dapat mengedit, menyimpan pembaruan, atau menghapus entri jadwal.
            </p>
          </div>

          {/* Stats Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Total Jadwal</p>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{jadwalList.length}</p>
            </div>
            <div className="bg-blue-50 dark:bg-blue-950/40 p-3 rounded-xl border border-blue-200 dark:border-blue-800/60">
              <p className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase">Total Kelas Diajar</p>
              <p className="text-lg font-extrabold text-blue-800 dark:text-blue-200">
                {Array.from(new Set(jadwalList.map((j) => j.kelas))).length}
              </p>
            </div>
            <div className="bg-indigo-50 dark:bg-indigo-950/40 p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/60">
              <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">Total Mapel Diajar</p>
              <p className="text-lg font-extrabold text-indigo-800 dark:text-indigo-200">
                {Array.from(new Set(jadwalList.map((j) => j.mapel))).length}
              </p>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800/60">
              <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">Hari Aktif Mengajar</p>
              <p className="text-lg font-extrabold text-amber-800 dark:text-amber-200">
                {Array.from(new Set(jadwalList.map((j) => j.hari))).length}
              </p>
            </div>
          </div>

          {/* Rekap Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-950/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Filter Hari</label>
              <select
                value={rekapHariFilter}
                onChange={(e) => setRekapHariFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-bold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
              >
                <option value="">Semua Hari</option>
                <option value="Senin">Senin</option>
                <option value="Selasa">Selasa</option>
                <option value="Rabu">Rabu</option>
                <option value="Kamis">Kamis</option>
                <option value="Jumat">Jumat</option>
                <option value="Sabtu">Sabtu</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Filter Kelas</label>
              <select
                value={rekapKelasFilter}
                onChange={(e) => setRekapKelasFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-bold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
              >
                <option value="">Semua Kelas</option>
                {kelasOptions.map((k) => (
                  <option key={k} value={k}>
                    Kelas {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Filter Mapel</label>
              <select
                value={rekapMapelFilter}
                onChange={(e) => setRekapMapelFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-bold border rounded-lg bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 outline-none"
              >
                <option value="">Semua Mapel</option>
                {mapelList.map((m) => (
                  <option key={m.id} value={m.namaMapel}>
                    {m.namaMapel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Interactive Table with Action Buttons: Edit, Simpan, Hapus */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3 text-center w-12">No</th>
                  <th className="p-3 w-28">Hari</th>
                  <th className="p-3">Jam Mengajar</th>
                  <th className="p-3 text-center">Kelas</th>
                  <th className="p-3">Mata Pelajaran</th>
                  <th className="p-3 text-center w-32">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {filteredJadwalList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Tidak ada data jadwal ditemukan.
                    </td>
                  </tr>
                ) : (
                  filteredJadwalList.map((item, idx) => {
                    const isEditing = editingRowId === item.id;

                    if (isEditing && editRowData) {
                      return (
                        <tr key={item.id} className="bg-blue-50/70 dark:bg-blue-950/40">
                          <td className="p-3 text-center font-bold text-blue-600">{idx + 1}</td>
                          <td className="p-2">
                            <select
                              value={editRowData.hari}
                              onChange={(e) => setEditRowData({ ...editRowData, hari: e.target.value })}
                              className="px-2 py-1 text-xs font-bold border rounded bg-white dark:bg-slate-800 border-blue-400 outline-none w-24"
                            >
                              <option value="Senin">Senin</option>
                              <option value="Selasa">Selasa</option>
                              <option value="Rabu">Rabu</option>
                              <option value="Kamis">Kamis</option>
                              <option value="Jumat">Jumat</option>
                              <option value="Sabtu">Sabtu</option>
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={editRowData.jam}
                              onChange={(e) => setEditRowData({ ...editRowData, jam: e.target.value })}
                              className="px-2 py-1 text-xs font-bold border rounded bg-white dark:bg-slate-800 border-blue-400 outline-none w-32"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="text"
                              value={editRowData.kelas}
                              onChange={(e) => setEditRowData({ ...editRowData, kelas: e.target.value })}
                              className="px-2 py-1 text-xs font-bold border rounded bg-white dark:bg-slate-800 border-blue-400 outline-none text-center w-20"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={editRowData.mapel}
                              onChange={(e) => setEditRowData({ ...editRowData, mapel: e.target.value })}
                              className="px-2 py-1 text-xs font-bold border rounded bg-white dark:bg-slate-800 border-blue-400 outline-none w-full"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <div className="flex items-center justify-center space-x-1">
                              <button
                                onClick={() => handleSaveRowEdit(item.id)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center space-x-1 shadow-xs cursor-pointer"
                                title="Simpan Perubahan"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>Simpan</span>
                              </button>
                              <button
                                onClick={() => {
                                  setEditingRowId(null);
                                  setEditRowData(null);
                                }}
                                className="bg-slate-300 hover:bg-slate-400 text-slate-800 dark:bg-slate-700 dark:text-slate-200 px-2 py-1 rounded-lg text-xs font-bold cursor-pointer"
                                title="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                        <td className="p-3 text-center font-semibold text-slate-500">{idx + 1}</td>
                        <td className="p-3 font-bold text-blue-600 dark:text-blue-400">{item.hari}</td>
                        <td className="p-3 font-mono font-semibold">{item.jam}</td>
                        <td className="p-3 text-center font-bold">
                          <span className="bg-slate-100 dark:bg-slate-700 px-2.5 py-1 rounded-md">{item.kelas}</span>
                        </td>
                        <td className="p-3 font-bold text-slate-800 dark:text-slate-100">{item.mapel}</td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={() => handleStartRowEdit(item)}
                              className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors cursor-pointer"
                              title="Edit Data"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteJadwal(item.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors cursor-pointer"
                              title="Hapus Data"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </div>
      )}

      {/* Modal Edit Jadwal */}
      {editingJadwal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-700 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <h3 className="font-bold text-slate-800 dark:text-white text-sm flex items-center gap-2">
                <Pencil className="w-4 h-4 text-blue-600" />
                <span>Edit Jadwal Mengajar</span>
              </h3>
              <button
                onClick={() => setEditingJadwal(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Hari *</label>
                <select
                  value={editHari}
                  onChange={(e) => setEditHari(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                >
                  <option value="Senin">Senin</option>
                  <option value="Selasa">Selasa</option>
                  <option value="Rabu">Rabu</option>
                  <option value="Kamis">Kamis</option>
                  <option value="Jumat">Jumat</option>
                  <option value="Sabtu">Sabtu</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Rentang Jam *</label>
                  <input
                    type="text"
                    value={editJam}
                    onChange={(e) => setEditJam(e.target.value)}
                    placeholder="Contoh: 07:30 - 09:00"
                    className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 font-bold outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Jumlah JP (Opsional)</label>
                  <select
                    value={editJumlahJp}
                    onChange={(e) => setEditJumlahJp(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                  >
                    <option value="">Otomatis</option>
                    <option value="1">1 JP</option>
                    <option value="2">2 JP</option>
                    <option value="3">3 JP</option>
                    <option value="4">4 JP</option>
                    <option value="5">5 JP</option>
                    <option value="6">6 JP</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Jam Ke- (Opsional)</label>
                  <input
                    type="text"
                    value={editJamKe}
                    onChange={(e) => setEditJamKe(e.target.value)}
                    placeholder="1 - 3"
                    className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Menit / JP (Opsional)</label>
                  <select
                    value={editMenitPerJp}
                    onChange={(e) => setEditMenitPerJp(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                  >
                    <option value="">Otomatis Jenjang</option>
                    <option value="35">35 Menit</option>
                    <option value="40">40 Menit</option>
                    <option value="45">45 Menit</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Kelas *</label>
                <select
                  value={editKelas}
                  onChange={(e) => setEditKelas(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                  required
                >
                  <option value="">Pilih Kelas</option>
                  {kelasOptions.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Mata Pelajaran *</label>
                <select
                  value={editMapel}
                  onChange={(e) => setEditMapel(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 outline-none"
                  required
                >
                  <option value="">Pilih Mapel</option>
                  {mapelList.map((m) => (
                    <option key={m.id} value={m.namaMapel}>
                      {m.namaMapel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setEditingJadwal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

