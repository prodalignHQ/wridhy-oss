'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

function PastInvoicesRedirect() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const id = searchParams.get('id')

  useEffect(() => {
    const target = id
      ? `/invoices?tab=past&id=${encodeURIComponent(id)}`
      : '/invoices?tab=past'
    router.replace(target)
  }, [id, router])

  return (
    <div className="flex h-64 items-center justify-center">
      <div className="text-muted-foreground">Redirecting to Invoices...</div>
    </div>
  )
}

export default function PastInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground">Redirecting to Invoices...</div>
      }
    >
      <PastInvoicesRedirect />
    </Suspense>
  )
}
