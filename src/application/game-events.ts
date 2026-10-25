import type { DomainEvent } from '../domain/events';

/** Application-level notices on top of the domain events. */
export type ApplicationEvent =
  | { readonly type: 'SaveFailed'; readonly message: string }
  | { readonly type: 'SaveDiscarded'; readonly reason: string }
  | { readonly type: 'ActiveOrderDropped'; readonly reason: string };

export type GameEvent = DomainEvent | ApplicationEvent;
export type GameEventListener = (event: GameEvent) => void;
