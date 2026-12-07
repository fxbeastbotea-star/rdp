export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "The administrator has not configured OPENAI_API_KEY yet." });
  try {
    const body = req.body || {};
    const message = String(body.message || "").slice(0, 12000);
    const mode = String(body.mode || "general").slice(0, 30);
    const instructions = String(body.instructions || "You are AIan AI, a helpful assistant.").slice(0, 3000);
    const content = [{ type: "input_text", text: `Task mode: ${mode}\n\n${message}` }];
    if (body.attachment && typeof body.attachment.text === "string") {
      content.push({ type: "input_text", text: `Attached file: ${String(body.attachment.name || "file").slice(0,150)}\n\n${body.attachment.text.slice(0,20000)}` });
    } else if (body.attachment && typeof body.attachment.data === "string" && body.attachment.data.startsWith("data:image/")) {
      if (body.attachment.data.length > 2_500_000) return res.status(413).json({ error: "Image is too large." });
      content.push({ type: "input_image", image_url: body.attachment.data, detail: "auto" });
    }
    if (!message && content.length === 1) return res.status(400).json({ error: "Please enter a task or attach a supported file." });
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.2-astra",
        instructions,
        input: [{ role: "user", content }],
        max_output_tokens: 1800
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) return res.status(upstream.status).json({ error: data.error?.message || "OpenAI API request failed." });
    const answer = (data.output || []).flatMap(item => item.content || []).filter(part => part.type === "output_text").map(part => part.text).join("\n");
    return res.status(200).json({ answer: answer || "The model returned no text. Please try again." });
  } catch (error) {
    return res.status(500).json({ error: "Server error while contacting the AI service." });
  }
}
