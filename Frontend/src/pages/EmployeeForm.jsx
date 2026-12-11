import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Camera, Save } from 'lucide-react'
import {
  buildEmployeeFormData,
  createEmployee,
  getApiErrorMessage,
  getEmployee,
  updateEmployee,
} from '../api/employee.api'
import { listDepartments } from '../api/department.api'
import { listDesignationsByDepartment } from '../api/designation.api'
import { useToast } from '../context/ToastContext'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { Textarea } from '../components/ui/Textarea'
import { digitsOnly, phoneSchema, pincodeSchema } from '../utils/validators'

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Valid email required'),
  phone: phoneSchema,
  department: z.string().min(1, 'Select department'),
  designation: z.string().min(1, 'Select designation'),
  salary: z.coerce.number().min(0, 'Salary required'),
  joiningDate: z.string().min(1, 'Joining date required'),
  dob: z.string().min(1, 'Date of birth required'),
  responsibility: z.string().trim().min(2, 'Responsibility required'),
  city: z.string().trim().min(1, 'City required'),
  state: z.string().trim().min(1, 'State required'),
  pincode: pincodeSchema,
  locality: z.string().trim().min(1, 'Locality required'),
  street: z.string().trim().min(1, 'Street required'),
  landmark: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'BLOCKED']).optional(),
})

const emptyValues = {
  name: '',
  email: '',
  phone: '',
  department: '',
  designation: '',
  salary: '',
  joiningDate: '',
  dob: '',
  responsibility: '',
  city: '',
  state: '',
  pincode: '',
  locality: '',
  street: '',
  landmark: '',
  status: 'ACTIVE',
}

