import type { APIRoute } from "astro";

type Mode = "text" | "facts" | "tools";

type FactRow = {
	subject: string;
	fact: string;
	confidence: number;
};

type ToolCall = {
	tool: string;
	args: Record<string, unknown>;
};

const SYSTEM_PROMPT = `You analyze the user's input. Be concise, literal, and grounded in the provided text. Do not invent facts, causes, events, or context that are not supported by the input. If something is uncertain, say so plainly.`;

export const prerender = false;

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});

const isMode = (value: unknown): value is Mode =>
	value === "text" || value === "facts" || value === "tools";

export const POST: APIRoute = async ({ request }) => {
	let payload: { subject?: string; input?: string; mode?: Mode };

	try {
		payload = await request.json();
	} catch (err) {
		return json({ ok: false, message: "Invalid JSON body" }, 400);
	}

	const subject = payload.subject?.toString().trim();
	const input = payload.input?.toString().trim();
	const mode = payload.mode;

	if (!subject || !input || !isMode(mode)) {
		return json({ ok: false, message: "Subject, input, and mode are required." }, 400);
	}

	const key = import.meta.env.OPENAI_API_KEY;

	if (!key) {
		return json({ ok: true, source: "simulator", data: buildMock(mode, subject, input) });
	}

	try {
		const data = await runOpenAI({ key, subject, input, mode });
		return json({ ok: true, source: "openai", data });
	} catch (err) {
		console.error("OpenAI call failed", err);
		return json(
			{ ok: false, message: "AI request failed. Check server logs for details." },
			500
		);
	}
};

async function runOpenAI({
	key,
	subject,
	input,
	mode,
}: {
	key: string;
	subject: string;
	input: string;
	mode: Mode;
}): Promise<{ mode: Mode; text?: string; facts?: FactRow[]; tools?: ToolCall[] }> {
	const messages = [
		{ role: "system", content: SYSTEM_PROMPT },
		{ role: "user", content: buildPrompt(mode, subject, input) },
	];

	const body: Record<string, unknown> = {
		model: "gpt-4o-mini",
		messages,
		temperature: 0,
	};

	const response = await fetch("https://api.openai.com/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});

	if (!response.ok) {
		const text = await response.text();
		throw new Error(`OpenAI error ${response.status}: ${text}`);
	}

	const data = await response.json();
	const content: string = data?.choices?.[0]?.message?.content ?? "";

	return normalizeResponse(mode, content || "", subject, input);
}

function buildPrompt(mode: Mode, subject: string, input: string) {
	if (mode === "facts") {
		return `Subject: ${subject}\nInput: ${input}\nExtract only explicit claims or directly supported inferences from the input. Return ONLY JSON for an array of objects with subject, fact, confidence (0-1). Do not add speculative or decorative facts.`;
	}

	if (mode === "tools") {
		return `Subject: ${subject}\nInput: ${input}\nReturn ONLY JSON array of tool calls. Each item must include tool and args. Tools: report_fact({subject, fact, confidence:0-1}) for explicit observations or directly supported inferences, and flag_disruption({subject, reason}) only when the input indicates a problem, contradiction, interruption, or anomaly. Every report_fact call must include a non-empty fact. Every flag_disruption call must include a non-empty reason. Do not invent issues. Keep 1-4 calls.`;
	}

	return `Subject: ${subject}\nInput: ${input}\nProvide a short interpretation of what the input says about the subject. Use 1-3 sentences. Stay literal and avoid embellishment.`;
}

function normalizeResponse(mode: Mode, content: string, subject: string, input: string) {
	if (mode === "text") {
		return { mode, text: content.trim() || "No content returned." };
	}

	if (mode === "facts") {
		const facts = parseFacts(content, subject);
		return { mode, facts };
	}

	const tools = parseTools(content, subject, input);
	return { mode, tools };
}

function extractJson(text: string) {
	const block = text.match(/```json\s*([\s\S]*?)```/i);
	if (block) return block[1];
	return text.trim();
}

function parseFacts(content: string, subject: string): FactRow[] {
	const raw = extractJson(content);
	try {
		const parsed = JSON.parse(raw);
		const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.facts) ? parsed.facts : [];
		return arr
			.map((item) => ({
				subject: String(item.subject ?? subject),
				fact: String(item.fact ?? item.detail ?? ""),
				confidence: clamp(Number(item.confidence ?? 0.66), 0, 1),
			}))
			.filter((row) => row.fact);
	} catch (err) {
		console.warn("Failed to parse facts", err);
		return buildMock("facts", subject, content).facts ?? [];
	}
}

