import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";

const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,30}$/;

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [backupEmail, setBackupEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setEmailAlreadyRegistered(false);

    if (!USERNAME_PATTERN.test(username)) {
      setError("El username debe tener 3-30 caracteres: letras, números, '.' o '_'.");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }

    setSubmitting(true);
    try {
      await register({ username, password, backup_email: backupEmail });
      navigate("/login", {
        replace: true,
        state: { message: "Cuenta creada. Ahora inicia sesión." },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        // El backend distingue username duplicado de correo duplicado en el mensaje;
        // solo en el segundo caso tiene sentido ofrecer el atajo a recuperar contraseña.
        setEmailAlreadyRegistered(err.status === 409 && err.message.includes("correo"));
      } else {
        setError("No se pudo crear la cuenta");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>Crear cuenta</h1>
        <p className="auth-subtitle">Solo necesitas un username y una contraseña</p>

        <label htmlFor="username">Username</label>
        <input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          required
        />

        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          required
        />

        <label htmlFor="backup_email">Correo de respaldo</label>
        <input
          id="backup_email"
          type="email"
          value={backupEmail}
          onChange={(e) => setBackupEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <p className="auth-hint">Solo se usa para recuperar tu contraseña, nunca para iniciar sesión.</p>

        {error && <p className="auth-error">{error}</p>}
        {emailAlreadyRegistered && (
          <p className="auth-info">
            <Link to="/forgot-password">Recuperar contraseña de esa cuenta</Link>
          </p>
        )}

        <button type="submit" disabled={submitting}>
          {submitting ? "Creando…" : "Crear cuenta"}
        </button>

        <div className="auth-links">
          <Link to="/login">Ya tengo una cuenta</Link>
        </div>
      </form>
    </div>
  );
}
