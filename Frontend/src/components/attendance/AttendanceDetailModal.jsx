import { format } from 'date-fns'
import { MapPin } from 'lucide-react'
import { cn } from '../../utils/cn'
import { Avatar } from '../ui/Avatar'
import { Badge } from '../ui/Badge'
import { Modal } from '../ui/Modal'
import { TimingFlags, WorkTiming } from './WorkTiming'

export const RECORD_STATUS_TONE = {
  COMPLETED: 'success',
  OPEN: 'warning',
  ABSENT: 'danger',
}

export function formatPunch(punch, pattern = 'dd MMM, hh:mm a') {
  if (!punch?.time) return '—'
  try {
    return format(new Date(punch.time), pattern)
  } catch {
    return '—'
  }
}

export function formatDistance(meters) {
  if (meters == null || Number.isNaN(Number(meters))) return ''
  const m = Number(meters)
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`
}

/** "45 m from office" linking to the punch spot on Google Maps; nothing for admin-set punches. */
export function PunchDistance({ location, className }) {
  if (!location) return null
  const near = location.allowedRangeMeters == null || location.distanceMeters <= location.allowedRangeMeters
  return (
    <a
      href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`}
      target="_blank"
      rel="noreferrer"
      title={`Open punch location${location.allowedRangeMeters != null ? ` · allowed ${location.allowedRangeMeters} m` : ''}`}
      className={cn(
        'inline-flex items-center gap-1 text-xs hover:underline',
        near ? 'text-success' : 'text-danger',
        className,
      )}
    >
      <MapPin className="h-3 w-3" />
      {formatDistance(location.distanceMeters)} from office
    </a>
  )
}

function PunchBlock({ label, punch }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-ink">{formatPunch(punch)}</dd>
      <PunchDistance location={punch?.location} />
      {punch?.photo?.url ? (
        <a href={punch.photo.url} target="_blank" rel="noreferrer">
          <img src={punch.photo.url} alt={label} className="mt-2 h-32 w-32 rounded-lg object-cover" />
        </a>
      ) : null}
    </div>
  )
}

export function AttendanceDetailModal({ open, onClose, detail, audits = [] }) {
  return (
    <Modal open={open} onClose={onClose} title="Attendance details" size="lg">
      {detail ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={detail.employee?.name} src={detail.employee?.profilePhoto?.url} />
            <div>
              <p className="font-semibold text-ink">{detail.employee?.name}</p>
              <p className="text-sm text-muted">
                {detail.dateKey} · <Badge tone={RECORD_STATUS_TONE[detail.status]}>{detail.status}</Badge>
              </p>
            </div>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <PunchBlock label="Punch in" punch={detail.punchIn} />
            <PunchBlock label="Punch out" punch={detail.punchOut} />
            <div>
              <dt className="text-xs text-muted">Worked</dt>
              <dd className="mt-1">
                <WorkTiming record={detail} />
                <TimingFlags timing={detail.timing} className="mt-1" />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Marked by</dt>
              <dd className="mt-1 text-ink">{detail.markedBy || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Remark</dt>
              <dd className="mt-1 text-ink">{detail.remark || '—'}</dd>
            </div>
          </dl>
          {audits.length ? (
            <div>
              <h4 className="text-sm font-semibold text-ink">Audit trail</h4>
              <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto text-sm">
                {audits.map((a) => (
                  <li key={a._id} className="rounded-lg border border-border px-3 py-2">
                    <p className="font-medium text-ink">{a.action}</p>
                    <p className="text-xs text-muted">
                      {a.actor?.name || 'System'} · {a.createdAt ? format(new Date(a.createdAt), 'dd MMM yyyy, hh:mm a') : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">Loading…</p>
      )}
    </Modal>
  )
}
