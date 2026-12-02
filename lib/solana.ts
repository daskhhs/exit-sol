const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

export const WSOL = "So11111111111111111111111111111111111111112";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export type Holding = {
  mint: string;
  rawAmount: string;
  decimals: number;
  amount: number;
};

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "Solana RPC error");
  return json.result as T;
}

type ParsedAccounts = {
  value: {
    account: {
      data: {
        parsed: {
          info: {
            mint: string;
            tokenAmount: { amount: string; decimals: number };
          };
        };
      };
    };
  }[];
};

const byProgram = (owner: string, programId: string) =>
  rpc<ParsedAccounts>("getTokenAccountsByOwner", [
    owner,
    { programId },
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);

export const getSlot = () => rpc<number>("getSlot", [{ commitment: "confirmed" }]);

/** Resolve a .sol name to its owner wallet via the Bonfida SNS proxy. */
export async function resolveSol(name: string): Promise<string | null> {
  const clean = name.trim().toLowerCase().replace(/\.sol$/, "");
  if (!/^[a-z0-9-_]{1,63}$/.test(clean)) return null;
  try {
    const res = await fetch(`https://sns-sdk-proxy.bonfida.workers.dev/resolve/${clean}`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.s === "ok" && typeof json.result === "string" ? json.result : null;
  } catch {
    return null;
  }
}

/** Every fungible balance in the wallet, native SOL folded in as wSOL. */
export async function getHoldings(owner: string): Promise<Holding[]> {
  const [sol, classic, t22] = await Promise.all([
    rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]),
    byProgram(owner, TOKEN_PROGRAM),
    byProgram(owner, TOKEN_2022).catch(() => ({ value: [] }) as ParsedAccounts),
  ]);

  const map = new Map<string, Holding>();
  const add = (mint: string, raw: bigint, decimals: number) => {
    const prev = map.get(mint);
    const total = (prev ? BigInt(prev.rawAmount) : BigInt(0)) + raw;
    map.set(mint, {
      mint,
      rawAmount: total.toString(),
      decimals,
      amount: Number(total) / 10 ** decimals,
    });
  };

  for (const acc of [...classic.value, ...t22.value]) {
    const info = acc.account.data.parsed.info;
    const t = info.tokenAmount;
    if (t.amount === "0") continue;
    if (t.decimals === 0 && t.amount === "1") continue; // NFTs
    add(info.mint, BigInt(t.amount), t.decimals);
  }
  if (sol.value > 0) add(WSOL, BigInt(sol.value), 9);

  return [...map.values()];
}
