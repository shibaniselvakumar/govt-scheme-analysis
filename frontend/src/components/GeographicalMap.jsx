import { useEffect, useMemo, useState } from 'react'
import {
  Map as MapIcon,
  TrendingUp,
  Info,
  Users,
  BarChart3,
  Activity,
  Building2,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Play,
  Pause,
  X,
  GitCompare
} from 'lucide-react'
import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup
} from 'react-simple-maps'
import farmerDataRaw from '../data/Farmer.json'
import femaleDataRaw from '../data/Female.json'
import fishermanDataRaw from '../data/Fisherman.json'
import studentDataRaw from '../data/Student.json'

const geoUrl = 'https://raw.githubusercontent.com/geohacker/india/master/state/india_telengana.geojson'

const CATEGORY_CONFIG = {
  all: {
    label: 'All Categories',
    description: 'Aggregated beneficiary footprint across all available datasets',
    unit: 'beneficiaries'
  },
  farmer: {
    label: 'Farmer',
    description: 'Farmer beneficiaries by state/UT',
    unit: 'beneficiaries'
  },
  female: {
    label: 'Female',
    description: 'Unique female beneficiaries (multi-period fiscal records)',
    unit: 'beneficiaries'
  },
  fisherman: {
    label: 'Fisherman',
    description: 'Marine and coastal beneficiary concentration',
    unit: 'beneficiaries'
  },
  student: {
    label: 'Student',
    description: 'Student beneficiaries by FY across states and UTs',
    unit: 'beneficiaries'
  }
}

const DATA_SOURCES = {
  farmer: farmerDataRaw,
  female: femaleDataRaw,
  fisherman: fishermanDataRaw,
  student: studentDataRaw,
}

