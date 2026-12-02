export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const WSOL = "So11111111111111111111111111111111111111112";

/** Exit's fee on sells made through Exit, in basis points (50 = 0.5%). */
export const FEE_BPS = 50;

/** SOL always left in the wallet when selling SOL, so the user can still pay network fees. */
export const SOL_RESERVE_LAMPORTS = BigInt(10_000_000); // 0.01 SOL

/** Below this the network fee (and a possible USDC account) can't be paid. */
export const MIN_SOL_FOR_FEES_LAMPORTS = 2_500_000; // 0.0025 SOL
