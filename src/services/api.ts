import { invoke } from "@tauri-apps/api/core";
import { getActivationData, PartnerDetails } from "@/utils/database";
import { logger } from "@/utils/logger";

type ErrorResponse = {
  message: string;
  code?: string | number;
};

// Raw shape of `partnerDetails` as returned by POST /devices/onboard and
// POST /devices/check-renew (see docs/api-v2-contract.md in osiris-backend-apis).
export interface PartnerDetailsPayload {
  id: number;
  username: string;
  partner_name: string;
  phone_no?: string;
  cin?: string;
  gst?: string;
  address?: string;
  validity_years?: number;
  logoUrl: string;
}

export const toPartnerDetails = (
  payload: PartnerDetailsPayload | null | undefined
): PartnerDetails | null => {
  if (!payload) return null;

  return {
    id: payload.id,
    username: payload.username,
    partnerName: payload.partner_name,
    phoneNo: payload.phone_no,
    cin: payload.cin,
    gst: payload.gst,
    address: payload.address,
    validityYears: payload.validity_years,
    logoUrl: payload.logoUrl,
  };
};

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: ErrorResponse;
  status: number;
}

/** A multipart form field: text `value`, or a local file at `path`. */
export type MultipartPart = { name: string; value?: string; path?: string; filename?: string; type?: string };

interface ApiConfig {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  params?: Record<string, unknown>;
  data?: unknown;
  headers?: Record<string, string>;
  multipart?: MultipartPart[];
  /** Kept for parity with mobile; desktop device endpoints authenticate by headers. */
  requiresAuth?: boolean;
  /** Mobile's axios timeout; the Rust bridge defaults to the same 15 s. */
  timeoutMs?: number;
}

declare const __API_BASE_URL__: string;
// Same compile-time OSIRIS_API_BASE_URL (and fallback) the Rust api_request uses; see vite.config.ts.
export const API_BASE_URL = __API_BASE_URL__.replace(/\/+$/, "");
const DEFAULT_TIMEOUT_MS = 15000;

let requestSeq = 0;
const nextRequestId = () => `req_${Date.now()}_${++requestSeq}`;

// Directory listings and catalogs can return hundreds of items — truncate oversized log bodies.
const LOG_BODY_MAX_CHARS = 4000;
const summarizeForLog = (value: unknown): unknown => {
  if (value === undefined || value === null) return value;
  let str: string;
  try {
    str = JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
  if (str.length <= LOG_BODY_MAX_CHARS) return value;
  return { truncated: true, originalLength: str.length, preview: str.slice(0, LOG_BODY_MAX_CHARS) };
};

// Never log a secret in full.
const maskSecret = (value: string) => (!value ? "(empty)" : value.length <= 8 ? "****" : `${value.slice(0, 4)}...${value.slice(-4)}`);
const sanitizeHeaders = (headers: Record<string, string> = {}) =>
  Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, k.toLowerCase() === "x-product-key" ? maskSecret(v) : v]));

const request = async <T = unknown>(config: ApiConfig): Promise<ApiResponse<T>> => {
  const requestId = nextRequestId();
  const startTime = Date.now();
  const label = `${config.method} ${config.url}`;
  logger.info(`API -> ${label}`, {
    requestId,
    baseURL: API_BASE_URL,
    params: config.params,
    data: summarizeForLog(config.data),
    headers: sanitizeHeaders(config.headers),
  });
  try {
    const { status, body } = await invoke<{ status: number; body: any }>("api_request", {
      method: config.method,
      path: config.url,
      params: config.params ?? null,
      data: config.data ?? null,
      headers: config.headers ?? null,
      multipart: config.multipart ?? null,
      ...(config.timeoutMs ? { timeoutMs: config.timeoutMs } : {}),
    });
    const durationMs = Date.now() - startTime;
    if (status >= 200 && status < 300) {
      logger.info(`API <- ${status} ${label}`, { requestId, durationMs, responseBody: summarizeForLog(body) });
      return { data: body as T, status };
    }
    const message = body?.message || `Request failed with status code ${status}`;
    logger.error(`API <- ${status} ${label}`, {
      requestId, durationMs, status, code: body?.code, message, params: config.params, responseBody: summarizeForLog(body),
    });
    return { error: { message, code: body?.code ?? status }, status };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    // reqwest's text names the URL and hides the cause; show axios' wording like mobile.
    // ponytail: timeout inferred from elapsed time (reqwest's Display drops "timed out"); a typed error from Rust would be exact.
    const timedOut = /timed? ?out/i.test(String(error)) || durationMs >= timeoutMs - 250;
    const message = timedOut ? `timeout of ${timeoutMs}ms exceeded` : "Network Error";
    logger.error(`API x  ${label} — no response received`, { requestId, durationMs, message, raw: String(error), params: config.params });
    return { error: { message }, status: 500 };
  }
};

export const getApiErrorCode = (error: ErrorResponse | undefined): string | undefined => {
  if (!error) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
};

export const authService = {
  login: (username: string, password: string) =>
    request({
      method: "POST",
      url: "/auth/login",
      data: { username, password },
    }),

  refreshToken: (refreshToken: string) =>
    request({
      method: "POST",
      url: "/auth/refresh",
      data: { refreshToken },
    }),
};

export interface OnlineItem {
  name: string;
  type: 'folder' | 'file';
  size?: number;
  /** Present only when the backend matched this folder against `folder_images`; absent (not null) otherwise. */
  imageUrl?: string | null;
}

interface OnlineListEnvelope {
  success: boolean;
  data: {
    items: OnlineItem[];
    catalog?: unknown;
  };
}

