/**
 * Telegram Bot API — juda yupqa qatlam.
 *
 * Kutubxona ishlatilmaydi: bizga 10 ga yaqin usul kerak, ularning
 * hammasi bitta `POST /bot<token>/<usul>` so'rovi. Qo'shimcha bog'liqlik
 * yangilanish va xavfsizlik tekshiruvini talab qilardi.
 *
 * TOKEN HECH QAYERGA CHIQMAYDI: manzil ichida turadi, shuning uchun
 * xatolik matniga manzil ham, `fetch` ning asl xatosi (`cause`) ham
 * qo'shilmaydi — faqat usul nomi va Telegram javobidagi izoh.
 */

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TgChat {
  id: number;
  type: string;
}

export interface TgFile {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_name?: string;
  mime_type?: string;
  duration?: number;
}

export interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  date?: number;
  text?: string;
  caption?: string;
  video?: TgFile;
  animation?: TgFile;
  document?: TgFile;
  video_note?: TgFile;
  photo?: TgFile[];
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

export interface TgWebhookInfo {
  url: string;
  pending_update_count: number;
  last_error_date?: number;
  last_error_message?: string;
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export type InlineKeyboard = InlineButton[][];

export interface TelegramApi {
  call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
}

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    description: string,
    /** 429 (juda ko'p so'rov) bo'lsa — Telegram necha soniya kutishni so'radi. */
    readonly retryAfter?: number,
  ) {
    super(`Telegram ${method}: ${description}`);
    this.name = 'TelegramError';
  }
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

/** Bitta so'rov uchun eng ko'p kutish. Telegram odatda 1 soniyada javob beradi. */
const TIMEOUT_MS = 20_000;

export function createTelegramApi(token: string, fetchImpl: FetchLike = fetch): TelegramApi {
  const base = `https://api.telegram.org/bot${token}`;
  return {
    async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
      let response: { status: number; json(): Promise<unknown> };
      try {
        response = await fetchImpl(`${base}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        // Asl xato (`cause`) ataylab tashlanadi — unda manzil bo'lishi mumkin.
        throw new TelegramError(method, 0, 'tarmoq xatosi');
      }

      let body: {
        ok?: boolean;
        result?: unknown;
        description?: string;
        error_code?: number;
        parameters?: { retry_after?: unknown };
      };
      try {
        body = (await response.json()) as typeof body;
      } catch {
        throw new TelegramError(method, response.status, 'javob o\'qilmadi');
      }
      if (!body.ok) {
        const retryAfter = body.parameters?.retry_after;
        throw new TelegramError(
          method,
          body.error_code ?? response.status,
          body.description ?? 'noma\'lum xato',
          typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : undefined,
        );
      }
      return body.result as T;
    },
  };
}
