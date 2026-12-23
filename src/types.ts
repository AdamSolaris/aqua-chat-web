/** Типы канала `/channel/v1` (контракт — `docs/partner/niagara/channel-v1.openapi.yaml`), только то, что рисует окно. */

export type SenderRole = 'client' | 'assistant' | 'specialist' | 'system';

export interface QuickReply {
  readonly id: string;
  readonly label: string;
  readonly payload: string;
}

export interface Card {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly badge?: string | null;
  readonly payload?: string | null;
}

export interface Action {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly target: string;
}

export interface Attachment {
  readonly id: string;
  readonly type: string;
  readonly url?: string;
  readonly preview_url?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface StatusBanner {
  readonly type: string;
  readonly text: string;
}

export interface Message {
  readonly id: string;
  readonly sender_role: SenderRole;
  readonly sender_label?: string | null;
  readonly text: string;
  readonly created_at: string;
}

export interface FeedItem {
  readonly id: string;
  readonly event_id: number;
  readonly conversation_id: string;
  readonly client_message_id?: string | null;
  readonly message?: Message | null;
  readonly status_banner?: StatusBanner | null;
  readonly cards?: readonly Card[];
  readonly quick_replies?: readonly QuickReply[];
  readonly actions?: readonly Action[];
  readonly attachments?: readonly Attachment[];
}

export interface Handoff {
  readonly status: 'waiting' | 'in_progress' | 'returned' | 'resolved' | string;
  readonly after_hours?: boolean;
  readonly opens_at?: string | null;
}

export interface OpenResponse {
  readonly mode: 'client' | 'guest';
  readonly guest_id?: string | null;
  readonly merged: boolean;
  readonly feed: { readonly items: readonly FeedItem[]; readonly next_cursor: string | null };
  readonly last_event_id: number;
  readonly unread_count: number;
  readonly handoff?: Handoff | null;
  readonly start?: { readonly quick_replies?: readonly QuickReply[] };
  readonly limits: { readonly text_max_length: number };
  readonly token_refresh_hint_s?: number;
}

export interface PollEvent {
  readonly id: number;
  readonly event: string;
  readonly data: { item?: FeedItem; handoff?: Handoff | null; unread_count?: number };
}

export interface PollResponse {
  readonly events: readonly PollEvent[];
  readonly reset: boolean;
}

export interface SendResponse {
  readonly item: FeedItem;
  readonly event_id: number;
}

export interface ReplyTo {
  readonly kind: 'quick_reply' | 'card';
  readonly id: string;
  readonly payload: string;
}
