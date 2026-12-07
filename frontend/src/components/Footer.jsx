import { Link } from 'react-router-dom'
import { Focus, ShieldCheck } from 'lucide-react'

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-ink-100 bg-white">
      <div className="container-page py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-900 text-white">
                <Focus className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="text-[15px] font-semibold text-ink-950">SchemeLens</span>
            </div>
            <p className="mt-4 max-w-sm text-[12.5px] leading-relaxed text-ink-500">
              An adaptive, evidence-aware assistant for discovering government welfare schemes and navigating the
              application process with clarity.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-ink-100 bg-surface-tint px-2.5 py-1.5 text-[10.5px] font-medium text-ink-500">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
              You approve every submission. Nothing is sent automatically.
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Journey</h3>
            <ul className="mt-3 space-y-2 text-[12.5px] text-ink-500">
              <li><Link className="transition hover:text-ink-900" to="/profile">Eligibility profile</Link></li>
              <li><Link className="transition hover:text-ink-900" to="/relevant-schemes">Scheme discovery</Link></li>
              <li><Link className="transition hover:text-ink-900" to="/eligible-schemes">Eligibility results</Link></li>
              <li><Link className="transition hover:text-ink-900" to="/documents">Evidence workspace</Link></li>
              <li><Link className="transition hover:text-ink-900" to="/guidance">Application guidance</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Trust</h3>
            <ul className="mt-3 space-y-2 text-[12.5px] text-ink-500">
              <li>Explainable eligibility checks</li>
              <li>Document provenance retained</li>
              <li>Clarifications never overwrite evidence</li>
              <li>Unverified schemes clearly marked, never guessed</li>
            </ul>
            <Link to="/map" className="mt-4 inline-block text-[12px] font-semibold text-primary-700 hover:text-primary-800">
              Explore beneficiary map
            </Link>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-ink-100 pt-6 text-[11px] text-ink-400 md:flex-row">
          <p>© {new Date().getFullYear()} SchemeLens. A research prototype for citizen welfare navigation.</p>
          <p>Final scheme decisions rest with the official issuing authority.</p>
        </div>
      </div>
    </footer>
  )
}
