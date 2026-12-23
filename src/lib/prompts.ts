/** Ready-made prompts shown as buttons above the chat inputs. */
export interface PromptTemplate { label: string; prompt: string }

export const ARTICLE_PROMPTS: PromptTemplate[] = [
  { label: "Metodolojiyi özetle", prompt: "Bu makalenin metodolojisini adım adım özetle." },
  { label: "Algoritmayı açıkla", prompt: "Makalede kullanılan algoritmayı girdi, çıktı ve temel adımlarıyla açıkla." },
  { label: "Limitasyonları listele", prompt: "Bu çalışmanın zayıf yönlerini ve limitasyonlarını listele." },
  { label: "Katkıları çıkar", prompt: "Makalenin literatüre temel katkılarını maddeler halinde yaz." },
]

export const PROJECT_PROMPTS: PromptTemplate[] = [
  { label: "Makaleleri özetle", prompt: "Projedeki makaleleri, projenin amacıyla ilişkilendirerek kısaca özetle ve karşılaştır." },
  { label: "Kod yaz", prompt: "Projedeki yöntemlerden şunun için örnek bir uygulama kodu yaz: " },
  { label: "Tasarım dokümanı", prompt: "Bu proje için bir tasarım dokümanı taslağı hazırla: amaç, kapsam, mimari, arayüzler, riskler. Konu: " },
  { label: "Test dokümanı", prompt: "Şu özellik için test senaryolarını, adımları ve beklenen sonuçları içeren bir test dokümanı yaz: " },
]
