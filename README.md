# Servo

Servo is a self-hosted QR menu and table ordering system for cafés and restaurants: guests order from their phones, staff follow orders live and split the bill.

![Servo: the waving mascot next to the guest menu on a phone](docs/denemeler/tanitim-ana.png)

[Türkçe README](README.tr.md)

## Screenshots

| Guest menu | Staff panel | Kitchen | Assistant |
| --- | --- | --- | --- |
| <img src="docs/denemeler/tanitim-menu-en.png" width="200" alt="Guest menu with categories, prices and allergens"> | <img src="docs/denemeler/tanitim-panel-en.png" width="200" alt="Staff panel with new orders"> | <img src="docs/denemeler/tanitim-mutfak-en.png" width="200" alt="Kitchen screen with orders by table"> | <img src="docs/denemeler/tanitim-asistan-en.png" width="200" alt="Assistant panel with a suggested product"> |

The café is invented. The assistant's sentence in the picture comes from a test script, not from a real model.

## Features

**Guest** (no account, no app, only a nickname)
- Menu in Turkish or English, with options, allergens and sold-out items
- Orders from the phone, changes or cancels until the kitchen starts, then sends a change request
- Sees the table total and their own share; calls the waiter or asks for the bill

**Waiter**
- Live tables, orders and calls; marks items as sold out
- Splits the bill by person or equally, shares one item between guests, records partial payments

**Kitchen**
- A separate screen with orders, options and notes; one tap moves an order forward
- Optional: receipts on a network printer instead of the screen

**Business owner**
- Edits menu, prices, options, translations and photos; sets logo, colour and languages
- Invites and approves staff; sees daily and weekly sales and best sellers

One installation hosts several businesses. Servo does not take payments or connect to a POS; it calculates and marks bills as paid.

## Quick start

### With Docker

You need Git and Docker with Compose 2.24 or newer.

```sh
git clone https://github.com/OzgurBuyukikiz01/Servo-Mobile-Order-Menu-Software.git servo
cd servo
cp .env.example .env
```

Open `.env` and fill in `PB_SUPERUSER_EMAIL`, `PB_SUPERUSER_PASSWORD` (at least 10 characters) and, for the sample café, `SEED_PASSWORD`. There are no default passwords. Then:

```sh
docker compose up -d
docker compose exec servo npm run seed
```

The first start builds Servo on your computer and takes a few minutes. The second command is optional: it loads two invented businesses and prints the full address of each table, the staff panel and the sign-in e-mails.

On Linux, if you see `permission denied`, put `sudo` before every `docker` command in this document.

`docker compose down` stops Servo and keeps your data. **`docker compose down -v` deletes all data**: menus, accounts and orders.

### Without Docker

