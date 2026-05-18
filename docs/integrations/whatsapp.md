# WhatsApp Business Cloud API integration

This repository includes a small WhatsApp Cloud API scaffold for Saaathi AI:

- `src/integrations/whatsapp/client.js` sends WhatsApp text and template messages.
- `src/integrations/whatsapp/webhook.js` verifies webhook setup, validates Meta signatures, and extracts message/status events.
- `examples/whatsapp-webhook-server.js` is a no-dependency Node.js webhook server you can run locally or adapt into the production backend.

## 1. Meta setup

1. Create or open a Meta developer app.
2. Add the **WhatsApp** product.
3. Connect a WhatsApp Business Account and phone number.
4. Create a long-lived access token for production.
5. Configure the webhook callback URL to:

   ```text
   https://<your-domain>/webhooks/whatsapp
   ```

6. Subscribe the webhook to the `messages` field.

## 2. Environment variables

Copy `.env.example` values into your deployment secret store:

```bash
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_API_VERSION=v20.0
```

Use a random `WHATSAPP_VERIFY_TOKEN` value and enter the same value when Meta asks for webhook verification.

## 3. Webhook routes

Your production backend should expose both routes below.

### GET `/webhooks/whatsapp`

Used by Meta to verify webhook ownership:

```js
const { verifyWebhookSubscription } = require("./src/integrations/whatsapp/webhook");

app.get("/webhooks/whatsapp", (req, res) => {
  const result = verifyWebhookSubscription(req.query, process.env.WHATSAPP_VERIFY_TOKEN);

  if (!result.verified) {
    return res.sendStatus(403);
  }

  return res.status(200).send(result.challenge);
});
```

### POST `/webhooks/whatsapp`

Used by Meta to deliver incoming messages, delivery statuses, and read receipts. Keep the raw request body so the signature can be validated:

```js
const {
  extractWebhookEvents,
  getIncomingText,
  verifyMetaSignature
} = require("./src/integrations/whatsapp/webhook");

app.post("/webhooks/whatsapp", rawBodyMiddleware, async (req, res) => {
  const isValid = verifyMetaSignature(
    req.rawBody,
    req.header("x-hub-signature-256"),
    process.env.WHATSAPP_APP_SECRET
  );

  if (!isValid) {
    return res.sendStatus(401);
  }

  const events = extractWebhookEvents(JSON.parse(req.rawBody.toString("utf8")));

  for (const event of events) {
    if (event.kind === "message") {
      const text = getIncomingText(event.message);
      // Route text into Saaathi AI's conversation pipeline here.
    }
  }

  return res.sendStatus(200);
});
```

## 4. Sending a message

```js
const { createWhatsAppClient } = require("./src/integrations/whatsapp/client");

const whatsapp = createWhatsAppClient();

await whatsapp.sendTextMessage("15551234567", "Hello from Saaathi AI");
```

Use approved template messages when initiating conversations outside WhatsApp's 24-hour customer service window:

```js
await whatsapp.sendTemplateMessage("15551234567", "appointment_reminder", "en_US", [
  {
    type: "body",
    parameters: [{ type: "text", text: "10:30 AM" }]
  }
]);
```

## 5. Run the local example

The example server does not require any external packages:

```bash
export WHATSAPP_VERIFY_TOKEN="choose-a-random-token"
export WHATSAPP_APP_SECRET="<meta-app-secret>"
export WHATSAPP_ACCESS_TOKEN="<meta-access-token>"
export WHATSAPP_PHONE_NUMBER_ID="<phone-number-id>"
npm run start:whatsapp-example
```

Expose port `3000` with a tunnel such as ngrok or Cloudflare Tunnel, then set Meta's callback URL to:

```text
https://<tunnel-host>/webhooks/whatsapp
```

## 6. Production notes

- Store access tokens and app secrets only in your secret manager.
- Validate `X-Hub-Signature-256` before parsing or processing webhook events.
- Deduplicate inbound messages by WhatsApp message ID before invoking AI workflows.
- Acknowledge webhooks quickly with HTTP `200`; push slower AI work to a queue if responses take longer than a few seconds.
- Keep template names and languages in configuration so they can be updated without code changes.
