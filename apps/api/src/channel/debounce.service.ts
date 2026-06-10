import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  DomainEvent,
  SETTING_DEFINITIONS,
  SETTINGS_PORT,
  SettingsPort,
} from '@motor100/shared';

interface DebounceBuffer {
  messages: string[];
  instanceId: string;
  timer: NodeJS.Timeout;
}

@Injectable()
export class DebounceService {
  private readonly logger = new Logger(DebounceService.name);
  private readonly buffers = new Map<string, DebounceBuffer>();

  constructor(
    private readonly events: EventEmitter2,
    @Inject(SETTINGS_PORT) private readonly settings: SettingsPort,
  ) {}

  async debounce(phone: string, content: string, instanceId: string): Promise<void> {
    const windowMs = await this.resolveWindow();
    const existing = this.buffers.get(phone);

    if (existing) {
      clearTimeout(existing.timer);
      existing.messages.push(content);
      existing.instanceId = instanceId;
      existing.timer = this.createTimer(phone, windowMs);
    } else {
      this.buffers.set(phone, {
        messages: [content],
        instanceId,
        timer: this.createTimer(phone, windowMs),
      });
    }
  }

  clearAll(): void {
    for (const buffer of this.buffers.values()) {
      clearTimeout(buffer.timer);
    }
    this.buffers.clear();
  }

  /** Janela de Espera configurável; indisponível → padrão de fábrica. */
  private async resolveWindow(): Promise<number> {
    try {
      return await this.settings.getNumber('debounce_window_ms');
    } catch (error) {
      this.logger.warn(`Settings lookup failed, using default window: ${error}`);
      return SETTING_DEFINITIONS.debounce_window_ms.defaultValue;
    }
  }

  private createTimer(phone: string, windowMs: number): NodeJS.Timeout {
    return setTimeout(() => this.flush(phone), windowMs);
  }

  private flush(phone: string): void {
    const buffer = this.buffers.get(phone);
    if (!buffer) return;

    const content = buffer.messages.join('\n');
    const { instanceId } = buffer;
    this.buffers.delete(phone);

    this.events.emit(DomainEvent.DEBOUNCE_FLUSHED, {
      phone,
      content,
      instanceId,
    });
  }
}