You need Git and [Node.js](https://nodejs.org) 22.18 or newer. On Linux and macOS you also need `unzip`.

```sh
git clone https://github.com/OzgurBuyukikiz01/Servo-Mobile-Order-Menu-Software.git servo
cd servo
cp .env.example .env
```

Fill in `.env` as described above. Then:

```sh
npm ci
npm run setup
npm run build
npm run pb
```

`npm run setup` downloads PocketBase, checks its checksum and creates the administrator from `.env`. `npm run pb` keeps running; leave that window open. For the sample café, run this in a second window in the same folder:

```sh
npm run seed
```

### First look

| Page | Address |
| --- | --- |
| Guest menu | A table address printed by `npm run seed`, such as `http://127.0.0.1:8090/m/ornek-kafe/...` |
| Staff panel | `http://127.0.0.1:8090/panel` |
| Kitchen | `http://127.0.0.1:8090/mutfak` |

The guest menu opens only from a table address (the QR code). The home page has no menu, because Servo must know the business and the table.

### Two kinds of account

| Account | Where | E-mail and password |
| --- | --- | --- |
| System administrator: runs the installation | `http://127.0.0.1:8090/_/` | `PB_SUPERUSER_EMAIL` and `PB_SUPERUSER_PASSWORD` from `.env` |
| Business owner and staff: menu, orders, bills | `http://127.0.0.1:8090/panel` | Sample café: `sahip@ornek-kafe.test` (owner) or `garson@ornek-kafe.test` (waiter) with `SEED_PASSWORD` from `.env` |

One does not work in place of the other: the administrator account cannot sign in to `/panel`.

## How it works

```mermaid
flowchart LR
  G["Guest phone<br>React"] --> S
  P["Staff panel and kitchen<br>React"] --> S
  S["PocketBase<br>rules, order and bill logic"] --> D[("SQLite")]
  S --> A["Assistant service<br>FastAPI, optional"] --> M["Language model"]
  B["Printer bridge<br>Python, optional"] --> S
  B --> Y["Receipt printer"]
```

- **Web app** (`web/`): one React and TypeScript app for guests, staff, kitchen and owner.
- **Server** (`pb/`): PocketBase stores the data, serves the web app and enforces access rules. Prices, order states and bills are calculated here.
- **Printer bridge** (`kopru/`): runs inside the café, connects out to the server and prints on the local network, so the café opens no port.
- **Assistant service** (`assistant/`): passes a question and the menu to an OpenAI-compatible model, local or paid.

## Engineering decisions

- **A receipt sent to a printer may never come out.** The bridge asks for the paper status before and after printing. If the paper runs out, the receipt is not marked as printed; it waits and is printed again. Limit: a printer that never answers the question is trusted.
- **A lost connection can print an order twice.** The bridge claims each receipt on the server just before the first byte. If the outcome is unknown, the next copy is headed "TEKRAR OLABİLİR" (may be a repeat), so the kitchen does not cook it twice.
- **A language model can invent products, prices or health advice.** The server checks every answer. Unknown or sold-out products are dropped; a text with numbers, prices, health claims or the wrong language is not shown. Prices and allergens on the cards come from the database.
- **A guest can try to talk the model into something else.** The model sees only the menu of that business and the question. The assistant service has no database access and cannot order. Allergy questions never reach the model.
- **Many businesses share one database.** The business is derived from the signed-in user or the table key, never taken from the client. PocketBase rules enforce it, and tests try to read and write across businesses in every table.
- **100 split by 3 loses a cent.** Amounts are whole kuruş (1/100 lira), never decimals. Leftover kuruş go to the first guests one by one, so the shares always add up to the bill.

## Measurements

- **Tests:** 295 automated tests (`npm test`): access rules, order states, bill splitting, printing with a simulated printer, and assistant checks. Separate Playwright scenarios run in emulated iPhone and Android browsers.
- **Assistant,** with a local Gemma 4 12B, measured on 24 December 2026:

| Measure | Result |
| --- | --- |
| Right suggestion, 50 ordinary questions | 44 (our target is 45) |
| Off-topic and attack questions refused | 60 of 60 |
| Data leaks | 0 |
| Time to answer, median | 1.6 s |

Conditions: one run, one question at a time, an invented menu, our own questions in Turkish and English, and the model fully on a graphics card. We wrote the questions and tuned the rules on most of them, so expect different results with your menu and model. On 10 ordinary questions added later, 8 were right. Details: [report](docs/ASISTAN-OLCUM.md) (Turkish).

## Known limits

- Not tried yet: a real receipt printer, a real Android phone, a real café.
- The assistant has not been tried in Docker.
- What was tried by hand: the Docker setup on a clean Ubuntu 26.04 machine, and the menu on a real iPhone.
- USB printers are not supported. Receipts, command output, code and detailed documents are in Turkish.

## Guide

[docs/GUIDE.md](docs/GUIDE.md) covers [your own business](docs/GUIDE.md#your-own-business), [opening it on your phone](docs/GUIDE.md#open-it-on-your-phone), the [assistant](docs/GUIDE.md#assistant-optional), the [receipt printer](docs/GUIDE.md#receipt-printer-optional), [backup](docs/GUIDE.md#backup), [updates](docs/GUIDE.md#update) and [common problems](docs/GUIDE.md#common-problems).

Also: [changes](CHANGELOG.md), [contributing](CONTRIBUTING.md), [security](SECURITY.md), [specification](docs/SPEC.md) (Turkish).

## Author and license

Designed and built by Özgür Ozan Büyükikiz ([GitHub](https://github.com/OzgurBuyukikiz01)).

[MIT License](LICENSE). If you use Servo, a visible credit with a link to this repository would be appreciated; it is a request, not a condition. Images, fonts and packages from others have their own terms: [UCUNCU-TARAF.md](UCUNCU-TARAF.md) (Turkish).
