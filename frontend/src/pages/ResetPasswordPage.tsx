import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { confirmPasswordReset } from "../api/auth";
import { ApiError } from "../api/client";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [resetUsername, setResetUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }

    setSubmitting(true);
    try {
      const { username } = await confirmPasswordReset(token, newPassword);
      setResetUsername(username);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "El enlace no es válido o ya expiró");
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Enlace inválido</h1>
          <p className="auth-error">Falta el código de recuperación en el enlace.</p>
          <div className="auth-links">
            <Link to="/forgot-password">Solicitar uno nuevo</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>Nueva contraseña</h1>

        {resetUsername ? (
          <>
            <p className="auth-info">
              Tu contraseña se actualizó correctamente. Tu username es <strong>{resetUsername}</strong>,
              ya puedes iniciar sesión con él.
            </p>
            <div className="auth-links">
              <Link to="/login">Iniciar sesión</Link>
            </div>
          </>
        ) : (
          <>
            <label htmlFor="new_password">Nueva contraseña</label>
            <input
              id="new_password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />

            {error && <p className="auth-error">{error}</p>}

            <button type="submit" disabled={submitting}>
              {submitting ? "Guardando…" : "Guardar contraseña"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
