import {
	clamp,
	extractJson,
	looksDisruptive,
	splitSentences,
	summarizeInput,
	type DemoResult,
	type ToolCall,
	type ToolCall as NormalizedToolCall,
} from "./shared";

export async function runToolCalls({
	key,
	subject,
	input,
}: {
	key?: string;
	subject: string;
	input: string;
}): Promise<DemoResult> {
	if (!key) {
		return buildMock(subject, input);
	}

	return {
		mode: "tools",
		tools: await requestToolCalls({ key, subject, input }),
	};
}

async function requestToolCalls({
	key,
	subject,
	input,
}: {
	key: string;
	subject: string;
	input: string;
}): Promise<NormalizedToolCall[]> {
	const response = await fetch("https://api.openai.com/v1/chat/completions", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: "gpt-4o-mini",
			messages: [
				{
					role: "system",
					content:
						"You analyze the user's input. Use tools only for supported observations. Do not invent facts or disruptions.",
				},
				{
					role: "user",
					content: `Subject: ${subject}\nInput: ${input}\nUse report_fact for explicit observations or directly supported inferences. Use flag_disruption only when the input indicates a problem, contradiction, interruption, or anomaly. Return all relevant tool calls, and prefer multiple calls when the input contains multiple distinct supported observations.`,
				},
			],
			tools: TOOL_DEFINITIONS,
			tool_choice: "auto",
			parallel_tool_calls: true,
			temperature: 0,
		}),
	});

	if (!response.ok) {
		const text = await response.text();
		throw new Error(`OpenAI error ${response.status}: ${text}`);
	}

	const data = await response.json();
	const message = data?.choices?.[0]?.message;
	const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];

	if (toolCalls.length > 0) {
		const normalized = toolCalls
			.map((toolCall) => ({
				tool: String(toolCall?.function?.name ?? "report_fact"),
				args: parseToolArguments(toolCall?.function?.arguments),
			}))
			.map((item) => ({
				tool: item.tool === "flag_disruption" ? "flag_disruption" : "report_fact",
				args: normalizeToolArgs(item.tool, item.args, subject, input),
			}))
			.filter((item) => isUsefulToolCall(item));

		if (normalized.length > 0) {
			return dedupeToolCalls(normalized);
		}
	}

	const content = String(message?.content ?? "");
	if (content) {
		const normalized = parseJsonToolCalls(content, subject, input);
		if (normalized.length > 0) {
			return dedupeToolCalls(normalized);
		}
	}

	return buildMock(subject, input).tools ?? [];
}

function parseJsonToolCalls(content: string, subject: string, input: string) {
	const raw = extractJson(content);
	try {
		const parsed = JSON.parse(raw);
		const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.calls) ? parsed.calls : [];
		return arr
			.map((item) => ({
				tool: String(item.tool ?? item.name ?? "report_fact"),
				args: typeof item.args === "object" && item.args ? item.args : item.payload ?? {},
			}))
			.map((item) => ({
				tool: item.tool === "flag_disruption" ? "flag_disruption" : "report_fact",
				args: normalizeToolArgs(item.tool, item.args, subject, input),
			}))
			.filter((item) => isUsefulToolCall(item));
	} catch (err) {
		console.warn("Failed to parse JSON tool calls", err);
		return [];
	}
}

function parseToolArguments(value: unknown): Record<string, unknown> {
	if (typeof value !== "string") {
		return {};
	}

	try {
		const parsed = JSON.parse(value);
		return typeof parsed === "object" && parsed ? parsed : {};
	} catch (err) {
		console.warn("Failed to parse tool arguments", err);
		return {};
	}
}

function normalizeToolArgs(
	tool: string,
	args: Record<string, unknown>,
	subject: string,
	input: string
) {
	const primaryFact = splitSentences(input)[0] ?? summarizeInput(input);

	if (tool === "flag_disruption") {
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

function dedupeToolCalls(calls: ToolCall[]) {
	const seen = new Set<string>();
	return calls.filter((call) => {
		const key = `${call.tool}:${JSON.stringify(call.args)}`;
		if (seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
}

function buildMock(subject: string, input: string): DemoResult {
	const facts = splitSentences(input);
	const tools: ToolCall[] = (facts.length ? facts : [input.trim()]).slice(0, 3).map((fact) => ({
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

	return {
		mode: "tools",
		tools,
	};
}

const TOOL_DEFINITIONS = [
	{
		type: "function",
		function: {
			name: "report_fact",
			description:
				"Record an explicit fact or directly supported inference from the user's input.",
			parameters: {
				type: "object",
				properties: {
					subject: { type: "string" },
					fact: { type: "string" },
					confidence: { type: "number", minimum: 0, maximum: 1 },
				},
				required: ["subject", "fact", "confidence"],
				additionalProperties: false,
			},
		},
	},
	{
		type: "function",
		function: {
			name: "flag_disruption",
			description:
				"Record a problem, contradiction, interruption, anomaly, or failure explicitly indicated by the user's input.",
			parameters: {
				type: "object",
				properties: {
					subject: { type: "string" },
					reason: { type: "string" },
				},
				required: ["subject", "reason"],
				additionalProperties: false,
			},
		},
	},
] as const;
