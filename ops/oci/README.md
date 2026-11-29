# 아지트챗 (AzitChat) — OCI deployment

Existing shared host: `haze-oci-a1` (Ubuntu ARM64). Do not install Docker or
restart unrelated services. This application has its own `seollem` user,
`seollem-ai-lounge.service`, loopback port `18410`, and Nginx virtual host.

### Application-specific Node runtime

The live app and archive service use the application-owned binary at
`/opt/seollem-ai-lounge/runtimes/node-v22.23.4/bin/node`, selected by the
`50-azit-node.conf` systemd drop-ins. The backup service uses the same binary
through `AZIT_NODE_BIN`; `backup.py` defaults to `/usr/bin/node` if unset.
Do not replace the shared system Node binary. Installing a release or changing
the `current` symlink does not update these drop-ins or the runtime. Inspect
`systemctl cat` and the actual running executable when deploying, updating,
or rolling back; verify both scheduled jobs after a runtime change. A rollback
must deliberately restore compatible drop-ins and the backup setting as well
as the application release. A successful process restart alone does not prove
the next archive or backup job succeeded. Node's 22.x support ends in April
2027, so plan and test a supported replacement before then.

- URL: https://seollem.158.180.93.165.nip.io
- Releases: `/opt/seollem-ai-lounge/releases/<label>`
- Active release: `/opt/seollem-ai-lounge/current`
- Environment: `/etc/seollem-ai-lounge/app.env` (root:seollem 0640)
- SQLite database: `/var/lib/seollem-ai-lounge/seollem.sqlite` (WAL, transactional writes)
- Legacy JSON: imported once without overwriting the original
- Backups: `/var/backups/seollem-ai-lounge`, daily timer, 3 days locally; encrypted R2 upload is verified by read-back when configured.
- TLS: Certbot webroot `/var/www/seollem-acme`

Gemini is configured in the server environment with the service-specific
`시니어 AI 챗` key; the key is never included in frontend files.
Model: `gemini-3.1-flash-lite` (override with `GEMINI_MODEL`).

### Chat writer (`CHAT_WRITER`)

- `gemini` (default): Gemini writes every turn; adult explicit turns are refused.
- `venice`: Venice (`VENICE_MODEL`, default `deepseek-v4-1-flash-1017-uncensored`)
  writes every turn, including non-adult general chat.
- `hybrid` (recommended): Gemini (`GEMINI_MODEL`) writes by default. For a
  provider-verified adult only, a turn the input check marks `explicitContent`
  goes straight to Venice, and a turn Gemini blocks (`SAFETY`,
  `PROHIBITED_CONTENT`, `BLOCKLIST`, prompt block) is retried once on Venice
  with the adult instruction. Unverified users, greetings and proactive
  messages never reach Venice. Requires `VENICE_API_KEY`; without it explicit
  turns are refused as in `gemini`. Routing is logged as
  `[LLM] {"writer":"hybrid","route":"venice","reason":...}` without content.

`GEMINI_ANALYSIS_MODEL` (default: `GEMINI_MODEL`) serves safety rechecks,
memory recording, speaker framing and the draft audit. The audit runs on
ordinary turns only when Jev review returns no decision; turns with a speaker,
recall, correction, boundary or feedback signal are always audited. Once a room
has memory, the recorder sees only the last 16 messages.

Every turn logs `[ChatTiming] {... usage:{calls,byModel,estimatedKrw}}` with
token counts (input, cached, output, thoughts) and a list-price estimate from
`server/services/llmUsage.js` (`USD_KRW`, default 1450). No text is logged.

### Heart price per reply

`HEARTS_PER_MESSAGE` (default 3.7) is the current price. To change it after the
30-day notice in the terms, set `HEARTS_PER_MESSAGE_NEXT=10` and
`HEARTS_PRICE_CHANGE_AT=2026-12-29T00:00:00+09:00`; the server switches at that
time without a restart and the app shows the notice until then. The terms,
products, about and policies pages state the 2026-12-29 change in text.

### First-purchase bonus and daily free hearts

`FIRST_PURCHASE_BONUS_PERCENT=50` adds 50% of the package's hearts to a
member's first credited payment (the order stores `baseHearts`/`bonusHearts`;
a concurrent second order loses the bonus at credit time; a refund takes it
back with the purchase). `DAILY_FREE_HEARTS_DAYS=7` limits the daily free
hearts to the first 7 KST days for members who link a phone while it is set
(`memberSince`, `dailyFreeHeartsDays` on the user); earlier members keep the
daily grant. Both default to off. The terms (`#first-purchase-bonus`),
products and policies pages state 50% and 7 days in text: change them together.
Test: `node server/tests/first-purchase-bonus.cjs`.

