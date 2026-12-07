import test from "node:test";
import assert from "node:assert/strict";
import { categorizeJenisPenilaian, hitungNilaiAkhirSiswa } from "../src/utils/penilaianHelper";
import { buildCompleteModulAjarHtml, buildPerMeetingLkpdHtml } from "../src/utils/athirahModulBuilder";
import { buildKurikulumMerdekaDocument } from "../src/utils/kurikulumMerdekaBuilder";
import {
  extractSyncDataFromPerangkat,
  savePerangkatSyncData,
  getPerangkatSyncData,
  syncModulStateToPerangkat
} from "../src/utils/perangkatSyncHelper";
import {
  deriveRosterFromJadwal,
  calculateMeetingsFromPattern,
  recalculateAllocationForMeetings,
  parseTotalJpFromWaktu
} from "../src/utils/rosterHelper";
import {
  parseCpElemen,
  extractCurriculumUnitsFromHtml,
  extractElemenFromAnalisisCpHtml,
  extractUpstreamReference,
  buildCanonicalCurriculumPlan,
  validateGeneratedPerangkatHtml,
  checkPerangkatDocsAlignmentWithRme,
  evaluatePerangkatCacheStaleness
} from "../src/utils/perangkatCurriculumHelper";
import { DataNilai } from "../src/types";

const makeNilai = (jenis: string, nilai: number | ""): DataNilai => ({
  id: `id_${jenis}_${nilai}`,
  waktu: "2026-11-27",
  jenis,
  mapel: "Matematika",
  kelas: "VII A",
  idSiswa: "s1",
  namaSiswa: "Siswa Contoh",
  nilai,
  namaGuru: "Guru Contoh"
});

test("categorizeJenisPenilaian membedakan sumatif, uts, uas, dan nilai_tambah", () => {
  assert.equal(categorizeJenisPenilaian("UH1"), "sumatif");
  assert.equal(categorizeJenisPenilaian("UTS"), "uts");
  assert.equal(categorizeJenisPenilaian("Penilaian Tengah Semester"), "uts");
  assert.equal(categorizeJenisPenilaian("UAS"), "uas");
  assert.equal(categorizeJenisPenilaian("Nilai Tambah"), "nilai_tambah");
  assert.equal(categorizeJenisPenilaian("Public Speaking"), "nilai_tambah");
  assert.equal(categorizeJenisPenilaian("Keaktifan Kelas"), "nilai_tambah");
});

test("hitungNilaiAkhirSiswa menghitung rumus 50/35/15, memisah Nilai Tambah, dan membatasi maks 100", () => {
  const res = hitungNilaiAkhirSiswa([
    makeNilai("UH1", 80),
    makeNilai("UH2", 80),
    makeNilai("UTS", 80),
    makeNilai("UAS", 80)
  ]);
  assert.equal(res.avgSumatif, 80);
  assert.equal(res.valUts, 80);
  assert.equal(res.valUas, 80);
  assert.equal(res.nilaiTambah, 0);
  assert.equal(res.nilaiMurni, 80);
  assert.equal(res.nilaiAkhir, 80);
  assert.equal(res.predikat, "B");

  // Nilai Tambah tidak boleh merusak rata-rata sumatif dan total akhir dibatasi maksimal 100
  const capped = hitungNilaiAkhirSiswa([
    makeNilai("UH1", 90),
    makeNilai("UTS", 95),
    makeNilai("UAS", 95),
    makeNilai("Public Speaking", 12),
    makeNilai("Keaktifan", 5)
  ]);
  assert.equal(capped.avgSumatif, 90);
  assert.equal(capped.nilaiTambah, 17);
  assert.equal(capped.nilaiMurni, 92.5);
  assert.equal(capped.nilaiAkhir, 100);
  assert.equal(capped.predikat, "A");
});

test("hitungNilaiAkhirSiswa mengembalikan null untuk nilai kosong dan mengecek ambang predikat", () => {
  const empty = hitungNilaiAkhirSiswa([]);
  assert.equal(empty.nilaiAkhir, null);
  assert.equal(empty.predikat, "-");

  const cGrade = hitungNilaiAkhirSiswa([
    makeNilai("UH1", 70),
    makeNilai("UTS", 70),
    makeNilai("UAS", 70)
  ]);
  assert.equal(cGrade.nilaiAkhir, 70);
  assert.equal(cGrade.predikat, "C");

  const dGrade = hitungNilaiAkhirSiswa([
    makeNilai("UH1", 69.9),
    makeNilai("UTS", 69.9),
    makeNilai("UAS", 69.9)
  ]);
  assert.equal(dGrade.predikat, "D");
});

test("buildCompleteModulAjarHtml dan LKPD menjaga presisi template Athirah 015/017", () => {
  const baseInput = {
    namaGuru: "Ahmad Rifky",
    namaSekolah: "SMP Islam Athirah",
    mataPelajaran: "Matematika",
    topik: "Bilangan Bulat",
    kelas: "VII",
    fase: "D",
    jenjang: "SMP",
    waktu: "2 JP",
    jumlahPertemuan: "2",
    model: "Problem Based Learning",
    tujuan: "Siswa mampu memahami operasi bilangan bulat.",
    programKhas: "Public Speaking",
    sertakanKop: true,
    sertakanTtd: true,
    sertakanLkpd: true,
    sertakanLampiran017: true
  };

  for (const formatOutput of ["sekolah_format1_iso", "sekolah_format2_iso"]) {
    const html = buildCompleteModulAjarHtml({ ...baseInput, formatOutput });
    assert.ok(html.includes("#9CC2E5"), `${formatOutput} wajib memakai header #9CC2E5`);
    assert.ok(html.includes("Public Speaking"), `${formatOutput} wajib memuat Program Khas Public Speaking`);
    assert.ok(html.includes("[PM: Mindful]"), `${formatOutput} wajib memuat label PM Mindful`);
    assert.ok(html.includes("[PM: Joyful]"), `${formatOutput} wajib memuat label PM Joyful`);
    assert.ok(html.includes("[PM: Meaningful]"), `${formatOutput} wajib memuat label PM Meaningful`);
    assert.ok(html.includes("017/F/KUR"), `${formatOutput} wajib menyertakan Lampiran 017`);
  }

  const lkpd = buildPerMeetingLkpdHtml(baseInput);
  assert.ok(lkpd.includes("lkpd-pertemuan-container"));
  assert.ok(lkpd.includes("Public Speaking"));
});

test("buildKurikulumMerdekaDocument Prosem langsung mencakup Semester 1 dan Semester 2", () => {
  const prosemHtml = buildKurikulumMerdekaDocument("prosem", {
    school: "SMP Islam Athirah",
    subject: "Matematika",
    level: "Fase D / Kelas VII",
    year: "2026/2027",
    jpPerMinggu: "4 JP/Minggu"
  });
  assert.ok(prosemHtml.includes("SEMESTER 1") || prosemHtml.includes("Semester 1") || prosemHtml.includes("Ganjil"));
  assert.ok(prosemHtml.includes("SEMESTER 2") || prosemHtml.includes("Semester 2") || prosemHtml.includes("Genap"));
});

function withMockLocalStorage(fn: (store: Map<string, string>) => void) {
  const store = new Map<string, string>();
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, val: string) => {
        store.set(key, String(val));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      }
    }
  });
  try {
    fn(store);
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, "localStorage", prevDescriptor);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
}

test("extractSyncDataFromPerangkat mengekstrak daftar bab dan TP dari tabel HTML AI saat CP berupa paragraf bebas", () => {
  withMockLocalStorage(() => {
    const syncData = extractSyncDataFromPerangkat(
      {
        subject: "IPA",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "4",
        cpElemen:
          "Pada akhir fase D peserta didik memahami konsep pengukuran zat kalor serta sistem organ secara utuh dalam kehidupan sehari-hari."
      },
      {
        atp: `
          <table>
            <thead>
              <tr><th>No</th><th>Topik / Materi Pokok</th><th>Tujuan Pembelajaran</th><th>JP</th><th>Semester</th></tr>
            </thead>
            <tbody>
              <tr><td>1</td><td>Pengukuran dan Metode Ilmiah</td><td>Peserta didik mampu melakukan pengukuran besaran pokok menggunakan alat ukur presisi.</td><td>6 JP</td><td>1</td></tr>
              <tr><td>2</td><td>Struktur dan Fungsi Sel</td><td>Peserta didik mampu menganalisis perbedaan sel hewan dan sel tumbuhan melalui mikroskop.</td><td>8 JP</td><td>1</td></tr>
              <tr><td>3</td><td>Usaha, Energi, dan Pesawat Sederhana</td><td>Peserta didik mampu menghitung besar usaha serta merancang proyek pesawat sederhana.</td><td>8 JP</td><td>2</td></tr>
            </tbody>
          </table>
        `
      }
    );

    assert.equal(syncData.daftarBab.length, 3);
    assert.ok(syncData.daftarBab[0].judulBab.includes("Pengukuran dan Metode Ilmiah"));
    assert.ok(syncData.daftarBab[1].tujuanPembelajaran.includes("sel hewan dan sel tumbuhan"));
    assert.equal(syncData.daftarBab[2].semester, "2");
    assert.equal(syncData.daftarBab[1].jumlahPertemuan, "4");
  });
});

test("rantai sinkronisasi Perangkat -> Modul -> LKPD mempertahankan selectedBabId, format template, model, dan isolasi UID", () => {
  withMockLocalStorage(() => {
    localStorage.setItem("edadmin_active_uid", "guru_uid_A");
    const perangkatSync = extractSyncDataFromPerangkat({
      subject: "Matematika",
      level: "Fase D / Kelas VII",
      teacher: "Guru A"
    });
    savePerangkatSyncData(perangkatSync);

    const bab3 = perangkatSync.daftarBab[2];
    assert.ok(bab3, "Bab 3 Matematika wajib tersedia");

    syncModulStateToPerangkat(
      {
        mataPelajaran: "Matematika",
        kelas: "VII B",
        fase: "Fase D (Kelas 7-9)",
        jenjang: "SMP",
        semester: "Genap",
        topik: bab3.judulBab,
        tujuan: "1. Peserta didik mampu membuktikan teorema Pythagoras melalui eksplorasi kelompok.",
        waktu: "8 JP",
        jumlahPertemuan: "4",
        jpPerPertemuan: 2,
        model: "Project Based Learning (PjBL)",
        programKhas: "Public Speaking",
        formatOutput: "bawaan_ringkas" as any,
        templateCategory: "bawaan"
      },
      perangkatSync.daftarBab,
      bab3.id,
      false,
      "modul_ajar"
    );

    const hydratedForLkpd = getPerangkatSyncData();
    assert.ok(hydratedForLkpd);
    assert.equal(hydratedForLkpd.selectedBabId, bab3.id);
    assert.equal(hydratedForLkpd.activeJumlahPertemuan, "4");
    assert.equal(hydratedForLkpd.model, "Project Based Learning (PjBL)");
    assert.equal(hydratedForLkpd.templateCategory, "bawaan");
    assert.equal(hydratedForLkpd.programKhas, "Public Speaking");

    // Pastikan HTML LKPD mewarisi tujuan spesifik dan model tanpa menyertakan KOP Athirah ketika templateCategory="bawaan"
    const lkpdHtml = buildPerMeetingLkpdHtml({
      namaGuru: hydratedForLkpd.namaGuru,
      namaSekolah: hydratedForLkpd.namaSekolah,
      mataPelajaran: hydratedForLkpd.mataPelajaran,
      topik: hydratedForLkpd.activeTopik || bab3.judulBab,
      kelas: hydratedForLkpd.kelas,
      fase: hydratedForLkpd.fase,
      jenjang: hydratedForLkpd.jenjang,
      waktu: hydratedForLkpd.activeWaktu || "8 JP",
      jumlahPertemuan: hydratedForLkpd.activeJumlahPertemuan || "4",
      model: hydratedForLkpd.model || "Problem Based Learning (PBL)",
      tujuan: hydratedForLkpd.activeTujuan || bab3.tujuanPembelajaran,
      programKhas: hydratedForLkpd.programKhas,
      templateCategory: hydratedForLkpd.templateCategory,
      formatOutput: "standar_merdeka"
    });
    assert.ok(lkpdHtml.includes("Project Based Learning (PjBL)"));
    assert.ok(lkpdHtml.includes("membuktikan teorema Pythagoras"));
    assert.ok(!lkpdHtml.includes("015-LKPD-1"));

    // Pastikan isolasi data antar akun guru
    localStorage.setItem("edadmin_active_uid", "guru_uid_B");
    assert.equal(getPerangkatSyncData(), null);
  });
});

test("deriveRosterFromJadwal menghitung pola JP tidak seragam dan mencegah duplikasi kelas paralel", () => {
  const jadwalParalel = [
    { id: "1", hari: "Selasa", jam: "07:30 - 09:30", kelas: "VIII A", mapel: "Matematika", jumlahJp: 3 },
    { id: "2", hari: "Jumat", jam: "09:45 - 11:05", kelas: "VIII A", mapel: "Matematika" }, // 80 menit @40 mnt = 2 JP
    { id: "3", hari: "Senin", jam: "07:30 - 09:30", kelas: "VIII B", mapel: "Matematika", jumlahJp: 3 },
    { id: "4", hari: "Kamis", jam: "09:45 - 11:05", kelas: "VIII B", mapel: "Matematika", jumlahJp: 2 }
  ];

  // Memilih VIII A saja agar JP mingguan tetap 5 JP (bukan 10 JP gabungan VIII A + VIII B)
  const summary = deriveRosterFromJadwal(jadwalParalel, "Matematika", "Fase D / Kelas VIII");
  assert.equal(summary.isActive, true);
  assert.equal(summary.matchedKelas, "VIII A");
  assert.equal(summary.totalJpPerMinggu, 5);
  assert.equal(summary.pertemuanPerMinggu, 2);
  assert.deepEqual(summary.polaJpPerPertemuan, [3, 2]);
  assert.deepEqual(summary.hariPertemuanList, ["Selasa", "Jumat"]);

  const alloc10Jp = calculateMeetingsFromPattern(10, summary.polaJpPerPertemuan, summary.hariPertemuanList, 40);
  assert.equal(alloc10Jp.jumlahPertemuan, 4);
  assert.deepEqual(alloc10Jp.polaBab, [3, 2, 3, 2]);
  assert.deepEqual(alloc10Jp.hariBab, ["Selasa", "Jumat", "Selasa", "Jumat"]);
});

