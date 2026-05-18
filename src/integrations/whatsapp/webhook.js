"use strict";

const crypto = require("node:crypto");

function verifyWebhookSubscription(query, expectedVerifyToken) {
  const mode = getQueryValue(query, "hub.mode");
  const verifyToken = getQueryValue(query, "hub.verify_token");
  const challenge = getQueryValue(query, "hub.challenge");

  if (!expectedVerifyToken) {
    throw new Error("WHATSAPP_VERIFY_TOKEN is required");
  }

  return {
    verified: mode === "subscribe" && verifyToken === expectedVerifyToken && Boolean(challenge),
    challenge
  };
}

function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) {
    throw new Error("WHATSAPP_APP_SECRET is required");
  }

  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  const expected = Buffer.from(signatureHeader);
  const actualDigest = crypto
    .createHmac("sha256", appSecret)
    .update(toBuffer(rawBody))
    .digest("hex");
  const actual = Buffer.from(`sha256=${actualDigest}`);

  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function extractWebhookEvents(payload) {
  const events = [];

  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const metadata = value.metadata || {};

      for (const message of value.messages || []) {
        events.push({
          kind: "message",
          field: change.field,
          businessAccountId: entry.id,
          phoneNumberId: metadata.phone_number_id,
          displayPhoneNumber: metadata.display_phone_number,
          contact: findContact(value.contacts, message.from),
          message
        });
      }

      for (const status of value.statuses || []) {
        events.push({
          kind: "status",
          field: change.field,
          businessAccountId: entry.id,
          phoneNumberId: metadata.phone_number_id,
          displayPhoneNumber: metadata.display_phone_number,
          status
        });
      }
    }
  }

  return events;
}

function getIncomingText(message) {
  if (message?.type === "text") {
    return message.text?.body || "";
  }

  if (message?.type === "button") {
    return message.button?.text || message.button?.payload || "";
  }

  if (message?.type === "interactive") {
    return (
      message.interactive?.button_reply?.title ||
      message.interactive?.button_reply?.id ||
      message.interactive?.list_reply?.title ||
      message.interactive?.list_reply?.id ||
      ""
    );
  }

  return "";
}

function findContact(contacts = [], waId) {
  return contacts.find((contact) => contact.wa_id === waId) || null;
}

function getQueryValue(query, name) {
  if (!query) {
    return undefined;
  }

  if (typeof query.get === "function") {
    return query.get(name);
  }

  return query[name];
}

function toBuffer(value) {
  if (Buffer.isBuffer(value)) {
    return value;
  }

  if (typeof value === "string") {
    return Buffer.from(value, "utf8");
  }

  return Buffer.from(JSON.stringify(value || {}), "utf8");
}

module.exports = {
  extractWebhookEvents,
  getIncomingText,
  verifyMetaSignature,
  verifyWebhookSubscription
};
