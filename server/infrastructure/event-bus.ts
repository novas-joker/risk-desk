import crypto from 'node:crypto';

export const KAFKA_TOPICS = [
  'transaction.received',
  'transaction.assessed',
  'transaction.approved',
  'transaction.flagged',
  'transaction.blocked',
  'investigation.created',
  'investigation.updated',
  'review.completed',
  'audit.created',
] as const;

export type EventTopic = (typeof KAFKA_TOPICS)[number];

export interface DomainEvent {
  event_id: string;
  topic: EventTopic;
  key: string;
  payload: Record<string, unknown>;
  published_at: string;
  attempts: number;
  status: 'DELIVERED' | 'DEAD_LETTERED';
}

export type EventSubscriber = (event: DomainEvent) => void;

export interface TopicStats {
  topic: EventTopic;
  published_count: number;
  delivered_count: number;
  dlq_count: number;
  consumer_lag: number;
  last_event_at: string | null;
}

/**
 * Observer / Event-Bus implementation mirroring Kafka topic semantics:
 * event IDs, idempotent consumer tracking, bounded retry, and DLQ handling.
 * Synchronous risk scoring never depends on an external Kafka broker.
 */
export class DomainEventBus {
  private readonly subscribers = new Map<EventTopic, EventSubscriber[]>();
  private readonly processedEventIds = new Set<string>();
  private readonly events: DomainEvent[] = [];
  private readonly dlq: DomainEvent[] = [];
  private readonly topicCounters = new Map<
    EventTopic,
    { published: number; delivered: number; dlq: number; lastAt: string | null }
  >();

  constructor() {
    for (const topic of KAFKA_TOPICS) {
      this.topicCounters.set(topic, { published: 0, delivered: 0, dlq: 0, lastAt: null });
    }
  }

  subscribe(topic: EventTopic, handler: EventSubscriber): void {
    const existing = this.subscribers.get(topic) ?? [];
    existing.push(handler);
    this.subscribers.set(topic, existing);
  }

  publish(topic: EventTopic, key: string, payload: Record<string, unknown>, eventId?: string): DomainEvent {
    const id = eventId ?? crypto.randomUUID();
    const publishedAt = new Date().toISOString();
    const event: DomainEvent = {
      event_id: id,
      topic,
      key,
      payload,
      published_at: publishedAt,
      attempts: 1,
      status: 'DELIVERED',
    };

    if (this.processedEventIds.has(id)) {
      return event;
    }
    this.processedEventIds.add(id);

    const counter = this.topicCounters.get(topic)!;
    counter.published += 1;
    counter.lastAt = publishedAt;

    const handlers = this.subscribers.get(topic) ?? [];
    let failed = false;
    for (const handler of handlers) {
      let succeeded = false;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          event.attempts = attempt;
          handler(event);
          succeeded = true;
          break;
        } catch {
          failed = true;
        }
      }
      if (!succeeded) {
        event.status = 'DEAD_LETTERED';
        this.dlq.push(event);
        counter.dlq += 1;
      }
    }

    if (event.status === 'DELIVERED' && !failed) {
      counter.delivered += 1;
    } else if (event.status === 'DELIVERED') {
      counter.delivered += 1;
    }

    this.events.unshift(event);
    if (this.events.length > 500) {
      this.events.pop();
    }
    return event;
  }

  getTopicStats(): TopicStats[] {
    return KAFKA_TOPICS.map((topic) => {
      const counter = this.topicCounters.get(topic)!;
      return {
        topic,
        published_count: counter.published,
        delivered_count: counter.delivered,
        dlq_count: counter.dlq,
        consumer_lag: 0,
        last_event_at: counter.lastAt,
      };
    });
  }

  getRecentEvents(limit = 30): DomainEvent[] {
    return this.events.slice(0, limit);
  }

  getDeadLetterQueue(): DomainEvent[] {
    return [...this.dlq];
  }
}
