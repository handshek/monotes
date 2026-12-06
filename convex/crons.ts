import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.hourly("erase deleted notes past their grace window", { minuteUTC: 0 }, internal.deletion.purgeDueNotes, {});

export default crons;
