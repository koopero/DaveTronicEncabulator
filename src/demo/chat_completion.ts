import { requestChatCompletion, summarizeInput, type DemoResult } from "./shared";

export async function runChatCompletion({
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

	const text = await requestChatCompletion({
		key,
		prompt: buildPrompt(subject, input),
	});

	return {
		mode: "text",
		text: text.trim() || "No content returned.",
	};
}

function buildPrompt(subject: string, input: string) {
	return `Subject: ${subject}\nInput: ${input}\nProvide a short interpretation of what the input says about the subject. Use 1-3 sentences. Stay literal and avoid embellishment.`;
}

function buildMock(subject: string, input: string): DemoResult {
	return {
		mode: "text",
		text: `${subject}: ${summarizeInput(input)}`,
	};
}
