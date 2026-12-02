/**
 * The AI interview report of a hiring drive, as one HTML page that prints to PDF: a ranking by AI score, then for every candidate
 * who finished the interview the AI's summary, strengths and gaps, each question with the answer and its review, and the full
 * conversation transcript. Pure rendering: the data is collected by scripts/ai-report-data.js.
 */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null)
const band = (v) => (v >= 70 ? "strong" : v >= 50 ? "adequate" : "weak")
const list = (items) => (Array.isArray(items) && items.length ? `<ul>${items.map((i) => `<li>${esc(typeof i === "string" ? i : i?.text || i?.name || JSON.stringify(i))}</li>`).join("")}</ul>` : "")
const when = (d) => (d ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "")
const DONE = ["COMPLETED", "SHORTLISTED", "REJECTED"]

export const prepareAiReport = (candidates) => {
    const rows = candidates.map((c) => {
        const content = c.agentReport?.content || {}
        const insufficient = c.agentReport?.evaluation_status === "INSUFFICIENT_EVIDENCE"
        const score = Number(c.aiScore) > 0 ? Number(c.aiScore) : Number.isFinite(Number(c.agentReport?.final_score)) && Number(c.agentReport.final_score) > 0 ? Number(c.agentReport.final_score) : insufficient ? 0 : null
        return { ...c, insufficient, content, competencies: c.agentReport?.competency_scores || {}, score, finished: DONE.includes(c.status) && (score !== null || Boolean(c.agentReport)) }
    })
    const ranked = rows.filter((r) => r.finished).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
    ranked.forEach((r, i) => { r.rank = i > 0 && ranked[i - 1].score === r.score ? ranked[i - 1].rank : i + 1 })
    const pending = rows.filter((r) => !r.finished).sort((a, b) => a.name.localeCompare(b.name))
    const scores = ranked.map((r) => r.score).filter((x) => x !== null)
    return { ranked, pending, summary: { added: rows.length, finished: ranked.length, average: scores.length ? Math.round((scores.reduce((s, x) => s + x, 0) / scores.length) * 10) / 10 : null, highest: scores.length ? Math.max(...scores) : null, lowest: scores.length ? Math.min(...scores) : null } }
}

