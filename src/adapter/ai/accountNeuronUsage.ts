import { startOfUtcDayIso } from "./workersAiNeuronBudget";

export async function readAccountNeuronUsage(
	accountId: string,
	token: string,
	nowIso: string,
	fetcher: typeof fetch = fetch,
): Promise<number> {
	const response = await fetcher(
		"https://api.cloudflare.com/client/v4/graphql",
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				query: `query AccountNeuronUsage($accountId: String!, $start: Time!) {
				viewer { accounts(filter: { accountTag: $accountId }) {
					aiInferenceAdaptiveGroups(limit: 10000, filter: { datetime_geq: $start }) {
						sum { totalNeurons }
					}
				} }
			}`,
				variables: { accountId, start: startOfUtcDayIso(nowIso) },
			}),
		},
	);
	if (!response.ok) throw new Error("Account usage query failed");
	const data: unknown = await response.json();
	if (
		!data ||
		typeof data !== "object" ||
		!("data" in data) ||
		("errors" in data && data.errors)
	)
		throw new Error("Invalid account usage response");
	const result = data as {
		data?: {
			viewer?: {
				accounts?: {
					aiInferenceAdaptiveGroups?: { sum?: { totalNeurons?: unknown } }[];
				}[];
			};
		};
	};
	const accounts = result.data?.viewer?.accounts;
	if (
		!Array.isArray(accounts) ||
		accounts.length !== 1 ||
		!Array.isArray(accounts[0].aiInferenceAdaptiveGroups) ||
		accounts[0].aiInferenceAdaptiveGroups.length >= 10000
	)
		throw new Error("Invalid account usage response");
	let total = 0;
	for (const group of accounts[0].aiInferenceAdaptiveGroups) {
		const value = group?.sum?.totalNeurons;
		if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
			throw new Error("Invalid account usage response");
		total += value;
		if (!Number.isFinite(total))
			throw new Error("Invalid account usage response");
	}
	return total;
}
