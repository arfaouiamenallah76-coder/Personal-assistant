require("dotenv").config();
const path = require("path");
const express = require("express");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.API_KEY;
const API_URL =
  process.env.API_URL || "https://api.openai.com/v1/chat/completions";
const MODEL = process.env.MODEL || "gpt-4o-mini";

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/chat", async (req, res) => {
  if (!API_KEY) {
    return res.status(500).json({
      error:
        "Missing API_KEY. Set API_KEY in your .env file and restart the server.",
    });
  }

  const messages = req.body && req.body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Request must include a messages array." });
  }

  // Basic shape validation to avoid proxying arbitrary payloads.
  const safeMessages = messages
    .filter((m) => m && typeof m.role === "string" && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content }))
    .slice(-40);

  if (safeMessages.length === 0) {
    return res.status(400).json({ error: "No valid messages provided." });
  }

  const isGeminiGenerateContent =
    /generativelanguage\.googleapis\.com/i.test(API_URL) &&
    /:generateContent/i.test(API_URL);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    let response;
    if (isGeminiGenerateContent) {
      const systemText = safeMessages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n");
      const contents = safeMessages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));

      const body = { contents };
      if (systemText) body.systemInstruction = { parts: [{ text: systemText }] };

      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-goog-api-key": API_KEY,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } else {
      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
          model: MODEL,
          messages: safeMessages,
        }),
        signal: controller.signal,
      });
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message =
        (data && data.error && (data.error.message || data.error)) ||
        data.message ||
        `API request failed with status ${response.status}.`;
      return res.status(response.status).json({
        error: String(message),
        status: response.status,
        apiUrl: API_URL,
        model: MODEL,
      });
    }

    let reply;
    if (isGeminiGenerateContent) {
      reply =
        data &&
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts
          .map((p) => (p && typeof p.text === "string" ? p.text : ""))
          .join("");
    } else {
      reply =
        data &&
        data.choices &&
        data.choices[0] &&
        data.choices[0].message &&
        data.choices[0].message.content;
    }

    if (typeof reply !== "string") {
      return res.status(502).json({
        error: "Unexpected API response format.",
        details: data,
      });
    }

    return res.json({ reply });
  } catch (err) {
    if (err && err.name === "AbortError") {
      return res.status(504).json({
        error: "The chat API took too long to respond.",
        apiUrl: API_URL,
        model: MODEL,
      });
    }
    return res.status(500).json({
      error: "Failed to reach the chat API.",
      details: err && err.message ? err.message : String(err),
      apiUrl: API_URL,
      model: MODEL,
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, model: MODEL, hasApiKey: Boolean(API_KEY) });
});

app.listen(PORT, () => {
  console.log(`Chatbot server running at http://localhost:${PORT}`);
  if (!API_KEY) {
    console.log("Warning: API_KEY is not set. Add it to .env and restart.");
  }
});
