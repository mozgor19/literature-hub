import { NextResponse } from "next/server"
import { ApiError, jsonBody, route, text } from "@/lib/api"
import { askText, userAiClient } from "@/lib/ai"

export const maxDuration = 60

// POST { prompt } — returns a clearer version; the user picks which one to send.
export const POST = route(async ({ request, userId }) => {
  const prompt = text((await jsonBody(request)).prompt, 8000)
  if (!prompt) throw new ApiError(400, "Önce bir istem yazın")
  const improved = await askText(await userAiClient(userId), {
    effort: "low",
    system:
      "Kullanıcının bir yapay zeka asistanına göndermek üzere yazdığı istemi iyileştir. Amacı ve dili koru; " +
      "belirsizlikleri gider, beklenen çıktı biçimini netleştir, kullanıcının vermediği bilgiyi uydurma. " +
      "İstemi yanıtlama. Yalnızca iyileştirilmiş istemi yaz, açıklama ekleme.",
    messages: [{ role: "user", content: `<istem>\n${prompt}\n</istem>` }],
  })
  return NextResponse.json({ improved })
})
