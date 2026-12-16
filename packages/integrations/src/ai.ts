/** Capa de proveedores de IA. Sin llaves configuradas funciona en modo sandbox (respuestas de ejemplo). */
export type AiImage = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };
export type AiProviderName = "anthropic" | "openai" | "sandbox";
export type AiUsage = { provider: AiProviderName; inputTokens: number; outputTokens: number };

export function aiProvider(): AiProviderName {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "sandbox";
}

export async function visionJson(prompt: string, image: AiImage): Promise<{ text: string; usage: AiUsage }> {
  const provider = aiProvider();
  if (provider === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
        max_tokens: 4000,
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
          { type: "text", text: prompt },
        ] }],
      }),
    });
    if (!r.ok) throw new Error(`IA no disponible (${r.status})`);
    const j = await r.json();
    return { text: j.content?.[0]?.text ?? "", usage: { provider, inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0 } };
  }
  if (provider === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        messages: [{ role: "user", content: [
          { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.base64}` } },
          { type: "text", text: prompt },
        ] }],
      }),
    });
    if (!r.ok) throw new Error(`IA no disponible (${r.status})`);
    const j = await r.json();
    return { text: j.choices?.[0]?.message?.content ?? "", usage: { provider, inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0 } };
  }
  const sample = [
    { category: "Entradas", name: "Plato de ejemplo 1", description: "Generado en modo sandbox", price: 95 },
    { category: "Platos fuertes", name: "Plato de ejemplo 2", description: "Configura ANTHROPIC_API_KEY u OPENAI_API_KEY", price: 180 },
  ];
  return { text: JSON.stringify(sample), usage: { provider, inputTokens: 0, outputTokens: 0 } };
}

/** Extrae el primer arreglo JSON del texto del modelo */
export function extractJsonArray(text: string): unknown[] {
  const start = text.indexOf("["), end = text.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
