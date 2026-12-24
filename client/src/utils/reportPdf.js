import { getViolationImageUrl } from '../api/organization/organizationApi'
import { buildReportModel, BAND_COLOR, BAND_SOFT, BAND_LABEL } from './reportModel'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const when = (value) => (value ? new Date(value).toLocaleString() : '')
const day = (value) => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const list = (items, color) => (items?.length ? `<ul class="dots" style="--dot:${color}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '')
const pill = (text, band) => `<span class="pill" style="background:${BAND_SOFT[band] || '#F3F4F6'};color:${BAND_COLOR[band] || '#4B5563'}">${esc(text)}</span>`
const TONE = { success: '#16A34A', warning: '#D97706', danger: '#DC2626', neutral: '#4B5563' }

function ring(score, band, size = 104) {
  const r = (size - 12) / 2, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(100, score ?? 0))
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><g transform="rotate(-90 ${size / 2} ${size / 2})">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E5E7EB" stroke-width="9"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${band ? BAND_COLOR[band] : '#E5E7EB'}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/></g>
    <text x="50%" y="50%" text-anchor="middle" font-size="28" font-weight="700" fill="#111827" dy=".1em">${score ?? '—'}</text>
    <text x="50%" y="50%" text-anchor="middle" font-size="9" font-weight="600" fill="#6B7280" dy="2.6em" letter-spacing="1">${band ? BAND_LABEL[band].toUpperCase() : 'NO SCORE'}</text></svg>`
}

const STYLES = `
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:Inter,Calibri,Arial,sans-serif;color:#111827;margin:0;font-size:12px;line-height:1.55;background:#fff}
  .page{max-width:820px;margin:0 auto;padding:26px 30px}
  .brand{display:flex;justify-content:space-between;align-items:center;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#6B7280;font-weight:700;border-bottom:2px solid #111827;padding-bottom:8px}
  .hero{display:flex;gap:22px;align-items:center;margin:18px 0;padding:18px 20px;border:1px solid #E5E7EB;border-radius:14px;break-inside:avoid}
  .hero h1{font-size:23px;margin:0;line-height:1.2} .hero .sub{color:#6B7280;margin-top:2px}
  .rec{display:inline-block;margin-top:8px;border-radius:99px;padding:2px 12px;font-size:11px;font-weight:700}
  .muted{color:#6B7280}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #E5E7EB;border-radius:12px;margin-bottom:6px;break-inside:avoid}
  .kpis div{padding:10px 14px;border-left:1px solid #E5E7EB}.kpis div:first-child{border-left:0}
  .kpis b{display:block;font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#6B7280;font-weight:700}
  .kpis span{font-size:16px;font-weight:700}.kpis small{display:block;color:#6B7280;font-size:10px}
  h2{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:#374151;margin:24px 0 10px;padding-bottom:5px;border-bottom:1px solid #E5E7EB}
  .bars{display:grid;grid-template-columns:1fr 1fr;gap:10px 28px}
  .bar .l{display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px}.bar .t{height:7px;background:#F3F4F6;border-radius:9px;overflow:hidden}.bar .t i{display:block;height:100%;border-radius:9px}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}.cols h3{font-size:11.5px;margin:0 0 4px}
  ul.dots{list-style:none;margin:2px 0 0;padding:0}ul.dots li{position:relative;padding-left:14px;margin-bottom:3px}ul.dots li:before{content:"";position:absolute;left:0;top:.6em;width:6px;height:6px;border-radius:50%;background:var(--dot)}
  .q{border:1px solid #E5E7EB;border-left:4px solid var(--c);border-radius:10px;padding:11px 14px;margin-bottom:11px;break-inside:avoid}
  .q h3{font-size:12.5px;margin:0 0 7px;display:flex;gap:8px;justify-content:space-between;align-items:flex-start}.q h3 .tags{white-space:nowrap}
  .pill{display:inline-block;border-radius:99px;padding:1px 9px;font-size:10.5px;font-weight:700;margin-left:4px}
  .lab{font-size:9px;text-transform:uppercase;letter-spacing:.09em;color:#6B7280;font-weight:700;margin-bottom:1px}
  .ans{white-space:pre-wrap;margin:0 0 8px}.review{background:#F8FAFC;border-radius:8px;padding:9px 12px}
  .flag{display:flex;gap:12px;align-items:center;border:1px solid #E5E7EB;border-radius:10px;padding:8px;margin-bottom:8px;break-inside:avoid}
  .flag img{width:150px;height:96px;object-fit:cover;border-radius:6px;border:1px solid #E5E7EB}.cap{font-size:9.5px;color:#6B7280;text-align:center}
  .you{color:#1D4ED8}.bot{color:#9F1239}footer{margin-top:26px;padding-top:8px;border-top:1px solid #E5E7EB;font-size:10px;color:#6B7280}
  @page{margin:12mm}@media print{.page{padding:0;max-width:none}}
`

