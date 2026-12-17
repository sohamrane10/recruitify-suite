import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import OpenAI from "openai";
import { BRAND_NAME, SYSTEM_PROMPT } from "./config/systemPrompt.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const GROQ_MODEL = (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim();
const GROQ_API_KEY = (process.env.GROQ_API_KEY || "").trim();
const BRAND = (process.env.BRAND_NAME || BRAND_NAME || "Recruitify").trim() || "Recruitify";

const allowedOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS || "http://localhost:3000,http://localhost:5000,http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean)
);

const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_CONTENT = 4000;

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "data:"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.trim().replace(/\/+$/, "");
      return callback(null, allowedOrigins.has(normalized));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    maxAge: 600,
  })
);

app.use(express.json({ limit: "64kb" }));

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: "Too many messages in a short time. Please wait a moment and try again.",
      code: "RATE_LIMITED",
    });
  },
});

let groqClient = null;

function getGroqClient() {
  if (!GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new OpenAI({
      apiKey: GROQ_API_KEY,
      baseURL: "https://api.groq.com/openai/v1",
      timeout: 30000,
      maxRetries: 0,
    });
  }
  return groqClient;
}

/**
 * Validate and sanitize conversation history:
 * - keep only user/assistant entries with non-empty string content
 * - trim and truncate each entry
 * - keep strictly the latest 20 valid messages
 */
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        (entry.role === "user" || entry.role === "assistant") &&
        typeof entry.content === "string" &&
        entry.content.trim().length > 0
    )
    .map((entry) => ({
      role: entry.role,
      content: entry.content.trim().slice(0, MAX_HISTORY_CONTENT),
    }))
    .slice(-MAX_HISTORY_MESSAGES);
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", model: GROQ_MODEL });
});

app.use(
  express.static(path.join(__dirname, "public"), {
    extensions: ["html"],
    maxAge: process.env.NODE_ENV === "production" ? "1h" : 0,
  })
);

app.post("/chat", chatLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { message, history } = body;

  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required and must be a non-empty string.", code: "INVALID_MESSAGE" });
  }
  const userMessage = message.trim();
  if (userMessage.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Message is too long. Keep it under ${MAX_MESSAGE_LENGTH} characters.`,
      code: "MESSAGE_TOO_LONG",
    });
  }
  if (history !== undefined && !Array.isArray(history)) {
    return res.status(400).json({ error: "History must be an array of messages.", code: "INVALID_HISTORY" });
  }

  const safeHistory = sanitizeHistory(history);
  const client = getGroqClient();
  if (!client) {
    return res.status(503).json({
      error: "The assistant is not configured yet. Add GROQ_API_KEY to the assistant environment and restart.",
      code: "NOT_CONFIGURED",
    });
  }

  try {
    const completion = await client.chat.completions.create({
      model: GROQ_MODEL,
      temperature: 0.2,
      max_tokens: 1000,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...safeHistory,
        { role: "user", content: userMessage },
      ],
    });

    const reply = completion?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error("The model returned an empty reply.");

    return res.json({ reply, timestamp: new Date().toISOString() });
  } catch (error) {
    const status = Number(error?.status || error?.response?.status || 0);
    const name = error?.name || "";

    if (status === 429) {
      return res.status(429).json({
        error: "The assistant is receiving too many requests right now. Please wait a few seconds and try again.",
        code: "UPSTREAM_RATE_LIMIT",
      });
    }
    if (status === 401 || status === 403) {
      console.error("Groq authentication failed. Check GROQ_API_KEY.");
      return res.status(502).json({
        error: "The assistant could not authenticate with its AI provider. Please contact the site administrator.",
        code: "UPSTREAM_AUTH",
      });
    }
    if (name === "APIConnectionTimeoutError" || name === "AbortError" || /timeout|timed out/i.test(error?.message || "")) {
      return res.status(504).json({
        error: "The assistant took too long to answer. Please try again.",
        code: "UPSTREAM_TIMEOUT",
      });
    }

    console.error("Chat request failed:", error?.message || "Unknown error");
    return res.status(502).json({
      error: "The assistant could not answer right now. Please try again in a moment.",
      code: "UPSTREAM_ERROR",
    });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found.", code: "NOT_FOUND" });
});

// JSON body parsing and generic error handling.
app.use((error, _req, res, _next) => {
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must be valid JSON.", code: "INVALID_JSON" });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large.", code: "PAYLOAD_TOO_LARGE" });
  }
  console.error("Unhandled server error:", error?.message || "Unknown error");
  return res.status(500).json({ error: "The server could not complete the request.", code: "SERVER_ERROR" });
});

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMainModule) {
  app.listen(PORT, () => {
    console.log(`${BRAND} Assistant listening on http://localhost:${PORT} (model: ${GROQ_MODEL})`);
    if (!GROQ_API_KEY) console.warn("GROQ_API_KEY is not set. /chat will return 503 until it is configured.");
  });
}

export default app;
