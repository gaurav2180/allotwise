# Allotwise feature checklist

Features we can add, grouped by when they matter to the user. Tick an item when
it is live. Each line says what it is, then **what it needs** and its **size**:
S = an afternoon, M = a day or two, L = a week or more.

⭐ = recommended next.

---

## 1. Allotment checks (the core)

- [ ] ⭐ **Allotment alerts** — a notification when results are out for an IPO you applied to. The PAN never leaves the phone: the alert only says "results are out", the phone then checks its saved PANs. *Needs:* web push + a small subscriptions table. *Size:* M
- [x] ⭐ **Check everything due today** — one screen that checks every saved PAN against every IPO whose results came out today, instead of opening each IPO. *Needs:* nothing new. *Size:* S
- [ ] **Bulk check for families** — check up to ~10 PANs for one IPO in one go, with a combined result ("2 of 5 allotted"). *Needs:* rate-limit care per registrar. *Size:* M
- [ ] **Why wasn't I allotted / why was I rejected** — plain-language reasons for "not allotted" and "rejected" (UPI mandate not approved, PAN–demat mismatch, duplicate bid…) and what to do next. *Needs:* nothing new. *Size:* S
- [ ] **More registrars in-app** — Cameo, Purva, Skyline, Mudra, MAS currently link out. *Needs:* a public lookup per registrar that works without beating a captcha; may not exist for all. *Size:* M each
- [ ] **Registrar health on the status page** — a friendly public "everything is working" page built on `/api/status`. *Size:* S

## 2. Before applying

- [x] ⭐ **Allotment chance estimate** — "about 1 in 132 retail applications get a lot", from the retail subscription multiple. *Needs:* retail (category-wise) subscription figures; today only the overall figure comes through. *Size:* M
- [ ] ⭐ **Family PAN planner** — how to split money across family PANs for the best odds (one lot from 4 PANs beats 4 lots from 1 PAN), with expected lots. *Needs:* lot size + subscription (have). *Size:* M
- [ ] **Category-wise subscription** — Retail / NII / QIB / employee, day by day, on each IPO. *Needs:* a source for category figures. *Size:* M
- [ ] **Add to calendar** — one tap adds open, close (with a reminder before the 5 pm UPI cutoff), allotment and listing dates to Google / Apple Calendar. *Needs:* .ics generation. *Size:* S
- [ ] **IPO pipeline: "coming soon"** — companies that have filed with SEBI but have no dates yet (PhonePe…), with a Follow button that alerts when dates are announced. *Needs:* a source for DRHP / SEBI approvals. *Size:* M
- [ ] **Plain-language fact sheet** — fresh issue vs offer-for-sale split, what the money is for, price vs listed peers. Facts only, no buy/skip advice. *Needs:* a reliable source; check accuracy first. *Size:* L
- [ ] **Compare IPOs side by side** — two or three open issues in columns: GMP, subscription, lot size, issue size, dates. *Size:* S
- [x] **Watchlist** — star IPOs to pin them at the top of their tab. *Needs:* stored on the device. *Size:* S
- [ ] **Watchlist alerts** — notifications for starred IPOs (opens, closes, results out). *Needs:* the Allotment alerts plumbing. *Size:* S once alerts exist

## 3. After applying

- [ ] ⭐ **Where's my money** — "₹14,905 blocked for HD Fire Protect, back in your account by 18 Oct if not allotted" / "shares due in your demat by 20 Oct". *Needs:* dates (have) + amount entered once. *Size:* S
- [x] **My applications** — mark which IPOs you applied to, with which PAN and how many lots; see allotted or not and the listing gain or loss across them all. Stored on the device only. *Size:* M
- [ ] **Shareable result card** — an image to share after an allotment ("Allotted 1 lot in HD Fire Protect 🎉"), no PAN on it. *Size:* S
- [ ] **GMP move alerts** — notify when a watched IPO's GMP jumps or falls by more than a set amount. *Needs:* allotment-alert plumbing. *Size:* S once alerts exist

## 4. Listing day and after

- [ ] **Listing day mode** — countdown to the opening price (pre-open ends ~10:00), the GMP-based expectation beside it, then the actual listing price. *Needs:* a live market-data source. *Size:* M
- [ ] ⭐ **Lock-in expiry alerts** — 30 and 90 days after listing, anchor investors may sell, which often moves the price; warn people who still hold. *Needs:* only dates. *Size:* S
- [ ] **Post-listing performance** — how each IPO did after 1 week, 1 month, 6 months. *Needs:* a price source. *Size:* M
- [ ] ⭐ **How accurate GMP has been** — "GMP said ₹349, it listed at ₹331", across past IPOs, so people know how far to trust GMP. *Needs:* nothing new (last GMP + listing price are stored). *Size:* S
- [ ] **"What would I have made" replay** — pick a year and a number of family PANs, see what applying to every IPO would have earned, allowing for allotment odds. *Size:* M

## 5. Reach and convenience

- [x] **Installable app** — home-screen install on Android and iPhone, works offline.
- [ ] **Results-out alerts on Telegram** — the same "results are out" alert as a Telegram bot, no PAN. *Size:* S
- [ ] **WhatsApp alerts** — the same on WhatsApp. *Needs:* Meta's paid business setup. *Size:* M
- [ ] **Hindi, Gujarati and Marathi** — much of India's retail IPO crowd reads these first. *Size:* L
- [ ] **Own domain** — move off the Railway address (then set `SITE_URL`). *Size:* S
- [ ] **Email digest** — a short weekly mail: IPOs opening this week, results due, listings. *Size:* M

## 6. Data and reliability

- [x] **Status page** — `/api/status` shows each registrar's sync health and newest IPO.
- [ ] **Telegram alerts for us** — set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` on Railway so registrar failures reach us. *Size:* S (setup only)
- [ ] **Move the backend to India** — like IPOwiz (EC2/Lightsail in Mumbai), so no registrar's India-only restriction can affect us again. *Size:* M
- [ ] **Second GMP source as a cross-check** — flag an IPO when InvestorGain's GMP disagrees sharply with another tracker (InvestorGain stays the one shown). *Size:* M
- [ ] **Uptime monitoring** — an outside check that pings the site and alerts if it's down. *Size:* S

---

### Already done

- [x] Single GMP source (InvestorGain), one GMP shown everywhere
- [x] In-app checks: KFintech (via Mumbai relay), MUFG Intime, Bigshare, Maashitla
- [x] Tabs: Ongoing · Allotted · Awaiting · Upcoming, updated in real time
- [x] Progress strip per IPO; Awaiting until the registrar publishes
- [x] Swipe between tabs on phones; pagination on long lists
- [x] Landing-page IPOs open their row in the app
- [x] Installable app with offline support and an Install button
