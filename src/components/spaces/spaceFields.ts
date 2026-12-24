import type { FormField } from "@/components/ui/form-dialog"

export const SPACE_FIELDS: FormField[] = [
  { name: "name", label: "Grup Adı", required: true, placeholder: "Örn. Zaman serisi ekibi" },
  { name: "description", label: "Açıklama (isteğe bağlı)", type: "textarea", placeholder: "Grup ne üzerinde çalışıyor?" },
  {
    name: "visibility", label: "Kimler görebilsin?", type: "select", placeholder: "Yalnızca üyeler",
    options: [{ value: "public", label: "Herkes" }],
    hint: "Herkese açık grupta herkes herkese açık makaleleri, projeleri ve grup notunu görür; yalnızca üyeler ekleme yapar. Gizli makaleler her durumda üyelere özeldir.",
  },
]
