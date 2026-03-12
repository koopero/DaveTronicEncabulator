import { useEffect, useMemo, useState } from "react";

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

type RunResult = {
	mode: Mode;
	text?: string;
	facts?: FactRow[];
	tools?: ToolCall[];
	source: string;
};

type HistoryEntry = {
	id: string;
	subject: string;
	input: string;
	mode: Mode;
	result?: RunResult;
	error?: string;
	timestamp: string;
};

const SUBJECT_OPTIONS = ["Velvet Lasers", "Retro Tiki", "AI Holograms", "Custom"];
const MODE_OPTIONS: { value: Mode; label: string; hint: string }[] = [
	{ value: "text", label: "Text completion", hint: "Free-form riff" },
	{ value: "facts", label: "Structured facts", hint: "Subject, fact, confidence" },
	{ value: "tools", label: "Tool calls", hint: "report_fact / flag_disruption" },
];

const STORAGE_KEY = "encabulator-history";

const formatTime = (date = new Date()) =>
	date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const safeId = () =>
	typeof crypto !== "undefined" && "randomUUID" in crypto
		? crypto.randomUUID()
		: `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export default function Encabulator() {
	const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
	const [customSubject, setCustomSubject] = useState("");
	const [input, setInput] = useState("");
	const [mode, setMode] = useState<Mode>("text");
	const [history, setHistory] = useState<HistoryEntry[]>([]);
	const [running, setRunning] = useState(false);
	const [status, setStatus] = useState<{ hasKey: boolean | null; note?: string }>(
		{ hasKey: null }
	);
	const [banner, setBanner] = useState<string | null>(null);

	useEffect(() => {
		if (typeof localStorage === "undefined") return;
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as HistoryEntry[];
				setHistory(parsed);
			}
		} catch (err) {
			console.error("Failed to load history", err);
		}
	}, []);

	useEffect(() => {
		if (typeof localStorage === "undefined") return;
		localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
	}, [history]);

	useEffect(() => {
		let isMounted = true;
		fetch("/api/status")
			.then((res) => res.json())
			.then((data) => {
				if (!isMounted) return;
				setStatus({ hasKey: Boolean(data?.hasKey), note: data?.note });
				if (!data?.hasKey) {
					setBanner(
						"No OpenAI key detected. Responses will use the local neon simulator."
					);
				}
			})
			.catch(() => {
				if (!isMounted) return;
				setStatus({ hasKey: false, note: "Status unavailable" });
			});
		return () => {
			isMounted = false;
		};
	}, []);

	const resolvedSubject = useMemo(
		() => (subject === "Custom" ? customSubject.trim() : subject),
		[subject, customSubject]
	);

	const handleSubmit = async () => {
		if (!resolvedSubject) {
			setBanner("Add a subject to aim the lasers.");
			return;
		}
		if (!input.trim()) {
			setBanner("Add some input for the encabulator.");
			return;
		}
		setBanner(null);
		setRunning(true);

		const entryBase: HistoryEntry = {
			id: safeId(),
			subject: resolvedSubject,
			input: input.trim(),
			mode,
			timestamp: new Date().toISOString(),
		};

		try {
			const res = await fetch("/api/run", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ subject: resolvedSubject, input, mode }),
			});

			const data = await res.json();

			if (!res.ok || !data?.ok) {
				const errorMessage = data?.message ?? "Unexpected server response.";
				setHistory((prev) => [{ ...entryBase, error: errorMessage }, ...prev]);
				setBanner(errorMessage);
				return;
			}

			const result: RunResult = {
				mode,
				source: data?.source ?? "unknown",
				text: data?.data?.text,
				facts: data?.data?.facts,
				tools: data?.data?.tools,
			};

			setHistory((prev) => [{ ...entryBase, result }, ...prev]);
		} catch (err) {
			console.error(err);
			const message = "Transmission failed. Check console for details.";
			setHistory((prev) => [{ ...entryBase, error: message }, ...prev]);
			setBanner(message);
		} finally {
			setRunning(false);
		}
	};

	const clearHistory = () => {
		setHistory([]);
		setBanner("History cleared. Fresh neon awaits.");
	};

	return (
		<section className="encabulator">
			<header className="hero">
				<div>
					<p className="eyebrow">DaveTronic Encabulator</p>
					<h1>Sweet tiki vaporware with lasers blazing.</h1>
					<p className="lede">
						Choose your subject, feed the console, and pick an AI
						function. We’ll log the output and keep it in local storage
						for future vibes.
					</p>
				</div>
				<div className="badge-block">
					<div className={`badge ${status.hasKey ? "ok" : "warn"}`}>
						<span className="pulse" />
						{status.hasKey === null
							? "Checking key..."
							: status.hasKey
							? "OpenAI key ready"
							: "Simulator mode"}
					</div>
					<button className="ghost" onClick={clearHistory} disabled={!history.length}>
						Clear history
					</button>
				</div>
			</header>

			{banner && <div className="banner">{banner}</div>}

			<div className="panel">
				<div className="field-group">
					<label>Subject</label>
					<div className="subject-row">
						<select
							value={subject}
							onChange={(e) => setSubject(e.target.value)}
						>
							{SUBJECT_OPTIONS.map((opt) => (
								<option key={opt} value={opt}>
									{opt}
								</option>
							))}
						</select>
						{subject === "Custom" && (
							<input
								type="text"
								placeholder="Laser cats in tiki bars"
								value={customSubject}
								onChange={(e) => setCustomSubject(e.target.value)}
							/>
						)}
					</div>
				</div>

				<div className="field-group">
					<label htmlFor="input">Input</label>
					<textarea
						id="input"
						rows={5}
						placeholder="Paste raw intel, musings, or bric-a-brac..."
						value={input}
						onChange={(e) => setInput(e.target.value)}
					/>
				</div>

				<div className="modes">
					{MODE_OPTIONS.map((opt) => (
						<button
							key={opt.value}
							className={`pill ${mode === opt.value ? "active" : ""}`}
							onClick={() => setMode(opt.value)}
							type="button"
						>
							<div className="pill-title">{opt.label}</div>
							<div className="pill-hint">{opt.hint}</div>
						</button>
					))}
				</div>

				<div className="actions">
					<button className="primary" onClick={handleSubmit} disabled={running}>
						{running ? "Spinning up..." : "Run function"}
					</button>
					{running && <div className="spinner" aria-label="Loading" />}
				</div>
			</div>

			<section className="history">
				<div className="history-header">
					<h2>Output log</h2>
					<p className="muted">Auto-saved to local storage</p>
				</div>
				{history.length === 0 && <p className="muted">No transmissions yet.</p>}
				<ul>
					{history.map((entry) => (
						<li key={entry.id} className="history-card">
							<div className="history-meta">
								<div>
									<span className="chip">{entry.mode}</span>
									<strong>{entry.subject}</strong>
								</div>
								<span className="muted">{formatTime(new Date(entry.timestamp))}</span>
							</div>
							<p className="input-preview">{entry.input}</p>
							{entry.error && <p className="error">{entry.error}</p>}
							{entry.result && (
								<div className="result">
									{entry.result.text && <p>{entry.result.text}</p>}
									{entry.result.facts && (
										<table>
											<thead>
												<tr>
													<th>Subject</th>
													<th>Fact</th>
													<th>Confidence</th>
												</tr>
											</thead>
											<tbody>
												{entry.result.facts.map((fact, idx) => (
													<tr key={idx}>
														<td>{fact.subject}</td>
														<td>{fact.fact}</td>
														<td>{(fact.confidence * 100).toFixed(0)}%</td>
													</tr>
												))}
											</tbody>
										</table>
									)}
									{entry.result.tools && (
										<div className="tools">
											{entry.result.tools.map((tool, idx) => (
												<div key={idx} className="tool-row">
													<span className="chip">{tool.tool}</span>
													<code>{JSON.stringify(tool.args)}</code>
												</div>
											))}
										</div>
									)}
									<p className="muted source">Source: {entry.result.source}</p>
								</div>
							)}
						</li>
					))}
				</ul>
			</section>

			<style>{styles}</style>
		</section>
	);
}

const styles = /* css */ `
.encabulator {
	display: flex;
	flex-direction: column;
	gap: 18px;
}

