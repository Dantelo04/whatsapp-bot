# WhatsApp Instagram Analytics Bot

Automatically sends your latest Instagram Reel analytics to a WhatsApp group on a configurable schedule.

## What it does

- Connects to WhatsApp via QR code scan (session is saved so you only scan once)
- Every N minutes (default 30), fetches the metrics for your most recent Instagram Reel
- Sends a formatted message to a specified WhatsApp group with: plays, reach, likes, comments, shares, and saves

---

## Prerequisites

- Node.js v18+
- A **Meta Developer App** with Instagram Graph API access
- Your Instagram account must be a **Business** or **Creator** account linked to a Facebook Page
- The WhatsApp number running the bot must already be a **member** of the target group

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/<your-username>/whatsapp-bot.git
cd whatsapp-bot
npm install
```

### 2. Get your Instagram Access Token

1. Go to [developers.facebook.com](https://developers.facebook.com) and create an app (type: **Business**).
2. Add the **Instagram Graph API** product.
3. Under *Instagram Graph API → User Token Generator*, generate a **User Access Token** with these permissions:
   - `instagram_basic`
   - `instagram_manage_insights`
   - `pages_show_list`
   - `pages_read_engagement`
4. Exchange it for a **long-lived token** (valid 60 days) by calling:

```
GET https://graph.facebook.com/v19.0/oauth/access_token
  ?grant_type=fb_exchange_token
  &client_id=<APP_ID>
  &client_secret=<APP_SECRET>
  &fb_exchange_token=<SHORT_LIVED_TOKEN>
```

5. Find your **Instagram User ID**:

```
GET https://graph.instagram.com/v19.0/me?fields=id,username&access_token=<TOKEN>
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env`:

```env
INSTAGRAM_ACCESS_TOKEN=your_long_lived_token
INSTAGRAM_USER_ID=your_instagram_user_id
WHATSAPP_GROUP_NAME=Your Group Name Here
INTERVAL_MINUTES=30
```

- `WHATSAPP_GROUP_NAME` must match the group name **exactly** (case-insensitive).
- `INTERVAL_MINUTES` can be any positive integer. Values ≤ 59 use cron; larger values use `setInterval`.

### 4. Run

```bash
npm start
```

On first run, a **QR code** will appear in the terminal. Open WhatsApp on your phone → **Linked Devices** → **Link a Device** → scan the code.

The session is saved in `.wwebjs_auth/` so subsequent runs connect automatically.

---

## Message format

```
📊 Instagram Reel Analytics
🕐 Fetched at: 3/24/2026, 2:30 PM
📅 Posted: Mar 23, 2026, 8:00 PM
📝 Caption: Your reel caption here…

▶️  Plays:    12,345
👁️  Reach:    9,876
❤️  Likes:    543
💬 Comments: 21
🔁 Shares:   88
🔖 Saved:    134
```

---

## Changing the interval

Edit `INTERVAL_MINUTES` in `.env` and restart:

```bash
# Every 15 minutes
INTERVAL_MINUTES=15

# Every hour
INTERVAL_MINUTES=60
```

---

## Troubleshooting

| Problem | Solution |
|---|---|
| QR code doesn't scan | Delete `.wwebjs_auth/` and restart to re-generate QR |
| Group not found | Ensure the bot's WhatsApp number is in the group and `WHATSAPP_GROUP_NAME` matches exactly |
| Instagram API errors | Check that your token hasn't expired (60-day limit); regenerate if needed |
| No reels found | Ensure the account has at least one published Reel |

---

## License

MIT
