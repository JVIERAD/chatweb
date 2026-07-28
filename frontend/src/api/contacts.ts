import { api } from "./client";
import type { ContactPublic, ContactRequestPublic, MessagePublic } from "../types";

export const sendContactRequest = (receiverId: string, token: string) =>
  api.post<ContactRequestPublic>("/contact-requests", { receiver_id: receiverId }, token);

export const listReceivedRequests = (token: string) =>
  api.get<ContactRequestPublic[]>("/contact-requests/received?status=pending", token);

export const listSentRequests = (token: string) =>
  api.get<ContactRequestPublic[]>("/contact-requests/sent?status=pending", token);

export const acceptContactRequest = (requestId: string, token: string) =>
  api.post<ContactPublic>(`/contact-requests/${requestId}/accept`, undefined, token);

export const rejectContactRequest = (requestId: string, token: string) =>
  api.post<void>(`/contact-requests/${requestId}/reject`, undefined, token);

export const listContacts = (token: string) => api.get<ContactPublic[]>("/contacts", token);

export const blockContact = (contactId: string, token: string) =>
  api.post<ContactPublic>(`/contacts/${contactId}/block`, undefined, token);

export const unblockContact = (contactId: string, token: string) =>
  api.delete<ContactPublic>(`/contacts/${contactId}/block`, token);

export const deleteContact = (contactId: string, token: string) =>
  api.delete<void>(`/contacts/${contactId}`, token);

export const deleteConversation = (contactId: string, token: string) =>
  api.delete<void>(`/contacts/${contactId}/messages`, token);

export const getConversationHistory = (contactId: string, token: string, before?: string) => {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return api.get<MessagePublic[]>(`/contacts/${contactId}/messages${query}`, token);
};
