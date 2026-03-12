import {
	clamp,
	extractJson,
	requestChatCompletion,
	splitSentences,
	type DemoResult,
	type FactRow,
} from "./shared";

export async function runStructuredData({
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

	const content = await requestChatCompletion({
		key,
		prompt: buildPrompt(subject, input),
	});

	return {
		mode: "facts",
		facts: parseFacts(content, subject, input),
	};
}

function buildPrompt(subject: string, input: string) {
	return `Subject: ${subject}\nInput: ${input}\nExtract only explicit claims or directly supported inferences from the input. Return ONLY JSON for an array of objects with subject, fact, confidence (0-1). Do not add speculative or decorative facts.`;
}

function parseFacts(content: string, subject: string, input: string): FactRow[] {
	const raw = extractJson(content);
	try {
		const parsed = JSON.parse(raw);
		const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.facts) ? parsed.facts : [];
		const facts = arr
			.map((item) => ({
				subject: String(item.subject ?? subject),
				fact: String(item.fact ?? item.detail ?? ""),
				confidence: clamp(Number(item.confidence ?? 0.66), 0, 1),
			}))
			.filter((row) => row.fact);
		return facts.length ? facts : (buildMock(subject, input).facts ?? []);
	} catch (err) {
		console.warn("Failed to parse facts", err);
		return buildMock(subject, input).facts ?? [];
	}
}

function buildMock(subject: string, input: string): DemoResult {
	const facts = splitSentences(input);
	return {
		mode: "facts",
		facts: (facts.length ? facts : [input.trim()]).slice(0, 4).map((fact) => ({
			subject,
			fact,
			confidence: 0.95,
		})),
	};
}
