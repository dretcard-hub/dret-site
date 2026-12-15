// QROPay webhook: QROPay calls this after a payment. We verify the HMAC-SHA256 signature with
// the Secret Key (order_id|payment_id|status|paymentAmount|currency|timestamp), check the amount,
// then mark the order as paid. The buyer's page asks order-status whether it is paid.
const { getStore, connectLambda } = require("@netlify/blobs");
const crypto = require("crypto");

const PRICE = 9;

function parseBody(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "");
  try { return JSON.parse(raw); } catch (e) { /* not JSON, try form data */ }
  return Object.fromEntries(new URLSearchParams(raw));
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function signatureOk(d, secret) {
  const signed = [d.order_id, d.payment_id, d.status, d.paymentAmount, d.currency, d.timestamp].map(v => String(v ?? "")).join("|");
  const hex = crypto.createHmac("sha256", secret).update(signed).digest("hex");
  const b64 = crypto.createHmac("sha256", secret).update(signed).digest("base64");
  const got = String(d.signature || "");
  return safeEqual(got.toLowerCase(), hex) || safeEqual(got, b64);
}

exports.handler = async (event) => {
  if (typeof connectLambda === "function") connectLambda(event);   // connect this function to Netlify storage
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "POST only" };
  const secret = process.env.QROPAY_SECRET;
  if (!secret) return { statusCode: 500, body: "not configured" };

  const d = parseBody(event);
  const sigOk = signatureOk(d, secret);
  const secretOk = !!d.secretKey && safeEqual(d.secretKey, secret);

  // diagnostic line for the logs: no secret values, only results
  console.log("WEBHOOK received fields=" + Object.keys(d).join(",") +
    " order_id=" + (d.order_id || "MISSING") +
    " status=" + (d.status || "MISSING") +
    " amount=" + (d.paymentAmount || d.amount || "MISSING") +
    " signature_ok=" + sigOk + " secret_ok=" + secretOk);

  if (!d.order_id || !(sigOk || secretOk)) return { statusCode: 401, body: "invalid" };
  if (String(d.status).toLowerCase() !== "success") return { statusCode: 200, body: "ignored" };
  if (Number(d.paymentAmount || d.amount) !== PRICE) return { statusCode: 400, body: "amount mismatch" };

  await getStore("paid-orders").setJSON(String(d.order_id), {
    paid: true,
    amount: d.paymentAmount || d.amount,
    payment_id: d.payment_id || "",
    at: new Date().toISOString(),
  });
  return { statusCode: 200, body: "ok" };
};
