import { Module } from '@nestjs/common';
import { SETTINGS_PORT } from '@motor100/shared';
import { PrismaModule } from '../prisma';
import { SettingsService } from './settings.service';

@Module({
  imports: [PrismaModule],
  providers: [
    SettingsService,
    { provide: SETTINGS_PORT, useExisting: SettingsService },
  ],
  exports: [SettingsService, SETTINGS_PORT],
})
export class SettingsModule {}
