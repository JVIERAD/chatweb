import { useState } from "react";

import { ChatWindow } from "../components/ChatWindow";
import { Sidebar } from "../components/Sidebar";
import { useChat } from "../context/ChatContext";

export function ChatAppPage() {
  const { contacts, wsError, clearWsError } = useChat();
  const [activeContactId, setActiveContactId] = useState<string | null>(null);

  const activeContact = contacts.find((c) => c.id === activeContactId) ?? null;

  return (
    <div className={`chat-app ${activeContact ? "has-active-contact" : ""}`}>
      <Sidebar activeContactId={activeContactId} onSelectContact={setActiveContactId} />
      <main className="chat-main">
        {wsError && (
          <div className="ws-error-banner">
            <span>{wsError}</span>
            <button type="button" onClick={clearWsError}>
              ✕
            </button>
          </div>
        )}
        {activeContact ? (
          <ChatWindow contact={activeContact} onBack={() => setActiveContactId(null)} />
        ) : (
          <div className="chat-empty-state">
            <p>Selecciona un contacto para empezar a chatear.</p>
          </div>
        )}
      </main>
    </div>
  );
}
