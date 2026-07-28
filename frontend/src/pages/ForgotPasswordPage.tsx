import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { requestPasswordReset } from "../api/auth";
import { ApiError } from "../api/client";

export function ForgotPasswordPage() {
  const [backupEmail, setBackupEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(backupEmail);
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo procesar la solicitud");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>Recuperar contraseña</h1>
        <p className="auth-subtitle">Ingresa el correo de respaldo que registraste</p>

        {sent ? (
          <p className="auth-info">
            Si el correo está registrado, se enviaron instrucciones de recuperación.
          </p>
        ) : (
          <>
            <label htmlFor="backup_email">Correo de respaldo</label>
            <input
              id="backup_email"
              type="email"
              value={backupEmail}
              onChange={(e) => setBackupEmail(e.target.value)}
              autoComplete="email"
              required
            />

            {error && <p className="auth-error">{error}</p>}

            <button type="submit" disabled={submitting}>
              {submitting ? "Enviando…" : "Enviar instrucciones"}
            </button>
          </>
        )}

        <div className="auth-links">
          <Link to="/login">Volver a iniciar sesión</Link>
        </div>
      </form>
    </div>
  );
}
