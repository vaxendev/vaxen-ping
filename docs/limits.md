# Security and limits

Reference for the fixed values in VaxenPing. For setup, see the [README](../README.md).

## Accounts and sessions

- Passwords are hashed with argon2id.
- The session token is random. The database stores only its SHA-256 hash, and the browser receives it in an `httpOnly`, `SameSite=Lax` cookie, which is also `Secure` in production.
- A session lasts up to 24 hours, or 30 days with "remember me". Without "remember me" the cookie also ends with the browser session.
- A password reset link works once within 30 minutes, a verification link once within 24 hours. The database stores only the SHA-256 hash of their tokens.
- Changing the password signs out all other sessions, and resetting it signs out all of them. Disabling an account also signs out all of its sessions.

## Outgoing requests

- Only `http` and `https` URLs on ports 80 and 443 are requested. Webhooks must use `https`.
- URLs that contain a username or password are rejected.
- Hosts that resolve to private, loopback or other non-public IP addresses are rejected, and the request goes to the address that was checked.
- The addresses of the server's own network interfaces are rejected too, read again at most every 5 seconds. Only the addresses of active interfaces are found this way, so add any other public address of the server, such as the one in front of a container or NAT, to `BLOCKED_TARGET_IPS`.
- `BLOCKED_TARGET_IPS` takes IPv4 and IPv6 addresses or CIDR ranges, separated by commas. The server does not start with an invalid entry.
- `ALLOWED_OWN_HOSTS` lists host names, separated by commas, that checks may request although they resolve to the server's own public address or to one in `BLOCKED_TARGET_IPS`. Only the exact name counts, without subdomains or wildcards, and private, loopback and other non-public addresses stay refused. Webhooks ignore the list. The server does not start with an invalid entry.
- Any user can send `GET` and `HEAD` requests to any path of a listed host on ports 80 and 443, and they come from the server's own address. List only sites that are yours and public on this server, and never one that gives special trust to the server's IP address or to the local network. If the whole server goes down, this app goes down with it and cannot alert you.
- An endpoint or webhook saved with an address that is rejected now can still be edited, but no request is sent to it.
- Host names are resolved by asking the system's nameservers directly, so entries in the hosts file are ignored unless no nameserver can be reached.
- Redirects are not followed.

## Limits

| Limit | Value |
| --- | --- |
| Endpoints per user | 10 by default, 0 to 1,000 set by an admin |
| Endpoints per bulk request | 100 |
| Check interval | 5 to 86,400 seconds (the form offers 30 seconds, 1, 5 and 30 minutes) |
| Request timeout | 1,000 to 30,000 ms (the form offers 5, 10, 15 and 30 seconds) |
| Exact expected status | 200 to 599 (the form offers 200, 201, 204, 301, 302, 401 and 403) |
| Login attempts | 20 per 5 minutes per IP address, 5 per 5 minutes per username |
| Registration attempts | 3 per 15 minutes per IP address |
| Password reset requests | 5 per 15 minutes per IP address, 3 per hour per email address |
| Setting a new password with a reset link | 10 per 15 minutes per IP address |
| Email verification attempts | 20 per 15 minutes per IP address |
| Current password attempts in the account pages | 5 per 5 minutes per user |
| Verification emails, including email address changes | 3 per hour per user, the one sent at registration not counted |
| Manual checks | 30 per minute per user for one endpoint, 6 per minute per user for all |
| Webhook tests | 5 per minute per user |
| Waiting webhook deliveries | 50 per user, further ones are marked as failed |
| Log exports | 5 per 5 minutes per user |
| Concurrent password operations | 4 per process |

Lowering an endpoint limit keeps the endpoints a user already has, but no new ones can be added.

## Retention

- Check logs are kept for 7, 14, 30 or 90 days, as chosen on the Settings page (30 by default). A shorter retention also shortens the uptime history.
- Webhook deliveries are kept for 30 days.
- Expired sessions, mail links and rate limit counters are deleted as well. A counter is stored with only a SHA-256 hash of the name or address it counts.

The process that runs the jobs, `worker` or `all`, deletes older entries when it starts and then every hour.
