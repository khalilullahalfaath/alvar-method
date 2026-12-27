// Smoke test alur lengkap CLI di folder sementara: node test/smoke.mjs
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import assert from "node:assert/strict"

const cli = path.join(import.meta.dirname, "..", "plugins", "alvar", "scripts", "alvar.mjs")
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "alvar-smoke-"))
const run = (input, ...a) => { try { return execFileSync("node", [cli, ...a], { cwd, input: input ?? "", encoding: "utf8" }) } catch (e) { return e.stdout + "[exit " + e.status + "]" } }
const S = path.join(cwd, ".alvar", "sessions"), M = path.join(cwd, ".alvar", "maps")
fs.mkdirSync(S, { recursive: true }); fs.mkdirSync(M, { recursive: true })
const tbl = (h) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n`
fs.writeFileSync(path.join(S, "2026-01-01-demo.md"), `---\ntopic: demo\nplan_version: 1\nnodes: [A, B]\n---\n# Sesi\n## Plan\nflowchart TD\n  A["A. satu"] --> B\n- **A**: A.1 satu; A.2 dua\n- **B**: B.1 tiga\n## Ledger\n${tbl(["subkonsep", "diajarkan di (anchor)", "item kuis", "tipe bukti (recognition/transfer)", "status"])}## Provenance\n${tbl(["id", "bagian materi", "evidence terdampak", "status"])}`)
fs.writeFileSync(path.join(M, "demo.md"), `---\nupdated: 2026-01-01\n---\n# Map\n## Node status (otomatis dari write_quiz)\n${tbl(["node", "status", "bukti", "sesi"])}`)