function parseTools(content: string, subject: string, input: string): ToolCall[] {
	const raw = extractJson(content);
	try {
		const parsed = JSON.parse(raw);
		const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.calls) ? parsed.calls : [];
		const normalized = arr
			.map((item) => ({
				tool: String(item.tool ?? item.name ?? "report_fact"),
				args: typeof item.args === "object" && item.args ? item.args : item.payload ?? {},
			}))
			.map((item) => ({
				tool: item.tool,
				args: normalizeToolArgs(item.tool, item.args, subject, input),
			}))
			.filter((item) => isUsefulToolCall(item));
		return normalized.length ? normalized : buildMock("tools", subject, input).tools ?? [];
	} catch (err) {
		console.warn("Failed to parse tools", err);
		return buildMock("tools", subject, input).tools ?? [];
	}
}

function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), max);
}

function buildMock(mode: Mode, subject: string, input: string) {
	const sentences = splitSentences(input);
	const cleanFacts = sentences.length ? sentences : [input.trim()];

	if (mode === "text") {
		return {
			mode,
			text: `${subject}: ${summarizeInput(input)}`,
		};
	}

	if (mode === "facts") {
		return {
			mode,
			facts: cleanFacts.slice(0, 4).map((fact) => ({
				subject,
				fact,
				confidence: 0.95,
			})),
		};
	}

	const tools: ToolCall[] = cleanFacts.slice(0, 3).map((fact) => ({
		tool: "report_fact",
		args: {
			subject,
			fact,
			confidence: 0.95,
		},
	}));

	if (looksDisruptive(input)) {
		tools.push({
			tool: "flag_disruption",
			args: {
				subject,
				reason: summarizeInput(input),
			},
		});
	}

	return { mode, tools };
}

function summarizeInput(input: string) {
	const normalized = input.replace(/\s+/g, " ").trim();
	if (!normalized) return "No input provided.";
	const firstSentence = splitSentences(normalized)[0] ?? normalized;
	return firstSentence.length > 220 ? `${firstSentence.slice(0, 217)}...` : firstSentence;
}

function splitSentences(input: string) {
	return input
		.split(/(?<=[.!?])\s+|\n+/)
		.map((part) => part.trim())
		.filter(Boolean);
}

function looksDisruptive(input: string) {
	return /\b(error|issue|problem|fail(?:ed|ure)?|broken|disrupt(?:ion|ed)?|overheat(?:ing|ed)?|contradiction|anomaly|interruption)\b/i.test(
		input
	);
}

function normalizeToolArgs(
	tool: string,
	args: Record<string, unknown>,
	subject: string,
	input: string
) {
	const primaryFact = splitSentences(input)[0] ?? summarizeInput(input);
	const normalizedTool = tool === "flag_disruption" ? "flag_disruption" : "report_fact";

	if (normalizedTool === "flag_disruption") {
		return {
			subject: String(args.subject ?? subject),
			reason: String(args.reason ?? summarizeInput(input)),
		};
	}

	return {
		subject: String(args.subject ?? subject),
		fact: String(args.fact ?? args.detail ?? primaryFact),
		confidence: clamp(Number(args.confidence ?? 0.95), 0, 1),
	};
}

function isUsefulToolCall(call: ToolCall) {
	if (call.tool === "flag_disruption") {
		return typeof call.args.reason === "string" && call.args.reason.length > 0;
	}
	return typeof call.args.fact === "string" && call.args.fact.length > 0;
}
