import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReportModel, bandOf, recommendationOf, integrityOf } from '../src/utils/reportModel.js'

const candidate = {
    aiScore: 72.4, malpracticeFlags: 0,
    agentReport: {
        competency_scores: { technical_depth: 81, communication: 48, problem_solving: 66 },
        content: {
            answered_questions: 2, asked_questions: 3,
            overall: { recommendation: 'strong_hire', summary: 'Solid.', key_strengths: ['A'], key_gaps: ['B'] },
            questions: [
                { question_id: 'intro', kind: 'introduction', question: 'Tell me about yourself', candidate_answer: 'Hi', content_score: {} },
                { question_id: 'q1', question: 'HashMap?', candidate_answer: 'It hashes.', content_score: { score: 84.6 }, communication_score: { score: 70 } },
                { question_id: 'q2', question: 'Rate limiter?', candidate_answer: '', answered: false, content_score: {} },
                { question_id: 'q3', question: 'Debugging?', candidate_answer: 'Heap dump.', content_score: { score: 41 }, communication_score: { score: 50 } },
            ],
        },
    },
}

test('bands follow the 70 / 50 thresholds used everywhere in the product', () => {
    assert.equal(bandOf(70), 'strong'); assert.equal(bandOf(69.9), 'adequate'); assert.equal(bandOf(50), 'adequate'); assert.equal(bandOf(49), 'weak')
})
test('the model rounds scores, ignores the introduction and unanswered questions in best/weakest', () => {
    const m = buildReportModel(candidate)
    assert.equal(m.score, 72); assert.equal(m.band, 'strong')
    assert.equal(m.bestQuestion.id, 'q1'); assert.equal(m.weakestQuestion.id, 'q3')
    assert.equal(m.avgComm, 60)
    assert.equal(m.questions.find((q) => q.id === 'q2').answered, false)
    assert.deepEqual(m.competencies.map((c) => c.key), ['technical_depth', 'problem_solving', 'communication'])
    assert.equal(m.competencies[2].band, 'weak')
})
test('recommendations are humanised and unknown ones still read well', () => {
    assert.deepEqual(recommendationOf('strong_hire'), { key: 'strong_hire', label: 'Strong hire', tone: 'success' })
    assert.equal(recommendationOf('no_hire').tone, 'danger')
    assert.equal(recommendationOf('very_odd_value').label, 'Very odd value')
    assert.equal(recommendationOf(''), null)
})
test('a candidate without a report still produces an empty, safe model', () => {
    const m = buildReportModel({ name: 'X' })
    assert.equal(m.score, null); assert.deepEqual(m.questions, []); assert.equal(m.recommendation, null); assert.equal(m.integrity.label, 'Clean')
})
test('integrity wording never claims guilt', () => {
    assert.equal(integrityOf(1).tone, 'warning'); assert.equal(integrityOf(5).tone, 'danger'); assert.match(integrityOf(5).note, /review/i)
})
