import { useState } from 'react'
import { format } from 'date-fns'
import { buildSetAttendanceFormData, getApiErrorMessage, setAttendance } from '../../api/attendance.api'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Select } from '../ui/Select'
import { Textarea } from '../ui/Textarea'

const toLocalInput = (time) => (time ? format(new Date(time), "yyyy-MM-dd'T'HH:mm") : '')

/** Prefill values for the modal from an attendance record (as returned by the API). */
export function prefillFromRecord({ employee, dateKey, record }) {
  return {
    employee: employee || '',
    dateKey,
    status: record?.status || 'ABSENT',
    punchInTime: toLocalInput(record?.punchIn?.time),
    punchOutTime: toLocalInput(record?.punchOut?.time),
    remark: record?.remark || '',
  }
}

/** Remount with a new `key` each time it opens so the form picks up the new prefill. */
export function SetAttendanceModal({ open, onClose, initial = {}, employees = [], onSaved }) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(() => ({
    employee: '',
    dateKey: format(new Date(), 'yyyy-MM-dd'),
    status: 'ABSENT',
    punchInTime: '',
    punchOutTime: '',
    remark: '',
    ...initial,
    punchInPhoto: null,
    punchOutPhoto: null,
  }))

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const onSubmit = async (e) => {
    e.preventDefault()
    if (!form.employee || !form.dateKey) {
      toast({ title: 'Employee and date required', variant: 'danger' })
      return
    }
    if (form.status !== 'ABSENT' && !form.punchInTime) {
      toast({ title: 'Punch-in time required for present', variant: 'danger' })
      return
    }
    if (form.status === 'COMPLETED' && !form.punchOutTime) {
      toast({ title: 'Punch-out time required for completed', variant: 'danger' })
      return
    }

    setSaving(true)
    try {
      const data = await setAttendance(buildSetAttendanceFormData(form))
      toast({ title: 'Attendance saved', description: data.message, variant: 'success' })
      onClose()
      await onSaved?.()
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Set attendance" size="lg">
      <form className="space-y-4" onSubmit={onSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Employee"
            value={form.employee}
            onChange={set('employee')}
            placeholder="Select employee"
            options={employees.map((e) => ({
              value: e._id,
              label: `${e.name}${e.employeeId ? ` (${e.employeeId})` : ''}`,
            }))}
          />
          <Input label="Date" type="date" value={form.dateKey} onChange={set('dateKey')} />
          <Select
            label="Status"
            value={form.status}
            onChange={set('status')}
            options={[
              { value: 'ABSENT', label: 'Absent' },
              { value: 'OPEN', label: 'Present (open / no punch-out)' },
              { value: 'COMPLETED', label: 'Present (completed)' },
            ]}
          />
          {form.status !== 'ABSENT' ? (
            <>
              <Input label="Punch in" type="datetime-local" value={form.punchInTime} onChange={set('punchInTime')} />
              {form.status === 'COMPLETED' ? (
                <Input label="Punch out" type="datetime-local" value={form.punchOutTime} onChange={set('punchOutTime')} />
              ) : null}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">Punch-in photo (optional)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setForm((f) => ({ ...f, punchInPhoto: e.target.files?.[0] || null }))}
                  className="block w-full text-sm text-muted"
                />
              </div>
              {form.status === 'COMPLETED' ? (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-ink">Punch-out photo (optional)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setForm((f) => ({ ...f, punchOutPhoto: e.target.files?.[0] || null }))}
                    className="block w-full text-sm text-muted"
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        <Textarea label="Remark" value={form.remark} onChange={set('remark')} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save attendance'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
