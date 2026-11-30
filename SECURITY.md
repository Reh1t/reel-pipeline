# Security & Privacy Policy

## Reporting a Vulnerability

If you discover a security vulnerability (for example, command/path injection in local build scripts, unsafe handling of untrusted `video.json` inputs, or dependency vulnerabilities), please **do not open a public issue**.

Instead, report it privately via **GitHub Security Advisories** (`Security` -> `Advisories` -> `Report a vulnerability` on this repository).

Please include:
- A clear description of the issue and affected file(s)
- Reproduction steps or proof-of-concept payload
- Potential impact

---

## Voice Data & Local Privacy Hygiene

Because `reel-pipeline` integrates with local voice cloning (`ChatterboxTTS`), contributors and users should follow these precautions:

1. **Never commit raw voice samples (`my_voice.*`, `voices/`, `*.m4a`, `*.wav`) or generated audio (`public/audio/`)** to public repositories or pull requests. Keep `.gitignore` rules intact.
2. **Only clone voices you own or have explicit consent to use.**
3. **Treat untrusted `video.json` scripts cautiously** before running automated renders or shell commands in shared environments.
