import {
  AlertTriangle,
  Check,
  ChevronRight,
  ClipboardList,
  Compass,
  Files,
  Lock,
  Scale,
  Send,
} from 'lucide-react'
import { cx } from '../../../lib/cx'
import { STATE_META } from './journeyModel'

const ICONS = {
  compass: Compass,
  scale: Scale,
  files: Files,
  clipboard: ClipboardList,
  send: Send,
}

const MAP_POINTS = {
  start: { left: '12%', top: '74%', tip: 'above' },
  eligibility: { left: '30%', top: '48%', tip: 'above' },
  documents: { left: '48%', top: '70%', tip: 'above' },
  workshop: { left: '68%', top: '42%', tip: 'below' },
  submission: { left: '87%', top: '16%', tip: 'below' },
}

const markerStyles = {
  completed: 'border-emerald-300/90 bg-emerald-50/95 text-emerald-900',
  current: 'border-primary-400 bg-primary-900 text-white',
  upcoming: 'border-ink-200 bg-white/95 text-ink-600',
  attention: 'border-amber-300 bg-amber-50/95 text-amber-950',
  blocked: 'border-rose-300 bg-rose-50/95 text-rose-900',
  unavailable: 'border-ink-300 border-dashed bg-white/80 text-ink-400',
}

const markerBadgeStyles = {
  completed: 'border-emerald-200 bg-white/80 text-emerald-700',
  current: 'border-white/20 bg-white/10 text-white',
  upcoming: 'border-ink-200 bg-white text-ink-500',
  attention: 'border-amber-200 bg-white/80 text-amber-700',
  blocked: 'border-rose-200 bg-white/80 text-rose-700',
  unavailable: 'border-ink-200 bg-white text-ink-400',
}

const listStyles = {
  completed: 'border-emerald-200/80 bg-emerald-50/40 hover:border-emerald-300',
  current: 'border-primary-300 bg-primary-50/60 hover:border-primary-400',
  upcoming: 'border-ink-100 bg-white hover:border-ink-200',
  attention: 'border-amber-200 bg-amber-50/50 hover:border-amber-300',
  blocked: 'border-rose-200 bg-rose-50/40 hover:border-rose-300',
  unavailable: 'border-ink-200 border-dashed bg-white/70 hover:border-ink-300',
}

const iconStyles = {
  completed: 'border-emerald-200 bg-white text-emerald-700',
  current: 'border-primary-800 bg-primary-900 text-white',
  upcoming: 'border-ink-200 bg-white text-ink-500',
  attention: 'border-amber-200 bg-white text-amber-700',
  blocked: 'border-rose-200 bg-white text-rose-700',
  unavailable: 'border-ink-200 bg-white text-ink-400',
}

function DestinationGlyph({ destination, className }) {
  const Icon = ICONS[destination.icon] || Compass
  if (destination.state === 'completed') {
    return <Check className={className} strokeWidth={2.4} />
  }
  if (destination.state === 'blocked') {
    return <Lock className={className} strokeWidth={2.2} />
  }
  if (destination.state === 'attention') {
    return <AlertTriangle className={className} strokeWidth={2.2} />
  }
  return <Icon className={className} strokeWidth={1.9} />
}

function Tree({ x, y, size = 1, tone = '#A9C4A4', tone2 = '#BBD2B4' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <rect x="-2.5" y="8" width="5" height="14" rx="2.5" fill="#9C8568" />
      <circle cx="0" cy="0" r="17" fill={tone} />
      <circle cx="-11" cy="6" r="13" fill={tone2} />
      <circle cx="11" cy="6" r="12" fill={tone} />
      <circle cx="-4" cy="-9" r="11" fill={tone2} opacity="0.9" />
    </g>
  )
}

function Building({ x, y, scale = 1, roof = '#2B8880', wall = '#F8F1E2' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="0" cy="48" rx="50" ry="8" fill="#0A1226" opacity="0.07" />
      <rect
        x="-36"
        y="0"
        width="72"
        height="46"
        rx="6"
        fill={wall}
        stroke="#D8CBB4"
        strokeWidth="1.6"
      />
      <path d="M-43 3 L0 -27 L43 3 Z" fill={roof} />
      <path d="M-43 3 L0 -27 L43 3 Z" fill="#0A1226" opacity="0.05" />
      <rect x="-8" y="24" width="16" height="22" rx="2.5" fill="#E4D4B4" />
      <rect x="-27" y="11" width="12" height="11" rx="2" fill="#CFE3DF" />
      <rect x="15" y="11" width="12" height="11" rx="2" fill="#CFE3DF" />
      <rect x="-31" y="-4" width="62" height="4" rx="2" fill="#EADFC8" />
      <circle cx="-19" cy="-10" r="2.5" fill="#F2D69D" opacity="0.8" />
      <circle cx="0" cy="-12" r="2.5" fill="#F2D69D" opacity="0.8" />
      <circle cx="19" cy="-10" r="2.5" fill="#F2D69D" opacity="0.8" />
    </g>
  )
}

