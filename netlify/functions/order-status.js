// Tells the buyer's page whether an order has been paid. Returns only true or false.
const { getStore } = require("@netlify/blobs");

exports.handler = async (event) => {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
  const id = String((event.queryStringParameters || {}).id || "");
  if (!/^\d{6,30}$/.test(id)) return { statusCode: 400, headers, body: JSON.stringify({ paid: false }) };
  const rec = await getStore("paid-orders").get(id, { type: "json" });
  return { statusCode: 200, headers, body: JSON.stringify({ paid: !!(rec && rec.paid) }) };
};
