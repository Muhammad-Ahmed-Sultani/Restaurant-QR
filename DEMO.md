# Demo script: 5 minutes with a restaurant owner

A plain-English script for showing the system to a restaurant owner. You need a
laptop (the counter) and a phone (the guest). No technical knowledge is needed.

## Before the meeting (the day before and 30 minutes before)

**The day before**

- [ ] Open the website once. The free database goes to sleep when nobody uses it for a while; opening it wakes it up.
- [ ] On the laptop, log in as the **owner** and open **Admin → Tables → Print QR sheet**. Print the sheet, or keep it open on a second screen. Cut out one table card (any table that has no guests in the system).
- [ ] Open **Insights** and check that it shows sales. If it is empty, ask the technical person to run `npm run seed:history` (it adds clearly marked sample sales for pitches).
- [ ] Install the counter as an app on the laptop: open `/counter` in Chrome or Edge, click **Install** in the address bar. It gets its own window and icon.

**30 minutes before**

- [ ] Laptop charged, on Wi-Fi, volume at about 70 %, Do Not Disturb on (so no other pop-ups or sounds).
- [ ] Phone charged, on mobile data or the same Wi-Fi, camera works for scanning QR codes.
- [ ] Open the counter app, log in as **counter** (`counter@demo.test`), tap **Start shift**. You should see the counts at the top and hear nothing (nothing is waiting).
- [ ] If the counter rings already, something is left from earlier: accept or close it until the screen is calm. Every list should say "No new orders", "No waiter or bill requests".
- [ ] Scan the table card with the phone once. The menu should appear within two seconds. Close the phone browser tab.
- [ ] Put the counter on the full screen and the phone face down next to it.

## The pitch (about 5 minutes)

**1. The problem (30 seconds)**

> "At busy times guests wait to order, wait to call someone, and wait for the bill.
> Your staff walk back and forth. This system lets the table do those three
> things from a phone, and puts everything on one calm screen at your counter."

**2. The guest scans and orders (1 minute)**

Hand the owner the phone and the table card.

> "Scan the code, like a guest would. No app to install, no login."

Let them scroll the menu, add two items and tap **Place order**. Point out that the
photos, prices and the restaurant's own logo and colours come from their menu.

**3. The counter hears it (1 minute)**

Turn to the laptop. Within a few seconds a blue card appears under **New orders**
and a short rising chime plays, and keeps repeating.

> "Your counter person cannot miss it. It keeps ringing until someone accepts it,
> even if this window is in the background."

Tap **Accept**, then **20 min**. The sound stops at once. Show the phone:

> "The guest now sees 'Your food is being prepared' with a countdown. No one
> had to walk to the table."

**4. Waiter, bill and chat (1 minute)**

On the phone, tap **Call waiter**. A different sound plays (a "ding-dong") and the
request shows in the saffron **Requests** list. Tap **Seen**; the phone says the
waiter is coming.

Optionally type a chat message on the phone ("Can we get extra napkins?"). It makes
one soft sound on the counter; reply from the **Chat** tab.

**5. Running late (30 seconds)**

On the counter, on the order in **In progress**, tap **+ Time** and **+5**.

> "If the kitchen is slow, one tap adds time and the guest's countdown updates.
> If an order is late, the card turns red and a third, lower sound rings
> until it is served or more time is added."

**6. Serve, bill, close (30 seconds)**

Tap **Served**. On the phone tap **Request bill**, confirm. The counter shows the
bill request with the total; the table's **Close** button becomes the main button.
Tap **Seen**, then **Close**.

> "The table is ready for the next guests. The phone now shows a fresh menu."

**7. The owner's view (30 seconds)**

Open **Admin** (log in as owner if needed) → **Insights**.

> "Every bill is recorded. You see sales by day, your busiest hours and your
> best-selling dishes, and you can download everything for Excel."

Close with: *"We set it up with your menu, your logo and your colours, and print
the QR cards for your tables."*

## If something goes wrong

| What you see | What to do |
|---|---|
| Counter shows "Sound is off" in a dark bar | Tap **Turn sound on**. |
| Counter says "The browser is blocking sound" | Tap **Turn sound on** (the browser needs one tap). |
| Counter says "Offline" or "Cannot reach the server" | Check Wi-Fi. The page reconnects by itself; anything waiting rings again when it is back. |
| The menu on the phone takes long to open | The database was asleep. Wait 20 seconds and reload; it is fast after that. |
| An order from earlier keeps ringing | Accept or reject it, or close its table. |
| The counter page shows "The counter could not load" | Tap **Try again**. |

## After the meeting

Close any table you used on the counter so nothing keeps ringing for the next demo.
