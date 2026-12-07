import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Filter,
  Layers,
  Loader2,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import api from '../../utils/api'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState, Skeleton } from '../ui/EmptyState'
import SchemeDetailSheet from '../ui/SchemeDetailSheet'
import { cx } from '../../lib/cx'
import { schemeId, schemeName } from '../../lib/workflow'

const SUGGESTIONS = ['Education', 'Health', 'Agriculture', 'Housing', 'Women', 'Disability', 'Pension']

const FILTERS = [
  { key: 'all', label: 'All results' },
  { key: 'eligible', label: 'Matches profile' },
  { key: 'review', label: 'Needs review' },
]

export default function RelevantSchemesDisplay() {
  const navigate = useNavigate()
  const { userProfile, setSystemSnapshot, setEligibleSchemes, setDiscovery, addActivity } = useApp()

  const [schemes, setSchemes] = useState([])
  const [eligible, setEligible] = useState([])
  const [rejected, setRejected] = useState([])
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [lastQuery, setLastQuery] = useState('all')
  const [error, setError] = useState('')
  const [matchFilter, setMatchFilter] = useState('all')
  const [category, setCategory] = useState('all')
  const [selectedScheme, setSelectedScheme] = useState(null)

  const eligibleIds = useMemo(() => new Set(eligible.map(schemeId)), [eligible])
  const rejectedIds = useMemo(() => new Set(rejected.map(schemeId)), [rejected])
  const fatalError = Boolean(error) && schemes.length === 0 && !loading

  const runSearch = async (searchQuery = '') => {
    setSearching(true)
    setError('')
    try {
      const response = await api.post('/api/search-schemes', {
        query: searchQuery || 'all',
        userProfile,
      })
      const top = response.data.top_schemes || []
      const eligibleResults = response.data.eligible_schemes || []
      const rejectedResults = response.data.rejected_schemes || []
      setSchemes(top)
      setEligible(eligibleResults)
      setRejected(rejectedResults)
      setEligibleSchemes(eligibleResults)
      setSystemSnapshot(response.data._system || null)
      setDiscovery({
        topSchemes: top,
        eligibleSchemes: eligibleResults,
        rejectedSchemes: rejectedResults,
        query: searchQuery || 'all',
        updatedAt: new Date().toISOString(),
      })
      setLastQuery(searchQuery || 'all')
      setCategory('all')
      setMatchFilter('all')
      addActivity({
        kind: 'search',
        title: 'Scheme corpus searched',
        detail: `${top.length} retrieved · ${eligibleResults.length} match your profile · ${rejectedResults.length} did not`,
        timestamp: new Date().toISOString(),
      })
    } catch (err) {
      setError(err.response?.data?.error || 'Scheme discovery could not be completed. Check the backend connection.')
    } finally {
      setLoading(false)
      setSearching(false)
    }
  }

  useEffect(() => {
    runSearch('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const categories = useMemo(() => {
    const counts = new Map()
    schemes.forEach((scheme) => {
      const key = scheme.category || 'Uncategorised'
      counts.set(key, (counts.get(key) || 0) + 1)
    })
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [schemes])

  const visible = useMemo(() => {
    return schemes.filter((scheme) => {
      const id = schemeId(scheme)
      if (category !== 'all' && (scheme.category || 'Uncategorised') !== category) return false
      if (matchFilter === 'eligible' && !eligibleIds.has(id)) return false
      if (matchFilter === 'review' && (eligibleIds.has(id) || rejectedIds.has(id))) return false
      return true
    })
  }, [schemes, category, matchFilter, eligibleIds, rejectedIds])

  const handleSearch = (event) => {
    event?.preventDefault()
    runSearch(query.trim())
  }

  const matchFor = (scheme) => {
    const id = schemeId(scheme)
    if (eligibleIds.has(id)) return 'eligible'
    if (rejectedIds.has(id)) return 'rejected'
    return 'unknown'
  }

  return (
    <div className="bg-surface pb-20">
      {/* HEADER */}
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-9 lg:py-11">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">Step 2 · Scheme discovery</p>
              <h1 className="mt-2 text-display-md text-ink-950">Research schemes, not database rows.</h1>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-500">
                Semantic retrieval finds candidates across the government scheme corpus. Each result is then checked
                against your profile using the scheme’s structured eligibility rules.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {userProfile && (
                <div className="flex items-center gap-2 rounded-xl border border-ink-100 bg-surface-tint/60 px-3 py-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[10px] font-bold text-primary-800">
                    {userProfile.name?.slice(0, 1)?.toUpperCase() || 'P'}
                  </span>
                  <div className="text-[11px] leading-tight">
                    <p className="font-semibold text-ink-800">{userProfile.name}</p>
                    <p className="text-ink-500">
                      {userProfile.state} · {userProfile.occupation}
                    </p>
                  </div>
                  <Link to="/profile" className="ml-1 text-[10.5px] font-semibold text-primary-700 hover:text-primary-800">
                    Edit
                  </Link>
                </div>
              )}
              <Button variant="secondary" size="sm" onClick={() => navigate('/eligible-schemes')}>
                Review eligibility <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <form onSubmit={handleSearch} className="mt-7 max-w-3xl">
            <div className="flex flex-col gap-2 rounded-2xl border border-ink-200 bg-white p-2 shadow-soft sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Refine by topic, life event, or scheme type"
                  aria-label="Refine scheme search"
                  className="h-10 w-full rounded-xl border-0 bg-transparent pl-10 pr-3 text-[13px] text-ink-900 placeholder:text-ink-400 focus:ring-0"
                />
              </div>
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="hidden items-center text-ink-400 hover:text-ink-700 sm:flex"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <Button type="submit" size="md" disabled={searching} className="shrink-0">
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Search
              </Button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-medium text-ink-400">Explore:</span>
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setQuery(suggestion)
                    runSearch(suggestion)
                  }}
                  className="rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-ink-500 transition hover:border-primary-200 hover:text-primary-700"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </form>
        </div>
      </div>

      <div className="container-page pt-6">
        {/* SUMMARY STRIP */}
        {!fatalError && (
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Schemes retrieved', value: schemes.length, tone: 'text-ink-900' },
              { label: 'Match your profile', value: eligible.length, tone: 'text-emerald-700' },
              { label: 'Need closer review', value: Math.max(schemes.length - eligible.length - rejected.length, 0), tone: 'text-amber-700' },
            ].map((stat) => (
              <div key={stat.label} className="flex items-baseline justify-between rounded-xl border border-ink-100 bg-white px-4 py-3 shadow-soft">
                <span className="text-[11.5px] font-medium text-ink-500">{stat.label}</span>
                <span className={cx('tabular text-xl font-semibold', stat.tone)}>{stat.value}</span>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
            <p className="text-[12.5px] text-rose-700">{error}</p>
            <Button size="xs" variant="danger-soft" onClick={() => runSearch(query)}>Retry</Button>
          </div>
        )}

        {!fatalError && (
          <div className="mt-6 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
            {/* FILTERS */}
            <aside className="hidden lg:block">
              <div className="sticky top-24 space-y-4">
                <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-ink-400" />
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Match</h2>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    {FILTERS.map((filter) => (
                      <button
                        key={filter.key}
                        type="button"
                        onClick={() => setMatchFilter(filter.key)}
                        className={cx(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[12px] font-medium transition',
                          matchFilter === filter.key
                            ? 'bg-primary-50 text-primary-800'
                            : 'text-ink-600 hover:bg-ink-50',
                        )}
                      >
                        {filter.label}
                        <span className="tabular text-[10px] text-ink-400">
                          {filter.key === 'all'
                            ? schemes.length
                            : filter.key === 'eligible'
                              ? eligible.length
                              : Math.max(schemes.length - eligible.length - rejected.length, 0)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft">
                  <div className="flex items-center gap-2">
                    <Filter className="h-3.5 w-3.5 text-ink-400" />
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">Category</h2>
                  </div>
                  <div className="mt-2.5 max-h-[340px] space-y-0.5 overflow-y-auto pr-1 scrollbar-thin">
                    <button
                      type="button"
                      onClick={() => setCategory('all')}
                      className={cx(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition',
                        category === 'all' ? 'bg-surface-tint font-semibold text-ink-900' : 'text-ink-500 hover:bg-ink-50',
                      )}
                    >
                      All categories <span className="tabular text-[10px]">{schemes.length}</span>
                    </button>
                    {categories.map(([name, count]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setCategory(name)}
                        className={cx(
                          'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition',
                          category === name ? 'bg-surface-tint font-semibold text-ink-900' : 'text-ink-500 hover:bg-ink-50',
                        )}
                      >
                        <span className="truncate">{name}</span>
                        <span className="tabular text-[10px] text-ink-400">{count}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-ink-100 bg-surface-tint/60 p-3.5">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-600">
                    <Sparkles className="h-3.5 w-3.5 text-teal-600" /> Search context
                  </p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-ink-500">
                    Last query: <span className="font-mono text-[10px] text-ink-700">{lastQuery}</span>. Results are
                    re-checked against your saved profile each time.
                  </p>
                </div>
              </div>
            </aside>

            {/* RESULTS */}
            <div className="min-w-0">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-[12px] text-ink-500">
                  Showing <span className="font-semibold text-ink-800">{visible.length}</span> of {schemes.length} schemes
                  {category !== 'all' && <> in <span className="font-medium text-ink-700">{category}</span></>}
                </p>
                {(category !== 'all' || matchFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => { setCategory('all'); setMatchFilter('all') }}
                    className="text-[11px] font-semibold text-primary-700 hover:text-primary-800"
                  >
                    Clear filters
                  </button>
                )}
              </div>

              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="rounded-2xl border border-ink-100 bg-white p-5">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="mt-3 h-3 w-3/4" />
                      <Skeleton className="mt-2 h-3 w-2/3" />
                    </div>
                  ))}
                  <p className="flex items-center gap-2 pt-2 text-[12px] text-ink-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Retrieving schemes and evaluating rules…
                  </p>
                </div>
              ) : visible.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="No schemes match these filters"
                  description="Try a broader topic or clear the category filter. Your eligibility results remain available in the next step."
                  action={<Button variant="secondary" size="sm" onClick={() => { setCategory('all'); setMatchFilter('all') }}>Clear filters</Button>}
                />
              ) : (
                <div className="space-y-3">
                  {visible.map((scheme, index) => {
                    const match = matchFor(scheme)
                    return (
                      <article
                        key={schemeId(scheme)}
                        className="group rounded-2xl border border-ink-100 bg-white p-4 shadow-soft transition duration-300 hover:border-ink-200 hover:shadow-card sm:p-5"
                      >
                        <div className="flex items-start gap-4">
                          <span className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-100 bg-surface-tint font-mono text-[10.5px] text-ink-400 sm:flex">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {match === 'eligible' ? (
                                <Badge tone="success" dot>Matches profile</Badge>
                              ) : match === 'rejected' ? (
                                <Badge tone="danger" dot>Not eligible</Badge>
                              ) : (
                                <Badge tone="warning" dot>Review in next step</Badge>
                              )}
                              {scheme.category && <Badge tone="neutral">{scheme.category}</Badge>}
                            </div>
                            <h2 className="mt-2 text-[15px] font-semibold leading-snug text-ink-950">
                              {schemeName(scheme)}
                            </h2>
                            <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-500">
                              {scheme.description || 'No description is published for this scheme.'}
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-400">
                              {scheme.ministry && (
                                <span className="inline-flex items-center gap-1">
                                  <Building2 className="h-3 w-3" /> {scheme.ministry}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" /> {scheme.state || 'All India'}
                              </span>
                              {scheme.max_income && (
                                <span className="inline-flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Income cap ₹{scheme.max_income}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0">
                            <Button variant="secondary" size="sm" onClick={() => setSelectedScheme(scheme)}>
                              Details
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-100 bg-white px-4 py-3.5 shadow-soft">
                <div className="flex items-center gap-2 text-[12px] text-ink-500">
                  <Layers className="h-4 w-4 text-ink-400" />
                  <span>
                    <span className="font-semibold text-ink-800">{eligible.length}</span> scheme(s) already pass the
                    structured rules.
                  </span>
                </div>
                <Link to="/eligible-schemes">
                  <Button size="sm">Review eligibility <ArrowRight className="h-3.5 w-3.5" /></Button>
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      <SchemeDetailSheet
        scheme={selectedScheme}
        eligibility={selectedScheme ? matchFor(selectedScheme) : 'unknown'}
        onClose={() => setSelectedScheme(null)}
      />
    </div>
  )
}
