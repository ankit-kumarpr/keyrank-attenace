import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Camera, LogOut, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  getApiErrorMessage,
  getMyProfileRequest,
  updateMyProfileRequest,
} from '../api/auth.api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { digitsOnly, phoneSchema, pincodeSchema } from '../utils/validators'

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Valid email required'),
  phone: phoneSchema,
  city: z.string().trim().min(1, 'City required'),
  state: z.string().trim().min(1, 'State required'),
  pincode: pincodeSchema,
  locality: z.string().trim().min(1, 'Locality required'),
  street: z.string().trim().min(1, 'Street required'),
  landmark: z.string().optional(),
})

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password required'),
    newPassword: z
      .string()
      .min(8, 'Minimum 8 characters')
      .max(64, 'Maximum 64 characters')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirmPassword: z.string().min(1, 'Confirm password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export default function Profile() {
  const { user, setUser, logout, refreshProfile } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingPwd, setSavingPwd] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [photoFile, setPhotoFile] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)

  const profileForm = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      city: '',
      state: '',
      pincode: '',
      locality: '',
      street: '',
      landmark: '',
    },
  })

  const pwdForm = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  const applyProfile = (data) => {
    setProfile(data)
    setUser(data)
    profileForm.reset({
      name: data.name || '',
      email: data.email || '',
      phone: data.phone || '',
      city: data.address?.city || '',
      state: data.address?.state || '',
      pincode: data.address?.pincode || '',
      locality: data.address?.locality || '',
      street: data.address?.street || '',
      landmark: data.address?.landmark || '',
    })
  }

  const load = async () => {
    setLoading(true)
    try {
      const data = await getMyProfileRequest()
      if (data.data) applyProfile(data.data)
    } catch (error) {
      toast({ title: 'Failed to load profile', description: getApiErrorMessage(error), variant: 'danger' })
      const me = await refreshProfile()
      if (me) applyProfile(me)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!photoFile) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(photoFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const onProfileSave = profileForm.handleSubmit(async (values) => {
    setSaving(true)
    try {
      const data = await updateMyProfileRequest(
        {
          name: values.name,
          email: values.email,
          phone: values.phone,
          address: {
            city: values.city,
            state: values.state,
            pincode: values.pincode,
            locality: values.locality,
            street: values.street,
            ...(values.landmark ? { landmark: values.landmark } : {}),
          },
        },
        { file: photoFile, removePhoto },
      )
      applyProfile(data.data)
      setPhotoFile(null)
      setRemovePhoto(false)
      toast({ title: 'Profile updated', description: data.message, variant: 'success' })
    } catch (error) {
      toast({ title: 'Update failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  })

  const onPasswordSave = pwdForm.handleSubmit(async (values) => {
    setSavingPwd(true)
    try {
      const data = await updateMyProfileRequest({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      if (data.data) applyProfile(data.data)
      pwdForm.reset({ currentPassword: '', newPassword: '', confirmPassword: '' })
      toast({ title: 'Password updated', description: data.message, variant: 'success' })
    } catch (error) {
      toast({ title: 'Password update failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSavingPwd(false)
    }
  })

  const onLogout = async () => {
    setLoggingOut(true)
    const result = await logout()
    setLoggingOut(false)
    if (result?.ok === false) {
      toast({ title: 'Signed out locally', description: result.error, variant: 'warning' })
    } else {
      toast({ title: 'Signed out', description: 'Logged out from server.', variant: 'success' })
    }
    navigate('/login', { replace: true })
  }

  const display = profile || user
  const avatarSrc = previewUrl || (!removePhoto ? display?.profilePhoto?.url : null)

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'My Profile' }]} />
      <PageHeader
        title="My Profile"
        description="Admins can update all of their profile details anytime."
        actions={
          <Button variant="secondary" onClick={onLogout} disabled={loggingOut}>
            <LogOut className="h-4 w-4" />
            {loggingOut ? 'Signing out…' : 'Logout'}
          </Button>
        }
      />

      {loading ? (
        <div className="card p-10 text-center text-sm text-muted">Loading profile…</div>
      ) : !display ? (
        <div className="card p-10 text-center text-sm text-muted">Profile not available.</div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-6 lg:col-span-1">
              <div className="flex flex-col items-center text-center">
                <Avatar name={display.name} src={avatarSrc} size="lg" />
                <h2 className="mt-4 text-lg font-semibold text-ink">{display.name}</h2>
                <p className="text-sm text-muted">{display.email}</p>
                <div className="mt-2">
                  <Badge tone="success">{display.userType || 'ADMIN'}</Badge>
                </div>

                <div className="mt-6 flex w-full flex-col gap-2">
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:opacity-95">
                    <Camera className="h-4 w-4" />
                    Change photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={saving}
                      onChange={(e) => {
                        setPhotoFile(e.target.files?.[0] || null)
                        setRemovePhoto(false)
                      }}
                    />
                  </label>
                  {(display.profilePhoto?.url || photoFile) && !removePhoto ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving}
                      onClick={() => {
                        setPhotoFile(null)
                        setRemovePhoto(true)
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove photo
                    </Button>
                  ) : null}
                  {photoFile || removePhoto ? (
                    <p className="text-xs text-muted">Photo changes apply when you save the profile.</p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="card p-6 lg:col-span-2">
              <h3 className="text-base font-semibold text-ink">Profile details</h3>
              <p className="mt-1 text-sm text-muted">You can edit name, email, phone, and address.</p>
              <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={onProfileSave}>
                <Input label="Full name" {...profileForm.register('name')} error={profileForm.formState.errors.name?.message} />
                <Input label="Email" type="email" {...profileForm.register('email')} error={profileForm.formState.errors.email?.message} />
                <Input
                  label="Phone (10 digits)"
                  inputMode="numeric"
                  maxLength={10}
                  {...profileForm.register('phone', {
                    onChange: (e) => {
                      e.target.value = digitsOnly(e.target.value, 10)
                    },
                  })}
                  error={profileForm.formState.errors.phone?.message}
                />
                <Input label="City" {...profileForm.register('city')} error={profileForm.formState.errors.city?.message} />
                <Input label="State" {...profileForm.register('state')} error={profileForm.formState.errors.state?.message} />
                <Input
                  label="Pincode (6 digits)"
                  inputMode="numeric"
                  maxLength={6}
                  {...profileForm.register('pincode', {
                    onChange: (e) => {
                      e.target.value = digitsOnly(e.target.value, 6)
                    },
                  })}
                  error={profileForm.formState.errors.pincode?.message}
                />
                <Input label="Locality" {...profileForm.register('locality')} error={profileForm.formState.errors.locality?.message} />
                <Input label="Street" {...profileForm.register('street')} error={profileForm.formState.errors.street?.message} />
                <div className="sm:col-span-2">
                  <Input label="Landmark (optional)" {...profileForm.register('landmark')} />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving…' : 'Save profile'}
                  </Button>
                </div>
              </form>
            </div>
          </div>

          <div className="card mt-4 p-6">
            <h3 className="text-base font-semibold text-ink">Change password</h3>
            <p className="mt-1 text-sm text-muted">Enter your current password to set a new one.</p>
            <form className="mt-4 grid max-w-xl gap-4" onSubmit={onPasswordSave}>
              <Input
                label="Current password"
                type="password"
                {...pwdForm.register('currentPassword')}
                error={pwdForm.formState.errors.currentPassword?.message}
              />
              <Input
                label="New password"
                type="password"
                {...pwdForm.register('newPassword')}
                error={pwdForm.formState.errors.newPassword?.message}
              />
              <Input
                label="Confirm password"
                type="password"
                {...pwdForm.register('confirmPassword')}
                error={pwdForm.formState.errors.confirmPassword?.message}
              />
              <div>
                <Button type="submit" disabled={savingPwd}>
                  {savingPwd ? 'Updating…' : 'Update password'}
                </Button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  )
}
