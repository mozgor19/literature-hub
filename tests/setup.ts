import { vi } from "vitest"

// Unit tests cover pure functions: no database, no session.
vi.mock("@/lib/supabase", () => ({ supabase: {} }))
vi.mock("@/auth", () => ({ auth: async () => null }))
