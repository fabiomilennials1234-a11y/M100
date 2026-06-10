import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  SETTING_DEFINITIONS,
  SettingDefinition,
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
  private readonly logger = new Logger(SettingsService.name);
  private readonly cache = new Map<SettingKey, CacheEntry>();
  private readonly inflight = new Map<SettingKey, Promise<number>>();

  constructor(private readonly prisma: PrismaService) {}

  async getNumber(key: SettingKey): Promise<number> {
    const def = this.definitionOf(key);
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    // Stale-while-revalidate: TTL vencido serve o valor antigo na hora e
    // renova em background — o hot path do webhook nunca espera o Postgres.
    if (cached) {
      void this.refresh(key, def).catch((error) =>
        this.logger.warn(`Background refresh failed for ${key}: ${error}`),
      );
      return cached.value;
    }

    return this.refresh(key, def);
  }

  async setNumber(key: SettingKey, value: number): Promise<void> {
    const { min, max, label } = this.definitionOf(key);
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
    this.setCached(key, value);
  }

  async list(): Promise<SystemSettingView[]> {
    const rows = await this.prisma.systemSetting.findMany();
    const persisted = new Map(rows.map((r) => [r.key, Number(r.value)]));

    return Object.values(SETTING_DEFINITIONS).map((def) => {
      const value = persisted.get(def.key);
      return {
        ...def,
        value: value !== undefined && Number.isFinite(value) ? value : def.defaultValue,
      };
    });
  }

  private definitionOf(key: SettingKey): SettingDefinition {
    const def = SETTING_DEFINITIONS[key];
    if (!def) {
      throw new BadRequestException(`Configuração desconhecida: ${String(key)}`);
    }
    return def;
  }

  /** Leitura do banco com dedup de chamadas concorrentes (uma query por chave). */
  private refresh(key: SettingKey, def: SettingDefinition): Promise<number> {
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const promise = this.prisma.systemSetting
      .findUnique({ where: { key } })
      .then((row) => {
        const parsed = row ? Number(row.value) : NaN;
        const value = Number.isFinite(parsed) ? parsed : def.defaultValue;
        this.setCached(key, value);
        return value;
      })
      .finally(() => this.inflight.delete(key));

    this.inflight.set(key, promise);
    return promise;
  }

  private setCached(key: SettingKey, value: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }
}
