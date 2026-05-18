"use strict";

const http = require("node:http");
const { URL } = require("node:url");
const { createWhatsAppClient } = require("../src/integrations/whatsapp/client");
const {
  extractWebhookEvents,
  getIncomingText,
  verifyMetaSignature,
  verifyWebhookSubscription
} = require("../src/integrations/whatsapp/webhook");

const port = Number(process.env.PORT || 3000);

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/webhooks/whatsapp") {
    return handleWebhookVerification(url.searchParams, response);
  }

  if (request.method === "POST" && url.pathname === "/webhooks/whatsapp") {
    return handleWebhookEvent(request, response);
  }

  response.writeHead(404, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: "Not found" }));
});

function handleWebhookVerification(query, response) {
  const result = verifyWebhookSubscription(query, process.env.WHATSAPP_VERIFY_TOKEN);

  if (!result.verified) {
    response.writeHead(403, { "Content-Type": "text/plain" });
    response.end("Forbidden");
    return;
  }

  response.writeHead(200, { "Content-Type": "text/plain" });
  response.end(result.challenge);
}

async function handleWebhookEvent(request, response) {
  const rawBody = await readRequestBody(request);
  const signature = request.headers["x-hub-signature-256"];

  if (!verifyMetaSignature(rawBody, signature, process.env.WHATSAPP_APP_SECRET)) {
    response.writeHead(401, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Invalid signature" }));
    return;
  }

  const payload = JSON.parse(rawBody.toString("utf8"));
  const events = extractWebhookEvents(payload);

  for (const event of events) {
    if (event.kind !== "message") {
      continue;
    }

    const incomingText = getIncomingText(event.message);
    console.log("WhatsApp message received", {
      from: event.message.from,
      id: event.message.id,
      type: event.message.type,
      text: incomingText
    });

    if (incomingText) {
      await sendAcknowledgement(event.message.from, incomingText);
    }
  }

  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ ok: true }));
}

async function sendAcknowledgement(to, incomingText) {
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    console.log("Skipping reply because WhatsApp API credentials are not configured");
    return;
  }

  const client = createWhatsAppClient();
  await client.sendTextMessage(to, `Saaathi AI received your message: ${incomingText}`);
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

server.listen(port, () => {
  console.log(`WhatsApp webhook server listening on http://localhost:${port}`);
  console.log("Webhook endpoint: /webhooks/whatsapp");
});
