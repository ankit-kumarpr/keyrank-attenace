import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Building2, Clock, Crosshair, MapPin, Save, Upload } from 'lucide-react'
import { getApiErrorMessage, getCompanyProfile, updateCompanyProfile } from '../api/company.api'
import { useToast } from '../context/ToastContext'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { digitsOnly, pincodeSchema } from '../utils/validators'

const schema = z.object({
  name: z.string().trim().min(2, 'Company name required'),
  latitude: z.coerce.number().min(-90, 'Invalid latitude').max(90, 'Invalid latitude'),
  longitude: z.coerce.number().min(-180, 'Invalid longitude').max(180, 'Invalid longitude'),
  attendanceRangeMeters: z.coerce.number().min(10, 'Min 10m').max(50000, 'Max 50000m'),
  street: z.string().trim().min(1, 'Street required'),
  locality: z.string().trim().min(1, 'Locality required'),
  city: z.string().trim().min(1, 'City required'),
  state: z.string().trim().min(1, 'State required'),
  pincode: pincodeSchema,
  landmark: z.string().optional(),
  officeStartTime: z.string().optional(),
  officeEndTime: z.string().optional(),
  graceMinutes: z.coerce.number().int('Whole minutes only').min(0, 'Min 0').max(180, 'Max 180 minutes'),
}).superRefine((v, ctx) => {
  if (!v.officeStartTime && !v.officeEndTime) return
  if (!v.officeStartTime) ctx.addIssue({ code: 'custom', path: ['officeStartTime'], message: 'Start time required' })
  if (!v.officeEndTime) ctx.addIssue({ code: 'custom', path: ['officeEndTime'], message: 'End time required' })
  if (v.officeStartTime && v.officeEndTime && v.officeEndTime <= v.officeStartTime) {
    ctx.addIssue({ code: 'custom', path: ['officeEndTime'], message: 'End time must be after start time' })
  }
})

const timingValues = (c) => ({
  officeStartTime: c?.officeTimings?.startTime || '',
  officeEndTime: c?.officeTimings?.endTime || '',
  graceMinutes: c?.officeTimings?.graceMinutes ?? 0,
})

