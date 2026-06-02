/**
 * Bridges identity + ERP + agents for directed handoff: given a customer phone,
 * resolves the Motor100 agent linked (via Flex vendedor) to that customer, if
 * any. Implemented in the integration module; consumed by routing/handoff.
 */
export interface PreferredAgentPort {
  /** Agent id linked to the customer's vendedor, or null when none applies. */
  resolvePreferredAgent(phone: string): Promise<string | null>;
}
