import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily("compact connected-note history", { hourUTC: 4, minuteUTC: 17 }, internal.retention.sweep, {
  limit: "full",
  cursor: null,
});
crons.daily("drop year-old saved versions", { hourUTC: 4, minuteUTC: 47 }, internal.retention.sweep, {
  limit: "daily",
  cursor: null,
});

export default crons;