const shiftLength = (start, end) => {
  if (!start || !end || end <= start) return null
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  const total = eh * 60 + em - (sh * 60 + sm)
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`
}

const emptyValues = {
  ...timingValues(null),
  name: '',
  latitude: '',
  longitude: '',
  attendanceRangeMeters: 100,
  street: '',
  locality: '',
  city: '',
  state: '',
  pincode: '',
  landmark: '',
}

export default function CompanyProfile() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)
  const [logoUrl, setLogoUrl] = useState(null)
  const [logoFile, setLogoFile] = useState(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [configured, setConfigured] = useState(false)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: emptyValues,
  })

  const load = async () => {
    setLoading(true)
    try {
      const data = await getCompanyProfile()
      setConfigured(Boolean(data.meta?.configured && data.data))
      if (data.data) {
        const c = data.data
        form.reset({
          name: c.name || '',
          latitude: c.location?.latitude ?? '',
          longitude: c.location?.longitude ?? '',
          attendanceRangeMeters: c.attendanceRangeMeters ?? 100,
          street: c.address?.street || '',
          locality: c.address?.locality || '',
          city: c.address?.city || '',
          state: c.address?.state || '',
          pincode: c.address?.pincode || '',
          landmark: c.address?.landmark || '',
          ...timingValues(c),
        })
        setLogoUrl(c.logo?.url || null)
      } else {
        form.reset(emptyValues)
        setLogoUrl(null)
      }
      setLogoFile(null)
      setRemoveLogo(false)
    } catch (error) {
      toast({ title: 'Failed to load company profile', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!logoFile) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(logoFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [logoFile])

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: 'Geolocation not supported', variant: 'danger' })
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        form.setValue('latitude', Number(pos.coords.latitude.toFixed(6)))
        form.setValue('longitude', Number(pos.coords.longitude.toFixed(6)))
        toast({ title: 'Location captured', description: 'Latitude & longitude filled from device.', variant: 'success' })
        setLocating(false)
      },
      (err) => {
        toast({
          title: 'Could not get location',
          description: err.message || 'Allow location permission and try again.',
          variant: 'danger',
        })
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      const data = await updateCompanyProfile(
        {
          name: values.name,
          latitude: values.latitude,
          longitude: values.longitude,
          attendanceRangeMeters: values.attendanceRangeMeters,
          officeStartTime: values.officeStartTime || '',
          officeEndTime: values.officeEndTime || '',
          graceMinutes: values.graceMinutes,
          address: {
            street: values.street,
            locality: values.locality,
            city: values.city,
            state: values.state,
            pincode: values.pincode,
            ...(values.landmark ? { landmark: values.landmark } : {}),
          },
        },
        { logoFile, removeLogo },
      )
      toast({ title: 'Company profile saved', description: data.message, variant: 'success' })
      setConfigured(true)
      setLogoUrl(data.data?.logo?.url || null)
      setLogoFile(null)
      setRemoveLogo(false)
      if (data.data) {
        form.reset({
          name: data.data.name || '',
          latitude: data.data.location?.latitude ?? '',
          longitude: data.data.location?.longitude ?? '',
          attendanceRangeMeters: data.data.attendanceRangeMeters ?? 100,
          street: data.data.address?.street || '',
          locality: data.data.address?.locality || '',
          city: data.data.address?.city || '',
          state: data.data.address?.state || '',
          pincode: data.data.address?.pincode || '',
          landmark: data.data.address?.landmark || '',
          ...timingValues(data.data),
        })
      }
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  })

  const errors = form.formState.errors
  const displayLogo = previewUrl || (!removeLogo ? logoUrl : null)
  const officeLength = shiftLength(form.watch('officeStartTime'), form.watch('officeEndTime'))

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Company Profile' }]} />
      <PageHeader
        title="Company Profile"
        description="Manage company logo, office address, GPS location, and the attendance geofence range. Admins can update these anytime."
      />

      {loading ? (
        <div className="card p-10 text-center text-sm text-muted">Loading company profile…</div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {!configured ? (
            <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-ink">
              Company profile is not set yet. Save it first — employees can mark attendance only within this range afterward.
            </div>
          ) : null}

          <section className="card p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink">Brand</h3>
                <p className="mt-1 text-sm text-muted">Company name and logo</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-border bg-app">
                  {displayLogo ? (
                    <img src={displayLogo} alt="Logo" className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="h-7 w-7 text-muted" />
                  )}
                </div>
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-app">
                    <Upload className="h-4 w-4" />
                    Upload logo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      onChange={(e) => {
                        setLogoFile(e.target.files?.[0] || null)
                        setRemoveLogo(false)
                      }}
                    />
                  </label>
                  {(logoUrl || logoFile) && !removeLogo ? (
                    <button
                      type="button"
                      className="block text-xs text-danger hover:underline"
                      onClick={() => {
                        setLogoFile(null)
                        setRemoveLogo(true)
                      }}
                    >
                      Remove logo
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Input label="Company name" {...form.register('name')} error={errors.name?.message} />
              </div>
              <Input
                label="Attendance range (meters)"
                type="number"
                {...form.register('attendanceRangeMeters')}
                error={errors.attendanceRangeMeters?.message}
              />
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
                  <MapPin className="h-4 w-4 text-primary" />
                  Office location (GPS)
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Employees can punch only within <strong>{form.watch('attendanceRangeMeters') || 100}m</strong> of this point.
                </p>
              </div>
              <Button type="button" variant="secondary" onClick={useCurrentLocation} disabled={locating}>
                <Crosshair className="h-4 w-4" />
                {locating ? 'Detecting…' : 'Use current location'}
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input label="Latitude" type="number" step="any" {...form.register('latitude')} error={errors.latitude?.message} />
              <Input label="Longitude" type="number" step="any" {...form.register('longitude')} error={errors.longitude?.message} />
              <Input label="City" {...form.register('city')} error={errors.city?.message} />
              <Input label="State" {...form.register('state')} error={errors.state?.message} />
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
                  <Clock className="h-4 w-4 text-primary" />
                  Office timings
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Used in attendance reports to show late arrival, early leaving and how many hours were worked short.
                  Leave both times empty to turn this off.
                </p>
              </div>
              {officeLength ? (
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  Full day = {officeLength}
                </span>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Office start time"
                type="time"
                {...form.register('officeStartTime')}
                error={errors.officeStartTime?.message}
              />
              <Input
                label="Office end time"
                type="time"
                {...form.register('officeEndTime')}
                error={errors.officeEndTime?.message}
              />
              <Input
                label="Late grace (minutes)"
                type="number"
                min={0}
                max={180}
                {...form.register('graceMinutes')}
                error={errors.graceMinutes?.message}
              />
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="mb-5">
              <h3 className="text-base font-semibold text-ink">Address details</h3>
              <p className="mt-1 text-sm text-muted">Full office address</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input label="Street" {...form.register('street')} error={errors.street?.message} />
              <Input label="Locality" {...form.register('locality')} error={errors.locality?.message} />
              <Input
                label="Pincode (6 digits)"
                inputMode="numeric"
                maxLength={6}
                {...form.register('pincode', {
                  onChange: (e) => {
                    e.target.value = digitsOnly(e.target.value, 6)
                  },
                })}
                error={errors.pincode?.message}
              />
              <Input label="Landmark (optional)" {...form.register('landmark')} />
            </div>
          </section>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={load} disabled={saving}>
              Reset
            </Button>
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving…' : 'Save company profile'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
