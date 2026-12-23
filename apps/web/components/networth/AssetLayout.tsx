'use client'

import { MutualFundsTable, MutualFundAsset } from './tables/MutualFundsTable'
import { StocksTable, StockAsset } from './tables/StocksTable'
import { DepositsTable, DepositAsset } from './tables/DepositsTable'
import { SavingsTable, SavingsAsset } from './tables/SavingsTable'
import { GenericAssetTable, GenericAsset } from './tables/GenericAssetTable'

interface AssetLayoutProps {
  assets: any[] // From API
  onAdd: (data: any, id?: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  owners?: any[]
  defaultOwnerId?: string
  inlineEdit?: boolean
  /** Called after a statement sync changed the funds, so the page can reload */
  onSynced?: () => void
}

export function AssetLayout({ assets, onAdd, onDelete, owners, defaultOwnerId, inlineEdit, onSynced }: AssetLayoutProps) {
  // Partition assets into groups sorted alphabetically by name
  const mfAssets = assets.filter(a => a.type === 'mutual_fund').sort((a, b) => a.name.localeCompare(b.name)) as MutualFundAsset[]
  const stockAssets = assets.filter(a => a.type === 'stock').sort((a, b) => a.name.localeCompare(b.name)) as StockAsset[]
  const depositAssets = assets.filter(a => ['fixed_deposit', 'recurring_deposit', 'ppf'].includes(a.type)).sort((a, b) => a.name.localeCompare(b.name)) as DepositAsset[]
  const savingsAssets = assets.filter(a => a.type === 'savings_account').sort((a, b) => a.name.localeCompare(b.name)) as SavingsAsset[]
  const genericAssets = assets.filter(a => ['real_estate', 'crypto', 'cash', 'other'].includes(a.type)).sort((a, b) => a.name.localeCompare(b.name)) as GenericAsset[]

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-border bg-card/50">
          <h2 className="font-bold text-xl text-foreground flex items-center justify-between">
            Assets Breakdown
            <span className="flex items-center gap-3">
              <span className="font-sans text-sm font-normal text-muted-foreground">Total: {assets.length} items</span>
            </span>
          </h2>
        </div>

        <div className="divide-y divide-zinc-800 space-y-4 pb-4">
          <div className="pt-2">
            <MutualFundsTable assets={mfAssets} onAdd={onAdd} onDelete={onDelete} owners={owners} defaultOwnerId={defaultOwnerId} inlineEdit={inlineEdit} onSynced={onSynced} />
          </div>
          <div className="pt-2">
            <StocksTable assets={stockAssets} onAdd={onAdd} onDelete={onDelete} owners={owners} defaultOwnerId={defaultOwnerId} inlineEdit={inlineEdit} onSynced={onSynced} />
          </div>
          <div className="pt-2">
            <DepositsTable assets={depositAssets} onAdd={onAdd} onDelete={onDelete} owners={owners} defaultOwnerId={defaultOwnerId} inlineEdit={inlineEdit} />
          </div>
          <div className="pt-2">
            <SavingsTable assets={savingsAssets} onAdd={onAdd} onDelete={onDelete} owners={owners} defaultOwnerId={defaultOwnerId} inlineEdit={inlineEdit} />
          </div>
          <div className="pt-2">
            <GenericAssetTable assets={genericAssets} onAdd={onAdd} onDelete={onDelete} owners={owners} defaultOwnerId={defaultOwnerId} inlineEdit={inlineEdit} />
          </div>
        </div>
      </div>
    </div>
  )
}
