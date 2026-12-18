import { todayISO } from "../lib/dates";
import { htmlToText, receiptQuery, type ReceiptEmail } from "./receipts";

/**
 * A minimal read-only Gmail client: searches for receipt emails and returns
 * their text. It runs on the device with the user's own access token, so the
 * emails go straight from Google to the phone and are never stored.
 */

const API = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
/** Enough for a year of receipts; the newest come first. */
export const MAX_EMAILS = 300;
const PARALLEL = 6;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface Part {
  mimeType?: string;
  body?: { data?: string };
  parts?: Part[];
  headers?: { name: string; value: string }[];
}

interface Message {
  id: string;
  internalDate?: string;
  payload?: Part;
}

export class GmailError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function get<T>(
  fetchFn: Fetch,
  url: string,
  token: string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetchFn(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal,
  });
  if (!res.ok) {
    const message =
      res.status === 401
        ? "Google signed you out. Please connect Gmail again."
        : res.status === 403
          ? "Google didn’t allow reading Gmail. Make sure you ticked the Gmail permission."
          : `Gmail answered ${res.status}. Please try again.`;
    throw new GmailError(message, res.status);
  }
  return (await res.json()) as T;
}

/** Decodes Gmail's base64url body data as UTF-8. */
export function decodeBody(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return utf8(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

/** UTF-8 bytes to a string, without relying on TextDecoder (not in every React Native engine). */
function utf8(b: Uint8Array): string {
  let out = "";
  for (let i = 0; i < b.length; ) {
    const x = b[i++];
    let cp: number;
    if (x < 0x80) cp = x;
    else if (x >> 5 === 0x6 && i < b.length)
      cp = ((x & 0x1f) << 6) | (b[i++] & 0x3f);
    else if (x >> 4 === 0xe && i + 1 < b.length)
      cp = ((x & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    else if (x >> 3 === 0x1e && i + 2 < b.length)
      cp =
        ((x & 0x07) << 18) |
        ((b[i++] & 0x3f) << 12) |
        ((b[i++] & 0x3f) << 6) |
        (b[i++] & 0x3f);
    else cp = 0xfffd;
    out += String.fromCodePoint(cp);
  }
  return out;
}

function findPart(part: Part | undefined, type: string): Part | undefined {
  if (!part) return undefined;
  if (part.mimeType === type && part.body?.data) return part;
  for (const p of part.parts ?? []) {
    const hit = findPart(p, type);
    if (hit) return hit;
  }
  return undefined;
}

/** The email's text: the HTML part converted (receipts are laid out in HTML), else the plain-text part. */
export function messageText(payload: Part | undefined): string {
  const html = findPart(payload, "text/html");
  if (html?.body?.data) return htmlToText(decodeBody(html.body.data));
  const plain = findPart(payload, "text/plain");
  return plain?.body?.data ? decodeBody(plain.body.data) : "";
}

export function toReceiptEmail(m: Message): ReceiptEmail {
  const header = (name: string) =>
    m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
  const date = m.internalDate
    ? todayISO(new Date(Number(m.internalDate)))
    : todayISO();
  return {
    id: m.id,
    from: header("from"),
    subject: header("subject"),
    date,
    text: messageText(m.payload),
  };
}

/**
 * Finds and downloads receipt emails, newest first. `onProgress` gets
 * (done, total) as emails arrive.
 */
export async function fetchReceiptEmails(
  token: string,
  opts: {
    fetchFn?: Fetch;
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<ReceiptEmail[]> {
  const fetchFn = opts.fetchFn ?? fetch;
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: receiptQuery(),
      maxResults: "100",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await get<{
      messages?: { id: string }[];
      nextPageToken?: string;
    }>(fetchFn, `${API}?${params}`, token, opts.signal);
    ids.push(...(page.messages ?? []).map((m) => m.id));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < MAX_EMAILS);

  const wanted = ids.slice(0, MAX_EMAILS);
  const emails: ReceiptEmail[] = new Array(wanted.length);
  let done = 0;
  opts.onProgress?.(0, wanted.length);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const i = next++;
      const m = await get<Message>(
        fetchFn,
        `${API}/${wanted[i]}?format=full`,
        token,
        opts.signal,
      );
      emails[i] = toReceiptEmail(m);
      opts.onProgress?.(++done, wanted.length);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, wanted.length) }, worker),
  );
  return emails;
}
