import { api } from "./api";

export interface Invoice {
  id: string;
  client_id: string;
  firm_id: string;
  amount: number;
  gst_amount: number;
  description: string;
  due_date: string;
  status: "DRAFT" | "SENT" | "PAID" | "OVERDUE" | "CANCELLED";
  invoice_number: string;
  created_at: string;
  client?: { id: string; name: string; pan: string };
  payments?: Payment[];
}

export interface Payment {
  id: string;
  invoice_id: string;
  amount: number;
  method: "CASH" | "UPI" | "NEFT" | "CHEQUE";
  reference?: string;
  payment_date: string;
  notes?: string;
}

export interface BillingSummary {
  totalOutstanding: number;
  collectedThisMonth: number;
  overdueAmount: number;
  totalBilled: number;
}

export const billingApi = {
  getInvoices: (status?: string) =>
    api.get<Invoice[]>("/invoices", status ? { status } : undefined),
  getInvoice: (id: string) => api.get<Invoice>(`/invoices/${id}`),
  createInvoice: (data: {
    clientId: string;
    amount: number;
    gstAmount: number;
    description: string;
    dueDate: string;
  }) => api.post<Invoice>("/invoices", data),
  updateInvoice: (id: string, data: Partial<{ status: string; amount: number; gstAmount: number; description: string; dueDate: string }>) =>
    api.patch<Invoice>(`/invoices/${id}`, data),
  recordPayment: (invoiceId: string, data: { amount: number; method: string; reference?: string; paymentDate: string; notes?: string }) =>
    api.post<Payment>(`/invoices/${invoiceId}/payments`, data),
  getSummary: () => api.get<BillingSummary>("/billing/summary"),
};
