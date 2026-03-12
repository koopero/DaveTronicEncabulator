export type Mode = "text" | "facts" | "tools";

export type FactRow = {
	subject: string;
	fact: string;
	confidence: number;
};

export type ToolCall = {
	tool: string;
	args: Record<string, unknown>;
};

export type DemoResult = {
	mode: Mode;
	text?: string;
	facts?: FactRow[];
	tools?: ToolCall[];
};

export const SYSTEM_PROMPT =
	"You analyze the user's input. Be concise, literal, and grounded in the provided text. Do not invent facts, causes, events, or context that are not supported by the input. If something is uncertain, say so plainly.";

export function extractJson(text: string) {
	const block = text.match(/```json\s*([\s\S]*?)```/i);
	if (block) return block[1];
	return text.trim();
}

export function clamp(value: number, min: number, max: number) {
	return Math.min(Math.max(value, min), max);
}

export function splitSentences(input: string) {
	return input
		.split(/(?<=[.!?])\s+|\n+/)
		.map((part) => part.trim())
		.filter(Boolean);
}

export function summarizeInput(input: string) {
	const normalized = input.replace(/\s+/g, " ").trim();
	if (!normalized) return "No input provided.";
	const firstSentence = splitSentences(normalized)[0] ?? normalized;
	return firstSentence.length > 220 ? `${firstSentence.slice(0, 217)}...` : firstSentence;
}

export function looksDisruptive(input: string) {
	return /\b(error|issue|problem|fail(?:ed|ure)?|broken|disrupt(?:ion|ed)?|overheat(?:ing|ed)?|contradiction|anomaly|interruption)\b/i.test(
		input
	);
}

export async function requestChatCompletion({
	key,
	prompt,
}: {
	key: string;
	prompt: string;
}) {
	const response = await fetch("https://api.openai.com/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: "gpt-4o-mini",
			messages: [
				{ role: "system", content: SYSTEM_PROMPT },
				{ role: "user", content: prompt },
			],
			temperature: 0,
		}),
	});

	if (!response.ok) {
		const text = await response.text();
		throw new Error(`OpenAI error ${response.status}: ${text}`);
	}

	const data = await response.json();
	return String(data?.choices?.[0]?.message?.content ?? "");
}
