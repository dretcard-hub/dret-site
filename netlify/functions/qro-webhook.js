// QROPay webhook: QROPay calls this after a payment. We check the Secret Key and the status,
// then mark the order as paid. The buyer's page asks order-status whether it is paid.
const { getStore, connectLambda } = require("@netlify/blobs");
const crypto = require("crypto");

function parseBody(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "");
  try { return JSON.parse(raw); } catch (e) { /* not JSON, try form data */ }
  return Object.fromEntries(new URLSearchParams(raw));
}

function sameSecret(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

exports.handler = async (event) => {
  if (typeof connectLambda === "function") connectLambda(event);   // connect this function to Netlify storage
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "POST only" };
  const expected = process.env.QROPAY_SECRET;
  if (!expected) return { statusCode: 500, body: "not configured" };

  const d = parseBody(event);

  // diagnostic line for the logs: field names and status only, never the secret itself
  console.log("WEBHOOK received fields=" + Object.keys(d).join(",") +
    " order_id=" + (d.order_id || "MISSING") +
    " status=" + (d.status || "MISSING") +
    " secret_matches=" + sameSecret(d.secretKey, expected) +
    " secret_present=" + (d.secretKey ? "yes" : "no"));

  if (!d.order_id || !sameSecret(d.secretKey, expected)) return { statusCode: 401, body: "invalid" };
  if (String(d.status).toLowerCase() !== "success") return { statusCode: 200, body: "ignored" };

  await getStore("paid-orders").setJSON(String(d.order_id), {
    paid: true,
    amount: d.amount || d.paymentAmount || "",
    at: new Date().toISOString(),
  });
  return { statusCode: 200, body: "ok" };
};
