import User from "../models/User.js";
import VerificationRequest from "../models/VerificationRequest.js";
import logger from "./logger.js";

// Users approved before approveIdentityVerification started setting
// identityVerified were left locked out of selling (and still shown the
// "link school email" prompts). Unlock everyone with an approved request.
// Idempotent — after the first run the filter matches nothing.
export async function backfillIdentityVerified() {
  const userIds = await VerificationRequest.distinct("user", { status: "approved" });
  if (!userIds.length) return 0;
  const result = await User.updateMany(
    { _id: { $in: userIds }, $or: [{ identityVerified: { $ne: true } }, { googleAccount: true }, { isVerified: { $ne: true } }] },
    { $set: { identityVerified: true, isVerified: true, googleAccount: false } }
  );
  if (result.modifiedCount > 0) {
    logger.info(`[backfill] Unlocked ${result.modifiedCount} identity-approved account(s).`);
  }
  return result.modifiedCount;
}
