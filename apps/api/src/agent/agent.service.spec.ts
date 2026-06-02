import { AgentService } from './agent.service';

describe('AgentService.findByVendedor', () => {
  it('looks up the agent by vendedor deterministically (orderBy createdAt)', async () => {
    const prisma = {
      agent: { findFirst: jest.fn().mockResolvedValue({ id: 'a1' }) },
    };
    const service = new AgentService(prisma as any);

    await service.findByVendedor(109);

    expect(prisma.agent.findFirst).toHaveBeenCalledWith({
      where: { cdVendedor: 109 },
      orderBy: { createdAt: 'asc' },
    });
  });
});
