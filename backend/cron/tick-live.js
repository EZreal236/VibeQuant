// Cron handler: auto-advances the live paper-trading account so the track
// record keeps growing even without page visits. Registered via cron.json.
const { tick } = require("../lib/live");

exports.handler = async function () {
  const res = await tick();
  console.log(`[cron tick-live] booked ${res.booked} trade(s)`);
};