/**
 * Opens a print-ready copy of a candidate's report; "Save as PDF" in the print dialog produces the file. The recording itself
 * cannot be inside a PDF, so the report says where it is. Proctoring screenshots are fetched with the HR login and embedded.
 */
export async function openReportPdf(candidate, { transcript } = {}) {
  const win = window.open('', '_blank')
  if (!win) throw new Error('Allow pop-ups for this site to download the PDF.')
  win.document.write('<p style="font-family:sans-serif;padding:24px">Preparing the report…</p>')

  const m = buildReportModel(candidate)
  const content = candidate.agentReport?.content || {}
  const violations = candidate.violations || []
  const images = await Promise.all(violations.map(async (v) => {
    const load = async (src) => { try { return src ? await getViolationImageUrl(src) : '' } catch { return '' } }
    return { camera: await load(v.snapshot), screen: await load(v.screenSnapshot) }
  }))

  const questions = (content.questions || []).map((q, i) => {
    const c = q.content_score || {}, mq = m.questions[i], comm = q.communication_score || {}
    const status = !mq.answered ? pill('Not answered', 'weak') : mq.isIntro ? pill('Introduction') : mq.score != null ? pill(`${BAND_LABEL[mq.band]} · ${mq.score}%`, mq.band) : ''
    const commPill = mq.comm != null ? pill(`Communication ${mq.comm}%`) : ''
    const hasReview = c.explanation || c.strengths?.length || c.improvement_areas?.length || c.missing_topics?.length || c.covered_topics?.length
    const review = hasReview ? `<div class="review"><div class="lab">AI review</div>${c.explanation ? `<p style="margin:2px 0 6px">${esc(c.explanation)}</p>` : ''}
      <div class="cols">${c.strengths?.length ? `<div><h3 style="color:#16A34A">What went well</h3>${list(c.strengths, '#16A34A')}</div>` : ''}${c.improvement_areas?.length ? `<div><h3 style="color:#D97706">To improve</h3>${list(c.improvement_areas, '#D97706')}</div>` : ''}</div>
      ${c.covered_topics?.length ? `<div class="muted" style="margin-top:5px">Topics covered: ${esc(c.covered_topics.join(', '))}</div>` : ''}
      ${c.missing_topics?.length ? `<div class="muted">Topics missed: ${esc(c.missing_topics.join(', '))}</div>` : ''}
      ${mq.answered && comm.explanation ? `<div class="muted">Communication: ${esc(comm.explanation)}</div>` : ''}</div>` : ''
    return `<div class="q" style="--c:${mq.band ? BAND_COLOR[mq.band] : '#D1D5DB'}"><h3><span>Q${i + 1}. ${esc(q.question)}</span><span class="tags">${status}${commPill}</span></h3>
      <div class="lab">Candidate's answer</div><p class="ans">${mq.answered ? esc(q.candidate_answer) : '<i class="muted">The candidate did not give an answer to this question.</i>'}</p>${review}</div>`
  }).join('')

  const flagHtml = violations.map((v, i) => `<div class="flag">
      <div>${images[i].camera ? `<img src="${images[i].camera}" alt="Camera"/><div class="cap">Camera</div>` : '<div class="cap">Camera not captured</div>'}</div>
      <div>${images[i].screen ? `<img src="${images[i].screen}" alt="Screen"/><div class="cap">Screen</div>` : '<div class="cap">Screen not captured</div>'}</div>
      <div><b>Flag ${i + 1}: ${esc(v.reason)}</b><div class="muted">${esc(when(v.occurredAt))}</div></div></div>`).join('')

  const transcriptHtml = transcript?.length
    ? `<h2>Conversation transcript</h2>${transcript.map((l) => `<p style="margin:3px 0"><b class="${l.speaker === 'candidate' ? 'you' : 'bot'}">${l.speaker === 'candidate' ? 'Candidate' : 'Interviewer'}${l.at ? ` · ${esc(new Date(l.at).toLocaleTimeString())}` : ''}:</b> ${esc(l.text)}</p>`).join('')}` : ''

  const rec = m.recommendation
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(candidate.name)} - interview report</title><style>${STYLES}</style></head><body><div class="page">
    <div class="brand"><span>WorkmateIQ · Interview report</span><span>${esc(day(new Date()))}</span></div>
    <div class="hero">${ring(m.score, m.band)}<div style="flex:1;min-width:0">
      <h1>${esc(candidate.name)}</h1>
      <div class="sub">${esc(candidate.email)}${candidate.phone ? ` · ${esc(candidate.phone)}` : ''}</div>
      <div class="sub">${esc(candidate.driveTitle || '')}${candidate.roundNumber ? ` · Round ${esc(candidate.roundNumber)}` : ''} · Attempted ${esc(day(candidate.attemptedDate))}</div>
      ${rec ? `<span class="rec" style="background:${TONE[rec.tone]}1A;color:${TONE[rec.tone]}">${esc(rec.label)}</span>` : ''}</div></div>
    <div class="kpis">
      <div><b>Answered</b><span>${m.answered} / ${m.asked}</span><small>questions asked</small></div>
      <div><b>Communication</b><span>${m.avgComm == null ? '—' : `${m.avgComm}%`}</span><small>average</small></div>
      <div><b>Best answer</b><span>${m.bestQuestion ? `Q${m.bestQuestion.n} · ${m.bestQuestion.score}%` : '—'}</span><small>${m.weakestQuestion ? `Weakest Q${m.weakestQuestion.n} · ${m.weakestQuestion.score}%` : '&nbsp;'}</small></div>
      <div><b>Integrity</b><span style="color:${TONE[m.integrity.tone]}">${esc(m.integrity.label)}</span><small>${m.flags} flag${m.flags === 1 ? '' : 's'}</small></div></div>
    ${m.summary ? `<h2>Summary</h2><p style="margin:0 0 6px">${esc(m.summary)}</p>${m.reason ? `<p style="margin:0"><b>Why: </b>${esc(m.reason)}</p>` : ''}` : ''}
    ${m.strengths.length || m.gaps.length ? `<div class="cols" style="margin-top:12px"><div><h3 style="color:#16A34A">Key strengths</h3>${list(m.strengths, '#16A34A')}</div><div><h3 style="color:#D97706">Gaps to probe</h3>${list(m.gaps, '#D97706')}</div></div>` : ''}
    ${m.competencies.length ? `<h2>Competency breakdown</h2><div class="bars">${m.competencies.map((c) => `<div class="bar"><div class="l"><span>${esc(c.label)}</span><b>${c.score}%</b></div><div class="t"><i style="width:${c.score}%;background:${BAND_COLOR[c.band]}"></i></div></div>`).join('')}</div>` : ''}
    <h2>Questions, answers and AI review</h2>
    <p class="muted" style="margin:0 0 10px">Scores are out of 100: 70+ strong, 50–69 adequate, below 50 weak.${candidate.interviewSlot ? ` Interview slot: ${esc(when(candidate.interviewSlot))}.` : ''}</p>
    ${questions || '<p class="muted">No evaluated questions.</p>'}
    ${violations.length ? `<h2>Proctoring violation log (${violations.length})</h2>${flagHtml}` : ''}
    <h2>Recording</h2><p class="muted">The interview recording is available in the organization dashboard under this candidate's scorecard.</p>
    ${transcriptHtml}
    <footer>Generated ${esc(new Date().toLocaleString())} · WorkmateIQ. AI evaluation is decision support, not a hiring decision.</footer>
    </div></body></html>`

  win.document.open()
  win.document.write(html)
  win.document.close()
  // let the embedded screenshots paint before the print dialog opens
  setTimeout(() => { win.focus(); win.print() }, 700)
}