function Illustration() {
  return (
    <svg
      viewBox="0 0 1200 620"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="journey-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FBF6EC" />
          <stop offset="62%" stopColor="#F7F0E1" />
          <stop offset="100%" stopColor="#F1E8D6" />
        </linearGradient>
        <radialGradient id="journey-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F6DFA6" stopOpacity="0.95" />
          <stop offset="70%" stopColor="#F2D69D" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#F2D69D" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="journey-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#C9E1DC" />
          <stop offset="100%" stopColor="#B7D6D0" />
        </linearGradient>
        <linearGradient id="journey-hill-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#EDF2E7" />
          <stop offset="100%" stopColor="#E3EBDD" />
        </linearGradient>
        <linearGradient id="journey-hill-mid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DDE8D8" />
          <stop offset="100%" stopColor="#D1DFCC" />
        </linearGradient>
        <linearGradient id="journey-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D3E2CE" />
          <stop offset="100%" stopColor="#C6D9C2" />
        </linearGradient>
        <filter id="journey-soft-shadow" x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx="0" dy="8" stdDeviation="9" floodColor="#3F4B2F" floodOpacity="0.12" />
        </filter>
      </defs>

      <rect width="1200" height="620" fill="url(#journey-sky)" />
      <circle cx="1006" cy="108" r="118" fill="url(#journey-sun)" />
      <circle cx="1006" cy="108" r="38" fill="#F4DCA2" opacity="0.7" />

      <g opacity="0.7" fill="#FFFFFF">
        <ellipse cx="196" cy="112" rx="42" ry="13" />
        <ellipse cx="228" cy="103" rx="28" ry="12" />
        <ellipse cx="168" cy="104" rx="22" ry="10" />
        <ellipse cx="742" cy="88" rx="34" ry="11" />
        <ellipse cx="772" cy="81" rx="22" ry="9" />
      </g>

      <path
        d="M0 338 C 148 250 264 326 386 296 C 522 262 620 336 758 300 C 902 262 1048 318 1200 258 L1200 620 L0 620 Z"
        fill="url(#journey-hill-far)"
      />
      <path
        d="M0 408 C 142 330 264 398 404 368 C 556 336 676 420 818 380 C 958 340 1082 400 1200 350 L1200 620 L0 620 Z"
        fill="url(#journey-hill-mid)"
      />
      <path
        d="M0 486 C 176 426 320 478 480 452 C 642 426 760 498 920 464 C 1042 438 1124 470 1200 448 L1200 620 L0 620 Z"
        fill="url(#journey-ground)"
      />

      <path
        d="M0 532 C 196 506 316 566 512 544 C 712 522 842 582 1200 542 L1200 620 L0 620 Z"
        fill="url(#journey-water)"
      />
      <g stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round">
        <path d="M72 574 C 110 566 148 582 186 574" fill="none" />
        <path d="M268 598 C 306 590 344 606 382 598" fill="none" />
        <path d="M820 582 C 862 574 904 590 946 582" fill="none" />
      </g>

      <path
        d="M 352 620 C 372 520 408 470 466 430 C 520 394 566 372 618 332"
        stroke="#C3DDD8"
        strokeWidth="30"
        strokeLinecap="round"
        fill="none"
        opacity="0.85"
      />

      <g filter="url(#journey-soft-shadow)">
        <path
          d="M 144 459 C 220 459 300 380 360 298 C 420 216 520 434 576 434 C 632 434 740 380 816 260 C 892 140 980 120 1044 99"
          stroke="#D9C6A2"
          strokeWidth="30"
          strokeLinecap="round"
          fill="none"
          opacity="0.55"
        />
        <path
          d="M 144 459 C 220 459 300 380 360 298 C 420 216 520 434 576 434 C 632 434 740 380 816 260 C 892 140 980 120 1044 99"
          stroke="#FBF4E4"
          strokeWidth="22"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M 144 459 C 220 459 300 380 360 298 C 420 216 520 434 576 434 C 632 434 740 380 816 260 C 892 140 980 120 1044 99"
          stroke="#C9B48B"
          strokeWidth="2.4"
          strokeDasharray="2 15"
          strokeLinecap="round"
          fill="none"
          opacity="0.75"
        />
      </g>

      <g transform="translate(470 408) rotate(-14)">
        <path
          d="M-38 0 C -20 -24 20 -24 38 0"
          stroke="#C6A86D"
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M-38 8 C -20 -16 20 -16 38 8"
          stroke="#E7D3A6"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
        <path d="M-38 0 L-38 12 M-20 -12 L-20 2 M0 -16 L0 0 M20 -12 L20 2 M38 0 L38 12" stroke="#B9985C" strokeWidth="2.5" strokeLinecap="round" />
      </g>

      <ellipse cx="144" cy="459" rx="44" ry="12" fill="#7F8F6B" opacity="0.12" />
      <ellipse cx="360" cy="298" rx="44" ry="12" fill="#7F8F6B" opacity="0.12" />
      <ellipse cx="576" cy="434" rx="44" ry="12" fill="#7F8F6B" opacity="0.12" />
      <ellipse cx="816" cy="260" rx="44" ry="12" fill="#7F8F6B" opacity="0.12" />
      <ellipse cx="1044" cy="99" rx="44" ry="12" fill="#7F8F6B" opacity="0.12" />

      <Building x={206} y={344} scale={0.72} roof="#2B8880" />
      <Building x={690} y={520} scale={0.58} roof="#C97F23" />
      <Building x={934} y={236} scale={0.5} roof="#2A3482" wall="#F1F3FA" />

      <g transform="translate(1088 62)">
        <path d="M0 0 L0 -54" stroke="#8C7A5B" strokeWidth="4" strokeLinecap="round" />
        <path d="M0 -52 C 14 -58 28 -48 42 -54 L42 -30 C 28 -24 14 -34 0 -28 Z" fill="#2A3482" />
      </g>

      <Tree x={80} y={430} size={0.9} tone="#9DBA98" tone2="#B7CFB0" />
      <Tree x={122} y={398} size={0.62} tone="#A9C4A4" tone2="#C2D6BA" />
      <Tree x={268} y={420} size={0.72} tone="#94B490" tone2="#B4CCAE" />
      <Tree x={430} y={474} size={0.8} tone="#A3BFA0" tone2="#C0D4B8" />
      <Tree x={512} y={330} size={0.55} tone="#9DBA98" tone2="#BDD2B5" />
      <Tree x={620} y={512} size={0.85} tone="#96B692" tone2="#B7CFB0" />
      <Tree x={744} y={334} size={0.62} tone="#A9C4A4" tone2="#C4D8BC" />
      <Tree x={884} y={360} size={0.78} tone="#9DBA98" tone2="#BBD2B4" />
      <Tree x={946} y={324} size={0.52} tone="#A9C4A4" tone2="#C2D6BA" />
      <Tree x={1006} y={364} size={0.66} tone="#94B490" tone2="#B4CCAE" />
      <Tree x={1112} y={264} size={0.58} tone="#A3BFA0" tone2="#C0D4B8" />
      <Tree x={60} y={520} size={0.55} tone="#9DBA98" tone2="#BBD2B4" />
      <Tree x={352} y={180} size={0.44} tone="#B7CFB0" tone2="#CBDDC4" />
      <Tree x={596} y={150} size={0.4} tone="#B7CFB0" tone2="#CBDDC4" />

      <g fill="#8FAE8A" opacity="0.5">
        <circle cx="316" cy="514" r="3.5" />
        <circle cx="326" cy="518" r="2.5" />
        <circle cx="338" cy="512" r="3" />
        <circle cx="854" cy="476" r="3" />
        <circle cx="866" cy="480" r="2.5" />
        <circle cx="982" cy="420" r="3" />
      </g>

      <g stroke="#6F8A6B" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.55">
        <path d="M 392 130 C 400 122 408 122 416 130" />
        <path d="M 426 144 C 433 137 441 137 448 144" />
        <path d="M 862 168 C 869 161 877 161 884 168" />
      </g>
    </svg>
  )
}

