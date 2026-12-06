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
