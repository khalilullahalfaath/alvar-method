#!/usr/bin/env node
// alvar CLI: pengganti tool pi (alvar-tools.ts) untuk Claude Code. Logika murni tetap di alvar-core.js (dibagi dengan pi).
// Subagent mengerjakan bagian "model kuat berkonteks bersih"; CLI ini mengerjakan semua yang harus deterministik (gate, catat, nilai).
// ponytail: core diimpor dari ~/.pi-learn-tools (satu sumber kebenaran). Kalau pi dibuang, salin alvar-core.js ke folder ini dan ubah CORE.
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
import { spawnSync } from "node:child_process"
import { pathToFileURL, fileURLToPath } from "node:url"
import { RULES } from "./rules.mjs"

const CORE = process.env.ALVAR_CORE || path.join(os.homedir(), ".pi-learn-tools", "alvar-core.js")
const C = await import(pathToFileURL(CORE).href)
const {
	scoreEssay, critMark, quizScore, objectiveStatus, objectivesOf, objectiveBlock, objectiveIssues, objectiveQuizErrors, scoreMulti, extractJson, insertAfterNode, isAscii, lessonOnly, nodeSection,
	upsertRow, validateItems, transferEntry, transferFor, ledgerStatus, resolvedFor, consistencyIssues,
	ANGLES, topicOf, checklistOf, flag, QUIZ_SYSTEM, GRADE_SYSTEM, CLARIFY_SYSTEM, AUDIT_SYSTEM, itemBlock, capstoneGate, shuffle,
	ensureNodeHeading, nextLessonStep, equivalentNote, stripNodeHeading, missingSubconcepts, checklistIds, lessonStructureIssues, stripLearnerNotes,
} = C

