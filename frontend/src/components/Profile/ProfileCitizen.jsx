import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BadgeIndianRupee,
  Briefcase,
  Check,
  HelpCircle,
  Info,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'
import api from '../../utils/api'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Panel } from '../ui/Panel'
import { ProgressRing } from '../ui/Progress'
import { cx } from '../../lib/cx'

const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh',
  'Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand',
  'Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur',
  'Meghalaya','Mizoram','Nagaland','Odisha','Punjab',
  'Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura',
  'Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Delhi',
  'Jammu and Kashmir','Ladakh','Puducherry',
]

const OCCUPATIONS = [
  'Farmer','Fisherman','Construction Worker','Small Business Owner',
  'Teacher','Student','Housewife','Daily Wage Worker','Artisan',
  'Self Employed','Other',
]

const fieldGroups = [
  {
    key: 'identity',
    title: 'Identity',
    description: 'Used for age and gender-based scheme rules.',
    icon: UserRound,
  },
  {
    key: 'location',
    title: 'Location',
    description: 'Determines whether central or state-specific schemes apply.',
    icon: MapPin,
  },
  {
    key: 'livelihood',
    title: 'Livelihood',
    description: 'Occupation unlocks livelihood-specific welfare programmes.',
    icon: Briefcase,
  },
  {
    key: 'income',
    title: 'Income',
    description: 'Compared with scheme income ceilings. Annualised internally.',
    icon: BadgeIndianRupee,
  },
]

