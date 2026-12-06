import test from "node:test";
import assert from "node:assert/strict";
import { categorizeJenisPenilaian, hitungNilaiAkhirSiswa } from "../src/utils/penilaianHelper";
import { buildCompleteModulAjarHtml, buildPerMeetingLkpdHtml } from "../src/utils/athirahModulBuilder";
import { buildKurikulumMerdekaDocument } from "../src/utils/kurikulumMerdekaBuilder";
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
