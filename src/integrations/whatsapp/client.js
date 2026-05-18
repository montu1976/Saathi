"use strict";

const DEFAULT_API_VERSION = "v20.0";
const DEFAULT_GRAPH_BASE_URL = "https://graph.facebook.com";

class WhatsAppApiError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "WhatsAppApiError";
    this.status = details.status;
    this.response = details.response;
  }
}

function createWhatsAppClient(options = {}) {
  const {
    accessToken = process.env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID,
    apiVersion = process.env.WHATSAPP_API_VERSION || DEFAULT_API_VERSION,
    graphBaseUrl = DEFAULT_GRAPH_BASE_URL,
    fetchImpl = globalThis.fetch
  } = options;

  if (!accessToken) {
    throw new Error("WHATSAPP_ACCESS_TOKEN is required");
  }

  if (!phoneNumberId) {
    throw new Error("WHATSAPP_PHONE_NUMBER_ID is required");
  }

  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required");
  }

  const baseUrl = `${graphBaseUrl.replace(/\/$/, "")}/${apiVersion}/${phoneNumberId}`;

  async function request(path, body) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    const text = await response.text();
    const parsed = text ? safeJsonParse(text) : null;

    if (!response.ok) {
      const message = parsed?.error?.message || `WhatsApp API request failed with status ${response.status}`;
      throw new WhatsAppApiError(message, {
        status: response.status,
        response: parsed || text
      });
    }

    return parsed;
  }

  return {
    sendMessage(message) {
      return request("/messages", {
        messaging_product: "whatsapp",
        ...message
      });
    },

    sendTextMessage(to, body, options = {}) {
      return request("/messages", {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: {
          preview_url: Boolean(options.previewUrl),
          body
        }
      });
    },

    sendTemplateMessage(to, templateName, languageCode, components = []) {
      return request("/messages", {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: {
            code: languageCode
          },
          components
        }
      });
    }
  };
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch (_error) {
    return null;
  }
}

module.exports = {
  DEFAULT_API_VERSION,
  WhatsAppApiError,
  createWhatsAppClient
};
