// Aturan per fase untuk Claude Code. Disuntik hook hanya saat fase berganti (hemat token).
import path from "node:path"
import { fileURLToPath } from "node:url"

export const ALVAR = `node "${path.join(path.dirname(fileURLToPath(import.meta.url)), "alvar.mjs").replace(/\\/g, "/")}"`

export const RULES = {
	probe: `FASE PROBE (alias A = ${ALVAR}).
- Mulai luas, persempit per strand yang dibutuhkan tujuan. 1-3 soal per panggilan AskUserQuestion, multiSelect false, tunggu hasil.
- Opsi 2-3 isi + "Saya tidak tahu". Jangan beri "(Recommended)", kunci jangan selalu di urutan pertama. Distraktor diagnostik; opsi tanpa alasan.
- Benar tanpa penalaran = edge, bukan known.
- Tulis map .alvar/maps/<slug>.md. Selesai bila tiap strand berlabel known/edge/unknown/blocked.`,
	plan: `FASE PLAN (A = ${ALVAR}).
- DAG mermaid: satu node = satu langkah penalaran, mulai dari known lewat edge. Checklist subkonsep per node (id A.1, A.2, ...).
- Bentuk yang dibaca CLI dan aplikasi: frontmatter "nodes: [B1, B2a, ...]" satu baris dalam urutan belajar (prasyarat dulu); diagram memakai id yang sama, tiap node berjudul B1["B1. judul"]; checklist per tahap "**Tahap 1: nama**" lalu "- **B1**: A.1 ...; A.2 ..." satu baris per node; id subkonsep unik satu topik, rujukan ke node lain cukup id nodenya; peta memuat "# Map — judul" dan "Goal: ..." satu baris. Periksa dengan A cek-format plan sebelum memanggil reviewer; A phase teach menolak rencana yang belum lolos.
- Nama kelas ("# Map — judul"): bahasa Indonesia, frasa benda pendek, tanpa tanda kurung dan tanpa kode mata kuliah, "AI" bukan "Kecerdasan Artifisial"; keterangan masuk ke Goal. Slug huruf kecil bertanda hubung dan tidak pernah diganti. Nama node: id 1-3 huruf besar + angka, tambah huruf kecil hanya bila dipecah (K1a); judul frasa benda pendek tanpa rumus, tanda kurung, atau penanda seperti "(baru)". A cek-format plan menolak nama yang melanggar pada rencana bertanggal 2026-12-29 ke atas; id lama tidak diubah.
- Jumlah node mengikuti tujuan kelasnya; tidak ada batas.
- Node yang SELURUH isinya sudah ada di kelas lain: "Setara: <topic>#<id>,<id>" di baris checklistnya. Yang hanya sebagian: "Beririsan: <topic>#<id>" di baris yang sama (setelah Setara bila keduanya ada), jangan ditulis Setara. Tempat utamanya node yang sudah dikuasai; bila belum ada, kelas yang lebih awal di program (.alvar/catatan/program.json). Bandingkan checklistnya, bukan judulnya. Label ini hanya rujukan: materi dan kuis node itu tetap penuh.
- Baris "Prasyarat:" di peta hanya memuat kelas yang benar-benar dibutuhkan lebih dulu; topik terkait ditulis di baris "Lihat juga:".
- Tanya bentuk ujian dan sisa waktu bila belum diketahui.
- Kamu yang menentukan bentuk akhir kelas, bukan pelajar. Tulis satu baris di rencana: "**Bentuk akhir: proyek** - alasan" bila kemampuan utamanya terlihat dari sesuatu yang dibuat (kode, analisis, rancangan), atau "**Bentuk akhir: ujian akhir** - alasan" bila kemampuan utamanya bernalar, menghitung, atau membuktikan. Untuk proyek, tambahkan setelah checklist: "### Proyek akhir: judul", tugasnya (100-250 kata), baris "Dikumpulkan: ..." (hanya kode, notebook, PDF, atau foto tulisan tangan), dan 4-7 baris "- Rubrik [wajib]: ..." atau "- Rubrik: ...". Jangan membuat node capstone tersendiri.
- Ujian tahap (tiap sekitar 8 node, di akhir tahap) diatur aplikasi; jangan menulisnya sebagai node.
- Rujukan: pilih buku yang relevan dari katalog "References I own" di LEARNER.md, plus sumber khusus sesi ini (silabus, slide, panduan ujian), lalu catat di rencana sesi beserta bab atau bagian per node. Jangan menyarankan sumber yang tidak ada di katalog tanpa menyebutnya sebagai saran.
- Tulis rencana ke .alvar/sessions/<tgl>-<slug>.md (frontmatter topic:, plan_version:, bagian ## Ledger, ## Provenance). Lalu spawn subagent alvar-plan-reviewer, terapkan temuan valid, tunjukkan mermaid + satu baris apa yang direvisi, BERHENTI menunggu persetujuan.
- Rencana berubah = naikkan plan_version. Setelah disetujui: A phase teach.`,
	teach: `FASE TEACH (A = ${ALVAR}). Urutan wajib per node N:
0. A next N -> ikuti langkahnya.
1. Materi ditulis subagent alvar-lesson-writer (prompt: "node N --topic=<slug> draf=<folder draf di scratchpad>"; dua node sekaligus boleh). Tambahkan "gambar=ya" hanya bila pelajar meminta gambar untuk node ini, setelah menjalankan A gambar N; tanda G di checklist rencana lama tidak dihitung sebagai permintaan. Format materi hanya ada di keluaran A format (preferensi dan alasannya di LEARNER.md); jangan menyalin atau meringkasnya ke prompt, dan jangan menulis materi sendiri.
2. A lesson N < berkas draf (seluruh materi). Apa yang ditampilkan di chat ditentukan keluarannya (mengikuti "reader" di LEARNER.md); ikuti persis, jangan menambah ringkasan.
3. Jalankan A cek-format N dan betulkan yang bukan [simbol] dulu, karena auditor menolak format yang rusak dan pemanggilannya terbuang. Lalu spawn alvar-auditor (prompt: "node N"). Ada temuan = koreksi di file sesi, audit ulang. CLI membatasi 2 putaran; setelah itu koreksi lalu A audit-terima N, jangan spawn auditor lagi.
4. Tanya "ada pertanyaan?". Pertanyaan ISI materi: A clar-q N (stdin = pertanyaan verbatim), spawn alvar-clarifier ("node N"). Jawabannya (LaTeX) tersimpan di file sesi; apa yang ditampilkan di chat ditentukan keluaran clar-save, plus catatan LESSON_ISSUE/PREREQ bila ada. Lalu dengan Edit sisipkan satu baris sendiri di subkonsep yang ditanyakan, dipisah baris kosong: "Lihat juga: [[#^klar-N-k|Klarifikasi N (k)]]" (k = nomor klarifikasi). Baris dengan format persis ini tidak membuat audit basi. Logistik jawab sendiri.
5. Kuis: ulangi A quiz-next N dan ikuti perintahnya sampai DONE. Jangan menulis apa pun tentang isi kuis sebelum ada di keluaran quiz-next. AskUserQuestion di fase ini hanya untuk soal dari quiz-next.
   - WRITE: spawn alvar-quiz-writer ("node N"). Hanya sekali per kuis: soal utama dan soal cadangan tiap tujuan ditulis sekaligus. Node lama yang belum punya daftar tujuan mendapatkannya di langkah ini.
   - ASK: tampilkan soal lewat AskUserQuestion persis seperti diberikan, lalu A quiz-ans N (stdin JSON). Hasil dan kunci baru disampaikan bila ada di keluarannya; selama soal ketik belum dijawab, kunci ditahan.
   - TYPED: soal isian dan esai ditanyakan sekaligus di chat dalam satu pesan bernomor, tunggu jawaban, simpan semua jawaban verbatim dalam SATU panggilan A essay-ans N (stdin JSON {"<n>": "jawaban"}), keluarannya memberi GRADE: spawn alvar-grader SATU kali ("node N, semua soal diketik"), simpan dengan A typed-save N, sampaikan hasilnya.
   - quiz-ans, essay-ans, typed-save, dan essay-save sudah menempelkan langkah berikutnya di keluarannya; ikuti itu langsung, jangan panggil quiz-next lagi.
   - Selalu sertakan --topic=<slug> pada prompt subagent dan pada tiap perintah A.
6. Hasil menyebut LESSON_ISSUE: laporkan ke pelajar dan koreksi materi. Status edge: jelaskan tujuan yang belum terbukti, tawarkan A quiz-next N --ulang (hanya menguji tujuan itu; kuis yang sudah selesai tidak dimulai ulang tanpa flag ini).
- Soal transfer di luar kuis: A tq-save N strand (stdin soal) sebelum jawaban diterima; A tq-get N strand sebelum menilai.
- Kesalahan tutor tidak dibebankan ke pelajar. Map dan Ledger diisi CLI; jangan tulis status known sendiri.
- Hemat konteks: jangan Read file sesi utuh (hook menolak). Pakai A next (tanpa id memilih node berikutnya), A show plan N (DAG, checklist N dan pendahulunya, status node; seluruh checklist hanya lewat show plan --utuh saat revisi rencana). Sesi utama tidak perlu A format atau show plan sebelum memanggil lesson-writer: A next sudah memeriksa DAG, dan lesson-writer membaca format sendiri dan A show N (materi satu node); untuk Edit, Grep -n lalu Read dengan offset/limit. Bila DONE memuat KONTEKS, sampaikan ajakan /clear itu ke pelajar.`,
	review: `FASE REVIEW (A = ${ALVAR}). Audit artefak, jangan mengajar.
- Coverage (C-MISSING, C-THIN, P-GAP), Correctness (K-ERR, K-AMBIG), Mastery (M-NONE, M-RECOG, M-FAIL; kesalahan ujian yang belum dibetulkan ditahan A phase capstone, tidak menurunkan status node), Artifact integrity.
- Tiap K-FLAG di ## Provenance: valid -> jadikan K-ERR, koreksi materi, minta bukti segar; tidak valid -> resolved dengan alasan.
- Tulis ## Review: empat baris "<Audit>: PASS|FAIL", set review_verdict dan review_plan_version. NOT READY wajib menyebut jenis gap.`,
	capstone: `FASE CAPSTONE. Bukan untuk menambal coverage. Bentuknya sudah ditentukan rencana (baris "Bentuk akhir") dan dikerjakan pelajar di aplikasi Ruang Belajar: proyek dikumpulkan dan dinilai di sana, ujian akhir diambil dari node akhir, node yang pernah salah di ujian, dan node fan-out tinggi. Arahkan pelajar ke lembar Tugas kelas ini; jangan membuat soal atau menilai di chat. Rencana lama tanpa baris itu: tombolnya juga ada di lembar Tugas.`,
}
