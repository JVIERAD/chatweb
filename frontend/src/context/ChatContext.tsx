import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  acceptContactRequest,
  blockContact as blockContactApi,
  deleteContact as deleteContactApi,
  deleteConversation as deleteConversationApi,
  getConversationHistory,
  listContacts,
  listReceivedRequests,
  listSentRequests,
  rejectContactRequest,
  sendContactRequest as sendContactRequestApi,
  unblockContact as unblockContactApi,
} from "../api/contacts";
import { useAuth } from "./AuthContext";
import type { ContactPublic, ContactRequestPublic, MessagePublic, WSIncomingEvent } from "../types";

const WS_URL = import.meta.env.VITE_WS_URL as string;
const RECONNECT_DELAY_MS = 3000;
// Debe coincidir con MESSAGE_HISTORY_DEFAULT_LIMIT en el backend (app/routers/contacts.py):
// se usa para inferir si puede haber más mensajes anteriores por cargar.
const HISTORY_PAGE_SIZE = 50;

type ConnectionStatus = "connecting" | "open" | "closed";

interface ChatContextValue {
  contacts: ContactPublic[];
  receivedRequests: ContactRequestPublic[];
  sentRequests: ContactRequestPublic[];
  messagesByContact: Record<string, MessagePublic[]>;
  hasMoreHistoryByContact: Record<string, boolean>;
  connectionStatus: ConnectionStatus;
  wsError: string | null;
  clearWsError: () => void;
  loadHistory: (contactId: string) => Promise<void>;
  loadMoreHistory: (contactId: string) => Promise<void>;
  sendMessage: (contactId: string, content: string) => void;
  refreshContacts: () => Promise<void>;
  refreshRequests: () => Promise<void>;
  sendContactRequest: (receiverId: string) => Promise<void>;
  acceptRequest: (requestId: string) => Promise<void>;
  rejectRequest: (requestId: string) => Promise<void>;
  blockContact: (contactId: string) => Promise<void>;
  unblockContact: (contactId: string) => Promise<void>;
  deleteContact: (contactId: string) => Promise<void>;
  deleteConversation: (contactId: string) => Promise<void>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [contacts, setContacts] = useState<ContactPublic[]>([]);
  const [receivedRequests, setReceivedRequests] = useState<ContactRequestPublic[]>([]);
  const [sentRequests, setSentRequests] = useState<ContactRequestPublic[]>([]);
  const [messagesByContact, setMessagesByContact] = useState<Record<string, MessagePublic[]>>({});
  const [hasMoreHistoryByContact, setHasMoreHistoryByContact] = useState<Record<string, boolean>>({});
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [wsError, setWsError] = useState<string | null>(null);
  const clearWsError = useCallback(() => setWsError(null), []);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshContacts = useCallback(async () => {
    if (!token) return;
    setContacts(await listContacts(token));
  }, [token]);

  const refreshRequests = useCallback(async () => {
    if (!token) return;
    const [received, sent] = await Promise.all([listReceivedRequests(token), listSentRequests(token)]);
    setReceivedRequests(received);
    setSentRequests(sent);
  }, [token]);

  const loadHistory = useCallback(
    async (contactId: string) => {
      if (!token) return;
      const messages = await getConversationHistory(contactId, token);
      setMessagesByContact((prev) => ({ ...prev, [contactId]: messages }));
      setHasMoreHistoryByContact((prev) => ({ ...prev, [contactId]: messages.length === HISTORY_PAGE_SIZE }));
    },
    [token],
  );

  const loadMoreHistory = useCallback(
    async (contactId: string) => {
      if (!token) return;
      const oldest = messagesByContact[contactId]?.[0];
      if (!oldest) return;
      const older = await getConversationHistory(contactId, token, oldest.created_at);
      setMessagesByContact((prev) => ({
        ...prev,
        [contactId]: [...older, ...(prev[contactId] ?? [])],
      }));
      setHasMoreHistoryByContact((prev) => ({ ...prev, [contactId]: older.length === HISTORY_PAGE_SIZE }));
    },
    [token, messagesByContact],
  );

