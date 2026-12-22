'use client'

import { useEffect, useRef } from 'react'
import { Bookmark, ExternalLink } from 'lucide-react'
import { buildBookmarklet } from '@/lib/bookmarklet'
import type { EnrichmentProviderInfo } from './useEnrichmentProviders'

/**
 * How to sync a vendor that is read through the user's own browser: a draggable bookmark, and
 * three steps. The bookmark's address is set on the element directly, because React refuses to
 * render a `javascript:` URL.
 */
export function BrowserSyncGuide({ provider }: { provider: EnrichmentProviderInfo }) {
  const link = useRef<HTMLAnchorElement>(null)
  const source = provider.source.type === 'browser' ? provider.source : null

  useEffect(() => {
    if (!source || !link.current) return
    link.current.setAttribute(
      'href',
      buildBookmarklet({ appOrigin: window.location.origin, providerId: provider.id, vendorOrigin: source.origin, script: source.script })
    )
  }, [provider.id, source])

  if (!source) return null
  return (
    <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3 space-y-2.5 text-xs">
      <div className="flex items-center gap-2 flex-wrap">
        <a
          ref={link}
          // The real address is set in the effect above. A click here would do nothing useful.
          onClick={(e) => e.preventDefault()}
          draggable
          title={`Drag me to your bookmarks bar`}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 font-medium text-foreground shadow-sm cursor-grab active:cursor-grabbing select-none"
        >
          <Bookmark className="h-3.5 w-3.5" />
          Sync {provider.displayName}
        </a>
        <span className="text-muted-foreground">← drag this to your bookmarks bar (Ctrl/⌘+Shift+B shows it)</span>
      </div>
      <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
        <li>
          Open{' '}
          <a href={source.openUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-foreground underline underline-offset-2">
            {new URL(source.origin).host} <ExternalLink className="h-3 w-3" />
          </a>{' '}
          and log in as usual.
        </li>
        <li>Click the “Sync {provider.displayName}” bookmark while you are on that site.</li>
        <li>A small Wridhy window opens. Pick the dates and press the button. Keep both windows open until it says Done.</li>
      </ol>
      <p className="text-muted-foreground">
        Nothing is installed. Your {provider.displayName} login stays in your browser: only the order details are sent to Wridhy.
        Click the bookmark again whenever you want to sync new orders, for example after importing a statement.
      </p>
    </div>
  )
}
