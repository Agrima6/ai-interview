import React from 'react'
import { CheckCircle2, AlertTriangle, ShieldCheck, ShieldAlert, MessageSquare, ListChecks, Trophy, TrendingDown } from 'lucide-react'
import { Badge } from '../ui'
import { BAND_COLOR, BAND_LABEL } from '../../utils/reportModel'

// Circular score gauge: the number is also printed, so colour is never the only signal.
function ScoreRing({ score, band, size = 112 }) {
  const r = (size - 14) / 2, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(100, score ?? 0))
  const color = band ? BAND_COLOR[band] : 'var(--color-border)'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={score == null ? 'Not evaluated' : `Overall score ${score} out of 100, ${BAND_LABEL[band]}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-border)" strokeWidth="9" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[26px] font-bold leading-none text-ink">{score ?? '—'}</span>
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-text-secondary mt-1">{band ? BAND_LABEL[band] : 'No score'}</span>
      </div>
    </div>
  )
}

function Stat({ icon: Icon, label, value, sub, tone }) {
  const color = tone === 'danger' ? 'var(--color-danger)' : tone === 'warning' ? 'var(--color-warning)' : tone === 'success' ? 'var(--color-success)' : undefined
  return (
    <div className="px-3.5 py-3 min-w-0">
      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-text-secondary"><Icon size={12} /> {label}</div>
      <div className="mt-1 text-[17px] font-bold text-ink leading-tight" style={color ? { color } : undefined}>{value}</div>
      {sub && <div className="text-[11.5px] text-text-secondary truncate">{sub}</div>}
    </div>
  )
}

/** Top of the scorecard: the verdict at a glance (score, recommendation, key numbers) then why. */
export default function ReportOverview({ model }) {
  const m = model
  return (
    <section aria-label="Evaluation overview" className="mb-6 rounded-2xl border border-line bg-card overflow-hidden">
      <div className="p-5 flex flex-col sm:flex-row gap-5 items-start sm:items-center">
        <ScoreRing score={m.score} band={m.band} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[15px] font-bold text-ink">AI interview evaluation</h3>
            {m.recommendation && <Badge variant={m.recommendation.tone}>{m.recommendation.label}</Badge>}
          </div>
          {m.summary && <p className="mt-1.5 text-[13px] text-text-secondary leading-relaxed">{m.summary}</p>}
          {m.reason && <p className="mt-1.5 text-[12.5px] text-ink"><span className="font-semibold">Why: </span>{m.reason}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-line border-t border-line">
        <Stat icon={ListChecks} label="Answered" value={`${m.answered} / ${m.asked}`} sub="questions asked" />
        <Stat icon={MessageSquare} label="Communication" value={m.avgComm == null ? '—' : `${m.avgComm}%`} sub="average across answers" />
        <Stat icon={m.bestQuestion ? Trophy : TrendingDown} label="Best answer" value={m.bestQuestion ? `Q${m.bestQuestion.n} · ${m.bestQuestion.score}%` : '—'} sub={m.weakestQuestion ? `Weakest: Q${m.weakestQuestion.n} · ${m.weakestQuestion.score}%` : undefined} />
        <Stat icon={m.flags ? ShieldAlert : ShieldCheck} label="Integrity" value={m.integrity.label} sub={m.integrity.note} tone={m.integrity.tone} />
      </div>

      {m.competencies.length > 0 && (
        <div className="border-t border-line p-5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-3">Competency breakdown</h4>
          <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-3">
            {m.competencies.map((c) => (
              <li key={c.key}>
                <div className="flex justify-between text-[12.5px] mb-1"><span className="text-ink font-medium">{c.label}</span><span className="font-semibold text-ink">{c.score}%</span></div>
                <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden" role="meter" aria-valuenow={c.score} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.label} ${c.score} percent`}>
                  <div className="h-full rounded-full" style={{ width: `${c.score}%`, background: BAND_COLOR[c.band] }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(m.strengths.length > 0 || m.gaps.length > 0) && (
        <div className="border-t border-line grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-line">
          {m.strengths.length > 0 && (
            <div className="p-5"><p className="text-[12px] font-semibold text-success flex items-center gap-1.5 mb-2"><CheckCircle2 size={13} /> Key strengths</p>
              <ul className="space-y-1.5 text-[12.5px] text-ink">{m.strengths.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-success shrink-0" />{x}</li>)}</ul></div>
          )}
          {m.gaps.length > 0 && (
            <div className="p-5"><p className="text-[12px] font-semibold text-amber-600 flex items-center gap-1.5 mb-2"><AlertTriangle size={13} /> Gaps to probe</p>
              <ul className="space-y-1.5 text-[12.5px] text-ink">{m.gaps.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />{x}</li>)}</ul></div>
          )}
        </div>
      )}
    </section>
  )
}
