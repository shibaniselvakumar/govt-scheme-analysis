import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  HelpCircle,
  FileSearch,
  Fingerprint,
  Layers,
  LockKeyhole,
  Route,
  Scale,
  ScanLine,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { cx } from '../../lib/cx'

const PROMPTS = [
  'Farmer in Maharashtra',
  'Student from Bihar',
  'Woman entrepreneur',
  'Senior citizen',
  'Construction worker',
]

const JOURNEY = [
  {
    icon: UserRound,
    title: 'Build your profile',
    description: 'A short eligibility profile covering identity, location, livelihood, and income.',
    to: '/profile',
  },
  {
    icon: Search,
    title: 'Discover schemes',
    description: 'Semantic retrieval over the government scheme corpus, ranked for your circumstances.',
    to: '/relevant-schemes',
  },
  {
    icon: Scale,
    title: 'Check eligibility',
    description: 'Structured rules are evaluated against your profile, with reasons shown for every result.',
    to: '/eligible-schemes',
  },
  {
    icon: FileSearch,
    title: 'Resolve evidence',
    description: 'Documents are read, values compared, and conflicts explained before any decision is made.',
    to: '/documents',
  },
  {
    icon: Route,
    title: 'Follow guidance',
    description: 'A document checklist and application plan, released only when the evidence is resolved.',
    to: '/guidance',
  },
]

const PIPELINE = [
  {
    step: '01',
    title: 'Understand the citizen',
    description: 'Profile facts are structured, not treated as free text.',
    icon: Fingerprint,
  },
  {
    step: '02',
    title: 'Retrieve and rank schemes',
    description: 'Relevant schemes are retrieved, then checked against eligibility rules.',
    icon: Layers,
  },
  {
    step: '03',
    title: 'Interpret the evidence',
    description: 'OCR values carry a source, confidence, and time period.',
    icon: ScanLine,
  },
  {
    step: '04',
    title: 'Adapt the next step',
    description: 'Clarify, re-evaluate, or continue — based on what the evidence shows.',
    icon: Route,
  },
]

const EVIDENCE_STATES = [
  { label: 'Agree', description: 'Profile and document values match within tolerance.', tone: 'success' },
  { label: 'Minor difference', description: 'A benign variation, such as a one-year age difference.', tone: 'info' },
  { label: 'Conflict', description: 'Values differ enough to change eligibility and need clarification.', tone: 'danger' },
  { label: 'Not comparable', description: 'The document describes a different person or period, so it is not assumed.', tone: 'warning' },
]

