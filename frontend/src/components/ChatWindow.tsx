import { useEffect, useRef, useState, type FormEvent } from "react";

import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import type { ContactPublic } from "../types";

interface Props {
  contact: ContactPublic;
  onBack?: () => void;
}

export function ChatWindow({ contact, onBack }: Props) {
  const { user } = useAuth();
  const { messagesByContact, hasMoreHistoryByContact, loadHistory, loadMoreHistory, sendMessage } =
    useChat();
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  // Cuando no es null, el próximo cambio en messages.length vino de "cargar
  // mensajes anteriores" (se prepende al inicio) y hay que mantener la
  // posición de scroll en vez de saltar al fondo como con un mensaje nuevo.
  const prevScrollHeightRef = useRef<number | null>(null);

  const messages = messagesByContact[contact.id] ?? [];
  const hasMore = hasMoreHistoryByContact[contact.id] ?? false;
  const canSend = !contact.blocked_by_me && !contact.blocked_by_them;

  useEffect(() => {
    setLoading(true);
    prevScrollHeightRef.current = null;
    loadHistory(contact.id).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact.id]);

  useEffect(() => {
    if (prevScrollHeightRef.current !== null) {
      const list = listRef.current;
      if (list) {
        list.scrollTop = list.scrollHeight - prevScrollHeightRef.current;
      }
      prevScrollHeightRef.current = null;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleLoadMore = async () => {
    prevScrollHeightRef.current = listRef.current?.scrollHeight ?? null;
    setLoadingMore(true);
    try {
      await loadMoreHistory(contact.id);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !canSend) return;
    sendMessage(contact.id, content);
    setDraft("");
  };

  return (
    <div className="chat-window">
      <header className="chat-window-header">
        {onBack && (
          <button type="button" className="back-button" onClick={onBack} aria-label="Volver a la lista de contactos">
            ←
          </button>
        )}
        <span className={`presence-dot ${contact.online ? "online" : "offline"}`} />
        <strong>{contact.user.username}</strong>
        <span className="presence-label">{contact.online ? "en línea" : "fuera de línea"}</span>
      </header>

      <div className="message-list" ref={listRef}>
        {loading && <p className="search-status">Cargando historial…</p>}
        {!loading && hasMore && (
          <button type="button" className="load-more-button" onClick={handleLoadMore} disabled={loadingMore}>
            {loadingMore ? "Cargando…" : "Cargar mensajes anteriores"}
          </button>
        )}
        {!loading && messages.length === 0 && (
          <p className="search-status">Todavía no hay mensajes. Escribe el primero.</p>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`message-bubble ${message.sender_id === user?.id ? "mine" : "theirs"}`}
          >
            <p>{message.content}</p>
            <time>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {canSend ? (
        <form className="message-input" onSubmit={handleSubmit}>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Mensaje para ${contact.user.username}…`}
            autoFocus
          />
          <button type="submit" disabled={draft.trim().length === 0}>
            Enviar
          </button>
        </form>
      ) : (
        <div className="message-input-blocked">
          {contact.blocked_by_me
            ? "Bloqueaste a este usuario. Desbloquéalo para volver a chatear."
            : "Este usuario te bloqueó."}
        </div>
      )}
    </div>
  );
}