test("rantai penuh Roster [3, 2] meneruskan durasi dinamis per pertemuan ke Modul Ajar 015 dan LKPD", () => {
  withMockLocalStorage(() => {
    const syncWithRoster = extractSyncDataFromPerangkat({
      subject: "Matematika",
      level: "Fase D / Kelas VIII",
      jpPerMinggu: "5 JP/Minggu (2 Pertemuan/Pekan)",
      customInstructions: "Bab 1: Teorema Pythagoras (10 JP)\nBab 2: Lingkaran (10 JP)",
      rme: {
        summary: {
          pekanGanjil: 19,
          pekanGenap: 18,
          jpGanjil: 95,
          jpGenap: 90,
          jpPerMinggu: 5,
          pertemuanPerMinggu: 2,
          polaJpPerPertemuan: [3, 2],
          hariPertemuanList: ["Selasa", "Jumat"],
          rosterRingkasan: "Selasa (3 JP) & Jumat (2 JP) • 5 JP/Minggu (2 Pertemuan/Pekan)"
        }
      }
    });

    assert.equal(syncWithRoster.daftarBab[0].jumlahPertemuan, "4");
    assert.deepEqual(syncWithRoster.daftarBab[0].polaJpPerPertemuan, [3, 2, 3, 2]);
    assert.deepEqual(syncWithRoster.daftarBab[0].hariPertemuanList, ["Selasa", "Jumat", "Selasa", "Jumat"]);

    const modulHtml = buildCompleteModulAjarHtml({
      namaGuru: "Guru Roster",
      namaSekolah: "SMP Islam Athirah",
      mataPelajaran: "Matematika",
      topik: syncWithRoster.daftarBab[0].judulBab,
      kelas: "VIII A",
      fase: "Fase D",
      jenjang: "SMP",
      waktu: syncWithRoster.daftarBab[0].alokasiWaktu,
      jumlahPertemuan: syncWithRoster.daftarBab[0].jumlahPertemuan,
      polaJpPerPertemuan: syncWithRoster.daftarBab[0].polaJpPerPertemuan,
      hariPertemuanList: syncWithRoster.daftarBab[0].hariPertemuanList,
      model: "Problem Based Learning (PBL)",
      formatOutput: "sekolah_format1_iso",
      templateCategory: "sekolah",
      programKhas: "Public Speaking"
    });

    assert.ok(modulHtml.includes("Pertemuan Ke-1 dari 4 (3 JP / 120 Menit • Selasa)"));
    assert.ok(modulHtml.includes("Pertemuan Ke-2 dari 4 (2 JP / 80 Menit • Jumat)"));
    assert.ok(modulHtml.includes("#9CC2E5"));

    const lkpdHtml = buildPerMeetingLkpdHtml({
      namaGuru: "Guru Roster",
      namaSekolah: "SMP Islam Athirah",
      mataPelajaran: "Matematika",
      topik: syncWithRoster.daftarBab[0].judulBab,
      kelas: "VIII A",
      fase: "Fase D",
      jenjang: "SMP",
      waktu: syncWithRoster.daftarBab[0].alokasiWaktu,
      jumlahPertemuan: "4",
      polaJpPerPertemuan: [3, 2, 3, 2],
      hariPertemuanList: ["Selasa", "Jumat", "Selasa", "Jumat"],
      formatOutput: "sekolah_format1_iso",
      templateCategory: "sekolah"
    });

    assert.ok(lkpdHtml.includes("3 JP (120 Menit) • Selasa"));
    assert.ok(lkpdHtml.includes("2 JP (80 Menit) • Jumat"));
  });
});

test("parseCpElemen tidak pernah memecah nama elemen dan deskripsinya menjadi 2 elemen atau 2 kode berbeda", () => {
  // 1. Format multi-baris default aplikasi (nama elemen diakhiri titik dua, deskripsi di baris berikutnya)
  const defaultMultiLine = `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat, rasional, dan irasional meliputi: pecahan, persen, dan rasio.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar serta menyelesaikan sistem persamaan linier.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menghitung luas lingkaran, volume bangun ruang, dan teorema Pythagoras.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu merumuskan pertanyaan, mengumpulkan, menyajikan, dan menganalisis data.`;

  const res1 = parseCpElemen(defaultMultiLine, "Matematika");
  assert.equal(res1.hasExplicitElements, true);
  assert.equal(res1.elemenList.length, 4);
  assert.deepEqual(
    res1.elemenList.map((e) => e.name),
    ["Bilangan", "Aljabar", "Pengukuran & Geometri", "Analisis Data dan Peluang"]
  );
  assert.ok(res1.elemenList[0].desc.includes("bilangan bulat, rasional, dan irasional meliputi: pecahan"));
  assert.equal(new Set(res1.elemenList.map((e) => e.kodeElemen)).size, 4);

  // 2. Format pasangan eksplisit "Elemen:" dan "Deskripsi Elemen N:"
  const labeledPairs = `Elemen: Berpikir Komputasional
Deskripsi Elemen 1: Peserta didik mampu menerapkan berpikir komputasional untuk menyelesaikan persoalan logis.

Elemen: Literasi Digital
Deskripsi Elemen 2: Peserta didik mampu memanfaatkan aplikasi digital secara aman dan beretika.`;

  const res2 = parseCpElemen(labeledPairs, "Informatika");
  assert.equal(res2.elemenList.length, 2);
  assert.deepEqual(
    res2.elemenList.map((e) => e.name),
    ["Berpikir Komputasional", "Literasi Digital"]
  );
  assert.ok(res2.elemenList[0].desc.includes("berpikir komputasional"));
  assert.ok(res2.elemenList[1].desc.includes("aplikasi digital"));

  // 3. Format copy-paste PDF Kemendikbud tanpa titik dua, multi-paragraf, dan sambungan baris huruf kecil
  const pdfCopyPaste = `Bilangan
Pada akhir fase D, peserta didik dapat membaca, menulis, dan membandingkan bilangan bulat, rasional,
dan bilangan irasional.
Mereka dapat menerapkan operasi aritmetika pada bilangan real.
Aljabar
Pada akhir fase D peserta didik dapat mengenali, memprediksi dan menggeneralisasi pola dalam bentuk susunan benda.`;

  const res3 = parseCpElemen(pdfCopyPaste, "Matematika");
  assert.equal(res3.elemenList.length, 2);
  assert.deepEqual(
    res3.elemenList.map((e) => e.name),
    ["Bilangan", "Aljabar"]
  );
  assert.ok(res3.elemenList[0].desc.includes("dan bilangan irasional."));
  assert.ok(res3.elemenList[0].desc.includes("operasi aritmetika"));

  // 4. Format salinan tabel (tab) + sub-poin bernomor pada Keterampilan Proses IPA
  const ipaTableAndNested = `Elemen\tCapaian Pembelajaran
Pemahaman IPA\tPeserta didik mampu melakukan klasifikasi makhluk hidup dan menganalisis sistem organ.

Keterampilan Proses
1. Mengamati: Menggunakan berbagai alat bantu dalam melakukan pengukuran.
2. Mempertanyakan dan memprediksi: Mengajukan pertanyaan ilmiah secara mandiri.`;

  const res4 = parseCpElemen(ipaTableAndNested, "IPA");
  assert.equal(res4.elemenList.length, 2);
  assert.deepEqual(
    res4.elemenList.map((e) => e.name),
    ["Pemahaman IPA", "Keterampilan Proses"]
  );
  assert.ok(res4.elemenList[1].desc.includes("1. Mengamati:"));
  assert.ok(res4.elemenList[1].desc.includes("2. Mempertanyakan"));
});

