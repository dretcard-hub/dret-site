// Creates a CuroPay order on the server, so the secret key never reaches the browser.
// The key is read from the Netlify environment variable CUROPAY_KEY.

const API_URL = "https://qropay.com/api/add_order.php";
const AMOUNT = "9";                                   // every PNG costs Rs 9; the browser cannot change this
const REDIRECT_URL = "https://dretcard.com/?thanks=1"; // CuroPay adds client_txn_id and txn_id to this address
const PRODUCTS = {
  travel: "License of Travel PNG",
  flirt: "License to Flirt PNG",
  fc: "Fight Club Card PNG",
  bp: "University ID Card PNG",
  dn: "House Atreides Credential PNG",
  tva: "TVA Card PNG (front and back)",
};
const ALLOWED_ORIGINS = ["https://dretcard.com", "https://www.dretcard.com", "https://dret-site.netlify.app"];

function reply(statusCode, body, origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": allow,
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
    body: JSON.stringify(body),
  };
}

exports.handler = async (event) => {
  const origin = (event.headers && (event.headers.origin || event.headers.Origin)) || "";

  if (event.httpMethod === "OPTIONS") return reply(204, {}, origin);
  if (event.httpMethod !== "POST") return reply(405, { ok: false, msg: "Use POST." }, origin);

  const key = process.env.CUROPAY_KEY;
  if (!key) return reply(500, { ok: false, msg: "Payment is not set up yet. Please try again later." }, origin);

  let data;
  try { data = JSON.parse(event.body || "{}"); }
  catch (e) { return reply(400, { ok: false, msg: "Bad request." }, origin); }

  const purpose = PRODUCTS[data.card];
  if (!purpose) return reply(400, { ok: false, msg: "Please choose a card first." }, origin);

  const email = String(data.email || "").trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, { ok: false, msg: "Please enter a valid email address." }, origin);
  }

  // numeric order id, as in the CuroPay sample: time in milliseconds plus 3 random digits
  const orderId = String(Date.now()) + String(Math.floor(100 + Math.random() * 900));

  let res, text;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key,
        order_id: orderId,
        amount: AMOUNT,
        purpose,
        customer_email: email,
        redirect_url: REDIRECT_URL,
      }),
    });
    text = await res.text();
  } catch (e) {
    return reply(502, { ok: false, msg: "Could not reach the payment provider. Please try again." }, origin);
  }

  let r;
  try { r = JSON.parse(text); }
  catch (e) { return reply(502, { ok: false, msg: "The payment provider sent an unexpected reply." }, origin); }

  if (res.status === 200 && r.status === true && r.payment_url) {
    return reply(200, { ok: true, payment_url: r.payment_url, order_id: orderId }, origin);
  }
  // pass on CuroPay's own reason (no secrets are included)
  const reason = r.msg || ("CuroPay replied with HTTP " + res.status + " and no payment link.");
  return reply(400, { ok: false, msg: "CuroPay: " + reason }, origin);
};
