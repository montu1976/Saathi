"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const { createWhatsAppClient, WhatsAppApiError } = require("../src/integrations/whatsapp/client");
const {
  extractWebhookEvents,
  getIncomingText,
  verifyMetaSignature,
  verifyWebhookSubscription
} = require("../src/integrations/whatsapp/webhook");

test("verifies WhatsApp webhook subscription challenge", () => {
  const result = verifyWebhookSubscription(
    new URLSearchParams({
      "hub.mode": "subscribe",
      "hub.verify_token": "expected-token",
      "hub.challenge": "challenge-value"
    }),
    "expected-token"
  );

  assert.equal(result.verified, true);
  assert.equal(result.challenge, "challenge-value");
});

test("rejects webhook subscription with the wrong verify token", () => {
  const result = verifyWebhookSubscription(
    {
      "hub.mode": "subscribe",
      "hub.verify_token": "wrong-token",
      "hub.challenge": "challenge-value"
    },
    "expected-token"
  );

  assert.equal(result.verified, false);
});

test("validates Meta webhook signatures", () => {
  const rawBody = Buffer.from(JSON.stringify({ object: "whatsapp_business_account" }));
  const appSecret = "secret";
  const digest = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");

  assert.equal(verifyMetaSignature(rawBody, `sha256=${digest}`, appSecret), true);
  assert.equal(verifyMetaSignature(rawBody, "sha256=bad", appSecret), false);
});

test("extracts inbound message and status events", () => {
  const payload = {
    entry: [
      {
        id: "waba-id",
        changes: [
          {
            field: "messages",
            value: {
              metadata: {
                phone_number_id: "phone-number-id",
                display_phone_number: "15551234567"
              },
              contacts: [
                {
                  wa_id: "15557654321",
                  profile: { name: "Customer" }
                }
              ],
              messages: [
                {
                  from: "15557654321",
                  id: "wamid.message",
                  timestamp: "1710000000",
                  type: "text",
                  text: { body: "hello" }
                }
              ],
              statuses: [
                {
                  id: "wamid.message",
                  status: "delivered",
                  timestamp: "1710000001",
                  recipient_id: "15557654321"
                }
              ]
            }
          }
        ]
      }
    ]
  };

  const events = extractWebhookEvents(payload);

  assert.equal(events.length, 2);
  assert.equal(events[0].kind, "message");
  assert.equal(events[0].phoneNumberId, "phone-number-id");
  assert.equal(events[0].contact.profile.name, "Customer");
  assert.equal(getIncomingText(events[0].message), "hello");
  assert.equal(events[1].kind, "status");
  assert.equal(events[1].status.status, "delivered");
});

test("sends text messages through the WhatsApp Cloud API", async () => {
  const requests = [];
  const client = createWhatsAppClient({
    accessToken: "token",
    phoneNumberId: "phone-id",
    apiVersion: "v20.0",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ messages: [{ id: "wamid.sent" }] })
      };
    }
  });

  const result = await client.sendTextMessage("15557654321", "Hello from Saaathi AI");

  assert.equal(result.messages[0].id, "wamid.sent");
  assert.equal(requests[0].url, "https://graph.facebook.com/v20.0/phone-id/messages");
  assert.equal(requests[0].options.headers.Authorization, "Bearer token");
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "15557654321",
    type: "text",
    text: {
      preview_url: false,
      body: "Hello from Saaathi AI"
    }
  });
});

test("raises a typed error when the WhatsApp Cloud API rejects a request", async () => {
  const client = createWhatsAppClient({
    accessToken: "token",
    phoneNumberId: "phone-id",
    fetchImpl: async () => ({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: { message: "Invalid recipient" } })
    })
  });

  await assert.rejects(() => client.sendTextMessage("bad-number", "Hello"), {
    name: "WhatsAppApiError",
    message: "Invalid recipient",
    status: 400
  });
  assert.equal(WhatsAppApiError.name, "WhatsAppApiError");
});
