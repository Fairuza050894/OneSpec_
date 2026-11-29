import logisticsCommercialPricing from './logistics-commercial-pricing.json';
import financeInvoicingBilling from './finance-invoicing-billing.json';
import warehouseInventoryWms from './warehouse-inventory-wms.json';
import procurementVendorPo from './procurement-vendor-po.json';
import hrisAttendancePayroll from './hris-attendance-payroll.json';
import approvalWorkflowTicketing from './approval-workflow-ticketing.json';
import operationalFleetTracking from './operational-fleet-tracking.json';
import type {
  DomainPackDefinition,
  SpecializedDomainPackId,
} from './types';

export type {
  DomainPackDefinition,
  DomainPackInvariantTemplate,
  DomainPackScenarioTemplate,
  SpecializedDomainPackId,
} from './types';
export { interpolatePackTemplate } from './types';

const ALL_SPECIALIZED_DOMAIN_PACKS: DomainPackDefinition[] = [
  logisticsCommercialPricing as DomainPackDefinition,
  financeInvoicingBilling as DomainPackDefinition,
  warehouseInventoryWms as DomainPackDefinition,
  procurementVendorPo as DomainPackDefinition,
  hrisAttendancePayroll as DomainPackDefinition,
  approvalWorkflowTicketing as DomainPackDefinition,
  operationalFleetTracking as DomainPackDefinition,
];

/**
 * Returns metadata for all opt-in specialized domain packs.
 * All specialized packs have `enabledByDefault: false`.
 */
export function listAvailableDomainPacks(): DomainPackDefinition[] {
  return ALL_SPECIALIZED_DOMAIN_PACKS;
}

export function listAllSpecializedDomainPackIds(): SpecializedDomainPackId[] {
  return ALL_SPECIALIZED_DOMAIN_PACKS.map((p) => p.id);
}

export function getDomainPackById(id: string): DomainPackDefinition | undefined {
  return ALL_SPECIALIZED_DOMAIN_PACKS.find((p) => p.id === id);
}

/**
 * Matches an enabled opt-in domain pack against a module corpus.
 * Returns `null` when `enabledDomainPacks` is empty or omitted (disabled by default).
 */
export function matchEnabledDomainPack(
  corpus: string,
  enabledDomainPacks?: string[]
): DomainPackDefinition | null {
  if (!enabledDomainPacks || enabledDomainPacks.length === 0) {
    return null;
  }
  const enabledSet = new Set(enabledDomainPacks);
  const normalizedCorpus = corpus.toLowerCase();
  for (const pack of ALL_SPECIALIZED_DOMAIN_PACKS) {
    if (!enabledSet.has(pack.id)) continue;
    const regex = new RegExp(pack.detectionKeywords.join('|'));
    if (regex.test(normalizedCorpus)) {
      return pack;
    }
  }
  return null;
}
