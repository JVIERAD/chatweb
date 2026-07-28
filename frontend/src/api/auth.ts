import { api } from "./client";
import type { UserPublic } from "../types";

export interface RegisterPayload {
  username: string;
  password: string;
  backup_email: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export const registerUser = (payload: RegisterPayload) => api.post<UserPublic>("/auth/register", payload);

export const loginUser = (username: string, password: string) => {
  const body = new URLSearchParams({ username, password });
  return api.postForm<TokenResponse>("/auth/login", body);
};

export const fetchMe = (token: string) => api.get<UserPublic>("/auth/me", token);

export const logoutUser = (token: string) => api.post<void>("/auth/logout", undefined, token);

export const requestPasswordReset = (backup_email: string) =>
  api.post<{ detail: string }>("/auth/password-reset/request", { backup_email });

export const confirmPasswordReset = (token: string, new_password: string) =>
  api.post<{ username: string }>("/auth/password-reset/confirm", { token, new_password });
