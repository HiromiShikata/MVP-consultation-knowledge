import { createServer } from "node:http";

const port = Number(process.env.FAKE_EXTERNAL_PORT ?? 0);
const baseUrl = `http://127.0.0.1:${port}`;
const checkoutSessions = new Map();
const subscriptions = new Map();
const mails = [];
let sequence = 0;

const readBody = (request) =>
	new Promise((resolve, reject) => {
		const chunks = [];
		request.on("data", (chunk) => chunks.push(chunk));
		request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		request.on("error", reject);
	});

const sendJson = (response, status, value) => {
	response.writeHead(status, { "Content-Type": "application/json" });
	response.end(JSON.stringify(value));
};

const sendHtml = (response, status, html) => {
	response.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
	response.end(html);
};

const nextId = (prefix) => {
	sequence += 1;
	return `${prefix}_e2e_${sequence}`;
};

const checkoutPageHtml = (session) =>
	`<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>Fake Checkout</title></head><body>` +
	`<h1>テスト決済画面</h1><p>${session.id}</p>` +
	`<form method="post" action="/checkout/${session.id}/pay"><button type="submit">支払う</button></form>` +
	`</body></html>`;

const handleStripe = async (request, response, url, body) => {
	if (request.method === "POST" && url.pathname === "/v1/checkout/sessions") {
		const parameters = new URLSearchParams(body);
		const id = nextId("cs");
		const session = {
			id,
			status: "open",
			successUrl: parameters.get("success_url"),
			cancelUrl: parameters.get("cancel_url"),
			tenantId: parameters.get("client_reference_id"),
			customerId: `cus_e2e_${id}`,
			subscriptionId: `sub_e2e_${id}`,
			url: `${baseUrl}/checkout/${id}`,
		};
		checkoutSessions.set(id, session);
		return sendJson(response, 200, session);
	}
	const retrieveMatch = url.pathname.match(
		/^\/v1\/checkout\/sessions\/([^/]+)$/,
	);
	if (request.method === "GET" && retrieveMatch !== null) {
		const session = checkoutSessions.get(retrieveMatch[1]);
		if (session === undefined) return sendJson(response, 404, { error: {} });
		return sendJson(response, 200, session);
	}
	const subscriptionMatch = url.pathname.match(
		/^\/v1\/subscriptions\/([^/]+)$/,
	);
	if (request.method === "POST" && subscriptionMatch !== null) {
		const parameters = new URLSearchParams(body);
		const subscription = {
			id: subscriptionMatch[1],
			status: "active",
			cancel_at_period_end: parameters.get("cancel_at_period_end") === "true",
		};
		subscriptions.set(subscription.id, subscription);
		return sendJson(response, 200, subscription);
	}
	if (request.method === "DELETE" && subscriptionMatch !== null) {
		const subscription = {
			id: subscriptionMatch[1],
			status: "canceled",
			cancel_at_period_end: false,
		};
		subscriptions.set(subscription.id, subscription);
		return sendJson(response, 200, subscription);
	}
	if (
		request.method === "POST" &&
		url.pathname === "/v1/billing_portal/sessions"
	) {
		const id = nextId("bps");
		return sendJson(response, 200, { id, url: `${baseUrl}/portal/${id}` });
	}
	return sendJson(response, 404, {
		error: { message: "unknown fake Stripe path" },
	});
};

const handleCheckoutPage = async (request, response, url) => {
	const pageMatch = url.pathname.match(/^\/checkout\/([^/]+)$/);
	if (request.method === "GET" && pageMatch !== null) {
		const session = checkoutSessions.get(pageMatch[1]);
		if (session === undefined) return sendJson(response, 404, {});
		return sendHtml(response, 200, checkoutPageHtml(session));
	}
	const payMatch = url.pathname.match(/^\/checkout\/([^/]+)\/pay$/);
	if (request.method === "POST" && payMatch !== null) {
		const session = checkoutSessions.get(payMatch[1]);
		if (session === undefined) return sendJson(response, 404, {});
		session.status = "complete";
		response.writeHead(303, { Location: session.successUrl });
		return response.end();
	}
	return sendJson(response, 404, {});
};

const handleSes = async (request, response, url, body) => {
	if (
		request.method === "POST" &&
		url.pathname === "/v2/email/outbound-emails"
	) {
		const json = JSON.parse(body);
		mails.push({
			to: json.Destination.ToAddresses[0],
			subject: json.Content.Simple.Subject.Data,
			text: json.Content.Simple.Body.Text.Data,
		});
		return sendJson(response, 200, { MessageId: nextId("ses") });
	}
	if (request.method === "GET" && url.pathname === "/__mails") {
		return sendJson(response, 200, mails);
	}
	if (request.method === "DELETE" && url.pathname === "/__mails") {
		mails.length = 0;
		return sendJson(response, 200, { cleared: true });
	}
	return sendJson(response, 404, {});
};

const server = createServer(async (request, response) => {
	try {
		const url = new URL(request.url ?? "/", baseUrl);
		const body = await readBody(request);
		if (url.pathname.startsWith("/v1/")) {
			return await handleStripe(request, response, url, body);
		}
		if (url.pathname.startsWith("/v2/") || url.pathname === "/__mails") {
			return await handleSes(request, response, url, body);
		}
		if (url.pathname.startsWith("/checkout/")) {
			return await handleCheckoutPage(request, response, url);
		}
		return sendJson(response, 404, {});
	} catch (error) {
		return sendJson(response, 500, { message: String(error) });
	}
});

server.listen(port, "127.0.0.1", () => {
	process.stdout.write(`fake external listening on ${baseUrl}\n`);
});
