# Security Policy

## Official APK Verification

Official releases of **Varaq Android** are published exclusively on [GitHub Releases](https://github.com/brouzb/Varaq-Android/releases) and signed with the following permanent 4096-bit RSA release certificate:

- **Package ID:** `com.varaq.app`
- **Signer DN:** `CN=Varaq Android, OU=Open Source, O=Behrouz Rouzbehani, C=IR`
- **Certificate SHA-256:** `4496b3f135d676733264b2b21edd78df2c79a8b49e0cf7738cdcb548228cbde1`

You can verify any downloaded APK using `apksigner`:

```bash
apksigner verify --print-certs Varaq_0.3.2_arm64.apk
```

## Reporting a Vulnerability

If you discover a security issue (such as Markdown/HTML sanitization bypass, path traversal in file staging, or unsafe intent handling):

1. Please avoid posting exploit details in a public issue before a fix is available.
2. Open a [GitHub Security Advisory](https://github.com/brouzb/Varaq-Android/security/advisories/new) or contact the maintainer via the repository profile.
3. Include minimal reproduction steps and the affected app version.
