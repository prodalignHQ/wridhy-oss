import { listBrowserProviderIds } from '@wridhy/enrichers/browser'
import { SyncClient } from './SyncClient'

export function generateStaticParams() {
  return listBrowserProviderIds().map((providerId) => ({ providerId }))
}

export default async function SyncPage({ params }: { params: Promise<{ providerId: string }> }) {
  const { providerId } = await params
  return <SyncClient providerId={providerId} />
}