export default function EmployeeForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [departments, setDepartments] = useState([])
  const [designations, setDesignations] = useState([])
  const [existingPhoto, setExistingPhoto] = useState(null)
  const [photoFile, setPhotoFile] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: emptyValues,
  })

  const deptWatch = form.watch('department')

  const loadDepartments = useCallback(async () => {
    try {
      const data = await listDepartments({ page: 1, limit: 100, status: 'ACTIVE' })
      setDepartments(data.data || [])
    } catch (error) {
      toast({ title: 'Failed to load departments', description: getApiErrorMessage(error), variant: 'danger' })
    }
  }, [toast])

  const loadDesignations = useCallback(
    async (departmentId) => {
      if (!departmentId) {
        setDesignations([])
        return
      }
      try {
        const data = await listDesignationsByDepartment(departmentId)
        setDesignations(data.data || [])
      } catch (error) {
        toast({ title: 'Failed to load designations', description: getApiErrorMessage(error), variant: 'danger' })
        setDesignations([])
      }
    },
    [toast],
  )

  useEffect(() => {
    loadDepartments()
  }, [loadDepartments])

  useEffect(() => {
    loadDesignations(deptWatch)
  }, [deptWatch, loadDesignations])

  useEffect(() => {
    if (!isEdit) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const res = await getEmployee(id)
        if (cancelled) return
        const emp = res.data
        if (!emp) throw new Error('Employee not found')
        const deptId = emp.department?._id || emp.department || ''
        await loadDesignations(deptId)
        form.reset({
          name: emp.name || '',
          email: emp.email || '',
          phone: emp.phone || '',
          department: deptId,
          designation: emp.designation?._id || emp.designation || '',
          salary: emp.salary ?? '',
          joiningDate: emp.joiningDate ? String(emp.joiningDate).slice(0, 10) : '',
          dob: emp.dob ? String(emp.dob).slice(0, 10) : '',
          responsibility: emp.responsibility || '',
          city: emp.address?.city || '',
          state: emp.address?.state || '',
          pincode: emp.address?.pincode || '',
          locality: emp.address?.locality || '',
          street: emp.address?.street || '',
          landmark: emp.address?.landmark || '',
          status: emp.status || 'ACTIVE',
        })
        setExistingPhoto(emp.profilePhoto || null)
      } catch (error) {
        toast({ title: 'Failed to load employee', description: getApiErrorMessage(error), variant: 'danger' })
        navigate('/employees', { replace: true })
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, isEdit, form, loadDesignations, navigate, toast])

  useEffect(() => {
    if (!photoFile) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(photoFile)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const designationOptions = useMemo(
    () => designations.map((d) => ({ value: d._id, label: d.name })),
    [designations],
  )

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      const fd = buildEmployeeFormData(values, {
        isCreate: !isEdit,
        profilePhotoFile: photoFile,
        removeProfilePhoto: removePhoto,
      })
      if (isEdit) {
        const data = await updateEmployee(id, fd)
        toast({ title: 'Employee updated', description: data.message, variant: 'success' })
      } else {
        const data = await createEmployee(fd)
        toast({
          title: 'Employee created',
          description: data.emailSent
            ? 'Welcome email sent. Default password is phone number.'
            : 'Created. Default password is phone number.',
          variant: 'success',
        })
      }
      navigate('/employees')
    } catch (error) {
      toast({ title: 'Save failed', description: getApiErrorMessage(error), variant: 'danger' })
    } finally {
      setSaving(false)
    }
  })

  const avatarSrc = previewUrl || (!removePhoto ? existingPhoto?.url : null)
  const errors = form.formState.errors

  if (loading) {
    return <div className="py-20 text-center text-sm text-muted">Loading employee form…</div>
  }

  return (
    <div>
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Employees', href: '/employees' },
          { label: isEdit ? 'Edit' : 'Register' },
        ]}
      />
      <PageHeader
        title={isEdit ? 'Edit employee' : 'Register employee'}
        description={
          isEdit
            ? 'Update employee details, assignment, and address.'
            : 'Create a new employee account. Default login password will be the phone number.'
        }
        actions={
          <Button variant="secondary" onClick={() => navigate('/employees')}>
            <ArrowLeft className="h-4 w-4" />
            Back to list
          </Button>
        }
      />

      <form onSubmit={onSubmit} className="space-y-4">
        {/* Photo + basic */}
        <section className="card p-5 sm:p-6">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink">Basic information</h3>
              <p className="mt-1 text-sm text-muted">Personal and contact details</p>
            </div>
            <div className="flex items-center gap-4">
              <Avatar name={form.watch('name') || 'Employee'} src={avatarSrc} size="lg" />
              <div className="space-y-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-app">
                  <Camera className="h-4 w-4" />
                  Upload photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      setPhotoFile(e.target.files?.[0] || null)
                      setRemovePhoto(false)
                    }}
                  />
                </label>
                {(existingPhoto?.url || photoFile) && !removePhoto ? (
                  <button
                    type="button"
                    className="block text-xs text-danger hover:underline"
                    onClick={() => {
                      setPhotoFile(null)
                      setRemovePhoto(true)
                    }}
                  >
                    Remove photo
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Full name" {...form.register('name')} error={errors.name?.message} />
            <Input
              label="Email"
              type="email"
              disabled={isEdit}
              {...form.register('email')}
              error={errors.email?.message}
            />
            <Input
              label="Phone (10 digits)"
              inputMode="numeric"
              maxLength={10}
              {...form.register('phone', {
                onChange: (e) => {
                  e.target.value = digitsOnly(e.target.value, 10)
                },
              })}
              error={errors.phone?.message}
            />
            <Input label="Salary" type="number" {...form.register('salary')} error={errors.salary?.message} />
          </div>
        </section>

        {/* Job */}
        <section className="card p-5 sm:p-6">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-ink">Job details</h3>
            <p className="mt-1 text-sm text-muted">Department, designation and dates</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Department"
              placeholder="Select department"
              options={departments.map((d) => ({ value: d._id, label: d.name }))}
              {...form.register('department', {
                onChange: () => form.setValue('designation', ''),
              })}
              error={errors.department?.message}
            />
            <Select
              label="Designation"
              placeholder="Select designation"
              options={designationOptions}
              {...form.register('designation')}
              error={errors.designation?.message}
            />
            <Input label="Joining date" type="date" {...form.register('joiningDate')} error={errors.joiningDate?.message} />
            <Input label="Date of birth" type="date" {...form.register('dob')} error={errors.dob?.message} />
            {isEdit ? (
              <Select
                label="Status"
                options={[
                  { value: 'ACTIVE', label: 'Active' },
                  { value: 'INACTIVE', label: 'Inactive' },
                  { value: 'BLOCKED', label: 'Blocked' },
                ]}
                {...form.register('status')}
              />
            ) : null}
          </div>
          <div className="mt-4">
            <Textarea
              label="Responsibility"
              {...form.register('responsibility')}
              error={errors.responsibility?.message}
            />
          </div>
        </section>

        {/* Address */}
        <section className="card p-5 sm:p-6">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-ink">Address</h3>
            <p className="mt-1 text-sm text-muted">Full residential address</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Street" {...form.register('street')} error={errors.street?.message} />
            <Input label="Locality" {...form.register('locality')} error={errors.locality?.message} />
            <Input label="City" {...form.register('city')} error={errors.city?.message} />
            <Input label="State" {...form.register('state')} error={errors.state?.message} />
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

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          {!isEdit ? (
            <p className="text-sm text-muted">Default password is the phone number. A welcome email will be sent automatically when possible.</p>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/employees')}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Register employee'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
