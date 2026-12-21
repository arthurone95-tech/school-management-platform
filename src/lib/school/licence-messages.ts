/**
 * Licence messages shared by server guards and client banners.
 *
 * Kept in a plain module (no `server-only`) so the dashboard banner can show
 * exactly the same wording as the API refusals.
 */

export const READ_ONLY_MESSAGE =
  "This school is in read-only mode. You can view and export records, but changes are temporarily unavailable. Please contact the platform owner.";

export const LEARNER_LIMIT_MESSAGE =
  "This school has reached its learner limit. Contact the platform owner to increase the plan.";

export const GRACE_PERIOD_MESSAGE =
  "This school's licence is in its grace period. Please contact the platform owner to renew before it becomes read-only.";
