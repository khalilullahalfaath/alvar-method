# Format materi node Alvar

Satu-satunya sumber format materi. Alasan dan preferensi di baliknya ada di `.alvar/LEARNER.md` ("What I want in the material"); file ini hanya mengatur bentuknya. Sebagian aturan ditegakkan CLI (`A lesson` menolak) dan auditor; aturan itu ditandai **[CLI]**. Aturan bertanda **[pilihan]** adalah bawaan: bila LEARNER.md ("What I want in the material") memilih lain, ikuti LEARNER.md. Node lama tidak diubah kecuali diminta.

## 1. Kerangka node

1. Heading `## Node <id> — <judul>` (judul dari checklist rencana).
2. **Tujuan pembelajaran**, tepat di bawah heading node. 3-7 butir; lebih dari itu berarti node terlalu besar, laporkan ke orkestrator. Bentuknya persis: **[CLI]**

   ```markdown
   > [!todo] Setelah ini kamu bisa
   > - **B1-T1** (A.1): menentukan pasangan basa dari satu untai
   > - **B1-T2** (A.1, A.2): menjelaskan mengapa urutannya harus dibalik
   ```

   * Id berurutan `<node>-T1`, `<node>-T2`, dan seterusnya; di dalam kurung id subkonsep yang mengajarkannya. Tiap subkonsep punya minimal satu tujuan. **[CLI]**
   * Satu tujuan = satu kemampuan yang bisa diperiksa dengan soal, satu baris, diawali kata kerja (menghitung, menjelaskan mengapa, membedakan, membuktikan). Bukan "memahami" atau "mengetahui". Jangan menitipkan kemampuan lain di dalamnya ("..., termasuk ..."); tulis sebagai tujuan sendiri.
   * Kuis mengikuti daftar ini, jadi tiap definisi yang dipakai, sifat, teorema, prosedur, dan pembedaan yang mudah tertukar harus tercakup. Bukti yang wajib dikuasai ditulis sebagai tujuan membuktikan.
   * Sudah atau belum terbuktinya tujuan dicatat CLI di Ledger. Jangan mencentang di sini.
3. Pembuka node (sebelum `###` pertama): satu paragraf berisi apa yang dibangun node ini, pertanyaannya, dan urutan subkonsep; lalu 2-3 pertanyaan pemandu beserta bagian yang menjawab tiap pertanyaan, dan peta bacaan (jumlah bagian bernomor per subkonsep). Tanpa klaim baru; istilah didefinisikan informal di tempat, sekali.
4. Tiap subkonsep di checklist: `### <id> <judul>`, id persis seperti di checklist, judul wajib. **[CLI]**
5. Akhir node, berurutan: **Latihan manual (M, opsional).** dan **Tugas K (opsional).** bila checklist menyebutnya (deskripsi tugas saja, tanpa berkas kode atau kunci), lalu **Jelaskan balik** (bagian 6).

## 2. Isi satu subkonsep

Bagian yang tidak menambah apa pun untuk subkonsep itu dilewati, tanpa heading kosong atau pengisi.

1. **Intinya**: hasil dulu dalam 2-4 kalimat, sebagai pratinjau: APA hasilnya dan kenapa perlu, tanpa bukti. Hanya memakai istilah yang sudah `known` atau didefinisikan informal di tempat.
2. **Motivasi.**: masalah yang diselesaikan konsep ini, idealnya satu kasus konkret. Prosa pendek, tanpa klaim baru.
3. **Intuisi.**: makna konseptual, geometris, atau fisis, beserta batas analoginya ("analogi ini gagal kalau ..."). Prosa pendek, tanpa klaim baru.
4. **Blok inti**: isi presisi bidangnya, lengkap dan tidak dipersingkat. Jenis blok dipilih per subkonsep menurut kebutuhannya, bukan kewajiban mengisi semua: definisi, teorema atau proposisi, hukum empiris, bukti atau justifikasi, prosedur atau aturan, spesifikasi, contoh, gambar. Bukti, derivasi, atau argumen diawali satu kalimat ide dan setiap langkahnya diberi alasan (bersandar pada apa), bukan sekadar manipulasi simbol. Heuristik dan konvensi ditandai sebagai heuristik atau konvensi, bukan aturan.
5. **Contoh langsung**: tepat setelah definisi, hukum, atau teorema utama, satu contoh angka atau kasus pendek. Contoh berlabel yang lebih besar boleh menyusul. Contoh pendek tetap klaim dan diaudit.
6. **Contoh terapan.** (bila perlu): hasil inti diterapkan pada kasus konkret, terpisah dari kasus di Motivasi.
7. **Konsekuensi dan batas.**: apa yang mengikuti dan kaitannya dengan konsep lain. Kontra-contoh pendek hanya bila syarat penting bisa dibuang untuk menunjukkan kesimpulan gagal. Kesenjangan asumsi teori dan praktik bila ada. Tanpa klaim baru.
8. **Versi sederhana** **[pilihan]**: bawaan **pendek, 3-5 kalimat**; LEARNER.md bisa memilih panjang (menelusuri seluruh alur) atau tidak ada. Isinya: alur inti dari masalah ke kesimpulan, dan satu jebakan. Tidak menulis ulang rumus atau contoh; merujuk lewat token label persis (atau nama blok bila tak berlabel). Tidak pernah melonggarkan syarat atau memparafrasekan pernyataan inti dengan syarat yang hilang.

