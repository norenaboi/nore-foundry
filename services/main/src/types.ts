// --- Types -----------------------------------------------------------------

export type User = {
  id: string;
  username: string;
  password: string;
  role: string;
};

export type Login = {
  id: string;
  user_id: string;
  username: string;
  login_at: number;
};

export type Audit = {
  id: string;
  user_id: string;
  username: string;
  action: string;
  timestamp: number;
};
