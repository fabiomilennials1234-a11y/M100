import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DebounceService } from './debounce.service';
import { DomainEvent, SETTINGS_PORT } from '@motor100/shared';

describe('DebounceService', () => {
  let service: DebounceService;
  let events: EventEmitter2;
  let getNumber: jest.Mock;

  beforeEach(async () => {
    getNumber = jest.fn().mockResolvedValue(3000);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DebounceService,
        {
          provide: EventEmitter2,
          useValue: { emit: jest.fn() },
        },
        {
          provide: SETTINGS_PORT,
          useValue: { getNumber },
        },
      ],
    }).compile();

    service = module.get(DebounceService);
    events = module.get(EventEmitter2);
  });

  afterEach(() => {
    service.clearAll();
    jest.useRealTimers();
  });

  it('flushes single message after timeout', async () => {
    jest.useFakeTimers();

    await service.debounce('+5511999990000', 'oi', 'inst-1');

    jest.advanceTimersByTime(3000);

    expect(events.emit).toHaveBeenCalledWith(DomainEvent.DEBOUNCE_FLUSHED, {
      phone: '+5511999990000',
      content: 'oi',
      instanceId: 'inst-1',
    });
  });

  it('concatenates rapid messages from same phone', async () => {
    jest.useFakeTimers();

    await service.debounce('+5511999990000', 'oi', 'inst-1');
    jest.advanceTimersByTime(500);
    await service.debounce('+5511999990000', 'tudo bem?', 'inst-1');
    jest.advanceTimersByTime(500);
    await service.debounce('+5511999990000', 'preciso de ajuda', 'inst-1');

    jest.advanceTimersByTime(3000);

    expect(events.emit).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenCalledWith(DomainEvent.DEBOUNCE_FLUSHED, {
      phone: '+5511999990000',
      content: 'oi\ntudo bem?\npreciso de ajuda',
      instanceId: 'inst-1',
    });
  });

  it('keeps independent buffers per phone', async () => {
    jest.useFakeTimers();

    await service.debounce('+5511111111111', 'msg phone 1', 'inst-1');
    await service.debounce('+5522222222222', 'msg phone 2', 'inst-2');

    jest.advanceTimersByTime(3000);

    expect(events.emit).toHaveBeenCalledTimes(2);
    expect(events.emit).toHaveBeenCalledWith(DomainEvent.DEBOUNCE_FLUSHED, {
      phone: '+5511111111111',
      content: 'msg phone 1',
      instanceId: 'inst-1',
    });
    expect(events.emit).toHaveBeenCalledWith(DomainEvent.DEBOUNCE_FLUSHED, {
      phone: '+5522222222222',
      content: 'msg phone 2',
      instanceId: 'inst-2',
    });
  });

  it('resets timer on each new message', async () => {
    jest.useFakeTimers();

    await service.debounce('+5511999990000', 'oi', 'inst-1');
    jest.advanceTimersByTime(2500);

    await service.debounce('+5511999990000', 'mais uma', 'inst-1');
    jest.advanceTimersByTime(2500);

    expect(events.emit).not.toHaveBeenCalled();

    jest.advanceTimersByTime(500);

    expect(events.emit).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenCalledWith(DomainEvent.DEBOUNCE_FLUSHED, {
      phone: '+5511999990000',
      content: 'oi\nmais uma',
      instanceId: 'inst-1',
    });
  });

  it('clearAll cancels all pending timers', async () => {
    jest.useFakeTimers();

    await service.debounce('+5511111111111', 'msg 1', 'inst-1');
    await service.debounce('+5522222222222', 'msg 2', 'inst-2');

    service.clearAll();

    jest.advanceTimersByTime(5000);

    expect(events.emit).not.toHaveBeenCalled();
  });

  it('honors the configured Janela de Espera', async () => {
    jest.useFakeTimers();
    getNumber.mockResolvedValue(5000);

    await service.debounce('+5511999990000', 'oi', 'inst-1');

    jest.advanceTimersByTime(3000);
    expect(events.emit).not.toHaveBeenCalled();

    jest.advanceTimersByTime(2000);
    expect(events.emit).toHaveBeenCalledTimes(1);
  });

  it('falls back to the factory default when settings lookup fails', async () => {
    jest.useFakeTimers();
    getNumber.mockRejectedValue(new Error('db down'));

    await service.debounce('+5511999990000', 'oi', 'inst-1');

    jest.advanceTimersByTime(3000);

    expect(events.emit).toHaveBeenCalledTimes(1);
  });
});
