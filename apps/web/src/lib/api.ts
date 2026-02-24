/**
 * Axiom API Client
 * Centralized HTTP client with auth injection, interceptors, and error handling.
 */

export interface ApiConfig {
  baseUrl: string;
  timeout: number;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
  traceId?: string;
}

export interface ApiResponse<T> {
  data: T;
  meta?: {
    page?: number;
    pageSize?: number;
    totalCount?: number;
    totalPages?: number;
  };
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

type RequestInterceptor = (
  config: RequestInit & { url: string }
) => RequestInit & { url: string };

type ResponseInterceptor = (response: Response) => Response | Promise<Response>;

// ─── Configuration ───────────────────────────────────────────────────────────

const DEFAULT_CONFIG: ApiConfig = {
  baseUrl: process.env['NEXT_PUBLIC_API_URL'] || "http://localhost:4000",
  timeout: 30000,
};

let config: ApiConfig = { ...DEFAULT_CONFIG };
let authToken: string | null = null;
const requestInterceptors: RequestInterceptor[] = [];
const responseInterceptors: ResponseInterceptor[] = [];

// ─── Configuration Methods ───────────────────────────────────────────────────

export function configureApi(overrides: Partial<ApiConfig>): void {
  config = { ...config, ...overrides };
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function addRequestInterceptor(interceptor: RequestInterceptor): () => void {
  requestInterceptors.push(interceptor);
  return () => {
    const idx = requestInterceptors.indexOf(interceptor);
    if (idx !== -1) requestInterceptors.splice(idx, 1);
  };
}

export function addResponseInterceptor(interceptor: ResponseInterceptor): () => void {
  responseInterceptors.push(interceptor);
  return () => {
    const idx = responseInterceptors.indexOf(interceptor);
    if (idx !== -1) responseInterceptors.splice(idx, 1);
  };
}

// ─── Core Request Method ─────────────────────────────────────────────────────

class ApiRequestError extends Error {
  public status: number;
  public code: string;
  public details?: Record<string, unknown>;
  public traceId?: string;

  constructor(error: ApiError) {
    super(error.message);
    this.name = "ApiRequestError";
    this.status = error.status;
    this.code = error.code;
    this.details = error.details;
    this.traceId = error.traceId;
  }
}

async function request<T>(
  method: string,
  path: string,
  options: {
    body?: unknown;
    params?: Record<string, string | number | boolean | undefined>;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {}
): Promise<ApiResponse<T>> {
  const { body, params, headers: extraHeaders, signal } = options;

  // Build URL with query params
  const url = new URL(`${config.baseUrl}${path}`);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    });
  }

  // Build headers
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...extraHeaders,
  };

  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  // Build request config
  let requestConfig: RequestInit & { url: string } = {
    url: url.toString(),
    method,
    headers,
    signal,
    ...(body ? { body: JSON.stringify(body) } : {}),
  };

  // Apply request interceptors
  for (const interceptor of requestInterceptors) {
    requestConfig = interceptor(requestConfig);
  }

  // Create abort controller for timeout
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), config.timeout);

  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;

  try {
    let response = await fetch(requestConfig.url, {
      ...requestConfig,
      signal: combinedSignal,
    });

    clearTimeout(timeoutId);

    // Apply response interceptors
    for (const interceptor of responseInterceptors) {
      response = await interceptor(response);
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({
        code: "UNKNOWN_ERROR",
        message: `Request failed with status ${response.status}`,
      }));

      throw new ApiRequestError({
        status: response.status,
        code: errorBody.code || "UNKNOWN_ERROR",
        message: errorBody.message || `Request failed with status ${response.status}`,
        details: errorBody.details,
        traceId: response.headers.get("x-trace-id") || undefined,
      });
    }

    const data = await response.json();
    return data as ApiResponse<T>;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof ApiRequestError) {
      throw error;
    }

    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiRequestError({
        status: 0,
        code: "REQUEST_TIMEOUT",
        message: "Request timed out",
      });
    }

    throw new ApiRequestError({
      status: 0,
      code: "NETWORK_ERROR",
      message: error instanceof Error ? error.message : "Network error",
    });
  }
}

// ─── Convenience Methods ─────────────────────────────────────────────────────

export const api = {
  get<T>(path: string, params?: Record<string, string | number | boolean | undefined>) {
    return request<T>("GET", path, { params });
  },

  post<T>(path: string, body?: unknown) {
    return request<T>("POST", path, { body });
  },

  put<T>(path: string, body?: unknown) {
    return request<T>("PUT", path, { body });
  },

  patch<T>(path: string, body?: unknown) {
    return request<T>("PATCH", path, { body });
  },

  delete<T>(path: string) {
    return request<T>("DELETE", path);
  },
};

