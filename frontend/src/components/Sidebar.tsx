import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { ContactList } from "./ContactList";
import { ContactRequestsPanel } from "./ContactRequestsPanel";
import { SearchBar } from "./SearchBar";

interface Props {
  activeContactId: string | null;
  onSelectContact: (contactId: string) => void;
}

export function Sidebar({ activeContactId, onSelectContact }: Props) {
  const { user, logout } = useAuth();
  const { connectionStatus } = useChat();

  return (
    <aside className="sidebar">
      <header className="sidebar-header">
        <div>
          <strong>{user?.username}</strong>
          <span className={`connection-status ${connectionStatus}`}>
            {connectionStatus === "open" ? "conectado" : connectionStatus === "connecting" ? "conectando…" : "desconectado"}
          </span>
        </div>
        <button type="button" onClick={() => logout()} className="btn-link">
          Cerrar sesión
        </button>
      </header>

      <SearchBar />
      <ContactRequestsPanel />

      <div className="contacts-section">
        <h2>Contactos</h2>
        <ContactList activeContactId={activeContactId} onSelectContact={onSelectContact} />
      </div>
    </aside>
  );
}
