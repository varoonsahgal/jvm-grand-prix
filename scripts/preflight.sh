#!/usr/bin/env bash
# Pre-race scrutineering: checks that this machine has what the JVM Grand Prix needs.
# Usage: scripts/preflight.sh
ok=0; warn=0
pass() { printf '  ✅ %s\n' "$1"; }
miss() { printf '  ❌ %s\n     → %s\n' "$1" "$2"; ok=1; }
soft() { printf '  🟡 %s\n     → %s\n' "$1" "$2"; warn=1; }

echo "🏁 JVM Grand Prix · scrutineering"
if command -v java >/dev/null; then
  v=$(java -XshowSettings:properties -version 2>&1 | awk -F'= ' '/java.specification.version/ {print $2}')
  if [ "${v%%.*}" -ge 25 ] 2>/dev/null; then pass "java $v ($(command -v java))"; else miss "java $v is too old" "install JDK 25 (Temurin): https://adoptium.net"; fi
else miss "no java on PATH" "install JDK 25 (Temurin): https://adoptium.net"; fi
for t in jcmd jfr jstat; do command -v $t >/dev/null && pass "$t" || miss "$t not found" "use a full JDK, not a JRE, and put its bin/ on PATH"; done
command -v asprof >/dev/null && pass "async-profiler ($(asprof --version 2>/dev/null | head -1))" || soft "async-profiler not found (Laps 2, 6, 11)" "macOS: brew install async-profiler · Linux: https://github.com/async-profiler/async-profiler/releases"
if [ -d "/Applications/JDK Mission Control.app" ] || command -v jmc >/dev/null; then pass "JDK Mission Control"; else soft "JDK Mission Control not found (Laps 2, 5, 6)" "https://jdk.java.net/jmc/9/ · macOS: brew install --cask jdk-mission-control"; fi
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then pass "docker (daemon running)"; else soft "docker not running (Lap 10 has a no-Docker path)" "Docker Desktop, Podman or Rancher Desktop"; fi
command -v code >/dev/null && pass "VS Code CLI" || soft "VS Code 'code' command not on PATH" "VS Code › Command Palette › Shell Command: Install 'code' command in PATH"
command -v git >/dev/null && pass "git" || miss "git not found" "https://git-scm.com/downloads"
echo
[ $ok -eq 0 ] && echo "🟢 Cleared to race." || echo "🔴 Fix the ❌ items before Lap 0 ends."
exit $ok