Switch by editing `/etc/seollem-ai-lounge/app.env` (e.g. `CHAT_WRITER=hybrid`,
`GEMINI_MODEL=<model id>`) and restarting `seollem-ai-lounge.service`.
Test: `node server/tests/hybrid-writer.cjs`.
The frontend persona catalog is exported by `server/scripts/sync-personas.cjs`
so all 2,356 displayed IDs (1,250 female and 1,106 male) resolve on the backend.
Chat is limited to 12 requests per minute per IP, guest creation to 10.
These are in-memory limits and reset when the process restarts.
Phone authentication uses the existing registered Aligo account and sender,
with service-specific environment settings. SMS text is branded 아지트챗.
The live environment uses `ALIGO_TESTMODE_YN=N`. Only the provider test-mode
request was exercised automatically; the user will verify real delivery.

Authenticated customer IDs are normalized phone numbers (`010` + eight digits).
Initial guest linking transfers server-held balance and rooms, awards 100 hearts
once, and revokes the old guest session. Returning phone logins restore the
existing balance and merge guest rooms without adding guest currency.
OTP challenges are HMAC-hashed, bound to the requesting session, valid for five
minutes, single-use, and limited to five guesses. Resend cooldown is 60 seconds,
phone limit five SMS/day and IP limit twenty/day (persisted across restarts).
Balances, bonuses and VIP status cannot be set by a frontend snapshot.
Chats are saved on the server before/after model generation; request IDs prevent
repeat charging. Additional UI conversation metadata is synchronized via an
authenticated endpoint. UI saves merge message IDs without discarding older
messages. Users can explicitly delete their own rooms.

Payment and paid-media integration remain unavailable (503); fake client-side
charges/VIP grants are disabled on hosted pages. Gift and recall prices come
from the server. No real payment is processed.

Run `node server/tests/accounts.cjs` for isolated account/SMS integration tests.
The mocked provider is loaded only by the test child process; production uses
the real Aligo URL and has no test bypass or fixed verification code.

Use `deploy.sh` to upload a new immutable release and switch the service after
local API checks. Nginx is validated before a graceful reload. The first run
issues a TLS certificate; later runs reuse it. The environment and database
persist between releases. To roll back, repoint `current` to the previous
release and restart only `seollem-ai-lounge.service`.

The first SQLite migration release must not be rolled back to JSON-only code
after real account writes. Use a SQLite-compatible release or restore the
verified database backup as part of a deliberate recovery.

## Production domain

Primary URL: https://azitchat.com (www redirects to apex).
Cloudflare DNS-only A records for apex/www point to 158.180.93.165.
`nginx-azitchat.conf` uses the apex/www Let's Encrypt certificate.
Dedicated `azitchat-certbot-renew.timer` renews this certificate only, twice daily.
`deploy.sh` retains this vhost and timer when the certificate exists.
The original nip.io address remains available for earlier browser sessions.


### 관리자 추가 인증

- 관리자 보안 메뉴에서 현재 비밀번호를 다시 확인한 후 인증 앱의 시간 기반 키를 등록합니다.
- 연결은 운영자가 인증 앱 번호를 실제로 확인한 뒤에만 활성화됩니다. 배포만으로 강제 활성화하지 않습니다.
- 30초 주기 6자리 TOTP, 인접 주기 1개 허용, 이미 사용한 주기와 복구 코드의 재사용 금지.
- 복구 코드는 등록·재발급 시 한 번만 표시되며 별도 안전한 위치에 보관해야 합니다.
- MFA 비밀은 DB 안에 암호화하고 복구 코드는 해시만 보관합니다. DB 백업만으로는 복구할 수 없으므로
  JWT 서명 키와 저장소 암호화 키 등 서버 비밀 설정도 운영자 통제 하에 별도 안전하게 보관해야 합니다.
- 연결·해제·복구 코드 재발급은 관리자 세션 버전을 바꿉니다. 기존 관리자 세션은 다시 로그인해야 합니다.
- 로그아웃한 관리자 쿠키는 만료 전에도 서버에서 거부합니다.
- 인증 앱과 복구 코드를 모두 잃었을 때는 서버 운영자가 계정 소유를 별도로 확인해야 합니다.
  공개 API에 무인 초기화나 추가 인증 우회 경로는 제공하지 않습니다. 단순히 DB의 MFA 설정을 지워
  예전 세션을 다시 유효하게 만들지 말고, 소유 확인 뒤 별도 변경·감사·세션 무효화 절차를 따릅니다.
- 표준: https://www.rfc-editor.org/rfc/rfc6238
- 운영 참고: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
