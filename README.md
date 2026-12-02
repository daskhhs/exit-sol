# Exit

**See what your Solana bag is really worth if you sold right now.**

The chart says one number. You hit sell and get way less, because the pool can't take your size. Exit shows you that gap *before* you sell.

Paste any Solana wallet → every token, chart value vs. real exit value, biggest gaps on top. No wallet connect, no signing.

Built for [Long Tail](https://superteam.fun/earn/hackathon/long-tail), the Coingecko API × Superteam Solana hackathon. Track: Trading & Financial Markets.

## How it works

1. **Solana RPC** reads every token balance in the wallet (SPL + Token-2022, native SOL included).
2. **Coingecko onchain API** (`/onchain/networks/solana/tokens/multi`) gives price, total pool reserves and 24h volume for every token in batched, parallel calls.
3. **Jupiter** quotes a real sell of the full balance into USDC. If no route exists, Exit estimates the exit from pool reserves and marks it `est`.
4. Results stream back as NDJSON, so rows show up the moment balances and prices land, and each exit value fills in as its quote returns.

## Run it

```bash
cp .env.example .env.local   # add COINGECKO_API_KEY (and ideally SOLANA_RPC_URL)
npm install
npm run dev
```

Never commit your API key. It's only read server-side.

---

Data by [Coingecko API](https://www.coingecko.com/en/api).
