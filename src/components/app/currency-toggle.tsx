import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  setTransactionCurrency,
  useTransactionCurrency,
} from '#/lib/use-transaction-currency'

/** Switches transaction and total amounts between kwacha and dollars.
 * Account balances keep their own currency. */
export function CurrencyToggle() {
  const currency = useTransactionCurrency()
  return (
    <ToggleGroup
      type="single"
      size="sm"
      aria-label="Show amounts in"
      value={currency}
      onValueChange={(value) => {
        if (value === 'MWK' || value === 'USD') setTransactionCurrency(value)
      }}
    >
      <ToggleGroupItem value="MWK" aria-label="Kwacha" className="px-3">
        K
      </ToggleGroupItem>
      <ToggleGroupItem value="USD" aria-label="US dollars" className="px-3">
        $
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
