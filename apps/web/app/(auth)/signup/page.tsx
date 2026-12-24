'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { authClient } from '@/lib/auth.client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import Link from 'next/link'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store/auth.store'
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton'
import { WridhyLogo } from '@/components/layout/WridhyLogo'
import { buildAuthPathWithRedirect, getSafeRedirectPath } from '@/lib/redirect'
import { saveInviteTokenFromRedirect } from '@/lib/household-invite'
import { fetchSetupStatus } from '@/lib/setup-status'

const signupSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  confirmPassword: z.string().min(8, 'Please confirm your password'),
}).refine((values) => values.password === values.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
})

type SignupValues = z.infer<typeof signupSchema>

function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectParam = searchParams.get('redirect')
  const setUser = useAuthStore((state) => state.setUser)
  const [loading, setLoading] = useState(false)
  const [hasExistingData, setHasExistingData] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
  })

  useEffect(() => {
    saveInviteTokenFromRedirect(redirectParam)
  }, [redirectParam])

  useEffect(() => {
    fetchSetupStatus().then((status) => setHasExistingData(Boolean(status?.hasExistingData)))
  }, [])

  const onSubmit = async (data: SignupValues) => {
    setLoading(true)
    try {
      const { data: signupData, error } = await authClient.signUp.email({
        name: data.name,
        email: data.email,
        password: data.password,
      })

      if (error) {
        toast.error(error.message || 'Failed to sign up')
        return
      }

      // Nothing to verify (a local install): signup has already signed them in
      if (signupData?.user.emailVerified) {
        setUser(signupData.user)
        router.replace(getSafeRedirectPath(redirectParam, '/dashboard'))
        router.refresh()
        return
      }

      setUser(null)

      try {
        await authClient.signOut()
      } catch {
        // Better Auth may already leave the user signed out depending on config.
      }

      router.replace(`/signup-success?email=${encodeURIComponent(data.email)}`)
      router.refresh()
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'An error occurred during signup')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm bg-card border-border rounded-2xl p-4">
        <CardHeader className="text-center pb-6">
          <WridhyLogo size="lg" className="mx-auto mb-3" />
          <CardTitle className="mb-1 text-2xl">Create an account</CardTitle>
          <CardDescription className="text-muted-foreground">
            {hasExistingData
              ? 'Wridhy now asks you to sign in. Create your account: everything already here stays.'
              : 'Join Wridhy to manage your finances'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                placeholder="John Doe"
                className="bg-background border-border focus-visible:ring-primary"
                {...register('name')}
              />
              {errors.name && <p className="text-rose-700 dark:text-rose-400 text-xs mt-1">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="m@example.com"
                className="bg-background border-border focus-visible:ring-primary"
                {...register('email')}
              />
              {errors.email && <p className="text-rose-700 dark:text-rose-400 text-xs mt-1">{errors.email.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                className="bg-background border-border focus-visible:ring-primary"
                {...register('password')}
              />
              {errors.password && <p className="text-rose-700 dark:text-rose-400 text-xs mt-1">{errors.password.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <Input
                id="confirmPassword"
                type="password"
                className="bg-background border-border focus-visible:ring-primary"
                {...register('confirmPassword')}
              />
              {errors.confirmPassword && (
                <p className="text-rose-700 dark:text-rose-400 text-xs mt-1">{errors.confirmPassword.message}</p>
              )}
            </div>
            <Button
              type="submit"
              className="w-full bg-primary hover:bg-primary text-primary-foreground"
              disabled={loading}
            >
              {loading ? 'Creating account...' : 'Sign up'}
            </Button>
          </form>
          {/* Google would open a second, empty account and leave the existing data unclaimed */}
          {!hasExistingData && (
            <div className="mt-4">
              <GoogleSignInButton label="Sign up with Google" redirectTo={redirectParam} />
            </div>
          )}
        </CardContent>
        <CardFooter className="flex justify-center border-t border-border pt-6">
          <p className="text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href={buildAuthPathWithRedirect('/login', redirectParam)} className="text-primary hover:text-primary font-medium">
              Sign in
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-background p-4 text-muted-foreground">Loading...</div>}>
      <SignupForm />
    </Suspense>
  )
}
