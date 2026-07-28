import { useEffect, useState } from "react";

import { searchUsers } from "../api/users";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import type { UserPublic } from "../types";

const DEBOUNCE_MS = 350;

type ResultStatus = "none" | "contact" | "pending_sent" | "pending_received";

export function SearchBar() {
  const { token } = useAuth();
  const { contacts, sentRequests, receivedRequests, sendContactRequest } = useChat();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!token || query.trim().length === 0) {
      setResults([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await searchUsers(query.trim(), token);
        if (cancelled) return;
        const combined = data.exact_match ? [data.exact_match, ...data.suggestions] : data.suggestions;
        setResults(combined);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Error al buscar");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, token]);

  // Ya son contactos / ya hay una solicitud de por medio: se calcula con lo que
  // el ChatContext ya tiene cargado, sin pedirle nada nuevo al backend.
  const statusFor = (userId: string): ResultStatus => {
    if (contacts.some((c) => c.user.id === userId)) return "contact";
    if (sentRequests.some((r) => r.receiver.id === userId)) return "pending_sent";
    if (receivedRequests.some((r) => r.sender.id === userId)) return "pending_received";
    return "none";
  };

  const handleSendRequest = async (userId: string) => {
    setError(null);
    setSendingId(userId);
    try {
      await sendContactRequest(userId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar la solicitud");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="search-bar">
      <input
        type="search"
        placeholder="Buscar usuario por username…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {query.trim().length > 0 && (
        <div className="search-results">
          {loading && <p className="search-status">Buscando…</p>}
          {error && <p className="search-status search-error">{error}</p>}
          {!loading && !error && results.length === 0 && (
            <p className="search-status">Sin resultados para "{query}"</p>
          )}
          {results.map((user) => {
            const status = statusFor(user.id);
            return (
              <div key={user.id} className="search-result-row">
                <span className="username">{user.username}</span>
                {status === "contact" && <span className="badge">Ya son contactos</span>}
                {status === "pending_sent" && <span className="badge">Solicitud pendiente</span>}
                {status === "pending_received" && <span className="badge">Te envió una solicitud</span>}
                {status === "none" && (
                  <button
                    type="button"
                    disabled={sendingId === user.id}
                    onClick={() => handleSendRequest(user.id)}
                  >
                    {sendingId === user.id ? "Enviando…" : "Enviar solicitud"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