// ─── Domain-Specific API Modules ─────────────────────────────────────────────

export interface ClientSummary {
  id: string;
  name: string;
  pan: string;
  gstin: string;
  filingsPending: number;
  lastActivity: string;
  riskScore: number;
}

export interface DashboardStats {
  totalClients: number;
  filingsPending: number;
  alertsActive: number;
  revenueThisMonth: number;
  revenueGrowth: number;
  complianceScore: number;
}

export interface ActivityItem {
  id: string;
  type: "filing" | "reconciliation" | "alert" | "review" | "advisory";
  title: string;
  description: string;
  timestamp: string;
  clientName: string;
  status: "completed" | "pending" | "failed" | "in_review";
}

export interface DeadlineItem {
  id: string;
  title: string;
  dueDate: string;
  clientName: string;
  type: "gst" | "itr" | "tds" | "brsr" | "audit";
  priority: "critical" | "high" | "medium" | "low";
  status: "upcoming" | "overdue" | "completed";
}

export interface CashFlowDataPoint {
  date: string;
  inflow: number;
  outflow: number;
  netCashFlow: number;
}

export interface VCFOMetrics {
  cashFlowData: CashFlowDataPoint[];
  debtorDays: number;
  debtorDaysTrend: number;
  burnRate: number;
  burnRateMonths: number;
  grossMargin: number;
  netMargin: number;
  currentRatio: number;
  quickRatio: number;
}

export interface TaxSection {
  section: string;
  title: string;
  chapter: string;
  applicability: string;
  maxDeduction?: number;
  notes: string;
}

export interface TaxComputation {
  id: string;
  clientId: string;
  clientName: string;
  assessmentYear: string;
  regime: "old" | "new";
  grossIncome: number;
  deductions: number;
  taxableIncome: number;
  taxPayable: number;
  status: "draft" | "review" | "approved" | "filed";
  aiConfidence: number;
  humanReviewRequired: boolean;
}

export interface GSTReconciliationItem {
  id: string;
  gstin: string;
  vendorName: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  matchStatus: "matched" | "mismatched" | "missing_in_2b" | "missing_in_books";
  riskLevel: "low" | "medium" | "high";
  mismatchAmount?: number;
}

export interface ESGAttribute {
  id: string;
  name: string;
  category: "environment" | "social" | "governance";
  currentValue: number;
  targetValue: number;
  unit: string;
  evidenceCount: number;
  lastUpdated: string;
  assuranceStatus: "verified" | "pending" | "disputed";
}

// ─── API Endpoint Helpers ────────────────────────────────────────────────────

export const dashboardApi = {
  getStats: () => api.get<DashboardStats>("/dashboard/stats"),
  getActivity: (limit = 20) =>
    api.get<ActivityItem[]>("/dashboard/activity", { limit }),
  getDeadlines: () => api.get<DeadlineItem[]>("/dashboard/deadlines"),
};

export const clientsApi = {
  list: (params?: PaginationParams) =>
    api.get<ClientSummary[]>("/clients", params as Record<string, string | number>),
  get: (id: string) => api.get<ClientSummary>(`/clients/${id}`),
};

export const vcfoApi = {
  getMetrics: (clientId: string) =>
    api.get<VCFOMetrics>(`/vcfo/${clientId}/metrics`),
  getCashFlow: (clientId: string, period: "daily" | "weekly" | "monthly") =>
    api.get<CashFlowDataPoint[]>(`/vcfo/${clientId}/cashflow`, { period }),
};

export const taxApi = {
  searchSections: (query: string) =>
    api.get<TaxSection[]>("/tax/sections/search", { q: query }),
  getComputations: (params?: PaginationParams) =>
    api.get<TaxComputation[]>("/tax/computations", params as Record<string, string | number>),
  getComputation: (id: string) =>
    api.get<TaxComputation>(`/tax/computations/${id}`),
  approveComputation: (id: string) =>
    api.post<TaxComputation>(`/tax/computations/${id}/approve`),
};

export const gstApi = {
  getReconciliation: (period: string, params?: PaginationParams) =>
    api.get<GSTReconciliationItem[]>(`/gst/reconciliation/${period}`, params as Record<string, string | number>),
  runReconciliation: (period: string) =>
    api.post<{ jobId: string }>(`/gst/reconciliation/${period}/run`),
};

export const brsrApi = {
  getAttributes: (clientId: string) =>
    api.get<ESGAttribute[]>(`/brsr/${clientId}/attributes`),
  uploadEvidence: (attributeId: string, formData: FormData) =>
    request<{ id: string }>("POST", `/brsr/attributes/${attributeId}/evidence`, {
      body: formData,
    }),
};
