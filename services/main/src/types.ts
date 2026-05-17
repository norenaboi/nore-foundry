// --- Types -----------------------------------------------------------------

export type App = {
  id: string;
  name: string;
  description: string;
  path: string; // local path for the app or the docker compose file
  github_url?: string;
  branch?: string;
  customHealthCheckPoint?: string;
  deployMode: 'node' | 'docker' | 'static';
  deployConfig: Settings;
};

export type Settings = {
  secret: string;
  path: string;
  branch: string;
  steps?: string[];
  auto?: boolean;
};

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
