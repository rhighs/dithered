#!/bin/sh
set -eu

REPO_URL="${DITHERED_REPO_URL:-https://github.com/rhighs/dithered.git}"
REF="${DITHERED_REF:-main}"
INSTALL_DIR="${DITHERED_INSTALL_DIR:-${HOME}/.local/bin}"
APP_HOME="${DITHERED_HOME:-${HOME}/.local/share/dithered}"

fail() {
  printf 'dithered install: %s\n' "$1" >&2
  exit 1
}

need() {
  command -v "$1" >/dev/null 2>&1 || fail "$1 is required; install it and retry."
}

need git
need node
need pnpm

if ! node -e 'const [maj, min] = process.versions.node.split(".").map(Number); process.exit(maj > 22 || (maj === 22 && min >= 12) ? 0 : 1)'; then
  current_node=$(node -v 2>/dev/null || printf 'unknown')
  fail "Node.js 22.12 or later is required (found ${current_node})."
fi

parent_dir=$(dirname "${APP_HOME}")
mkdir -p "${parent_dir}" "${INSTALL_DIR}"

stage_home=""
stage_bin=""
cleanup() {
  if [ -n "${stage_home}" ] && [ -d "${stage_home}" ]; then
    rm -rf "${stage_home}"
  fi
  if [ -n "${stage_bin}" ] && [ -f "${stage_bin}" ]; then
    rm -f "${stage_bin}"
  fi
}
trap cleanup EXIT INT TERM

if [ -d "${APP_HOME}/.git" ]; then
  git -C "${APP_HOME}" fetch --depth 1 "${REPO_URL}" "${REF}"
  git -C "${APP_HOME}" -c advice.detachedHead=false checkout --force FETCH_HEAD
  (cd "${APP_HOME}" && pnpm install --frozen-lockfile && pnpm run build)
else
  if [ -e "${APP_HOME}" ]; then
    fail "${APP_HOME} already exists and is not a git checkout; remove it or set DITHERED_HOME."
  fi
  stage_home=$(mktemp -d "${parent_dir}/.dithered-install.XXXXXX")
  git clone --depth 1 --branch "${REF}" "${REPO_URL}" "${stage_home}"
  (cd "${stage_home}" && pnpm install --frozen-lockfile && pnpm run build)
  mv "${stage_home}" "${APP_HOME}"
  stage_home=""
fi

escaped_home=$(printf '%s' "${APP_HOME}" | sed "s/'/'\\\\''/g")
stage_bin="${INSTALL_DIR}/.dithered.tmp.$$"
printf '%s\n' '#!/bin/sh' "exec node '${escaped_home}/dist-node/cli/index.js' \"\$@\"" > "${stage_bin}"
chmod 0755 "${stage_bin}"
mv -f "${stage_bin}" "${INSTALL_DIR}/dithered"
stage_bin=""

printf 'Installed dithered to %s/dithered\n' "${INSTALL_DIR}"
case ":${PATH}:" in
  *":${INSTALL_DIR}:"*) ;;
  *) printf "Add %s to your PATH, for example: export PATH=\"%s:\$PATH\"\n" "${INSTALL_DIR}" "${INSTALL_DIR}" ;;
esac
printf 'Run: dithered serve\n'
