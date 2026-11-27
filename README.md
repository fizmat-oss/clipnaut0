<p align="center"><img src="docs/banner.png" alt="Clipnaut: your AI crew for viral Shorts and TikToks" width="100%"></p>

<p align="center">
  <b>Make original AI videos from just a topic, cut long videos into viral clips, and let them post themselves to YouTube and TikTok, every day.</b><br>
  Free, open source and private: everything runs on your own PC, with free AI services.
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-connect-your-services">Connect services</a> ·
  <a href="#-how-to-use-every-feature">How to use</a> ·
  <a href="#-use-it-from-your-phone">Phone app</a> ·
  <a href="#-troubleshooting">Help</a>
</p>

---

## ✨ What Clipnaut does

| | |
|---|---|
| 🎬 **AI video studio** | Write a topic and get a finished vertical video: facts from Wikipedia, a script, a natural narrator, a picture for every scene, subtitles, music and effects. Nothing is taken from other creators. |
| ✂️ **Viral clips** | Upload a long video or paste a YouTube, Twitch or Kick link. Clipnaut listens to it, finds the strongest moments and cuts vertical clips with word-by-word subtitles. |
| 🤖 **Posts by itself** | Automations make new videos every day and post them to YouTube and TikTok at your times, on the days you pick. AI writes every title, description, tag, caption and thumbnail. |
| 🛡️ **Quality guard** | Before anything posts by itself, Clipnaut checks it: copies of earlier posts, silent or black videos, words you blocked, unchecked facts. Anything suspicious waits for you. |
| 📊 **Results that teach** | Views, likes and comments of every post, per channel, with charts. Home shows the views you won in the last 24 hours, your posting streak, your next goal and plain tips from your numbers. The AI learns from your best videos. |
| 📡 **Trend radar** | What people read about today (Wikipedia's trending pages, the news, this day in history), picked for your niche by the AI as video ideas. AI automations use them first, so your videos come out while a topic is hot. |
| 📱 **Phone app** | Open Clipnaut from anywhere through a private, locked link and add it to your home screen. A Telegram bot tells you what was posted and what needs you. |
| 🎨 **Your style** | Subtitle fonts, colors and animations, split-screen "satisfying" videos, banners, music, progress bar, pause cutting, zooms. Save it all as a *look* and reuse it. |
| 🔎 **Growth tools** | Outliers, keyword research, channel analyzer, video optimizer, title scorer, AI writer, AI thumbnails, voice cloning and an AI coach. |

**New in 1.1:** the trend radar, the *last 24 hours* card with streaks, goals and tips on Home, FFmpeg and yt-dlp checks for a first start, and a sturdier server: the API now runs in its own process, so reloading the interface can never stop the posting.

## 📸 Screenshots

<table>
<tr><td><img src="docs/screenshots/home.png" alt="Home: views won in the last 24 hours, the posting streak, tips, and the control room"></td><td><img src="docs/screenshots/studio.png" alt="AI video studio: a topic, voice, pictures, tone and subtitle style"></td></tr>
<tr><td align="center"><b>Home:</b> the last 24 hours, tips, and what runs next</td><td align="center"><b>AI video studio:</b> a topic in, a finished video out</td></tr>
<tr><td><img src="docs/screenshots/automation.png" alt="An automation that makes and posts original AI videos every day"></td><td><img src="docs/screenshots/results.png" alt="Results per channel with a views chart"></td></tr>
<tr><td align="center"><b>Automations:</b> set once, it posts every day</td><td align="center"><b>Results:</b> every channel, every video</td></tr>
<tr><td><img src="docs/screenshots/calendar.png" alt="Calendar of planned and posted videos"></td><td><img src="docs/screenshots/studio-videos.png" alt="A finished AI video with subtitles"></td></tr>
<tr><td align="center"><b>Calendar:</b> drag posts to another day</td><td align="center"><b>Finished videos</b>, ready to post</td></tr>
</table>

<p align="center"><img src="docs/screenshots/phone.png" alt="Clipnaut on a phone: home, a video, the calendar" width="90%"></p>

<sub>Screenshots use demo data: a made-up channel and sample videos made with Clipnaut.</sub>

---

## 🚀 Quick start

Clipnaut runs on your own Windows PC; your browser shows it. It was made and tested on **Windows 10/11**. The core also runs with `npm run dev` on macOS and Linux, but a few extras (Windows alerts, keeping the PC awake, the Windows voice, `start.cmd`) are Windows-only.

**1. Install the tools** (one time). Open PowerShell and run:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install Gyan.FFmpeg
winget install yt-dlp.yt-dlp
```

Then close PowerShell and open it again, so it finds them.

**2. Get Clipnaut:**

```powershell
git clone https://github.com/fizmat-oss/clipnaut0.git clipnaut
cd clipnaut
```

**3. Start it:** double-click **`start.cmd`** in the `clipnaut` folder. The first start installs everything (a minute or two), then your browser opens **http://localhost:5173**. Keep the black window open while you use Clipnaut; closing it stops Clipnaut. If you prefer a terminal: `npm install`, then `npm run dev`.

**4. Add a free AI key:** in Clipnaut open **Settings**, choose **OpenAI-compatible**, keep NVIDIA NIM, paste a free key from [build.nvidia.com](https://build.nvidia.com) (see [AI](#ai-required)) and press **Save settings**.

That is enough for the AI writer, title scorer and thumbnails. Each other feature needs one of the services below; the **Home** page shows what is missing.

**What your PC needs:** 8 GB of memory works; 16 GB is better for AI videos, because the voice model alone uses about 6 GB. About 10 GB of free disk space for videos.

---

## 🔌 Connect your services

Everything below is free (or has a free tier). Keys are pasted in **Settings** and stay on your PC (see [Your data](#-your-data-and-privacy)).

| Service | What it unlocks | Free? |
|---|---|---|
| [AI](#ai-required) (NVIDIA NIM or any OpenAI-compatible API, or Claude) | Scripts, titles, descriptions, tags, ideas, clip picking, advice | ✅ NVIDIA free credits |
| [VoiceStudio](#voicestudio-speech-and-voices) | Hearing what is said in videos, narrator voices, voice cloning | ✅ free app |
| [Pictures](#pictures) (Cloudflare Workers AI, NVIDIA, Pollinations) | Thumbnails and the pictures of AI videos | ✅ |
| [YouTube API key](#youtube-research) | Outliers, keyword research, channel analyzer, finding videos to clip | ✅ 10,000 units a day |
| [YouTube sign-in](#youtube-posting-and-analytics) | Posting to YouTube, analytics, optimizing your videos | ✅ |
| [TikTok](#tiktok) (Chrome extension or Zernio) | Posting to TikTok | ✅ |
| [Telegram bot](#telegram-bot) | News on your phone: posts, problems, morning summary | ✅ |

### AI (required)

**NVIDIA NIM (recommended, free):**
1. Sign up at [build.nvidia.com](https://build.nvidia.com) and press **Get API Key** on any model page. The key starts with `nvapi-`.
2. In **Settings → AI**, choose **OpenAI-compatible**, keep the NVIDIA NIM address, paste the key, press **Load models** and choose a model (for example `nvidia/nemotron-3.5-lightning-30b-a3b`). Save.

With an NVIDIA key, Clipnaut automatically uses NVIDIA's much bigger free model (`nemotron-3-ultra`) where quality matters most: scripts, post texts and picking clips. Your chosen model does everything else and takes over when the big one is busy.

**Other options:** any OpenAI-compatible service works the same way (OpenAI, Groq, OpenRouter, or a local model in Ollama or LM Studio): choose it, paste the key, pick a model. Or choose **Claude** and paste an Anthropic API key.

### VoiceStudio (speech and voices)

[VoiceStudio](https://github.com/debpalash/VoiceStudio) is a free desktop app that runs speech-to-text and voices on your own PC. Clipnaut uses it to hear what is said in videos (Shorts maker, Auto post) and as the narrator of AI videos.

1. Install VoiceStudio and open it. Keep it open while Clipnaut works.
2. In VoiceStudio open **Model Catalogue → speech-to-text** and download a Whisper model (*Large-v3 Turbo* is a good choice).

On a normal PC without a graphics card, a narrator voice takes about 10 to 20 times longer than the speech itself, so a 40-second AI video takes 15 to 30 minutes in total. It runs in the background. Without VoiceStudio, AI videos can use a Windows voice (fast, but robotic).

### Pictures

Clipnaut tries these in order and falls back to the next one:

1. **Cloudflare Workers AI** (best, 10,000 free "neurons" a day): sign up at [dash.cloudflare.com](https://dash.cloudflare.com), open **AI → Workers AI → Use REST API**, create a **Workers AI** token and copy your **Account ID**. Paste both in **Settings → Images**.
2. **NVIDIA**: works automatically with your `nvapi-` key.
3. **Pollinations**: free without a key (one picture every 45 seconds). An optional key from [enter.pollinations.ai](https://enter.pollinations.ai) lifts the limit.

AI videos about space can also use real photos from NASA's free archive (choose *Real NASA photos* in the studio).

### YouTube research

1. Open the [Google Cloud console](https://console.cloud.google.com), create a project, open **APIs & Services → Library** and enable **YouTube Data API v3**.
2. Open **APIs & Services → Credentials → Create credentials → API key** and copy it (it starts with `AIza`).
3. Paste it in **Settings → YouTube Data API key**.

A search costs about 100 of your 10,000 free daily units; results are kept for a day so repeats are free.

### YouTube posting and analytics

1. In the same Google Cloud project, also enable **YouTube Analytics API**.
2. Open **Google Auth Platform**: on **Branding** give the app a name (for example *Clipnaut*), on **Audience** choose **External** and press **Publish app**. (Without publishing, every account must be added as a test user and sign-ins end after 7 days.)
3. On **Clients** press **Create client → Web application** and add this **Authorized redirect URI**: `http://localhost:5173/api/youtube/callback`
4. Copy the **client ID** and **client secret** into **Settings → Posting to YouTube**, save, and press **Connect YouTube**. Google shows "Google hasn't verified this app": press **Advanced → Go to Clipnaut**. You can connect several channels.

### TikTok

**Option A: the Chrome extension (free, any number of accounts)**
1. Open `chrome://extensions` in Chrome, turn on **Developer mode** (top right), press **Load unpacked** and choose the `extension` folder inside the Clipnaut folder.
2. Sign in to TikTok in that Chrome. For each extra TikTok account, make a new Chrome profile (profile picture top right → **Add**), sign in there and load the extension there too.
3. Press the extension's icon (puzzle piece → **Clipnaut for TikTok**), write that profile's account (for example `@myaccount`), tick **Post by itself** and save.
4. In Clipnaut, write the accounts under **TikTok in my browser** in a post or automation, and tick **Let the extension press Post for me**.

At posting time, the extension opens TikTok in its own window, adds the video and caption, presses Post, closes the window and reports back. It stops (and tells you) if the wrong account is signed in, the caption can't be filled, or TikTok asks a question. Keep each Chrome profile open at posting times. When Clipnaut has a newer copy of the extension, the extension reloads itself.

**Option B: Zernio** (an API service; 2 accounts free): get an API key at [zernio.com](https://zernio.com), paste it in **Settings → TikTok** and press **Connect TikTok**. TikTok requires you to confirm each video through this route, so these posts wait for one click.

### Telegram bot

1. In Telegram, write to [@BotFather](https://t.me/BotFather), send `/newbot` and pick a name. Copy the token it gives you.
2. Paste it in **Settings → Telegram** and save.
3. Send any message to your new bot. It answers *Connected*.

From then on the bot sends you: the phone link (and the new one when it changes), every post that went out, problems that need you, and a summary every morning at 9:00. Write `/status` or `/link` to it any time.

---

## 📖 How to use every feature

### 🏠 Home: the last 24 hours and the control room
On top, once something is posted: the views you won in the last 24 hours (and how that compares with the day before), the video that won most, how many days in a row you posted, your next views goal, and tips from your own numbers, for example *"AI videos get 30× more views than clips"* or *"Posts around 18:00 do best"*. Press **Ideas like it** next to your best video: the AI video studio opens with new ideas about the same thing.

Below it, the control room: a traffic light for everything (VoiceStudio, AI, YouTube, each TikTok Chrome, disk space, FFmpeg and yt-dlp), what posts next, what each automation is doing, and a list of anything that needs you, with a link to fix it. When something breaks while Clipnaut is open, Windows shows an alert (and Telegram, if connected). Under it, **Hot today** shows the top three ideas of the trend radar for your niche: press one to make it.

### 📡 Trend radar
1. Open **Trend radar** and write your niche (for example *space facts*). The first time it uses the niche of your automation.
2. Clipnaut reads what people read about on Wikipedia right now (the most read pages of the last days, the news, and what happened on this day in history) and the AI picks what fits your niche. Each idea says why it is hot.
3. Press **Make the video** to open it in the AI video studio, or **Add to automation** to make it the next video of an automation that makes AI videos.

The ideas are made once a day. Automations that make AI videos take today's ideas first by themselves, and their own ideas when nothing about the niche is trending.

<p align="center"><img src="docs/screenshots/trends.png" alt="Trend radar: video ideas about space from what people read on Wikipedia today" width="90%"></p>

### 🎬 AI video studio
1. Write a **topic** (for example *Why it rains diamonds on Neptune*). Stuck? Press **Ideas about this** and pick one, or **Make all** of them.
2. Choose the **length**, **tone** (curious, dramatic, calm, funny, scary), **voice** (five narrator voices, your own cloned voice, or the Windows voice) and **pictures** (made by AI in one of six styles, or real NASA photos for space).
3. Set the subtitle style and effects on the right, or press a saved **look**.
4. Press **Make the video**. The script appears while the voice is made.

What happens: Clipnaut finds the Wikipedia articles about your topic, the AI writes a script from them, a fact checker rewrites anything the articles don't back, the narrator reads it, the words are timed, every scene gets a picture with a slow camera move, and subtitles, music and a whoosh at each cut go on top. The description credits Wikipedia and NASA, and posts are marked as AI-made on YouTube and with `#AIgenerated` on TikTok.

**Use my own script:** paste your own words; the AI only adds the pictures and the title.

### ✂️ Shorts maker (clips from long videos)
1. Upload a video or paste a YouTube, Twitch or Kick link (only videos you own or may reuse).
2. Pick how many clips, how long, the frame (blurred background, zoom, crop, split, gameplay + facecam, …), the language and the hook headline.
3. Optional: a **split screen** (your video on top, a "satisfying" video below), a **banner**, **effects** (cut pauses, punch-in zooms, speed, progress bar, music under the voice).
4. Press **Find the best moments**. Each clip gets a score, a title, hashtags and a reason.

**Edit a clip:** press **Edit** under it to move its start and end by half seconds, change the headline and title, or fix wrong words in the subtitles; only that clip is rendered again. **Re-do with current settings** renders every clip again with your new style, without listening to the video again.

### 🌀 Split videos, 🏷️ Banners, 🎵 Music
- **Split videos:** original "satisfying" videos made on your PC (ring escape, endless runner, pendulum wave, …) or your own uploads, for the bottom half of split-screen clips.
- **Banners:** images, GIFs, videos or text put on clips: green-screen removal, size, position, timing, slide-in, pausing the clip while it shows.
- **Music:** original tracks composed on your PC in five moods (space wonder, dark mystery, epic build, chill beat, upbeat), or your uploads. Music gets quieter by itself while someone speaks.

### 🗓️ Auto post
- **Write everything with AI:** choose a clip (or upload any video). The AI listens to it and writes the YouTube title, description, tags, TikTok caption and a thumbnail. Check it, then **Post now**, **Schedule**, or **Save for later**.
- **Automations** do the whole thing every day by themselves. Press **New automation**:
  1. **Videos:** *AI makes original videos about a niche* (the AI thinks of new topics and never repeats one; you can line up your own ideas, one per line), or clips from YouTube videos in a niche (*outliers*, *most viewed*, *biggest creators*, or *channels I choose*), or your own Shorts-maker videos.
  2. **Only videos in:** the language to use. Videos in other languages are skipped (YouTube's label, the title's alphabet, and one minute of listening).
  3. **Subtitles and look**, then **When:** every day, chosen weekdays or chosen days of the month, at up to 12 times a day. Once there are results, Clipnaut suggests your best hours.
  4. **Accounts:** YouTube channels, TikToks in your browser, and/or Zernio TikToks. Tick **Post to YouTube without asking me** and **Let the extension press Post for me** for hands-free posting.

  An automation prepares each video up to a day before its time, so you can watch or change it first. **Make clips now** makes the next one immediately, **Copy** duplicates an automation for another account. It pauses by itself if 10 clips wait for you.
- **Free videos only:** for automations that clip other people's YouTube videos, *Only videos marked free to reuse (Creative Commons)* is on by default; the original video is credited in the description.

### 📅 Calendar
Two weeks of planned and posted videos. Drag a post to another day, or press it to change its time. Dashed boxes show free times your automations will fill.

### 🏆 Results
Views, likes and comments of every video posted from Clipnaut, read every 3 hours (YouTube from its API, TikTok from each account's public page). Pick **All channels** or one channel to see its numbers, a views-over-time chart, its best videos, and averages by hour, weekday, length, kind and automation. **What should I change?** asks the AI for advice and new ideas from those numbers. It also warns you if TikTok shows a different caption than the one you wrote.

### 📈 Analytics and research tools
- **Analytics:** your YouTube channel's numbers (views, watch time, subscribers) and TikTok numbers (through Zernio).
- **Research:** topics for your channel, keywords, breakout videos and Shorts, and smaller channels that grow fast.
- **Keyword research:** how hard a search term is and related terms.
- **Outliers:** videos that got far more views than their channel usually gets.
- **Channel analyzer:** any channel's numbers and its best recent videos.
- **Optimize:** pick one of your videos and improve its title, description and tags with scores, previews and AI help; read and answer comments; save the changes to YouTube.
- **Title scorer, AI writer, Thumbnails:** score titles, write titles, descriptions, tags, scripts and ideas, and make thumbnails.
- **New chat:** a growth coach to talk to about your channel.
- **Voice cloning:** record or upload a sample of **your own** voice (or someone who gave you permission) and use it as a narrator.

### 🧰 Everyday tools
- **Search (`Ctrl` + `K`):** jump to any page, post or clip, or start an AI video about what you typed.
- **Looks:** **Save this look** stores the subtitle style, effects and video options under a name; press it anywhere to use it again.
- **Storage:** what uses space, and buttons to delete big old videos and the copies of videos already posted.
- **Settings → This PC:** keep the PC awake while Clipnaut runs, start Clipnaut with Windows, Windows alerts.
- **Settings → Safety:** words that must never be posted.

---

## 📱 Use it from your phone

Clipnaut keeps running on your PC; your phone opens it through a private link.

1. **Settings → Phone →** tick **Open Clipnaut from my phone, anywhere**. A link appears after a few seconds (with Telegram connected, the bot sends it to you too).
2. Open the link on your phone. Phones get a fast, compact version with a bottom menu.
3. **Add it to your home screen:** Android (Chrome): menu ⋮ → *Add to Home screen* / *Install app*. iPhone (Safari): Share → *Add to Home Screen*. On iPhone the app asks once for the link: paste it.

**Keep the address the same:** the free tunnel gives a new address each time the connection restarts. To keep one address (so the home-screen app keeps working), open the Serveo link shown in **Settings → Phone** once, sign in with GitHub or Google, and press **I signed in: connect again**.

**How it stays private:** only a locked door is put on the internet, never Clipnaut itself. Every request needs a 256-bit secret key: in the link the first time, then as a secure cookie. Anyone without the link sees only *Clipnaut is locked*. If the link leaks, press **New key**. Your PC and Clipnaut must stay on for the phone to reach them. (If [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) is installed, Clipnaut uses Cloudflare's tunnel instead.)

---

## 🛡️ Play it safe

- **Copyright:** only clip videos you own, may reuse (Creative Commons), or that are clearly fair use. Reposting other creators' videos can get your channel strikes. The AI video studio makes original videos instead.
- **AI labels:** AI-made videos are marked as AI on YouTube (`containsSyntheticMedia`) and get `#AIgenerated` on TikTok. Keep it that way: both platforms require it.
- **Automatic TikTok posting** uses your browser like you would. TikTok may limit or ban accounts that post automatically, especially many accounts with similar videos. Start with one account and one or two posts a day.
- **Facts:** AI videos take their facts from Wikipedia and check them, but AI can still be wrong. Watch a video before you trust it alone.
- **Voice cloning:** only your own voice, or someone who gave you permission.

## 🔐 Your data and privacy

Everything stays on your PC, in `%USERPROFILE%\.clipnaut` (keys in `settings.json`, videos, posts, results). Nothing is uploaded except what you post and what the services you connect need (for example the text sent to the AI). The browser never sees your saved keys again; only their last four characters. To keep the data somewhere else, set the `CLIPNAUT_HOME` environment variable to a folder.

---

## 🆘 Troubleshooting

| Problem | Fix |
|---|---|
| *Clipnaut is not running* | Double-click `start.cmd` and keep its window open. |
| *ffmpeg / yt-dlp is not installed* | Run `winget install Gyan.FFmpeg` and `winget install yt-dlp.yt-dlp`, then restart Clipnaut. |
| *VoiceStudio is not running* / *no speech-to-text model* | Open VoiceStudio and download a Whisper model in its Model Catalogue. |
| *API key not valid* (YouTube) | The key must start with `AIza`; a client secret (`GOCSPX-…`) goes in the client secret box instead. With a connected channel, searches still work through its sign-in. |
| *Google hasn't verified this app* | Normal for your own app: press **Advanced → Go to Clipnaut**. |
| Sign-in to YouTube stops after 7 days | Publish the app: Google Auth Platform → Audience → **Publish app**, then connect again. |
| *Missed: Clipnaut was closed at that time* | Posts go out only while Clipnaut runs. Turn on **Keep the PC awake** and **Start with Windows** in Settings. |
| *Chrome for TikTok @… is not answering* | Open that Chrome profile and check the extension's popup says *On*. |
| *Reload the extension* | Open `chrome://extensions` in that profile and press the reload arrow on Clipnaut for TikTok. |
| Pictures are slow or fail | Cloudflare's free amount for the day is used up: NVIDIA and Pollinations take over. It renews every day. |
| The PC gets very slow while making an AI video | The voice model uses about 6 GB of memory; close big apps while it works. |
| The phone link stopped working | The address changed: use the new one from Telegram or Settings → Phone, or make the address permanent (see [phone](#-use-it-from-your-phone)). |

---

## 🏗️ How it works

- **Frontend:** React + Vite (`src/`). **Backend:** Node.js (`server/api.js`). `server/main.js` runs both on `http://localhost:5173`: the API in its own process, with Vite serving the interface next to it.
- **Video:** FFmpeg for cutting, subtitles (ASS), effects, music mixing; yt-dlp for downloading links.
- **Speech:** VoiceStudio's local Whisper (word timings) and its voices. Clip picking, layouts and facecam detection are ported from [PeakCut](https://github.com/haziqahmedqasmi/PeakCut).
- **Posting:** YouTube Data API (resumable uploads), the Chrome extension (`extension/`) or Zernio for TikTok.
- **Phone:** a key-locked door (`server/remote.js`) on port 5174, published through an SSH tunnel (Serveo, localhost.run) or cloudflared; phones get the built site from `dist/`.
- **Data:** plain JSON files and folders in `%USERPROFILE%\.clipnaut`.

```text
clipnaut/
├─ server/      the backend: AI, video making, posting, automations, results, phone access (+ tests)
├─ src/         the interface (pages in src/pages)
├─ extension/   Chrome extension for TikTok
├─ public/      logo, icons, phone-app manifest
├─ docs/        README images
└─ start.cmd    starts Clipnaut on Windows
```

**Develop:** `npm run dev` starts it (set the `PORT` environment variable for a second copy on another port, and `CLIPNAUT_HOME` for its own data; Google sign-in only works on 5173), `npm test` runs the tests (Node's built-in test runner; FFmpeg must be installed), `npm run build` builds the phone version into `dist/`. Needs Node.js 22 or newer.

## 🙏 Credits

- Clip picking, layouts and caption presets ported from [PeakCut](https://github.com/haziqahmedqasmi/PeakCut) (MIT License, see `third_party/peakcut/LICENSE`).
- Fonts Poppins, Anton and Archivo Black under the SIL Open Font License (`third_party/peakcut/fonts`).
- [FFmpeg](https://ffmpeg.org), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [VoiceStudio](https://github.com/debpalash/VoiceStudio), [Wikipedia](https://www.wikipedia.org) (facts, CC BY-SA), [NASA Image and Video Library](https://images.nasa.gov), [lucide](https://lucide.dev) icons.

<p align="center"><img src="public/logo.svg" width="56" alt=""><br><sub>Made with ❤️ by <a href="https://github.com/fizmat-oss">fizmat-oss</a>. If Clipnaut helps you grow, give it a ⭐</sub></p>