.hero {
	display: flex;
	justify-content: space-between;
	gap: 16px;
	flex-wrap: wrap;
}

.eyebrow {
	text-transform: uppercase;
	letter-spacing: 0.12em;
	font-size: 12px;
	color: var(--muted);
	margin: 0 0 6px;
}

h1 {
	margin: 0 0 8px;
	font-size: clamp(28px, 3vw, 36px);
}

.lede {
	margin: 0;
	max-width: 640px;
	color: var(--muted);
	line-height: 1.6;
}

.badge-block {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 8px;
}

.badge {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 10px 14px;
	border-radius: 50px;
	border: 1px solid var(--border);
	background: var(--panel-strong);
	color: var(--text);
	font-weight: 600;
	position: relative;
}

.badge.ok {
	box-shadow: 0 0 0 1px rgba(113, 247, 213, 0.4);
}

.badge.warn {
	box-shadow: 0 0 0 1px rgba(255, 126, 226, 0.4);
}

.pulse {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	background: var(--accent);
	position: relative;
}

.badge.warn .pulse {
	background: var(--accent-2);
}

.pulse::after {
	content: "";
	position: absolute;
	left: 50%;
	top: 50%;
	width: 20px;
	height: 20px;
	border-radius: 50%;
	background: currentColor;
	opacity: 0.3;
	transform: translate(-50%, -50%);
	filter: blur(8px);
}