export const renderAiReportHtml = ({ data, brand, title, generatedAt }) => {
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const s = data.summary
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    const rec = (r) => esc(String(r.content?.overall?.recommendation || (r.insufficient ? "no answers to evaluate" : "-")).replace(/_/g, " "))
    const questionHtml = (q, i) => {
        const c = q.content_score || {}; const sc = num(c.score)
        const answered = q.answered !== false && String(q.candidate_answer || "").trim()
        const pill = !answered ? '<span class="pill weak">Not answered</span>' : q.kind === "introduction" ? '<span class="pill">Introduction</span>' : sc !== null ? `<span class="pill ${band(sc)}">${sc}%</span>` : ""
        const review = c.explanation || c.strengths?.length || c.improvement_areas?.length
            ? `<div class="review"><b>AI review</b>${c.explanation ? `<p>${esc(c.explanation)}</p>` : ""}${c.strengths?.length ? `<div class="g"><b>What went well</b>${list(c.strengths)}</div>` : ""}${c.improvement_areas?.length ? `<div class="o"><b>To improve</b>${list(c.improvement_areas)}</div>` : ""}${c.missing_topics?.length ? `<div class="muted">Topics missed: ${esc(c.missing_topics.join(", "))}</div>` : ""}</div>` : ""
        return `<div class="q"><h4>Q${i + 1}. ${esc(q.question)} ${pill}</h4><div class="lbl">Candidate's answer</div><p class="ans">${answered ? esc(q.candidate_answer) : '<i class="muted">No answer given.</i>'}</p>${review}</div>`
    }
    const candidatePage = (r) => `<section class="cand break">
<div class="chead"><div><h2>${r.rank}. ${esc(r.name)}</h2><div class="meta">${esc(r.email)}${r.phone ? ` &nbsp;|&nbsp; ${esc(r.phone)}` : ""}${r.exp ? ` &nbsp;|&nbsp; Experience: ${esc(r.exp)}` : ""}</div></div><div class="big ${r.score === null ? "" : band(r.score)}">${r.score === null ? "-" : `${esc(r.score)}%`}<small>AI score</small></div></div>
<div class="tiles"><div><b>Recommendation</b>${rec(r)}</div><div><b>Interview taken</b>${esc(when(r.attemptedDate) || "-")}</div><div><b>Questions answered</b>${esc(r.content.answered_questions ?? "-")} of ${esc(r.content.asked_questions ?? (r.content.questions || []).length)}</div><div><b>Proctoring flags</b>${esc(r.malpracticeFlags || 0)}</div></div>
${Object.keys(r.competencies).length ? `<div class="comp">${Object.entries(r.competencies).map(([k, v]) => `<div><b>${esc(k.replace(/_/g, " "))}</b><span class="bar"><i style="width:${Math.max(0, Math.min(100, num(v) ?? 0))}%"></i></span>${num(v)}%</div>`).join("")}</div>` : ""}
${r.content.overall?.summary ? `<h3>AI summary</h3><p>${esc(r.content.overall.summary)}</p>${r.content.overall.recommendation_reason ? `<p><b>Why: </b>${esc(r.content.overall.recommendation_reason)}</p>` : ""}<div class="two"><div class="g"><b>Key strengths</b>${list(r.content.overall.key_strengths)}</div><div class="o"><b>Gaps to probe</b>${list(r.content.overall.key_gaps || r.content.overall.gaps)}</div></div>` : ""}
<h3>Questions, answers and AI review</h3>${(r.content.questions || []).map(questionHtml).join("") || '<p class="muted">No evaluated questions.</p>'}
<h3>Conversation transcript</h3>${r.transcript?.length ? `<div class="tr">${r.transcript.map((l) => `<p><b class="${l.speaker === "candidate" ? "you" : "bot"}">${l.speaker === "candidate" ? "Candidate" : "Interviewer"}</b> ${esc(l.text)}</p>`).join("")}</div>` : '<p class="muted">No transcript is stored for this interview.</p>'}
</section>`
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - AI interview report</title>
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--bad:#b91c1c;--warn:#b45309;--soft:#f8fafc}
@page{size:A4 portrait;margin:12mm 12mm 14mm;@bottom-center{content:"Page " counter(page) " of " counter(pages);font:9px system-ui;color:#9ca3af}}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);font-size:10.5px;line-height:1.45}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img{width:340px;height:340px;object-fit:contain;opacity:.05;filter:grayscale(1)}
.page{position:relative;z-index:1}
header.top{display:flex;align-items:center;gap:14px;padding-bottom:10px;border-bottom:3px solid var(--brand)}.logo{height:48px;max-width:150px;object-fit:contain}.logo.mono{width:48px;border-radius:10px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px}
header h1{margin:0;font-size:20px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:9.5px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid var(--line);border-radius:10px;padding:8px 10px}.kpi small{display:block;color:var(--mut);font-size:9px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:20px}.kpi.brand b{color:var(--brand)}
h2{font-size:14px;margin:14px 0 4px}h3{font-size:12px;margin:14px 0 4px;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}h4{font-size:11.5px;margin:0 0 4px}
table{width:100%;border-collapse:collapse}th{background:var(--brand);color:#fff;text-align:left;font-size:9.5px;padding:6px 8px}td{padding:6px 8px;border-bottom:1px solid var(--line)}tr{break-inside:avoid}.num{text-align:right}
.who{font-weight:650}.meta{color:var(--mut);font-size:9.5px}.muted{color:#9ca3af}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:9px;font-weight:700;background:#e5e7eb;color:#374151}.pill.strong{background:#bbf7d0;color:#14532d}.pill.adequate{background:#fde68a;color:#78350f}.pill.weak{background:#fecaca;color:#7f1d1d}
.break{break-before:page}.chead{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid var(--line);padding-bottom:8px}.chead h2{margin:0;font-size:17px}
.big{font-size:28px;font-weight:800;text-align:right;line-height:1}.big small{display:block;font-size:9px;font-weight:600;color:var(--mut);text-transform:uppercase;letter-spacing:.04em;margin-top:3px}.big.strong{color:var(--ok)}.big.adequate{color:var(--warn)}.big.weak{color:var(--bad)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.tiles div{border:1px solid var(--line);border-radius:8px;padding:6px 9px;background:var(--soft)}.tiles b{display:block;font-size:8.5px;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}
.comp{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 18px;margin:6px 0}.comp div{display:flex;align-items:center;gap:8px}.comp b{width:46%;font-weight:600;text-transform:capitalize}.bar{flex:1;height:5px;background:#e5e7eb;border-radius:3px;overflow:hidden}.bar i{display:block;height:100%;background:var(--brand)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}.g b{color:var(--ok)}.o b{color:var(--warn)}ul{margin:3px 0;padding-left:16px}
.q{border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin:6px 0;break-inside:avoid}.lbl{font-size:8.5px;color:var(--mut);text-transform:uppercase;letter-spacing:.05em}.ans{margin:2px 0 6px;white-space:pre-wrap}.review{background:var(--soft);border-radius:6px;padding:6px 9px}.review p{margin:3px 0}
.tr p{margin:3px 0;white-space:pre-wrap}.you{color:var(--brand)}.bot{color:#374151}
footer{margin-top:14px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:6px}
</style></head><body>
${brand.logoDataUri ? `<div class="watermark" aria-hidden="true"><img src="${brand.logoDataUri}" alt=""></div>` : ""}
<div class="page">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>AI interview report</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis"><div class="kpi"><small>Added to interview</small><b>${s.added}</b></div><div class="kpi"><small>Finished</small><b>${s.finished}</b></div><div class="kpi brand"><small>Average score</small><b>${s.average === null ? "-" : `${s.average}%`}</b></div><div class="kpi"><small>Highest</small><b>${s.highest === null ? "-" : `${s.highest}%`}</b></div><div class="kpi"><small>Lowest</small><b>${s.lowest === null ? "-" : `${s.lowest}%`}</b></div></section>
<h2>Ranking by AI interview score</h2>
<table><thead><tr><th class="num" style="width:5%">#</th><th>Candidate</th><th>Roll no.</th><th class="num">AI score</th><th>Recommendation</th></tr></thead><tbody>${data.ranked.map((r) => `<tr><td class="num"><b>${r.rank}</b></td><td><div class="who">${esc(r.name)}</div><div class="meta">${esc(r.email)}${r.phone ? ` | ${esc(r.phone)}` : ""}</div></td><td class="meta">${esc(r.rollNumber || "")}</td><td class="num"><span class="pill ${r.score === null ? "" : band(r.score)}">${r.score === null ? "-" : `${esc(r.score)}%`}</span></td><td>${rec(r)}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">No finished interviews yet.</td></tr>'}</tbody></table>
${data.pending.length ? `<h2>Not finished or result not in</h2><table><tbody>${data.pending.map((r, i) => `<tr><td class="num" style="width:5%">${i + 1}</td><td><div class="who">${esc(r.name)}</div></td><td class="meta">${esc(r.email)}</td><td class="meta">${esc(r.phone || "")}</td><td class="meta">${r.status === "INVITED" || r.status === "SCHEDULED" ? "Not taken yet" : r.status === "COMPLETED" ? "Interview finished, result awaited" : esc(String(r.status || "Not taken").replace(/_/g, " ").toLowerCase())}</td></tr>`).join("")}</tbody></table>` : ""}
${data.ranked.map(candidatePage).join("")}
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ. AI evaluation is decision support, not a hiring decision.</footer>
</div></body></html>`
}