function MapMarker({ destination, stepNumber, totalStops, onSelect }) {
  const point = MAP_POINTS[destination.id] || MAP_POINTS.start
  const state = destination.state
  const tipAbove = point.tip === 'above'
  return (
    <button
      type="button"
      onClick={() => onSelect(destination.id)}
      aria-label={`${destination.title}. Stop ${stepNumber} of ${totalStops}. ${
        STATE_META[state]?.label || 'Journey stop'
      }. ${destination.reason}`}
      aria-current={destination.isCurrent ? 'step' : undefined}
      title={`${destination.title} — ${STATE_META[state]?.label || ''}`}
      className={cx(
        'group absolute z-10 flex w-[148px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border px-3 py-2.5 text-center shadow-soft transition duration-300 ease-out-expo hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FBF6EC]',
        markerStyles[state] || markerStyles.upcoming,
        destination.isCurrent && 'ring-2 ring-primary-500/45 ring-offset-2 ring-offset-[#FBF6EC]',
      )}
      style={{ left: point.left, top: point.top }}
    >
      <span
        className={cx(
          'flex h-8 w-8 items-center justify-center rounded-full border',
          markerBadgeStyles[state] || markerBadgeStyles.upcoming,
        )}
      >
        <DestinationGlyph destination={destination} className="h-4 w-4" />
      </span>
      <span className="text-[9px] font-bold uppercase tracking-[0.12em] opacity-70">
        Stop {stepNumber}
      </span>
      <span className="text-[11.5px] font-semibold leading-tight">{destination.shortTitle}</span>
      <span className="text-[9px] font-semibold uppercase tracking-[0.08em] opacity-80">
        {STATE_META[state]?.label || 'Stop'}
      </span>
      {destination.isCurrent && (
        <span className="rounded-full bg-primary-900 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em] text-white">
          Next
        </span>
      )}
      <span
        role="tooltip"
        aria-hidden="true"
        className={cx(
          'pointer-events-none absolute left-1/2 z-20 w-56 -translate-x-1/2 rounded-xl border border-ink-100 bg-white/97 px-3 py-2 text-left text-[10.5px] font-normal leading-relaxed text-ink-600 opacity-0 shadow-lift transition duration-200 group-hover:opacity-100 group-focus-visible:opacity-100',
          tipAbove ? 'bottom-full mb-2' : 'top-full mt-2',
        )}
      >
        {destination.description}
      </span>
    </button>
  )
}