Motivasi dan Intuisi boleh mendahului pernyataan presisi, tetapi tetap ringkas dan di subkonsep yang sama. Pernyataan presisi tidak pernah ditunda ke subkonsep lain.

## 3. Alur baca

Tidak memperpendek blok inti; hanya memecah dan mengurutkan bacaan.

* Di dalam `###`, kelompokkan blok inti menjadi bagian `#### <n>. <judul>` (bukan `###`). Intinya, Motivasi, Intuisi, dan Notasi langsung di bawah `###`. Satu bagian memuat satu ide beserta contohnya, sehingga tiap batas bagian adalah titik berhenti yang wajar.
* Bagian terakhir: `#### Rangkuman <id>`, berisi Konsekuensi dan batas serta Versi sederhana.
* Tutup tiap bagian dengan Jembatan: satu atau dua kalimat berisi pertanyaan yang dijawab bagian berikutnya (sebuah kebutuhan, bukan klaim baru). Antar-subkonsep: Jembatan ke <id>.

## 4. Label

Label hanya dipakai bila node memuat definisi, teorema, atau contoh utama; node prosedural atau naratif tanpa itu tidak perlu label, dan Versi sederhana merujuk blok lewat namanya.

* Bentuk: tebal di awal blok dengan nama pendek, `**Definisi L.1-D1 (proyeksi ortogonal).**`. Awalan = id subkonsep, jadi unik dalam file sesi.
* Jenis yang dicek CLI **[CLI]**: `Definisi` (D), `Teorema` atau `Lema` (T), `Contoh` (C). Huruf jenis harus cocok, id harus subkonsep di checklist node itu, tidak boleh dua kali, dan setiap token yang dirujuk harus ada di node yang sama.
* Jenis lain yang dipakai di praktik (tidak dicek CLI, jaga konsistensinya sendiri): `Proposisi` (P), `Hukum` (L), `Heuristik` (H), `Aturan` atau `Prosedur` (R).
* Bukti langsung mengikuti teoremanya dan memakai label teorema itu, tanpa label sendiri.
* Rujukan memakai token persis (mis. `L.1-D1`), bukan parafrase. Rujukan ke node lain: sebut id node dan deskripsi biasa, jangan token label atau id subkonsep node lain. **[CLI]**

## 5. Callout

Sintaks callout Obsidian (`> [!tipe] Judul`). Obsidian dan GitHub merendernya sebagai kotak; editor lain menampilkannya sebagai kutipan biasa yang tetap terbaca, jadi aturannya sama untuk semua `reader`.


Callout menggantikan label tebal run-in untuk blok yang sama. Semua terbuka (tanpa `-` lipat). Isinya diaudit seperti prosa.

* Semua topik:
  * `> [!abstract] Intinya`
  * `> [!example] Contoh langsung` (contoh berlabel `**Contoh L.1-C1 (nama).**` tetap prosa)
  * `> [!warning] Jebakan`: salah kaprah umum, pasangan yang mudah tertukar, dan tes cepat membedakannya. Paling banyak satu per subkonsep, hanya bila jebakannya nyata.
  * `> [!question] Jembatan` (antar-subkonsep: `Jembatan ke <id>`)
  * `> [!note] Versi sederhana`
