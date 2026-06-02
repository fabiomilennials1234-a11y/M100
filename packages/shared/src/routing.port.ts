export type RoutingResult =
  | { assigned: true; agentId: string }
  | { assigned: false; reason: string };

export interface RoutingPort {
  /**
   * Assigns the best available agent. If `preferredAgentId` is given (e.g. the
   * customer's linked vendedor) and that agent is eligible, it wins; otherwise
   * falls back to least-busy.
   */
  assignBestAgent(
    conversationId: string,
    preferredAgentId?: string,
  ): Promise<RoutingResult>;
}
