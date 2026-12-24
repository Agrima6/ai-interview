// One place that turns a candidate record (with its AI interview report) into what the scorecard and the PDF both show,
// so the two can never disagree about a number, a band or a label.

export const bandOf = (score) => (score >= 70 ? 'strong' : score >= 50 ? 'adequate' : 'weak')
export const BAND_LABEL = { strong: 'Strong', adequate: 'Adequate', weak: 'Weak' }
export const BAND_COLOR = { strong: '#16A34A', adequate: '#D97706', weak: '#DC2626' }
export const BAND_SOFT = { strong: '#ECFDF3', adequate: '#FFF7ED', weak: '#FEF2F2' }

const RECOMMENDATIONS = {
    strong_hire: ['Strong hire', 'success'], hire: ['Hire', 'success'], lean_hire: ['Lean hire', 'success'],
    maybe: ['Maybe', 'warning'], borderline: ['Borderline', 'warning'], lean_no_hire: ['Lean no hire', 'danger'],
    no_hire: ['Do not hire', 'danger'], strong_no_hire: ['Strong no hire', 'danger'],
}
export const recommendationOf = (value) => {
    const key = String(value || '').toLowerCase()
    if (!key) return null
    const [label, tone] = RECOMMENDATIONS[key] || [key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), 'neutral']
    return { key, label, tone }
}

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null)
const labelOf = (key) => String(key || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export function buildReportModel(candidate = {}) {
    const report = candidate.agentReport || {}
    const content = report.content || {}
    const overall = content.overall || {}
    const score = num(candidate.aiScore) > 0 ? Math.round(num(candidate.aiScore)) : null

    const questions = (content.questions || []).map((q, i) => {
        const s = num(q.content_score?.score)
        const answered = q.answered !== false && Boolean((q.candidate_answer || '').trim())
        const isIntro = q.kind === 'introduction'
        return {
            n: i + 1, id: q.question_id || String(i), title: q.question || '', answered, isIntro,
            score: s == null ? null : Math.round(s), band: s == null ? null : bandOf(s),
            comm: answered && !isIntro && num(q.communication_score?.score) != null ? Math.round(num(q.communication_score.score)) : null,
        }
    })
    const scored = questions.filter((q) => q.answered && !q.isIntro && q.score != null)
    const commScores = questions.filter((q) => q.comm != null).map((q) => q.comm)
    const competencies = Object.entries(report.competency_scores || {})
        .map(([key, value]) => ({ key, label: labelOf(key), score: Math.round(num(value) ?? 0), band: bandOf(num(value) ?? 0) }))
        .sort((a, b) => b.score - a.score)

    return {
        score, band: score == null ? null : bandOf(score),
        recommendation: recommendationOf(overall.recommendation),
        summary: overall.summary || '', reason: overall.recommendation_reason || '',
        strengths: overall.key_strengths || [], gaps: overall.key_gaps || [],
        answered: num(content.answered_questions) ?? questions.filter((q) => q.answered && !q.isIntro).length,
        asked: num(content.asked_questions) ?? questions.filter((q) => !q.isIntro).length,
        avgComm: commScores.length ? Math.round(commScores.reduce((a, b) => a + b, 0) / commScores.length) : null,
        bestQuestion: scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null,
        weakestQuestion: scored.length > 1 ? scored.reduce((a, b) => (b.score < a.score ? b : a)) : null,
        competencies, questions,
        flags: num(candidate.malpracticeFlags) ?? (candidate.violations || []).length,
        integrity: integrityOf(num(candidate.malpracticeFlags) ?? (candidate.violations || []).length),
    }
}

// How the proctoring flags read at a glance. Never a verdict: a person reviews the flags.
export function integrityOf(flags) {
    if (!flags) return { label: 'Clean', tone: 'success', note: 'No proctoring flags were raised.' }
    if (flags <= 2) return { label: 'Minor flags', tone: 'warning', note: `${flags} proctoring flag${flags > 1 ? 's' : ''} to review.` }
    return { label: 'Needs review', tone: 'danger', note: `${flags} proctoring flags raised: review the evidence before deciding.` }
}
