import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { BrandLogo } from '../components/ui/BrandMark'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'

export default function Login() {
  const { isAuthenticated, booting, login } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app text-sm text-muted">
        Checking session…
      </div>
    )
  }

  if (isAuthenticated) {
    const redirect = location.state?.from || '/'
    return <Navigate to={redirect} replace />
  }

  const validate = () => {
    const next = {}
    if (!email.trim()) next.email = 'Email is required'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email'
    if (!password) next.password = 'Password is required'
    else if (password.length < 6) next.password = 'Password must be at least 6 characters'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setLoading(true)
    const result = await login(email.trim(), password)
    setLoading(false)

    if (result.ok) {
      toast({ title: 'Welcome back', description: `Signed in as ${result.user?.name || 'Admin'}`, variant: 'success' })
      navigate(location.state?.from || '/', { replace: true })
    } else {
      setErrors({ form: result.error })
      toast({ title: 'Sign in failed', description: result.error, variant: 'danger' })
    }
  }

  return (
    <div className="min-h-screen bg-app">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-2">
        <section className="relative hidden overflow-hidden bg-[#0F172A] px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute inset-0">
            <div className="brand-stripe absolute inset-x-0 top-0 h-1.5" />
            <div className="absolute -left-16 top-20 h-72 w-72 rounded-full bg-brand-blue/40 blur-3xl" />
            <div className="absolute right-0 top-1/3 h-56 w-56 rounded-full bg-brand-red/25 blur-3xl" />
            <div className="absolute bottom-10 left-1/4 h-64 w-64 rounded-full bg-brand-green/25 blur-3xl" />
            <div className="absolute -bottom-10 right-10 h-48 w-48 rounded-full bg-brand-yellow/25 blur-3xl" />
            <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_1px_1px,#fff_1px,transparent_0)] [background-size:22px_22px]" />
          </div>

          <div className="relative z-10">
            <div className="mb-8 flex w-fit rounded-2xl bg-white px-4 py-3 shadow-card">
              <BrandLogo className="h-12" />
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80">
              <ShieldCheck className="h-3.5 w-3.5" />
              Enterprise HRMS
            </div>
            <h1 className="mt-8 max-w-md text-4xl font-semibold leading-tight tracking-tight">
              Run your people operations with clarity.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/70">
              Keyrank Admin connects to your live backend for secure authentication and workforce control.
            </p>
          </div>

          <div className="relative z-10 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/70 backdrop-blur">
            Sign in with your admin email and password from the Keyrank backend.
          </div>
        </section>

        <section className="flex items-center justify-center px-4 py-10 sm:px-8">
          <form className="w-full max-w-md rounded-[14px] border border-border bg-white p-8 shadow-card sm:p-10" onSubmit={onSubmit}>
            <div className="mb-8">
              <BrandLogo className="mb-6 h-12 lg:hidden" />
              <h2 className="text-2xl font-semibold text-ink">Welcome back</h2>
              <p className="mt-1 text-sm text-muted">Sign in with your admin account.</p>
            </div>

            <div className="space-y-4">
              <div>
                <Input
                  label="Email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  error={errors.email}
                />
                {errors.email ? <p className="mt-1 text-xs text-danger">{errors.email}</p> : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-border bg-white px-3 py-2.5 pr-10 text-sm text-ink outline-none ring-primary/20 focus:border-primary focus:ring-4"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password ? <p className="mt-1 text-xs text-danger">{errors.password}</p> : null}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 text-sm">
              <label className="inline-flex items-center gap-2 text-muted">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                />
                Keep me signed in this session
              </label>
            </div>

            {errors.form ? (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">{errors.form}</p>
            ) : null}

            <Button className="mt-6 w-full" type="submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </section>
      </div>
    </div>
  )
}
