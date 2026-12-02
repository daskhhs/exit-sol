# Exit

**Charts lie. Exits don't.**

The chart says your bag is worth one number. You hit sell and get way less, because the pool can't take your size. Exit shows you that gap *before* you sell, and how to sell smarter.

Paste any Solana wallet or `.sol` name → every token, chart value vs. what it would actually sell for right now. No connect needed.

Live: [exit-sol.vercel.app](https://exit-sol.vercel.app) · Built for [Long Tail](https://superteam.fun/earn/hackathon/long-tail) (Coingecko API × Superteam), Trading & Financial Markets track.

## What it does

- **Real exit value per token.** A live Jupiter sell quote for your whole balance, not math on a chart price.
- **Worst exits right now.** On the home screen: what $1,000 sells for on today's trending Solana tokens, live.
- **Smarter exit.** For each token: the largest size that sells under 1% slippage, and how much more you keep by splitting the sell into 4 parts.
- **What if.** Clean size / 25% / 50% / all, each quoted live.
- **Your size vs. the market.** Your bag compared with the biggest sell in the token's top pool over the last 24h.
- **Where it trades.** Top pools by liquidity.
- **One-tap sell.** Connect any Wallet Standard wallet (Phantom, Solflare, Backpack…), sell the clean size through Jupiter, sign in your wallet.
- **Share card.** Every result gets an X card with chart vs. exit.
- Every result is stamped with the Solana slot it was priced at.

## How it uses Coingecko and Solana

| | Used for |
|---|---|
| Coingecko `onchain/networks/solana/tokens/multi` | price, total pool reserves and 24h volume for every token in a wallet (batched, parallel) |
| Coingecko `onchain/networks/solana/trending_pools` | the live "worst exits right now" board |
| Coingecko `onchain/networks/solana/tokens/{mint}/pools` | where a token trades and how deep each pool is |
| Coingecko `onchain/networks/solana/pools/{pool}/trades` | biggest and typical sell size in the last 24h |
| Solana RPC | SPL + Token-2022 balances, native SOL, current slot |
| Solana Name Service | `.sol` name resolution |
| Jupiter | sell quotes at several sizes, swap transactions |
| Wallet Standard | connect + sign and send on mainnet |

Results stream back as NDJSON, so rows show up the moment balances and prices land and each exit value fills in as its quote returns.

## Run it

```bash
cp .env.example .env.local   # add COINGECKO_API_KEY and SOLANA_RPC_URL
npm install
npm run dev
```

`EXIT_MOCK=1 npm run dev` serves offline fixtures for UI work. Never set it in production.

Never commit your API key. It's only read server-side.

---

Created by [dask](https://x.com/dsamkingston). Data by [Coingecko API](https://www.coingecko.com/en/api).
