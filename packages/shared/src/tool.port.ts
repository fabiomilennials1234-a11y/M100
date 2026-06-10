/**
 * Tool registry contract consumed by the AI tool-calling loop. Decouples the
 * AI module from any concrete ERP tooling implementation (DI via token), so the
 * AI never imports a concrete class across module boundaries.
 */

/** Per-conversation context passed to every tool dispatch. */
export interface ToolContext {
  cdFilial: number;
  /** WhatsApp phone of the customer — used for identity binding/lookup. */
  phone: string;
}

/** OpenRouter-shaped function tool definition. */
export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required: string[];
    };
  };
}

export interface ToolRegistry {
  /** Tool schemas offered to the model. */
  definitions(): ToolDefinition[];
  /** Executes a tool by name, returning a narrow result (never raw ERP JSON). */
  dispatch(
    name: string,
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): Promise<unknown>;
}

/**
 * Fonte única dos nomes de tools ERP expostas à IA. O Guardrail deriva a
 * allowlist daqui e o ErpToolRegistry é validado por teste de paridade —
 * tool fantasma (permitida sem implementação) não nasce de novo.
 */
export const ALLOWED_ERP_TOOLS = [
  'get_product_info',
  'check_stock',
  'get_product_price',
  'get_vehicle_fitment',
  'get_product_barcode',
  'check_order_status',
  'identify_customer',
] as const;
