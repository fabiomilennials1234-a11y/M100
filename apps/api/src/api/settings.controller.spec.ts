import { Test, TestingModule } from '@nestjs/testing';
import { SETTINGS_PORT } from '@motor100/shared';
import { SettingsController } from './settings.controller';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { AdminGuard } from './admin.guard';

const allow = { canActivate: () => true };

describe('SettingsController', () => {
  let controller: SettingsController;
  let port: any;

  beforeEach(async () => {
    port = {
      getNumber: jest.fn(),
      setNumber: jest.fn().mockResolvedValue(undefined),
      list: jest.fn().mockResolvedValue([
        {
          key: 'debounce_window_ms',
          label: 'Janela de Espera',
          value: 3000,
          defaultValue: 3000,
          min: 1000,
          max: 30000,
        },
      ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SettingsController],
      providers: [{ provide: SETTINGS_PORT, useValue: port }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(allow)
      .overrideGuard(AdminGuard)
      .useValue(allow)
      .compile();

    controller = module.get(SettingsController);
  });

  it('lists settings with effective values and bounds', async () => {
    const result = await controller.list();

    expect(result).toEqual([
      expect.objectContaining({ key: 'debounce_window_ms', value: 3000 }),
    ]);
  });

  it('updates a setting through the port', async () => {
    await controller.update('debounce_window_ms', { value: 5000 });

    expect(port.setNumber).toHaveBeenCalledWith('debounce_window_ms', 5000);
  });

  it('is protected by auth and admin guards', () => {
    const guards = Reflect.getMetadata('__guards__', SettingsController);

    expect(guards).toEqual([SupabaseAuthGuard, AdminGuard]);
  });
});
