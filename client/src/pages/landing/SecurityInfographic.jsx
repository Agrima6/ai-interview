import { AppWindow, ClipboardX, KeyRound, Lock, MonitorUp, ShieldCheck, Users, Check, Fingerprint, Eye, Archive } from 'lucide-react'
import useInView from './useInView'

// "Enterprise security": a shield in the middle, six safeguards around it, the life of an interview in three stages, and a live
// integrity monitor ticking over. Every item here is something the product really does.
const NODES = [
    { icon: Users, t: 'Single-person check', d: 'Flags a second face in frame' },
    { icon: AppWindow, t: 'Window lock', d: 'Logs every tab or app switch' },
    { icon: ClipboardX, t: 'Anti-paste monitor', d: 'Flags pasted answers or notes' },
    { icon: MonitorUp, t: 'Screen share', d: 'Whole screen shared, with snapshots as evidence' },
    { icon: Lock, t: 'Encrypted storage', d: 'Recordings and reports at rest' },
    { icon: KeyRound, t: 'Access control', d: 'Role-based, and each organization sees only its own data' },
]
const STAGES = [
    { icon: Fingerprint, t: 'Before', d: 'Invite-only access: a personal link, and a check that the camera, microphone and screen work.' },
    { icon: Eye, t: 'During', d: 'Live integrity checks. Warnings first, then the session ends by itself, and every flag is logged.' },
    { icon: Archive, t: 'After', d: 'The report keeps the evidence: flags, snapshots and the recording, behind controlled access.' },
]
const CHECKS = ['Camera active', 'Microphone active', 'One person in frame', 'Screen shared', 'No window switch', 'No pasted text']

export default function SecurityInfographic() {
    const [ref, seen] = useInView(0.2)
    return (
        <section id="security" className={`sec${seen ? ' is-in' : ''}`} ref={ref} aria-labelledby="sec-h">
            <div aria-hidden="true" className="sec-glow a" /><div aria-hidden="true" className="sec-glow b" />
            <div className="sec-wrap pad">
                <div className="sec-grid">
                    <div className="sec-copy">
                        <p className="sec-eyebrow">ENTERPRISE SECURITY</p>
                        <h2 id="sec-h">A score only matters if the interview was <span className="gt">honest.</span></h2>
                        <p className="sec-lead">Proctoring runs through every session. Data is handled with SOC 2-aligned practices, encrypted storage and controlled access at every layer.</p>
                        <div className="sec-monitor" role="img" aria-label="Live integrity monitor: all checks clear">
                            <div className="sec-mon-h"><span className="dot" />Live integrity monitor<b>Clear</b></div>
                            <ul>{CHECKS.map((c, i) => <li key={c} style={{ '--i': i }}><span className="tick"><Check size={13} aria-hidden="true" /></span>{c}</li>)}</ul>
                            <div className="sec-mon-bar"><i /></div>
                        </div>
                    </div>

                    <div className="sec-diagram" aria-hidden="false">
                        <div className="sec-radar"><span className="sweep" /><span className="r r1" /><span className="r r2" /><span className="r r3" /></div>
                        <div className="sec-shield" role="img" aria-label="Shield"><ShieldCheck size={64} strokeWidth={1.6} aria-hidden="true" /></div>
                        {NODES.map((n, i) => {
                            const Icon = n.icon
                            return (
                                <div key={n.t} className="sec-node" data-side={i % 3 === 0 ? 'c' : i < 3 ? 'r' : 'l'} style={{ '--a': `${-90 + i * 60}deg`, '--i': i, '--R': i % 3 === 0 ? '34cqw' : '30cqw', '--w': i % 3 === 0 ? '27cqw' : '23cqw' }}>
                                    <span className="sec-spoke" />
                                    <div className="sec-card"><span className="sec-ic"><Icon size={20} aria-hidden="true" /></span><div><b>{n.t}</b><small>{n.d}</small></div></div>
                                </div>
                            )
                        })}
                    </div>
                </div>

                <ol className="sec-stages">
                    {STAGES.map(({ icon: Icon, t, d }, i) => (
                        <li key={t} style={{ '--i': i }}><span className="sec-sic"><Icon size={22} aria-hidden="true" /></span><div><h3>{t}</h3><p>{d}</p></div></li>
                    ))}
                </ol>
            </div>
        </section>
    )
}
