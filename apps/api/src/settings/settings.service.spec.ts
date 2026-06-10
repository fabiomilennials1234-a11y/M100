import { SettingsService } from './settings.service';

function setup() {
  const prisma = {
    systemSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue(undefined),
    },
  };

  const service = new SettingsService(prisma as any);
  return { service, prisma };
}

describe('SettingsService', () => {
  it('returns factory default when setting was never persisted', async () => {
    const { service } = setup();

    await expect(service.getNumber('debounce_window_ms')).resolves.toBe(3000);
  });

  it('returns persisted value when one exists', async () => {
    const { service, prisma } = setup();
    prisma.systemSetting.findUnique.mockResolvedValue({
      key: 'debounce_window_ms',
      value: '5000',
    });

    await expect(service.getNumber('debounce_window_ms')).resolves.toBe(5000);
  });

  it('persists a new value and reads it back', async () => {
    const { service, prisma } = setup();

    await service.setNumber('debounce_window_ms', 10000);

    expect(prisma.systemSetting.upsert).toHaveBeenCalledWith({
      where: { key: 'debounce_window_ms' },
      create: { key: 'debounce_window_ms', value: '10000' },
      update: { value: '10000' },
    });
  });

  it.each([999, 30001, NaN, 2.5])(
    'rejects out-of-bounds or invalid value %p without persisting',
    async (value) => {
      const { service, prisma } = setup();

      await expect(service.setNumber('debounce_window_ms', value)).rejects.toThrow();
      expect(prisma.systemSetting.upsert).not.toHaveBeenCalled();
    },
  );

  it('accepts values exactly at the bounds', async () => {
    const { service, prisma } = setup();

    await service.setNumber('debounce_window_ms', 1000);
    await service.setNumber('debounce_window_ms', 30000);

    expect(prisma.systemSetting.upsert).toHaveBeenCalledTimes(2);
  });

  it('lists every defined setting with its effective value and bounds', async () => {
    const { service, prisma } = setup();
    prisma.systemSetting.findMany.mockResolvedValue([
      { key: 'debounce_window_ms', value: '5000' },
    ]);

    const views = await service.list();

    expect(views).toEqual([
      expect.objectContaining({
        key: 'debounce_window_ms',
        label: 'Janela de Espera',
        value: 5000,
        defaultValue: 3000,
        min: 1000,
        max: 30000,
      }),
    ]);
  });

  describe('caching', () => {
    afterEach(() => jest.useRealTimers());

    it('caches reads within the TTL', async () => {
      const { service, prisma } = setup();

      await service.getNumber('debounce_window_ms');
      await service.getNumber('debounce_window_ms');

      expect(prisma.systemSetting.findUnique).toHaveBeenCalledTimes(1);
    });

    it('serves the updated value immediately after a write', async () => {
      const { service, prisma } = setup();

      await service.setNumber('debounce_window_ms', 7000);

      await expect(service.getNumber('debounce_window_ms')).resolves.toBe(7000);
      expect(prisma.systemSetting.findUnique).not.toHaveBeenCalled();
    });

    it('refetches from the database after the TTL expires', async () => {
      jest.useFakeTimers();
      const { service, prisma } = setup();

      await service.getNumber('debounce_window_ms');
      jest.advanceTimersByTime(61_000);
      await service.getNumber('debounce_window_ms');

      expect(prisma.systemSetting.findUnique).toHaveBeenCalledTimes(2);
    });
  });
});
