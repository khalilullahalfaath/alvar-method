#!/usr/bin/env node
// alvar CLI: pengganti tool pi (alvar-tools.ts) untuk Claude Code. Logika murni tetap di alvar-core.js (dibagi dengan pi).
// Subagent mengerjakan bagian "model kuat berkonteks bersih"; CLI ini mengerjakan semua yang harus deterministik (gate, catat, nilai).
// ponytail: core diimpor dari ~/.pi-learn-tools (satu sumber kebenaran). Kalau pi dibuang, salin alvar-core.js ke folder ini dan ubah CORE.
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
import { pathToFileURL, fileURLToPath } from "node:url"
import { RULES } from "./rules.mjs"

const CORE = process.env.ALVAR_CORE || path.join(os.homedir(), ".pi-learn-tools", "alvar-core.js")
const C = await import(pathToFileURL(CORE).href)
const {
	composeSlots, scoreEssay, scoreMulti, conceptStatus, extractJson, insertAfterNode, isAscii, lessonOnly, nodeSection, nodeStatus,
	upsertRow, validateItems, transferEntry, transferFor, ledgerStatus, remedialStatus, resolvedFor, nodeStatusFromFile, consistencyIssues,
	topicOf, checklistOf, flag, QUIZ_SYSTEM, GRADE_SYSTEM, CLARIFY_SYSTEM, AUDIT_SYSTEM, itemBlock, capstoneGate, shuffle,
	ensureNodeHeading, nextLessonStep, equivalentNote, stripNodeHeading, missingSubconcepts, checklistIds, lessonStructureIssues, stripLearnerNotes,
} = C