.ghost {
	background: transparent;
	border: 1px solid var(--border);
	color: var(--text);
	padding: 8px 12px;
	border-radius: 12px;
	cursor: pointer;
	font-weight: 600;
}

.ghost:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}

.banner {
	border: 1px solid var(--border);
	background: rgba(255, 255, 255, 0.04);
	padding: 10px 12px;
	border-radius: 12px;
	color: var(--text);
}

.panel {
	background: var(--panel-strong);
	border: 1px solid var(--border);
	border-radius: 14px;
	padding: 16px;
	display: flex;
	flex-direction: column;
	gap: 16px;
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.field-group {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

label {
	font-weight: 600;
}

.subject-row {
	display: flex;
	gap: 10px;
	flex-wrap: wrap;
}

select,
input,
textarea {
	background: rgba(255, 255, 255, 0.04);
	border: 1px solid var(--border);
	color: var(--text);
	padding: 10px 12px;
	border-radius: 12px;
	font-size: 15px;
	flex: 1;
}

textarea {
	min-height: 120px;
	font-family: "Inter", system-ui, sans-serif;
}

.modes {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
	gap: 10px;
}

.pill {
	border: 1px solid var(--border);
	background: rgba(255, 255, 255, 0.03);
	color: var(--text);
	padding: 12px;
	border-radius: 12px;
	text-align: left;
	cursor: pointer;
	transition: all 0.15s ease;
	width: 100%;
}

.pill.active {
	border-color: var(--accent);
	box-shadow: 0 10px 35px rgba(113, 247, 213, 0.15);
	background: rgba(113, 247, 213, 0.08);
}

.pill-title {
	font-weight: 700;
}

.pill-hint {
	color: var(--muted);
	font-size: 13px;
}

.actions {
	display: flex;
	align-items: center;
	gap: 12px;
}

.primary {
	background: linear-gradient(135deg, #71f7d5, #ff7ee2);
	color: #0b0f1d;
	border: none;
	padding: 12px 16px;
	border-radius: 12px;
	font-weight: 800;
	font-size: 16px;
	cursor: pointer;
	box-shadow: 0 20px 50px rgba(255, 126, 226, 0.25);
}

.primary:disabled {
	opacity: 0.7;
	cursor: not-allowed;
}

.spinner {
	width: 20px;
	height: 20px;
	border-radius: 50%;
	border: 3px solid rgba(255, 255, 255, 0.3);
	border-top-color: var(--accent);
	animation: spin 0.9s linear infinite;
}

@keyframes spin {
	to {
		transform: rotate(360deg);
	}
}

.history {
	background: rgba(255, 255, 255, 0.02);
	border: 1px solid var(--border);
	border-radius: 14px;
	padding: 14px;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.history-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	flex-wrap: wrap;
}

.muted {
	color: var(--muted);
	margin: 0;
}

ul {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.history-card {
	border: 1px solid var(--border);
	border-radius: 12px;
	padding: 12px;
	background: rgba(255, 255, 255, 0.03);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.history-meta {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 12px;
}

.chip {
	display: inline-flex;
	align-items: center;
	padding: 4px 8px;
	border-radius: 10px;
	background: rgba(113, 247, 213, 0.12);
	color: var(--accent);
	text-transform: uppercase;
	font-weight: 700;
	font-size: 11px;
	margin-right: 8px;
}

.input-preview {
	margin: 0;
	color: var(--text);
	opacity: 0.9;
}

.result {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.result table {
	width: 100%;
	border-collapse: collapse;
	font-size: 14px;
	background: rgba(0, 0, 0, 0.18);
}

.result th,
.result td {
	border: 1px solid var(--border);
	padding: 6px 8px;
	text-align: left;
}

.tools {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.tool-row {
	border: 1px dashed var(--border);
	padding: 8px;
	border-radius: 10px;
	background: rgba(255, 255, 255, 0.02);
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

code {
	background: rgba(255, 255, 255, 0.06);
	padding: 4px 6px;
	border-radius: 8px;
	color: var(--text);
	font-size: 13px;
}

.error {
	color: #ff9ac6;
	margin: 0;
}

.source {
	font-size: 12px;
	margin-top: 2px;
}

@media (max-width: 640px) {
	.actions {
		flex-direction: column;
		align-items: stretch;
	}
	.badge-block {
		align-items: flex-start;
	}
}
`;