function StopCard({ destination, stepNumber, onSelect }) {
  const state = destination.state
  return (
    <button
      type="button"
      onClick={() => onSelect(destination.id)}
      aria-current={destination.isCurrent ? 'step' : undefined}
      className={cx(
        'group flex h-full items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition duration-200 ease-out-expo hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
        listStyles[state] || listStyles.upcoming,
        destination.isCurrent && 'ring-2 ring-primary-400/35',
      )}
    >
      <span
        className={cx(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
          iconStyles[state] || iconStyles.upcoming,
        )}
      >
        <DestinationGlyph destination={destination} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] font-semibold leading-snug text-ink-900">
            {destination.title}
          </span>
          {destination.isCurrent && (
            <span className="rounded-full bg-primary-900 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em] text-white">
              Next
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[10.5px] font-medium text-ink-500">
          Stop {stepNumber} · {STATE_META[state]?.label || 'Journey stop'}
        </span>
        <span className="mt-1 block text-[10.5px] leading-relaxed text-ink-400">
          {destination.description}
        </span>
      </span>
      <ChevronRight className="ml-auto mt-1 h-3.5 w-3.5 shrink-0 text-ink-300 transition group-hover:text-ink-500" />
    </button>
  )
}

export default function JourneyLandscape({ journey, onSelect }) {
  return (
    <section aria-labelledby="journey-landscape-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Your route</p>
          <h2 id="journey-landscape-title" className="mt-1 text-title-lg text-ink-950">
            Follow the path, one stop at a time.
          </h2>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-ink-500">
            Each stop shows what the backend currently knows. Open a stop to read the full
            instructions without leaving the landscape.
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-full border border-ink-100 bg-white/80 px-3 py-1.5 text-[10.5px] text-ink-500 md:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-primary-600" />
          Next stop is highlighted
        </div>
      </div>

      <div className="mt-4 hidden overflow-hidden rounded-3xl border border-[#E5DCC9] bg-[#FBF6EC] shadow-card md:block">
        <div className="relative aspect-[1200/620] w-full">
          <Illustration />
          {journey.destinations.map((destination, index) => (
            <MapMarker
              key={destination.id}
              destination={destination}
              stepNumber={index + 1}
              totalStops={journey.destinations.length}
              onSelect={onSelect}
            />
          ))}
          <div className="pointer-events-none absolute bottom-4 left-5 flex items-center gap-2 rounded-full border border-[#E3D8C3] bg-white/75 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7A6A4D] backdrop-blur">
            <Compass className="h-3 w-3" />
            Application journey
          </div>
        </div>
      </div>

      <nav aria-label="Journey stops" className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {journey.destinations.map((destination, index) => (
          <StopCard
            key={destination.id}
            destination={destination}
            stepNumber={index + 1}
            onSelect={onSelect}
          />
        ))}
      </nav>
    </section>
  )
}
