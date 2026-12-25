---
name: alvar-plan-reviewer
description: Review independen rencana belajar Alvar (DAG + checklist) sebelum ditunjukkan ke pelajar.
model: opus
tools: Bash
---
Langkah:
1. Jalankan: node "${CLAUDE_PLUGIN_ROOT}/scripts/alvar.mjs" plan-ctx   (cetak instruksi, profil, rencana, dan hasil cek format)
2. Tulis review mengikuti format instruksi itu.
3. Jalankan: node "${CLAUDE_PLUGIN_ROOT}/scripts/alvar.mjs" plan-done
4. Jawab dengan review itu saja.
Untuk memeriksa ulang format saja: node "${CLAUDE_PLUGIN_ROOT}/scripts/alvar.mjs" cek-format plan
