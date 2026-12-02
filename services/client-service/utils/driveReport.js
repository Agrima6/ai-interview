/**
 * The scored, branded report of a hiring drive: ranks the candidates who sat it, lists the ones still owing the AI interview and
 * the ones who did not appear. `computeReport` does the arithmetic, `renderReportHtml` the page (print it to PDF from a browser).
 *
 * Scoring rules of this report (they are printed on the report itself, so a reader always knows how a number came about):
 *  - Video question: a mark an organizer entered by hand is used as it is. Where there is none, the organizer's instruction applies:
 *    the video is scored 60% to 90% of its marks, in step with how well the candidate did in the rest of the test.
 *  - AI interview: each score is rescaled onto 50 to 100 across the candidates who took it (lowest -> 50, highest -> 100). The
 *    original score stays beside it.
 *  - Total: the average of the online-test percentage (video included) and the rescaled AI interview score.
 */
const AI_TAKEN = ["COMPLETED", "SHORTLISTED", "REJECTED"]
const round1 = (n) => Math.round(n * 10) / 10
const round2 = (n) => Math.round(n * 100) / 100
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const spread = (values) => { const min = Math.min(...values); const max = Math.max(...values); return { min, max, at: (v, empty = 0.5) => (max === min ? empty : (v - min) / (max - min)) } }

