# Aviator Predictor Pro — M-PESA access gate

This project adds a server-verified M-PESA STK Push checkout in front of the uploaded predictor.
The old passcode landing screen is bypassed. The original predictor interface is retained and is
served at `/legacy.html` only after a successful payment callback.

## Access prices

| Price | Access |
|---:|---|
| KSh 50 | 5 hours |
| KSh 100 | 10 hours |
| KSh 200 | 24 hours |
| KSh 300 | 2 days |
| KSh 500 | 1 week |
| KSh 800 | Lifetime |

## Deploy

This is a Node.js + Express application. It is **not** a static-only Netlify upload and will not
work on ordinary InfinityFree PHP hosting without rewriting the backend in PHP.

1. Deploy this folder to a Node.js host that supports persistent disk storage and HTTPS.
2. Copy `.env.example` to `.env` and fill in your Safaricom Daraja credentials.
3. Set `PUBLIC_BASE_URL` to the exact public HTTPS origin, with no trailing slash.
4. Set `DARAJA_ENV=sandbox` while testing. Change to `production` only after Safaricom approves
   your Daraja app and you have production credentials.
5. In Daraja, configure the callback endpoint as:
   `https://YOUR-DOMAIN/api/mpesa/callback`
   The server sends this callback URL in each STK request.
6. Run `npm install` then `npm start`.

## Daraja values to add on the server (never in browser code)

- `DARAJA_CONSUMER_KEY`
- `DARAJA_CONSUMER_SECRET`
- `DARAJA_SHORTCODE`
- `DARAJA_PASSKEY`
- `DARAJA_TRANSACTION_TYPE` (usually `CustomerPayBillOnline` for a PayBill shortcode)
- `DARAJA_CALLBACK_SECRET` (a long random string)

For a Buy Goods Till, Safaricom may require a different transaction type and shortcode setup.
Use the transaction type and shortcode details assigned to your Daraja product. Do not guess.

## Important operational notes

- Never put the consumer secret or passkey in `public/` or frontend JavaScript.
- Keep the `data/` directory persistent. It stores payment records and access expiry.
- Use HTTPS in production because the access cookie is Secure.
- Test with Safaricom's sandbox test numbers before accepting live payments.
- Do not manually mark payments paid. The callback's successful result is what unlocks access.
- This starter stores payment records in a JSON file for a small deployment. For a busy production
  service, move records to a managed database with backups and atomic transactions.
- The original predictor's calculations/signals are retained as supplied; this payment gate does
  not make predictions accurate or guarantee betting outcomes.