export default function ProfileCitizen() {
  const navigate = useNavigate()
  const location = useLocation()
  const { userProfile, setUserProfile, addActivity } = useApp()
  const intent = location.state?.intent

  const [formData, setFormData] = useState(() => ({
    name: userProfile?.name || '',
    age: userProfile?.age || '',
    gender: userProfile?.gender || '',
    state: userProfile?.state || '',
    occupation: userProfile?.occupation || '',
    monthly_income: userProfile?.monthly_income || '',
  }))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState('')
  const [demoLoading, setDemoLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [accountMode, setAccountMode] = useState('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const update = (field, value) => {
    setFormData((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const completeness = useMemo(() => {
    const required = ['name', 'age', 'gender', 'state', 'occupation', 'monthly_income']
    const filled = required.filter((key) => String(formData[key] ?? '').trim() !== '').length
    return Math.round((filled / required.length) * 100)
  }, [formData])

  const validate = () => {
    const next = {}
    if (!formData.name.trim()) next.name = 'Enter your full name.'
    if (!formData.age || Number(formData.age) < 1 || Number(formData.age) > 125) {
      next.age = 'Enter a valid age between 1 and 125.'
    }
    if (!formData.gender) next.gender = 'Select a gender.'
    if (!formData.state) next.state = 'Select your state or union territory.'
    if (!formData.occupation) next.occupation = 'Select your occupation.'
    if (formData.monthly_income === '' || Number(formData.monthly_income) < 0) {
      next.monthly_income = 'Enter your monthly income.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (accountMode === 'register' && !validate()) return
    if (!email.trim() || !password || (accountMode === 'register' && password.length < 12)) {
      setServerError(accountMode === 'register' ? 'Enter an email and a password with at least 12 characters.' : 'Enter your email and password.')
      return
    }
    const profile = {
      ...formData,
      name: formData.name.trim(),
      age: Number(formData.age),
      monthly_income: Number(formData.monthly_income),
    }
    setSaving(true)
    setServerError('')
    try {
      // Bound the wait: if the backend or its database is down the request
      // should surface an error instead of leaving the button spinning.
      const hasToken = Boolean(sessionStorage.getItem('schemelens.auth-token.v1'))
      const response = hasToken
        ? await api.post('/api/save-profile', profile, { timeout: 25000 })
        : accountMode === 'register'
          ? await api.post('/api/auth/register', { ...profile, email, password }, { timeout: 25000 })
          : await api.post('/api/auth/login', { email, password }, { timeout: 25000 })
      if (response.data.access_token) sessionStorage.setItem('schemelens.auth-token.v1', response.data.access_token)
      if (response.data.status === 'success' || response.data.access_token) {
        const saved = { ...(response.data.profile || profile), user_id: response.data.profile?.user_id || response.data.user_id }
        setUserProfile(saved)
        setPassword('')
        addActivity({
          id: `profile-${saved.user_id}`,
          kind: 'profile',
          title: 'Eligibility profile saved',
          detail: `${saved.name} · ${saved.state} · ${saved.occupation} · ₹${Number(saved.monthly_income).toLocaleString('en-IN')}/month`,
          timestamp: new Date().toISOString(),
        })
        navigate('/relevant-schemes')
      } else {
        setServerError('The profile could not be saved. Please try again.')
      }
    } catch (error) {
      const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
      setServerError(
        timedOut
          ? 'The profile service took too long to respond. Check that the backend and its database are running, then try again.'
          : error.response?.data?.error || 'Could not reach the profile service. Check that the backend is running.',
      )
    } finally {
      setSaving(false)
    }
  }

  const loadDemoProfile = async () => {
    setDemoLoading(true)
    setServerError('')
    try {
      const response = await api.get('/api/auth/me')
      const user = response.data.profile
      setFormData({
        name: user.name || '',
        age: user.age ?? '',
        gender: user.gender || '',
        state: user.state || '',
        occupation: user.occupation || '',
        monthly_income: user.monthly_income ?? '',
      })
      setErrors({})
      setNotice('Demo profile loaded. Review the values, then save to continue.')
    } catch {
      setServerError('Demo profile is unavailable. You can still enter your details manually.')
    } finally {
      setDemoLoading(false)
    }
  }

  return (
    <div className="bg-surface">
      {/* HEADER */}
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-10 lg:py-12">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <p className="eyebrow">Step 1 · Eligibility profile</p>
              <h1 className="mt-2 max-w-2xl text-display-md text-ink-950">
                Tell us enough to find the right support.
              </h1>
              <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-ink-500">
                This is not a database form. Each answer maps to a specific eligibility rule. You can change any value
                later, and nothing is submitted to a scheme without your review.
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-surface-tint/60 p-3 pr-5">
              <ProgressRing value={completeness} size={58} stroke={5}>
                <span className="text-[12px] font-semibold">{completeness}%</span>
              </ProgressRing>
              <div>
                <p className="text-[12px] font-semibold text-ink-800">Profile completeness</p>
                <p className="text-[11px] text-ink-500">6 fields determine your matches</p>
              </div>
            </div>
          </div>

          {intent && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <p className="text-[12.5px] leading-relaxed text-teal-900">
                <span className="font-semibold">Your starting point:</span> “{intent}”. Add the profile details below
                and the discovery step will search from there.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="container-page py-8 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* NARRATIVE */}
          <aside className="lg:col-span-4">
            <div className="space-y-3 lg:sticky lg:top-24">
              <Panel className="p-5">
                <h2 className="text-[14px] font-semibold text-ink-900">How your answers are used</h2>
                <ul className="mt-4 space-y-3.5">
                  {fieldGroups.map((group) => {
                    const Icon = group.icon
                    return (
                      <li key={group.key} className="flex gap-3">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-ink-100 bg-surface-tint text-primary-700">
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </span>
                        <div>
                          <p className="text-[12px] font-semibold text-ink-800">{group.title}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{group.description}</p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </Panel>

              <div className="rounded-2xl border border-ink-100 bg-white p-5">
                <div className="flex items-center gap-2 text-[12px] font-semibold text-ink-800">
                  <ShieldCheck className="h-4 w-4 text-teal-600" /> What happens next
                </div>
                <ol className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-ink-500">
                  <li className="flex gap-2"><span className="font-mono text-[10px] text-ink-300">01</span>We retrieve relevant schemes from the indexed corpus.</li>
                  <li className="flex gap-2"><span className="font-mono text-[10px] text-ink-300">02</span>Structured eligibility rules are evaluated against this profile.</li>
                  <li className="flex gap-2"><span className="font-mono text-[10px] text-ink-300">03</span>You choose which eligible schemes to take forward.</li>
                </ol>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-ink-100 bg-surface-tint/60 px-4 py-3">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                <p className="text-[11px] leading-relaxed text-ink-500">
                  Your profile is stored so you can return to it. No scheme application is submitted automatically.
                </p>
              </div>
            </div>
          </aside>

          {/* FORM */}
          <div className="lg:col-span-8">
            <form onSubmit={handleSubmit} noValidate>
              <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-900">Eligibility profile</h2>
                    <p className="mt-0.5 text-[11.5px] text-ink-500">Your account securely saves this eligibility profile.</p>
                  </div>
                  {sessionStorage.getItem('schemelens.auth-token.v1') && <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={loadDemoProfile}
                    disabled={demoLoading}
                  >
                    {demoLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    Load saved profile
                  </Button>}
                </div>

                <div className="grid gap-4 border-b border-ink-100 bg-surface-tint/40 px-5 py-4 sm:grid-cols-2 sm:px-6">
                  <label className="block text-[12px] font-medium text-ink-700" htmlFor="account-email">
                    Email
                    <input id="account-email" type="email" autoComplete="email" className="field mt-1" value={email} onChange={(event) => setEmail(event.target.value)} required />
                  </label>
                  <label className="block text-[12px] font-medium text-ink-700" htmlFor="account-password">
                    Password
                    <input id="account-password" type="password" autoComplete={accountMode === 'register' ? 'new-password' : 'current-password'} className="field mt-1" value={password} onChange={(event) => setPassword(event.target.value)} minLength={accountMode === 'register' ? 12 : undefined} required />
                    <span className="mt-1 block text-[10px] text-ink-400">{accountMode === 'register' ? 'At least 12 characters.' : 'Use your account password.'}</span>
                  </label>
                  {!sessionStorage.getItem('schemelens.auth-token.v1') && (
                    <button type="button" className="text-left text-[11px] font-medium text-primary-700 underline sm:col-span-2" onClick={() => setAccountMode((mode) => mode === 'register' ? 'login' : 'register')}>
                      {accountMode === 'register' ? 'Already have an account? Sign in.' : 'New to SchemeLens? Create an account.'}
                    </button>
                  )}
                </div>

                {notice && (
                  <div role="status" className="border-b border-teal-100 bg-teal-50 px-5 py-2.5 text-[12px] text-teal-800 sm:px-6">
                    {notice}
                  </div>
                )}
                {serverError && (
                  <div role="alert" className="border-b border-rose-100 bg-rose-50 px-5 py-2.5 text-[12px] text-rose-700 sm:px-6">
                    {serverError}
                  </div>
                )}

                <div className="space-y-7 px-5 py-6 sm:px-6">
                  {/* IDENTITY */}
                  <section>
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-tint font-mono text-[10px] text-ink-400">01</span>
                      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-500">Identity</h3>
                    </div>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="name" className="label">Full name</label>
                        <input
                          id="name"
                          className={cx('field', errors.name && 'field-error')}
                          value={formData.name}
                          onChange={(event) => update('name', event.target.value)}
                          placeholder="As printed on official documents"
                          autoComplete="name"
                        />
                        {errors.name && <p className="mt-1 text-[11px] text-rose-600">{errors.name}</p>}
                      </div>
                      <div>
                        <label htmlFor="age" className="label">Age</label>
                        <input
                          id="age"
                          type="number"
                          min="1"
                          max="125"
                          className={cx('field tabular', errors.age && 'field-error')}
                          value={formData.age}
                          onChange={(event) => update('age', event.target.value)}
                          placeholder="e.g. 42"
                        />
                        {errors.age && <p className="mt-1 text-[11px] text-rose-600">{errors.age}</p>}
                      </div>
                    </div>

                    <div className="mt-4">
                      <span className="label">Gender</span>
                      <div className="mt-1.5 grid grid-cols-3 gap-2">
                        {['Male', 'Female', 'Other'].map((option) => {
                          const selected = formData.gender === option
                          return (
                            <button
                              key={option}
                              type="button"
                              onClick={() => update('gender', option)}
                              aria-pressed={selected}
                              className={cx(
                                'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[12.5px] font-medium transition',
                                selected
                                  ? 'border-primary-300 bg-primary-50 text-primary-800'
                                  : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300',
                              )}
                            >
                              {selected && <Check className="h-3.5 w-3.5" />}
                              {option}
                            </button>
                          )
                        })}
                      </div>
                      {errors.gender && <p className="mt-1 text-[11px] text-rose-600">{errors.gender}</p>}
                    </div>
                  </section>

                  <div className="divider" />

                  {/* LOCATION + LIVELIHOOD */}
                  <section>
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-tint font-mono text-[10px] text-ink-400">02</span>
                      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-500">Location & livelihood</h3>
                    </div>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="state" className="label">State / union territory</label>
                        <select
                          id="state"
                          className={cx('field', errors.state && 'field-error')}
                          value={formData.state}
                          onChange={(event) => update('state', event.target.value)}
                        >
                          <option value="">Select your state</option>
                          {INDIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                        </select>
                        {errors.state && <p className="mt-1 text-[11px] text-rose-600">{errors.state}</p>}
                        <p className="hint">State schemes are checked alongside central schemes.</p>
                      </div>
                      <div>
                        <label htmlFor="occupation" className="label">Occupation</label>
                        <select
                          id="occupation"
                          className={cx('field', errors.occupation && 'field-error')}
                          value={formData.occupation}
                          onChange={(event) => update('occupation', event.target.value)}
                        >
                          <option value="">Select your occupation</option>
                          {OCCUPATIONS.map((occupation) => <option key={occupation} value={occupation}>{occupation}</option>)}
                        </select>
                        {errors.occupation && <p className="mt-1 text-[11px] text-rose-600">{errors.occupation}</p>}
                        <p className="hint">Choose the closest match if your work is seasonal.</p>
                      </div>
                    </div>
                  </section>

                  <div className="divider" />

                  {/* INCOME */}
                  <section>
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-tint font-mono text-[10px] text-ink-400">03</span>
                      <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-500">Household income</h3>
                    </div>
                    <div className="mt-3 max-w-sm">
                      <label htmlFor="income" className="label">Your monthly income</label>
                      <div className="relative mt-1.5">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-medium text-ink-400">₹</span>
                        <input
                          id="income"
                          type="number"
                          min="0"
                          className={cx('field tabular pl-7', errors.monthly_income && 'field-error')}
                          value={formData.monthly_income}
                          onChange={(event) => update('monthly_income', event.target.value)}
                          placeholder="e.g. 18000"
                        />
                      </div>
                      {errors.monthly_income && <p className="mt-1 text-[11px] text-rose-600">{errors.monthly_income}</p>}
                      <p className="hint">
                        Use your personal monthly income. The system annualises it internally for comparison with
                        scheme ceilings and certificates.
                      </p>
                    </div>
                  </section>
                </div>

                <div className="flex flex-col gap-3 border-t border-ink-100 bg-surface-tint/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-500">
                    <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                    You will see every scheme result before choosing to continue.
                  </p>
                  <Button type="submit" size="lg" disabled={saving} className="shrink-0">
                    {saving ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /> Saving profile…</>
                    ) : (
                      <>Discover my schemes <ArrowRight className="h-4 w-4" /></>
                    )}
                  </Button>
                </div>
              </Panel>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
