import { useEffect, useRef, useState, type FormEvent } from "react";

import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import type { ContactPublic } from "../types";

interface Props {
  contact: ContactPublic;
}

export function ChatWindow({ contact }: Props) {
  const { user } = useAuth();
  const { messagesByContact, loadHistory, sendMessage } = useChat();
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const messages = messagesByContact[contact.id] ?? [];
  const canSend = !contact.blocked_by_me && !contact.blocked_by_them;

  useEffect(() => {
    setLoading(true);
    loadHistory(contact.id).finally(() => setLoading(false));
  }, [contact.id, loadHistory]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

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
        <span className={`presence-dot ${contact.online ? "online" : "offline"}`} />
        <strong>{contact.user.username}</strong>
        <span className="presence-label">{contact.online ? "en línea" : "fuera de línea"}</span>
      </header>

      <div className="message-list">
        {loading && <p className="search-status">Cargando historial…</p>}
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
