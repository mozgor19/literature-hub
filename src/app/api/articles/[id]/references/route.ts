import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, must, route } from "@/lib/api"
import { libraryMatcher } from "@/lib/library-match"
import { getReferences } from "@/lib/stored-references"

export const maxDuration = 60

// GET — references of the article, stored after the first lookup. Those already in
// the library carry `article_id`; that is matched each time, because the library grows.
export const GET = route<{ id: string }>(async ({ params: { id } }) => {
  const article = must(await supabase.from("articles").select("id, source_url, citation_count_source").eq("id", id).single())
  const [list, library] = await Promise.all([
    getReferences(article),
    supabase.from("articles").select("id, title, source_url").neq("id", id),
  ])
  if (!list) throw new ApiError(422, "Referanslar için makalenin Kaynak URL alanında DOI veya arXiv bağlantısı olmalı")
  const findInLibrary = libraryMatcher(library.data ?? [])
  return NextResponse.json({
    complete: list.complete,
    references: list.references.map((ref) => ({ ...ref, article_id: findInLibrary(ref) })),
  })
})
