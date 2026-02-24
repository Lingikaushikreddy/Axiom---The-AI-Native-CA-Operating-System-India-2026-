import { api } from "./api";

export interface NotificationTemplate {
  id: string;
  name: string;
  message: string;
  variables: string[];
}

export interface Notification {
  id: string;
  client_id?: string;
  user_id: string;
  firm_id: string;
  type: "SMS" | "WHATSAPP" | "EMAIL";
  template: string;
  message: string;
  status: "QUEUED" | "SENT" | "DELIVERED" | "FAILED";
  sent_at?: string;
  created_at: string;
  client?: { id: string; name: string; pan: string };
}

export const notificationsApi = {
  getTemplates: () => api.get<NotificationTemplate[]>("/notifications/templates"),
  send: (data: { clientId: string; type: string; template: string; message: string }) =>
    api.post<Notification>("/notifications/send", data),
  bulkSend: (data: { clientIds: string[]; type: string; template: string; message: string }) =>
    api.post<{ count: number }>("/notifications/bulk", data),
  getHistory: () => api.get<Notification[]>("/notifications/history"),
};
