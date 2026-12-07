import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Database, UserRound } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { formatCurrency, formatDate, relativeTime, titleCase } from '../../lib/format'
import {
  ActivityList,
  AuthorityNote,
  KeyValueList,
  RawPayload,
  Stat,
  SystemPanel,
  SystemShell,
} from './SystemPrimitives'

const REQUIRED_FIELDS = ['name', 'age', 'gender', 'state', 'occupation', 'monthly_income']

const FIELD_COPY = {
  name: 'Full name',
  age: 'Age',
  gender: 'Gender',
  state: 'State or union territory',
  occupation: 'Occupation',
  monthly_income: 'Monthly income',
}

export default function ProfileSystemView() {
  const { userProfile, activity } = useApp()
  const profileEvents = activity.filter((event) => event.kind === 'profile')

  if (!userProfile) {
    return (
      <SystemShell
        eyebrow="System view · Profile"
        title="No profile has been submitted."
        description="The eligibility schema expects six fields. Nothing is pre-filled or inferred; the inventory below stays empty until the citizen saves a profile."
        badges={<Badge tone="neutral">Profile not saved</Badge>}
        aside={
          <SystemPanel eyebrow="Authority" title="Citizen-supplied data">
            <AuthorityNote>
              Profile values are supplied by the citizen and stored by the backend. The interface does
              not invent a user ID or derive missing attributes.
            </AuthorityNote>
          </SystemPanel>
        }
      >
        <EmptyState
          icon={UserRound}
          title="Awaiting a citizen profile"
          description="Open the profile form to submit the six attributes used by the eligibility rules."
          action={
            <Link to="/profile">
              <Button size="sm">
                Open profile form <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      </SystemShell>
    )
  }

  const filled = REQUIRED_FIELDS.filter(
    (key) => String(userProfile[key] ?? '').trim() !== '',
  )
  const completeness = Math.round((filled.length / REQUIRED_FIELDS.length) * 100)

  const values = [
    { label: FIELD_COPY.name, value: userProfile.name },
    { label: FIELD_COPY.age, value: userProfile.age },
    { label: FIELD_COPY.gender, value: userProfile.gender ? titleCase(userProfile.gender) : '' },
    { label: FIELD_COPY.state, value: userProfile.state },
    { label: FIELD_COPY.occupation, value: userProfile.occupation },
    {
      label: FIELD_COPY.monthly_income,
      value:
        userProfile.monthly_income === undefined || userProfile.monthly_income === ''
          ? ''
          : formatCurrency(userProfile.monthly_income),
    },
    { label: 'Backend user ID', value: userProfile.user_id, mono: true },
  ]

  return (
    <SystemShell
      eyebrow="System view · Profile intake"
      title="One record, six eligibility fields."
      description="The exact values stored for this citizen, with provenance and completion state. Nothing on this page recalculates or normalises the profile."
      badges={
        <>
          <Badge tone="success" dot>
            Profile saved
          </Badge>
          <Badge tone="ink">Backend record</Badge>
        </>
      }
      aside={
        <>
          <SystemPanel icon={BadgeCheck} eyebrow="Completeness" title={`${completeness}% populated`}>
            <div className="space-y-1.5">
              {REQUIRED_FIELDS.map((key) => {
                const present = filled.includes(key)
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 bg-white px-2.5 py-1.5"
                  >
                    <span className="text-[11.5px] text-ink-600">{FIELD_COPY[key]}</span>
                    <Badge tone={present ? 'success' : 'warning'}>
                      {present ? 'Set' : 'Missing'}
                    </Badge>
                  </div>
                )
              })}
            </div>
          </SystemPanel>

          <SystemPanel eyebrow="Authority" title="Submission path">
            <AuthorityNote>
              Values are validated in the form, submitted to{' '}
              <span className="font-mono text-[10.5px]">POST /api/save-profile</span>, and persisted by
              the backend. The returned <span className="font-mono text-[10.5px]">user_id</span> is the
              only identifier added by the system.
            </AuthorityNote>
            <Link
              to="/profile"
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
            >
              Edit in citizen view <ArrowRight className="h-3 w-3" />
            </Link>
          </SystemPanel>
        </>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Completeness" value={`${completeness}%`} hint={`${filled.length} of 6 fields`} />
        <Stat label="Backend user ID" value={userProfile.user_id || '—'} hint="Assigned on save" />
        <Stat
          label="Profile events"
          value={profileEvents.length}
          hint="Confirmed session events"
          tone={profileEvents.length ? 'success' : 'default'}
        />
        <Stat
          label="Last recorded"
          value={profileEvents[0]?.timestamp ? relativeTime(profileEvents[0].timestamp) : '—'}
          hint="Most recent profile event"
        />
      </div>

      <SystemPanel
        icon={Database}
        eyebrow="Stored profile"
        title="Values as submitted"
        description="These are the fields the eligibility engine receives. Blank values are shown as missing rather than filled in."
      >
        <KeyValueList items={values} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone="teal">Citizen-entered</Badge>
          {userProfile.user_id && (
            <span className="rounded-md border border-ink-100 bg-surface-tint px-2 py-1 font-mono text-[10px] text-ink-500">
              sessionStorage · schemelens.profile.v1
            </span>
          )}
        </div>
      </SystemPanel>

      <SystemPanel
        icon={UserRound}
        eyebrow="Profile activity"
        title="Confirmed intake events"
        description="Only recorded after the save endpoint returned success."
      >
        <ActivityList
          events={profileEvents}
          limit={8}
          emptyLabel="No profile-specific events have been recorded in this session."
        />
      </SystemPanel>

      <RawPayload label="Raw profile payload" value={userProfile} />

      {profileEvents[0]?.timestamp && (
        <p className="px-1 text-[10px] text-ink-400">
          Last profile event {formatDate(profileEvents[0].timestamp, { withTime: true })}
        </p>
      )}
    </SystemShell>
  )
}
