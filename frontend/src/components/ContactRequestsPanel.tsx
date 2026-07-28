import { useState } from "react";

import { ApiError } from "../api/client";
import { useChat } from "../context/ChatContext";

export function ContactRequestsPanel() {
  const { receivedRequests, acceptRequest, rejectRequest } = useChat();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (receivedRequests.length === 0) return null;

  const handle = async (action: (id: string) => Promise<void>, id: string) => {
    setError(null);
    setBusyId(id);
    try {
      await action(id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo procesar la solicitud");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="requests-panel">
      <h2>Solicitudes recibidas ({receivedRequests.length})</h2>
      {error && <p className="search-status search-error">{error}</p>}
      {receivedRequests.map((req) => (
        <div key={req.id} className="request-row">
          <span className="username">{req.sender.username}</span>
          <div className="request-actions">
            <button
              type="button"
              className="btn-accept"
              disabled={busyId === req.id}
              onClick={() => handle(acceptRequest, req.id)}
            >
              Aceptar
            </button>
            <button
              type="button"
              className="btn-reject"
              disabled={busyId === req.id}
              onClick={() => handle(rejectRequest, req.id)}
            >
              Rechazar
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