const CWD = process.env.ALVAR_CWD || process.cwd()
const A = path.join(CWD, ".alvar")
const args = process.argv.slice(2)
const TOPIC = args.find((a) => a.startsWith("--topic="))?.slice(8)
const ULANG = args.includes("--ulang") || args.includes("--remedial")
const [cmd, ...pos] = args.filter((a) => !a.startsWith("--"))
const say = (s) => console.log(s)
const die = (s) => { fs.writeSync(1, s + "\n"); process.exit(1) } // writeSync: console.log ke pipe Windows asinkron, exit membuang keluaran
const stdin = () => fs.readFileSync(0, "utf8")
// Keluaran Bash di atas ~30k karakter dipotong dan disimpan ke file; subagent lalu buang giliran membacanya sepotong-sepotong.
// Maka konteks panjang dicetak per bagian (potong di batas baris), deterministik untuk perintah yang sama.
const PAGE = 25000
// key: konteks yang harus dibaca utuh sebelum perintah simpan pasangannya diterima (lihat needPaged).
const sayPaged = (text, key) => {
	const pages = [""]
	for (const line of text.split("\n")) {
		if (pages.at(-1).length + line.length + 1 > PAGE && pages.at(-1)) pages.push("")
		pages[pages.length - 1] += line + "\n"
	}
	const want = +(args.find((a) => a.startsWith("--bagian="))?.slice(9) ?? 1)
	// Bagian di luar jangkauan: jangan mencetak ulang halaman yang sudah dibaca.
	if (want > pages.length) return say(`Keluaran ini hanya ${pages.length} bagian dan sudah lengkap; tidak ada bagian ${want}.`)
	const k = Math.max(want, 1)
	if (key) {
		state.paged ??= {}
		const p = state.paged[key]?.pages === pages.length ? state.paged[key] : { pages: pages.length, seen: [] }
		if (!p.seen.includes(k)) p.seen.push(k)
		state.paged[key] = p
		saveState()
	}
	say(pages.length === 1 ? text : `${pages[k - 1]}\n[bagian ${k}/${pages.length}${k < pages.length ? `. Belum selesai: jalankan perintah yang sama dengan --bagian=${k + 1} sebelum menulis apa pun.` : ", selesai."}]`)
}
// Gate: simpan ditolak bila konteksnya dicetak berbagian dan ada bagian yang belum dibaca.
const needPaged = (key, ctxCmd) => {
	const p = state.paged?.[key]
	if (!p) return
	const missing = Array.from({ length: p.pages }, (_, i) => i + 1).filter((i) => !p.seen.includes(i))
	if (missing.length) die(`REJECT: konteks belum dibaca utuh. Jalankan ${ctxCmd} --bagian=${missing.join(", --bagian=")} dulu, lalu tulis ulang berdasarkan seluruh konteks.`)
}
const donePaged = (key) => { if (state.paged?.[key]) { delete state.paged[key]; saveState() } }
const today = () => new Date().toISOString().slice(0, 10)
// JSON dari subagent memuat LaTeX. Backslash tunggal membuat JSON tak valid (\hat, \{) atau, lebih buruk, valid tapi rusak diam-diam
// (\frac -> form feed + "rac", \theta -> tab + "heta"). Maka backslash yang memulai perintah LaTeX digandakan sebelum parse.
// Dipertahankan: \\ yang sudah ganda, \" \/, \uXXXX, \t \r \b \f yang tidak diikuti huruf kecil, dan \n kecuali memulai perintah LaTeX (\nabla, \neq).
// Blok kode tidak memuat LaTeX, jadi semua escape JSON di dalamnya dipertahankan ("```python\nx = 1\nif x:").
const LATEX_N = "n(?:abla|eq?|eg|i|u|ot(?:in)?|mid|leq|geq|less|gtr|parallel|subseteq|supseteq|exists|earrow|warrow|onumber)(?![a-zA-Z])"
const ESC_TEKS = new RegExp(String.raw`\\\\|\\(u[0-9a-fA-F]{4}|["\/]|(?!${LATEX_N})n|[rtbf](?![a-z]))|\\`, "g")
const ESC_KODE = /\\\\|\\(u[0-9a-fA-F]{4}|["\/nrtbf])|\\/g
function fixLatexEscapes(s) {
	const fix = (x, re) => x.replace(re, (m, keep) => (m === "\\\\" || keep ? m : "\\\\"))
	return s.split(/(```(?:[^"\\]|\\[\s\S])*?```)/).map((x, i) => fix(x, i % 2 ? ESC_KODE : ESC_TEKS)).join("")
}
const readJson = () => {
	const raw = stdin()
	try { return extractJson(fixLatexEscapes(raw)) } catch { die('REJECT: JSON tidak terbaca. Kirim ulang HANYA satu objek JSON (LaTeX boleh dengan backslash tunggal; CLI menggandakannya). Jangan membaca kode plugin; perbaiki dari pesan ini.') }
}

const state = (() => { try { return JSON.parse(fs.readFileSync(path.join(A, "state.json"), "utf8")) } catch { return {} } })()
const saveState = () => { fs.mkdirSync(A, { recursive: true }); fs.writeFileSync(path.join(A, "state.json"), JSON.stringify(state)) }

function sessionFile(topic = TOPIC) {
	const dir = path.join(A, "sessions")
	try {
		const fl = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && (!topic || f.endsWith("-" + topic + ".md")))
		fl.sort((a, b) => fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs)
		return fl.length ? path.join(dir, fl[0]) : null
	} catch { return null }
}
const needFile = () => sessionFile() ?? die("File sesi tidak ditemukan di .alvar/sessions.")
const read = (f) => fs.readFileSync(f, "utf8")
const akey = (file, node) => `${path.basename(file)}:${node}`
const audited = (file, node) => state.audit?.[akey(file, node)]
// Audit membaca seluruh node, jadi dibatasi. Putaran dihitung sejak materi terakhir kali lolos.
const MAKS_AUDIT = 2
const putaranAudit = (file, node) => audited(file, node) ? 0 : state.rounds?.[akey(file, node)] ?? 0
const auditHabis = (file, node) => putaranAudit(file, node) >= MAKS_AUDIT
const pesanHabis = (node) => `Batas ${MAKS_AUDIT} putaran audit ${node} tercapai. JANGAN audit ulang: koreksi temuan terakhir di file sesi, lalu jalankan A audit-terima ${node}.`

// Catatan kuis lama memuat opsi, kunci, dan penilaian; penulis soal dan penilai tidak membutuhkannya.
const tanpaKuis = (s) => stripLearnerNotes(s).split(/\n(?=(?:\*\*|#{3,4} )(?:Klarifikasi|Kuis|Remedial)\b)/).filter((x) => !/^(?:\*\*|#{3,4} )(?:Kuis|Remedial)\b/.test(x)).join("\n")
const soalLama = (s) => [...s.matchAll(/^#### Kuis — [^\n]*\r?\n\r?\n> ([^\n]*)/gm)].map((m) => m[1].trim())
// Subkonsep yang dituju dicetak utuh, sisanya hanya judul dan Intinya. Bila ada id yang tidak ditemukan, materi dikirim utuh.
function fokus(materi, konsep) {
	const potongan = materi.split(/^(?=### )/m), id = (x) => x.match(/^### (\S+?)[.:]?(?:\s|$)/)?.[1]
	if (!konsep?.length || konsep.some((k) => !potongan.some((x) => id(x) === k))) return materi
	let ringkas = 0
	const isi = potongan.map((x) => {
		if (!id(x) || konsep.includes(id(x))) return x
		ringkas++
		return `${x.split("\n")[0]}\n${x.match(/^> \[!abstract\][^\n]*(?:\n>[^\n]*)*/m)?.[0] ?? ""}\n\n`
	}).join("")
	return ringkas ? `${isi.trimEnd()}\n\n[${ringkas} subkonsep lain sengaja hanya dicetak judul dan intinya; itu bukan kekurangan materi.]` : isi
}

// Pemeriksa format milik aplikasi Ruang Belajar: perendernya sama dengan yang dilihat pelajar, jadi "lolos" berarti tampil benar.
// Aplikasi tidak ada atau gagal jalan: pemeriksaan dilewati dengan pesan, pekerjaan lain tidak terhalang.
const PEMERIKSA = process.env.ALVAR_PEMERIKSA || "D:/6-projects/2026-12c-making-learning-addictive/scripts/alvar/cek-format.mjs"
function cekFormat(masukan) {
	if (!fs.existsSync(PEMERIKSA)) return { lewat: `pemeriksa tampilan tidak ada di ${PEMERIKSA}`, masalah: [] }
	const r = spawnSync(process.execPath, [PEMERIKSA], { input: JSON.stringify(masukan), encoding: "utf8", timeout: 60000, maxBuffer: 1e8, env: { ...process.env, RB_VAULT: CWD } })
	try { return { masalah: JSON.parse(r.stdout) } } catch { return { lewat: `pemeriksa tampilan gagal: ${(r.stderr || r.error?.message || "").trim().split("\n").at(-1)}`, masalah: [] } }
}
// Ujian tahap dan kesalahan ujian dicatat aplikasi; aturan letak dan kuncinya juga di sana, supaya CLI dan aplikasi tidak pernah berbeda pendapat.
// Aplikasi tidak ada atau gagal jalan: gerbang ini dilewati dengan peringatan di stderr, seperti cekFormat.
const GERBANG = process.env.ALVAR_GERBANG || path.join(path.dirname(PEMERIKSA), "gerbang.mjs")
function gerbangUjian(topik, node = "") {
	if (!topik || !fs.existsSync(GERBANG)) return null
	const r = spawnSync(process.execPath, [GERBANG], { input: JSON.stringify({ topik, node }), encoding: "utf8", timeout: 60000, env: { ...process.env, RB_VAULT: CWD } })
	try { return JSON.parse(r.stdout) } catch { console.error(`(gerbang ujian dilewati: ${(r.stderr || r.error?.message || "").trim().split("\n").at(-1)})`); return null }
}
function tahapGate(t, node) {
	const no = gerbangUjian(TOPIC ?? topicOf(t), node)?.kunci
	if (no) die(`Ditolak oleh ujian tahap ${no}: ${node} baru terbuka setelah ujian itu selesai dan kesalahannya dibetulkan. Ujiannya dikerjakan pelajar di aplikasi Ruang Belajar, bukan di chat; tidak bisa dilewati dengan --lewati.`)
}
const petaDari = (t) => { try { return read(path.join(A, "maps", (TOPIC ?? topicOf(t)) + ".md")) } catch { return "" } }
const cekRencana = (t) => cekFormat({ teks: t, peta: petaDari(t) })
const cekMateri = (teks, node) => {
	const r = cekFormat({ teks, node }), prosa = lessonOnly(nodeSection(teks, node)).replace(/^\s*(?:>\s?)*(`{3,}|~{3,})[\s\S]*?^\s*(?:>\s?)*\1/gm, "").replace(/`[^`\n]*`/g, "")
	const unik = [...new Set(prosa.match(new RegExp(UNICODE_MATH, "g")) ?? [])]
	if (unik.length) r.masalah.push({ jenis: "simbol", baris: 0, bisa: true, ringan: true, pesan: `Simbol matematika Unicode harus ditulis LaTeX: ${unik.join(" ")}` })
	return r
}
const cetakFormat = ({ masalah, lewat }) => [...masalah.map((x) => `- [${x.jenis}]${x.baris ? ` baris ${x.baris}:` : ""} ${x.pesan}`), ...(lewat ? [`(${lewat})`] : [])].join("\n")
const drafNode = (body, node) => `## Node ${node} — draf\n\n${stripNodeHeading(body, node)}`
// Aturan susunan yang juga dipakai A lesson untuk menolak materi.
const susunanMateri = (sesi, node, body) => {
	const kurang = missingSubconcepts(sesi, node, body)
	return [...(kurang.length ? [`subkonsep ${kurang.join(", ")} ada di checklist tapi belum ada heading "### <id> <judul>"`] : []), ...lessonStructureIssues(sesi, node, body), ...objectiveIssues(sesi, node, objectivesOf(body, node))].map((pesan) => ({ jenis: "susunan", baris: 0, pesan }))
}

function consistencyGate() {
	const file = sessionFile()
	const tp = TOPIC ?? (file ? topicOf(read(file)) : "")
	const mapFile = path.join(A, "maps", tp + ".md")
	if (!file || !fs.existsSync(mapFile)) return
	const issues = consistencyIssues(read(file), read(mapFile))
	if (issues.length) die(`Ditolak: Ledger, sesi, dan map tidak sinkron. Perbaiki dulu:\n- ${issues.join("\n- ")}`)
}

// Gate DAG: node baru (belum ada materi) ditolak bila ada pendahulu di diagram mermaid yang belum known/locked di map.
// Lewati dengan --lewati (dicatat di state.json); hanya atas persetujuan pelajar.
function dagEdges(text) {
	const edges = []
	for (const line of text.split("\n")) {
		if (!line.includes("-->")) continue
		const segs = line.split("-->").map((s) => s.replace(/^\s*\|[^|]*\|/, "").trim())
		const ids = segs.map((s) => s.split("&").map((p) => p.trim().match(/^([A-Za-z][A-Za-z0-9]*)/)?.[1]).filter(Boolean))
		for (let i = 0; i + 1 < ids.length; i++) for (const a of ids[i]) for (const b of ids[i + 1]) edges.push([a, b])
	}
	return edges
}
const declaredNodes = (t) => t.match(/^nodes:\s*\[(.*)\]/m)?.[1].split(",").map((s) => s.trim()).filter(Boolean)
const mapStatusSection = (t) => {
	let m = ""
	try { m = read(path.join(A, "maps", (TOPIC ?? topicOf(t)) + ".md")) } catch {}
	return m.split(/^## Node status.*$/m)[1]?.split(/^## /m)[0] ?? ""
}
const okNodes = (t) => new Set([...mapStatusSection(t).matchAll(/^\|\s*([A-Za-z0-9]+)\s*\|\s*(known|locked)\s*\|/gim)].map((r) => r[1]))
function dagGate(file, node) {
	const t = read(file)
	if (nodeSection(t, node).replace(/^## Node .*$/m, "").trim()) return // sudah diajarkan: gate hanya untuk node baru
	const declared = declaredNodes(t)
	if (!declared?.includes(node)) return
	const ok = okNodes(t)
	const preds = [...new Set(dagEdges(t).filter(([a, b]) => b === node && declared.includes(a)).map(([a]) => a))]
	const open = preds.filter((p) => !ok.has(p))
	tahapGate(t, node)
	if (!open.length) return
	if (args.includes("--lewati")) {
		state.skipped = { ...(state.skipped ?? {}), [node]: open }
		saveState()
		return say(`[DAG dilewati atas persetujuan pelajar: ${node} sebelum ${open.join(", ")}. Catat di Catatan sesi.]`)
	}
	die(`Ditolak oleh DAG: ${node} bergantung pada ${open.join(", ")} yang belum known/locked (panah masuk: ${preds.join(", ")}). Ajarkan itu dulu; bila pelajar menyetujui melewatinya, ulangi dengan --lewati.`)
}

// Instruksi CLI untuk tutor: nama tool pi diganti perintah Claude Code.
const toCC = (s) => s.replace(/write_lesson/g, "A lesson").replace(/audit_lesson\("([^"]+)"\)/g, "alvar-auditor (node $1)").replace(/write_quiz/g, "A quiz-next")

const REVIEW_SYSTEM = `Kamu reviewer rencana belajar yang independen dan skeptis. Kamu TIDAK menulis ulang rencana dan TIDAK mengajar. Nilai rencana (DAG mermaid + checklist subkonsep) terhadap tujuan dan profil pelajar.
Periksa: (1) akar DAG benar: prasyarat nyata tidak hilang, tidak ada node yang bergantung pada sesuatu yang belum diajarkan; (2) arah panah masuk akal, tidak ada siklus; (3) cakupan: apa yang standar untuk tujuan ini tapi tidak ada di rencana, dan node yang tidak perlu; (4) granularitas: satu node = satu langkah penalaran; (5) kecocokan dengan profil pelajar; (6) klaim faktual yang meragukan. Format sudah diperiksa mesin: salin tiap butir "Hasil cek format" sebagai temuan P-FORMAT dan pakai VERDICT: REVISE bila ada; jangan memeriksa format sendiri.
Format: baris pertama "VERDICT: APPROVE" atau "VERDICT: REVISE", lalu temuan berkode (P-FORMAT, P-GAP, P-ORDER, P-SCOPE, P-GRAIN, P-FIT, P-FACT), satu-dua kalimat dengan saran konkret. Ringkas, Bahasa Indonesia, ASCII saja. Jangan memuji.`
// Pengaturan pelajar dari frontmatter LEARNER.md (diisi learn-profile). Tanpa frontmatter: bawaan lama (Indonesia, ASCII, Obsidian).
const LEARNER_FM = (() => { try { return read(path.join(A, "LEARNER.md")).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "" } catch { return "" } })()
const setting = (k, d) => LEARNER_FM.match(new RegExp(`^${k}:\\s*([^#\\r\\n]*?)\\s*(?:#.*)?$`, "m"))?.[1] || d
const LANG = setting("language", "Indonesian")
const ASCII_CHAT = setting("chat_math", "ascii").toLowerCase() !== "latex"   // chat/terminal tidak bisa merender LaTeX
const READER = setting("reader", "obsidian").toLowerCase()                   // obsidian | editor | chat
const READER_NAME = { obsidian: "Obsidian", editor: "editor Markdown" }[READER] ?? READER
const langify = (s) => s.replace(/[Bb]ahasa Indonesia/g, `bahasa materi (${LANG})`)
// Tampilan di chat: LaTeX diubah ke ASCII hanya bila chat tidak bisa merendernya.
const view = (s) => ASCII_CHAT ? toAscii(s) : s
// Soal, penilaian, dan klarifikasi masuk file sesi, jadi selalu LaTeX; tampilannya di chat lewat view().
const LATEX = "Notasi matematika dalam LaTeX ($...$ atau $$...$$), tanpa simbol matematika Unicode"
const CLARIFY_CC = langify(CLARIFY_SYSTEM.includes("ASCII saja (tanpa LaTeX/simbol Unicode)")
	? CLARIFY_SYSTEM.replace("ASCII saja (tanpa LaTeX/simbol Unicode)", LATEX)
	: CLARIFY_SYSTEM + `\nAturan ASCII tidak berlaku di sini: ${LATEX}.`)
const ASCII_RULE = /Semua teks ASCII saja \(tanpa LaTeX, tanpa simbol Unicode\)|ASCII saja/
const LATEX_QUIZ = `Notasi matematika WAJIB LaTeX dalam $...$ (mis. $x^2$, $\\sum_{i=1}^{n} x_i$, $\\frac{a}{b}$), tanpa simbol matematika Unicode.${ASCII_CHAT ? " CLI mengubah LaTeX ke ASCII untuk terminal, jadi jangan menulis versi ASCII" : ""}`
const latexify = (sys) => langify(ASCII_RULE.test(sys) ? sys.replace(ASCII_RULE, LATEX_QUIZ) : `${sys}\n${LATEX_QUIZ}.`)
const GRADE_CC = latexify(GRADE_SYSTEM) + "\nBila feedback mengutip jawaban pelajar yang berupa notasi ASCII, tulis kutipan itu dalam backtick; notasi milikmu sendiri tetap LaTeX."
const REVIEW_CC = langify(REVIEW_SYSTEM)
const AUDIT_CC = langify(AUDIT_SYSTEM + `
Daftar "Setelah ini kamu bisa" di awal node adalah tujuan pembelajaran dan menjadi patokan cakupan kuis. Ajukan fact bila sebuah tujuan tidak bisa dicapai dari materi node ini, isinya salah, atau tidak bisa diperiksa dengan soal ("memahami X"). Ajukan missing bila definisi yang dipakai, sifat, teorema, prosedur, atau pembedaan yang diajarkan sebagai pokok tidak tercakup tujuan mana pun. Node tanpa daftar itu adalah node lama: jangan ajukan apa pun tentang ketiadaannya.`)
// Simbol matematika Unicode (bukan teks berbahasa apa pun) harus ditulis LaTeX.
// ponytail: rentang huruf Yunani ikut tertolak; bila pelajar memakai bahasa Yunani, keluarkan U+0391-U+03C9 dari pola.
const UNICODE_MATH = /[∀-⋿←-⇿Α-ω²³¹⁰-₟×÷√]/
const GREEK = "alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Psi|Omega"
const SYM = { cdot: "*", times: "x", le: "<=", leq: "<=", ge: ">=", geq: ">=", ne: "!=", neq: "!=", approx: "~=", to: "->", rightarrow: "->", Rightarrow: "=>", infty: "inf", sum: "sum", prod: "prod", int: "int", in: "in", notin: "not in", subseteq: "subset", cup: "union", cap: "intersect", ldots: "...", cdots: "...", propto: "~", mid: "|", neg: "not", forall: "for all", exists: "exists", partial: "d", nabla: "grad", pm: "+/-", log: "log", ln: "ln", exp: "exp", max: "max", min: "min", lim: "lim" }
function toAscii(s) {
	if (!s || !s.includes("$")) return s
	return String(s).replace(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g, (_, a, b) => {
		let t = a ?? b, prev
		do {
			prev = t
			t = t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|textbf)\{([^{}]*)\}/g, "$1")
				.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
				.replace(/\\sqrt\{([^{}]*)\}/g, "sqrt($1)")
				.replace(/\\binom\{([^{}]*)\}\{([^{}]*)\}/g, "C($1,$2)")
				.replace(/\{,\}/g, ",")
				.replace(/\^\{([^{}]*)\}/g, (_, x) => x.length > 1 ? `^(${x})` : `^${x}`)
				.replace(/_\{([^{}]*)\}/g, (_, x) => x.length > 1 ? `_(${x})` : `_${x}`)
		} while (t !== prev)
		return t.replace(/\\left|\\right/g, "").replace(new RegExp(`\\\\(${GREEK})\\b`, "g"), "$1")
			.replace(/\\([A-Za-z]+)\{([^{}]*)\}/g, (m, c, x) => `${SYM[c] ?? c}(${x})`)   // \hat{y} -> hat(y)
			// Spasi hanya bila perintah menempel ke huruf/angka/perintah lain: \lambda\propto -> "lambda ~", \alpha_b tetap "alpha_b".
			.replace(/\\([A-Za-z]+)/g, (m, c, off, str) => `${/[A-Za-z0-9]/.test(str[off - 1] ?? "") ? " " : ""}${SYM[c] ?? c}${/[A-Za-z0-9\\]/.test(str[off + m.length] ?? "") ? " " : ""}`)
			.replace(/\\[{}]/g, (m) => m[1]).replace(/\\[,;:! ]/g, " ").replace(/[{}]/g, "").replace(/ {2,}/g, " ").trim()
	}).replace(/\\\$/g, "$")
}
// Tiap kriteria esai menunjuk satu tujuan menurut urutannya, jadi jumlahnya harus sama dengan rubrik.
const cekKriteria = (q, rs) => {
	const bad = rs.filter((r) => { const it = q.items.find((x) => x.n === +r.n)?.it; return it && r.criteria?.length !== it.rubric?.length }).map((r) => r.n)
	if (bad.length) die(`REJECT: soal ${bad.join(", ")}: criteria harus berisi satu entri untuk tiap kriteria rubrik, dengan urutan yang sama.`)
}
// Notasi matematika yang lolos sebagai ASCII di luar $...$ (heuristik yang sama dengan hook latex-check).
const asciiMath = (s) => {
	const t = String(s ?? "").replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$[^$]*\$/g, "").replace(/`[^`]*`/g, "")
	return /\b[A-Za-z]\^[\w*{(]/.test(t) || /\b[A-Za-z]_[\w{]/.test(t) || /\b(sqrt|sum_)\b/.test(t)
}
// Umpan balik grader masuk log file sesi, jadi wajib LaTeX. Bukti (evidence) mengutip jawaban pelajar dan tidak diperiksa.
const gradeLatexGate = (rs) => {
	const off = (s) => asciiMath(s) || UNICODE_MATH.test(String(s ?? ""))
	const bad = rs.filter((r) => off(r.feedback) || (r.criteria ?? []).some((c) => off(c.criterion))).map((r) => r.n)
	if (bad.length) die(`REJECT: umpan balik soal ${bad.join(", ")} memuat notasi matematika ASCII di luar $...$. Spawn ulang alvar-grader dengan pesan ini; kutipan jawaban pelajar ditulis dalam backtick.`)
}
// Aturan butir dibagi dengan pi (QUIZ_SYSTEM); cara memilih soalnya di sini mengikuti tujuan pembelajaran, bukan slot.
const QUIZ_TUJUAN = QUIZ_SYSTEM
	.replace(/^Tulis tepat satu soal untuk setiap slot.*$/m, "Tulis soal utama dan soal cadangan dari tujuan pembelajaran di bawah. Semuanya ditulis sekarang; tidak ada pembuatan soal lagi sesudahnya.")
	.replace(/^- "concept" = .*$/m, `- Soal utama ("items"): tiap tujuan yang diminta diuji minimal satu soal bersudut selain "definisi"; tujuan yang berat (bukti, prosedur panjang) boleh dua soal dengan sudut berbeda. Jumlah soal mengikuti jumlah tujuan, jangan menambah soal pengisi. Tepat 1 esai, paling banyak 2 multi, boleh cloze. Urutan: single dan multi dulu, lalu cloze, lalu esai.
- Jenis soal mengikuti kata kerja tujuannya. "Menjelaskan", "membuktikan", dan "membandingkan" diuji dengan soal yang diketik (esai atau cloze), bukan pilihan. Menghitung dan memilih boleh berupa pilihan.
- "concept" = id tujuan yang diuji. Pada esai, "rubric_concepts" berisi satu id tujuan untuk tiap kriteria "rubric", urutannya sama; paling banyak 2 tujuan.
- "angle" salah satu dari: definisi, membedakan, hitungan, contoh tandingan, penerapan kasus baru. Pakai minimal 3 sudut berbeda bila soalnya cukup.
- Soal cadangan ("reserves"): tepat satu untuk tiap tujuan, pendek, bersudut selain "definisi", dengan konteks dan angka yang berbeda dari soal utamanya. Dipakai bila tujuan itu belum terbukti. Tujuan menghitung atau memilih: single. Tujuan menjelaskan: cloze, atau essay pendek dengan rubric 1-2 kriteria yang dijawab 1-3 kalimat. Jangan multi.
- Soal yang satu tidak boleh membocorkan jawaban soal lain.`)
	.replace(/^Keluaran: HANYA JSON[\s\S]*$/m, `Keluaran: HANYA JSON {"lesson_issue": "...", "items": [...], "reserves": [...]}. Bentuk butir: {type:"single" atau "multi", concept, angle, question, options:[{label, value, misconception?}], correct:[values], explanation} atau {type:"essay" atau "cloze", concept, angle, question, rubric:[...], rubric_concepts:[...] (hanya esai), model_answer}.`)
// Soal drill hanya diminta aplikasi (ALVAR_DRILL = jumlah per tujuan; "1" berarti dua); di terminal tidak ada yang memakainya. Ditulis bersama kuis supaya materinya tidak dibaca dua kali.
const DRILL = Number(process.env.ALVAR_DRILL) > 0 ? Math.min(8, Math.max(2, Math.floor(Number(process.env.ALVAR_DRILL)))) : 0
const DRILL_BUTIR = `- Mulai dari yang memakai konsepnya langsung (angle "membedakan" atau "hitungan"), lalu pindahkan ke situasi yang tidak ada di materi maupun kuis (angle "penerapan kasus baru" atau "contoh tandingan").
- Untuk konsep, pakai single. Hanya untuk tujuan menjelaskan atau membuktikan, satu soal boleh cloze atau essay pendek yang dijawab 1-3 kalimat.
- Untuk keterampilan yang harus lancar dipakai (tata bahasa, menulis, kosakata, notasi, sintaks), jangan menanyakan definisi atau nama aturannya. Latih pemakaiannya: single untuk memilih kalimat atau bentuk yang tepat, dan cloze untuk mengisi bentuk yang benar, membetulkan kalimat yang salah, atau mengubah kalimat tanpa mengubah artinya. Kalimat yang ditampilkan untuk dibetulkan sesekali sudah benar.
- Cloze yang jawabannya pasti diberi "answers": semua jawaban yang diterima, ditulis lengkap persis seperti yang harus diketik. Kode mencocokkannya tanpa AI, jadi pakai hanya bila tidak ada jawaban benar lain, dan sebutkan kata yang harus dipakai di soalnya. Selain itu jangan menulis "answers".
- Angka, konteks, dan pertanyaannya berbeda dari semua soal lain. Kesulitannya datang dari penalaran, bukan dari kalimat yang berbelit.`
const DRILL_CC = `

## Soal drill
Tambahkan "drills" di JSON yang sama: tepat ${DRILL} soal untuk tiap tujuan, dikerjakan setelah kuis sebagai bukti kedua. Bentuknya sama dengan soal cadangan.
${DRILL_BUTIR}`
const DRILL_LAGI = (n) => `

## Tugas
Tulis hanya soal drill: ${n} soal latihan untuk tujuan di atas. Tidak ada kuis, soal utama, atau soal cadangan. Bentuk tiap butir sama dengan soal cadangan.
${DRILL_BUTIR}
Keluaran: HANYA JSON {"drills": [...]}.`
/** Drill yang tidak lolos dibuang satu per satu; menolak seluruh kuis karenanya jauh lebih mahal. */
function saringDrill(drills, open, lain, maks) {
	const pernah = new Set(lain.map((it) => String(it?.question).trim())), n = {}
	return (Array.isArray(drills) ? drills : []).filter((it) => {
		if (!open.includes(it?.concept) || it.type === "multi" || !ANGLES.includes(it.angle) || it.angle === "definisi" || pernah.has(String(it.question).trim()) || (n[it.concept] ?? 0) >= maks) return false
		if (validateItems([it], [{ type: ["cloze", "essay"].includes(it.type) ? it.type : "single", short: true }]).some((e) => !/karakter non-ASCII/.test(e)) || formatButir(it, 1).length) return false
		pernah.add(String(it.question).trim()); n[it.concept] = (n[it.concept] ?? 0) + 1
		return true
	}).map(({ answers, ...it }) => {
		if (!isTyped(it)) return { ...it, options: shuffle(it.options) }
		const pasti = it.type === "cloze" && Array.isArray(answers) ? answers.filter((a) => typeof a === "string" && a.trim()) : []
		return pasti.length ? { ...it, answers: pasti } : it
	})
}
const jumlahDrill = () => Math.min(40, Math.max(1, Math.floor(Number(args.find((a) => a.startsWith("--jumlah="))?.slice(9))) || 10))
const formatButir = (it, i) => {
	const errs = []
	if (it?.options?.length > 4) errs.push(`soal ${i}: maksimal 4 opsi`)
	// Log di file sesi harus LaTeX: tangkap notasi ASCII di sini supaya penulis soal yang memperbaikinya, bukan tutor lewat Edit.
	const fields = [it?.question, it?.explanation, it?.model_answer, ...(it?.rubric ?? []), ...(it?.options ?? []).map((o) => o?.label)]
	const bad = fields.filter(asciiMath)
	if (bad.length) errs.push(`soal ${i}: notasi matematika harus LaTeX dalam $...$ (kode di backtick), mis. "${String(bad[0]).slice(0, 60)}"`)
	const shown = (it?.options ?? []).map((o) => view(o?.label))
	if (new Set(shown).size !== shown.length) errs.push(`soal ${i}: dua label opsi menjadi sama setelah diubah ke ASCII`)
	if (fields.some((f) => UNICODE_MATH.test(String(f ?? "")))) errs.push(`soal ${i}: simbol matematika Unicode; tulis dalam LaTeX $...$`)
	return errs
}
const TUJUAN_BARU = `\n\n## Tujuan pembelajaran
Node ini belum punya tujuan. Sebelum memikirkan soal, tulis "objectives" di JSON yang sama: [{"subs": ["<id subkonsep>"], "text": "..."}], 3-7 butir.
- Baca seluruh materi dan daftar apa yang harus BISA dilakukan pelajar: tiap definisi yang dipakai, sifat atau teorema, prosedur, dan pembedaan yang mudah tertukar harus tercakup oleh salah satu tujuan. Jangan memilih hanya yang mudah dibuat soalnya.
- Tiap subkonsep di checklist punya minimal satu tujuan. Satu tujuan = satu kemampuan yang bisa diperiksa, diawali kata kerja (menghitung, menjelaskan mengapa, membedakan, membuktikan), satu kalimat pendek, bukan "memahami".
- Jangan menitipkan kemampuan lain di dalam satu tujuan ("..., termasuk ...", "membuktikan dan menerapkan ..."). Yang dititipkan mudah tidak teruji; tulis sebagai tujuan sendiri selama jumlahnya masih 7 atau kurang.
- Id-nya mengikuti urutan: `
const QUIZ_CC = latexify(QUIZ_TUJUAN) + `\nBatas alat: maksimal 4 opsi per soal (single: 3-4 opsi; multi: 4 opsi dengan 2-3 kunci). Label opsi unik dan berupa pernyataan lengkap, minimal 6 karakter: bukan satu kata, angka, atau huruf saja (tulis "Kiro, asisten pengembang berbasis agen", bukan "Kiro"; "Akurasi validasi 0,85", bukan "0,85"). Panjang opsi seimbang: opsi terpanjang paling banyak dua kali opsi terpendek ditambah 10 karakter.`

// ---------- kuis ----------
const qpath = (node) => path.join(A, "quiz", `${node}.json`)
const qload = (node) => { try { return JSON.parse(read(qpath(node))) } catch { return die(`Kuis ${node} belum dimulai. Jalankan: quiz-next ${node}`) } }
const qsave = (q) => { fs.mkdirSync(path.dirname(qpath(q.node)), { recursive: true }); fs.writeFileSync(qpath(q.node), JSON.stringify(q)) }
const result = (i) => ({ it: i.it, n: i.n, round: i.round, ...i.ans })
const tujuanNode = (text, node) => objectivesOf(nodeSection(text, node) ?? "", node)

function quizGate(node) {
	consistencyGate()
	const file = needFile()
	const t = read(file)
	const lesson = nodeSection(t, node)
	if (!lesson) die(`Ditolak: bagian "## Node ${node}" belum ada. Tulis materinya dulu (A lesson).`)
	if (audited(file, node) !== lessonOnly(lesson)) die(`Ditolak: materi ${node} belum lolos audit tanpa temuan (atau berubah sejak audit). ${auditHabis(file, node) ? pesanHabis(node) : `Spawn alvar-auditor (node ${node}).`}`)
	return { file, t, lesson }
}

function startQuiz(node) {
	const { file, t } = quizGate(node)
	tahapGate(t, node)
	const objs = tujuanNode(t, node), l = ledgerStatus(t, node), open = objs.filter((o) => l.get(o.id) !== "locked").map((o) => o.id)
	if (objs.length && !open.length) die(`Semua tujuan ${node} sudah terbukti di Ledger; tidak ada yang perlu diuji ulang.`)
	return { node, file: path.basename(file), items: [], reserves: [], pending: { open } }
}

function finalize(q) {
	const { node } = q
	const file = path.join(A, "sessions", q.file)
	const results = q.items.map(result), nilai = quizScore(results), st = objectiveStatus(results)
	let t = read(file)
	const LEDGER_HDR = ["subkonsep", "diajarkan di (anchor)", "item kuis", "tipe bukti (recognition/transfer)", "status"]
	t = insertAfterNode(t, node, `### Kuis formatif ${node} (komposisi: ${q.items.filter((i) => i.round === 1).map((i) => i.it.type).join(", ")})\n\n${results.map((r) => itemBlock(node, r.it, r.n, r.round, r)).join("\n\n")}`)
	const menguji = (r, c) => (r.it.rubric_concepts ?? [r.it.concept]).includes(c)
	for (const [c, s] of Object.entries(st)) t = upsertRow(t, "Ledger", LEDGER_HDR, [c, `Node ${node}`, results.filter((r) => menguji(r, c)).map((r) => `Q${r.n}${r.ok ? "" : "x"}`).join(" "), s === "locked" ? "transfer" : "recognition", s], [0, 1])
	const l = ledgerStatus(t, node), objs = tujuanNode(t, node), terbukti = objs.filter((o) => l.get(o.id) === "locked")
	// Baris subkonsep dari kuis lama ikut locked begitu semua tujuannya terbukti; kalau tidak, ia menahan node dan capstone selamanya.
	for (const c of checklistIds(t, node)) if (l.has(c) && l.get(c) !== "locked" && objs.filter((o) => o.subs.includes(c)).every((o) => terbukti.includes(o)))
		t = t.split("\n").map((b) => { const x = b.split("|"); return x.length > 6 && x[2].trim() === `Node ${node}` && (x[1].trim() === c || x[1].trim().startsWith(c + " ")) ? [...x.slice(0, 5), " locked ", ...x.slice(6)].join("|") : b }).join("\n")
	if (q.issue) t = flag(t, node, "write_quiz", q.issue)[0]
	fs.writeFileSync(file, t)
	const ns = terbukti.length === objs.length ? "known" : "edge"
	const tp = topicOf(t), mf = tp && path.join(A, "maps", tp + ".md")
	if (mf && fs.existsSync(mf)) fs.writeFileSync(mf, upsertRow(read(mf), "Node status (otomatis dari write_quiz)", ["node", "status", "bukti", "sesi"], [node, ns, `${terbukti.length}/${objs.length} tujuan, nilai ${nilai.awal === nilai.akhir ? nilai.akhir : `${nilai.awal} -> ${nilai.akhir}`}`, `[[${path.basename(file, ".md")}]]`], [0]).replace(/^updated:.*$/m, `updated: ${today()}`))
	q.done = true
	qsave(q)
	const belum = objs.filter((o) => !terbukti.includes(o))
	return `Kuis ${node} selesai; dicatat ke sesi, Ledger, map.\n${results.map((r) => `Q${r.n} (${r.it.type}, ${r.it.concept}): ${r.dontKnow ? "tidak tahu" : r.ok ? "benar" : "salah"}${r.round === 2 ? " [cadangan]" : ""}`).join("\n")}\nNilai: awal ${nilai.awal}, akhir ${nilai.akhir}. Sampaikan keduanya; akhir sudah memuat soal cadangan.\nStatus node: ${ns}. Tujuan terbukti: ${terbukti.length} dari ${objs.length}.${belum.map((o) => `\nBelum terbukti: ${o.id} ${view(o.text)}`).join("")}${q.issue ? `\nLESSON_ISSUE (dicatat K-FLAG): ${q.issue}. Sampaikan dan koreksi materi.` : ""}${ns === "known" ? "" : `\nEdge: jelaskan tujuan yang belum terbukti, tawarkan A quiz-next ${node} --ulang (hanya menguji yang belum).`}`
}

// Langkah kuis berikutnya. Dipakai quiz-next, dan ditempel di keluaran perintah simpan supaya tutor tidak perlu memanggil quiz-next lagi.
function quizNext(node) {
	let q
	try { q = JSON.parse(read(qpath(node))) } catch {}
	// Berkas kuis dikunci per id node, bukan per topik. Sisa dari sesi lain dengan id sama tidak boleh dianggap milik sesi ini.
	if (q && q.file !== path.basename(needFile())) {
		if (!q.done) die(`Berkas kuis ${node} milik sesi lain (${q.file}) dan belum selesai. Jangan ditimpa; selesaikan kuis di sesi itu dulu.`)
		fs.rmSync(qpath(node), { force: true }); q = undefined
	}
	if (!q || q.done) {
		// Gate: kuis yang sudah selesai tidak dimulai ulang diam-diam (mis. quiz-next dipanggil lagi setelah DONE).
		// Berkas kuis dihapus saat DONE (hasil sudah di sesi, Ledger, map), jadi "sudah selesai" dibaca dari catatan kuis di file sesi.
		const doneInSession = new RegExp("^### Kuis formatif " + node.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\(", "m").test(read(needFile()))
		if ((q?.done || doneInSession) && !ULANG) return `SELESAI: kuis ${node} sudah tuntas dan dicatat. Jangan memulai kuis baru kecuali pelajar memintanya: A quiz-next ${node} --ulang (hanya menguji tujuan yang belum terbukti).`
		q = startQuiz(node); qsave(q)
	}
	if (q.pending) return `WRITE: spawn alvar-quiz-writer (prompt: "node ${node}"). Setelah selesai jalankan lagi quiz-next ${node}.`
	const round = q.items[q.items.length - 1].round
	const cur = q.items.filter((i) => i.round === round)
	const ch = cur.filter((i) => !isTyped(i.it) && !i.ans)
	if (ch.length) {
		state.quizOpen = true; saveState()
		return `ASK: tampilkan lewat AskUserQuestion (maks 4 soal per panggilan, header "Q<n>", multiSelect sesuai multi, opsi persis urutan ini, tanpa Recommended; pelajar mengetik "tidak tahu" di Other kalau tidak tahu). Lalu: A quiz-ans ${node} dengan stdin JSON {"<n>":["label terpilih",...]}.\n${JSON.stringify(ch.slice(0, 4).map(strip))}`
	}
	// Soal diketik (isian lalu esai) ditanyakan sekaligus dalam satu pesan, jawabannya dinilai penilai dalam SATU panggilan.
	const typed = cur.filter((i) => isTyped(i.it) && !i.ans)
	if (typed.length) {
		const missing = typed.filter((i) => !i.answerText)
		if (missing.length) return `TYPED: ajukan soal berikut di chat dalam SATU pesan, bernomor persis seperti di bawah, lalu tunggu jawaban pelajar. Simpan semua jawaban verbatim dalam SATU panggilan: A essay-ans ${node} dengan stdin JSON {"<n>": "jawaban nomor itu", ...}.\n${missing.map((i) => `${i.n}) ${view(i.it.question)}`).join("\n")}`
		return `GRADE: spawn alvar-grader SATU kali (prompt: "node ${node}, semua soal diketik"). Soal: ${typed.map((i) => i.n).join(", ")}.`
	}
	// Tujuan yang belum terbukti (termasuk bagian esai yang baru setengah) langsung diuji dengan soal cadangannya.
	if (round === 1) {
		const st = objectiveStatus(q.items.map(result)), butuh = q.reserves.filter((it) => st[it.concept] !== "locked")
		if (butuh.length) {
			for (const it of [...butuh].sort((a, b) => isTyped(a) - isTyped(b))) q.items.push({ n: q.items.length + 1, round: 2, it, ans: null })
			qsave(q)
			return quizNext(node)
		}
	}
	const line = finalize(q)
	// Hasil sudah tercatat di sesi, Ledger, dan map: artefak kuis (kunci jawaban) tidak perlu disimpan lagi.
	fs.rmSync(qpath(node), { force: true })
	// Hemat konteks: tiap giliran membaca ulang seluruh percakapan, jadi sesi dipotong per node. Semua state ada di .alvar.
	const t = read(path.join(A, "sessions", q.file)), ok = okNodes(t)
	const next = ok.has(node) ? declaredNodes(t)?.find((n) => !ok.has(n)) : node
	// session: sesi Claude Code saat node ini tuntas (dicatat hook SessionStart); hook menolak node baru di sesi yang sama sebelum /clear.
	state.resume = { topic: topicOf(t), node, next: next ?? null, session: ok.has(node) ? state.session ?? null : null }
	saveState()
	return `DONE\n${line}${ok.has(node) ? `\nKONTEKS: node ${node} tuntas. Setelah pertanyaan pelajar (bila ada) terjawab, tutup giliran dengan: "Ketik /clear lalu 'lanjut' untuk ${next ? `node ${next}` : "fase review"}." Semua progres tersimpan di .alvar.` : ""}`
}
const then = (node) => `\n---\nLangkah berikutnya (sudah dijalankan; jangan panggil quiz-next lagi):\n${quizNext(node)}`

// Soal yang diketik pelajar (esai, isian) dinilai penilai; soal pilihan (single, multi) dinilai kode.
const isTyped = (it) => it.type === "essay" || it.type === "cloze"
const strip = (i) => ({ n: i.n, q: view(i.it.question), multi: i.it.type === "multi", opts: i.it.options.map((o) => view(o.label)) })

const CMDS = {
	phase() {
		const [ph, topic] = pos
		if (!RULES[ph]) die("Fase: probe | plan | teach | review | capstone")
		if (ph === "teach" && state.phase === "plan" && !state.planReviewed) die("Teach ditolak: rencana belum direview. Spawn alvar-plan-reviewer dulu.")
		if (ph === "teach" && state.phase === "plan") {
			const f = cekRencana(read(needFile()))
			if (f.masalah.length) die(`Teach ditolak: format rencana belum benar, jadi aplikasi dan CLI tidak bisa membacanya. Perbaiki di berkas sesi atau peta, lalu ulangi (A cek-format plan untuk memeriksa):\n${cetakFormat(f)}`)
		}
		if (ph === "capstone") { const err = capstoneGate(CWD, topic) ?? (consistencyGate(), null); if (err) die(err)
			const g = gerbangUjian(topic)
			if (g?.tahap.length) die(`Capstone ditolak: ujian tahap ${g.tahap.join(", ")} belum selesai atau belum dibetulkan. Dikerjakan pelajar di aplikasi Ruang Belajar.`)
			if (g?.salah) die(`Capstone ditolak: ${g.salah} kesalahan ujian belum dibetulkan. Dibetulkan pelajar di lembar Tugas aplikasi Ruang Belajar.`)
		}
		if (ph === "plan") state.planReviewed = false
		state.phase = ph
		state.injected = ph
		saveState()
		say(RULES[ph])
	},
	"plan-ctx"() {
		const f = needFile()
		let learner = ""
		try { learner = read(path.join(A, "LEARNER.md")) } catch {}
		sayPaged(`${REVIEW_CC}\n\n## Profil pelajar\n${learner || "(tidak ada)"}\n\n## Sesi (rencana)\n${read(f).split(/^## Node /m)[0]}\n\n## Hasil cek format (mesin)\n${cetakFormat(cekRencana(read(f))) || "Lolos."}`, "plan")
	},
	"plan-done"() { needPaged("plan", "plan-ctx"); state.planReviewed = true; donePaged("plan"); saveState(); say("ok") },
	// Format saja, tanpa menilai isi. plan = rencana dan peta; <node> = materi di sesi; <node> --berkas=<draf.md> = draf sebelum A lesson.
	"cek-format"() {
		const apa = pos[0], draf = args.find((a) => a.startsWith("--berkas="))?.slice(9), t = read(needFile())
		if (!apa) die("Pakai: cek-format plan | cek-format <node> [--berkas=<draf.md>]")
		let r
		if (apa === "plan") r = cekRencana(t)
		else if (draf) { const b = read(draf); r = cekMateri(drafNode(b, apa), apa); r.masalah.unshift(...susunanMateri(t, apa, b)) }
		else { if (!nodeSection(t, apa)) die(`Bagian "## Node ${apa}" belum ada.`); r = cekMateri(t, apa) }
		const isi = cetakFormat(r)
		if (r.masalah.length) die(`Format ${apa}: ${r.masalah.length} masalah.\n${isi}`)
		say(`Format ${apa}: lolos.${isi ? ` ${isi}` : ""}`)
	},
	next() {
		const f = needFile()
		const t = read(f)
		// Tanpa id node ("lanjut" setelah /clear): node pertama di frontmatter nodes: yang belum known/locked di map.
		const node = pos[0] ?? declaredNodes(t)?.find((n) => !okNodes(t).has(n))
		if (!node) die(declaredNodes(t) ? "Semua node sudah known/locked: A phase review." : "Pakai: next <node> (frontmatter sesi tidak punya nodes: [...]).")
		dagGate(f, node)
		const readTopic = (tp) => { const g = sessionFile(tp); return g ? read(g) : null }
		const langkah = nextLessonStep(t, node, audited(f, node))
		say(`Langkah berikutnya ${node}: ${/audit_lesson/.test(langkah) && auditHabis(f, node) ? pesanHabis(node) : toCC(langkah)}${equivalentNote(t, node, readTopic)}`)
	},
	lesson() {
		const node = pos[0]
		consistencyGate()
		const f = needFile()
		const body = stdin()
		if (!body.trim()) die("Materi kosong; tidak ada yang ditulis.")
		const cur = read(f)
		dagGate(f, node)
		if (nodeSection(cur, node).replace(/^## Node .*$/m, "").trim()) die(`Bagian "## Node ${node}" sudah berisi materi. Tulis sekali; tambahan tidak diizinkan.`)
		const missing = missingSubconcepts(cur, node, body)
		if (missing.length) die(`Materi ${node} belum lengkap: subkonsep ${missing.join(", ")} ada di checklist tapi belum ada heading "### <id> <judul>". Tulis ulang seluruh materi.`)
		const structure = lessonStructureIssues(cur, node, body)
		if (structure.length) die(`Materi ${node} ditolak (struktur): ${structure.join("; ")}. Perbaiki lalu tulis ulang seluruh materi.`)
		const tujuan = objectiveIssues(cur, node, objectivesOf(body, node))
		if (tujuan.length) die(`Materi ${node} ditolak (tujuan pembelajaran): ${tujuan.join("; ")}. Tulis di awal node:\n> [!todo] Setelah ini kamu bisa\n> - **${node}-T1** (<id subkonsep>): <kemampuan yang bisa diperiksa>`)
		const format = cekMateri(drafNode(body, node), node)
		if (format.masalah.length) die(`Materi ${node} ditolak (format, tidak akan tampil benar):\n${cetakFormat(format)}\nPerbaiki draf, periksa dengan A cek-format ${node} --berkas=<draf>, lalu ulangi.`)
		fs.writeFileSync(f, insertAfterNode(ensureNodeHeading(cur, node, body.match(new RegExp("^## Node " + node + "\\s*[—-]\\s*(.+?)\\s*$", "m"))?.[1] ?? ""), node, stripNodeHeading(body, node)))
		if (state.figureOk) { delete state.figureOk; saveState() }   // izin gambar sekali pakai habis bersama materi ini
		say(`ok ${node} (${body.length} karakter). ` + (READER === "chat"
			? `Tampilkan materi di chat: jalankan A show ${node} --chat dan tampilkan keluarannya apa adanya (semua bagian, ikuti --bagian=).`
			: `Jangan tampilkan materi di chat (pelajar membaca di ${READER_NAME}); cukup satu baris bahwa materi ${node} siap di file sesi.`))
	},
	"audit-ctx"() {
		const f = needFile(), node = pos[0], t = read(f), lesson = nodeSection(t, node)
		if (!lesson) die(`Bagian "## Node ${node}" belum ada.`)
		if (auditHabis(f, node)) die(pesanHabis(node))
		// Dicek sebelum audit: membetulkan format sesudahnya membuat audit basi dan harus dibayar lagi.
		const format = cekMateri(t, node)
		format.masalah = format.masalah.filter((x) => x.bisa && !x.ringan)
		if (format.masalah.length) die(`FORMAT: audit ${node} belum dimulai dan tidak mengurangi jatah putaran. Perbaiki dulu di berkas sesi, lalu spawn auditor lagi:\n${cetakFormat(format)}`)
		const done = resolvedFor(t, node)
		const akhir = putaranAudit(f, node) === MAKS_AUDIT - 1 ? "\n\nIni putaran TERAKHIR. Pastikan koreksi putaran sebelumnya benar, dan ajukan hanya fact yang pasti." : ""
		sayPaged(`${AUDIT_CC}${akhir}\n\n## Rencana node\n${checklistOf(t, node)}\n\n## Materi\n${lessonOnly(lesson)}${done.length ? `\n\n## Sudah diperbaiki (jangan diajukan ulang)\n${done.map((d) => `- ${d}`).join("\n")}` : ""}`, `audit:${node}`)
	},
	"audit-save"() {
		needPaged(`audit:${pos[0]}`, `audit-ctx ${pos[0]}`)
		const f = needFile(), node = pos[0]
		if (auditHabis(f, node)) die(pesanHabis(node))
		let t = read(f)
		const lesson = nodeSection(t, node)
		const out = readJson()
		const all = Array.isArray(out.issues) ? out.issues : []
		state.rounds ??= {}
		const k = akey(f, node), rounds = putaranAudit(f, node)
		state.rounds[k] = rounds + 1
		const capped = rounds + 1 >= MAKS_AUDIT // temuan putaran terakhir dicatat reassess: dikoreksi sekarang, dipastikan di fase review.
		const facts = all.filter((i) => i.severity !== "style")
		const styles = rounds === 0 ? all.filter((i) => i.severity === "style").slice(0, 3) : []
		const ids = []
		for (const i of facts) {
			let id
			;[t, id] = flag(t, node, "audit", `${i.claim}: ${i.problem}`)
			if (capped) t = t.split("\n").map((ln) => (ln.startsWith(`| ${id} |`) ? ln.split("|").map((c) => (c.trim() === "invalidated" ? " reassess " : c)).join("|") : ln)).join("\n")
			ids.push(id)
		}
		if (ids.length) fs.writeFileSync(f, t)
		if (facts.length) delete state.audit?.[k]
		else { state.audit ??= {}; state.audit[k] = lessonOnly(lesson); delete state.rounds[k] }
		saveState()
		const sn = styles.length ? `\nSaran gaya (tidak memblokir): ${styles.map((s) => s.problem).join("; ")}` : ""
		say(facts.length ? `Audit: ${facts.length} masalah fakta (dicatat di ## Provenance):\n${facts.map((i, j) => `${ids[j]}: "${i.claim}" - ${i.problem} Saran: ${i.fix}`).join("\n")}\n${capped ? pesanHabis(node) : "Koreksi di file sesi, lalu audit ulang."}${sn}` : `Audit: tidak ada masalah fakta.${sn}`)
	},
	// Setelah putaran terakhir, koreksi diterima tanpa audit model. Temuannya tetap reassess di Provenance, jadi capstone menunggu review.
	"audit-terima"() {
		const f = needFile(), node = pos[0], lesson = nodeSection(read(f), node)
		if (!lesson) die(`Bagian "## Node ${node}" belum ada.`)
		if (!auditHabis(f, node)) die(`Ditolak: audit-terima hanya setelah ${MAKS_AUDIT} putaran audit. Spawn alvar-auditor (node ${node}).`)
		state.audit ??= {}; state.audit[akey(f, node)] = lessonOnly(lesson)
		delete state.rounds[akey(f, node)]
		saveState()
		say(`ok: materi ${node} diterima. Temuan putaran terakhir tetap berstatus reassess di ## Provenance sampai dipastikan di fase review. Lanjut ke langkah berikutnya.`)
	},
	"clar-q"() { state.clarQ = stdin().trim(); saveState(); say("ok") },
	"clar-ctx"() {
		const f = needFile(), node = pos[0], lesson = nodeSection(read(f), node)
		if (!lesson) die(`Bagian "## Node ${node}" belum ada.`)
		sayPaged(`${CLARIFY_CC}\n\n## Materi node\n${lesson}\n\n## Pertanyaan pelajar\n${state.clarQ ?? die("Belum ada pertanyaan (clar-q).")}`, `clar:${node}`)
	},
	"clar-save"() {
		needPaged(`clar:${pos[0]}`, `clar-ctx ${pos[0]}`)
		const f = needFile(), node = pos[0], question = state.clarQ ?? die("Belum ada pertanyaan (clar-q).")
		let t = read(f)
		const answer = stdin().replace(/<think>[\s\S]*?<\/think>/g, "").trim()
		const issue = answer.match(/^LESSON_ISSUE:\s*(.+)$/m)?.[1]
		const prereq = answer.match(/^PREREQ:\s*(.+)$/m)?.[1]
		const shown = answer.replace(/^(LESSON_ISSUE|PREREQ):.*$/gm, "").trim()
		const n = (nodeSection(t, node).match(/\*\*Klarifikasi /g) ?? []).length + 1
		t = insertAfterNode(t, node, `**Klarifikasi ${node} (${n})** ^klar-${node}-${n}\n\n> Pelajar:\n${question.split(/\r?\n/).map((l) => `> ${l}`).join("\n")}\n\n${shown}`)
		if (issue) t = flag(t, node, "clarify", issue)[0]
		fs.writeFileSync(f, t)
		delete state.clarQ; saveState()
		say((READER === "chat"
			? `Klarifikasi ${node} (${n}) tersimpan (^klar-${node}-${n}). Tampilkan jawaban ini di chat apa adanya:\n${view(shown)}`
			: `Klarifikasi ${node} (${n}) tersimpan di file sesi (^klar-${node}-${n}). Jangan tampilkan jawabannya di chat; pelajar membacanya di ${READER_NAME}.`) + (issue ?`\n[LESSON_ISSUE dicatat: ${issue}. Koreksi materi.]` : "") + (prereq ? `\n[Prasyarat belum diajarkan: ${prereq}.]` : ""))
	},
	"tq-save"() { const f = needFile(); const q = stdin().trim(); fs.writeFileSync(f, transferEntry(read(f), pos[0], pos[1], q)); say(`Soal tersimpan (${pos[0]} / ${pos[1]})`) },
	"tq-get"() { const q = transferFor(read(needFile()), pos[0], pos[1]); q === null ? die(`Tolak: soal ${pos[0]} / ${pos[1]} belum tersimpan. Jalankan tq-save dulu.`) : say(`Teks soal yang dinilai:\n${q}`) },

	// --- kuis ---
	"quiz-ctx"() {
		const node = pos[0], q = qload(node), p = q.pending
		if (!p) die("Tidak ada soal yang perlu ditulis.")
		const { t, lesson } = quizGate(node), objs = tujuanNode(t, node), diuji = objs.filter((o) => p.open.includes(o.id))
		// Kuis ulang: hanya subkonsep milik tujuan yang belum terbukti yang dicetak utuh.
		const materi = fokus(tanpaKuis(lesson), diuji.length < objs.length ? [...new Set(diuji.flatMap((o) => o.subs))] : null), used = soalLama(lesson)
		const tujuan = objs.length ? `\n\n## Tujuan yang harus diuji\n${diuji.map((o) => `- ${o.id} (${o.subs.join(", ")}): ${o.text}`).join("\n")}` : `${TUJUAN_BARU}${node}-T1, ${node}-T2, dan seterusnya. Pakai id itu di "concept" dan "rubric_concepts", dan uji semuanya.`
		const drill = DRILL ? DRILL_CC : ""
		sayPaged(`${QUIZ_CC}${drill}\n\n## Checklist subkonsep\n${checklistOf(t, node)}\n\n## Materi node (termasuk klarifikasi)\n${materi}${tujuan}${used.length ? `\n\n## Soal yang sudah dipakai (jangan diulang)\n${used.join("\n")}` : ""}`, `quiz:${node}`)
	},
	// Soal drill tambahan atas permintaan pelajar. Tidak membuat kuis dan tidak mengubah berkas sesi; aplikasi yang menyimpannya.
	"drill-ctx"() {
		const node = pos[0], { t, lesson } = quizGate(node), objs = tujuanNode(t, node)
		if (!objs.length) die(`Node ${node} belum punya tujuan pembelajaran; tujuannya ditulis bersama kuisnya.`)
		sayPaged(`${QUIZ_CC}\n\n## Materi node (termasuk klarifikasi)\n${tanpaKuis(lesson)}\n\n## Tujuan\n${objs.map((o) => `- ${o.id} (${o.subs.join(", ")}): ${o.text}`).join("\n")}${DRILL_LAGI(jumlahDrill())}`, `drill:${node}`)
	},
	"drill-save"() {
		const node = pos[0]
		needPaged(`drill:${node}`, `drill-ctx ${node}`)
		const { t, lesson } = quizGate(node), out = readJson(), n = jumlahDrill()
		const soal = saringDrill(out?.drills, tujuanNode(t, node).map((o) => o.id), soalLama(lesson).map((question) => ({ question })), n).slice(0, n)
		if (!soal.length) die('REJECT: tidak ada soal drill yang sah. Keluaran harus {"drills": [ ... ]}, "concept" berisi id tujuan, single punya 3-4 opsi dengan misconception di tiap pengecoh, cloze memuat "____" dan rubric.')
		say(JSON.stringify(soal))
	},
	"quiz-save"() {
		needPaged(`quiz:${pos[0]}`, `quiz-ctx ${pos[0]}`)
		const q = qload(pos[0]), p = q.pending
		if (!p) die("Tidak ada soal yang menunggu.")
		let out
		out = readJson()
		if (!Array.isArray(out?.items) || !Array.isArray(out.reserves)) die('REJECT: JSON harus berbentuk {"lesson_issue": "...", "items": [ ... ], "reserves": [ ... ]}. Jangan membaca kode plugin; perbaiki dari pesan ini.')
		const node = pos[0], sf = path.join(A, "sessions", q.file), t = read(sf), semua = [...out.items, ...out.reserves]
		const baru = p.open.length ? null : (Array.isArray(out.objectives) ? out.objectives : []).map((o, i) => ({ id: `${node}-T${i + 1}`, subs: o?.subs, text: typeof o?.text === "string" ? o.text.trim() : "" }))
		const open = baru?.map((o) => o.id) ?? p.open
		const errs = [...(baru ? [...objectiveIssues(t, node, baru), ...baru.filter((o) => asciiMath(o.text) || UNICODE_MATH.test(o.text)).map((o) => `${o.id}: notasi matematika harus LaTeX dalam $...$`)] : []), ...objectiveQuizErrors(out.items, out.reserves, open),
			// Butir ke-n melewati jumlah soal utama = cadangan.
			...validateItems(semua, semua.map((it, i) => ({ type: ["single", "multi", "cloze", "essay"].includes(it?.type) ? it.type : "single", short: i >= out.items.length })))]
		for (const [i, it] of semua.entries()) errs.push(...formatButir(it, i + 1))
		// Core (dibagi dengan pi) menolak semua non-ASCII; itu memblokir bahasa beraksara non-Latin. Yang dijaga hanya simbol matematika Unicode di atas.
		errs.splice(0, errs.length, ...errs.filter((e) => !/karakter non-ASCII/.test(e)))
		const drill = DRILL ? saringDrill(out.drills, open, semua, DRILL) : []
		if (drill.length) q.drills = drill
		if (errs.length) {
			// Drill yang sudah sah disimpan dulu, supaya perbaikan kuis tidak menulisnya lagi.
			if (drill.length) qsave(q)
			die("REJECT:\n- " + errs.join("\n- ") + `\nPerbaiki semuanya lalu kirim ulang.${q.drills?.length ? ' "drills" sudah tersimpan: isi "drills": [] saja.' : ""}`)
		}
		if (baru) {
			// Hanya menambah daftar tujuan di bawah judul node; materi yang sudah lolos audit tidak berubah, jadi tidak diaudit ulang.
			const lolos = audited(sf, node) === lessonOnly(nodeSection(t, node))
			const isi = t.replace(new RegExp(`^## Node ${node}(?![A-Za-z0-9])[^\\n]*\\n`, "m"), (h) => `${h}\n${objectiveBlock(baru)}\n`)
			fs.writeFileSync(sf, isi)
			if (lolos) { state.audit[akey(sf, node)] = lessonOnly(nodeSection(isi, node)); saveState() }
		}
		for (const it of semua) if (!isTyped(it)) it.options = shuffle(it.options)
		q.items = out.items.map((it, i) => ({ n: i + 1, round: 1, it, ans: null }))
		q.reserves = out.reserves
		q.issue = out.lesson_issue || ""
		q.pending = null
		qsave(q)
		say("ok")
	},
	"quiz-next"() { say(quizNext(pos[0])) },
	// Izin menulis SVG ke .alvar/visuals (hook menolak tanpa izin ini, kecuali LEARNER.md figures: when_helpful).
	// ponytail: izin global sekali pakai sampai A lesson berikutnya, bukan per node; per node bila ada kebutuhan gambar paralel.
	gambar() { state.figureOk = pos[0] ?? true; saveState(); say(`ok: gambar SVG diizinkan sampai materi node berikutnya disimpan (A lesson). Untuk lesson-writer, tambahkan gambar=ya pada prompt.`) },
	// Satu-satunya sumber format materi; dicetak lewat CLI karena path plugin tidak bisa di-Read langsung oleh subagent.
	format() { sayPaged(read(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "teach", "references", "format-materi.md"))) },
	// Potongan file sesi; file utuh bisa ratusan ribu karakter dan tidak boleh di-Read utuh.
	show() {
		const t = read(needFile()), what = pos[0]
		if (!what) die("Pakai: show plan [node] | show <node>")
		if (what === "plan") {
			let plan = t.split(/^## Node /m)[0]
			// show plan N: checklist hanya untuk N dan pendahulunya di DAG (rencana besar bisa memuat puluhan node).
			const n = pos[1]
			// Tanpa node dan tanpa --utuh: checklist dibuang (cukup DAG dan catatan). Bukan instruksi agen, karena definisi agen
			// bisa basi di sesi yang sudah berjalan; --utuh hanya untuk revisi rencana.
			const keep = n ? new Set([n, ...dagEdges(t).filter(([, b]) => b === n).map(([a]) => a)]) : args.includes("--utuh") ? null : new Set()
			if (keep) plan = plan.split("\n").filter((l) => { const id = l.match(/^- \*\*([A-Za-z0-9]+)\*\*/)?.[1]; return !id || keep.has(id) }).join("\n")
			if (!n && keep) plan += "\n[Checklist per node tidak dicetak. Untuk satu node: show plan <node>; seluruh rencana (revisi rencana): show plan --utuh.]"
			return sayPaged(`${plan}\n## Node status (map)\n${mapStatusSection(t).trim() || "(belum ada)"}`)
		}
		const sec = nodeSection(t, what)
		if (!sec) die(`Bagian "## Node ${what}" belum ada.`)
		sayPaged(args.includes("--chat") ? view(lessonOnly(sec)) : lessonOnly(sec))   // --chat: versi untuk ditampilkan ke pelajar
	},
	"quiz-ans"() {
		const node = pos[0], q = qload(node), given = JSON.parse(stdin()), out = [], hasil = []
		for (const [n, sel] of Object.entries(given)) {
			const i = q.items.find((x) => x.n === +n && !isTyped(x.it) && !x.ans)
			if (!i) { out.push(`Q${n}: diabaikan (tidak ada / sudah dijawab)`); continue }
			const it = i.it, L = (k) => String.fromCharCode(97 + k)
			const arr = [].concat(sel).map(String)
			// Pelajar memilih label versi ASCII (yang tampil di terminal); log memakai label LaTeX aslinya.
			const same = (o, a) => o.label === a || toAscii(o.label) === a
			const hit = it.options.filter((o) => arr.some((a) => same(o, a)))
			const free = arr.filter((a) => !it.options.some((o) => same(o, a))).join("; ")
			const dontKnow = !hit.length
			const values = hit.map((o) => o.value)
			const part = it.type === "multi" && !dontKnow ? scoreMulti(values, it.correct) : null
			const ok = !dontKnow && (part ? part.pass : values.length === it.correct.length && values.every((v) => it.correct.includes(v)))
			i.ans = { ok, score: part?.score, dontKnow, note: dontKnow && /tidak tahu|don'?t know/i.test(free) ? "" : free, labels: hit.map((o) => o.label), values }
			const key = it.options.map((o, k) => (it.correct.includes(o.value) ? L(k) : null)).filter(Boolean).join(", ")
			hasil.push(`Q${n}: ${ok ? "BENAR" : dontKnow ? "TIDAK TAHU" : "SALAH"}${part ? ` (skor ${Math.round(part.score * 100)}%)` : ""}. Kunci (${key}). ${view(it.explanation)}`)
		}
		// Pembahasan pilihan bisa membocorkan jawaban esai, jadi ditahan sampai soal ketik dijawab.
		const tahan = q.items.some((i) => isTyped(i.it) && !i.ans && !i.answerText)
		if (tahan) q.tahan = [...(q.tahan ?? []), ...hasil]; else out.push(...hasil)
		state.quizOpen = false; saveState()
		qsave(q)
		say(out.join("\n") + (tahan ? "\nJawaban tersimpan. JANGAN menyebut benar atau salah dulu; hasilnya keluar setelah soal ketik dijawab." : "\nSampaikan hasil + penjelasan singkat, lalu kerjakan langkah berikutnya.") + then(node))
	},
	"essay-ans"() {
		const q = qload(pos[0]), raw = stdin().trim()
		// Utama: stdin JSON {"<n>": "jawaban"} untuk semua soal sekaligus. Bentuk lama tetap jalan: essay-ans N n (stdin = satu jawaban).
		let given
		if (pos[1]) given = { [pos[1]]: raw }
		else try { given = extractJson(raw) } catch { die('REJECT: stdin harus JSON {"<n>": "jawaban", ...}.') }
		const items = Object.entries(given).map(([n, a]) => [q.items.find((x) => x.n === +n && isTyped(x.it)) ?? die(`Soal esai atau isian ${n} tidak ditemukan.`), a])
		for (const [i, a] of items) i.answerText = String(a).trim()
		qsave(q)
		say(`ok (${items.length} jawaban)` + then(pos[0]))
	},
	// Penilaian sekali jalan untuk semua soal diketik (isian dan esai) yang jawabannya sudah disimpan dan belum dinilai.
	"typed-ctx"() {
		const q = qload(pos[0]), todo = q.items.filter((x) => isTyped(x.it) && x.answerText && !x.ans)
		if (!todo.length) die("Tidak ada jawaban diketik yang menunggu dinilai (essay-ans dulu).")
		const body = todo.map((x) => `### Soal ${x.n} (${x.it.type === "cloze" ? "isian" : "esai"})\n${x.it.question}\nRubrik: ${JSON.stringify(x.it.rubric)}\nContoh jawaban: ${x.it.model_answer}\nJawaban pelajar: ${x.answerText}`).join("\n\n")
		sayPaged(`${GRADE_CC}\n\nBeberapa soal sekaligus. Untuk isian, nilai jawaban singkatnya terhadap rubrik (variasi penulisan yang sah dihitung benar). Keluaran HANYA JSON {"results": [ {"n": <nomor soal>, "criteria": [...], "feedback": "..."} ]} dengan satu entri per soal di bawah, nomor persis sama.\n\n## Materi\n${fokus(tanpaKuis(nodeSection(read(path.join(A, "sessions", q.file)), q.node)), todo[0].round > 1 ? [...new Set(tujuanNode(read(path.join(A, "sessions", q.file)), q.node).filter((o) => todo.some((x) => x.it.concept === o.id)).flatMap((o) => o.subs))] : null)}\n\n## Soal yang dinilai\n${body}`, `typed:${pos[0]}`)
	},
	"typed-save"() {
		needPaged(`typed:${pos[0]}`, `typed-ctx ${pos[0]}`)
		const q = qload(pos[0]), g = readJson(), rs = Array.isArray(g) ? g : g.results
		if (!Array.isArray(rs) || !rs.length) die("REJECT: JSON harus berisi results[] satu entri per soal.")
		const todo = q.items.filter((x) => isTyped(x.it) && x.answerText && !x.ans)
		const missing = todo.filter((x) => !rs.some((r) => +r.n === x.n)).map((x) => x.n)
		if (missing.length) die(`REJECT: soal ${missing.join(", ")} belum dinilai. Kirim ulang results[] lengkap.`)
		gradeLatexGate(rs)
		cekKriteria(q, rs)
		const out = q.tahan ?? []
		delete q.tahan
		for (const r of rs) {
			const i = todo.find((x) => x.n === +r.n)
			if (!i) { out.push(`Soal ${r.n}: diabaikan (tidak menunggu penilaian)`); continue }
			const sc = scoreEssay(r.criteria)
			i.ans = { ok: sc.pass, score: sc.score, answer: i.answerText, criteria: r.criteria, feedback: r.feedback }
			out.push(`${i.it.type === "cloze" ? "Isian" : "Esai"} ${i.n}: ${sc.pass ? "LULUS" : "BELUM LULUS"} (skor ${Math.round(sc.score * 100)}%)\n${(r.criteria ?? []).map((c) => `${critMark(c)} ${c.core ? "[inti] " : ""}${c.criterion}`).join("\n")}\n${r.feedback ?? ""}`)
		}
		qsave(q)
		let txt = out.join("\n\n")
		txt = view(txt)
		say((ASCII_CHAT && !isAscii(txt) ? txt.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, "?") : txt) + then(pos[0]))
	},
	"essay-ctx"() {
		const q = qload(pos[0]), i = q.items.find((x) => x.n === +pos[1] && isTyped(x.it))
		if (!i?.answerText) die("Jawaban esai belum disimpan (essay-ans).")
		sayPaged(`${GRADE_CC}\n\n## Materi\n${tanpaKuis(nodeSection(read(path.join(A, "sessions", q.file)), q.node))}\n\n## Soal\n${i.it.question}\n\n## Rubrik\n${JSON.stringify(i.it.rubric)}\n\n## Contoh jawaban\n${i.it.model_answer}\n\n## Jawaban pelajar\n${i.answerText}`, `essay:${pos[0]}:${pos[1]}`)
	},
	"essay-save"() {
		needPaged(`essay:${pos[0]}:${pos[1]}`, `essay-ctx ${pos[0]} ${pos[1]}`)
		const q = qload(pos[0]), i = q.items.find((x) => x.n === +pos[1] && isTyped(x.it))
		if (!i?.answerText) die("Jawaban esai belum disimpan (essay-ans).")
		const g = readJson(), sc = scoreEssay(g.criteria)
		gradeLatexGate([{ n: pos[1], ...g }])
		cekKriteria(q, [{ n: pos[1], ...g }])
		i.ans = { ok: sc.pass, score: sc.score, answer: i.answerText, criteria: g.criteria, feedback: g.feedback }
		qsave(q)
		let txt = `Esai ${i.n}: ${sc.pass ? "LULUS" : "BELUM LULUS"} (skor ${Math.round(sc.score * 100)}%)\n${(g.criteria ?? []).map((c) => `${critMark(c)} ${c.core ? "[inti] " : ""}${c.criterion}`).join("\n")}\n${g.feedback ?? ""}`
		txt = view(txt)
		say((ASCII_CHAT && !isAscii(txt) ? txt.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, "?") : txt) + then(pos[0]))
	},
}

if (!CMDS[cmd]) die(`Perintah: ${Object.keys(CMDS).join(" | ")}`)
try { CMDS[cmd]() } catch (e) { die(`Gagal: ${e?.message ?? e}`) }
