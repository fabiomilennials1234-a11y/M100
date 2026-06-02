import { Injectable, Inject, Logger } from '@nestjs/common';
import {
  AGENT_PORT,
  AgentPort,
  ERP_QUERY_PORT,
  ErpQueryPort,
  IntegrationProvider,
  PreferredAgentPort,
} from '@motor100/shared';
import { IdentityResolver } from './identity-resolver';

// Write/sync to the ERP is a stub until that integration is defined; the
// read-only ERP queries live in FlexErpAdapter (ErpQueryPort).
@Injectable()
export class IntegrationService implements IntegrationProvider, PreferredAgentPort {
  private readonly logger = new Logger(IntegrationService.name);

  constructor(
    @Inject(ERP_QUERY_PORT) private readonly erp: ErpQueryPort,
    private readonly identity: IdentityResolver,
    @Inject(AGENT_PORT) private readonly agents: AgentPort,
  ) {}

  async syncContact(phone: string, data: Record<string, unknown>): Promise<void> {
    this.logger.log(`Sync contact ${phone} — not implemented`);
  }

  async syncConversation(conversationId: string, data: Record<string, unknown>): Promise<void> {
    this.logger.log(`Sync conversation ${conversationId} — not implemented`);
  }

  /**
   * Directed handoff: phone → verified binding → Flex vendedor → Motor100 agent.
   * Returns null when the customer isn't identified, has no linked vendedor, or
   * the vendedor maps to no agent.
   */
  async resolvePreferredAgent(phone: string): Promise<string | null> {
    const binding = await this.identity.getBinding(phone);
    if (!binding) return null;

    const vendedorId = await this.erp.getSellerByCustomer(binding.cdCliente);
    if (vendedorId == null) return null;

    const agent = await this.agents.findByVendedor(vendedorId);
    return agent?.id ?? null;
  }
}
