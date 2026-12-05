/**
 * The combined report of a hiring drive: ranking and analysis of the online test (video included) and the AI interview together,
 * then for every candidate their test answers and their AI interview answers with the AI's review. One HTML page that prints to PDF.
 * The scoring rules are those of utils/driveReport.js and are printed on the report.
 */
import { computeReport } from "./driveReport.js"

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
const r1 = (n) => Math.round(n * 10) / 10
const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? "-" : Number.isInteger(n) ? String(n) : String(r1(n)))
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const band = (v) => (v >= 70 ? "strong" : v >= 50 ? "adequate" : "weak")
const list = (items) => (Array.isArray(items) && items.length ? `<ul>${items.map((i) => `<li>${esc(typeof i === "string" ? i : i?.text || JSON.stringify(i))}</li>`).join("")}</ul>` : "")

/**
 * How the group did in each section: the average, over candidates, of the share of that section's marks they earned. Sections are
 * grouped by name, since a drive can hold several tests whose sections are called the same; the video question is scored apart.
 */
export const sectionAverages = ({ rows, questions, sections, people }) => {
    const byTitle = new Map(); for (const [id, title] of Object.entries(sections)) byTitle.set(title, [...(byTitle.get(title) || []), id])
    return [...byTitle].map(([title, ids]) => {
        const perTest = ids.map((id) => Object.values(questions).filter((q) => q.sectionId === id && q.type !== "VIDEO"))
        const qs = perTest.flat()
        const per = people.map((p) => { const r = rows.find((x) => x.email === p.email); const sat = qs.filter((q) => r?.answers?.[q.id] && r.answers[q.id].m !== null && r.answers[q.id].m !== undefined); const max = sat.reduce((t, q) => t + q.marks, 0); return max ? (sat.reduce((t, q) => t + r.answers[q.id].m, 0) / max) * 100 : null }).filter((x) => x !== null)
        return { title, count: [...new Set(perTest.map((x) => x.length).filter(Boolean))].sort((a, b) => a - b).join(" or "), pct: per.length ? r1(avg(per)) : null }
    }).filter((x) => x.count && x.pct !== null)
}

export const analyse = ({ rows, questions, sections, videoMax }) => {
    const report = computeReport({ rows, videoMax })
    const people = report.ranked
    const byEmail = new Map(rows.map((r) => [String(r.email).toLowerCase(), r]))
    const mO = median(people.map((p) => p.oaPercent)); const mA = median(people.map((p) => p.aiRaw))
    const quad = { both: [], testOnly: [], aiOnly: [], neither: [] }
    for (const p of people) (p.oaPercent >= mO ? (p.aiRaw >= mA ? quad.both : quad.testOnly) : (p.aiRaw >= mA ? quad.aiOnly : quad.neither)).push(p)
    // question-wise: how the whole group did on each question (video excluded: its marks are assigned)
    const qstats = Object.values(questions).filter((q) => q.type !== "VIDEO").map((q) => {
        const got = rows.map((r) => r.answers?.[q.id]).filter((a) => a && a.m !== null && a.m !== undefined)
        const attempted = rows.map((r) => r.answers?.[q.id]).filter((a) => a && String(a.a || "").trim()).length
        return { q, n: got.length, attempted, pct: got.length && q.marks ? r1((avg(got.map((a) => a.m)) / q.marks) * 100) : null }
    }).filter((x) => x.pct !== null)
    const sectionStats = sectionAverages({ rows, questions, sections, people })
    const comp = {}; const recs = {}
    for (const r of rows) {
        const rep = r.ai?.agentReport
        if (!rep || rep.evaluation_status === "INSUFFICIENT_EVIDENCE") continue
        for (const [k, v] of Object.entries(rep.competency_scores || {})) (comp[k] ||= []).push(Number(v))
        const rec = String(rep.content?.overall?.recommendation || "").replace(/_/g, " "); if (rec) recs[rec] = (recs[rec] || 0) + 1
    }
    const noAnswers = rows.filter((r) => r.ai?.agentReport?.evaluation_status === "INSUFFICIENT_EVIDENCE").length   // too little evidence for competency scores
    return { report, people, byEmail, medians: { oa: mO, ai: mA }, quad, qstats, sectionStats, competencies: Object.entries(comp).map(([k, v]) => ({ name: k.replace(/_/g, " "), pct: r1(avg(v)), n: v.length })).sort((a, b) => b.pct - a.pct), recs, noAnswers }
}

