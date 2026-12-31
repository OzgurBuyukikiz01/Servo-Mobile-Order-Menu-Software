# Servo guide

Everyday use after the installation in the [README](../README.md). [Türkçe](KILAVUZ.md)

With Docker, put `docker compose exec servo` before each `npm run` command; on Linux you may need `sudo` before `docker`.

## Passwords in `.env`

Changing a password in `.env` later:

- `SEED_PASSWORD`: existing accounts **do not change**; it is used only when the sample data is first loaded. Change the password in the panel, or run `npm run parola -- ornek-kafe sahip@ornek-kafe.test`.
- `PB_SUPERUSER_PASSWORD`: takes effect the next time you run `docker compose up -d` (without Docker: `npm run setup`). If you change `PB_SUPERUSER_EMAIL`, a second administrator is created and **the old one keeps working**; delete it at `/_/`.

## Your own business

Follow [YONETICI.md](YONETICI.md) (Turkish): create the business, import the menu from a CSV file ([example](ornek-menu/menu.csv)), create the owner, print the QR codes, open the business.

## Open it on your phone

The phone must be on the same network as the computer.

1. Let Servo accept connections from the network. Docker: set `SERVO_DINLE=0.0.0.0` in `.env` and run `docker compose up -d` again. Without Docker: stop Servo and start it with `npm run pb -- --http=0.0.0.0:8090`.
2. Find the computer's local address (`ipconfig` on Windows, `ip addr` on Linux, `ipconfig getifaddr en0` on macOS).
3. Create the QR page: `npm run qr -- ornek-kafe http://<address>:8090`. The page is written to the `cikti` folder. With Docker: `docker compose exec servo npm run qr -- ornek-kafe http://<address>:8090`, then `docker compose cp servo:/app/cikti ./cikti`.
4. Open the page on the computer and scan a code with the phone. Allow the connection if the firewall asks.

If the page does not open on the phone:

- The phone must be on the same Wi-Fi as the computer, not on mobile data.
- Guest networks usually keep devices apart; use the main network.
- Turn off the VPN on the phone and on the computer.
- Allow the browser to reach the local network (iPhone: Settings → Privacy & Security → Local Network).
- Check that Servo was started with `0.0.0.0` (step 1) and that the address is the computer's, not `127.0.0.1`.

Do this only on a network you trust: the traffic is not encrypted, and the administrator panel (`/_/`) is reachable too. On the internet, put Servo behind a reverse proxy with HTTPS and block `/_/` from outside.

## Assistant (optional)

The assistant suggests products from the menu. It only reads the menu; it cannot order or change anything. Questions about allergies never go to the model. It is off by default.

It works with any service that offers an OpenAI-compatible API:

1. Copy `assistant/.env.example` to `assistant/.env`. Every setting is explained in the file.
   - **Local model** (for example LM Studio): set `ASISTAN_ADRES=http://127.0.0.1:1234/v1` and the model name; leave the key empty. With Docker use `http://host.docker.internal:1234/v1` and let LM Studio serve on the network.
   - **Paid provider:** set the provider's address, model name and key. The menu and the guests' questions are then sent to that provider, and you pay for them.
2. Set `ASISTAN_GIZLI` to a random value of at least 16 characters.
3. Start the service. Docker: `docker compose --profile asistan up -d`. Without Docker you need Python 3.10 or newer:

   ```sh
   python -m venv assistant/.venv
   assistant/.venv/bin/python -m pip install -r assistant/requirements.txt
   assistant/.venv/bin/python assistant/servis.py
   ```

   On Windows the path is `assistant/.venv/Scripts/python`. Keep it running, then restart Servo.
4. Turn it on for a business: `npm run asistan -- ornek-kafe ac`

In our last measurement with a local Gemma model, the suggested products were right for 44 of 50 ordinary questions, and every answer shown was in the language of the question ([report](ASISTAN-OLCUM.md), in Turkish). The assistant has not been tried in Docker yet. Other models may do better or worse.

## Receipt printer (optional)

A small Python program (`kopru/`) runs on a computer in the café and prints kitchen receipts on a network ESC/POS printer. It is not part of the Docker setup. See [docs/YAZICI.md](YAZICI.md) (Turkish). It was tested only against a simulated printer.

## Backup

Everything is in one folder: `pb/pb_data`, or the `veri` volume with Docker. Stop Servo, copy it, start again:

```sh
docker compose stop
docker compose cp servo:/app/pb/pb_data ./servo-backup
docker compose start
```

Without Docker, stop `npm run pb` and copy `pb/pb_data`. To restore, stop Servo and put the folder back. Backups contain accounts and orders; keep them private, together with a copy of `.env`.

## Update

Make a backup first.

```sh
git pull
docker compose up -d --build
```

Without Docker: `git pull`, `npm ci`, `npm run setup`, `npm run build`, then restart `npm run pb`. Database changes are applied at start. If you use the assistant with Docker, add `--profile asistan`. If you use a printer, update the `kopru` folder at the same time.

## Common problems

| Problem | What to do |
| --- | --- |
| `eksik ayar: ...` or `eksik, .env.example ...` | That setting is empty in `.env`. |
| `Servo'ya ulaşılamadı` | Servo is not running. Start `npm run pb` first. |
| `Yönetici girişi olmadı` | You changed the administrator in `.env`. Run `npm run setup` (Docker: `docker compose up -d`). |
| The page is empty or says 404 | The web interface is not built. Run `npm run build` and restart. |
| Port 8090 is in use | Docker: change `SERVO_PORT`. Otherwise: `npm run pb -- --http=127.0.0.1:8091`, and set `PB_URL` in `.env` to the same address. |
| The phone cannot connect | See [Open it on your phone](#open-it-on-your-phone). |
| Sign-in fails at `/panel` | Use a staff account, not the administrator. See [Two kinds of account](../README.md#two-kinds-of-account). |
| "This business is not currently serving" | Open it: `npm run isletme -- ac <short-name>` |
| The assistant does not appear | Check that `assistant/.env` is filled in, Servo was restarted, and `npm run asistan -- <short-name> ac` was run. |