  // Conexión WS única para toda la sesión, multiplexada por contact_id en cada mensaje.
  useEffect(() => {
    if (!token) {
      socketRef.current?.close();
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus("connecting");
      const ws = new WebSocket(`${WS_URL}/ws/chat?token=${encodeURIComponent(token)}`);
      socketRef.current = ws;

      ws.onopen = () => setConnectionStatus("open");

      ws.onmessage = (event) => {
        const data: WSIncomingEvent = JSON.parse(event.data);

        if (data.type === "message") {
          setMessagesByContact((prev) => {
            const existing = prev[data.contact_id] ?? [];
            return { ...prev, [data.contact_id]: [...existing, data] };
          });
        } else if (data.type === "presence") {
          setContacts((prev) =>
            prev.map((c) => (c.user.id === data.user_id ? { ...c, online: data.online } : c)),
          );
        } else if (data.type === "error") {
          setWsError(data.detail);
        }
        // "ping" no requiere actualizar estado.
      };

      ws.onclose = () => {
        setConnectionStatus("closed");
        if (!cancelled) {
          reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [token]);

  useEffect(() => {
    if (token) {
      refreshContacts();
      refreshRequests();
    } else {
      setContacts([]);
      setReceivedRequests([]);
      setSentRequests([]);
      setMessagesByContact({});
    }
  }, [token, refreshContacts, refreshRequests]);

  const sendMessage = useCallback((contactId: string, content: string) => {
    socketRef.current?.send(JSON.stringify({ type: "message", contact_id: contactId, content }));
  }, []);

  const sendContactRequest = useCallback(
    async (receiverId: string) => {
      if (!token) return;
      await sendContactRequestApi(receiverId, token);
      await refreshRequests();
    },
    [token, refreshRequests],
  );

  const acceptRequest = useCallback(
    async (requestId: string) => {
      if (!token) return;
      await acceptContactRequest(requestId, token);
      await Promise.all([refreshRequests(), refreshContacts()]);
    },
    [token, refreshRequests, refreshContacts],
  );

  const rejectRequest = useCallback(
    async (requestId: string) => {
      if (!token) return;
      await rejectContactRequest(requestId, token);
      await refreshRequests();
    },
    [token, refreshRequests],
  );

  const blockContact = useCallback(
    async (contactId: string) => {
      if (!token) return;
      const updated = await blockContactApi(contactId, token);
      setContacts((prev) => prev.map((c) => (c.id === contactId ? updated : c)));
    },
    [token],
  );

  const unblockContact = useCallback(
    async (contactId: string) => {
      if (!token) return;
      const updated = await unblockContactApi(contactId, token);
      setContacts((prev) => prev.map((c) => (c.id === contactId ? updated : c)));
    },
    [token],
  );

  const deleteContact = useCallback(
    async (contactId: string) => {
      if (!token) return;
      await deleteContactApi(contactId, token);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      setMessagesByContact((prev) => {
        const { [contactId]: _removed, ...rest } = prev;
        return rest;
      });
    },
    [token],
  );

  const deleteConversation = useCallback(
    async (contactId: string) => {
      if (!token) return;
      await deleteConversationApi(contactId, token);
      setMessagesByContact((prev) => ({ ...prev, [contactId]: [] }));
      setHasMoreHistoryByContact((prev) => ({ ...prev, [contactId]: false }));
    },
    [token],
  );

  return (
    <ChatContext.Provider
      value={{
        contacts,
        receivedRequests,
        sentRequests,
        messagesByContact,
        hasMoreHistoryByContact,
        connectionStatus,
        wsError,
        clearWsError,
        loadHistory,
        loadMoreHistory,
        sendMessage,
        refreshContacts,
        refreshRequests,
        sendContactRequest,
        acceptRequest,
        rejectRequest,
        blockContact,
        unblockContact,
        deleteContact,
        deleteConversation,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat debe usarse dentro de <ChatProvider>");
  return ctx;
}
