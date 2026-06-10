import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { SETTINGS_PORT, SettingKey, SettingsPort } from '@motor100/shared';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { AdminGuard } from './admin.guard';
import { UpdateSettingDto } from './dto';

/**
 * Configuração do Sistema — ajustes operacionais globais editáveis por
 * administradores sem redeploy. Validação de limites acontece na porta.
 */
@Controller('api/settings')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class SettingsController {
  constructor(@Inject(SETTINGS_PORT) private readonly settings: SettingsPort) {}

  @Get()
  async list() {
    return this.settings.list();
  }

  @Patch(':key')
  async update(@Param('key') key: SettingKey, @Body() body: UpdateSettingDto) {
    await this.settings.setNumber(key, body.value);
    return { key, value: body.value };
  }
}