// Identifies this device to the catalog-gated endpoints (online-video, assignments).
const deviceHeaders = async () => {
  const activation = await getActivationData();
  return {
        'x-product-key': activation?.activationCode || '',
    // Sent alongside x-product-key; backend prefers it when present, falls back otherwise.
    'x-device-id': activation?.deviceId || '',
  };
};

export const onlineVideoService = {
  listDirectory: async (path: string, folder: string = 'content'): Promise<ApiResponse<OnlineItem[]>> => {
    const result = await request<OnlineListEnvelope>({
      method: 'GET',
      url: '/online-video/list',
      params: { path, folder },
      headers: await deviceHeaders(),
    });
    if (result.error) {
      return { error: result.error, status: result.status };
    }
    const items = result.data?.data?.items ?? [];
    return { data: items, status: result.status };
  },
};

/** A finalized test paper visible to this device's product key. See GET /assignments in osiris-backend-apis. */
export interface Assignment {
  id: number;
  title: string;
  schoolName: string | null;
  instructions: string | null;
  durationMinutes: number | null;
  totalMarks: number;
  questionCount: number;
  subjects: string | null;
  /** Every syllabus/class/subject the paper's questions come from; files it in the drill-down. */
  scopes?: AssignmentScope[];
  updatedAt: string;
}

export interface AssignmentScope {
  syllabus: string;
  class: string;
  subject: string;
}

export interface AssignmentList {
  items: Assignment[];
  /** Folder name -> admin-uploaded cover image (same images as Explore). Missing names use bundled art. */
  folderImages: Record<string, string>;
}

export const assignmentService = {
  list: async (): Promise<ApiResponse<AssignmentList>> => {
    const result = await request<{ success: boolean; data: Partial<AssignmentList> }>({
      method: 'GET',
      url: '/assignments',
      headers: await deviceHeaders(),
    });
    if (result.error) return { error: result.error, status: result.status };
    const data = result.data?.data;
    return { data: { items: data?.items ?? [], folderImages: data?.folderImages ?? {} }, status: result.status };
  },


  /** The student copy of one paper as a self-contained HTML page, for display in a web view. */
  getHtml: async (id: number): Promise<ApiResponse<string>> =>
    request<string>({
      method: 'GET',
      url: `/assignments/${id}/html`,
      // No responseType: 'text' — HTML still arrives as a string, and a JSON
      // error body stays parsed so its `code` reaches the reset/expiry guard.
      headers: { ...(await deviceHeaders()), Accept: 'text/html' },
    }),
};

export interface LegalDocument {
  content: string;
  updatedAt: string;
}

/** Privacy Policy / Terms text published from the admin panel. 404 = nothing published. */
export const legalService = {
  get: async (slug: 'privacy' | 'terms', language: string): Promise<ApiResponse<LegalDocument>> => {
    const result = await request<{ success: boolean; data: LegalDocument }>({
      method: 'GET',
      url: `/legal/${slug}`,
      params: { language },
    });
    if (result.error) return { error: result.error, status: result.status };
    return { data: result.data?.data, status: result.status };
  },
};

export interface SupportTicketInput {
  name: string;
  email: string;
  subject: string;
  description: string;
  /** Local screenshot files. */
  attachments: { path: string; mimeType?: string | null }[];
}

export type TicketStatus = 'open' | 'in_progress' | 'resolved';

/** One of this device's tickets as GET /support-tickets/mine returns it. */
export interface MyTicket {
  id: number;
  reference: string;
  subject: string;
  status: TicketStatus;
  createdAt: string;
}

/** Raises a ticket the admin team sees under Support Tickets in the admin panel. */
export const supportService = {
  /** This device's tickets, most recently changed first. */
  mine: async (): Promise<ApiResponse<MyTicket[]>> => {
    const result = await request<{ success: boolean; data: { items: MyTicket[] } }>({
      method: 'GET',
      url: '/support-tickets/mine',
      headers: await deviceHeaders(),
    });
    if (result.error) return { error: result.error, status: result.status };
    return { data: result.data?.data?.items ?? [], status: result.status };
  },

  submit: async (ticket: SupportTicketInput): Promise<ApiResponse<{ id: number; reference: string }>> => {
    const multipart: MultipartPart[] = [
      { name: 'name', value: ticket.name },
      { name: 'email', value: ticket.email },
      { name: 'subject', value: ticket.subject },
      { name: 'description', value: ticket.description },
      ...ticket.attachments.map((a, i) => {
        const type = a.mimeType || 'image/jpeg';
        return { name: 'attachments', path: a.path, filename: `screenshot-${i + 1}.${type.split('/')[1] || 'jpg'}`, type };
      }),
    ];
    const result = await request<{ success: boolean; data: { id: number; reference: string } }>({
      method: 'POST',
      url: '/support-tickets',
      headers: await deviceHeaders(),
      multipart,
      // Screenshots can take a while on slow links (mobile: 60 s).
      timeoutMs: 60000,
    });
    if (result.error) return { error: result.error, status: result.status };
    return { data: result.data?.data, status: result.status };
  },
};

export const deviceService = {
  activate: (activationData: {
    institution: string;
    serial_key: string;
    device_id: string;
    product_key: string;
    head_of_institution: string;
    phone_number: string;
    mac_id?: string;
  }) =>
    request({
      method: 'POST',
      url: '/devices/onboard',
      data: activationData,
      
    }),

  checkStatus: (deviceId: string, productKey: string) =>
    request({
      method: 'POST',
      url: '/devices/check-renew',
      data: { device_id: deviceId, product_key: productKey },
      
    }),

  getDetails: (deviceId: string) =>
    request({
      method: "GET",
      url: `/devices/${deviceId}`,
      requiresAuth: true,
    }),

  resetDevice: (deviceId: string) =>
    request({
      method: "POST",
      url: `/devices/reset/${deviceId}`,
      requiresAuth: false,
    }),
};

