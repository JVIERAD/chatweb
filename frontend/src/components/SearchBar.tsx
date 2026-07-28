import { useEffect, useState } from "react";

import { searchUsers } from "../api/users";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import type { UserPublic } from "../types";

const DEBOUNCE_MS = 350;

export function SearchBar() {
  const { token } = useAuth();
  const { sendContactRequest } = useChat();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());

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

  const handleSendRequest = async (userId: string) => {
    setError(null);
    try {
      await sendContactRequest(userId);
      setSentTo((prev) => new Set(prev).add(userId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar la solicitud");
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
          {results.map((user) => (
            <div key={user.id} className="search-result-row">
              <span className="username">{user.username}</span>
              <button
                type="button"
                disabled={sentTo.has(user.id)}
                onClick={() => handleSendRequest(user.id)}
              >
                {sentTo.has(user.id) ? "Enviada" : "Enviar solicitud"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
