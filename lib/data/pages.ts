import { apiFetch } from "../api/client"

type Page<T> = { items: T[]; pageInfo: { nextCursor: string | null } }

// DataSource lists are complete collections; the API caps each page at 50.
export async function allPages<T>(path: string, params: URLSearchParams) {
  const items: T[] = []
  params.set("limit", "50")
  let cursor: string | null = null
  do {
    if (cursor) params.set("cursor", cursor)
    const page: Page<T> = await apiFetch(`${path}?${params}`)
    items.push(...page.items)
    cursor = page.pageInfo?.nextCursor
  } while (cursor)
  return items
}
