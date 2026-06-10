import { ALLOWED_ERP_TOOLS } from '@motor100/shared';
import { ErpToolRegistry } from './erp-tool-registry';

/**
 * Paridade allowlist ↔ registry: toda tool permitida pelo Guardrail tem
 * implementação no registry, e toda tool do registry está na allowlist.
 * Garante que tool fantasma (Fase 8 #62) não nasce de novo.
 */
describe('ERP tool parity — allowlist ↔ registry', () => {
  const registry = new ErpToolRegistry({} as never, {} as never);
  const registryNames = registry.definitions().map((d) => d.function.name);

  it('every allowed tool has a registry implementation', () => {
    for (const tool of ALLOWED_ERP_TOOLS) {
      expect(registryNames).toContain(tool);
    }
  });

  it('every registry tool is present in the allowlist', () => {
    for (const name of registryNames) {
      expect(ALLOWED_ERP_TOOLS).toContain(name);
    }
  });

  it('sets are exactly equal (no drift in either direction)', () => {
    expect(new Set(registryNames)).toEqual(new Set(ALLOWED_ERP_TOOLS));
  });
});
