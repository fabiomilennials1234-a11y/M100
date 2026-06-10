import {
  Controller,
  Post,
  Body,
  Param,
  Headers,
  Logger,
  UnauthorizedException,
  BadRequestException,
  UseGuards,
  Inject,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { DebounceService } from './debounce.service';
import { RateLimitGuard, REDIS_CLIENT } from './rate-limit.guard';
import { PrismaService } from '../prisma/prisma.service';

const DEDUP_TTL_SECONDS = 24 * 60 * 60;

@Controller('webhook')
export class ChannelController {
  private readonly logger = new Logger(ChannelController.name);

  constructor(
    private readonly debounceService: DebounceService,
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Post('uazapi/:instanceId')
  @UseGuards(RateLimitGuard)
  async handleUazapiWebhook(
    @Param('instanceId') instanceId: string,
    @Body() body: any,
    @Headers('x-webhook-secret') secret?: string,
  ) {
    const instance = await this.prisma.channelInstance.findUnique({
      where: { id: instanceId },
    });
    if (!instance || secret !== instance.webhookSecret) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    if (body.event !== 'messages.upsert') {
      return { received: true };
    }

    const data = body.data;
    if (!data?.key?.remoteJid || !data?.message) {
      throw new BadRequestException('Malformed UAZAPI payload');
    }

    if (data.key.fromMe) {
      return { received: true };
    }

    const phone = '+' + data.key.remoteJid.replace('@s.whatsapp.net', '');
    const content = data.message.conversation
      ?? data.message.extendedTextMessage?.text
      ?? '';

    if (!content) {
      this.logger.warn(`Non-text message from ${phone} — skipping (Fase 3)`);
      return { received: true };
    }

    // Dedup só para mensagens que serão processadas — mensagem pulada não
    // pode consumir a marca, senão o retry legítimo dela seria engolido.
    const externalId: string | undefined = data.key.id;
    if (externalId && (await this.isDuplicate(externalId))) {
      return { received: true };
    }

    this.debounceService.debounce(phone, content, instanceId, externalId);

    return { received: true };
  }

  /**
   * Dedup por id externo via SETNX (TTL 24h). UAZAPI reentrega webhooks em
   * retry — sem isso a IA responde a mesma mensagem duas vezes. Redis fora
   * do ar → fail-open: melhor arriscar eco que perder cliente.
   *
   * Trade-off aceito (ADR-0002): a marcação acontece antes do flush do
   * buffer em memória; crash nessa janela (~3s) perde a mensagem e o retry
   * da UAZAPI será descartado como duplicata. Janela mínima, réplica única.
   */
  private async isDuplicate(externalId: string): Promise<boolean> {
    try {
      const created = await this.redis.set(
        `dedup:uazapi:${externalId}`,
        '1',
        'EX',
        DEDUP_TTL_SECONDS,
        'NX',
      );
      return created === null;
    } catch (error) {
      this.logger.warn(`Dedup check failed, processing anyway: ${error}`);
      return false;
    }
  }
}
