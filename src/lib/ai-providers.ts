/** The AI services a user can bring a key for. Safe to import in the browser. */
export const PROVIDER_IDS = ["gemini", "claude", "openai", "deepseek", "openrouter"] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export interface Provider {
  label: string
  /** Short remark on the price, shown next to the name. */
  price: string
  free: boolean
  keyPlaceholder: string
  keyUrl: string
  steps: string[]
  /** What the user should know before sending data there. */
  note: string
  defaultModel: string
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  gemini: {
    label: "Gemini",
    price: "Ücretsiz planı var",
    free: true,
    keyPlaceholder: "AQ.… veya AIza…",
    keyUrl: "https://aistudio.google.com/apikey",
    steps: [
      "Google hesabınızla Google AI Studio'yu açın.",
      "“Create API key” düğmesine basın; sorarsa yeni bir proje oluşturun. Kart bilgisi gerekmez.",
      "Anahtarı kopyalayıp Profilim sayfasında Gemini'yi seçerek yapıştırın.",
    ],
    note: "Ücretsiz planda Google, gönderilenleri ürünlerini geliştirmek için kullanır. " +
      "Yayımlanmamış veya gizli çalışmalarınızı göndermeyin. Günlük kullanım sınırı vardır.",
    defaultModel: "gemini-helium",
  },
  claude: {
    label: "Claude",
    price: "Ücretli",
    free: false,
    keyPlaceholder: "sk-ant-…",
    keyUrl: "https://platform.claude.com/settings/keys",
    steps: [
      "Claude Console'da hesap açın ve bakiye yükleyin.",
      "“API Keys” sayfasında “Create Key” düğmesine basın.",
      "Anahtarı kopyalayıp Profilim sayfasında Claude'u seçerek yapıştırın.",
    ],
    note: "Kullandıkça ödenir. Claude uygulaması aboneliği API kullanımını kapsamaz.",
    defaultModel: "claude-opus-5-6",
  },
  openai: {
    label: "GPT",
    price: "Ücretli",
    free: false,
    keyPlaceholder: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
    steps: [
      "OpenAI Platform'da hesap açın ve Billing bölümünden bakiye yükleyin.",
      "“API keys” sayfasında “Create new secret key” düğmesine basın.",
      "Anahtarı kopyalayıp Profilim sayfasında GPT'yi seçerek yapıştırın.",
    ],
    note: "Kullandıkça ödenir. ChatGPT aboneliği API kullanımını kapsamaz.",
    defaultModel: "gpt-6.2-sol",
  },
  deepseek: {
    label: "DeepSeek",
    price: "Ücretli, düşük fiyatlı",
    free: false,
    keyPlaceholder: "sk-…",
    keyUrl: "https://platform.deepseek.com/api_keys",
    steps: [
      "DeepSeek Platform'da hesap açın ve “Top up” bölümünden bakiye yükleyin.",
      "“API keys” sayfasında “Create new API key” düğmesine basın.",
      "Anahtarı kopyalayıp Profilim sayfasında DeepSeek'i seçerek yapıştırın.",
    ],
    note: "Kullandıkça ödenir. DeepSeek, verileri Çin'de işlediğini ve sakladığını belirtiyor.",
    defaultModel: "deepseek-flash",
  },
  openrouter: {
    label: "OpenRouter",
    price: "Ücretsiz modelleri var",
    free: true,
    keyPlaceholder: "sk-or-…",
    keyUrl: "https://openrouter.ai/keys",
    steps: [
      "OpenRouter'da hesap açın. Tek anahtarla Llama, Qwen, Mistral, GLM gibi yüzlerce modele erişirsiniz.",
      "“Keys” sayfasında “Create Key” düğmesine basın.",
      "Anahtarı kopyalayıp Profilim sayfasında OpenRouter'ı seçerek yapıştırın.",
    ],
    note: "Başlangıç ayarı ücretsiz modelleri kullanır (günde 50 istek). Yanıt kalitesi modele göre değişir ve bazı " +
      "sağlayıcılar gönderilenleri eğitimde kullanabilir; gizli çalışmalarınızı göndermeyin.",
    defaultModel: "openrouter/free",
  },
}

export const isProviderId = (value: unknown): value is ProviderId =>
  PROVIDER_IDS.includes(value as ProviderId)

/** GET /api/ai/key: never contains a key, only the last characters. */
export interface AiKeyStatus {
  active: ProviderId | null
  keys: Partial<Record<ProviderId, { hint: string; model: string }>>
}