* Bersyarat:
  * `> [!tip] Kapan pakai apa`: tabel "kebutuhan -> pilihan", hanya untuk topik yang memilih antar-opsi (layanan, metode, algoritma).
  * `> [!quote] Acuan`: satu baris penunjuk ke sumber luar subkonsep (butir silabus, capaian pembelajaran, bab buku, task statement ujian), hanya bila ada.
  * `> [!success] Kata kunci`: 3-5 istilah wajib di akhir subkonsep, hanya untuk topik berbasis istilah atau hafalan, bukan matematika.
* Tetap prosa: Motivasi, Intuisi, definisi, teorema, bukti, blok berlabel, Konsekuensi dan batas, Jelaskan balik. Heading (`###`, `####`) selalu di luar callout.
* Sintaks: tiap baris diawali `> `; baris kosong di dalam callout ditulis `>`; tabel dan LaTeX di dalam callout tetap berawalan `> `. Jangan pakai `[!catatan]`: itu catatan pribadi pelajar dan tidak diaudit.
* Bila CLI menolak materi ber-callout, laporkan; jangan mengubah gaya diam-diam.

## 6. Jelaskan balik **[CLI]**

Teks tebal `**Jelaskan balik**` (bukan heading) di akhir node, diikuti 2-3 butir bernomor. Tiap butir meminta pelajar menjelaskan dengan kata-kata sendiri mengapa suatu klaim kunci berlaku, atau apa yang rusak bila syarat dibuang; bukan menghitung ulang angka. Tidak menduplikasi atau membocorkan soal kuis. Ditulis sebelum audit (edit setelah audit membuat audit basi). Tampil di chat hanya bila `reader: chat` (bersama seluruh materi).

## 7. Gambar, diagram, kode

* Diagram Mermaid **[pilihan]** (bawaan otomatis, tanpa perlu diminta; LEARNER.md bisa memilih "hanya bila diminta"): buat bila **pokok bahasan subkonsep adalah struktur hubungan antarbagian** (urutan, percabangan, keadaan dan transisi, ketergantungan, hierarki dengan kriteria, sebab-akibat) dan struktur itu sulit dipegang lewat prosa saja. Satu blok kode `mermaid` tepat setelah prosa yang menjelaskannya, satu diagram per struktur.
  * Contoh, bukan daftar lengkap: alur proses atau pipeline, pohon keputusan memilih opsi, klasifikasi dengan kriteria di tiap cabang, siklus hidup atau mesin keadaan, struktur bukti panjang, rantai sebab-akibat, struktur argumen tulisan, relasi data atau kelas.
  * Jangan dipaksakan: daftar fakta, definisi tunggal, dan perbandingan sejajar lebih jelas sebagai prosa atau tabel; peta prasyarat antar-node sudah ada di DAG rencana.
  * Diagram melengkapi prosa, tidak menggantikannya. Label simpul pendek dalam tanda kutip, tanpa LaTeX; kriteria percabangan ditulis di label panah. Isinya diaudit: urutan, arah panah, dan kriteria harus benar.
  * Pakai tipe yang lama didukung (Obsidian, GitHub, VS Code): `flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`. Hindari tipe baru (mis. `mindmap`) yang mungkin tidak tampil.
