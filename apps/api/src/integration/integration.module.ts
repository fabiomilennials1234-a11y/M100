import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  AGENT_PORT,
  ERP_QUERY_PORT,
  PREFERRED_AGENT_PORT,
  TOOL_REGISTRY_PORT,
} from '@motor100/shared';
import { IntegrationService } from './integration.service';
import { FlexAuthSession } from './flex/flex-auth-session';
import { FlexErpAdapter } from './flex/flex-erp.adapter';
import { ErpToolRegistry } from './erp-tool-registry';
import { IdentityResolver } from './identity-resolver';
import { AgentModule } from '../agent/agent.module';
import { AgentService } from '../agent/agent.service';

@Module({
  imports: [ConfigModule, AgentModule],
  providers: [
    IntegrationService,
    FlexAuthSession,
    FlexErpAdapter,
    // Read-only ERP port — the AI consumes this; write/sync (IntegrationProvider) stays separate.
    { provide: ERP_QUERY_PORT, useExisting: FlexErpAdapter },
    IdentityResolver,
    ErpToolRegistry,
    // Tool registry exposed via port token so the AI loop depends on the
    // interface, not the concrete class across the module boundary.
    { provide: TOOL_REGISTRY_PORT, useExisting: ErpToolRegistry },
    { provide: AGENT_PORT, useExisting: AgentService },
    // Directed-handoff bridge (identity + ERP vendedor + agent).
    { provide: PREFERRED_AGENT_PORT, useExisting: IntegrationService },
  ],
  exports: [
    IntegrationService,
    ERP_QUERY_PORT,
    TOOL_REGISTRY_PORT,
    PREFERRED_AGENT_PORT,
    ErpToolRegistry,
  ],
})
export class IntegrationModule {}