export const renderCombinedHtml = ({ data, brand, title, generatedAt }) => {
    const a = analyse(data); const { report } = a; const s = report.summary
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    const markLabel = report.passMark !== null ? `${report.passMark}%` : report.passMarks.map((m) => `${m}%`).join(" / ")
    const avgOa = avg(a.people.map((p) => p.oaPercent)); const avgAi = avg(a.people.map((p) => p.aiRaw))
    const bins = Array.from({ length: 10 }, () => 0); for (const p of a.people) bins[Math.min(9, Math.floor(p.total / 10))] += 1
    const top = Math.max(1, ...bins)
    const hist = `<svg viewBox="0 0 400 110" class="hist">${bins.map((n, i) => { const h = Math.round((n / top) * 70); return `<rect x="${i * 40 + 6}" y="${84 - h}" width="28" height="${h}" rx="3" fill="${color}" opacity="${n ? 0.9 : 0.12}"/>${n ? `<text x="${i * 40 + 20}" y="${79 - h}" text-anchor="middle" font-size="10" font-weight="700" fill="#374151">${n}</text>` : ""}<text x="${i * 40 + 20}" y="98" text-anchor="middle" font-size="9" fill="#6b7280">${i * 10}-${i * 10 + 9}</text>` }).join("")}</svg>`
    const quadCell = (title2, desc, list2) => `<div class="quad"><b>${title2} <span class="count">${list2.length}</span></b><small>${desc}</small><div class="names">${list2.map((p) => esc(p.name)).join(", ") || "-"}</div></div>`
    const qrow = (x) => `<tr><td>${esc(x.q.text.length > 150 ? `${x.q.text.slice(0, 150)}...` : x.q.text)}</td><td class="num">${x.attempted}</td><td class="num"><span class="pill ${band(x.pct)}">${fmt(x.pct)}%</span></td></tr>`
    const ordered = [...a.qstats].sort((p, q) => p.pct - q.pct)
    const rowHtml = (p) => `<tr class="${p.result === "PASS" ? "pass" : "fail"}"><td class="num rank">${p.rank}</td><td><div class="who">${esc(p.name)}</div><div class="meta">${esc(p.email)}${p.phone ? ` | ${esc(p.phone)}` : ""}${p.rollNumber ? ` | Roll no. ${esc(p.rollNumber)}` : ""}</div></td><td class="num">${fmt(p.oaScore)}<span class="of">/${fmt(p.maxScore)}</span><div class="meta">${fmt(p.oaPercent)}%</div></td><td class="num">${fmt(p.video)}<span class="of">/${fmt(report.videoMax)}</span>${p.videoReal ? "" : '<div class="meta">assigned</div>'}</td><td class="num">${p.aiTaken ? `${fmt(p.aiRaw)}%` : '<span class="muted">not taken</span>'}</td><td class="num total"><b>${fmt(p.total)}</b></td><td><span class="pill ${p.result.toLowerCase()}">${p.result === "PASS" ? "Passed" : "Not passed"}</span></td></tr>`
    const answerRows = (p) => {
        const r = a.byEmail.get(String(p.email).toLowerCase()); const out = []
        let lastSection = null; let n = 0
        for (const q of Object.values(data.questions)) {
            const ans = r?.answers?.[q.id]
            if (!ans) continue
            n += 1
            if (q.sectionId !== lastSection) { lastSection = q.sectionId; out.push(`<tr class="sec"><td colspan="5">${esc(data.sections[q.sectionId] || "Section")}</td></tr>`) }
            const isVideo = q.type === "VIDEO"
            const given = isVideo ? (ans.a ? "Video recorded" : "No video") : (ans.a || "")
            const marks = isVideo ? `${fmt(p.video)}/${fmt(q.marks)}<div class="meta">${p.videoReal ? "reviewed" : "assigned"}</div>` : ans.m === null || ans.m === undefined ? "-" : `${fmt(ans.m)}/${fmt(q.marks)}`
            const tone = isVideo ? "" : ans.m === null || ans.m === undefined ? "" : ans.m >= q.marks ? "ok" : ans.m > 0 ? "part" : "no"
            out.push(`<tr class="${tone}"><td class="num">${n}</td><td>${esc(q.text)}</td><td>${given ? `<div class="given">${esc(given)}</div>` : '<i class="muted">Not answered</i>'}</td><td class="meta">${esc(ans.ok || (q.modelAnswer ? `Model answer: ${q.modelAnswer}` : ""))}</td><td class="num">${marks}</td></tr>`)
        }
        return out.join("")
    }
    const aiBlock = (p) => {
        const rep = a.byEmail.get(String(p.email).toLowerCase())?.ai?.agentReport
        if (!rep) return `<p class="muted">${p.aiTaken ? "The AI interview report is not available." : "The AI interview has not been taken."}</p>`
        const c = rep.content || {}; const o = c.overall || {}
        const qs = (c.questions || []).map((q, i) => { const cs = q.content_score || {}; const sc = Number.isFinite(Number(cs.score)) ? Math.round(Number(cs.score)) : null; const answered = q.answered !== false && String(q.candidate_answer || "").trim()
            return `<div class="q"><h5>Q${i + 1}. ${esc(q.question)} ${answered && sc !== null && q.kind !== "introduction" ? `<span class="pill ${band(sc)}">${sc}%</span>` : !answered ? '<span class="pill weak">Not answered</span>' : ""}</h5><p class="ans">${answered ? esc(q.candidate_answer) : '<i class="muted">No answer given.</i>'}</p>${cs.explanation ? `<div class="review"><b>AI review:</b> ${esc(cs.explanation)}</div>` : ""}</div>` }).join("")
        return `${o.summary ? `<p>${esc(o.summary)}</p>` : ""}<div class="two"><div class="g"><b>Key strengths</b>${list(o.key_strengths)}</div><div class="o"><b>Gaps to probe</b>${list(o.key_gaps)}</div></div>${o.recommendation ? `<p><b>AI recommendation:</b> ${esc(String(o.recommendation).replace(/_/g, " "))}${o.recommendation_reason ? ` - ${esc(o.recommendation_reason)}` : ""}</p>` : ""}${rep.evaluation_status === "INSUFFICIENT_EVIDENCE" ? '<p class="muted">The candidate gave no answers, so there was nothing for the AI to evaluate.</p>' : ""}${qs}`
    }
    const candidatePage = (p) => `<section class="cand break"><div class="chead"><div><h2>${p.rank}. ${esc(p.name)}</h2><div class="meta">${esc(p.email)}${p.phone ? ` | ${esc(p.phone)}` : ""}${p.rollNumber ? ` | Roll no. ${esc(p.rollNumber)}` : ""}</div></div><div class="big ${p.result === "PASS" ? "strong" : "weak"}">${fmt(p.total)}<small>${p.result === "PASS" ? "Passed" : "Not passed"} (pass mark ${esc(p.passPercent)}%)</small></div></div>
<div class="tiles"><div><b>Online test</b>${fmt(p.oaScore)}/${fmt(p.maxScore)} &nbsp;(${fmt(p.oaPercent)}%)</div><div><b>Video question</b>${fmt(p.video)}/${fmt(report.videoMax)} ${p.videoReal ? "" : "(assigned)"}</div><div><b>AI interview</b>${p.aiTaken ? `${fmt(p.aiRaw)}%` : "not taken (counted as 0)"}</div><div><b>Total</b>${fmt(p.total)}</div></div>
<h3>Online test: answers</h3><table class="ans-table"><thead><tr><th class="num" style="width:3%">#</th><th style="width:33%">Question</th><th style="width:27%">Candidate's answer</th><th style="width:25%">Correct answer</th><th class="num" style="width:8%">Marks</th></tr></thead><tbody>${answerRows(p) || '<tr><td colspan="5" class="muted">No answers stored.</td></tr>'}</tbody></table>
<h3>AI interview: answers and review</h3>${aiBlock(p)}</section>`
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - Combined report</title>
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--okbg:#ecfdf3;--bad:#b91c1c;--badbg:#fef2f2;--warn:#b45309;--soft:#f8fafc}
@page{size:A4 landscape;margin:11mm 11mm 13mm;@bottom-center{content:"Page " counter(page) " of " counter(pages);font:9px system-ui;color:#9ca3af}}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);font-size:10.5px;line-height:1.4}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img{width:340px;height:340px;object-fit:contain;opacity:.05;filter:grayscale(1)}
.page{position:relative;z-index:1}
header.top{display:flex;align-items:center;gap:16px;padding-bottom:10px;border-bottom:3px solid var(--brand)}.logo{height:52px;max-width:160px;object-fit:contain}.logo.mono{width:52px;border-radius:12px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px}
header h1{margin:0;font-size:21px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:10px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid var(--line);border-radius:10px;padding:8px 10px}.kpi small{display:block;color:var(--mut);font-size:9px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:21px}.kpi.ok b{color:var(--ok)}.kpi.bad b{color:var(--bad)}.kpi.brand b{color:var(--brand)}
.how{background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--brand);border-radius:8px;padding:7px 12px;margin:0 0 10px;color:#374151;font-size:10px}.how ul{margin:3px 0 0;padding-left:16px}
h2{font-size:14px;margin:14px 0 5px}h3{font-size:11.5px;margin:12px 0 5px;color:var(--brand);text-transform:uppercase;letter-spacing:.04em}h5{font-size:10.5px;margin:0 0 3px}
table{width:100%;border-collapse:collapse;table-layout:fixed}th{background:var(--brand);color:#fff;text-align:left;font-size:9.5px;padding:6px 8px}th.num{text-align:right}td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top;word-wrap:break-word}tr{break-inside:avoid}.num{text-align:right;font-variant-numeric:tabular-nums}
.who{font-weight:650}.meta{color:var(--mut);font-size:9px}.muted{color:#9ca3af}.of{color:var(--mut);font-size:9px}.rank{font-weight:800;color:var(--mut);width:4%}
tr.pass td{background:var(--okbg)}tr.fail td{background:var(--badbg)}tr.pass td:first-child{box-shadow:inset 4px 0 0 var(--ok)}tr.fail td:first-child{box-shadow:inset 4px 0 0 var(--bad)}.total b{font-size:13px}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:9px;font-weight:700;background:#e5e7eb;color:#374151}.pill.pass,.pill.strong{background:#bbf7d0;color:#14532d}.pill.fail,.pill.weak{background:#fecaca;color:#7f1d1d}.pill.adequate{background:#fde68a;color:#78350f}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}.box{border:1px solid var(--line);border-radius:10px;padding:10px 12px}.hist{width:100%;height:120px}
.quads{display:grid;grid-template-columns:1fr 1fr;gap:8px}.quad{border:1px solid var(--line);border-radius:8px;padding:7px 10px;background:var(--soft)}.quad small{display:block;color:var(--mut);margin-bottom:3px}.quad .names{font-size:9.5px}.count{font-weight:600;font-size:9.5px;background:#fff;border:1px solid var(--line);border-radius:99px;padding:0 7px;margin-left:4px}
.bar{display:inline-block;height:6px;border-radius:3px;background:var(--brand);vertical-align:middle;margin-right:6px}
.break{break-before:page}.chead{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid var(--line);padding-bottom:7px}.chead h2{margin:0;font-size:17px}.big{font-size:28px;font-weight:800;text-align:right;line-height:1}.big small{display:block;font-size:9px;font-weight:600;color:var(--mut);margin-top:3px}.big.strong{color:var(--ok)}.big.weak{color:var(--bad)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:9px 0}.tiles div{border:1px solid var(--line);border-radius:8px;padding:6px 9px;background:var(--soft)}.tiles b{display:block;font-size:8.5px;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}
.ans-table td.meta{font-size:9px}.ans-table tr.ok td:last-child{color:var(--ok);font-weight:700}.ans-table tr.no td:last-child{color:var(--bad);font-weight:700}.ans-table tr.part td:last-child{color:var(--warn);font-weight:700}.ans-table tr.sec td{background:var(--soft);font-weight:700;color:var(--brand);font-size:9.5px;text-transform:uppercase;letter-spacing:.04em}.given{white-space:pre-wrap}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}.g b{color:var(--ok)}.o b{color:var(--warn)}ul{margin:3px 0;padding-left:16px}
.q{border:1px solid var(--line);border-radius:8px;padding:6px 10px;margin:5px 0;break-inside:avoid}.ans{margin:2px 0 4px;white-space:pre-wrap}.review{background:var(--soft);border-radius:6px;padding:5px 9px}
footer{margin-top:16px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:6px}
</style></head><body>
${brand.logoDataUri ? `<div class="watermark" aria-hidden="true"><img src="${brand.logoDataUri}" alt=""></div>` : ""}
<div class="page">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>Combined report: online test, video question and AI interview</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis"><div class="kpi"><small>Invited</small><b>${s.invited}</b></div><div class="kpi"><small>Appeared</small><b>${s.appeared}</b></div><div class="kpi ok"><small>Passed</small><b>${s.passed}</b></div><div class="kpi bad"><small>Not passed</small><b>${s.failed}</b></div><div class="kpi"><small>Avg test + video</small><b>${fmt(avgOa)}%</b></div><div class="kpi"><small>Avg AI interview</small><b>${fmt(avgAi)}%</b></div><div class="kpi brand"><small>Avg total</small><b>${fmt(s.averageTotal)}</b></div></section>
<div class="how"><b>How the total is worked out.</b> Pass mark set by HR: <b>${markLabel}</b>.<ul><li><b>Online test</b> marks include the video question (${fmt(report.videoMax)} marks). Where a reviewer entered no mark, the video was scored between ${fmt(report.videoMax * 0.6)} and ${fmt(report.videoMax * 0.9)} according to the candidate's performance in the rest of the test, as instructed by HR.</li><li><b>AI interview</b> marks are the scores as given by the interview. A candidate who has not taken it, or whose interview could not be scored, counts as 0 for this part.</li><li><b>Total</b> = average of the online-test percentage and the AI interview percentage.</li></ul></div>
<h2>Analysis</h2>
<div class="grid2"><div class="box"><h3 style="margin-top:0">How the totals are spread</h3>${hist}<div class="meta">Number of candidates in each band of total score (out of 100).</div></div>
<div class="box"><h3 style="margin-top:0">Test vs AI interview</h3><div class="meta" style="margin-bottom:5px">Split at the group's middle score: test + video ${fmt(a.medians.oa)}%, AI interview ${fmt(a.medians.ai)}%.</div><div class="quads">${quadCell("Strong in both", "Above the middle on test and AI", a.quad.both)}${quadCell("Strong test, weaker AI", "Knows the subject, struggled to explain it", a.quad.testOnly)}${quadCell("Weaker test, stronger AI", "Communicates well, gaps in the written test", a.quad.aiOnly)}${quadCell("Weaker in both", "Below the middle on test and AI", a.quad.neither)}</div></div></div>
<div class="grid2" style="margin-top:12px"><div class="box"><h3 style="margin-top:0">Online test by section</h3><table><tbody>${a.sectionStats.map((x) => `<tr><td>${esc(x.title)} <span class="meta">(${x.count} questions)</span></td><td class="num"><span class="bar" style="width:${Math.round(x.pct * 0.9)}px"></span>${fmt(x.pct)}%</td></tr>`).join("") || '<tr><td class="muted">No marks to analyse.</td></tr>'}</tbody></table>
<h3>Where the group lost most marks</h3><table><thead><tr><th>Question</th><th class="num" style="width:13%">Answered</th><th class="num" style="width:14%">Avg marks</th></tr></thead><tbody>${ordered.slice(0, 6).map(qrow).join("")}</tbody></table>
<h3>Where the group did best</h3><table><tbody>${[...ordered].reverse().slice(0, 4).map(qrow).join("")}</tbody></table></div>
<div class="box"><h3 style="margin-top:0">AI interview: average by competency</h3><div class="meta" style="margin-bottom:5px">${a.competencies[0] ? `Across ${a.competencies[0].n} candidates who answered.` : ""} ${a.noAnswers ? `${a.noAnswers} candidate(s) had too little answered to evaluate and are left out.` : ""}</div><table><tbody>${a.competencies.map((c) => `<tr><td style="text-transform:capitalize">${esc(c.name)}</td><td class="num"><span class="bar" style="width:${Math.round(c.pct * 1.2)}px"></span>${fmt(c.pct)}%</td></tr>`).join("") || '<tr><td class="muted">No competency data.</td></tr>'}</tbody></table>
<h3>AI recommendations</h3><table><tbody>${Object.entries(a.recs).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<tr><td style="text-transform:capitalize">${esc(k)}</td><td class="num">${v}</td></tr>`).join("") || '<tr><td class="muted">-</td></tr>'}</tbody></table></div></div>
<section class="break"><h2>Ranking</h2><table><thead><tr><th class="num" style="width:4%">#</th><th style="width:30%">Candidate</th><th class="num">Online test<br><small>marks &amp; %</small></th><th class="num">Video<br><small>question</small></th><th class="num">AI interview<br><small>marks %</small></th><th class="num">Total</th><th>Result</th></tr></thead><tbody>${a.people.map(rowHtml).join("")}</tbody></table>
${report.absent.length ? `<h2>Did not appear <span class="count">${report.absent.length}</span></h2><table><tbody>${report.absent.map((p, i) => `<tr><td class="num" style="width:4%">${i + 1}</td><td class="who">${esc(p.name)}</td><td class="meta">${esc(p.email)}</td><td class="meta">${esc(p.phone || "")}</td></tr>`).join("")}</tbody></table>` : ""}</section>
${a.people.map(candidatePage).join("")}
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ. AI evaluation is decision support, not a hiring decision.</footer>
</div></body></html>`
}
