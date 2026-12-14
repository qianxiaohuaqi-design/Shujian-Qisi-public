import { apiFetch } from '@/lib/api'
export const teachingBase = '/api/v1/teaching'
export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await apiFetch(teachingBase + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : `请求失败（${res.status}）`)
  }
  return res.json()
}
