# Security

Security fixes target the latest revision of `main`. Use
[GitHub private vulnerability reporting](https://github.com/tiemouie01/misi/security/advisories/new)
for suspected vulnerabilities, exposed credentials or accidental data access.
Do not post them in public issues or pull requests.

Include the affected revision, expected and actual behavior, impact and a
minimal reproduction with synthetic data. Remove tokens, cookies, account
details, balances and personal identifiers. Test only on systems you control.
Stop if you encounter another person's data. Coordinate disclosure privately.

## Deployment safeguards

- Scope production Convex deploy keys to Vercel Production only. Use a separate
  preview key and isolated data for trusted previews. Keep fork protection on.
- Never expose credentials through `VITE_` variables, CI artifacts or logs.
  Keep GitHub Actions for pull requests read-only and free of deployment secrets.
- If a credential leaks, revoke or rotate it immediately, review access logs
  and report the exposure privately. Removing it from Git alone is insufficient.