const STATE_ALIASES = {
  'NCT of Delhi': 'Delhi',
  'National Capital Territory of Delhi': 'Delhi',
  'Orissa': 'Odisha',
  'Pondicherry': 'Puducherry',
  'Uttaranchal': 'Uttarakhand',
  'Jammu & Kashmir': 'Jammu and Kashmir',
  'Andaman & Nicobar Islands': 'Andaman and Nicobar Islands',
  'Dadra and Nagar Haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'Daman and Diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'Dadra & Nagar Haveli and Daman & Diu': 'Dadra and Nagar Haveli and Daman and Diu'
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const cleaned = value.trim()
    if (!cleaned || cleaned.toLowerCase() === 'na' || cleaned.toLowerCase() === 'n/a') return null
    const parsed = Number(cleaned.replace(/,/g, ''))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function normalizeStateName(name) {
  if (!name) return ''
  const clean = String(name).trim().replace(/\s+/g, ' ')
  return STATE_ALIASES[clean] || clean
}

function extractGeoStateName(properties = {}) {
  const raw =
    properties.st_nm ||
    properties.NAME_1 ||
    properties.name ||
    properties.NAME ||
    properties.State ||
    properties.STATE ||
    properties.state ||
    ''

  return normalizeStateName(raw)
}

function sumNumbers(values) {
  return values.reduce((acc, item) => acc + (toNumber(item) || 0), 0)
}

function buildCategoryDataset(category, rows) {
  const stateMap = new Map()

  const addState = (stateName, total = 0, trendByYear = null) => {
    const state = normalizeStateName(stateName)
    if (!state || state.toLowerCase() === 'grand total') return

    const previous = stateMap.get(state) || { state, value: 0, trendByYear: {} }
    previous.value += total || 0

    if (trendByYear) {
      Object.entries(trendByYear).forEach(([year, val]) => {
        previous.trendByYear[year] = (previous.trendByYear[year] || 0) + (val || 0)
      })
    }

    stateMap.set(state, previous)
  }

  rows.forEach((row) => {
    const state = row['State/UT']
    if (!state) return

    if (category === 'farmer') {
      const value = toNumber(row['No. of Beneficiaries']) || 0
      addState(state, value)
      return
    }

    if (category === 'fisherman') {
      const value = toNumber(row['Total Beneficiaries']) || 0
      addState(state, value)
      return
    }

    if (category === 'student') {
      const yearlyKeys = Object.keys(row).filter((key) => /^\d{4}-\d{2}$/.test(key))
      const trendByYear = {}
      yearlyKeys.forEach((year) => {
        trendByYear[year] = toNumber(row[year]) || 0
      })
      const value = toNumber(row.Sum) ?? sumNumbers(Object.values(trendByYear))
      addState(state, value || 0, trendByYear)
      return
    }

    if (category === 'female') {
      const fiscalFields = Object.keys(row).filter((key) => key.includes('FY '))
      const trendByYear = {}

      fiscalFields.forEach((key) => {
        const match = key.match(/FY\s(\d{4}-\d{2})/)
        const year = match ? match[1] : null
        const value = toNumber(row[key]) || 0
        if (year) {
          trendByYear[year] = (trendByYear[year] || 0) + value
        }
      })

      const explicitTotal = toNumber(row[''])
      const value = explicitTotal ?? sumNumbers(Object.values(trendByYear))
      addState(state, value || 0, trendByYear)
    }
  })

  return Array.from(stateMap.values())
}

function buildAllCategoryDataset(categoryDatasets) {
  const merged = new Map()

  Object.values(categoryDatasets).forEach((dataset) => {
    dataset.forEach((entry) => {
      const existing = merged.get(entry.state) || { state: entry.state, value: 0 }
      existing.value += entry.value || 0
      merged.set(entry.state, existing)
    })
  })

  return Array.from(merged.values())
}

function formatNumber(value) {
  return new Intl.NumberFormat('en-IN').format(Math.round(value || 0))
}

function getHeatColor(value, min, max) {
  if (!value || value <= 0) return '#E5E7EB'
  if (max === min) return '#1D4ED8'

  const ratio = (value - min) / (max - min)
  if (ratio > 0.85) return '#1E3A8A'
  if (ratio > 0.65) return '#1D4ED8'
  if (ratio > 0.45) return '#2563EB'
  if (ratio > 0.25) return '#60A5FA'
  return '#BFDBFE'
}

function getDeltaColor(delta, maxAbs) {
  if (!delta || maxAbs <= 0) return '#E5E7EB'
  const ratio = Math.min(Math.abs(delta) / maxAbs, 1)

  if (delta > 0) {
    if (ratio > 0.85) return '#166534'
    if (ratio > 0.6) return '#16A34A'
    if (ratio > 0.35) return '#4ADE80'
    return '#BBF7D0'
  }

  if (ratio > 0.85) return '#991B1B'
  if (ratio > 0.6) return '#DC2626'
  if (ratio > 0.35) return '#F87171'
  return '#FECACA'
}

function buildAvailablePeriods(categoryDatasets, activeCategory) {
  if (activeCategory === 'female' || activeCategory === 'student') {
    const set = new Set()
    ;(categoryDatasets[activeCategory] || []).forEach((entry) => {
      Object.keys(entry.trendByYear || {}).forEach((period) => set.add(period))
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }

  if (activeCategory === 'all') {
    const set = new Set()
    ;['female', 'student'].forEach((category) => {
      ;(categoryDatasets[category] || []).forEach((entry) => {
        Object.keys(entry.trendByYear || {}).forEach((period) => set.add(period))
      })
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }

  return []
}

function buildDatasetForCategoryPeriod(category, period, categoryDatasets) {
  if (!period) {
    if (category === 'all') return buildAllCategoryDataset(categoryDatasets)
    return categoryDatasets[category] || []
  }

  if (category === 'female' || category === 'student') {
    return (categoryDatasets[category] || []).map((entry) => ({
      ...entry,
      value: entry.trendByYear?.[period] || 0
    }))
  }

  if (category === 'all') {
    const merged = new Map()

    Object.keys(DATA_SOURCES).forEach((key) => {
      const dataset = buildDatasetForCategoryPeriod(key, period, categoryDatasets)
      dataset.forEach((entry) => {
        const existing = merged.get(entry.state) || { state: entry.state, value: 0, trendByYear: {} }
        existing.value += entry.value || 0
        merged.set(entry.state, existing)
      })
    })

    return Array.from(merged.values())
  }

  return categoryDatasets[category] || []
}

function getStateSeriesForCategory(stateName, category, categoryDatasets, periods) {
  const dataset = categoryDatasets[category] || []
  const stateEntry = dataset.find((entry) => entry.state === stateName)

  if (!stateEntry) return []

  if (!periods.length) {
    return [{ label: 'Total', value: stateEntry.value || 0 }]
  }

  return periods.map((period) => ({
    label: period,
    value: stateEntry.trendByYear?.[period] || 0
  }))
}

function buildSparklinePath(points, width, height) {
  if (!points.length) return ''
  const max = Math.max(...points.map((p) => p.value || 0), 1)
  const min = Math.min(...points.map((p) => p.value || 0), 0)
  const range = Math.max(max - min, 1)

  const d = points
    .map((point, idx) => {
      const x = (idx / Math.max(points.length - 1, 1)) * width
      const y = height - ((point.value - min) / range) * height
      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`
    })
    .join(' ')

  return d
}

function GeographicalMap() {
  const [activeCategory, setActiveCategory] = useState('all')
  const [hoveredState, setHoveredState] = useState('')
  const [pinnedState, setPinnedState] = useState('')
  const [isPlaying, setIsPlaying] = useState(false)
  const [periodIndex, setPeriodIndex] = useState(0)
  const [compareMode, setCompareMode] = useState(false)
  const [compareCategory, setCompareCategory] = useState('farmer')

  const categoryDatasets = useMemo(() => {
    const base = {}
    Object.entries(DATA_SOURCES).forEach(([category, rows]) => {
      base[category] = buildCategoryDataset(category, rows)
    })
    return base
  }, [])

  const availablePeriods = useMemo(
    () => buildAvailablePeriods(categoryDatasets, activeCategory),
    [categoryDatasets, activeCategory]
  )

  const selectedPeriod = availablePeriods.length ? availablePeriods[periodIndex] : null

  const currentDataset = useMemo(
    () => buildDatasetForCategoryPeriod(activeCategory, selectedPeriod, categoryDatasets),
    [activeCategory, selectedPeriod, categoryDatasets]
  )

  const comparisonDataset = useMemo(
    () => buildDatasetForCategoryPeriod(compareCategory, selectedPeriod, categoryDatasets),
    [compareCategory, selectedPeriod, categoryDatasets]
  )

  useEffect(() => {
    setPeriodIndex(0)
    setIsPlaying(false)
  }, [activeCategory])

  useEffect(() => {
    if (activeCategory === compareCategory) {
      const fallback = Object.keys(CATEGORY_CONFIG).find(
        (key) => key !== 'all' && key !== activeCategory
      )
      if (fallback) setCompareCategory(fallback)
    }
  }, [activeCategory, compareCategory])

  useEffect(() => {
    if (!isPlaying || !availablePeriods.length) return undefined

    const timer = setInterval(() => {
      setPeriodIndex((prev) => {
        if (prev >= availablePeriods.length - 1) return 0
        return prev + 1
      })
    }, 1300)

    return () => clearInterval(timer)
  }, [isPlaying, availablePeriods.length])

  const stateValueMap = useMemo(() => {
    const map = new Map()
    currentDataset.forEach((entry) => {
      map.set(entry.state, entry.value)
    })
    return map
  }, [currentDataset])

  const compareStateValueMap = useMemo(() => {
    const map = new Map()
    comparisonDataset.forEach((entry) => {
      map.set(entry.state, entry.value)
    })
    return map
  }, [comparisonDataset])

  const deltaStateMap = useMemo(() => {
    const map = new Map()
    const stateSet = new Set([...stateValueMap.keys(), ...compareStateValueMap.keys()])
    stateSet.forEach((state) => {
      const a = stateValueMap.get(state) || 0
      const b = compareStateValueMap.get(state) || 0
      map.set(state, a - b)
    })
    return map
  }, [stateValueMap, compareStateValueMap])

  const maxAbsDelta = useMemo(() => {
    const values = Array.from(deltaStateMap.values()).map((val) => Math.abs(val || 0))
    return values.length ? Math.max(...values) : 0
  }, [deltaStateMap])

  const sortedDataset = useMemo(
    () => [...currentDataset].sort((a, b) => (b.value || 0) - (a.value || 0)),
    [currentDataset]
  )

  const sortedDeltaStates = useMemo(() => {
    return Array.from(deltaStateMap.entries())
      .map(([state, delta]) => ({ state, delta }))
      .sort((a, b) => b.delta - a.delta)
  }, [deltaStateMap])

  const gainers = sortedDeltaStates.slice(0, 5)
  const decliners = [...sortedDeltaStates].reverse().slice(0, 5)

  const minValue = sortedDataset.length > 0 ? (sortedDataset[sortedDataset.length - 1].value || 0) : 0
  const maxValue = sortedDataset.length > 0 ? (sortedDataset[0].value || 0) : 0
  const totalBeneficiaries = sortedDataset.reduce((sum, item) => sum + (item.value || 0), 0)
  const avgPerState = sortedDataset.length ? totalBeneficiaries / sortedDataset.length : 0
  const topFiveTotal = sortedDataset.slice(0, 5).reduce((sum, item) => sum + (item.value || 0), 0)
  const topFiveShare = totalBeneficiaries > 0 ? (topFiveTotal / totalBeneficiaries) * 100 : 0

  const activeState = pinnedState || hoveredState
  const activeStateData = sortedDataset.find((item) => item.state === activeState)
  const activeStateDelta = deltaStateMap.get(activeState) || 0

  const stateSeries = useMemo(() => {
    if (!activeState) return []

    if (activeCategory === 'all') {
      const periods = availablePeriods
      if (!periods.length) return [{ label: 'Total', value: activeStateData?.value || 0 }]

      return periods.map((period) => {
        let value = 0
        Object.keys(DATA_SOURCES).forEach((category) => {
          const categorySeries = getStateSeriesForCategory(activeState, category, categoryDatasets, [period])
          value += categorySeries[0]?.value || 0
        })
        return { label: period, value }
      })
    }

    return getStateSeriesForCategory(activeState, activeCategory, categoryDatasets, availablePeriods)
  }, [activeState, activeCategory, categoryDatasets, availablePeriods, activeStateData])

  const compareSeries = useMemo(() => {
    if (!activeState || !compareMode) return []
    return getStateSeriesForCategory(activeState, compareCategory, categoryDatasets, availablePeriods)
  }, [activeState, compareMode, compareCategory, categoryDatasets, availablePeriods])

  const categoryTrend = useMemo(() => {
    if (activeCategory === 'all') {
      return Object.keys(CATEGORY_CONFIG)
        .filter((key) => key !== 'all')
        .map((key) => ({
          label: CATEGORY_CONFIG[key].label,
          value: (categoryDatasets[key] || []).reduce((sum, row) => sum + (row.value || 0), 0)
        }))
    }

    const dataset = categoryDatasets[activeCategory] || []
    const trendMap = {}

    dataset.forEach((entry) => {
      if (!entry.trendByYear) return
      Object.entries(entry.trendByYear).forEach(([year, val]) => {
        trendMap[year] = (trendMap[year] || 0) + (val || 0)
      })
    })

    return Object.entries(trendMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value }))
  }, [activeCategory, categoryDatasets])

  const trendMax = categoryTrend.length ? Math.max(...categoryTrend.map((item) => item.value || 0)) : 0

  return (
    <div className="bg-surface pb-16">
      <div className="container-page space-y-5 pt-8">
        <div className="rounded-2xl border border-ink-100 bg-white p-6 shadow-soft md:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-ink-100 bg-surface-tint px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-500">
                <Activity className="h-3.5 w-3.5" />
                Geographic intelligence
              </div>
              <h1 className="mt-3 text-display-md text-ink-950">
                Where schemes reach citizens.
              </h1>
              <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-500">
                Category-wise beneficiary distribution from the real state and UT datasets in your
                local repository. Use it to see coverage, concentration and change over time.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Loaded from local dataset files · no simulated values
              </div>
            </div>

            <div className="grid min-w-[280px] grid-cols-2 gap-3">
              <StatPill icon={Users} label="Total Beneficiaries" value={formatNumber(totalBeneficiaries)} />
              <StatPill icon={Building2} label="States Covered" value={String(sortedDataset.length)} />
              <StatPill icon={TrendingUp} label="Top 5 Share" value={`${topFiveShare.toFixed(1)}%`} />
              <StatPill icon={MapIcon} label="Category" value={CATEGORY_CONFIG[activeCategory].label} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft md:p-5">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
            <Filter className="h-3.5 w-3.5" />
            Category views
          </div>
          <div className="flex flex-wrap gap-2 rounded-xl border border-ink-100 bg-surface-tint/60 p-2">
            {Object.entries(CATEGORY_CONFIG).map(([key, cfg]) => (
              <button
                key={key}
                onClick={() => {
                  setActiveCategory(key)
                  setPinnedState('')
                  setHoveredState('')
                }}
                className={`rounded-lg border px-3.5 py-2 text-[12.5px] font-semibold transition ${
                  activeCategory === key
                    ? 'border-transparent bg-primary-900 text-white shadow-soft'
                    : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:bg-ink-50'
                }`}
              >
                {cfg.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-ink-500">{CATEGORY_CONFIG[activeCategory].description}</p>
        </div>

        <div className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft md:p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center lg:gap-6">
            <div className="flex-1">
              <div className="mb-2 flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary-600" />
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                  Timeline playback
                </p>
              </div>

              {availablePeriods.length ? (
                <>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setIsPlaying((prev) => !prev)}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary-900 px-3 py-2 text-[11.5px] font-semibold text-white transition hover:bg-primary-800"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <p className="text-[12px] text-ink-500">
                      Period: <span className="font-semibold text-ink-900">{selectedPeriod}</span>
                    </p>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(availablePeriods.length - 1, 0)}
                    value={periodIndex}
                    onChange={(e) => {
                      setPeriodIndex(Number(e.target.value))
                      setIsPlaying(false)
                    }}
                    className="mt-3 w-full accent-primary-700"
                  />
                  <div className="mt-1 flex justify-between text-[10.5px] text-ink-400">
                    <span>{availablePeriods[0]}</span>
                    <span>{availablePeriods[availablePeriods.length - 1]}</span>
                  </div>
                </>
              ) : (
                <p className="text-[12px] text-ink-500">
                  This category has no period-wise records. Showing cumulative distribution.
                </p>
              )}
            </div>

            <div className="w-full lg:w-[420px]">
              <div className="mb-2 flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-teal-600" />
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                  Compare mode
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setCompareMode((prev) => !prev)}
                  className={`rounded-lg px-3 py-2 text-[11.5px] font-semibold transition ${
                    compareMode
                      ? 'bg-teal-700 text-white hover:bg-teal-600'
                      : 'border border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
                  }`}
                >
                  {compareMode ? 'Comparison on' : 'Enable comparison'}
                </button>

                <select
                  value={compareCategory}
                  onChange={(e) => setCompareCategory(e.target.value)}
                  className="rounded-lg border border-ink-200 bg-white px-3 py-2 text-[12px] text-ink-700"
                >
                  {Object.entries(CATEGORY_CONFIG)
                    .filter(([key]) => key !== 'all')
                    .map(([key, cfg]) => (
                      <option key={key} value={key}>{cfg.label}</option>
                    ))}
                </select>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
                Compare mode shows <span className="font-semibold text-emerald-700">green (higher)</span> and{' '}
                <span className="font-semibold text-rose-700">red (lower)</span> against the selected
                category.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 space-y-6">
            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-4 md:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink-900">
                  <MapIcon className="h-4 w-4 text-primary-600" />
                  India heatmap
                </h2>
                <div className="rounded-full border border-ink-100 bg-surface-tint px-3 py-1 text-[10.5px] text-ink-500">
                  Click a state to pin · hover to inspect
                </div>
              </div>

              <div className="rounded-xl border border-ink-100 bg-surface-tint/40 p-3 md:p-4">
                <ComposableMap
                  projectionConfig={{ scale: 980, center: [82.5, 23] }}
                  style={{ width: '100%', height: 'auto' }}
                >
                  <ZoomableGroup center={[82.5, 23]}>
                    <Geographies geography={geoUrl}>
                      {({ geographies }) =>
                        geographies.map((geo) => {
                          const geoState = extractGeoStateName(geo.properties)
                          const value = stateValueMap.get(geoState) || 0
                          const deltaValue = deltaStateMap.get(geoState) || 0
                          const fillColor = compareMode
                            ? getDeltaColor(deltaValue, maxAbsDelta)
                            : getHeatColor(value, minValue, maxValue)

                          return (
                            <Geography
                              key={geo.rsmKey}
                              geography={geo}
                              fill={fillColor}
                              stroke="#ffffff"
                              strokeWidth={0.8}
                              style={{
                                default: { outline: 'none', cursor: 'pointer' },
                                hover: { fill: '#F59E0B', outline: 'none', cursor: 'pointer' },
                                pressed: { fill: '#D97706', outline: 'none' }
                              }}
                              onMouseEnter={() => setHoveredState(geoState)}
                              onMouseLeave={() => setHoveredState('')}
                              onClick={() => setPinnedState((prev) => (prev === geoState ? '' : geoState))}
                            />
                          )
                        })
                      }
                    </Geographies>
                  </ZoomableGroup>
                </ComposableMap>
              </div>

              <div className="mt-5">
                <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">
                  {compareMode ? 'Relative delta scale' : 'Beneficiary intensity'}
                </p>
                <div className={`h-3 rounded ${compareMode
                  ? 'bg-gradient-to-r from-[#7F1D1D] via-[#FCA5A5] via-40% to-[#BBF7D0] to-[#14532D]'
                  : 'bg-gradient-to-r from-[#E5E7EB] via-[#93C5FD] to-[#1E3A8A]'
                }`} />
                <div className="mt-1 flex justify-between text-[10.5px] text-ink-400">
                  {compareMode ? (
                    <>
                      <span>-{formatNumber(maxAbsDelta)}</span>
                      <span>+{formatNumber(maxAbsDelta)}</span>
                    </>
                  ) : (
                    <>
                      <span>{formatNumber(minValue)}</span>
                      <span>{formatNumber(maxValue)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-6">
              <div className="mb-4 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary-600" />
                <h2 className="text-[15px] font-semibold text-ink-900">Trend and distribution</h2>
              </div>

              {categoryTrend.length > 0 ? (
                <div className="space-y-2.5">
                  {categoryTrend.map((item) => {
                    const widthPct = trendMax > 0 ? (item.value / trendMax) * 100 : 0
                    return (
                      <div key={item.label} className="grid grid-cols-12 items-center gap-3 rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2.5">
                        <div className="col-span-3 text-[12px] font-medium text-ink-600">{item.label}</div>
                        <div className="col-span-7 h-2.5 overflow-hidden rounded-full bg-ink-100">
                          <div className="h-full rounded-full bg-primary-600" style={{ width: `${widthPct}%` }} />
                        </div>
                        <div className="col-span-2 text-right text-[12px] font-semibold tabular text-ink-800">{formatNumber(item.value)}</div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-ink-100 bg-surface-tint/50 p-4 text-[12px] text-ink-500">
                  No year-wise records available for this category. Showing state distribution only.
                </div>
              )}
            </div>
          </div>

          <div className="xl:col-span-4 space-y-6">
            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-5">
              <div className="mb-3 flex items-center gap-2">
                <Info className="h-4 w-4 text-primary-600" />
                <h3 className="text-[13px] font-semibold text-ink-900">State focus</h3>
              </div>
              {activeStateData ? (
                <div className="space-y-3">
                  <p className="text-[18px] font-semibold text-ink-950">{activeStateData.state}</p>
                  <div className="rounded-xl border border-primary-100 bg-primary-50/60 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-primary-700">Beneficiaries</p>
                    <p className="mt-0.5 text-2xl font-semibold tabular text-primary-900">{formatNumber(activeStateData.value)}</p>
                  </div>
                  {compareMode && (
                    <div className={`rounded-xl border p-3 ${activeStateDelta >= 0 ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
                      <p className={`text-[10px] font-semibold uppercase tracking-wide ${activeStateDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        Delta vs {CATEGORY_CONFIG[compareCategory].label}
                      </p>
                      <p className={`mt-0.5 text-xl font-semibold tabular ${activeStateDelta >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {activeStateDelta >= 0 ? '+' : ''}{formatNumber(activeStateDelta)}
                      </p>
                    </div>
                  )}
                  <div className="text-[11.5px] text-ink-500">
                    Share of selected category:{' '}
                    <span className="font-semibold text-ink-800">
                      {totalBeneficiaries > 0
                        ? `${((activeStateData.value / totalBeneficiaries) * 100).toFixed(2)}%`
                        : '0.00%'}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-[11.5px] leading-relaxed text-ink-500">
                  Hover on the map or click a state to view its contribution and share.
                </p>
              )}
            </div>

            {compareMode && (
              <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-5">
                <h3 className="mb-4 text-[13px] font-semibold text-ink-900">
                  Compare insights ({CATEGORY_CONFIG[activeCategory].label} vs {CATEGORY_CONFIG[compareCategory].label})
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">Top gainers</p>
                    <div className="space-y-2">
                      {gainers.map((entry) => (
                        <button
                          key={`g_${entry.state}`}
                          onClick={() => setPinnedState(entry.state)}
                          className="w-full rounded-lg border border-emerald-100 bg-emerald-50 px-2.5 py-2 text-left text-[11px] transition hover:bg-emerald-100"
                        >
                          <p className="truncate font-semibold text-emerald-900">{entry.state}</p>
                          <p className="tabular text-emerald-700">+{formatNumber(entry.delta)}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-rose-700">Top decliners</p>
                    <div className="space-y-2">
                      {decliners.map((entry) => (
                        <button
                          key={`d_${entry.state}`}
                          onClick={() => setPinnedState(entry.state)}
                          className="w-full rounded-lg border border-rose-100 bg-rose-50 px-2.5 py-2 text-left text-[11px] transition hover:bg-rose-100"
                        >
                          <p className="truncate font-semibold text-rose-900">{entry.state}</p>
                          <p className="tabular text-rose-700">{formatNumber(entry.delta)}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-5">
              <h3 className="mb-4 text-[13px] font-semibold text-ink-900">Top performing states</h3>
              <div className="space-y-1.5">
                {sortedDataset.slice(0, 8).map((entry, index) => (
                  <button
                    key={entry.state}
                    onClick={() => setPinnedState(entry.state)}
                    className="flex w-full items-center justify-between rounded-xl border border-transparent p-2.5 text-left transition hover:border-ink-100 hover:bg-surface-tint/60"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-[10.5px] font-semibold tabular text-ink-400">{index + 1}</span>
                      <span className="text-[12px] text-ink-700">{entry.state}</span>
                    </div>
                    <span className="text-[12px] font-semibold tabular text-primary-700">{formatNumber(entry.value)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-5">
              <h3 className="mb-4 text-[13px] font-semibold text-ink-900">Analytical summary</h3>
              <div className="space-y-2.5 text-[12px]">
                <SummaryRow
                  icon={ArrowUpRight}
                  label="Highest"
                  value={sortedDataset[0] ? `${sortedDataset[0].state} (${formatNumber(sortedDataset[0].value)})` : '—'}
                  positive
                />
                <SummaryRow
                  icon={ArrowDownRight}
                  label="Lowest"
                  value={sortedDataset[sortedDataset.length - 1]
                    ? `${sortedDataset[sortedDataset.length - 1].state} (${formatNumber(sortedDataset[sortedDataset.length - 1].value)})`
                    : '—'}
                />
                <SummaryRow icon={Users} label="Mean per state" value={formatNumber(avgPerState)} />
                <SummaryRow
                  icon={TrendingUp}
                  label="Concentration"
                  value={`Top 5 states hold ${topFiveShare.toFixed(1)}%`}
                  positive
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft p-6">
          <h2 className="mb-4 text-[15px] font-semibold text-ink-900">State table (ranked)</h2>
          <div className="max-h-[420px] overflow-auto rounded-xl border border-ink-100">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 z-10 border-b border-ink-100 bg-surface-tint">
                <tr>
                  <th className="px-4 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">Rank</th>
                  <th className="px-4 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">State / UT</th>
                  <th className="px-4 py-2.5 text-right text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">Beneficiaries</th>
                  <th className="px-4 py-2.5 text-right text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">Share</th>
                </tr>
              </thead>
              <tbody>
                {sortedDataset.map((entry, idx) => (
                  <tr
                    key={entry.state}
                    className="cursor-pointer border-b border-ink-100 transition hover:bg-primary-50/40"
                    onClick={() => setPinnedState(entry.state)}
                  >
                    <td className="px-4 py-2.5 tabular text-ink-400">#{idx + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-ink-700">{entry.state}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular text-ink-900">{formatNumber(entry.value)}</td>
                    <td className="px-4 py-2.5 text-right tabular text-ink-500">
                      {totalBeneficiaries > 0 ? `${((entry.value / totalBeneficiaries) * 100).toFixed(2)}%` : '0.00%'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {pinnedState && (
          <>
            <div
              className="fixed inset-0 z-40 bg-ink-950/25 backdrop-blur-[2px]"
              onClick={() => setPinnedState('')}
            />
            <div className="fixed right-0 top-0 z-50 h-full w-full max-w-md overflow-y-auto border-l border-ink-100 bg-white p-6 shadow-drawer">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="eyebrow">State drill-down</p>
                  <h3 className="mt-1 text-2xl font-semibold text-ink-950">{pinnedState}</h3>
                </div>
                <button
                  onClick={() => setPinnedState('')}
                  className="rounded-lg p-2 text-ink-400 transition hover:bg-ink-50 hover:text-ink-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mb-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-ink-100 bg-surface-tint/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Selected category</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-ink-900">{CATEGORY_CONFIG[activeCategory].label}</p>
                </div>
                <div className="rounded-xl border border-ink-100 bg-surface-tint/60 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Current value</p>
                  <p className="mt-0.5 text-[15px] font-semibold tabular text-ink-900">{formatNumber(activeStateData?.value || 0)}</p>
                </div>
              </div>

              <div className="mb-5 rounded-2xl border border-ink-100 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[12.5px] font-semibold text-ink-800">Trend sparkline</p>
                  <p className="text-[10.5px] text-ink-400">{stateSeries.length} points</p>
                </div>
                {stateSeries.length ? (
                  <svg viewBox="0 0 280 90" className="h-24 w-full">
                    <path
                      d={buildSparklinePath(stateSeries, 280, 90)}
                      fill="none"
                      stroke="#2A3482"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  <p className="text-[12px] text-ink-500">No trend available for selected view.</p>
                )}

                <div className="mt-2 flex justify-between text-[10.5px] text-ink-400">
                  <span>{stateSeries[0]?.label || '—'}</span>
                  <span>{stateSeries[stateSeries.length - 1]?.label || '—'}</span>
                </div>
              </div>

              {compareMode && (
                <div className="mb-5 rounded-2xl border border-ink-100 p-4">
                  <p className="mb-3 text-[12.5px] font-semibold text-ink-800">
                    Comparison vs {CATEGORY_CONFIG[compareCategory].label}
                  </p>
                  <div className="mb-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Delta</p>
                      <p className={`mt-0.5 text-lg font-semibold tabular ${activeStateDelta >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                        {activeStateDelta >= 0 ? '+' : ''}{formatNumber(activeStateDelta)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-ink-100 bg-surface-tint/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Compare value</p>
                      <p className="mt-0.5 text-lg font-semibold tabular text-ink-900">
                        {formatNumber(compareStateValueMap.get(pinnedState) || 0)}
                      </p>
                    </div>
                  </div>

                  {compareSeries.length > 0 && (
                    <>
                      <p className="mb-2 text-[10.5px] text-ink-400">Comparison trend</p>
                      <svg viewBox="0 0 280 80" className="h-20 w-full">
                        <path
                          d={buildSparklinePath(compareSeries, 280, 80)}
                          fill="none"
                          stroke="#175853"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-ink-100 p-4">
                <p className="mb-3 text-[12.5px] font-semibold text-ink-800">Quick facts</p>
                <div className="space-y-2 text-[11.5px] text-ink-500">
                  <p>
                    National share: <span className="font-semibold text-ink-900">
                      {totalBeneficiaries > 0 ? `${(((activeStateData?.value || 0) / totalBeneficiaries) * 100).toFixed(2)}%` : '0.00%'}
                    </span>
                  </p>
                  <p>
                    Current rank: <span className="font-semibold text-ink-900">
                      #{Math.max(sortedDataset.findIndex((entry) => entry.state === pinnedState) + 1, 0)}
                    </span>
                  </p>
                  <p>
                    Category: <span className="font-semibold text-ink-900">{CATEGORY_CONFIG[activeCategory].label}</span>
                  </p>
                  {selectedPeriod && (
                    <p>
                      Active period: <span className="font-semibold text-ink-900">{selectedPeriod}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function StatPill({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-surface-tint/60 p-3">
      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-400">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <p className="truncate text-base font-semibold tabular tracking-tight text-ink-900 md:text-lg">{value}</p>
    </div>
  )
}

function SummaryRow({ icon: Icon, label, value, positive = false }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-ink-100 bg-surface-tint/50 px-3 py-2">
      <Icon className={`mt-0.5 h-3.5 w-3.5 ${positive ? 'text-emerald-600' : 'text-ink-400'}`} />
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
        <p className="text-[11.5px] font-medium leading-snug text-ink-700">{value}</p>
      </div>
    </div>
  )
}

export default GeographicalMap