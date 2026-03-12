import type { APIRoute } from "astro";
import { runChatCompletion } from "../../demo/chat_completion";
import { runStructuredData } from "../../demo/structured_data";
import { runToolCalls } from "../../demo/tool_calls";
import type { Mode } from "../../demo/shared";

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
	} catch {
		return json({ ok: false, message: "Invalid JSON body" }, 400);
	}

	const subject = payload.subject?.toString().trim();
	const input = payload.input?.toString().trim();
	const mode = payload.mode;

	if (!subject || !input || !isMode(mode)) {
		return json({ ok: false, message: "Subject, input, and mode are required." }, 400);
	}

	const key = import.meta.env.OPENAI_API_KEY;

	try {
		const data =
			mode === "text"
				? await runChatCompletion({ key, subject, input })
				: mode === "facts"
					? await runStructuredData({ key, subject, input })
					: await runToolCalls({ key, subject, input });

		return json({ ok: true, source: key ? "openai" : "simulator", data });
	} catch (err) {
		console.error("AI request failed", err);
		return json(
			{ ok: false, message: "AI request failed. Check server logs for details." },
			500
		);
	}
};
