export interface UserPublic {
  id: string;
  username: string;
  created_at: string;
}

export interface ContactPublic {
  id: string;
  user: UserPublic;
  created_at: string;
  blocked_by_me: boolean;
  blocked_by_them: boolean;
  online: boolean;
}

export type ContactRequestStatus = "pending" | "accepted" | "rejected";

export interface ContactRequestPublic {
  id: string;
  sender: UserPublic;
  receiver: UserPublic;
  status: ContactRequestStatus;
  created_at: string;
  responded_at: string | null;
}

export interface MessagePublic {
  id: string;
  contact_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface SearchResult {
  exact_match: UserPublic | null;
  suggestions: UserPublic[];
}

export type WSIncomingEvent =
  | ({ type: "message" } & MessagePublic)
  | { type: "presence"; user_id: string; online: boolean }
  | { type: "error"; detail: string }
  | { type: "ping" };
