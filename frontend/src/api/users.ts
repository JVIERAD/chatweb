import { api } from "./client";
import type { SearchResult } from "../types";

export const searchUsers = (query: string, token: string) =>
  api.get<SearchResult>(`/users/search?q=${encodeURIComponent(query)}`, token);
