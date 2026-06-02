import { AgentPort, ErpQueryPort } from '@motor100/shared';
import { IntegrationService } from './integration.service';
import { IdentityResolver } from './identity-resolver';

function setup() {
  const erp = { getSellerByCustomer: jest.fn() } as unknown as ErpQueryPort & {
    getSellerByCustomer: jest.Mock;
  };
  const identity = { getBinding: jest.fn() } as unknown as IdentityResolver & {
    getBinding: jest.Mock;
  };
  const agents = { findByVendedor: jest.fn() } as unknown as AgentPort & {
    findByVendedor: jest.Mock;
  };
  const service = new IntegrationService(erp, identity, agents);
  return { service, erp, identity, agents };
}

describe('IntegrationService.resolvePreferredAgent', () => {
  it('returns the agent linked to the customer vendedor (full chain)', async () => {
    const { service, erp, identity, agents } = setup();
    identity.getBinding.mockResolvedValue({ cdCliente: 1448 });
    erp.getSellerByCustomer.mockResolvedValue(109);
    agents.findByVendedor.mockResolvedValue({ id: 'agent-seller' });

    expect(await service.resolvePreferredAgent('+5549999991234')).toBe('agent-seller');
    expect(erp.getSellerByCustomer).toHaveBeenCalledWith(1448);
    expect(agents.findByVendedor).toHaveBeenCalledWith(109);
  });

  it('returns null when the phone is not identified', async () => {
    const { service, identity, erp } = setup();
    identity.getBinding.mockResolvedValue(null);

    expect(await service.resolvePreferredAgent('+550000000000')).toBeNull();
    expect(erp.getSellerByCustomer).not.toHaveBeenCalled();
  });

  it('returns null when the customer has no linked vendedor', async () => {
    const { service, identity, erp, agents } = setup();
    identity.getBinding.mockResolvedValue({ cdCliente: 1448 });
    erp.getSellerByCustomer.mockResolvedValue(null);

    expect(await service.resolvePreferredAgent('+5549999991234')).toBeNull();
    expect(agents.findByVendedor).not.toHaveBeenCalled();
  });

  it('returns null when the seller lookup yields undefined', async () => {
    const { service, identity, erp } = setup();
    identity.getBinding.mockResolvedValue({ cdCliente: 1448 });
    erp.getSellerByCustomer.mockResolvedValue(undefined);

    expect(await service.resolvePreferredAgent('+5549999991234')).toBeNull();
  });

  it('returns null when the vendedor maps to no Motor100 agent', async () => {
    const { service, identity, erp, agents } = setup();
    identity.getBinding.mockResolvedValue({ cdCliente: 1448 });
    erp.getSellerByCustomer.mockResolvedValue(109);
    agents.findByVendedor.mockResolvedValue(null);

    expect(await service.resolvePreferredAgent('+5549999991234')).toBeNull();
  });
});
