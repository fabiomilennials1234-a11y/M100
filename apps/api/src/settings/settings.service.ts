import { BadRequestException, Injectable } from '@nestjs/common';
import {
  SETTING_DEFINITIONS,
  SettingKey,
  SettingsPort,
  SystemSettingView,
} from '@motor100/shared';
import { PrismaService } from '../prisma/prisma.service';

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: number;
  expiresAt: number;
}

@Injectable()
export class SettingsService implements SettingsPort {
  private readonly cache = new Map<SettingKey, CacheEntry>();

  constructor(private readonly prisma: PrismaService) {}

  async getNumber(key: SettingKey): Promise<number> {
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    const value = row ? Number(row.value) : SETTING_DEFINITIONS[key].defaultValue;
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  }

  async setNumber(key: SettingKey, value: number): Promise<void> {
    const { min, max, label } = SETTING_DEFINITIONS[key];
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new BadRequestException(
        `${label}: valor deve ser um inteiro entre ${min} e ${max}`,
      );
    }
    await this.prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: String(value) },
      update: { value: String(value) },
    });
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  async list(): Promise<SystemSettingView[]> {
    const rows = await this.prisma.systemSetting.findMany();
    const persisted = new Map(rows.map((r) => [r.key, Number(r.value)]));

    return Object.values(SETTING_DEFINITIONS).map((def) => ({
      ...def,
      value: persisted.get(def.key) ?? def.defaultValue,
    }));
  }
}