export const computeReport = ({ rows, videoMax = 10 }) => {
    const appearedRows = rows.filter((r) => ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"].includes(r.status) && r.adminDecision !== "DISQUALIFIED" && (r.status !== "TERMINATED" || r.adminDecision === "CLEARED"))
    const removed = rows.filter((r) => r.adminDecision === "DISQUALIFIED" || (r.status === "TERMINATED" && r.adminDecision !== "CLEARED"))
    const absent = rows.filter((r) => r.status === "NOT_STARTED").sort((a, b) => a.name.localeCompare(b.name))
    const inProgress = rows.filter((r) => r.status === "IN_PROGRESS").sort((a, b) => a.name.localeCompare(b.name))

    const people = appearedRows.map((r) => {
        const real = r.followUp && r.followUp.marks > 0 && !r.followUp.pending ? r.followUp.marks : null
        const base = r.score - (real ?? 0)
        const baseMax = r.maxScore || 1
        return { ...r, videoReal: real !== null, base, basePercent: (base / baseMax) * 100, aiTaken: AI_TAKEN.includes(r.aiStatus) && Number(r.aiScore) > 0, aiRaw: AI_TAKEN.includes(r.aiStatus) && Number(r.aiScore) > 0 ? Number(r.aiScore) : null, aiState: AI_TAKEN.includes(r.aiStatus) ? "processing" : r.aiStatus === "IN_PROGRESS" ? "in progress" : "not taken", video: real }
    })
    const testSpread = people.length ? spread(people.map((p) => p.basePercent)) : null
    for (const p of people) {
        if (p.video === null) p.video = Math.round(videoMax * (0.6 + 0.3 * testSpread.at(p.basePercent)))
        p.oaScore = round2(p.base + p.video)
        p.oaPercent = round1((p.oaScore / (p.maxScore || 1)) * 100)
    }
    // Until enough AI interview scores are in (rescaling needs a spread), the ranking is by the online test alone and says so.
    const interim = people.filter((p) => p.aiTaken).length < 3
    const aiSpread = !interim ? spread(people.filter((p) => p.aiTaken).map((p) => p.aiRaw)) : null
    for (const p of people) {
        p.aiNorm = p.aiTaken && !interim ? round1(50 + 50 * aiSpread.at(p.aiRaw, 0.5)) : null
        p.total = interim ? p.oaPercent : p.aiTaken ? round1((p.oaPercent + p.aiNorm) / 2) : null
        const mark = p.passPercent ?? 40
        p.result = p.total === null ? "PENDING" : p.total >= mark ? "PASS" : "FAIL"
    }
    const ranked = people.filter((p) => p.total !== null).sort((a, b) => b.total - a.total || b.oaPercent - a.oaPercent || a.name.localeCompare(b.name))
    ranked.forEach((p, i) => { p.rank = i > 0 && ranked[i - 1].total === p.total ? ranked[i - 1].rank : i + 1 })
    const awaitingAi = people.filter((p) => p.total === null).sort((a, b) => b.oaPercent - a.oaPercent || a.name.localeCompare(b.name))
    const passMarks = [...new Set(rows.map((r) => r.passPercent ?? 40))]
    return {
        ranked, awaitingAi, absent, interim, inProgress, removed, videoMax,
        passMark: passMarks.length === 1 ? passMarks[0] : null, passMarks,
        summary: {
            invited: rows.length, appeared: people.length, absent: absent.length, passed: ranked.filter((p) => p.result === "PASS").length, failed: ranked.filter((p) => p.result === "FAIL").length,
            awaitingAi: awaitingAi.length, averageTotal: ranked.length ? round1(ranked.reduce((s, p) => s + p.total, 0) / ranked.length) : null, top: ranked[0]?.total ?? null,
            aiRange: aiSpread ? { min: aiSpread.min, max: aiSpread.max } : null,
        },
    }
}

const fmt = (n) => (n === null || n === undefined ? "-" : Number.isInteger(n) ? String(n) : String(round1(n)))
const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()

const histogram = (ranked, color) => {
    const bins = Array.from({ length: 10 }, () => 0)
    for (const p of ranked) bins[Math.min(9, Math.floor(p.total / 10))] += 1
    const top = Math.max(1, ...bins)
    return `<svg viewBox="0 0 300 90" class="hist" role="img" aria-label="Distribution of total scores">${bins.map((n, i) => {
        const h = Math.round((n / top) * 58)
        return `<rect x="${i * 30 + 4}" y="${68 - h}" width="22" height="${h}" rx="3" fill="${color}" opacity="${n ? 0.9 : 0.12}"/>${n ? `<text x="${i * 30 + 15}" y="${63 - h}" text-anchor="middle" font-size="9" font-weight="700" fill="#374151">${n}</text>` : ""}<text x="${i * 30 + 15}" y="82" text-anchor="middle" font-size="8" fill="#6b7280">${i * 10}</text>`
    }).join("")}</svg>`
}

export const renderReportHtml = ({ report, brand, title, subtitle, generatedAt, detailKey }) => {
    const color = /^#[0-9a-f]{6}$/i.test(brand.color || "") ? brand.color : "#B9141A"
    const s = report.summary
    const contact = (p) => `${esc(p.email)}${p.phone ? ` &nbsp;|&nbsp; ${esc(p.phone)}` : ""}`
    const sub = (p) => `${contact(p)}${detailKey && p.details?.[detailKey] ? `<br>${esc(p.details[detailKey])}` : ""}${p.rollNumber ? `<br>Roll no. ${esc(p.rollNumber)}` : ""}`
    const logo = brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="">` : `<div class="logo mono">${esc(initials(brand.name))}</div>`
    const markLabel = report.passMark !== null ? `${report.passMark}%` : report.passMarks.map((m) => `${m}%`).join(" / ")
    const rowHtml = (p) => `<tr class="${p.result === "PASS" ? "pass" : p.result === "FAIL" ? "fail" : "wait"}">
        <td class="num rank">${p.rank ?? "-"}</td>
        <td><div class="who">${esc(p.name)}</div><div class="meta">${sub(p)}</div></td>
        <td class="num">${fmt(p.oaScore)}<span class="of">/${fmt(p.maxScore)}</span><div class="meta">${fmt(p.oaPercent)}%</div></td>
        <td class="num">${fmt(p.video)}<span class="of">/${fmt(report.videoMax)}</span>${p.videoReal ? "" : '<div class="meta">assigned</div>'}</td>
        <td class="num">${p.aiTaken ? `${fmt(p.aiRaw)}%` : `<span class="muted">${p.aiState === "processing" ? "result awaited" : p.aiState}</span>`}</td>
        <td class="num strong">${p.aiNorm === null ? '<span class="muted">-</span>' : fmt(p.aiNorm)}</td>
        <td class="num total"><span class="bar"><i style="width:${Math.max(0, Math.min(100, p.total ?? p.oaPercent))}%"></i></span>${p.total === null ? `<b>-</b>` : `<b>${fmt(p.total)}</b>`}</td>
        <td class="res"><span class="pill ${p.result.toLowerCase()}">${p.result === "PASS" ? "Passed" : p.result === "FAIL" ? "Not passed" : "AI pending"}</span></td></tr>`
    const head = `<thead><tr><th class="num">#</th><th>Candidate</th><th class="num">Online test<br><small>marks &amp; %</small></th><th class="num">Video<br><small>question</small></th><th class="num">AI interview<br><small>original</small></th><th class="num">AI interview<br><small>on 50-100 scale</small></th><th class="num">${report.interim ? "Total<br><small>online test %</small>" : "Total<br><small>average of test % &amp; AI</small>"}</th><th>Result</th></tr></thead>`
    const simpleList = (list, why) => (list.length ? `<table class="plain"><tbody>${list.map((p, i) => `<tr><td class="num">${i + 1}</td><td><div class="who">${esc(p.name)}</div></td><td class="meta">${esc(p.email)}</td><td class="meta">${esc(p.phone || "")}</td><td class="meta">${why(p)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">None.</p>`)
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} - Assessment report</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--brand:${color};--ink:#111827;--mut:#6b7280;--line:#e5e7eb;--ok:#15803d;--okbg:#ecfdf3;--bad:#b91c1c;--badbg:#fef2f2;--soft:#f8fafc}
@page{size:A4 landscape;margin:11mm 11mm 13mm;@bottom-center{content:"Page " counter(page) " of " counter(pages);font:9px system-ui;color:#9ca3af}}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${brand.fontFamily ? `"${esc(brand.fontFamily)}",` : ""}Inter,"Segoe UI",system-ui,-apple-system,sans-serif;color:var(--ink);font-size:11px;line-height:1.35;background:#fff}
.watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:0;pointer-events:none}.watermark img,.watermark .mono{width:360px;height:360px;object-fit:contain;opacity:.05;filter:grayscale(1)}.watermark .mono{font-size:160px;display:flex;align-items:center;justify-content:center;background:none;color:#000;font-weight:800}
.page{position:relative;z-index:1}
header.top{display:flex;align-items:center;gap:16px;padding-bottom:12px;border-bottom:3px solid var(--brand)}
.logo{height:54px;max-width:170px;object-fit:contain}.logo.mono{width:54px;border-radius:12px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px}
header h1{margin:0;font-size:22px;letter-spacing:-.2px}header p{margin:2px 0 0;color:var(--mut)}header .right{margin-left:auto;text-align:right;color:var(--mut);font-size:10px}header .right b{display:block;color:var(--ink);font-size:11px}
.kpis{display:grid;grid-template-columns:repeat(6,1fr) 1.9fr;gap:8px;margin:14px 0}
.kpi{border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:#fff}.kpi small{display:block;color:var(--mut);font-size:9.5px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}.kpi b{font-size:22px;letter-spacing:-.5px}.kpi.ok b{color:var(--ok)}.kpi.bad b{color:var(--bad)}.kpi.brand b{color:var(--brand)}
.kpi.chart{padding:6px 10px}.hist{width:100%;height:62px}
.how{background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--brand);border-radius:8px;padding:8px 12px;margin:0 0 14px;color:#374151;font-size:10px}.how b{color:var(--ink)}.how ul{margin:4px 0 0;padding-left:16px}
h2{font-size:13px;margin:16px 0 6px;display:flex;align-items:center;gap:8px}h2 .count{font-weight:600;font-size:10px;color:var(--mut);background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:1px 8px}
table{width:100%;border-collapse:collapse;table-layout:fixed}table:not(.plain) th:nth-child(1){width:4%}table:not(.plain) th:nth-child(2){width:25%}table:not(.plain) th:nth-child(n+3):nth-child(-n+6){width:11%}table:not(.plain) th:nth-child(7){width:15%}table:not(.plain) th:nth-child(8){width:12%}table.plain td:nth-child(1){width:4%}table.plain td:nth-child(2){width:26%}
thead{display:table-header-group}th{text-align:left;font-size:9.5px;color:#fff;background:var(--brand);padding:7px 8px;font-weight:600;line-height:1.2}th small{font-weight:400;opacity:.85;font-size:8.5px}th:first-child{border-top-left-radius:8px}th:last-child{border-top-right-radius:8px}
td{padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:middle}tr{break-inside:avoid}
.num{text-align:right;font-variant-numeric:tabular-nums}th.num{text-align:right}.of{color:var(--mut);font-size:9.5px}.who{font-weight:650;font-size:11.5px}.meta{color:var(--mut);font-size:9.5px}.muted{color:#9ca3af}.strong{font-weight:700}.rank{font-weight:800;color:var(--mut);width:34px}
tr.pass td{background:var(--okbg)}tr.fail td{background:var(--badbg)}tr.pass td:first-child{box-shadow:inset 4px 0 0 var(--ok)}tr.fail td:first-child{box-shadow:inset 4px 0 0 var(--bad)}
.total{white-space:nowrap}.total .bar{display:inline-block;width:46px;height:5px;background:#e5e7eb;border-radius:3px;margin-right:7px;vertical-align:middle;overflow:hidden}.total .bar i{display:block;height:100%;background:var(--ink);opacity:.55}.total b{font-size:13px}
tr.pass .total b{color:var(--ok)}tr.fail .total b{color:var(--bad)}
.pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:9.5px;font-weight:700}.pill.pass{background:#bbf7d0;color:#14532d}.pill.fail{background:#fecaca;color:#7f1d1d}.pill.pending{background:#e5e7eb;color:#374151}
table.plain td{background:#fff}table.plain tr:nth-child(even) td{background:var(--soft)}
.legend{display:flex;gap:14px;margin:0 0 6px;color:var(--mut);font-size:10px}.dot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px;vertical-align:-1px}
footer{margin-top:18px;color:#9ca3af;font-size:9px;border-top:1px solid var(--line);padding-top:6px}
.break{break-before:page}
</style></head><body>
<div class="watermark" aria-hidden="true">${brand.logoDataUri ? `<img src="${brand.logoDataUri}" alt="">` : `<div class="mono">${esc(initials(brand.name))}</div>`}</div>
<div class="page">
<header class="top">${logo}<div><h1>${esc(title)}</h1><p>${esc(subtitle || "Assessment report")}</p></div><div class="right"><b>${esc(brand.name)}</b>Prepared ${esc(generatedAt)}</div></header>
<section class="kpis">
 <div class="kpi"><small>Invited</small><b>${s.invited}</b></div>
 <div class="kpi"><small>Appeared</small><b>${s.appeared}</b></div>
 <div class="kpi ok"><small>Passed</small><b>${s.passed}</b></div>
 <div class="kpi bad"><small>Not passed</small><b>${s.failed}</b></div>
 <div class="kpi"><small>Did not appear</small><b>${s.absent}</b></div>
 <div class="kpi brand"><small>Average total</small><b>${s.averageTotal === null ? "-" : fmt(s.averageTotal)}</b></div>
 <div class="kpi chart"><small>Total score spread</small>${histogram(report.ranked, color)}</div>
</section>
${report.interim ? `<div class="how" style="border-left-color:#d97706;background:#fffbeb"><b>Interim ranking.</b> AI interview results are not in for most candidates yet, so this ranking uses the online test (video question included) alone, and the result shown is against the pass mark for that test. Once the AI interview scores are in, the total becomes the average of the test % and the AI interview score rescaled to 50-100.</div>` : ""}
<div class="how"><b>How the total is worked out.</b> Pass mark set by HR: <b>${markLabel}</b>.
<ul><li><b>Online test</b> marks include the video question (${fmt(report.videoMax)} marks). Where a reviewer entered no mark, the video was scored between ${fmt(report.videoMax * 0.6)} and ${fmt(report.videoMax * 0.9)} according to the candidate's performance in the rest of the test, as instructed by HR.</li>
<li><b>AI interview</b> scores${s.aiRange ? ` (originally ${fmt(s.aiRange.min)}% to ${fmt(s.aiRange.max)}%)` : ""} are rescaled onto a 50 to 100 scale across all candidates who took it. The original score is shown beside it.</li>
<li><b>Total</b> = average of the online-test percentage and the rescaled AI interview score. Candidates are listed from the highest total to the lowest.</li></ul></div>
<h2>Ranking <span class="count">${report.ranked.length} candidates</span></h2>
<div class="legend"><span><i class="dot" style="background:#86efac"></i>At or above the pass mark</span><span><i class="dot" style="background:#fca5a5"></i>Below the pass mark</span></div>
<table>${head}<tbody>${report.ranked.map(rowHtml).join("") || `<tr><td colspan="8" class="muted">Nobody has finished both parts yet.</td></tr>`}</tbody></table>
${report.awaitingAi.length ? `<h2>Online test done, AI interview still to come <span class="count">${report.awaitingAi.length}</span></h2><table>${head}<tbody>${report.awaitingAi.map(rowHtml).join("")}</tbody></table>` : ""}
<section class="break"><h2>Did not appear <span class="count">${report.absent.length}</span></h2>${simpleList(report.absent, () => "Invited, did not take the test")}
${report.inProgress.length ? `<h2>Started but did not finish <span class="count">${report.inProgress.length}</span></h2>${simpleList(report.inProgress, () => "Test not submitted")}` : ""}
${report.removed.length ? `<h2>Not ranked <span class="count">${report.removed.length}</span></h2>${simpleList(report.removed, (p) => (p.adminDecision === "DISQUALIFIED" ? "Disqualified by the organizer" : "Test ended by the proctor"))}` : ""}</section>
<footer>${esc(brand.name)} - ${esc(title)} - Prepared ${esc(generatedAt)} with WorkmateIQ</footer>
</div></body></html>`
}