test("rantai 6 dokumen Perangkat Ajar (Analisis CP -> TP -> ATP -> Prota -> Prosem -> KKTP) 100% konsisten kode, materi, dan JP RME", () => {
  const customRmeGanjil = [
    { month: "Juli", totalWeeks: 4, nonEffective: 2, effective: 2, note: "MPLS (2 Pekan)" },
    { month: "Agustus", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Efektif (diedit guru jadi 4 pekan)" },
    { month: "September", totalWeeks: 4, nonEffective: 1, effective: 3, note: "STS Ganjil" },
    { month: "Oktober", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Efektif" },
    { month: "November", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Efektif" },
    { month: "Desember", totalWeeks: 4, nonEffective: 3, effective: 1, note: "SAS, Rapor & Libur" }
  ]; // Total 19 pekan efektif
  const customRmeGenap = [
    { month: "Januari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Efektif" },
    { month: "Februari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Efektif" },
    { month: "Maret", totalWeeks: 5, nonEffective: 2, effective: 3, note: "Ramadhan & STS" },
    { month: "April", totalWeeks: 4, nonEffective: 2, effective: 2, note: "Idul Fitri & US" },
    { month: "Mei", totalWeeks: 5, nonEffective: 1, effective: 4, note: "SAT" },
    { month: "Juni", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Rapor & Libur" }
  ]; // Total 18 pekan efektif

  const baseForm = {
    school: "SMP Islam Athirah Baruga Antang",
    subject: "Matematika",
    singkatanMapel: "MTK",
    level: "Fase D / Kelas VIII",
    year: "2026/2027",
    jpPerMinggu: "3 JP/Minggu",
    cpElemen: `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat dan rasional.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar dan SPLDV.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menggunakan teorema Pythagoras dan transformasi geometri.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu menganalisis data dan menentukan peluang.`,
    rme: {
      ganjil: customRmeGanjil,
      genap: customRmeGenap,
      summary: {
        pekanGanjil: 19,
        pekanGenap: 18,
        totalPekan: 37,
        jpGanjil: 57,
        jpGenap: 54,
        totalJp: 111,
        jpIntrakurikuler: 111,
        jpPerMinggu: 3
      }
    }
  };

  const plan = buildCanonicalCurriculumPlan(baseForm);
  assert.equal(plan.elemenList.length, 4, "Analisis CP wajib tepat 4 elemen utuh, bukan 8 baris pecah");
  assert.equal(plan.sem1Units.reduce((a, u) => a + u.jp, 0), 57, "Total JP Sem 1 wajib persis = 57 JP RME");
  assert.equal(plan.sem2Units.reduce((a, u) => a + u.jp, 0), 54, "Total JP Sem 2 wajib persis = 54 JP RME");
  for (const u of plan.units) {
    assert.equal(
      u.polaJpPerPertemuan.reduce((a, b) => a + b, 0),
      u.jp,
      `Unit ${u.kodeTp}: sum(polaJpPerPertemuan) wajib sama persis dengan u.jp`
    );
    assert.ok(u.jp <= 18, `Unit ${u.kodeTp} tidak boleh terlalu gemuk (${u.jp} JP)`);
  }

  const analisisCpHtml = buildKurikulumMerdekaDocument("analisis_cp", baseForm);
  assert.ok(analisisCpHtml.includes("(4 ELEMEN UTUH)"));
  assert.ok(!analisisCpHtml.includes("Kajian mendalam materi Peserta didik"));

  const tpHtml = buildKurikulumMerdekaDocument("tp", baseForm);
  const atpHtml = buildKurikulumMerdekaDocument("atp", baseForm);
  const protaHtml = buildKurikulumMerdekaDocument("prota", baseForm);
  const prosemHtml = buildKurikulumMerdekaDocument("prosem", baseForm);
  const kktpHtml = buildKurikulumMerdekaDocument("kktp", baseForm);

  const tpUnits = extractCurriculumUnitsFromHtml(tpHtml);
  const atpUnits = extractCurriculumUnitsFromHtml(atpHtml);
  const protaUnits = extractCurriculumUnitsFromHtml(protaHtml);
  const prosemUnits = extractCurriculumUnitsFromHtml(prosemHtml);

  assert.equal(tpUnits.length, plan.units.length);
  assert.deepEqual(
    atpUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    tpUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    "ATP wajib persis sama kode, JP, dan semester dengan TP"
  );
  assert.deepEqual(
    protaUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    atpUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    "PROTA wajib persis mengikuti ATP (dan tidak menghitung ganda Bagian B RME)"
  );
  assert.deepEqual(
    prosemUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    protaUnits.map((u) => [u.kodeTp, u.jp, u.semester]),
    "PROSEM wajib persis mengikuti PROTA"
  );
  // KKTP wajib memuat semua Kode TP dari rencana kurikulum, bukan 3 baris hardcoded lama
  for (const u of plan.units) {
    assert.ok(kktpHtml.includes(u.kodeTp), `KKTP wajib memuat ${u.kodeTp}`);
  }

  // Verifikasi sel biru di PROSEM (background-color:#d0e4f7) jumlah angkanya === total JP RME (57 + 54 = 111 JP)
  const blueCellMatches = [...prosemHtml.matchAll(/background-color:#d0e4f7[^>]*>(\d+)<\/td>/gi)];
  const blueSum = blueCellMatches.reduce((acc, m) => acc + parseInt(m[1], 10), 0);
  assert.equal(blueSum, 111, "Total sel JP biru pada PROSEM wajib persis sama dengan 111 JP RME");
});

test("PROTA dan PROSEM mewarisi persis Kode TP, Materi Pokok, dan JP dari dokumen ATP AI sebelumnya", () => {
  const aiAtpHtml = `
    <div class="section-title">C. TABEL ALUR TUJUAN PEMBELAJARAN</div>
    <table>
      <thead>
        <tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Tujuan Pembelajaran</th><th>Materi Pokok</th><th>Alokasi JP</th><th>Semester</th></tr>
      </thead>
      <tbody>
        <tr><td>1</td><td>TP.IPA.8.1</td><td>Pemahaman IPA</td><td>Peserta didik mampu menjelaskan struktur dan fungsi sel makhluk hidup.</td><td>Pengenalan Sel</td><td>10 JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.IPA.8.2</td><td>Pemahaman IPA</td><td>Peserta didik mampu menganalisis sistem pencernaan dan peredaran darah manusia.</td><td>Struktur Tubuh Manusia</td><td>8 JP</td><td>1</td></tr>
        <tr><td>3</td><td>TP.IPA.8.3</td><td>Pemahaman IPA</td><td>Peserta didik mampu menghitung besar usaha, energi, dan pesawat sederhana.</td><td>Usaha dan Energi</td><td>12 JP</td><td>2</td></tr>
        <tr><td>4</td><td>TP.IPA.8.4</td><td>Keterampilan Proses</td><td>Peserta didik mampu menyelidiki sifat getaran, gelombang, dan cahaya melalui eksperimen.</td><td>Getaran dan Gelombang</td><td>6 JP</td><td>2</td></tr>
      </tbody>
    </table>
    <div class="section-title">D. REKAPITULASI ALOKASI WAKTU</div>
    <table>
      <thead>
        <tr><th>No</th><th>Elemen CP</th><th>Jumlah TP</th><th>JP Sem 1</th><th>JP Sem 2</th><th>Total JP</th></tr>
      </thead>
      <tbody>
        <tr><td>1</td><td>Pemahaman IPA</td><td>3</td><td>18 JP</td><td>12 JP</td><td>30 JP</td></tr>
        <tr><td>2</td><td>Keterampilan Proses</td><td>1</td><td>0 JP</td><td>6 JP</td><td>6 JP</td></tr>
      </tbody>
    </table>
  `;

  const upstreamForProta = extractUpstreamReference("prota", { atp: aiAtpHtml });
  assert.ok(upstreamForProta?.units);
  assert.equal(upstreamForProta.units.length, 4, "Bagian D Rekapitulasi tidak boleh ikut terambil sebagai unit TP");
  assert.deepEqual(
    upstreamForProta.units.map((u) => [u.kodeTp, u.materiPokok, u.jp, u.semester]),
    [
      ["TP.IPA.8.1", "Pengenalan Sel", 10, "1"],
      ["TP.IPA.8.2", "Struktur Tubuh Manusia", 8, "1"],
      ["TP.IPA.8.3", "Usaha dan Energi", 12, "2"],
      ["TP.IPA.8.4", "Getaran dan Gelombang", 6, "2"]
    ]
  );

  const protaHtml = buildKurikulumMerdekaDocument("prota", {
    subject: "IPA",
    singkatanMapel: "IPA",
    level: "Fase D / Kelas VIII",
    jpPerMinggu: "4 JP/Minggu",
    upstreamReference: upstreamForProta
  });
  const protaExtracted = extractCurriculumUnitsFromHtml(protaHtml);
  assert.deepEqual(
    protaExtracted.map((u) => [u.kodeTp, u.materiPokok, u.jp, u.semester]),
    upstreamForProta.units.map((u) => [u.kodeTp, u.materiPokok, u.jp, u.semester])
  );

  const upstreamForProsem = extractUpstreamReference("prosem", { prota: protaHtml, atp: aiAtpHtml });
  const prosemHtml = buildKurikulumMerdekaDocument("prosem", {
    subject: "IPA",
    singkatanMapel: "IPA",
    level: "Fase D / Kelas VIII",
    jpPerMinggu: "4 JP/Minggu",
    upstreamReference: upstreamForProsem
  });
  const prosemExtracted = extractCurriculumUnitsFromHtml(prosemHtml);
  assert.deepEqual(
    prosemExtracted.map((u) => [u.kodeTp, u.materiPokok, u.jp, u.semester]),
    upstreamForProta.units.map((u) => [u.kodeTp, u.materiPokok, u.jp, u.semester])
  );
});

test("extractSyncDataFromPerangkat tidak menggandakan JP tabel RME bulanan di PROTA dan memprioritaskan materi aktual dibanding 4 blok elemen", () => {
  withMockLocalStorage(() => {
    const aiProtaWithCalendar = `
      <div class="section-title">B. DISTRIBUSI MINGGU EFEKTIF — KALENDER PENDIDIKAN</div>
      <table>
        <thead>
          <tr><th>Sem</th><th>Bulan</th><th>Minggu Kalender</th><th>Tdk Efektif</th><th>Efektif</th><th>JP</th><th>Keterangan</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>Juli</td><td>4</td><td>2</td><td>2</td><td>6 JP</td><td>MPLS</td></tr>
          <tr><td>1</td><td>Agustus</td><td>5</td><td>0</td><td>5</td><td>15 JP</td><td>Efektif</td></tr>
          <tr><td>1</td><td>September</td><td>4</td><td>1</td><td>3</td><td>9 JP</td><td>STS</td></tr>
          <tr><td>1</td><td>Oktober</td><td>5</td><td>0</td><td>5</td><td>15 JP</td><td>Efektif</td></tr>
          <tr><td>1</td><td>November</td><td>4</td><td>0</td><td>4</td><td>12 JP</td><td>Efektif</td></tr>
          <tr><td>1</td><td>Desember</td><td>4</td><td>3</td><td>1</td><td>3 JP</td><td>SAS</td></tr>
        </tbody>
      </table>
      <div class="section-title">C. RENCANA PROGRAM TAHUNAN</div>
      <table>
        <thead>
          <tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Tujuan Pembelajaran &amp; Materi Pokok</th><th>Alokasi JP</th><th>Semester</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>TP.MTK.1.1</td><td>Bilangan</td><td><strong>Bab 1: Bilangan Berpangkat</strong> — Peserta didik mampu memahami sifat eksponen dan notasi ilmiah.</td><td>15 JP</td><td>1</td></tr>
          <tr><td>2</td><td>TP.MTK.1.2</td><td>Bilangan</td><td><strong>Bab 2: Bentuk Akar</strong> — Peserta didik mampu menyederhanakan dan mengoperasikan bentuk akar.</td><td>15 JP</td><td>1</td></tr>
          <tr><td>3</td><td>TP.MTK.2.1</td><td>Aljabar</td><td><strong>Bab 3: Persamaan Linear</strong> — Peserta didik mampu menyelesaikan PLSV dan pertidaksamaan.</td><td>15 JP</td><td>1</td></tr>
          <tr><td>4</td><td>TP.MTK.2.2</td><td>Aljabar</td><td><strong>Bab 4: Relasi dan Fungsi</strong> — Peserta didik mampu menyajikan relasi dan fungsi dalam grafik.</td><td>15 JP</td><td>1</td></tr>
          <tr><td>5</td><td>TP.MTK.3.1</td><td>Geometri</td><td><strong>Bab 5: Teorema Pythagoras</strong> — Peserta didik mampu membuktikan dan menerapkan Pythagoras.</td><td>18 JP</td><td>2</td></tr>
          <tr><td>6</td><td>TP.MTK.3.2</td><td>Geometri</td><td><strong>Bab 6: Lingkaran</strong> — Peserta didik mampu menentukan keliling, luas, dan panjang busur lingkaran.</td><td>18 JP</td><td>2</td></tr>
          <tr><td>7</td><td>TP.MTK.4.1</td><td>Analisis Data</td><td><strong>Bab 7: Statistika</strong> — Peserta didik mampu menghitung mean, median, modus, dan kuartil data.</td><td>18 JP</td><td>2</td></tr>
        </tbody>
      </table>
    `;

    const syncData = extractSyncDataFromPerangkat(
      {
        subject: "Matematika",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "3 JP/Minggu",
        cpElemen: `Elemen 1 — Bilangan:\nPeserta didik mampu memahami bilangan.\n\nElemen 2 — Aljabar:\nPeserta didik mampu memahami aljabar.\n\nElemen 3 — Geometri:\nPeserta didik mampu memahami geometri.\n\nElemen 4 — Analisis Data:\nPeserta didik mampu menganalisis data.`,
        rme: {
          summary: {
            pekanGanjil: 20,
            pekanGenap: 18,
            totalPekan: 38,
            jpGanjil: 60,
            jpGenap: 54,
            totalJp: 114,
            jpIntrakurikuler: 114,
            jpPerMinggu: 3
          }
        }
      },
      { prota: aiProtaWithCalendar }
    );

    // Wajib menghasilkan 7 materi aktual dari Bagian C PROTA (bukan 4 blok elemen mentah & bukan hasil penjumlahan Bagian B!)
    assert.equal(syncData.daftarBab.length, 7);
    assert.deepEqual(
      syncData.daftarBab.map((b) => b.totalJpBab),
      [15, 15, 15, 15, 18, 18, 18]
    );
    assert.deepEqual(
      syncData.daftarBab.map((b) => b.jumlahPertemuan),
      ["5", "5", "5", "5", "6", "6", "6"]
    );
    assert.equal(
      syncData.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0),
      114
    );
  });
});

test("penyelarasan matematis Total JP <-> Jumlah Pertemuan di rosterHelper dan athirahModulBuilder", () => {
  // Invarian: sum(polaBab) === totalJpBab untuk semua kombinasi (habis dibagi, tidak habis dibagi, Roster bervariasi, JP besar)
  const cases: Array<{ totalJp: number; pola?: number[]; hari?: string[]; fallbackJp: number }> = [
    { totalJp: 12, fallbackJp: 3 },
    { totalJp: 10, fallbackJp: 3 },
    { totalJp: 7, fallbackJp: 2 },
    { totalJp: 11, pola: [3, 2], hari: ["Selasa", "Jumat"], fallbackJp: 3 },
    { totalJp: 40, fallbackJp: 2 }
  ];

  for (const c of cases) {
    const res = calculateMeetingsFromPattern(c.totalJp, c.pola, c.hari, 40, c.fallbackJp);
    assert.equal(
      res.polaBab.reduce((a, b) => a + b, 0),
      c.totalJp,
      `sum(polaBab) wajib persis = ${c.totalJp} JP (dapat ${res.polaBab.join("+")})`
    );
    assert.equal(res.polaBab.length, res.jumlahPertemuan);
  }

  // Perubahan manual jumlah pertemuan selalu menyelaraskan Total JP
  const recalcRoster = recalculateAllocationForMeetings(3, {
    polaRoster: [3, 2],
    hariRoster: ["Selasa", "Jumat"],
    menitPerJp: 40
  });
  assert.equal(recalcRoster.totalJp, 8);
  assert.deepEqual(recalcRoster.polaBab, [3, 2, 3]);
  assert.deepEqual(recalcRoster.hariBab, ["Selasa", "Jumat", "Selasa"]);

  // parseTotalJpFromWaktu membedakan "4 x 45 JP" (= 4 JP @45 mnt) vs "3 Pertemuan × 2 JP" (= 6 JP)
  assert.equal(parseTotalJpFromWaktu("4 x 45 JP"), 4);
  assert.equal(parseTotalJpFromWaktu("3 Pertemuan × 2 JP"), 6);
  assert.equal(parseTotalJpFromWaktu("12 JP (4 Pertemuan × 3 JP @ 40 Menit)"), 12);

  // buildCompleteModulAjarHtml tidak menduplikasi "(4 Pertemuan)" dan menghormati waktu "8 JP" walau jpPerPertemuan lama = 3
  const modulHtml = buildCompleteModulAjarHtml({
    namaGuru: "Guru Uji",
    namaSekolah: "SMP Islam Athirah",
    mataPelajaran: "Matematika",
    topik: "Bab 1: Bilangan Berpangkat",
    kelas: "VIII A",
    fase: "Fase D",
    jenjang: "SMP",
    waktu: "8 JP",
    jumlahPertemuan: "4",
    jpPerPertemuan: 3, // nilai lama/stale yang bertentangan dengan 8 JP / 4 pertemuan
    model: "Problem Based Learning (PBL)",
    formatOutput: "sekolah_format1_iso",
    templateCategory: "sekolah",
    programKhas: "Public Speaking"
  });

  assert.ok(modulHtml.includes("8 JP (4 Pertemuan × 2 JP @ 40 Menit)"));
  assert.ok(!modulHtml.includes("(4 Pertemuan) (4 Pertemuan)"));
  assert.ok(modulHtml.includes("Pertemuan Ke-1 dari 4 (2 JP / 80 Menit)"));
});

test("extractElemenFromAnalisisCpHtml menjaga deskripsi CP utuh saat berantai Analisis CP -> TP", () => {
  const form = {
    subject: "Matematika",
    singkatanMapel: "MTK",
    level: "Fase D / Kelas VIII",
    jpPerMinggu: "3 JP/Minggu",
    cpElemen: `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat dan rasional secara kontekstual.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi konkret ke dalam bentuk aljabar dan SPLDV.`
  };

  const analisisHtml = buildKurikulumMerdekaDocument("analisis_cp", form);
  const extracted = extractElemenFromAnalisisCpHtml(analisisHtml);
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].name, "Bilangan");
  assert.ok(
    extracted[0].desc.includes("membaca, menulis, membandingkan bilangan bulat"),
    `Deskripsi Elemen 1 tidak boleh tertimpa nama elemen (dapat: ${extracted[0].desc})`
  );
  assert.notEqual(extracted[0].desc, extracted[0].name);

  const upstreamForTp = extractUpstreamReference("tp", { analisis_cp: analisisHtml });
  assert.ok(upstreamForTp?.elemenList);
  assert.ok(upstreamForTp.elemenList[1].desc.includes("bentuk aljabar dan SPLDV"));

  const chainedTpHtml = buildKurikulumMerdekaDocument("tp", {
    ...form,
    upstreamReference: upstreamForTp
  });
  assert.ok(chainedTpHtml.includes("membaca, menulis, membandingkan bilangan bulat"));
  assert.ok(chainedTpHtml.includes("bentuk aljabar dan SPLDV"));
});

test("parseCpElemen tangguh pada format Markdown, dwibahasa Kemendikbud, titik dua internal, sub-poin bernomor, dan deskripsi ringkas", () => {
  // 1. Dwibahasa resmi Kemendikbud Bahasa Inggris
  const englishCp = `Menyimak – Berbicara (Listening – Speaking)
Pada akhir Fase D, peserta didik menggunakan bahasa Inggris untuk berinteraksi.

Membaca – Memirsa (Reading – Viewing)
Pada akhir Fase D, peserta didik membaca dan merespons teks familiar.

Menulis – Mempresentasikan (Writing – Presenting)
Pada akhir Fase D, peserta didik mengomunikasikan ide secara tertulis.`;
  const resEng = parseCpElemen(englishCp, "Bahasa Inggris");
  assert.deepEqual(
    resEng.elemenList.map((e) => e.name),
    [
      "Menyimak – Berbicara (Listening – Speaking)",
      "Membaca – Memirsa (Reading – Viewing)",
      "Menulis – Mempresentasikan (Writing – Presenting)"
    ]
  );

  // 2. Markdown bold **Elemen 1: ...** / **Deskripsi:**
  const mdCp = `**Elemen 1: Bilangan**
**Deskripsi:** Peserta didik dapat membaca bilangan bulat.

**Elemen 2: Aljabar**
**Deskripsi:** Peserta didik dapat mengenali pola aljabar.`;
  const resMd = parseCpElemen(mdCp, "Matematika");
  assert.equal(resMd.elemenList.length, 2);
  assert.deepEqual(
    resMd.elemenList.map((e) => e.name),
    ["Bilangan", "Aljabar"]
  );
  assert.ok(resMd.elemenList[0].desc.includes("membaca bilangan bulat"));

  // 3. Titik dua internal & kalimat lanjutan "Elemen ini..."
  const colonContCp = `Elemen 1 — Pemahaman IPA:
Peserta didik mampu melakukan klasifikasi makhluk hidup.
Cakupan materi meliputi: zat dan perubahannya, suhu dan kalor, serta gerak dan gaya.
Elemen ini membahas keterkaitan fenomena alam`;
  const resColon = parseCpElemen(colonContCp, "IPA");
  assert.equal(resColon.elemenList.length, 1);
  assert.equal(resColon.elemenList[0].name, "Pemahaman IPA");
  assert.ok(resColon.elemenList[0].desc.includes("Cakupan materi meliputi:"));
  assert.ok(resColon.elemenList[0].desc.includes("Elemen ini membahas"));

  // 4. Elemen bernomor dengan sub-poin bernomor bersarang (IPA)
  const nestedNumCp = `1. Pemahaman IPA
Peserta didik mampu melakukan klasifikasi makhluk hidup.
2. Keterampilan Proses
1. Mengamati: Menggunakan berbagai alat bantu.
2. Mempertanyakan dan memprediksi: Mengajukan pertanyaan ilmiah.`;
  const resNested = parseCpElemen(nestedNumCp, "IPA");
  assert.equal(resNested.elemenList.length, 2);
  assert.deepEqual(
    resNested.elemenList.map((e) => e.name),
    ["Pemahaman IPA", "Keterampilan Proses"]
  );
  assert.ok(resNested.elemenList[1].desc.includes("1. Mengamati:"));
  assert.ok(resNested.elemenList[1].desc.includes("2. Mempertanyakan"));

  // 5. Deskripsi ringkas berawalan KKO tanpa titik & tanpa "Peserta didik"
  const shortVerbCp = `Bilangan
Memahami operasi hitung bilangan bulat dan rasional
Aljabar
Menyelesaikan persamaan linear satu dan dua variabel`;
  const resShort = parseCpElemen(shortVerbCp, "Matematika");
  assert.deepEqual(
    resShort.elemenList.map((e) => e.name),
    ["Bilangan", "Aljabar"]
  );

  // 6. Nama dalam kurung & format inline "Elemen 1: Bilangan — Deskripsi: ..."
  const parenInline = `Elemen 1 (Bilangan): Peserta didik mampu memahami bilangan bulat.
Elemen 2: Aljabar — Deskripsi: Peserta didik mampu menyelesaikan SPLDV.`;
  const resParen = parseCpElemen(parenInline, "Matematika");
  assert.deepEqual(
    resParen.elemenList.map((e) => [e.kodeElemen, e.name]),
    [
      ["BIL", "Bilangan"],
      ["ALJ", "Aljabar"]
    ]
  );
  assert.ok(resParen.elemenList[1].desc.includes("menyelesaikan SPLDV"));
});

test("extractCurriculumUnitsFromHtml akurat pada rowspan/colspan, banner <th>, judul Rekapitulasi PROTA, >16 unit, dan PROSEM overflow", () => {
  const rowspanAtp = `
    <div class="section-title">C. REKAPITULASI PROGRAM TAHUNAN (PROTA)</div>
    <table>
      <thead>
        <tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Tujuan Pembelajaran</th><th>Materi Pokok</th><th>Alokasi JP</th><th>Semester</th></tr>
      </thead>
      <tbody>
        <tr><th colspan="7">SEMESTER 1 (GANJIL)</th></tr>
        <tr><td>1</td><td>TP.MTK.1.1</td><td rowspan="2">Bilangan</td><td>Peserta didik memahami bilangan bulat.</td><td>Bilangan Bulat</td><td>10 (4 Pertemuan)</td><td rowspan="2">1</td></tr>
        <tr><td>2</td><td>TP.MTK.1.2</td><td>Peserta didik memahami pecahan.</td><td>Bilangan Pecahan</td><td>8 JP</td></tr>
        <tr><th colspan="7">SEMESTER 2 (GENAP)</th></tr>
        <tr><td>3</td><td>TP.MTK.2.1</td><td rowspan="2">Aljabar</td><td>Peserta didik memahami bentuk aljabar.</td><td>Bentuk Aljabar</td><td>12 JP</td><td rowspan="2">2</td></tr>
        <tr><td>4</td><td>TP.MTK.2.2</td><td>Peserta didik menyelesaikan PLSV.</td><td>PLSV</td><td>10 JP</td></tr>
      </tbody>
    </table>
  `;

  const extracted = extractCurriculumUnitsFromHtml(rowspanAtp);
  assert.deepEqual(
    extracted.map((u) => [u.kodeTp, u.elemenName, u.materiPokok, u.jp, u.semester]),
    [
      ["TP.MTK.1.1", "Bilangan", "Bilangan Bulat", 10, "1"],
      ["TP.MTK.1.2", "Bilangan", "Bilangan Pecahan", 8, "1"],
      ["TP.MTK.2.1", "Aljabar", "Bentuk Aljabar", 12, "2"],
      ["TP.MTK.2.2", "Aljabar", "PLSV", 10, "2"]
    ]
  );

  // Pastikan 18 unit tidak terpotong pada batas 16
  withMockLocalStorage(() => {
    const rows18 = Array.from({ length: 18 }, (_, i) =>
      `<tr><td>${i + 1}</td><td>TP.MTK.${i + 1}</td><td>Bilangan</td><td>Topik Materi ${i + 1}</td><td>Peserta didik memahami topik ${i + 1} secara mendalam.</td><td>10 JP</td><td>${i < 9 ? 1 : 2}</td></tr>`
    ).join("");
    const html18 = `<table><thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead><tbody>${rows18}</tbody></table>`;
    const sync18 = extractSyncDataFromPerangkat({ subject: "Matematika", jpPerMinggu: "5" }, { prota: html18 });
    assert.equal(sync18.daftarBab.length, 18);
  });

  // PROSEM overflow: jika total JP eksplisit Sem 1 > RME standar, sel biru tetap tepat = total JP semua baris
  const overflowProsem = buildKurikulumMerdekaDocument("prosem", {
    subject: "Matematika",
    jpPerMinggu: "3 JP/Minggu",
    customInstructions:
      "Semester 1:\nBab 1: A (24 JP)\nBab 2: B (24 JP)\nBab 3: C (24 JP)\nSemester 2:\nBab 4: D (24 JP)\nBab 5: E (24 JP)"
  });
  const blueSum = [...overflowProsem.matchAll(/background-color:#d0e4f7[^>]*>(\d+)<\/td>/gi)].reduce(
    (acc, m) => acc + parseInt(m[1], 10),
    0
  );
  assert.equal(blueSum, 120, "Total sel biru PROSEM tidak boleh kehilangan JP saat alokasi kustom > RME standar");
});

test("anti-polusi polaJpPerPertemuan usang, self-healing cache lama, proporsionalitas CP kosong 5 JP/minggu, dan guard validasi AI", () => {
  // 1. athirahModulBuilder mengabaikan polaJpPerPertemuan usang yang bertentangan dengan waktu/jumlahPertemuan
  const modulHtml = buildCompleteModulAjarHtml({
    namaGuru: "Guru",
    namaSekolah: "SMP Islam Athirah",
    mataPelajaran: "Matematika",
    topik: "Bab 2: Aljabar",
    kelas: "VIII",
    fase: "D",
    jenjang: "SMP",
    waktu: "8 JP",
    jumlahPertemuan: "4",
    polaJpPerPertemuan: [3, 2, 3, 2, 3], // pola usang milik bab lain (13 JP / 5 pertemuan)
    formatOutput: "sekolah_format1_iso",
    templateCategory: "sekolah"
  });
  assert.ok(modulHtml.includes("8 JP (4 Pertemuan × 2 JP @ 40 Menit)"));

  withMockLocalStorage(() => {
    // 2. syncModulStateToPerangkat benar-benar menghapus polaJpPerPertemuan saat diubah ke seragam (undefined)
    const init = extractSyncDataFromPerangkat({
      subject: "Matematika",
      level: "Fase D / Kelas VIII",
      jpPerMinggu: "5 JP/Minggu",
      customInstructions: "Bab 1: Eksponen (13 JP)\nBab 2: Pythagoras (6 JP)",
      rme: {
        summary: {
          pekanGanjil: 20,
          pekanGenap: 18,
          jpGanjil: 100,
          jpGenap: 90,
          jpPerMinggu: 5,
          polaJpPerPertemuan: [3, 2],
          hariPertemuanList: ["Selasa", "Jumat"],
          rosterRingkasan: "Selasa 3 JP & Jumat 2 JP"
        }
      }
    });
    savePerangkatSyncData(init);
    const updated = syncModulStateToPerangkat(
      {
        mataPelajaran: "Matematika",
        topik: init.daftarBab[0].judulBab,
        waktu: "8 JP (4 Pertemuan × 2 JP @ 40 Menit)",
        jumlahPertemuan: "4",
        jpPerPertemuan: 2,
        polaJpPerPertemuan: undefined,
        hariPertemuanList: undefined
      },
      init.daftarBab,
      "bab-1",
      false,
      "modul_ajar"
    );
    assert.equal(updated.daftarBab[0].polaJpPerPertemuan, undefined);
    assert.equal(updated.polaJpPerPertemuan, undefined);

    // 3. Self-healing cache localStorage lama yang kontradiktif ("50 JP (16 Pertemuan × 2 JP)")
    localStorage.setItem(
      "edufutura_perangkat_ajar_sync",
      JSON.stringify({
        mataPelajaran: "Matematika",
        fase: "Fase D (Kelas 7-9)",
        kelas: "VIII",
        jenjang: "SMP",
        daftarBab: [
          {
            id: "bab-1",
            nomor: 1,
            judulBab: "Bab 1: Bilangan",
            ringkasanMateri: "Test",
            tujuanPembelajaran: "Test",
            alokasiWaktu: "50 JP (16 Pertemuan × 2 JP)",
            jumlahPertemuan: "16",
            jpPerPertemuan: 2,
            polaJpPerPertemuan: [3, 2, 3],
            semester: "1"
          }
        ]
      })
    );
    const healed = getPerangkatSyncData();
    assert.ok(healed);
    const healedBab = healed.daftarBab[0];
    assert.ok(healedBab.polaJpPerPertemuan);
    assert.equal(
      healedBab.polaJpPerPertemuan.reduce((a, b) => a + b, 0),
      50,
      "Cache lama yang kontradiktif wajib sembuh otomatis dengan sum(pola) === totalJpBab"
    );
    assert.equal(healedBab.polaJpPerPertemuan.length, Number(healedBab.jumlahPertemuan));

    // 4. CP kosong pada mapel 5 JP/minggu (190 JP/tahun) tidak boleh menumpuk 50 JP / 20 pertemuan per bab
    const emptyCp5Jp = extractSyncDataFromPerangkat({
      subject: "Matematika",
      level: "Fase D / Kelas VIII",
      jpPerMinggu: "5 JP/Minggu",
      cpElemen: "",
      rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 100, jpGenap: 90, jpPerMinggu: 5 } }
    });
    assert.ok(emptyCp5Jp.daftarBab.length >= 8);
    assert.ok(
      emptyCp5Jp.daftarBab.every((b) => (b.totalJpBab || 0) <= 20),
      "Setiap bab wajib memiliki JP proporsional (<= 20 JP), bukan 45-50 JP"
    );
  });

  // 5. Validator HTML hasil AI menolak PROSEM 1 semester saja dan PROTA yang melenceng jauh dari hulu
  const oneSemProsem = `<div><h3>SEMESTER 1 (GANJIL)</h3><table><thead><tr><th>No</th><th>Kode TP</th><th>Materi Pokok</th><th>JP</th></tr></thead><tbody><tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>12 JP</td></tr></tbody></table></div>`.repeat(2);
  assert.equal(validateGeneratedPerangkatHtml("prosem", oneSemProsem, { subject: "Matematika" }).valid, false);

  const driftedProta = `<div><h3>PROGRAM TAHUNAN</h3><table><thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead><tbody><tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Bilangan</td><td>Peserta didik memahami bilangan.</td><td>60 JP</td><td>1</td></tr></tbody></table></div>`;
  assert.equal(
    validateGeneratedPerangkatHtml("prota", driftedProta, {
      subject: "Matematika",
      upstreamReference: {
        sourceDoc: "atp",
        units: [
          { kodeTp: "TP.1", elemenName: "Bilangan", materiPokok: "A", tujuanPembelajaran: "TP A", jp: 12, semester: "1" },
          { kodeTp: "TP.2", elemenName: "Aljabar", materiPokok: "B", tujuanPembelajaran: "TP B", jp: 12, semester: "1" },
          { kodeTp: "TP.3", elemenName: "Geometri", materiPokok: "C", tujuanPembelajaran: "TP C", jp: 12, semester: "2" },
          { kodeTp: "TP.4", elemenName: "Statistika", materiPokok: "D", tujuanPembelajaran: "TP D", jp: 12, semester: "2" }
        ]
      }
    }).valid,
    false
  );
});

test("validateGeneratedPerangkatHtml menangkap drift parsial Analisis CP & TP (4 elemen menjadi 5-6 baris atau baris deskripsi palsu)", () => {
  const fourElemCp = `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat dan rasional.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar dan SPLDV.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menggunakan teorema Pythagoras dan transformasi geometri.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu menganalisis data dan menentukan peluang.`;

  const baseCpForm = { subject: "Matematika", cpElemen: fourElemCp };

  const makeAnalisisTable = (rowsHtml: string) => `
    <div class="doc-title">ANALISIS CAPAIAN PEMBELAJARAN</div>
    <div class="section-title">D. ELEMEN CP</div>
    <table>
      <thead>
        <tr><th>No</th><th>Kode</th><th>Elemen CP</th><th>Deskripsi Elemen</th><th>Cakupan Konten</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;

  // 1. Drift parsial 4 -> 5 baris dengan nama elemen palsu berawalan "Deskripsi"
  const partialDeskripsiHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Operasi bilangan bulat dan rasional.</td><td>Bilangan Bulat</td></tr>
    <tr><td>2</td><td>DE1</td><td>Deskripsi Elemen 1</td><td>Peserta didik mampu membaca bilangan bulat.</td><td>Pecahan</td></tr>
    <tr><td>3</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik mampu menyelesaikan SPLDV.</td><td>Aljabar</td></tr>
    <tr><td>4</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik mampu menerapkan Pythagoras.</td><td>Geometri</td></tr>
    <tr><td>5</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Peserta didik mampu menganalisis data.</td><td>Statistika</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", partialDeskripsiHtml, baseCpForm).valid, false);

  // 2. Drift parsial 4 -> 6 baris dengan baris berawalan "Peserta didik..." & "Pada akhir..."
  //    (sebelumnya lolos karena filter extractElemenFromAnalisisCpHtml menyembunyikan baris deskripsi!)
  const partialSentenceRowsHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Kajian bilangan bulat.</td><td>Bilangan</td></tr>
    <tr><td>2</td><td>PD1</td><td>Peserta didik mampu membaca, menulis, dan membandingkan bilangan bulat.</td><td>Deskripsi lanjutan</td><td>Bilangan</td></tr>
    <tr><td>3</td><td>ALJ</td><td>Aljabar</td><td>Kajian aljabar dan SPLDV.</td><td>Aljabar</td></tr>
    <tr><td>4</td><td>PAF</td><td>Pada akhir pembelajaran siswa mampu menyelesaikan SPLDV secara kritis.</td><td>Deskripsi lanjutan</td><td>Aljabar</td></tr>
    <tr><td>5</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Kajian Pythagoras.</td><td>Geometri</td></tr>
    <tr><td>6</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Kajian statistika dan peluang.</td><td>Statistika</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", partialSentenceRowsHtml, baseCpForm).valid, false);

  // 3. Drift parsial 4 -> 5 baris dengan nama elemen tambahan buatan AI (bukan kalimat deskripsi)
  const extraHallucinatedRowHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Peserta didik memahami bilangan bulat.</td><td>Bilangan</td></tr>
    <tr><td>2</td><td>PRC</td><td>Pecahan dan Rasio</td><td>Peserta didik memahami pecahan dan rasio.</td><td>Pecahan</td></tr>
    <tr><td>3</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik memahami aljabar.</td><td>Aljabar</td></tr>
    <tr><td>4</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik memahami geometri.</td><td>Geometri</td></tr>
    <tr><td>5</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Peserta didik memahami data.</td><td>Statistika</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", extraHallucinatedRowHtml, baseCpForm).valid, false);

  // 4. AI menghilangkan 1 elemen (4 -> 3 baris) dan AI menduplikasi nama elemen
  const droppedElemHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Peserta didik memahami bilangan.</td><td>Bilangan</td></tr>
    <tr><td>2</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik memahami aljabar.</td><td>Aljabar</td></tr>
    <tr><td>3</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik memahami geometri.</td><td>Geometri</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", droppedElemHtml, baseCpForm).valid, false);

  const duplicatedElemHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Peserta didik memahami bilangan bulat.</td><td>Bilangan</td></tr>
    <tr><td>2</td><td>BI2</td><td>Bilangan</td><td>Peserta didik memahami pecahan.</td><td>Pecahan</td></tr>
    <tr><td>3</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik memahami aljabar.</td><td>Aljabar</td></tr>
    <tr><td>4</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik memahami geometri.</td><td>Geometri</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", duplicatedElemHtml, baseCpForm).valid, false);

  // 5. Bahkan saat cpElemen kosong (hasExplicitElements=false), baris palsu "Deskripsi" tetap ditolak
  assert.equal(
    validateGeneratedPerangkatHtml("analisis_cp", partialDeskripsiHtml, { subject: "Matematika", cpElemen: "" }).valid,
    false
  );

  // 6. Analisis CP yang sah (tepat 4 elemen utuh sesuai input) wajib lulus
  const validAnalisisHtml = makeAnalisisTable(`
    <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Peserta didik mampu membaca, menulis, membandingkan bilangan bulat dan rasional.</td><td>Bilangan Bulat &amp; Rasional</td></tr>
    <tr><td>2</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar dan SPLDV.</td><td>Aljabar &amp; SPLDV</td></tr>
    <tr><td>3</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik mampu menggunakan teorema Pythagoras dan transformasi geometri.</td><td>Pythagoras &amp; Geometri</td></tr>
    <tr><td>4</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Peserta didik mampu menganalisis data dan menentukan peluang.</td><td>Statistika &amp; Peluang</td></tr>
  `);
  assert.equal(validateGeneratedPerangkatHtml("analisis_cp", validAnalisisHtml, baseCpForm).valid, true);

  // 7. Panduan Kode Elemen pada dokumen TP yang memecah deskripsi menjadi baris elemen palsu ditolak
  const corruptedTpHtml = `
    <div><h3>B. PANDUAN KODE ELEMEN</h3>
    <table><thead><tr><th>No</th><th>Kode Elemen</th><th>Elemen CP</th><th>Deskripsi Elemen</th></tr></thead>
    <tbody>
      <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Memahami bilangan.</td></tr>
      <tr><td>2</td><td>DSK</td><td>Deskripsi</td><td>Peserta didik mampu membaca bilangan.</td></tr>
    </tbody></table></div>
    <div><h3>C. DAFTAR TP</h3>
    <table><thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
    <tbody><tr><td>1</td><td>TP.MTK.1.1</td><td>Bilangan</td><td>Bilangan Bulat</td><td>Peserta didik memahami bilangan bulat.</td><td>12 JP</td><td>1</td></tr></tbody></table></div>
  `;
  assert.equal(validateGeneratedPerangkatHtml("tp", corruptedTpHtml, baseCpForm).valid, false);
});

test("validateGeneratedPerangkatHtml menegakkan batas ketat JP (±5%), unit, semester, anti-bloat, dan validasi RME tunggal pada PROTA/PROSEM", () => {
  const upstream8Units = [
    { kodeTp: "TP.MTK.01.01", elemenName: "Bilangan", materiPokok: "Bilangan Bulat", tujuanPembelajaran: "Memahami bilangan bulat.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.01.02", elemenName: "Bilangan", materiPokok: "Bilangan Rasional", tujuanPembelajaran: "Memahami bilangan rasional.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.02.01", elemenName: "Aljabar", materiPokok: "Bentuk Aljabar", tujuanPembelajaran: "Memahami bentuk aljabar.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.02.02", elemenName: "Aljabar", materiPokok: "Persamaan Linear", tujuanPembelajaran: "Menyelesaikan persamaan linear.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.03.01", elemenName: "Geometri", materiPokok: "Teorema Pythagoras", tujuanPembelajaran: "Menerapkan teorema Pythagoras.", jp: 15, semester: "2" as const },
    { kodeTp: "TP.MTK.03.02", elemenName: "Geometri", materiPokok: "Transformasi Geometri", tujuanPembelajaran: "Menerapkan transformasi geometri.", jp: 12, semester: "2" as const },
    { kodeTp: "TP.MTK.04.01", elemenName: "Statistika", materiPokok: "Penyajian Data", tujuanPembelajaran: "Menyajikan dan menganalisis data.", jp: 15, semester: "2" as const },
    { kodeTp: "TP.MTK.04.02", elemenName: "Statistika", materiPokok: "Peluang Empiris", tujuanPembelajaran: "Menentukan peluang empiris.", jp: 12, semester: "2" as const }
  ]; // Total = 114 JP (Sem 1 = 60 JP, Sem 2 = 54 JP)

  const makeProtaHtml = (rows: Array<{ kode: string; elem: string; materi: string; jp: string; sem: string }>) => `
    <div class="doc-title">PROGRAM TAHUNAN</div>
    <table>
      <thead>
        <tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td><td>${r.kode}</td><td>${r.elem}</td><td>${r.materi}</td><td>Peserta didik mampu menguasai ${r.materi} secara kritis.</td><td>${r.jp}</td><td>${r.sem}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
  `;

  const formWithUpstream = {
    subject: "Matematika",
    upstreamReference: { sourceDoc: "atp", units: upstream8Units },
    rme: { summary: { pekanGanjil: 20, pekanGenap: 18, totalPekan: 38, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } }
  };

  // 1. Selisih JP -12% (100 JP vs 114 JP — dulu lolos ±25%) wajib DITOLAK
  const driftMinus12 = makeProtaHtml(
    upstream8Units.map((u, idx) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: `${idx < 4 ? 13 : 12} JP`, // 52 + 48 = 100 JP
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", driftMinus12, formWithUpstream).valid, false);

  // 2. Selisih JP +14% (130 JP vs 114 JP — dulu lolos ±25%) wajib DITOLAK
  const driftPlus14 = makeProtaHtml(
    upstream8Units.map((u, idx) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: `${idx < 4 ? 17 : 15 + (idx === 4 ? 2 : 0)} JP`, // 68 + 62 = 130 JP
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", driftPlus14, formWithUpstream).valid, false);

  // 3. Penggabungan unit 8 -> 5 unit (dulu lolos toleransi 0.6x = 4!) wajib DITOLAK
  const collapsedTo5 = makeProtaHtml([
    { kode: "TP.MTK.01.01", elem: "Bilangan", materi: "Bilangan Bulat", jp: "20 JP", sem: "1" },
    { kode: "TP.MTK.01.02", elem: "Bilangan", materi: "Bilangan Rasional", jp: "20 JP", sem: "1" },
    { kode: "TP.MTK.02.01", elem: "Aljabar", materi: "Bentuk Aljabar", jp: "20 JP", sem: "1" },
    { kode: "TP.MTK.03.01", elem: "Geometri", materi: "Teorema Pythagoras", jp: "27 JP", sem: "2" },
    { kode: "TP.MTK.04.01", elem: "Statistika", materi: "Penyajian Data", jp: "27 JP", sem: "2" }
  ]);
  assert.equal(validateGeneratedPerangkatHtml("prota", collapsedTo5, formWithUpstream).valid, false);

  // 4. Total JP sama (114 JP) tetapi distribusi semester timpang (Sem 1 = 90 JP, Sem 2 = 24 JP) wajib DITOLAK
  const skewedSem = makeProtaHtml(
    upstream8Units.map((u, idx) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: `${idx < 4 ? (idx < 2 ? 23 : 22) : 6} JP`, // Sem 1 = 90 JP, Sem 2 = 24 JP
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", skewedSem, formWithUpstream).valid, false);

  // 5. Total JP 0 / hilang pada semua baris wajib DITOLAK (tidak boleh lolos diam-diam)
  const zeroJpProta = makeProtaHtml(
    upstream8Units.map((u) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: "-",
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", zeroJpProta, formWithUpstream).valid, false);

  // 5b. Total JP & jumlah unit sama (114 JP / 8 unit) tetapi 1 materi membengkak 36 JP (batas hulu 15 JP) wajib DITOLAK
  const singleUnitBloatProta = makeProtaHtml(
    upstream8Units.map((u, idx) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: `${idx === 0 ? 36 : idx < 4 ? 8 : u.jp} JP`, // Sem 1 = 36+8+8+8 = 60, Sem 2 = 54
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", singleUnitBloatProta, formWithUpstream).valid, false);

  // 5c. Total JP & jumlah unit sama tetapi topik/kode TP dikarang AI (tidak mengikuti perangkat hulu) wajib DITOLAK
  const fabricatedTopicsProta = makeProtaHtml([
    { kode: "TP.IPA.1.1", elem: "Biologi", materi: "Sel Hewan", jp: "15 JP", sem: "1" },
    { kode: "TP.IPA.1.2", elem: "Biologi", materi: "Fotosintesis", jp: "15 JP", sem: "1" },
    { kode: "TP.IPA.2.1", elem: "Fisika", materi: "Hukum Newton", jp: "15 JP", sem: "1" },
    { kode: "TP.IPA.2.2", elem: "Fisika", materi: "Optik Geometri", jp: "15 JP", sem: "1" },
    { kode: "TP.IPA.3.1", elem: "Kimia", materi: "Asam Basa", jp: "15 JP", sem: "2" },
    { kode: "TP.IPA.3.2", elem: "Kimia", materi: "Ikatan Kimia", jp: "12 JP", sem: "2" },
    { kode: "TP.IPA.4.1", elem: "Bumi", materi: "Lapisan Atmosfer", jp: "15 JP", sem: "2" },
    { kode: "TP.IPA.4.2", elem: "Bumi", materi: "Tata Surya", jp: "12 JP", sem: "2" }
  ]);
  assert.equal(validateGeneratedPerangkatHtml("prota", fabricatedTopicsProta, formWithUpstream).valid, false);

  // 6. PROTA yang persis mengikuti 8 unit & 114 JP hulu wajib LULUS
  const exactMatchProta = makeProtaHtml(
    upstream8Units.map((u) => ({
      kode: u.kodeTp,
      elem: u.elemenName,
      materi: u.materiPokok,
      jp: `${u.jp} JP`,
      sem: u.semester
    }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prota", exactMatchProta, formWithUpstream).valid, true);

  // 6b. PROSEM 2 semester (tanpa kolom Semester eksplisit, mengandalkan heading Sem 1 & Sem 2):
  //     validasi ketat baik berantai maupun tunggal terhadap RME
  const makeProsemHtml = (sem1Rows: Array<{ kode: string; materi: string; jp: number }>, sem2Rows: Array<{ kode: string; materi: string; jp: number }>) => `
    <div class="doc-title">PROGRAM SEMESTER (PROSEM)</div>
    <div class="section-title">B. MATRIKS PROGRAM SEMESTER 1 (GANJIL)</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Tujuan Pembelajaran &amp; Materi Pokok</th><th>JP</th><th>Jul</th></tr></thead>
      <tbody>${sem1Rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.kode}</td><td><strong>${r.materi}</strong> — Peserta didik memahami ${r.materi}.</td><td>${r.jp}</td><td>3</td></tr>`).join("")}</tbody>
    </table>
    <div class="section-title">C. MATRIKS PROGRAM SEMESTER 2 (GENAP)</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Tujuan Pembelajaran &amp; Materi Pokok</th><th>JP</th><th>Jan</th></tr></thead>
      <tbody>${sem2Rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.kode}</td><td><strong>${r.materi}</strong> — Peserta didik memahami ${r.materi}.</td><td>${r.jp}</td><td>3</td></tr>`).join("")}</tbody>
    </table>
  `;
  const alignedProsem = makeProsemHtml(
    upstream8Units.slice(0, 4).map((u) => ({ kode: u.kodeTp, materi: u.materiPokok, jp: u.jp })),
    upstream8Units.slice(4).map((u) => ({ kode: u.kodeTp, materi: u.materiPokok, jp: u.jp }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prosem", alignedProsem, formWithUpstream).valid, true);
  // PROSEM tunggal 114 JP terhadap RME aktif 190 JP wajib DITOLAK
  assert.equal(
    validateGeneratedPerangkatHtml("prosem", alignedProsem, {
      subject: "Matematika",
      rme: { summary: { totalJp: 190 } }
    }).valid,
    false
  );
  // PROSEM berantai dengan drift +16% (132 JP vs 114 JP hulu) wajib DITOLAK
  const driftedProsem = makeProsemHtml(
    upstream8Units.slice(0, 4).map((u) => ({ kode: u.kodeTp, materi: u.materiPokok, jp: u.jp + 3 })),
    upstream8Units.slice(4).map((u) => ({ kode: u.kodeTp, materi: u.materiPokok, jp: u.jp + 2 }))
  );
  assert.equal(validateGeneratedPerangkatHtml("prosem", driftedProsem, formWithUpstream).valid, false);

  // 7. Generasi PROTA tunggal (upstreamUnits kosong) wajib divalidasi terhadap formData.rme.summary.totalJp!
  assert.equal(
    validateGeneratedPerangkatHtml("prota", exactMatchProta, {
      subject: "Matematika",
      rme: { summary: { totalJp: 190 } } // RME aktif 190 JP vs PROTA 114 JP -> DITOLAK
    }).valid,
    false
  );
  assert.equal(
    validateGeneratedPerangkatHtml("prota", exactMatchProta, {
      subject: "Matematika",
      rme: { summary: { totalJp: 114, jpGanjil: 60, jpGenap: 54, jpPerMinggu: 3 } }
    }).valid,
    true
  );

  // 8. Generasi PROTA tunggal dengan 2 blok raksasa (57 JP + 57 JP = 114 JP) wajib DITOLAK
  const bloatedStandaloneProta = makeProtaHtml([
    { kode: "TP.MTK.1.1", elem: "Bilangan", materi: "Bilangan & Aljabar", jp: "57 JP", sem: "1" },
    { kode: "TP.MTK.2.1", elem: "Geometri", materi: "Geometri & Statistika", jp: "57 JP", sem: "2" }
  ]);
  assert.equal(
    validateGeneratedPerangkatHtml("prota", bloatedStandaloneProta, {
      subject: "Matematika",
      rme: { summary: { totalJp: 114, jpGanjil: 60, jpGenap: 54, jpPerMinggu: 3 } }
    }).valid,
    false
  );

  // 9. Invarian: seluruh 6 dokumen hasil buildKurikulumMerdekaDocument wajib 100% lulus validateGeneratedPerangkatHtml
  const matrixConfigs = [
    {
      label: "Standar 3 JP/minggu (114 JP)",
      form: {
        subject: "Matematika",
        singkatanMapel: "MTK",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "3 JP/Minggu",
        cpElemen: "Elemen 1 — Bilangan:\nPeserta didik memahami bilangan.\n\nElemen 2 — Aljabar:\nPeserta didik memahami aljabar.\n\nElemen 3 — Geometri:\nPeserta didik memahami geometri.\n\nElemen 4 — Statistika:\nPeserta didik memahami data.",
        rme: { summary: { pekanGanjil: 20, pekanGenap: 18, totalPekan: 38, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } }
      }
    },
    {
      label: "Roster [3, 2] 5 JP/minggu (190 JP)",
      form: {
        subject: "Matematika",
        singkatanMapel: "MTK",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "5 JP/Minggu",
        rme: {
          summary: {
            pekanGanjil: 20,
            pekanGenap: 18,
            totalPekan: 38,
            jpGanjil: 100,
            jpGenap: 90,
            totalJp: 190,
            jpPerMinggu: 5,
            polaJpPerPertemuan: [3, 2],
            hariPertemuanList: ["Selasa", "Jumat"],
            rosterRingkasan: "Selasa (3 JP) & Jumat (2 JP)"
          }
        }
      }
    },
    {
      label: "CP paragraf bebas 5 JP/minggu (anti-bloat 1 elemen)",
      form: {
        subject: "IPS",
        singkatanMapel: "IPS",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "5 JP/Minggu",
        cpElemen: "Peserta didik mampu memahami kondisi geografis Nusantara, dinamika sosial budaya, interaksi ekonomi, dan perubahan sejarah bangsa Indonesia secara utuh.",
        rme: { summary: { pekanGanjil: 20, pekanGenap: 18, totalPekan: 38, jpGanjil: 100, jpGenap: 90, totalJp: 190, jpPerMinggu: 5 } }
      }
    },
    {
      label: "Custom instructions dengan JP eksplisit (overflow 120 JP)",
      form: {
        subject: "Matematika",
        singkatanMapel: "MTK",
        level: "Fase D / Kelas VIII",
        jpPerMinggu: "3 JP/Minggu",
        customInstructions:
          "Semester 1:\nBab 1: A (24 JP)\nBab 2: B (24 JP)\nBab 3: C (24 JP)\nSemester 2:\nBab 4: D (24 JP)\nBab 5: E (24 JP)",
        rme: { summary: { pekanGanjil: 20, pekanGenap: 18, totalPekan: 38, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } }
      }
    }
  ];

  const docOrder = ["analisis_cp", "tp", "atp", "prota", "prosem", "kktp"] as const;
  for (const cfg of matrixConfigs) {
    const docs: Record<string, string> = {};
    for (const docType of docOrder) {
      const upstreamReference = extractUpstreamReference(docType, docs, cfg.form);
      const stepForm = upstreamReference ? { ...cfg.form, upstreamReference } : cfg.form;
      const html = buildKurikulumMerdekaDocument(docType, stepForm);
      docs[docType] = html;
      const check = validateGeneratedPerangkatHtml(docType, html, stepForm);
      assert.equal(check.valid, true, `[${cfg.label}] ${docType} gagal validasi: ${check.reason}`);
    }
  }
});

test("perubahan RME / JP per Minggu / Roster mendeteksi cache dokumen hilir usang dan menyegarkan alokasi bab + upstream tanpa JP lama", () => {
  const formOld114 = {
    subject: "Matematika",
    singkatanMapel: "MTK",
    level: "Fase D / Kelas VIII",
    jpPerMinggu: "3 JP/Minggu",
    cpElemen: `Elemen 1 — Bilangan:\nPeserta didik memahami bilangan.\n\nElemen 2 — Aljabar:\nPeserta didik memahami aljabar.\n\nElemen 3 — Geometri:\nPeserta didik memahami geometri.\n\nElemen 4 — Statistika:\nPeserta didik memahami data.`,
    rme: {
      summary: {
        pekanGanjil: 20,
        pekanGenap: 18,
        totalPekan: 38,
        jpGanjil: 60,
        jpGenap: 54,
        totalJp: 114,
        jpPerMinggu: 3
      }
    }
  };

  // Generate paket dokumen lama pada konfigurasi 3 JP/Minggu (114 JP)
  const oldDocs114: Record<string, string> = {};
  for (const t of ["analisis_cp", "tp", "atp", "prota", "prosem", "kktp"] as const) {
    const up = extractUpstreamReference(t, oldDocs114, formOld114);
    oldDocs114[t] = buildKurikulumMerdekaDocument(t, up ? { ...formOld114, upstreamReference: up } : formOld114);
  }

  // Konfigurasi baru: guru mengaktifkan Roster Selasa 3 JP + Jumat 2 JP = 5 JP/Minggu (190 JP)
  const formNew190 = {
    ...formOld114,
    jpPerMinggu: "5 JP/Minggu (2 Pertemuan/Pekan)",
    rme: {
      summary: {
        pekanGanjil: 20,
        pekanGenap: 18,
        totalPekan: 38,
        jpGanjil: 100,
        jpGenap: 90,
        totalJp: 190,
        jpPerMinggu: 5,
        pertemuanPerMinggu: 2,
        polaJpPerPertemuan: [3, 2],
        hariPertemuanList: ["Selasa", "Jumat"],
        rosterRingkasan: "Selasa (3 JP) & Jumat (2 JP) • 5 JP/Minggu"
      }
    }
  };

  // 1. checkPerangkatDocsAlignmentWithRme wajib mendeteksi seluruh dokumen hilir lama (114 JP vs 190 JP)
  const alignCheck = checkPerangkatDocsAlignmentWithRme(oldDocs114, formNew190);
  assert.equal(alignCheck.hasExplicitRme, true);
  assert.equal(alignCheck.isAligned, false);
  assert.deepEqual(
    alignCheck.staleDocs.map((d) => d.docType).sort(),
    ["atp", "prosem", "prota", "tp"]
  );
  assert.equal(alignCheck.staleDocs[0].docTotalJp, 114);
  assert.equal(alignCheck.staleDocs[0].expectedTotalJp, 190);

  // 2. extractSyncDataFromPerangkat tidak boleh memakai 114 JP usang — wajib me-rebase ke 190 JP + pola Roster [3, 2]
  withMockLocalStorage(() => {
    const synced190 = extractSyncDataFromPerangkat(formNew190, oldDocs114);
    assert.equal(synced190.docsAlignedWithRme, false);
    assert.equal(synced190.rmeTotalJp, 190);
    const totalSyncedJp = synced190.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0);
    const sem1SyncedJp = synced190.daftarBab
      .filter((b) => b.semester === "1")
      .reduce((acc, b) => acc + (b.totalJpBab || 0), 0);
    const sem2SyncedJp = synced190.daftarBab
      .filter((b) => b.semester === "2")
      .reduce((acc, b) => acc + (b.totalJpBab || 0), 0);

    assert.equal(totalSyncedJp, 190, "Total JP sinkronisasi Modul Ajar wajib 190 JP (RME baru), bukan 114 JP cache lama");
    assert.equal(sem1SyncedJp, 100);
    assert.equal(sem2SyncedJp, 90);
    for (const bab of synced190.daftarBab) {
      assert.ok(bab.polaJpPerPertemuan && bab.polaJpPerPertemuan.length > 0);
      assert.equal(
        bab.polaJpPerPertemuan.reduce((a, b) => a + b, 0),
        bab.totalJpBab,
        `Bab ${bab.judulBab}: sum(polaJpPerPertemuan) wajib tepat sama dengan totalJpBab`
      );
      assert.deepEqual(
        bab.hariPertemuanList?.every((h) => h === "Selasa" || h === "Jumat"),
        true
      );
    }

    // 3. Penurunan RME (190 JP -> 76 JP / 2 JP per minggu) juga menyegarkan JP bab turun ke 76 JP
    const freshDocs190: Record<string, string> = {};
    for (const t of ["analisis_cp", "tp", "atp", "prota"] as const) {
      const up = extractUpstreamReference(t, freshDocs190, formNew190);
      freshDocs190[t] = buildKurikulumMerdekaDocument(t, up ? { ...formNew190, upstreamReference: up } : formNew190);
    }
    const formDown76 = {
      ...formOld114,
      jpPerMinggu: "2 JP/Minggu",
      rme: { summary: { pekanGanjil: 20, pekanGenap: 18, totalPekan: 38, jpGanjil: 40, jpGenap: 36, totalJp: 76, jpPerMinggu: 2 } }
    };
    const synced76 = extractSyncDataFromPerangkat(formDown76, freshDocs190);
    assert.equal(
      synced76.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0),
      76
    );

    // 4. Perubahan kecil 1 pekan RME (114 JP -> 111 JP) via sinyal staleDocTypes juga menyegarkan tepat ke 111 JP
    const formEdit111 = {
      ...formOld114,
      rme: { summary: { pekanGanjil: 19, pekanGenap: 18, totalPekan: 37, jpGanjil: 57, jpGenap: 54, totalJp: 111, jpPerMinggu: 3 } }
    };
    const synced111 = extractSyncDataFromPerangkat(formEdit111, oldDocs114, {
      staleDocTypes: ["tp", "atp", "prota", "prosem"]
    });
    assert.equal(
      synced111.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0),
      111
    );

    // 5. Cache campuran (prota usang 114 JP + atp baru 190 JP): pilih atp yang selaras RME baru
    const mixedSync = extractSyncDataFromPerangkat(formNew190, {
      prota: oldDocs114.prota,
      atp: freshDocs190.atp
    });
    assert.equal(
      mixedSync.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0),
      190
    );

    // 6. CustomInstructions dengan JP eksplisit tetap dihormati walau RME berubah; tanpa JP eksplisit tidak menyalin JP usang
    const customNoJp = extractSyncDataFromPerangkat(
      {
        ...formNew190,
        customInstructions: "Semester 1:\nBab 1: Bilangan Berpangkat\nBab 2: Teorema Pythagoras\nSemester 2:\nBab 3: Lingkaran\nBab 4: Statistika"
      },
      oldDocs114
    );
    assert.equal(
      customNoJp.daftarBab.reduce((acc, b) => acc + (b.totalJpBab || 0), 0),
      190
    );

    const customWithExplicitJp = extractSyncDataFromPerangkat(
      {
        ...formNew190,
        customInstructions: "Bab 1: Eksponen (10 JP)\nBab 2: Pythagoras (10 JP)"
      },
      oldDocs114
    );
    assert.deepEqual(
      customWithExplicitJp.daftarBab.map((b) => b.totalJpBab),
      [10, 10]
    );
  });

  // 7. extractUpstreamReference saat guru generate ulang PROTA saja pasca perubahan RME:
  //    warisi Kode TP & Materi Pokok dari ATP lama namun reset JP usang (jpRebasedToRme = true) agar PROTA baru = 190 JP
  const rebasedUpForProta = extractUpstreamReference("prota", oldDocs114, formNew190);
  assert.ok(rebasedUpForProta?.units && rebasedUpForProta.units.length > 0);
  assert.equal(rebasedUpForProta.jpRebasedToRme, true);
  assert.equal(rebasedUpForProta.staleUpstreamJp, 114);
  assert.equal(
    rebasedUpForProta.units.every((u) => u.jp === 0),
    true
  );

  const rebuiltProta190 = buildKurikulumMerdekaDocument("prota", {
    ...formNew190,
    upstreamReference: rebasedUpForProta
  });
  const rebuiltProtaUnits = extractCurriculumUnitsFromHtml(rebuiltProta190);
  assert.deepEqual(
    rebuiltProtaUnits.map((u) => [u.kodeTp, u.materiPokok]),
    rebasedUpForProta.units.map((u) => [u.kodeTp, u.materiPokok]),
    "PROTA yang di-generate ulang wajib mewarisi Kode TP & Materi Pokok dari ATP sebelumnya"
  );
  assert.equal(
    rebuiltProtaUnits.reduce((acc, u) => acc + u.jp, 0),
    190,
    "PROTA yang di-generate ulang wajib tepat = 190 JP RME baru (selisih 0 JP)"
  );
  assert.equal(
    validateGeneratedPerangkatHtml("prota", rebuiltProta190, {
      ...formNew190,
      upstreamReference: rebasedUpForProta
    }).valid,
    true
  );
});

test("regresi validator & parser: Deskripsi <Nama>, kolom Konten/Materi Pokok Analisis CP, kolom Elemen CP pada TP, dan KKTP berantai", () => {
  const fourElemCp = `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat dan rasional.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar dan SPLDV.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menggunakan teorema Pythagoras dan transformasi geometri.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu menganalisis data dan menentukan peluang.`;

  // 1. "Deskripsi Bilangan" menggantikan elemen yang hilang (jumlah baris tetap 4) wajib DITOLAK
  const descNamedRowHtml = `
    <div class="doc-title">ANALISIS CP</div>
    <table>
      <thead><tr><th>No</th><th>Kode</th><th>Elemen CP</th><th>Deskripsi Elemen</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Kajian bilangan bulat.</td></tr>
        <tr><td>2</td><td>DBI</td><td>Deskripsi Bilangan</td><td>Peserta didik membaca bilangan bulat.</td></tr>
        <tr><td>3</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik menyatakan bentuk aljabar.</td></tr>
        <tr><td>4</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Peserta didik menganalisis data.</td></tr>
      </tbody>
    </table>
  `;
  assert.equal(
    validateGeneratedPerangkatHtml("analisis_cp", descNamedRowHtml, { subject: "Matematika", cpElemen: fourElemCp }).valid,
    false
  );

  // 2. Analisis CP valid dengan kolom ke-5 bernama "Konten / Materi Pokok" wajib LULUS (bebas false positive)
  const validAnalisisWithMateriPokokCol = `
    <div class="doc-title">ANALISIS CAPAIAN PEMBELAJARAN</div>
    <table>
      <thead><tr><th>No</th><th>Kode</th><th>Elemen CP</th><th>Deskripsi Elemen</th><th>Konten / Materi Pokok</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>BIL</td><td>Bilangan</td><td>Peserta didik mampu membaca bilangan bulat dan rasional.</td><td>Bilangan Bulat</td></tr>
        <tr><td>2</td><td>ALJ</td><td>Aljabar</td><td>Peserta didik mampu menyelesaikan sistem persamaan linier.</td><td>Aljabar &amp; SPLDV</td></tr>
        <tr><td>3</td><td>GEO</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik mampu menerapkan teorema Pythagoras.</td><td>Pythagoras</td></tr>
        <tr><td>4</td><td>ADP</td><td>Analisis Data dan Peluang</td><td>Peserta didik mampu menganalisis data dan peluang.</td><td>Statistika</td></tr>
      </tbody>
    </table>
  `;
  assert.equal(
    validateGeneratedPerangkatHtml("analisis_cp", validAnalisisWithMateriPokokCol, { subject: "Matematika", cpElemen: fourElemCp }).valid,
    true
  );

  // 3. Tabel utama TP (tanpa tabel Panduan Kode Elemen) yang memecah deskripsi ke kolom Elemen CP wajib DITOLAK
  const tpBogusElemenColHtml = `
    <div class="doc-title">TUJUAN PEMBELAJARAN</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Tujuan Pembelajaran</th><th>Materi Pokok</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.MTK.01.01</td><td>Bilangan</td><td>Peserta didik memahami bilangan bulat.</td><td>Bilangan Bulat</td><td>15 JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.MTK.02.01</td><td>Peserta didik mampu membaca, menulis, membandingkan bilangan bulat</td><td>Peserta didik mengoperasikan pecahan.</td><td>Bilangan Rasional</td><td>15 JP</td><td>1</td></tr>
        <tr><td>3</td><td>TP.MTK.03.01</td><td>Aljabar</td><td>Peserta didik menyederhanakan aljabar.</td><td>Bentuk Aljabar</td><td>15 JP</td><td>1</td></tr>
        <tr><td>4</td><td>TP.MTK.04.01</td><td>Deskripsi Aljabar</td><td>Peserta didik menyelesaikan SPLDV.</td><td>SPLDV</td><td>15 JP</td><td>1</td></tr>
        <tr><td>5</td><td>TP.MTK.05.01</td><td>Pengukuran &amp; Geometri</td><td>Peserta didik menerapkan Pythagoras.</td><td>Pythagoras</td><td>15 JP</td><td>2</td></tr>
        <tr><td>6</td><td>TP.MTK.06.01</td><td>Geometri — Deskripsi</td><td>Peserta didik memahami transformasi.</td><td>Transformasi</td><td>12 JP</td><td>2</td></tr>
        <tr><td>7</td><td>TP.MTK.07.01</td><td>Analisis Data dan Peluang</td><td>Peserta didik menyajikan data.</td><td>Statistika</td><td>15 JP</td><td>2</td></tr>
        <tr><td>8</td><td>TP.MTK.08.01</td><td>Uraian Data</td><td>Peserta didik menghitung peluang.</td><td>Peluang</td><td>12 JP</td><td>2</td></tr>
      </tbody>
    </table>
  `;
  assert.equal(
    validateGeneratedPerangkatHtml("tp", tpBogusElemenColHtml, {
      subject: "Matematika",
      cpElemen: fourElemCp,
      rme: { summary: { totalJp: 114, jpGanjil: 60, jpGenap: 54, jpPerMinggu: 3 } }
    }).valid,
    false
  );

  // 4. parseCpElemen menangani label "Deskripsi <Nama>:" dan "Uraian <Nama>:" tanpa mencemari deskripsi atau memecah elemen
  const cpDescByName = `Bilangan
Deskripsi Bilangan: Membaca bilangan bulat.
Aljabar
Uraian Aljabar: Menyelesaikan persamaan linear.`;
  const parsedDescByName = parseCpElemen(cpDescByName, "Matematika");
  assert.equal(parsedDescByName.elemenList.length, 2);
  assert.deepEqual(parsedDescByName.elemenList.map((e) => e.name), ["Bilangan", "Aljabar"]);
  assert.equal(parsedDescByName.elemenList[0].desc, "Membaca bilangan bulat.");
  assert.equal(parsedDescByName.elemenList[1].desc, "Menyelesaikan persamaan linear.");

  // 5. KKTP berantai yang memotong daftar TP hulu ditolak, sedangkan KKTP utuh lulus
  const up4 = [
    { kodeTp: "TP.MTK.01.01", elemenName: "Bilangan", materiPokok: "Bilangan Bulat", tujuanPembelajaran: "Memahami bilangan bulat.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.02.01", elemenName: "Aljabar", materiPokok: "Bentuk Aljabar", tujuanPembelajaran: "Memahami bentuk aljabar.", jp: 15, semester: "1" as const },
    { kodeTp: "TP.MTK.03.01", elemenName: "Geometri", materiPokok: "Pythagoras", tujuanPembelajaran: "Menerapkan Pythagoras.", jp: 15, semester: "2" as const },
    { kodeTp: "TP.MTK.04.01", elemenName: "Statistika", materiPokok: "Statistika", tujuanPembelajaran: "Menganalisis data.", jp: 15, semester: "2" as const }
  ];
  const shortKktp = `
    <div class="doc-title">KKTP</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Tujuan Pembelajaran</th><th>Indikator Ketercapaian</th><th>Mulai</th><th>Layak</th><th>Cakap</th><th>Mahir</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.MTK.01.01</td><td>Memahami bilangan bulat.</td><td>Menghitung bilangan bulat.</td><td>1</td><td>2</td><td>3</td><td>4</td></tr>
      </tbody>
    </table>
  `;
  assert.equal(
    validateGeneratedPerangkatHtml("kktp", shortKktp, { subject: "Matematika", upstreamReference: { sourceDoc: "atp", units: up4 } }).valid,
    false
  );
  const fullKktp = buildKurikulumMerdekaDocument("kktp", {
    subject: "Matematika",
    singkatanMapel: "MTK",
    upstreamReference: { sourceDoc: "atp", units: up4 }
  });
  assert.equal(
    validateGeneratedPerangkatHtml("kktp", fullKktp, { subject: "Matematika", upstreamReference: { sourceDoc: "atp", units: up4 } }).valid,
    true
  );
});

test("regresi PROSEM/PROTA: header bertingkat Semester 1/2, baris 0-JP, rebased upstream timpang/bloat, kolom Alokasi Pertemuan, & staleness meta", () => {
  // 1. PROSEM dengan <th colspan="4">Semester 1 (Ganjil)</th> di atas kolom pekan & heading <div> tanpa .section-title
  const groupedProsem = `
    <div>
      <div style="font-weight:bold">B. PROGRAM SEMESTER 1 (GANJIL)</div>
      <table>
        <thead>
          <tr><th rowspan="2">No</th><th rowspan="2">Kode TP</th><th rowspan="2">Tujuan Pembelajaran &amp; Materi Pokok</th><th rowspan="2">JP</th><th colspan="4">Semester 1 (Ganjil)</th></tr>
          <tr><th>Jul 1</th><th>Jul 2</th><th>Jul 3</th><th>Jul 4</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>TP.1</td><td><strong>Bilangan Bulat</strong> — Memahami bilangan bulat.</td><td>15</td><td>2</td><td>3</td><td>3</td><td>3</td></tr>
          <tr><td>2</td><td>TP.2</td><td><strong>Aljabar</strong> — Memahami aljabar.</td><td>15</td><td>1</td><td>3</td><td>3</td><td>3</td></tr>
        </tbody>
      </table>
      <div style="font-weight:bold">C. PROGRAM SEMESTER 2 (GENAP)</div>
      <table>
        <thead>
          <tr><th rowspan="2">No</th><th rowspan="2">Kode TP</th><th rowspan="2">Tujuan Pembelajaran &amp; Materi Pokok</th><th rowspan="2">JP</th><th colspan="4">Semester 2 (Genap)</th></tr>
          <tr><th>Jan 1</th><th>Jan 2</th><th>Jan 3</th><th>Jan 4</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>TP.3</td><td><strong>Geometri</strong> — Memahami geometri.</td><td>15</td><td>1</td><td>3</td><td>3</td><td>3</td></tr>
          <tr><td>2</td><td>TP.4</td><td><strong>Statistika</strong> — Memahami statistika.</td><td>15</td><td>2</td><td>3</td><td>3</td><td>3</td></tr>
        </tbody>
      </table>
    </div>
  `;
  assert.deepEqual(
    extractCurriculumUnitsFromHtml(groupedProsem).map((u) => [u.kodeTp, u.jp, u.semester]),
    [
      ["TP.1", 15, "1"],
      ["TP.2", 15, "1"],
      ["TP.3", 15, "2"],
      ["TP.4", 15, "2"]
    ]
  );

  // 2. PROSEM tanpa baris Semester 2 (hanya teks prosa "Semester 2 Genap") wajib DITOLAK walau tanpa RME
  const halfProsemNoSem2Rows = `
    <div>
      <h3>B. PROGRAM SEMESTER 1 (GANJIL)</h3>
      <table><thead><tr><th>No</th><th>Kode TP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>JP</th><th>Jul</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Memahami bilangan bulat.</td><td>15</td><td>3</td></tr>
        <tr><td>2</td><td>TP.2</td><td>Aljabar</td><td>Memahami bentuk aljabar.</td><td>15</td><td>3</td></tr>
      </tbody></table>
      <h3>C. PROGRAM SEMESTER 2 (GENAP)</h3>
      <p>Jadwal Semester 2 (Genap) menyesuaikan kalender pendidikan sekolah.</p>
    </div>
  `;
  assert.equal(validateGeneratedPerangkatHtml("prosem", halfProsemNoSem2Rows, { subject: "Matematika" }).valid, false);

  // 3. Rebased upstream (jp === 0, RME 190 JP = 100/90) menolak timpang semester (150/40) & bloat 1 unit (80 JP), meloloskan [50, 50, 45, 45]
  const make4RowProta = (jps: [number, number, number, number]) => `
    <div class="doc-title">PROGRAM TAHUNAN</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Bilangan Bulat</td><td>Memahami bilangan bulat.</td><td>${jps[0]} JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.2</td><td>Aljabar</td><td>Bentuk Aljabar</td><td>Memahami bentuk aljabar.</td><td>${jps[1]} JP</td><td>1</td></tr>
        <tr><td>3</td><td>TP.3</td><td>Geometri</td><td>Pythagoras</td><td>Memahami Pythagoras.</td><td>${jps[2]} JP</td><td>2</td></tr>
        <tr><td>4</td><td>TP.4</td><td>Statistika</td><td>Peluang</td><td>Memahami peluang.</td><td>${jps[3]} JP</td><td>2</td></tr>
      </tbody>
    </table>
  `;
  const rebasedForm190 = {
    subject: "Matematika",
    upstreamReference: {
      sourceDoc: "atp",
      jpRebasedToRme: true,
      units: [
        { kodeTp: "TP.1", elemenName: "Bilangan", materiPokok: "Bilangan Bulat", tujuanPembelajaran: "TP 1", jp: 0, semester: "1" as const },
        { kodeTp: "TP.2", elemenName: "Aljabar", materiPokok: "Bentuk Aljabar", tujuanPembelajaran: "TP 2", jp: 0, semester: "1" as const },
        { kodeTp: "TP.3", elemenName: "Geometri", materiPokok: "Pythagoras", tujuanPembelajaran: "TP 3", jp: 0, semester: "2" as const },
        { kodeTp: "TP.4", elemenName: "Statistika", materiPokok: "Peluang", tujuanPembelajaran: "TP 4", jp: 0, semester: "2" as const }
      ]
    },
    rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 100, jpGenap: 90, totalJp: 190, jpPerMinggu: 5 } }
  };
  assert.equal(validateGeneratedPerangkatHtml("prota", make4RowProta([75, 75, 20, 20]), rebasedForm190).valid, false);
  assert.equal(validateGeneratedPerangkatHtml("prota", make4RowProta([80, 20, 45, 45]), rebasedForm190).valid, false);
  assert.equal(validateGeneratedPerangkatHtml("prota", make4RowProta([50, 50, 45, 45]), rebasedForm190).valid, true);

  // 4. Baris 0-JP ("-") pada PROTA ditolak walau total baris lain pas 114 JP
  const protaWithZeroRow = `
    <div class="doc-title">PROGRAM TAHUNAN</div>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Bilangan Bulat</td><td>Memahami bilangan bulat.</td><td>30 JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.2</td><td>Aljabar</td><td>Bentuk Aljabar</td><td>Memahami bentuk aljabar.</td><td>30 JP</td><td>1</td></tr>
        <tr><td>3</td><td>TP.3</td><td>Geometri</td><td>Pythagoras</td><td>Memahami Pythagoras.</td><td>54 JP</td><td>2</td></tr>
        <tr><td>4</td><td>TP.4</td><td>Statistika</td><td>Peluang</td><td>Memahami peluang.</td><td>-</td><td>2</td></tr>
      </tbody>
    </table>
  `;
  assert.equal(
    validateGeneratedPerangkatHtml("prota", protaWithZeroRow, {
      subject: "Matematika",
      upstreamReference: {
        sourceDoc: "atp",
        units: [
          { kodeTp: "TP.1", elemenName: "Bilangan", materiPokok: "Bilangan Bulat", tujuanPembelajaran: "TP 1", jp: 30, semester: "1" },
          { kodeTp: "TP.2", elemenName: "Aljabar", materiPokok: "Bentuk Aljabar", tujuanPembelajaran: "TP 2", jp: 30, semester: "1" },
          { kodeTp: "TP.3", elemenName: "Geometri", materiPokok: "Pythagoras", tujuanPembelajaran: "TP 3", jp: 27, semester: "2" },
          { kodeTp: "TP.4", elemenName: "Statistika", materiPokok: "Peluang", tujuanPembelajaran: "TP 4", jp: 27, semester: "2" }
        ]
      }
    }).valid,
    false
  );

  // 5. Kolom "Alokasi Pertemuan" sebelum "Alokasi JP" & nilai 3-digit (100 JP) & rumus "= 12 JP" terbaca presisi
  const multiColTable = `
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi Pertemuan</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Bilangan Bulat</td><td>Memahami bilangan bulat.</td><td>5 Pertemuan</td><td>3 JP × 4 Pertemuan = 12 JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.2</td><td>Aljabar</td><td>Aljabar</td><td>Memahami aljabar.</td><td>20 Pertemuan</td><td>100 JP</td><td>2</td></tr>
      </tbody>
    </table>
  `;
  assert.deepEqual(
    extractCurriculumUnitsFromHtml(multiColTable).map((u) => [u.kodeTp, u.jp]),
    [
      ["TP.1", 12],
      ["TP.2", 100]
    ]
  );

  // 6. checkPerangkatDocsAlignmentWithRme menangkap seluruh JP menumpuk di Semester 1 (Sem 2 = 0 JP)
  const allSem1Html = `
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>TP.1</td><td>Bilangan</td><td>Bilangan</td><td>Memahami bilangan.</td><td>57 JP</td><td>1</td></tr>
        <tr><td>2</td><td>TP.2</td><td>Aljabar</td><td>Aljabar</td><td>Memahami aljabar.</td><td>57 JP</td><td>1</td></tr>
      </tbody>
    </table>
  `;
  const allSem1Check = checkPerangkatDocsAlignmentWithRme(
    { prota: allSem1Html },
    { rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } } }
  );
  assert.equal(allSem1Check.isAligned, false);
  assert.equal(allSem1Check.staleDocs[0].docType, "prota");

  // 7. evaluatePerangkatCacheStaleness membedakan pergeseran semester & perubahan pola Roster saat total JP sama + kaskade KKTP
  const alignedProta114 = buildKurikulumMerdekaDocument("prota", {
    subject: "Matematika",
    jpPerMinggu: "3 JP/Minggu",
    rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } }
  });
  const semShiftReasons = evaluatePerangkatCacheStaleness({
    generatedDocs: { tp: alignedProta114, prota: alignedProta114, kktp: "<table><tr><td>kktp</td></tr></table>" },
    formData: {
      subject: "Matematika",
      rme: { summary: { pekanGanjil: 19, pekanGenap: 19, jpGanjil: 57, jpGenap: 57, totalJp: 114, jpPerMinggu: 3 } }
    },
    docGenerationMeta: {
      tp: { rmeSig: "sig-old-60-54", totalJp: 114, jpPerMinggu: 3, jpGanjil: 60, jpGenap: 54, generatedAt: "2026-07-14T00:00:00Z" },
      prota: { rmeSig: "sig-old-60-54", totalJp: 114, jpPerMinggu: 3, jpGanjil: 60, jpGenap: 54, generatedAt: "2026-07-14T00:00:00Z" }
    },
    currentRmeSignature: "sig-new-57-57",
    activeSummary: { totalJp: 114, jpPerMinggu: 3, jpGanjil: 57, jpGenap: 57 }
  });
  assert.ok(semShiftReasons.prota?.includes("Sem 1: 60 JP, Sem 2: 54 JP"));
  assert.ok(semShiftReasons.kktp?.includes("KKTP"));

  const rosterSwapReasons = evaluatePerangkatCacheStaleness({
    generatedDocs: { prota: alignedProta114 },
    formData: {
      subject: "Matematika",
      rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 60, jpGenap: 54, totalJp: 114, jpPerMinggu: 3 } }
    },
    docGenerationMeta: {
      prota: {
        rmeSig: "sig-selasa-3",
        totalJp: 114,
        jpPerMinggu: 3,
        jpGanjil: 60,
        jpGenap: 54,
        rosterRingkasan: "Selasa (3 JP)",
        generatedAt: "2026-07-14T00:00:00Z"
      }
    },
    currentRmeSignature: "sig-senin-2-kamis-1",
    activeSummary: {
      totalJp: 114,
      jpPerMinggu: 3,
      jpGanjil: 60,
      jpGenap: 54,
      rosterRingkasan: "Senin (2 JP) & Kamis (1 JP)"
    }
  });
  assert.ok(rosterSwapReasons.prota?.includes("Pola Roster"));
  assert.ok(rosterSwapReasons.prota?.includes("Senin (2 JP) & Kamis (1 JP)"));

  // 8. Partial explicit JP pada customInstructions menyisakan JP semester tepat = RME (10 + 90 = 100 Sem 1, 45 + 45 = 90 Sem 2)
  withMockLocalStorage(() => {
    const partialCustomSync = extractSyncDataFromPerangkat({
      subject: "Matematika",
      level: "Fase D / Kelas VIII",
      jpPerMinggu: "5 JP/Minggu",
      customInstructions: "Semester 1:\nBab 1: A (10 JP)\nBab 2: B\nSemester 2:\nBab 3: C\nBab 4: D",
      rme: { summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 100, jpGenap: 90, totalJp: 190, jpPerMinggu: 5 } }
    });
    assert.deepEqual(
      partialCustomSync.daftarBab.map((b) => b.totalJpBab),
      [10, 90, 45, 45]
    );
  });
});

test("mapping semantik Matematika Bab -> Elemen CP, validasi jumlah sel mingguan PROSEM, dan header Alokasi Waktu PROTA", () => {
  const mathCpElemen = `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat, rasional, dan irasional.
Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar dan menyelesaikan sistem persamaan linier.
Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menghitung luas bangun datar, garis dan sudut, teorema Pythagoras, serta transformasi geometri.
Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu menyajikan dan menganalisis data serta menentukan peluang empiris dan teoretis.`;

  const mathK7Form = {
    subject: "Matematika",
    singkatanMapel: "MTK",
    level: "Fase D / Kelas VII",
    jpPerMinggu: "5 JP/Minggu",
    totalJp: "190 JP / Tahun (100 JP Sem 1, 90 JP Sem 2)",
    cpElemen: mathCpElemen,
    customInstructions: [
      "Semester 1:",
      "Bab 1: Bilangan",
      "Bab 2: Aljabar",
      "Bab 3: PLSV dan PtLSV",
      "Semester 2:",
      "Bab 4: Perbandingan Senilai dan Berbalik Nilai",
      "Bab 5: Penyajian Data",
      "Bab 6: Garis dan Sudut"
    ].join("\n"),
    rme: {
      summary: { pekanGanjil: 20, pekanGenap: 18, jpGanjil: 100, jpGenap: 90, totalJp: 190, jpPerMinggu: 5 }
    }
  };

  // 1. Verifikasi mapping semantik 6 bab Matematika Kelas VII + frasa campuran "Persamaan Garis Lurus"
  const plan = buildCanonicalCurriculumPlan(mathK7Form);
  assert.deepEqual(
    plan.units.map((u) => [u.materiPokok, u.elemenName]),
    [
      ["Bilangan", "Bilangan"],
      ["Aljabar", "Aljabar"],
      ["PLSV dan PtLSV", "Aljabar"],
      ["Perbandingan Senilai dan Berbalik Nilai", "Bilangan"],
      ["Penyajian Data", "Analisis Data dan Peluang"],
      ["Garis dan Sudut", "Pengukuran & Geometri"]
    ]
  );

  const pglPlan = buildCanonicalCurriculumPlan({
    ...mathK7Form,
    customInstructions: "Semester 1:\nBab 1: Persamaan Garis Lurus\nSemester 2:\nBab 2: Bangun Ruang Sisi Datar"
  });
  assert.deepEqual(
    pglPlan.units.map((u) => [u.materiPokok, u.elemenName]),
    [
      ["Persamaan Garis Lurus", "Aljabar"],
      ["Bangun Ruang Sisi Datar", "Pengukuran & Geometri"]
    ]
  );

  // 2. Validator PROSEM menolak matriks mingguan yang jumlah angka minggunya != kolom Alokasi JP (mis. Aljabar 33 JP tapi sel mingguan = 28)
  const brokenWeeklyProsem = `
    <div>
      <div class="section-title">BAGIAN B: PROGRAM SEMESTER 1 (GANJIL)</div>
      <table>
        <thead>
          <tr><th rowspan="2">No</th><th rowspan="2">Kode TP</th><th rowspan="2">Tujuan Pembelajaran &amp; Materi</th><th rowspan="2">JP</th><th colspan="4">Juli</th><th colspan="5">Agustus</th><th colspan="4">September</th></tr>
          <tr><th>1</th><th>2</th><th>3</th><th>4</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>1</th><th>2</th><th>3</th><th>4</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>TP.MTK.01.01</td><td>Bilangan (Bab 1)</td><td>35</td><td></td><td></td><td>5</td><td>5</td><td>5</td><td>5</td><td>5</td><td>5</td><td>5</td><td></td><td></td><td></td><td></td></tr>
          <tr><td>2</td><td>TP.MTK.02.01</td><td>Aljabar (Bab 2)</td><td>33</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td>5</td><td>5</td><td>5</td><td>STS</td></tr>
        </tbody>
      </table>
      <div class="section-title">BAGIAN C: PROGRAM SEMESTER 2 (GENAP)</div>
      <table>
        <thead>
          <tr><th rowspan="2">No</th><th rowspan="2">Kode TP</th><th rowspan="2">Tujuan Pembelajaran &amp; Materi</th><th rowspan="2">JP</th><th colspan="4">Januari</th><th colspan="4">Februari</th></tr>
          <tr><th>1</th><th>2</th><th>3</th><th>4</th><th>1</th><th>2</th><th>3</th><th>4</th></tr>
        </thead>
        <tbody>
          <tr><td>3</td><td>TP.MTK.01.02</td><td>Perbandingan (Bab 4)</td><td>30</td><td>5</td><td>5</td><td>5</td><td>5</td><td>5</td><td>5</td><td></td><td></td></tr>
        </tbody>
      </table>
    </div>
  `;
  const prosemReject = validateGeneratedPerangkatHtml("prosem", brokenWeeklyProsem, mathK7Form);
  assert.equal(prosemReject.valid, false, "PROSEM dengan jumlah sel mingguan 15 != 33 JP wajib ditolak");
  assert.ok(prosemReject.reason?.includes("15 JP") && prosemReject.reason?.includes("33 JP"));

  const validWeeklyProsem = buildKurikulumMerdekaDocument("prosem", mathK7Form);
  assert.equal(
    validateGeneratedPerangkatHtml("prosem", validWeeklyProsem, mathK7Form).valid,
    true,
    "PROSEM hasil buildKurikulumMerdekaDocument wajib lulus validasi jumlah sel mingguan"
  );

  // 3. Validator PROTA menolak header Identitas Alokasi Waktu usang (114 JP / Tahun saat RME aktif 190 JP)
  const staleHeaderProta = `
    <div class="doc-title">PROGRAM TAHUNAN (PROTA)</div>
    <table>
      <tr><td>Satuan Pendidikan</td><td>:</td><td>Sekolah Islam Athirah</td></tr>
      <tr><td>Alokasi Waktu</td><td>:</td><td>114 JP / Tahun (5 JP / Minggu)</td></tr>
    </table>
    <table>
      <thead><tr><th>No</th><th>Kode TP</th><th>Elemen CP</th><th>Materi Pokok</th><th>Tujuan Pembelajaran</th><th>Alokasi JP</th><th>Semester</th></tr></thead>
      <tbody>
        ${plan.units
          .map(
            (u, i) =>
              `<tr><td>${i + 1}</td><td>${u.kodeTp}</td><td>${u.elemenName}</td><td>${u.materiPokok}</td><td>${u.tujuanPembelajaran}</td><td>${u.jp} JP</td><td>${u.semester}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
  `;
  const protaHeaderReject = validateGeneratedPerangkatHtml("prota", staleHeaderProta, mathK7Form);
  assert.equal(protaHeaderReject.valid, false, "PROTA dengan header 114 JP / Tahun pada RME 190 JP wajib ditolak");
  assert.ok(protaHeaderReject.reason?.includes("114 JP"));
});

test("LKPD profesional: corak 4 tema, ilustrasi SVG kontekstual 6 bab Matematika & variasi antar pertemuan", () => {
  const expectedByTopic: Array<[string, RegExp]> = [
    ["Bab 1: Bilangan", /BILANGAN BULAT/i],
    ["Bab 2: Aljabar", /UBIN ALJABAR/i],
    ["Bab 3: PLSV dan PtLSV", /NERACA KESETIMBANGAN PLSV/i],
    ["Bab 4: Perbandingan Senilai dan Berbalik Nilai", /PERBANDINGAN SENILAI/i],
    ["Bab 5: Penyajian Data", /DIAGRAM BATANG/i],
    ["Bab 6: Garis dan Sudut", /GARIS SEJAJAR/i]
  ];

  for (const [topik, topicRegex] of expectedByTopic) {
    const htmlP1 = buildPerMeetingLkpdHtml(
      {
        namaSekolah: "Sekolah Islam Athirah",
        namaGuru: "Guru Matematika",
        mataPelajaran: "Matematika",
        topik,
        kelas: "VII A",
        fase: "Fase D",
        jenjang: "SMP",
        waktu: "5 JP (2 Pertemuan)",
        jumlahPertemuan: "2",
        programKhas: "Public Speaking",
        formatOutput: "sekolah_format1_iso",
        lkpdTheme: "athirah_emerald",
        sertakanGambarLkpd: true
      },
      { selectedMeeting: 1, standalone: true }
    );
    assert.ok(htmlP1.includes("015-LKPD-1/F/KUR/00/IX/2025"), `${topik} wajib menjaga KOP ISO 015-LKPD-1`);
    assert.ok(htmlP1.includes("lkpd-pertemuan-container"), `${topik} wajib memakai container LKPD`);
    assert.ok(htmlP1.includes("Public Speaking"), `${topik} wajib memuat Program Khas Public Speaking`);
    assert.ok(/<svg\b[^>]*role="img"/i.test(htmlP1), `${topik} wajib memuat ilustrasi diagram SVG`);
    assert.ok(topicRegex.test(htmlP1), `${topik} wajib menghasilkan ilustrasi spesifik topiknya`);
    assert.ok(htmlP1.includes("lkpd-pro-grid-workspace"), `${topik} wajib menyediakan area kerja dot-grid`);
  }

  // Variasi diagram antara Pertemuan 1 vs Pertemuan 2 untuk topik yang sama (mis. PLSV Neraca vs PtLSV Garis Bilangan)
  const plsvP2 = buildPerMeetingLkpdHtml(
    {
      mataPelajaran: "Matematika",
      topik: "Bab 3: PLSV dan PtLSV",
      jumlahPertemuan: "2",
      formatOutput: "sekolah_format1_iso"
    },
    { selectedMeeting: 2, standalone: true }
  );
  assert.ok(/GARIS BILANGAN HIMPUNAN PENYELESAIAN/i.test(plsvP2));

  // Opsi sertakanGambarLkpd: false menonaktifkan blok gambar sambil tetap menjaga kerangka A-E & Public Speaking
  const noImgLkpd = buildPerMeetingLkpdHtml(
    {
      mataPelajaran: "Matematika",
      topik: "Bab 1: Bilangan",
      jumlahPertemuan: "1",
      programKhas: "Public Speaking",
      formatOutput: "sekolah_format1_iso",
      sertakanGambarLkpd: false
    },
    { selectedMeeting: 1, standalone: true }
  );
  assert.equal(noImgLkpd.includes('<div class="lkpd-pro-figure"'), false);
  assert.ok(noImgLkpd.includes("Public Speaking") && noImgLkpd.includes("UJI PEMAHAMAN MANDIRI"));

  // Verifikasi 4 tema corak LKPD menghasilkan palet dan atribut tema masing-masing
  const themePalettes: Array<["athirah_emerald" | "editorial_ocean" | "botanical_fresh" | "minimalist_monochrome", string]> = [
    ["athirah_emerald", "#0d5c63"],
    ["editorial_ocean", "#1e3a5f"],
    ["botanical_fresh", "#166534"],
    ["minimalist_monochrome", "#1e293b"]
  ];
  for (const [themeId, hex] of themePalettes) {
    const themed = buildPerMeetingLkpdHtml(
      {
        mataPelajaran: "Matematika",
        topik: "Bab 5: Penyajian Data",
        jumlahPertemuan: "1",
        lkpdTheme: themeId,
        formatOutput: "sekolah_format1_iso"
      },
      { selectedMeeting: 1, standalone: true }
    );
    assert.ok(themed.includes(`data-lkpd-theme="${themeId}"`));
    assert.ok(themed.includes(hex));
  }
});
