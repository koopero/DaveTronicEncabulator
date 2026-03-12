import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async () => {
	const hasKey = Boolean(import.meta.env.OPENAI_API_KEY);
	return new Response(
		JSON.stringify({ hasKey, note: hasKey ? "Key present" : "No key set" }),
		{
			headers: { "Content-Type": "application/json" },
		}
	);
};
