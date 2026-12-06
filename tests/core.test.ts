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
import { deriveRosterFromJadwal, calculateMeetingsFromPattern } from "../src/utils/rosterHelper";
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
