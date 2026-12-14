# Questions blocking W-03

1. Which existing OneSpec session source should supply ZAP authentication headers/cookies? The DAST request accepts `crawlCookies`, but no approved mapping to `SystemIR` or ZAP auth configuration is defined. Should W-03 support cookie headers only, bearer tokens, or both?
2. What is the authoritative project host allowlist for ZAP? `SystemIR.targetUrl` is available, but no allowlist contract exists. Is exact origin equality with `targetUrl` sufficient, including explicitly observed same-origin endpoint URLs?

Until confirmed, do not run ZAP against target systems or persist authentication material.
