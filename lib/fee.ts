import { PublicKey } from "@solana/web3.js";
import { FEE_BPS, USDC } from "./constants";
import { accountExists } from "./solana";
import { isSolanaAddress } from "./types";

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/** Wallet that receives Exit's fee. Fees are off unless this is set to a valid address. */
export function feeWallet(): string | null {
  const w = process.env.EXIT_FEE_WALLET?.trim();
  return w && isSolanaAddress(w) ? w : null;
}

/** The fee rate users will see. Zero when no fee wallet is configured. */
export const activeFeeBps = () => (feeWallet() ? FEE_BPS : 0);

export function usdcAccountOf(owner: string): string {
  const [ata] = PublicKey.findProgramAddressSync(
    [new PublicKey(owner).toBuffer(), TOKEN_PROGRAM.toBuffer(), new PublicKey(USDC).toBuffer()],
    ATA_PROGRAM,
  );
  return ata.toBase58();
}

let cache: { t: number; account: string | null } | null = null;

/**
 * The USDC account fees are paid into, only if it actually exists on-chain.
 * If it doesn't, sells still go through without a fee rather than failing for the user.
 */
export async function feeAccount(): Promise<string | null> {
  const owner = feeWallet();
  if (!owner) return null;
  if (cache && Date.now() - cache.t < 10 * 60_000) return cache.account;
  let ata: string;
  try {
    ata = usdcAccountOf(owner);
  } catch {
    return null;
  }
  const exists = await accountExists(ata).catch(() => false);
  cache = { t: Date.now(), account: exists ? ata : null };
  if (!exists) console.warn(`[exit] fee account ${ata} for ${owner} doesn't exist yet; selling without a fee`);
  return cache.account;
}