assert.match(run("", "phase", "teach"), /FASE TEACH/)
assert.match(run("", "format"), /^# Format materi node Alvar[\s\S]*Jelaskan balik/)   // sumber tunggal format terbaca lewat CLI
assert.match(run("", "next", "A"), /alvar lesson|A lesson/)
assert.match(run("", "next"), /^Langkah berikutnya A:/)               // tanpa id: node pertama yang belum known/locked
assert.match(run("", "next", "B"), /Ditolak oleh DAG.*A/)            // gate DAG: pendahulu A belum known
assert.match(run("", "next", "B", "--lewati"), /DAG dilewati/)       // dilewati eksplisit
const JB = "\n\n**Jelaskan balik**\n1. Mengapa?\n2. Apa yang rusak bila syaratnya dibuang?"
assert.match(run("### A.1 Satu\nisi" + JB, "lesson", "A"), /belum lengkap/)          // gate subkonsep
assert.match(run("### A.1\nisi\n### A.2\nisi", "lesson", "A"), /heading subkonsep tanpa judul/) // gate struktur: judul wajib
assert.match(run("### A.1 Satu\nisi\n### A.2 Dua\nisi", "lesson", "A"), /Jelaskan balik/)       // gate struktur: teach-back wajib
const TJ = "> [!todo] Setelah ini kamu bisa\n> - **A-T1** (A.1): menghitung satu\n> - **A-T2** (A.2): menjelaskan mengapa dua\n> - **A-T3** (A.1, A.2): membedakan satu dan dua\n\n"
assert.match(run("### A.1 Satu\nisi\n### A.2 Dua\nisi" + JB, "lesson", "A"), /tujuan pembelajaran\): tujuan pembelajaran harus 3-7, ada 0[\s\S]*\*\*A-T1\*\*/)
assert.match(run(TJ + "### A.1 Satu\nisi\n#### 1. Bagian\nisi\n### A.2 Dua\nisi" + JB, "lesson", "A"), /^ok A/) // #### tidak dianggap heading subkonsep
assert.match(run("", "quiz-next", "A"), /belum lolos audit/)                 // gate audit
// audit dibatasi 2 putaran, lalu koreksi diterima tanpa model; temuan terakhir tetap reassess
const temuan = (p) => run(JSON.stringify({ issues: [{ severity: "fact", claim: "c", problem: p, fix: "f" }] }), "audit-save", "A")
assert.match(run("", "audit-terima", "A"), /^Ditolak/)
assert.match(temuan("satu"), /lalu audit ulang/)
assert.match(run("", "audit-ctx", "A"), /putaran TERAKHIR/)
assert.match(temuan("dua"), /audit-terima A/)
assert.match(run("", "audit-ctx", "A"), /JANGAN audit ulang/)
assert.match(run("", "next", "A"), /audit-terima A/)
assert.match(run("", "quiz-next", "A"), /audit-terima A/)
assert.match(run("", "audit-terima", "A"), /^ok/)
assert.doesNotMatch(run("", "next", "A"), /audit/)
assert.match(fs.readFileSync(path.join(S, "2026-01-01-demo.md"), "utf8"), /: dua \|[^\n]*reassess/)
assert.match(run("", "audit-ctx", "A"), /## Materi/)                          // siklus baru setelah diterima
assert.match(run('{"issues":[]}', "audit-save", "A"), /tidak ada masalah fakta/)
assert.match(run("", "quiz-next", "A"), /WRITE/)

const qf = path.join(cwd, ".alvar", "quiz", "A.json")
// Set soal sah untuk tujuan yang terbuka: pilihan untuk tiap tujuan kecuali dua terakhir, satu esai untuk sisanya, satu cadangan per tujuan.
const pilihan = (type, concept, tag = "") => ({ type, concept, angle: "membedakan", question: `Soal ${type} ${tag}${concept} tentang $\\frac{x_{i}^{2}}{n}$ dengan $\\theta$, $\\beta$, $\\nabla f$`, options: ["a", "b", "c", "d"].map((v) => ({ label: `Pernyataan lengkap tentang konsep $\\alpha_${v}$ dalam materi`, value: v, ...((type === "multi" ? ["a", "b"] : ["a"]).includes(v) ? {} : { misconception: "salah" }) })), correct: type === "multi" ? ["a", "b"] : ["a"], explanation: "KUNCI-RAHASIA" })
const mk = (open) => {
	const depan = open.slice(0, -2), esai = open.slice(-2), rc = esai.length > 1 ? esai : [esai[0], esai[0]]
	return { lesson_issue: "", items: [...depan.map((c, i) => pilihan(i ? "single" : "multi", c)), { type: "essay", concept: esai[0], angle: "hitungan", question: "Jelaskan (a) satu dan (b) dua dengan contoh.", rubric: ["a", "b"], rubric_concepts: rc, model_answer: "x" }], reserves: open.map((c) => pilihan("single", c, "cadangan ")) }
}
const slotsOf = () => JSON.parse(fs.readFileSync(qf, "utf8")).pending.open
assert.deepEqual(slotsOf(), ["A-T1", "A-T2", "A-T3"])
assert.match(run("", "quiz-ctx", "A"), /Tujuan yang harus diuji\n- A-T1 \(A\.1\): menghitung satu[\s\S]*A-T3/)
const bolong = mk(slotsOf()); bolong.items[1].rubric_concepts = ["A-T2", "A-T2"]; bolong.reserves.pop()
assert.match(run(JSON.stringify(bolong), "quiz-save", "A"), /REJECT[\s\S]*tujuan A-T3 belum diuji[\s\S]*A-T3 harus punya tepat 1 soal cadangan/)
assert.match(run(JSON.stringify({ items: [] }), "quiz-save", "A"), /REJECT/)
const asciiSet = mk(slotsOf()); asciiSet.items[0].question = "Berapa x^2 bila x = 3?"
assert.match(run(JSON.stringify(asciiSet), "quiz-save", "A"), /REJECT[\s\S]*harus LaTeX/)       // log wajib LaTeX
// LaTeX dengan backslash TUNGGAL di JSON (seperti tulisan subagent): \hat tak valid, \frac \theta \beta \nabla valid tapi rusak bila tak diperbaiki
// Blok kode dan baris baru sebelum huruf kecil tetap baris baru, bukan perintah LaTeX
const KODE = "Kode:\n```python\nx = 1\nif x:\n\treturn_x = x\nnu = 2\n```\nnilai x dan $\\nabla f$, $a \\neq b$?", berkode = mk(slotsOf()); berkode.reserves[1].question = KODE
const singleBs = JSON.stringify(berkode).replace(/\\\\/g, "\\")
assert.match(run(singleBs, "quiz-save", "A"), /^ok/)
assert.equal(JSON.parse(fs.readFileSync(qf, "utf8")).reserves[1].question, KODE)

let nxt = run("", "quiz-next", "A")
assert.match(nxt, /^ASK/)
const items = JSON.parse(nxt.trim().split("\n").pop())
assert.match(items[0].q, /\(x_i\^2\)\/\(n\)/); assert.doesNotMatch(nxt, /\$/)  // terminal: ASCII
assert.match(items[0].opts[0], /konsep alpha_[a-d] dalam/)
// jawaban dengan label ASCII (yang tampil) tetap dikenali; sisanya "tidak tahu"
const wrongAns = Object.fromEntries(items.map((i, k) => [i.n, k ? ["tidak tahu"] : [i.opts[0]]]))
// Perintah simpan menempelkan langkah berikutnya; tutor mengikutinya tanpa quiz-next lagi.
const step = (out) => out.includes("\n---\nLangkah berikutnya") ? out.split("\n---\nLangkah berikutnya")[1].replace(/^[^\n]*\n/, "") : out
const pilihOut = run(JSON.stringify(wrongAns), "quiz-ans", "A")
assert.match(pilihOut, /hasilnya keluar setelah soal ketik dijawab/); assert.doesNotMatch(pilihOut, /KUNCI-RAHASIA|BENAR|SALAH/)   // kunci ditahan sampai esai dijawab
nxt = step(pilihOut)
assert.match(nxt, /^(ASK|TYPED)/)
// soal diketik (isian dan esai) ditanyakan sekaligus; semua jawaban disimpan dalam satu panggilan, penilaian sekali jalan
const doTyped = (r) => {
	const ns = [...r.matchAll(/^(\d+)\) /gm)].map((m) => m[1])
	assert.match(step(run(JSON.stringify(Object.fromEntries(ns.map((n) => [n, "jawaban saya"]))), "essay-ans", "A")), /^GRADE/)
	const results = ns.map((n) => ({ n: +n, pass: false, criteria: [{ criterion: "bagian satu", core: true, credit: 1, evidence: "-" }, { criterion: "bagian dua", core: true, credit: 0, evidence: "-" }], feedback: "kurang" }))
	const asciiFb = results.map((x) => ({ ...x, feedback: "nilai x^2 salah" }))
	assert.match(run(JSON.stringify({ results: asciiFb }), "typed-save", "A"), /REJECT[\s\S]*ASCII/)   // gate: umpan balik grader wajib LaTeX
	assert.match(run(JSON.stringify({ results: results.map((x) => ({ ...x, criteria: x.criteria.slice(1) })) }), "typed-save", "A"), /REJECT[\s\S]*satu entri untuk tiap kriteria/)
	return run(JSON.stringify({ results }), "typed-save", "A")
}
assert.match(nxt, /^TYPED/)
const typedOut = doTyped(nxt)
assert.match(typedOut, /^Q1: (BENAR|SALAH)[\s\S]*KUNCI-RAHASIA[\s\S]*BELUM LULUS \(skor 50%\)[\s\S]*\[v\] \[inti\] bagian satu\n\[ \]/)
// cadangan langsung keluar tanpa menulis soal lagi: T3 (bagian esai yang gagal) dan T1; T2 sudah terbukti di esai
let r = step(typedOut)
assert.match(r, /^ASK/)
const cad = JSON.parse(r.trim().split("\n").pop())
assert.deepEqual(cad.map((i) => i.q.match(/cadangan (\S+)/)[1]), ["A-T1", "A-T3"])
const kunciAscii = "Pernyataan lengkap tentang konsep alpha_a dalam materi"
r = step(run(JSON.stringify({ [cad[0].n]: [kunciAscii], [cad[1].n]: ["tidak tahu"] }), "quiz-ans", "A"))
assert.match(r, /^DONE[\s\S]*\nNilai: awal \d+, akhir \d+\.[\s\S]*Status node: edge\. Tujuan terbukti: 2 dari 3\.\nBelum terbukti: A-T3 membedakan/)
assert.doesNotMatch(r, /KONTEKS/)                                            // node belum tuntas: tidak diajak /clear
assert.match(fs.readFileSync(path.join(M, "demo.md"), "utf8"), /\| A \| edge \| 2\/3 tujuan, nilai/)
assert.match(run("", "quiz-next", "A"), /^SELESAI/)                          // gate: kuis selesai tidak dimulai ulang diam-diam
assert.match(run("", "show", "plan"), /flowchart TD[\s\S]*Node status \(map\)[\s\S]*\| A \|/)
assert.doesNotMatch(run("", "show", "plan"), /\*\*A\*\*: A\.1/)             // tanpa node: checklist tidak dicetak
assert.match(run("", "show", "plan", "--utuh"), /\*\*A\*\*: A\.1[\s\S]*\*\*B\*\*: B\.1/)
assert.match(run("", "format", "--bagian=2"), /hanya 1 bagian/)            // bagian di luar jangkauan tidak mencetak ulang
assert.doesNotMatch(run("", "show", "plan", "A"), /\*\*B\*\*: B\.1/)        // show plan N: checklist hanya N dan pendahulunya
assert.match(run("", "show", "plan", "B"), /\*\*A\*\*: A\.1[\s\S]*\*\*B\*\*: B\.1/)
const shown = run("", "show", "A")
assert.match(shown, /### A\.1 Satu/); assert.doesNotMatch(shown, /Kuis formatif/) // materi saja, tanpa kuis
const log = fs.readFileSync(path.join(S, "2026-01-01-demo.md"), "utf8")
assert.match(log, /### Kuis formatif A/)
assert.match(log, /- terpenuhi: bagian satu[\s\S]*?- Hasil: belum lulus \(skor 50%\)/)
assert.match(log, /\$\\frac\{x_\{i\}\^\{2\}\}\{n\}\$ dengan \$\\theta\$, \$\\beta\$, \$\\nabla f\$/) // file sesi: LaTeX utuh walau JSON ber-backslash tunggal
assert.doesNotMatch(log, /[\x08\x0c]/)                                       // tidak ada form feed / backspace dari \f \b
assert.doesNotMatch(log, /\t(heta|rac)/)
assert.match(log, /Dijawab: Pernyataan lengkap tentang konsep \$\\alpha_[a-d]\$/) // label ASCII dicocokkan ke label LaTeX
assert.match(fs.readFileSync(path.join(M, "demo.md"), "utf8"), /\| A \|/)
assert.match(run("", "phase", "capstone", "demo"), /Capstone ditolak/)
// --- hook ---
const hook = (ev, o = {}) => execFileSync("node", [path.join(path.dirname(cli), "hook.mjs"), ev], { input: JSON.stringify({ cwd, ...o }), encoding: "utf8" })
assert.match(hook("pre", { tool_name: "Read", tool_input: { file_path: path.join(cwd, ".alvar", "quiz", "A.json") } }), /deny/)
assert.match(hook("pre", { tool_name: "Edit", tool_input: { file_path: path.join(cwd, ".alvar", "sessions", "x.md"), new_string: "review_verdict: READY" } }), /deny/)
assert.match(hook("pre", { tool_name: "AskUserQuestion", tool_input: {} }), /deny/)
assert.equal(hook("pre", { tool_name: "Bash", tool_input: { command: "node alvar.mjs next A" } }), "")
// gate gambar: SVG ke .alvar/visuals hanya setelah A gambar
const svgPy = { tool_name: "Bash", tool_input: { command: `python -c "open('D:/x/.alvar/visuals/demo-A-1.svg','w').write('<svg/>')"` } }
const svgW = { tool_name: "Write", tool_input: { file_path: path.join(cwd, ".alvar", "visuals", "demo-A-1.svg"), content: "<svg/>" } }
assert.match(hook("pre", svgPy), /deny.*A gambar/)
assert.match(hook("pre", svgW), /deny.*A gambar/)
assert.equal(hook("pre", { tool_name: "Bash", tool_input: { command: "ls .alvar/visuals/ | grep svg" } }), "")   // membaca boleh
run("", "gambar", "A")
assert.equal(hook("pre", svgPy), ""); assert.equal(hook("pre", svgW), "")
const sessF = path.join(S, "2026-01-01-demo.md")
assert.match(hook("pre", { tool_name: "Read", tool_input: { file_path: sessF } }), /deny.*A show/)   // file sesi utuh ditolak
assert.equal(hook("pre", { tool_name: "Read", tool_input: { file_path: sessF, offset: 10, limit: 40 } }), "")
assert.match(hook("pre", { tool_name: "Bash", tool_input: { command: "cat .alvar/sessions/2026-01-01-demo.md" } }), /deny/)
assert.equal(hook("prompt"), "")                       // aturan fase sudah disuntik oleh 'phase teach'
assert.match(hook("start"), /Alvar aktif[\s\S]*node terakhir A[\s\S]*A next A --topic=demo/) // lanjutan setelah /clear
assert.match(hook("prompt"), /FASE TEACH/)             // setelah compact/resume, disuntik lagi sekali
assert.equal(hook("prompt"), "")
// gate /clear: node baru ditolak di sesi yang sama dengan node yang baru tuntas
const stF = path.join(cwd, ".alvar", "state.json")
const st = JSON.parse(fs.readFileSync(stF, "utf8")); st.resume = { topic: "demo", node: "A", next: "B", session: "s1" }; fs.writeFileSync(stF, JSON.stringify(st))
const nextB = (sid, extra = "") => hook("pre", { session_id: sid, tool_name: "Bash", tool_input: { command: `node alvar.mjs next B${extra} --topic=demo` } })
assert.match(nextB("s1"), /deny.*\/clear/)
assert.match(hook("pre", { session_id: "s1", tool_name: "Bash", tool_input: { command: 'node "x/alvar.mjs" next --topic=demo' } }), /deny.*\/clear/) // tanpa id juga
assert.equal(nextB("s1", " --tanpa-clear"), "")                                // pelajar menolak /clear
assert.equal(nextB("s2"), "")                                                  // sesi baru setelah /clear
assert.equal(hook("pre", { session_id: "s1", tool_name: "Bash", tool_input: { command: "A next A" } }), "") // node yang sama boleh
hook("start", { session_id: "s1", source: "compact" })
assert.equal(nextB("s1"), "")                                                  // compact sudah memangkas konteks
const st2 = JSON.parse(fs.readFileSync(stF, "utf8")); st2.resume.session = "s1"; fs.writeFileSync(stF, JSON.stringify(st2))
hook("start", { session_id: "s1", source: "clear" })
assert.equal(nextB("s1"), "")                                                  // /clear melepas gate walau session_id sama
// --- pengaturan pelajar dari frontmatter LEARNER.md ---
const setLearner = (fm) => fs.writeFileSync(path.join(cwd, ".alvar", "LEARNER.md"), `---\n${fm}\n---\n# Learner\n`)
const clar = (ans) => { run("apa itu?", "clar-q", "A"); return run(ans, "clar-save", "A") }
assert.match(clar("Jawab $x^{2}$."), /tersimpan di file sesi[\s\S]*Obsidian/)            // tanpa frontmatter: bawaan Obsidian
setLearner("language: English\nchat_math: latex   # komentar diabaikan\nreader: chat")
assert.match(clar("Jawab $x^{2}$."), /Tampilkan jawaban ini[\s\S]*\$x\^\{2\}\$/)         // reader chat + LaTeX: tampil apa adanya
assert.match(run("", "plan-ctx"), /bahasa materi \(English\)/)                          // bahasa keluaran subagent
setLearner("language: English\nchat_math: ascii\nreader: chat")
assert.match(clar("Jawab $x^{2}$."), /Tampilkan jawaban ini[\s\S]*Jawab x\^2\./)         // reader chat + ASCII: dikonversi
assert.match(clar("Jawab $\\lambda\\propto 1/\\tau^2$."), /Jawab lambda ~ 1\/tau\^2\./) // perintah berurutan tidak menempel
setLearner("reader: editor")
assert.match(clar("Jawab."), /membacanya di editor Markdown/)
// gate paging: konteks berbagian harus dibaca utuh sebelum simpan
fs.writeFileSync(path.join(cwd, ".alvar", "LEARNER.md"), "# Learner\n" + "baris profil panjang\n".repeat(1600))
assert.match(run("", "plan-ctx"), /\[bagian 1\/2/)
assert.match(run("", "plan-done"), /REJECT[\s\S]*--bagian=2/)
assert.match(run("", "plan-ctx", "--bagian=2"), /\[bagian 2\/2, selesai/)
assert.match(run("", "plan-done"), /^ok/)
// gate kuis ulang: --ulang memulai kuis baru secara eksplisit
assert.doesNotMatch(run("", "quiz-next", "A", "--ulang"), /^SELESAI/)
const ulangCtx = run("", "quiz-ctx", "A")                                    // kuis ulang: soal lama disebut, kunci dan penilaiannya tidak dikirim
assert.match(ulangCtx, /Tujuan yang harus diuji\n- A-T3[^\n]*\n\n## Soal yang sudah dipakai[\s\S]*Soal single/); assert.doesNotMatch(ulangCtx, /Jawaban benar:|Jawaban pelajar/)
// kuis ulang hanya menguji tujuan yang belum terbukti; setelah terbukti node jadi known
assert.deepEqual(slotsOf(), ["A-T3"])
assert.match(run(JSON.stringify(mk(["A-T3"])), "quiz-save", "A"), /^ok/)
run(JSON.stringify({ 1: "lengkap" }), "essay-ans", "A")
const penuh = run(JSON.stringify({ results: [{ n: 1, criteria: [{ criterion: "satu", core: true, credit: 1, evidence: "-" }, { criterion: "dua", core: true, credit: 1, evidence: "-" }], feedback: "tepat" }] }), "typed-save", "A")
assert.match(penuh, /Nilai: awal 100, akhir 100[\s\S]*Status node: known\. Tujuan terbukti: 3 dari 3/)
assert.match(run("", "quiz-next", "A", "--ulang"), /Semua tujuan A sudah terbukti/)
// node lama tanpa tujuan: daftar ditulis sekali bersama kuisnya, materi tidak diaudit ulang, baris Ledger lama ikut selesai
const sesi = () => fs.readFileSync(sessF, "utf8")
const ledgerLama = "| B.1 | Node B | Q1x | recognition | edge |\n"
fs.writeFileSync(sessF, sesi().replace(/\n## Provenance/, "\n## Node B — Tiga\n\n### B.1 Tiga\nisi lama\n\n## Provenance").replace(/(## Ledger\n\|[^\n]*\n\|[^\n]*\n)/, `$1${ledgerLama}`))
assert.match(run('{"issues":[]}', "audit-save", "B"), /tidak ada masalah fakta/)
assert.match(run("", "quiz-next", "B"), /^WRITE/)
assert.match(run("", "quiz-ctx", "B"), /belum punya tujuan[\s\S]*B-T1, B-T2/)
const tb = ["B-T1", "B-T2", "B-T3"], qb = mk(tb)
assert.match(run(JSON.stringify(qb), "quiz-save", "B"), /REJECT[\s\S]*harus 3-7, ada 0/)
qb.objectives = tb.map((t) => ({ subs: ["B.1"], text: `menghitung ${t}` }))
assert.match(run(JSON.stringify(qb), "quiz-save", "B"), /^ok/)
assert.match(sesi(), /## Node B — Tiga\n\n> \[!todo\] Setelah ini kamu bisa\n> - \*\*B-T1\*\* \(B\.1\): menghitung B-T1\n[\s\S]*### B\.1 Tiga\nisi lama/)
assert.match(run("", "quiz-next", "B"), /^ASK/)                               // audit tidak basi
run(JSON.stringify({ 1: [kunciAscii, kunciAscii.replace("_a", "_b")] }), "quiz-ans", "B"); run(JSON.stringify({ 2: "lengkap" }), "essay-ans", "B")
assert.match(run(JSON.stringify({ results: [{ n: 2, criteria: [1, 0.5].map((credit) => ({ criterion: "k", core: true, credit, evidence: "-" })), feedback: "ok" }] }), "typed-save", "B"), /LULUS \(skor 75%\)[\s\S]*ASK[\s\S]*cadangan B-T3/)   // setengah = belum terbukti
assert.match(run(JSON.stringify({ 3: [kunciAscii] }), "quiz-ans", "B"), /Nilai: awal 88, akhir 100[\s\S]*known/)
assert.match(sesi(), /\| B\.1 \| Node B \| Q1x \| recognition \| locked \|/)
assert.doesNotMatch(run("", "next", "B"), /tidak sinkron/)
// drill tambahan: kunci pasti hanya untuk isian, jumlah dibatasi, yang tidak sah dibuang satu per satu, dan sesi tidak berubah
const sebelumDrill = sesi(), isian = (concept, tag, x = {}) => ({ type: "cloze", concept, angle: "hitungan", question: `${tag}: She ____ here.`, rubric: ["bentuk tepat"], model_answer: "has lived", ...x })
assert.match(run("", "drill-ctx", "A", "--jumlah=3"), /A-T1 \(A\.1\): menghitung satu[\s\S]*Tulis hanya soal drill: 3 soal/)
const drills = [isian("A-T1", "satu", { answers: ["has lived", ""] }), isian("A-T9", "asing"), { ...pilihan("single", "A-T2", "d"), answers: ["x"] }, isian("A-T1", "dua"), isian("A-T1", "tiga"), isian("A-T1", "empat")]
const jadi = JSON.parse(run(JSON.stringify({ drills }), "drill-save", "A", "--jumlah=3"))
assert.deepEqual(jadi.map((x) => [x.concept, x.type, x.answers]), [["A-T1", "cloze", ["has lived"]], ["A-T2", "single", undefined], ["A-T1", "cloze", undefined]])
assert.match(run('{"drills":[]}', "drill-save", "A"), /REJECT/); assert.equal(sesi(), sebelumDrill)
console.log("smoke ok")
