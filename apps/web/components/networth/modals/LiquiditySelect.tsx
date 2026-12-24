'use client'

import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ASSET_LIQUIDITY_LABELS, type AssetLiquidity } from '@wridhy/utils'

interface LiquiditySelectProps {
  value: AssetLiquidity
  onChange: (value: AssetLiquidity) => void
}

/** Per-asset choice between easy and hard to liquidate; feeds the "easy to liquidate" net worth. */
export function LiquiditySelect({ value, onChange }: LiquiditySelectProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor="liquidity">Liquidity</Label>
      <Select value={value} onValueChange={(val) => val && onChange(val as AssetLiquidity)}>
        <SelectTrigger id="liquidity">
          <SelectValue placeholder="Select liquidity" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="liquid">{ASSET_LIQUIDITY_LABELS.liquid}</SelectItem>
          <SelectItem value="illiquid">{ASSET_LIQUIDITY_LABELS.illiquid}</SelectItem>
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        Hard to liquidate assets (property, EPF, PPF) count towards net worth but not towards easy to liquidate net worth.
      </p>
    </div>
  )
}
