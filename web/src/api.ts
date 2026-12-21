export const AUTH_TOKEN_KEY = "auth-token";

export function readAuthToken() {
  try { return localStorage.getItem(AUTH_TOKEN_KEY) || ""; } catch (_) { return ""; }
}

export function saveAuthToken(t) {
  try { t ? localStorage.setItem(AUTH_TOKEN_KEY, t) : localStorage.removeItem(AUTH_TOKEN_KEY); } catch (_) {}
}
/** 给请求配置补上 Bearer 头；没有 token 时原样返回（不影响原有 cookie 鉴权） */

export function withAuth(opts) {
  const o = Object.assign({}, opts || {});
  const t = readAuthToken();
  if (t) o.headers = Object.assign({}, o.headers || {}, { Authorization: "Bearer " + t });
  return o;
}

export async function api(path: string, method = "GET", body?: any): Promise<any> {
  const opts: any = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, withAuth(opts));
  if (r.status === 401) {
    location.href = "/login.html";
    throw new Error("未登录");
  }
  return r.json();
}