const CWD = process.env.ALVAR_CWD || process.cwd()
const A = path.join(CWD, ".alvar")
const args = process.argv.slice(2)
const TOPIC = args.find((a) => a.startsWith("--topic="))?.slice(8)
const REMEDIAL = args.includes("--remedial")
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
// Dipertahankan: \\ yang sudah ganda, \" \/, \uXXXX, dan \n \t \r \b \f tunggal yang tidak diikuti huruf kecil (escape JSON sungguhan).
function fixLatexEscapes(s) {
	return s.replace(/\\\\|\\(u[0-9a-fA-F]{4}|["\/]|[nrtbf](?![a-z]))|\\/g, (m, keep) => (m === "\\\\" || keep ? m : "\\\\"))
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
Periksa: (1) akar DAG benar: prasyarat nyata tidak hilang, tidak ada node yang bergantung pada sesuatu yang belum diajarkan; (2) arah panah masuk akal, tidak ada siklus; (3) cakupan: apa yang standar untuk tujuan ini tapi tidak ada di rencana, dan node yang tidak perlu; (4) granularitas: satu node = satu langkah penalaran; (5) kecocokan dengan profil pelajar; (6) klaim faktual yang meragukan.
Format: baris pertama "VERDICT: APPROVE" atau "VERDICT: REVISE", lalu temuan berkode (P-GAP, P-ORDER, P-SCOPE, P-GRAIN, P-FIT, P-FACT), satu-dua kalimat dengan saran konkret. Ringkas, Bahasa Indonesia, ASCII saja. Jangan memuji.`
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
const AUDIT_CC = langify(AUDIT_SYSTEM)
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
const QUIZ_CC = latexify(QUIZ_SYSTEM) + `\nBatas alat: maksimal 4 opsi per soal (single: 3-4 opsi; multi: 4 opsi dengan 2-3 kunci). Label opsi unik dan berupa pernyataan lengkap, minimal 6 karakter: bukan satu kata, angka, atau huruf saja (tulis "Kiro, asisten pengembang berbasis agen", bukan "Kiro"; "Akurasi validasi 0,85", bukan "0,85"). Panjang opsi seimbang: opsi terpanjang paling banyak dua kali opsi terpendek ditambah 10 karakter.`

// ---------- kuis ----------
const qpath = (node) => path.join(A, "quiz", `${node}.json`)
const qload = (node) => { try { return JSON.parse(read(qpath(node))) } catch { return die(`Kuis ${node} belum dimulai. Jalankan: quiz-next ${node}`) } }
const qsave = (q) => { fs.mkdirSync(path.dirname(qpath(q.node)), { recursive: true }); fs.writeFileSync(qpath(q.node), JSON.stringify(q)) }
const result = (i) => ({ it: i.it, n: i.n, round: i.round, ...i.ans })
const conceptLabel = (text, node, c) => {
	const m = nodeSection(text, node)?.match(new RegExp("^### " + c.replace(".", "\\.") + "\\s+(.+?)\\s*$", "m"))
	return m ? `${c} ${m[1].replace(/\|/g, "/")}` : c
}
const checkIds = (text, node) => checklistIds(text, node)
// Subkonsep di checklist yang belum punya baris Ledger dihitung terbuka (belum diuji), bukan dianggap locked.
const OPEN_LOCKED = (text, node) => {
	const l = ledgerStatus(text, node)
	const unseen = checkIds(text, node).filter((c) => !l.has(c))
	return { size: l.size + unseen.length, map: l, open: [...[...l.entries()].filter(([, st]) => st !== "locked").map(([c]) => c), ...unseen] }
}

function quizGate(node, remedial) {
	consistencyGate()
	const file = needFile()
	const t = read(file)
	const lesson = nodeSection(t, node)
	if (!lesson) die(`Ditolak: bagian "## Node ${node}" belum ada. Tulis materinya dulu (A lesson).`)
	if (audited(file, node) !== lessonOnly(lesson)) die(`Ditolak: materi ${node} belum lolos audit tanpa temuan (atau berubah sejak audit). ${auditHabis(file, node) ? pesanHabis(node) : `Spawn alvar-auditor (node ${node}).`}`)
	return { file, t, lesson }
}

const TRANSFER_ANGLES = ["membedakan", "hitungan", "contoh tandingan", "penerapan kasus baru"]
function targetedSlots(k) {
	const angles = shuffle(TRANSFER_ANGLES)
	return [...Array(k).fill("single"), "essay"].map((type, i) => ({ type, angle: angles[i % angles.length] }))
}

function startQuiz(node) {
	const { file, t } = quizGate(node, REMEDIAL)
	const l = OPEN_LOCKED(t, node)
	if (REMEDIAL) {
		if (!l.open.length) die(`Semua subkonsep ${node} sudah locked; tidak ada remedial.`)
		if (l.open.length * 2 > l.size) die(`Remedial ditolak: ${l.open.length} dari ${l.size} subkonsep belum locked (>50%). Pakai quiz-next ${node} tanpa --remedial.`)
		const slots = l.open.slice(0, 2).map((c) => ({ type: "single", angle: "penerapan kasus baru", concept: c }))
		return { node, kind: "remedial", file: path.basename(file), items: [], pending: { round: 3, slots, extra: `## Fokus: remedial untuk subkonsep yang belum locked. Field "concept" harus sama dengan slot.` } }
	}
	if (l.size && !l.open.length) die(`Semua subkonsep ${node} sudah locked di Ledger; tidak ada yang perlu diuji ulang.`)
	const concepts = l.open.length ? l.open : checkIds(t, node)
	// Ulang terarah (sebagian subkonsep sudah locked): satu butir transfer per subkonsep yang tersisa + satu esai, bukan kuis penuh.
	// Terarah hanya bila SEBAGIAN subkonsep sudah locked. Node baru (belum ada baris Ledger) semua subkonsepnya "terbuka", tetapi itu kuis penuh (composeSlots).
	const partial = l.open.length > 0 && l.open.length < l.size
	const slots = partial ? targetedSlots(l.open.length) : composeSlots(Math.random, concepts.length)
	const focus = partial ? `## Fokus: hanya subkonsep yang belum locked (${l.open.join("; ")}). Field "concept" harus salah satu dari daftar itu.
` : ""
	const cover = concepts.length ? `## Cakupan wajib
Subkonsep: ${concepts.join(", ")}. Setiap subkonsep diuji minimal satu butir, dan minimal satu butirnya bersudut selain "definisi" (syarat locked). Field "angle" tiap butir harus sama dengan slotnya. Penugasan slot ke subkonsep terserah kamu, tapi pastikan tiap subkonsep dapat satu slot non-definisi. Set yang melanggar ditolak.` : ""
	return { node, kind: "quiz", file: path.basename(file), composition: slots.map((s) => s.type), items: [], pending: { round: 1, slots, concepts, extra: focus + cover } }
}

function finalize(q) {
	const { node } = q
	const file = path.join(A, "sessions", q.file)
	const results = q.items.map(result)
	let t = read(file)
	const mapRel = () => { const tp = topicOf(t); return tp && path.join(A, "maps", tp + ".md") }
	const stamp = (m) => m.replace(/^updated:.*$/m, `updated: ${today()}`)
	const NODE_HDR = ["node", "status", "bukti", "sesi"]
	const LEDGER_HDR = ["subkonsep", "diajarkan di (anchor)", "item kuis", "tipe bukti (recognition/transfer)", "status"]
	let line
	if (q.kind === "remedial") {
		const prev = ledgerStatus(t, node)
		t = insertAfterNode(t, node, `### Remedial ${node}\n\n${results.map((r) => itemBlock(node, r.it, r.n, r.round, r, "R")).join("\n\n")}`)
		for (const c of new Set(results.map((r) => r.it.concept))) {
			const mine = results.filter((r) => r.it.concept === c)
			const kind = mine.some((r) => r.ok && r.it.angle !== "definisi") ? "transfer" : "recognition"
			const st = remedialStatus(prev.get(c) ?? "edge", mine.map((r) => ({ concept: c, angle: r.it.angle, ok: r.ok, round: 3 })))
			t = upsertRow(t, "Ledger", LEDGER_HDR, [conceptLabel(t, node, c), `Node ${node}`, mine.map((r) => `R${r.n}${r.ok ? "" : "x"}`).join(" "), kind, st], [0, 1])
		}
		fs.writeFileSync(file, t)
		const mf = mapRel()
		if (mf && fs.existsSync(mf)) fs.writeFileSync(mf, stamp(upsertRow(read(mf), "Node status (otomatis dari write_quiz)", NODE_HDR, [node, nodeStatusFromFile(t, node), `remedial ${results.filter((r) => r.ok).length}/${results.length} benar`, `[[${path.basename(file, ".md")}]]`], [0])))
		line = `Remedial ${node} selesai dan dicatat.\n${results.map((r) => `R${r.n} (${r.it.concept}): ${r.dontKnow ? "tidak tahu" : r.ok ? "benar" : "salah"}`).join("\n")}\nMasih edge: jelaskan bagian lemah, tawarkan remedial lagi.`
	} else {
		t = insertAfterNode(t, node, `### Kuis formatif ${node} (komposisi: ${q.composition.join(", ")})\n\n${results.map((r) => itemBlock(node, r.it, r.n, r.round, r)).join("\n\n")}`)
		const flat = results.map((r) => ({ concept: r.it.concept, type: r.it.type, angle: r.it.angle, ok: r.ok, round: r.round }))
		const cs = conceptStatus(flat)
		for (const [c, st] of Object.entries(cs)) {
			const kind = results.some((r) => r.it.concept === c && r.ok && r.it.angle !== "definisi") ? "transfer" : "recognition"
			t = upsertRow(t, "Ledger", LEDGER_HDR, [conceptLabel(t, node, c), `Node ${node}`, results.filter((r) => r.it.concept === c).map((r) => `Q${r.n}${r.ok ? "" : "x"}`).join(" "), kind, st], [0, 1])
		}
		if (q.issue) t = flag(t, node, "write_quiz", q.issue)[0]
		fs.writeFileSync(file, t)
		const untested = checkIds(t, node).filter((c) => !ledgerStatus(t, node).has(c))
		const ns = untested.length ? "edge" : nodeStatus(flat)
		const mf = mapRel()
		if (mf && fs.existsSync(mf)) fs.writeFileSync(mf, stamp(upsertRow(read(mf), "Node status (otomatis dari write_quiz)", NODE_HDR, [node, ns, `${results.filter((r) => r.ok).length}/${results.length} benar`, `[[${path.basename(file, ".md")}]]`], [0])))
		const gaps = Object.entries(cs).filter(([c, st]) => st === "edge" && results.filter((r) => r.it.concept === c).every((r) => r.ok) && !results.some((r) => r.it.concept === c && r.ok && r.it.angle !== "definisi")).map(([c]) => c)
		const gapNote = gaps.length ? `\nASSESSMENT_GAP: ${gaps.join(", ")} edge walau semua jawaban benar karena butir soalnya hanya bersudut "definisi". Ini celah soal, bukan celah pelajar. Jangan bebankan ke pelajar; jalankan A quiz-next ${node} --ulang hanya untuk subkonsep itu dan catat di ## Provenance (K-AMBIG).` : ""
		line = `Kuis ${node} selesai; dicatat ke sesi, Ledger, map.\n${results.map((r) => `Q${r.n} (${r.it.type}, ${r.it.concept}): ${r.dontKnow ? "tidak tahu" : r.ok ? "benar" : "salah"}${r.round === 2 ? " [pengganti]" : ""}`).join("\n")}\nStatus node: ${ns}. Subkonsep: ${JSON.stringify(cs)}.${q.issue ? `\nLESSON_ISSUE (dicatat K-FLAG): ${q.issue}. Sampaikan dan koreksi materi.` : ""}${gapNote}${ns === "known" || ns === "locked" ? "" : `\nEdge: jelaskan bagian lemah, tawarkan A quiz-next ${node} --ulang atau --remedial.`}`
	}
	q.done = true
	qsave(q)
	return line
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
		if ((q?.done || doneInSession) && !REMEDIAL && !args.includes("--ulang")) return `SELESAI: kuis ${node} sudah tuntas dan dicatat. Jangan memulai kuis baru kecuali pelajar memintanya: A quiz-next ${node} --ulang (atau --remedial untuk subkonsep yang belum locked).`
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
	const wrong = cur.filter((i) => !i.ans.ok)
	if (round === 1 && wrong.length) {
		const angles = ["penerapan kasus baru", "contoh tandingan", "membedakan"]
		q.pending = { round: 2, slots: wrong.map((w, i) => ({ type: w.it.type, angle: angles[i % angles.length], concept: w.it.concept })), extra: `\nIni soal PENGGANTI untuk konsep yang terjawab salah. Field "concept" tiap soal harus sama dengan slot. Sudut berbeda dari soal sebelumnya.` }
		qsave(q)
		return `WRITE: spawn alvar-quiz-writer (prompt: "node ${node}") untuk soal pengganti.`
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
		if (ph === "capstone") { const err = capstoneGate(CWD, topic) ?? (consistencyGate(), null); if (err) die(err) }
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
		sayPaged(`${REVIEW_CC}\n\n## Profil pelajar\n${learner || "(tidak ada)"}\n\n## Sesi (rencana)\n${read(f).split(/^## Node /m)[0]}`, "plan")
	},
	"plan-done"() { needPaged("plan", "plan-ctx"); state.planReviewed = true; donePaged("plan"); saveState(); say("ok") },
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
		const { t, lesson } = quizGate(node, q.kind === "remedial")
		const used = [...soalLama(lesson), ...q.items.map((i) => i.it.question)]
		const tuju = p.slots.every((s) => s.concept) ? p.slots.map((s) => s.concept) : p.concepts
		sayPaged(`${QUIZ_CC}\n\n## Checklist subkonsep\n${checklistOf(t, node)}\n\n## Materi node (termasuk klarifikasi)\n${fokus(tanpaKuis(lesson), tuju)}\n\n## Slot\n${JSON.stringify(p.slots)}\n${p.extra}${used.length ? `\n## Soal yang sudah dipakai (jangan diulang)\n${used.join("\n")}` : ""}`, `quiz:${node}`)
	},
	"quiz-save"() {
		needPaged(`quiz:${pos[0]}`, `quiz-ctx ${pos[0]}`)
		const q = qload(pos[0]), p = q.pending
		if (!p) die("Tidak ada soal yang menunggu.")
		let out
		out = readJson()
		if (!Array.isArray(out?.items)) die('REJECT: JSON harus berbentuk {"lesson_issue": "...", "items": [ ... ]} dengan satu butir per slot. Jangan membaca kode plugin; perbaiki dari pesan ini.')
		const errs = validateItems(out.items, p.slots, p.round === 1 && q.kind === "quiz" ? p.concepts ?? [] : [])
		for (const [i, it] of (out.items ?? []).entries()) {
			if (it?.options?.length > 4) errs.push(`soal ${i + 1}: maksimal 4 opsi`)
			// Log di file sesi harus LaTeX: tangkap notasi ASCII di sini supaya penulis soal yang memperbaikinya, bukan tutor lewat Edit.
			const fields = [it?.question, it?.explanation, it?.model_answer, ...(it?.rubric ?? []), ...(it?.options ?? []).map((o) => o?.label)]
			const bad = fields.filter(asciiMath)
			if (bad.length) errs.push(`soal ${i + 1}: notasi matematika harus LaTeX dalam $...$ (kode di backtick), mis. "${String(bad[0]).slice(0, 60)}"`)
			const shown = (it?.options ?? []).map((o) => view(o?.label))
			if (new Set(shown).size !== shown.length) errs.push(`soal ${i + 1}: dua label opsi menjadi sama setelah diubah ke ASCII`)
			if (fields.some((f) => UNICODE_MATH.test(String(f ?? "")))) errs.push(`soal ${i + 1}: simbol matematika Unicode; tulis dalam LaTeX $...$`)
		}
		// Core (dibagi dengan pi) menolak semua non-ASCII; itu memblokir bahasa beraksara non-Latin. Yang dijaga hanya simbol matematika Unicode di atas.
		errs.splice(0, errs.length, ...errs.filter((e) => !/karakter non-ASCII/.test(e)))
		if (errs.length) die("REJECT:\n- " + errs.join("\n- ") + "\nPerbaiki semuanya lalu kirim ulang.")
		for (const it of out.items) {
			if (!isTyped(it)) it.options = shuffle(it.options)
			q.items.push({ n: q.items.length + 1, round: p.round, it, ans: null })
		}
		q.issue = q.issue || out.lesson_issue || ""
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
		const node = pos[0], q = qload(node), given = JSON.parse(stdin()), out = []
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
			out.push(`Q${n}: ${ok ? "BENAR" : dontKnow ? "TIDAK TAHU" : "SALAH"}${part ? ` (skor ${Math.round(part.score * 100)}%)` : ""}. Kunci (${key}). ${view(it.explanation)}`)
		}
		state.quizOpen = false; saveState()
		qsave(q)
		say(out.join("\n") + `\nSampaikan hasil + penjelasan singkat, lalu kerjakan langkah berikutnya.` + then(node))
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
		sayPaged(`${GRADE_CC}\n\nBeberapa soal sekaligus. Untuk isian, nilai jawaban singkatnya terhadap rubrik (variasi penulisan yang sah dihitung benar). Keluaran HANYA JSON {"results": [ {"n": <nomor soal>, "pass": true|false, "criteria": [...], "feedback": "..."} ]} dengan satu entri per soal di bawah, nomor persis sama.\n\n## Materi\n${fokus(tanpaKuis(nodeSection(read(path.join(A, "sessions", q.file)), q.node)), todo[0].round > 1 ? todo.map((x) => x.it.concept) : null)}\n\n## Soal yang dinilai\n${body}`, `typed:${pos[0]}`)
	},
	"typed-save"() {
		needPaged(`typed:${pos[0]}`, `typed-ctx ${pos[0]}`)
		const q = qload(pos[0]), g = readJson(), rs = Array.isArray(g) ? g : g.results
		if (!Array.isArray(rs) || !rs.length) die("REJECT: JSON harus berisi results[] satu entri per soal.")
		const todo = q.items.filter((x) => isTyped(x.it) && x.answerText && !x.ans)
		const missing = todo.filter((x) => !rs.some((r) => +r.n === x.n)).map((x) => x.n)
		if (missing.length) die(`REJECT: soal ${missing.join(", ")} belum dinilai. Kirim ulang results[] lengkap.`)
		gradeLatexGate(rs)
		const out = []
		for (const r of rs) {
			const i = todo.find((x) => x.n === +r.n)
			if (!i) { out.push(`Soal ${r.n}: diabaikan (tidak menunggu penilaian)`); continue }
			const sc = scoreEssay(r.criteria)
			i.ans = { ok: sc.pass, score: sc.score, answer: i.answerText, criteria: r.criteria, feedback: r.feedback }
			out.push(`${i.it.type === "cloze" ? "Isian" : "Esai"} ${i.n}: ${sc.pass ? "LULUS" : "BELUM LULUS"} (skor ${Math.round(sc.score * 100)}%)\n${(r.criteria ?? []).map((c) => `${c.met ? "[v]" : "[ ]"} ${c.core ? "[inti] " : ""}${c.criterion}`).join("\n")}\n${r.feedback ?? ""}`)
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
		i.ans = { ok: sc.pass, score: sc.score, answer: i.answerText, criteria: g.criteria, feedback: g.feedback }
		qsave(q)
		let txt = `Esai ${i.n}: ${sc.pass ? "LULUS" : "BELUM LULUS"} (skor ${Math.round(sc.score * 100)}%)\n${(g.criteria ?? []).map((c) => `${c.met ? "[v]" : "[ ]"} ${c.core ? "[inti] " : ""}${c.criterion}`).join("\n")}\n${g.feedback ?? ""}`
		txt = view(txt)
		say((ASCII_CHAT && !isAscii(txt) ? txt.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, "?") : txt) + then(pos[0]))
	},
}

if (!CMDS[cmd]) die(`Perintah: ${Object.keys(CMDS).join(" | ")}`)
try { CMDS[cmd]() } catch (e) { die(`Gagal: ${e?.message ?? e}`) }