export default function HomeCitizen() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  const start = (event) => {
    event?.preventDefault()
    navigate('/profile', { state: { intent: query.trim() || null } })
  }

  return (
    <div className="overflow-hidden">
      {/* HERO */}
      <section className="relative border-b border-ink-100 bg-white">
        <div className="pointer-events-none absolute inset-0 surface-grid opacity-[0.55]" />
        <div className="pointer-events-none absolute -right-40 top-0 h-[520px] w-[520px] rounded-full bg-teal-100/40 blur-3xl" />
        <div className="container-page relative py-16 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white/80 px-3 py-1.5 shadow-soft">
                <Sparkles className="h-3.5 w-3.5 text-teal-600" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-500">
                  Agentic citizen assistance
                </span>
              </div>

              <h1 className="mt-6 max-w-[16ch] text-[2.65rem] leading-[1.05] tracking-[-0.035em] text-ink-950 sm:text-6xl lg:text-[4.1rem]">
                Government support,
                <span className="block text-primary-800">matched to your life.</span>
              </h1>

              <p className="mt-6 max-w-xl text-[16px] leading-relaxed text-ink-500">
                SchemeLens discovers welfare schemes you may qualify for, explains the eligibility decision, reads
                your documents, and adapts when something needs clarification.
              </p>

              <form onSubmit={start} className="mt-8 max-w-xl">
                <div className="rounded-2xl border border-ink-200 bg-white p-2 shadow-card">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                      <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="e.g. small farmer in Maharashtra"
                        aria-label="Describe your situation"
                        className="h-11 w-full rounded-xl border-0 bg-transparent pl-10 pr-3 text-[13.5px] text-ink-900 placeholder:text-ink-400 focus:ring-0"
                      />
                    </div>
                    <Button type="submit" size="lg" className="shrink-0">
                      Find schemes
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-ink-400">Try:</span>
                  {PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setQuery(prompt)}
                      className="rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-medium text-ink-500 transition hover:border-primary-200 hover:text-primary-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </form>

              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-ink-500">
                <span className="inline-flex items-center gap-1.5">
                  <LockKeyhole className="h-3.5 w-3.5 text-teal-600" /> Private by default
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="h-3.5 w-3.5 text-teal-600" /> Explainable decisions
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UserRound className="h-3.5 w-3.5 text-teal-600" /> You approve every step
                </span>
              </div>
            </div>

            {/* ASSISTANT PANEL */}
            <div className="lg:col-span-5">
              <div className="relative">
                <div className="absolute -inset-3 -z-10 rounded-[2rem] border border-ink-100 bg-surface-tint/60" />
                <div className="overflow-hidden rounded-3xl border border-ink-200 bg-white shadow-lift">
                  <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-900 text-white">
                        <Layers className="h-4 w-4" strokeWidth={1.9} />
                      </span>
                      <div>
                        <p className="text-[12.5px] font-semibold text-ink-900">A visible chain of reasoning</p>
                        <p className="text-[10.5px] text-ink-400">Not a black box</p>
                      </div>
                    </div>
                    <Badge tone="teal" dot>Adaptive</Badge>
                  </div>

                  <ol className="relative px-5 py-4">
                    <span className="absolute bottom-8 left-[33px] top-8 w-px bg-ink-100" aria-hidden="true" />
                    {PIPELINE.map((item, index) => {
                      const Icon = item.icon
                      return (
                        <li key={item.step} className="relative flex gap-3.5 py-2.5">
                          <span
                            className={cx(
                              'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                              index === 2
                                ? 'border-teal-200 bg-teal-50 text-teal-700'
                                : 'border-ink-100 bg-white text-ink-400',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 text-[12px] font-semibold text-ink-800">
                              <span className="font-mono text-[9.5px] font-medium text-ink-300">{item.step}</span>
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{item.description}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ol>

                  <div className="border-t border-ink-100 bg-surface-tint/60 px-5 py-3">
                    <p className="flex items-center gap-1.5 text-[10.5px] text-ink-500">
                      <HelpCircle className="h-3.5 w-3.5 text-ink-400" />
                      Every confirmed event is inspectable in System activity.
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-ink-100 bg-white/90 px-4 py-3 shadow-soft">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                    <Scale className="h-4 w-4" />
                  </span>
                  <p className="text-[11px] leading-relaxed text-ink-500">
                    <span className="font-semibold text-ink-700">Uncertainty is a first-class state.</span> If the
                    evidence cannot support a safe decision, the difference is shown plainly and the affected
                    schemes are marked unresolved — never guessed.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* JOURNEY */}
      <section className="bg-surface py-16 lg:py-20">
        <div className="container-page">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow">One connected journey</p>
              <h2 className="mt-2 max-w-2xl text-display-md text-ink-950">
                Five steps, with a workspace that changes to fit the task.
              </h2>
            </div>
            <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary-700 hover:text-primary-800">
              Open my journey <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {JOURNEY.map((item, index) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.title}
                  to={item.to}
                  className="group relative flex flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-soft transition duration-300 hover:-translate-y-1 hover:border-ink-200 hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-tint text-primary-700 transition group-hover:bg-primary-50">
                      <Icon className="h-4 w-4" strokeWidth={1.9} />
                    </span>
                    <span className="font-mono text-[10px] text-ink-300">{String(index + 1).padStart(2, '0')}</span>
                  </div>
                  <h3 className="mt-4 text-[13.5px] font-semibold text-ink-900">{item.title}</h3>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">{item.description}</p>
                  <ArrowRight className="mt-4 h-3.5 w-3.5 text-ink-300 transition group-hover:translate-x-1 group-hover:text-primary-600" />
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* DIFFERENTIATORS */}
      <section className="border-y border-ink-100 bg-white py-16 lg:py-20">
        <div className="container-page">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="eyebrow">Why it feels different</p>
              <h2 className="mt-2 text-display-md text-ink-950">
                The intelligence is in the experience, not the copy.
              </h2>
              <p className="mt-4 max-w-md text-[14px] leading-relaxed text-ink-500">
                Each screen renders what the backend actually knows — including when it does not know enough.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
              {[
                {
                  icon: Scale,
                  title: 'Explainable eligibility',
                  body: 'Every eligible or rejected result can show the rule that passed or failed. No opaque score.',
                },
                {
                  icon: FileSearch,
                  title: 'Evidence you can inspect',
                  body: 'OCR values keep their source, confidence, and time period. Profile values are never silently overwritten.',
                },
                {
                  icon: Route,
                  title: 'Adaptive next steps',
                  body: 'A conflict opens clarification. Confirmed values trigger a selective re-evaluation, and anything the rules cannot verify is marked unresolved instead of blocking you.',
                },
                {
                  icon: LockKeyhole,
                  title: 'Guidance gated on truth',
                  body: 'Application guidance is released once the backend completes the evidence check and the required documents are complete. Unresolved schemes stay visible without blocking you.',
                },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="rounded-2xl border border-ink-100 bg-surface-tint/40 p-5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-100 bg-white text-teal-700">
                      <Icon className="h-4 w-4" strokeWidth={1.9} />
                    </span>
                    <h3 className="mt-3.5 text-[13.5px] font-semibold text-ink-900">{item.title}</h3>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-500">{item.body}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* EVIDENCE STATES */}
      <section className="bg-surface py-16 lg:py-20">
        <div className="container-page">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <p className="eyebrow">Built for real-world uncertainty</p>
              <h2 className="mt-2 text-display-md text-ink-950">
                A document is not automatically the truth.
              </h2>
              <p className="mt-4 max-w-lg text-[14px] leading-relaxed text-ink-500">
                SchemeLens compares your declared profile with extracted document values, then explains whether a
                difference is harmless, decision-relevant, or impossible to compare.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Badge tone="success" dot>Agree</Badge>
                <Badge tone="info" dot>Minor difference</Badge>
                <Badge tone="danger" dot>Conflict</Badge>
                <Badge tone="warning" dot>Not comparable</Badge>
              </div>
              <Link
                to="/documents"
                className="mt-7 inline-flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-[12.5px] font-semibold text-ink-700 shadow-soft transition hover:border-ink-300"
              >
                See the evidence workspace <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="space-y-2">
              {EVIDENCE_STATES.map((state, index) => (
                <div
                  key={state.label}
                  className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-4 shadow-soft"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-ink-100 bg-surface-tint font-mono text-[9.5px] text-ink-400">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12.5px] font-semibold text-ink-800">{state.label}</p>
                      <Badge tone={state.tone}>{state.tone === 'danger' ? 'Needs action' : state.tone === 'warning' ? 'Needs review' : 'Recorded'}</Badge>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">{state.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-white pb-4 pt-6">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-3xl border border-primary-900/10 bg-primary-950 px-6 py-10 text-white sm:px-10 lg:px-14">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-teal-500/20 blur-3xl" />
            <div className="pointer-events-none absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-primary-500/20 blur-3xl" />
            <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary-200">
                  Start with one profile
                </p>
                <h2 className="mt-2 max-w-xl text-[1.9rem] leading-tight tracking-[-0.025em]">
                  Find out what you qualify for — and exactly what to do next.
                </h2>
                <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-primary-200/80">
                  It takes a few minutes. You can review every value before anything is used for an application.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/profile">
                  <Button size="lg" className="bg-white text-primary-950 hover:bg-primary-50">
                    Build my profile <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/dashboard">
                  <Button size="lg" variant="ghost" className="text-primary-100 hover:bg-white/10 hover:text-white">
                    View my journey
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
