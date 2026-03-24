require('dotenv').config();

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const cron = require('node-cron');

// ── Config ───────────────────────────────────────────────────────────────────

const {
  INSTAGRAM_ACCESS_TOKEN,
  INSTAGRAM_USER_ID,
  WHATSAPP_GROUP_NAME,
  INTERVAL_MINUTES = '30',
} = process.env;

// Validate required env vars on startup
const required = ['INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_USER_ID', 'WHATSAPP_GROUP_NAME'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`[ERROR] Missing required env variable: ${key}`);
    console.error('Copy .env.example to .env and fill in the values.');
    process.exit(1);
  }
}

const intervalMinutes = parseInt(INTERVAL_MINUTES, 10);
if (isNaN(intervalMinutes) || intervalMinutes < 1) {
  console.error('[ERROR] INTERVAL_MINUTES must be a positive integer.');
  process.exit(1);
}

console.log(`[Config] Interval: every ${intervalMinutes} minute(s)`);
console.log(`[Config] Target group: "${WHATSAPP_GROUP_NAME}"`);

// ── Instagram API ─────────────────────────────────────────────────────────────

/**
 * Fetches the most recent reel from the authenticated Instagram account.
 * Returns the media object with its ID and caption.
 */
async function getLatestReel() {
  // Step 1: get the user's media list, filtering for REELS
  const mediaRes = await axios.get(
    `https://graph.instagram.com/v19.0/${INSTAGRAM_USER_ID}/media`,
    {
      params: {
        fields: 'id,media_type,caption,timestamp',
        access_token: INSTAGRAM_ACCESS_TOKEN,
      },
    }
  );

  const items = mediaRes.data.data || [];
  // Find the first item that is a REEL
  const reel = items.find((item) => item.media_type === 'REEL');

  if (!reel) {
    throw new Error('No reels found on this account.');
  }

  return reel;
}

/**
 * Fetches insights (analytics) for a specific Instagram media ID.
 * Available reel metrics: plays, reach, likes, comments, shares, saved.
 */
async function getReelInsights(mediaId) {
  const metrics = ['plays', 'reach', 'likes', 'comments', 'shares', 'saved'];

  const insightsRes = await axios.get(
    `https://graph.instagram.com/v19.0/${mediaId}/insights`,
    {
      params: {
        metric: metrics.join(','),
        access_token: INSTAGRAM_ACCESS_TOKEN,
      },
    }
  );

  // Convert the array of metric objects into a plain key→value map
  const data = insightsRes.data.data || [];
  return data.reduce((acc, item) => {
    acc[item.name] = item.values?.[0]?.value ?? item.value ?? 0;
    return acc;
  }, {});
}

/**
 * Builds the formatted WhatsApp message string from reel data + insights.
 */
function buildMessage(reel, insights) {
  const timestamp = new Date(reel.timestamp).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const caption =
    reel.caption
      ? reel.caption.slice(0, 80) + (reel.caption.length > 80 ? '…' : '')
      : '(no caption)';

  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString() : '–');

  return [
    '📊 *Instagram Reel Analytics*',
    `🕐 Fetched at: ${new Date().toLocaleString('en-US', { timeStyle: 'short', dateStyle: 'short' })}`,
    `📅 Posted: ${timestamp}`,
    `📝 Caption: ${caption}`,
    '',
    `▶️  Plays:    ${fmt(insights.plays)}`,
    `👁️  Reach:    ${fmt(insights.reach)}`,
    `❤️  Likes:    ${fmt(insights.likes)}`,
    `💬 Comments: ${fmt(insights.comments)}`,
    `🔁 Shares:   ${fmt(insights.shares)}`,
    `🔖 Saved:    ${fmt(insights.saved)}`,
  ].join('\n');
}

/**
 * Main job: fetch the latest reel + analytics and send to WhatsApp group.
 */
async function fetchAndSend(whatsappClient) {
  console.log(`[Job] Running at ${new Date().toISOString()}`);

  try {
    // 1. Find the target WhatsApp group
    const chats = await whatsappClient.getChats();
    const group = chats.find(
      (chat) =>
        chat.isGroup &&
        chat.name.toLowerCase() === WHATSAPP_GROUP_NAME.toLowerCase()
    );

    if (!group) {
      console.error(`[Job] Group "${WHATSAPP_GROUP_NAME}" not found. Is the bot a member?`);
      return;
    }

    // 2. Fetch Instagram data
    const reel = await getLatestReel();
    console.log(`[Job] Latest reel ID: ${reel.id}`);

    const insights = await getReelInsights(reel.id);
    console.log('[Job] Insights:', insights);

    // 3. Build and send the message
    const message = buildMessage(reel, insights);
    await group.sendMessage(message);

    console.log('[Job] Message sent successfully.');
  } catch (err) {
    // Surface the Instagram API error detail if available
    const detail = err.response?.data?.error?.message || err.message;
    console.error(`[Job] Error: ${detail}`);
  }
}

// ── WhatsApp Client ───────────────────────────────────────────────────────────

const client = new Client({
  // LocalAuth persists the session to disk so you only scan QR once
  authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  },
});

// Print QR code to terminal for first-time login
client.on('qr', (qr) => {
  console.log('\n[WhatsApp] Scan the QR code below with your phone:\n');
  qrcode.generate(qr, { small: true });
});

client.on('authenticated', () => {
  console.log('[WhatsApp] Authenticated — session saved.');
});

client.on('auth_failure', (msg) => {
  console.error('[WhatsApp] Authentication failed:', msg);
});

client.on('ready', () => {
  console.log('[WhatsApp] Client is ready!\n');

  // Build a cron expression from the configured interval.
  // node-cron supports: */N * * * * (every N minutes)
  // For intervals > 59 min we fall back to setInterval.
  let scheduledJob;

  if (intervalMinutes <= 59) {
    const cronExpr = `*/${intervalMinutes} * * * *`;
    console.log(`[Scheduler] Cron: "${cronExpr}"`);

    scheduledJob = cron.schedule(cronExpr, () => fetchAndSend(client));
  } else {
    // Fallback for intervals like 60, 90, 120 min etc.
    const ms = intervalMinutes * 60 * 1000;
    console.log(`[Scheduler] setInterval every ${intervalMinutes} min`);
    scheduledJob = setInterval(() => fetchAndSend(client), ms);
  }

  // Run immediately on startup so you don't wait for the first interval
  fetchAndSend(client);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n[Shutdown] Stopping...');
    if (scheduledJob?.stop) scheduledJob.stop();
    else clearInterval(scheduledJob);
    await client.destroy();
    process.exit(0);
  });
});

client.on('disconnected', (reason) => {
  console.warn('[WhatsApp] Disconnected:', reason);
});

// ── Start ─────────────────────────────────────────────────────────────────────

console.log('[Init] Initializing WhatsApp client...');
client.initialize();
