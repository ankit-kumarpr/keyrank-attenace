import { cn } from '../../utils/cn'

export const officeTimingLabel = (office) =>
  office ? `${office.startTime} – ${office.endTime} (${office.expectedLabel})` : ''

export const timingCsvColumns = (getRecord) => [
  { label: 'Late By', getValue: (r) => (getRecord(r)?.timing?.isLate ? getRecord(r).timing.lateLabel : '') },
  { label: 'Left Early By', getValue: (r) => (getRecord(r)?.timing?.leftEarly ? getRecord(r).timing.earlyLabel : '') },
  { label: 'Short By', getValue: (r) => (getRecord(r)?.timing?.shortByMinutes ? getRecord(r).timing.shortLabel : '') },
  { label: 'Overtime', getValue: (r) => (getRecord(r)?.timing?.overtimeMinutes ? getRecord(r).timing.overtimeLabel : '') },
]

/** Late / left-early chips for a single attendance record. */
export function TimingFlags({ timing, className }) {
  if (!timing || (!timing.isLate && !timing.leftEarly)) return null
  return (
    <div className={cn('flex flex-wrap gap-1', className)}>
      {timing.isLate ? (
        <span className="rounded-md bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning">
          Late {timing.lateLabel}
        </span>
      ) : null}
      {timing.leftEarly ? (
        <span className="rounded-md bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning">
          Left early {timing.earlyLabel}
        </span>
      ) : null}
    </div>
  )
}

/** Worked duration plus how much it fell short of (or exceeded) the office day. */
export function WorkTiming({ record, className }) {
  if (!record) return <span className="text-muted">—</span>
  const timing = record.timing
  return (
    <div className={cn('whitespace-nowrap', className)}>
      <p className="font-medium text-ink">{record.workDuration || '—'}</p>
      {timing?.shortByMinutes ? (
        <p className="text-xs font-medium text-danger">{timing.shortLabel} short</p>
      ) : timing?.overtimeMinutes ? (
        <p className="text-xs font-medium text-success">+{timing.overtimeLabel} extra</p>
      ) : timing && record.status === 'COMPLETED' ? (
        <p className="text-xs text-success">Full day</p>
      ) : timing && record.status === 'OPEN' ? (
        <p className="text-xs text-muted">of {timing.expectedLabel}</p>
      ) : null}
    </div>
  )
}
