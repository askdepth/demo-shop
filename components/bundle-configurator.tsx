'use client';

import { useState } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';

interface BundleConfiguratorProps {
  productName: string;
  basePrice: number;
}

export function BundleConfigurator({
  productName,
  basePrice,
}: BundleConfiguratorProps) {
  const [selectedPlan, setSelectedPlan] = useState<
    'none' | 'care_plus' | 'bundle_pro'
  >('none');
  const onSelectPlan = setSelectedPlan;

  const carePrice = Math.max(29, Math.round(basePrice * 0.08));
  const proBundlePrice = Math.max(59, Math.round(basePrice * 0.14));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Protection & Accessory Bundle
          </h3>
        </div>
        <span className="text-xs text-muted-foreground">Optional add-on</span>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        Extend coverage on {productName} with instant replacement and accidental
        damage protection.
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          data-testid="bundle-option-care"
          onClick={() =>
            onSelectPlan(selectedPlan === 'care_plus' ? 'none' : 'care_plus')
          }
          className={`flex flex-col items-start rounded-lg border p-3 text-left text-xs transition ${
            selectedPlan === 'care_plus'
              ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <span className="font-semibold text-slate-900">
            2-Year Care+ Plan (+${carePrice})
          </span>
          <span className="mt-0.5 text-muted-foreground">
            Zero-deductible battery & screen coverage
          </span>
        </button>

        <button
          type="button"
          data-testid="bundle-option-pro"
          onClick={() =>
            onSelectPlan(selectedPlan === 'bundle_pro' ? 'none' : 'bundle_pro')
          }
          className={`flex flex-col items-start rounded-lg border p-3 text-left text-xs transition ${
            selectedPlan === 'bundle_pro'
              ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <span className="flex items-center gap-1 font-semibold text-slate-900">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            Pro Care + Express Dock (+${proBundlePrice})
          </span>
          <span className="mt-0.5 text-muted-foreground">
            3-year coverage + USB-C travel charger
          </span>
        </button>
      </div>

      {selectedPlan !== 'none' && (
        <p className="mt-2.5 text-xs font-medium text-blue-700">
          Bundle selected — estimated package total: $
          {(
            basePrice +
            (selectedPlan === 'care_plus' ? carePrice : proBundlePrice)
          ).toFixed(2)}
        </p>
      )}
    </div>
  );
}
