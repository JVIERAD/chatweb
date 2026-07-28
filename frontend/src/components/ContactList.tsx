import { useState } from "react";

import { ApiError } from "../api/client";
import { useChat } from "../context/ChatContext";
import type { ContactPublic } from "../types";

interface Props {
  activeContactId: string | null;
  onSelectContact: (contactId: string) => void;
}

export function ContactList({ activeContactId, onSelectContact }: Props) {
  const { contacts, blockContact, unblockContact, deleteContact, deleteConversation } = useChat();
  const [error, setError] = useState<string | null>(null);

  const runAction = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo completar la acción");
    }
  };

  if (contacts.length === 0) {
    return <p className="search-status">Aún no tienes contactos. Busca a alguien arriba para empezar.</p>;
  }

  return (
    <div className="contact-list">
      {error && <p className="search-status search-error">{error}</p>}
      {contacts.map((contact: ContactPublic) => (
        <div
          key={contact.id}
          className={`contact-row ${contact.id === activeContactId ? "active" : ""}`}
        >
          <button type="button" className="contact-main" onClick={() => onSelectContact(contact.id)}>
            <span className={`presence-dot ${contact.online ? "online" : "offline"}`} />
            <span className="username">{contact.user.username}</span>
            {contact.blocked_by_me && <span className="badge">Bloqueado</span>}
            {contact.blocked_by_them && <span className="badge badge-warn">Te bloqueó</span>}
          </button>

          <details className="contact-menu">
            <summary>⋮</summary>
            <div className="contact-menu-items">
              {contact.blocked_by_me ? (
                <button type="button" onClick={() => runAction(() => unblockContact(contact.id))}>
                  Desbloquear
                </button>
              ) : (
                <button type="button" onClick={() => runAction(() => blockContact(contact.id))}>
                  Bloquear
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  runAction(async () => {
                    if (confirm("¿Borrar toda la conversación? Esto no elimina el contacto.")) {
                      await deleteConversation(contact.id);
                    }
                  })
                }
              >
                Borrar conversación
              </button>
              <button
                type="button"
                className="danger"
                onClick={() =>
                  runAction(async () => {
                    if (confirm(`¿Eliminar a ${contact.user.username} de tus contactos?`)) {
                      await deleteContact(contact.id);
                    }
                  })
                }
              >
                Eliminar contacto
              </button>
            </div>
          </details>
        </div>
      ))}
    </div>
  );
}
