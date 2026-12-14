import { Link } from 'react-router-dom'
import { ArrowRight, Check, ChevronDown, Eye, Layers, Lock, Search, ShieldCheck, Sparkles, Target } from 'lucide-react'
import { IMG } from '../landing/landingAssets'

const MARQUEE = ['Keyword and skill match', 'Job title and level', 'Years of experience', 'Parsing and layout', 'Action verbs', 'Numbers in your bullets', 'Contact details', 'Section headings', 'Skills shown in context', 'Education fit', 'Date formats', 'Filler phrases']

export const Marquee = () => (
    <div className="at-mq" aria-label="What is checked"><div className="at-mq-track">{[...MARQUEE, ...MARQUEE].map((m, i) => <span key={i} aria-hidden={i >= MARQUEE.length}>{m}</span>)}</div></div>
)

export const CheckBento = () => (
    <section className="at-sec at-bento" aria-labelledby="bento-h">
        <div className="at-wrap">
            <div className="at-center" data-rv="0"><span className="at-eyebrow"><b>What we check</b>Six things that decide who gets seen</span><h2 id="bento-h" className="at-h2" style={{ marginTop: 22 }}>One report. <span className="gt">Every reason.</span></h2><p className="at-lead">No mystery number. Each part of your score has a plain explanation and a fix.</p></div>
            <div className="bento">
                <div className="bc dark s7" data-rv="0">
                    <h3>Keywords, the way a recruiter searches</h3>
                    <p>Recruiters filter by skills and titles. We find every skill the job names, under every spelling (Postgres, PostgreSQL, "Node" and "Node.js"), and show which are required.</p>
                    <div className="bv"><div className="chips">{[['Node.js', 'ok'], ['PostgreSQL', 'ok'], ['Docker', 'ok'], ['TypeScript', 'part'], ['Kubernetes', 'no'], ['Kafka', 'no']].map(([n, c]) => <span key={n} className={`chip ${c}`}>{c === 'ok' ? <Check size={14} /> : null}{n}</span>)}</div></div>
                </div>
                <div className="bc tint s5" data-rv="100">
                    <h3>Can a system read it?</h3>
                    <p>Columns, tables, text boxes and icon fonts can scramble your sections.</p>
                    <div className="bv ticks">{[['One column', ''], ['Standard headings', ''], ['Dates in one format', ''], ['Text inside a table', 'w']].map(([t, w]) => <div key={t} className={w}>{w ? <Eye size={18} /> : <Check size={18} />}{t}</div>)}</div>
                </div>
                <div className="bc s4" data-rv="0">
                    <h3>Bullets that sell</h3>
                    <p>Weak openings and missing numbers, with a way to start each one.</p>
                    <div className="bv diff"><div className="was">Responsible for the checkout flow</div><div className="now">Owned the checkout flow used by 50,000 orders a month</div></div>
                </div>
                <div className="bc s4" data-rv="100">
                    <h3>Title and level</h3>
                    <p>Do your titles and seniority look like the role you are applying for?</p>
                    <div className="bv ticks"><div><Target size={18} />Senior Backend Engineer</div><div><Layers size={18} />Senior Software Engineer</div><div><Check size={18} />Level matches</div></div>
                </div>
                <div className="bc s4" data-rv="200">
                    <h3>Years that add up</h3>
                    <p>Overlapping jobs are counted once and internships count for less, as a system would.</p>
                    <div className="bv"><div className="meter" style={{ marginTop: 26 }}><i style={{ width: '78%' }} /><u style={{ left: '55%' }} data-l="5+ asked" /></div></div>
                </div>
                <div className="bc dark s12" style={{ gridColumn: 'span 12', display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }} data-rv="0">
                    <span style={{ width: 56, height: 56, borderRadius: 18, background: 'linear-gradient(135deg,#A3123A,#E94B6A)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}><Lock size={26} /></span>
                    <div style={{ flex: '1 1 420px' }}><h3>Private by design</h3><p>Your resume is read and scored inside your browser tab. It is not uploaded, stored or shared, and there is nothing to sign up for.</p></div>
                </div>
            </div>
        </div>
    </section>
)

export const Truths = () => (
    <section className="at-sec at-truth" style={{ background: 'linear-gradient(180deg,#FFF7F5,#fff)' }} aria-labelledby="truth-h">
        <div className="at-wrap">
            <div className="at-center" data-rv="0"><span className="at-eyebrow"><b>Straight talk</b>What an ATS really is</span><h2 id="truth-h" className="at-h2" style={{ marginTop: 22 }}>An ATS is a <span className="gt">search engine</span> for resumes.</h2></div>
            <div className="truth">
                {[[Search, 'It stores and searches', 'Most applicant tracking systems keep every application in a database that recruiters search and filter. There is rarely one universal score for your resume.'], [Sparkles, 'Words decide who is found', 'Recruiters search for skills and job titles. If the words are not in your resume, in the form a person would type them, you do not come up.'], [ShieldCheck, 'Parsing can hide you', 'When a system cannot read your sections or dates, details land in the wrong fields or go missing. A simple layout keeps you searchable.']].map(([I, t, d], i) => (
                    <div className="tr" key={t} data-rv={i * 110}><I size={30} color="#A3123A" /><h3 style={{ marginTop: 14 }}>{t}</h3><p>{d}</p></div>
                ))}
            </div>
        </div>
    </section>
)

const FAQS = [
    ['Is my resume uploaded or stored anywhere?', 'No. The file is opened and scored inside your browser tab. It is not sent to our servers, saved, or shared, and closing the tab clears it.'],
    ['Is this the same score a company\'s ATS would give me?', 'No, and nobody can promise that. Employers use many different systems and most do not publish a score. This checker estimates how well your resume fits a specific job and how easily a system can read it, and shows every reason so you can act on it.'],
    ['Which file type is best?', 'A text-based PDF or a DOCX file. Avoid scanned pages, photos of a resume, and "print to image" files, because there is no text for a system to read.'],
    ['Should I copy keywords from the job description?', 'Use the same words for skills you really have, and show them in a bullet that says what you did. Do not list skills you lack and do not hide text in white. Recruiters notice, and interviews expose it.'],
    ['How are keywords weighted?', 'Skills the job lists as required count more than preferred ones, and skills it repeats or puts in the title count more again. Showing a skill in a job or project counts fully, listing it only in a skills section counts less, and a close alternative counts partly.'],
    ['Do I need a different resume for every job?', 'Keep one honest master resume and adjust the summary, the order of your skills and your top bullets for each role. The checker shows what that job cares about most.'],
    ['Does it work outside software jobs?', 'Yes. It knows skills across engineering, manufacturing, operations, finance, HR, sales and marketing as well as software, and it also picks up repeated phrases from the job ad that are not in its list.'],
    ['Why does a two-column layout lower my score?', 'Some systems read across a page line by line, so text from two columns gets mixed together. A single column reads the same everywhere.'],
]
export const Faq = () => (
    <section id="faq" className="at-sec at-faq" aria-labelledby="faq-h">
        <div className="at-wrap">
            <div className="at-center" data-rv="0"><span className="at-eyebrow"><b>FAQ</b>Good questions</span><h2 id="faq-h" className="at-h2" style={{ marginTop: 22 }}>Answers, <span className="gt">without the hype.</span></h2></div>
            <div className="faq">{FAQS.map(([q, a], i) => <details className="qa" key={q} data-rv={Math.min(i, 3) * 60}><summary>{q}<ChevronDown size={22} aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
        </div>
    </section>
)

export const CtaBand = () => (
    <section className="at-sec at-cta2" style={{ paddingTop: 20 }}>
        <div className="at-wrap">
            <div className="at-ctaband" data-rv="0">
                <h2>Resume sorted? Now rehearse the interview.</h2>
                <p>WorkmateIQ's AI interviewer asks role-specific questions drawn from your resume and gives you a scored report on what to improve.</p>
                <Link to="/register" className="btn2">Start practising free <ArrowRight size={18} aria-hidden="true" /></Link>
                <Link to="/#product" className="btn2 ghost">See the product</Link>
            </div>
        </div>
    </section>
)

export const Foot = () => (
    <footer className="at-foot">
        <div className="at-wrap">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 700, color: '#1F1417' }}><img src={IMG.logo} alt="" width="28" height="28" style={{ borderRadius: '50%' }} />WorkmateIQ</span>
            <div><Link to="/">Home</Link><Link to="/login">Log in</Link><Link to="/register">Join now</Link></div>
            <span>Your resume stays in your browser.</span>
        </div>
    </footer>
)