* Gambar SVG **[pilihan]**: mengikuti `figures` di frontmatter LEARNER.md. Bawaan `on_request`: hanya bila pelajar memintanya (tutor menjalankan `A gambar <node>`; lesson-writer menerima `gambar=ya`); tanda G di checklist rencana lama bukan permintaan, dan hook menolak penulisan SVG tanpa izin. `when_helpful`: boleh bila gambar sangat membantu. Proses render-cek ada di agen `alvar-lesson-writer`.
* Snippet kode **[pilihan]** (bawaan ada; LEARNER.md bisa memilih tidak ada): bila node mengajarkan algoritma atau komputasi yang wajar dijalankan, blok ```python pendek berisi intinya di blok inti, tepat setelah rumus atau prosedurnya. Jalankan dulu terhadap contoh angka di materi dan pastikan cocok. Lewati bila tidak ada yang dijalankan. Snippet melengkapi pernyataan presisi, tidak menggantikannya.

## 8. Bahasa dan notasi

### Dua suara

Susunan dan isi tidak berubah; yang dibedakan hanya bahasanya.

* **Suara textbook** untuk blok inti: definisi, teorema, lema, proposisi, hukum, bukti, prosedur, spesifikasi. Formal, lengkap dengan kuantor, syarat, dan domain, sehingga bisa dirujuk seperti buku teks. Tidak disederhanakan dan tidak dicampur obrolan.
* **Suara pengajar** untuk semua di luar blok inti: pembuka node, Intinya, Motivasi, Intuisi, pengantar dan penjelasan contoh, Konsekuensi dan batas, Jebakan, Jembatan, Versi sederhana, dan kalimat penghubung.

Aturan suara pengajar:

* Satu kalimat satu gagasan, umumnya di bawah 20 kata. Pecah kalimat yang memakai titik koma, tanda kurung bertumpuk, atau lebih dari satu "yang".
* Jangan mencincang. Sebab dan akibat, atau klaim dan syaratnya, tetap dalam satu kalimat ("karena", "jadi", "kalau"). Deretan kalimat 4-5 kata sama melelahkannya dengan kalimat panjang. Batas jumlah kalimat di bagian 2 tetap berlaku.
* Sapa dengan "kamu". Pakai kata kerja biasa dan sebut pelakunya: "kamu menggeser $w$", bukan "dilakukan pergeseran terhadap $w$".
* Mulai dari keadaan konkret atau pertanyaannya, baru istilahnya. Istilah baru satu per satu, langsung dengan artinya.
* Katakan dengan kata-kata sebelum memakai simbol. Intinya memuat paling banyak satu rumus pendek; rumus lengkapnya ada di blok inti.
* Tiga simbol baru atau lebih ditulis sebagai daftar (simbol, lalu artinya), bukan satu kalimat panjang.
* Tepat sebelum blok inti yang padat, satu kalimat biasa tentang apa yang akan dinyatakannya. Tepat sesudahnya, bila perlu, satu atau dua kalimat cara membacanya.
* Sederhana berarti kalimatnya mudah, bukan isinya berkurang. Syarat tidak boleh hilang atau melonggar; bila tidak muat dalam kalimat mudah, tunjuk blok intinya.

Contoh, Intinya:

* Berat: "Bila target dibangkitkan sebagai $y=Xw+\varepsilon$ dengan galat $\varepsilon_i$ independen berdistribusi $\mathcal N(0,\sigma^2)$, maka log-likelihood dari $w$ adalah konstanta dikurangi $L(w)/(2\sigma^2)$."
* Ringan: "Kenapa galatnya dikuadratkan? Karena kita menganggap galatnya Gauss dan independen. Di bawah anggapan itu, bobot yang paling masuk akal menurut data (MLE) sama persis dengan solusi OLS. Besar $\sigma^2$ tidak mengubahnya."

### Bahasa dan simbol

* Prosa ditulis dalam `language` dari frontmatter LEARNER.md (bawaan Indonesian). Istilah teknis diikuti padanan Inggris dalam kurung saat pertama muncul bila LEARNER.md memintanya.
* **Kosakata markup tetap**, apa pun bahasanya, karena dibaca CLI, auditor, dan skrip: nama jenis label (`Definisi`, `Teorema`, `Lema`, `Contoh`, dan jenis lain di bagian 4), `**Jelaskan balik**`, `#### Rangkuman <id>`, judul callout (`Intinya`, `Contoh langsung`, `Jebakan`, `Jembatan`, `Versi sederhana`, dan seterusnya), serta penanda yang ditulis CLI (`Klarifikasi`, `Kuis formatif`, `Remedial`, `Lihat juga`). Jangan menerjemahkannya.
* Semua simbol matematika dalam `$...$` dengan LaTeX penuh (`\mathbf`, `\operatorname`, `\begin{bmatrix}` dengan `\\`); tanpa simbol matematika Unicode. File selalu LaTeX; bila `chat_math: ascii`, CLI sendiri yang mengubahnya ke ASCII saat menampilkan di chat.
* Panjang bukan batasan untuk blok inti: node boleh panjang. Jangan pernah memendekkan blok inti untuk memberi ruang.
